import type {
  ListingAttribute,
  ListingBundle,
  ListingData,
  OfferCandidate,
  ParsedListingIds,
  PriceSample,
  ProgressStage,
  ReputationLevel,
  SellerData,
  StreamEvent,
} from "@mercadofake/shared-types";
import { isValidItemId } from "@mercadofake/url-parser";

/**
 * Adaptador de Mercado Libre Argentina basado en la API oficial (api.mercadolibre.com).
 * Todas las llamadas usan `Authorization: Bearer` (ver docs/viabilidad.md).
 * No hace scraping, no evade CAPTCHAs ni mecanismos antibots.
 */

export interface MeliResponse {
  status: number;
  body: unknown;
}

/** Cliente mínimo: lo implementa el Worker (con token, timeout y límite de tamaño) o los tests. */
export interface MeliClient {
  get(path: string): Promise<MeliResponse>;
}

export class AdapterError extends Error {
  constructor(
    public readonly code: "NOT_FOUND" | "ACCESS_DENIED" | "UPSTREAM_ERROR" | "OFFER_NOT_IDENTIFIED" | "UNSUPPORTED_URL",
    message: string,
  ) {
    super(message);
    this.name = "AdapterError";
  }
}

type Emit = (e: StreamEvent) => void;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (x: unknown): string | null => (typeof x === "string" && x.length > 0 ? x : typeof x === "number" ? String(x) : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

function expectOk(res: MeliResponse, what: string): Record<string, unknown> {
  if (res.status === 404) throw new AdapterError("NOT_FOUND", `${what}: no encontrado (404).`);
  if (res.status === 401 || res.status === 403)
    throw new AdapterError("ACCESS_DENIED", `${what}: acceso denegado por la API de Mercado Libre (${res.status}).`);
  if (res.status < 200 || res.status >= 300 || !isObj(res.body))
    throw new AdapterError("UPSTREAM_ERROR", `${what}: respuesta inesperada (${res.status}).`);
  return res.body;
}

const ALLOWED_IMAGE_HOST = /^https:\/\/http2\.mlstatic\.com\//;

function mapAttributes(raw: unknown, source: ListingAttribute["source"]): ListingAttribute[] {
  return arr(raw)
    .filter(isObj)
    .map((a) => ({
      id: str(a.id),
      name: str(a.name) ?? str(a.id) ?? "",
      value: str(a.value_name),
      source,
    }))
    .filter((a) => a.name && a.value);
}

function mapCondition(c: unknown): ListingData["condition"] {
  return c === "new" || c === "used" || c === "refurbished" || c === "not_specified" ? c : null;
}

function isInternational(item: Record<string, unknown>): boolean | null {
  const tags = arr(item.tags).map(String);
  if (tags.includes("cbt_item")) return true;
  const mode = str(item.international_delivery_mode);
  if (mode && mode !== "none") return true;
  if (mode === "none" || tags.length > 0) return false;
  return null;
}

export function mapItem(item: Record<string, unknown>): ListingData {
  const pictures = arr(item.pictures)
    .filter(isObj)
    .map((p) => str(p.secure_url) ?? "")
    .filter((u) => ALLOWED_IMAGE_HOST.test(u))
    .slice(0, 12);
  const addr = isObj(item.seller_address) ? item.seller_address : null;
  const state = addr && isObj(addr.state) ? str(addr.state.name) : null;
  const city = addr && isObj(addr.city) ? str(addr.city.name) : null;
  return {
    itemId: str(item.id),
    productId: str(item.catalog_product_id),
    sellerId: str(item.seller_id),
    title: str(item.title) ?? "",
    description: null,
    permalink: (() => {
      const p = str(item.permalink);
      return p && /^https:\/\/([a-z]+\.)?mercadolibre\.com\.ar\//.test(p) ? p : null;
    })(),
    pictures,
    categoryId: str(item.category_id),
    categoryName: null,
    condition: mapCondition(item.condition),
    price: num(item.price),
    currency: str(item.currency_id),
    availableQuantity: num(item.available_quantity),
    soldQuantity: num(item.sold_quantity),
    warranty: str(item.warranty),
    attributes: mapAttributes(item.attributes, "item"),
    catalogListing: typeof item.catalog_listing === "boolean" ? item.catalog_listing : null,
    dateCreated: str(item.date_created),
    international: isInternational(item),
    shippingOrigin: [city, state].filter(Boolean).join(", ") || null,
    status: str(item.status),
  };
}

const LEVELS: ReputationLevel[] = ["1_red", "2_orange", "3_yellow", "4_light_green", "5_green"];

export function mapSeller(u: Record<string, unknown>): SellerData {
  const rep = isObj(u.seller_reputation) ? u.seller_reputation : {};
  const tx = isObj(rep.transactions) ? rep.transactions : {};
  const ratings = isObj(tx.ratings) ? tx.ratings : {};
  const metrics = isObj(rep.metrics) ? rep.metrics : {};
  const m = (k: string) => (isObj(metrics[k]) ? (metrics[k] as Record<string, unknown>) : {});
  const level = str(rep.level_id);
  const status = isObj(u.status) ? u.status : {};
  const tags = arr(u.tags).map(String);
  const sales = m("sales");
  return {
    id: str(u.id),
    nickname: str(u.nickname),
    registrationDate: str(u.registration_date),
    countryId: str(u.country_id),
    reputationLevel: level && (LEVELS as string[]).includes(level) ? (level as ReputationLevel) : null,
    powerSellerStatus: str(rep.power_seller_status),
    transactionsTotal: num(tx.total),
    transactionsCompleted: num(tx.completed),
    transactionsCanceled: num(tx.canceled),
    ratingsPositive: num(ratings.positive),
    ratingsNegative: num(ratings.negative),
    ratingsNeutral: num(ratings.neutral),
    claimsRate: num(m("claims").rate),
    cancellationsRate: num(m("cancellations").rate),
    delayedHandlingRate: num(m("delayed_handling_time").rate),
    metricsSalesCompleted: num(sales.completed),
    metricsPeriod: str(sales.period) ?? str(m("claims").period),
    siteStatus: str(status.site_status),
    isOfficialStore: tags.includes("brand") || u.official_store_id != null ? true : tags.length > 0 ? false : null,
  };
}

function mapOffers(body: Record<string, unknown>): OfferCandidate[] {
  return arr(body.results)
    .filter(isObj)
    .map((o) => ({
      itemId: str(o.item_id) ?? "",
      sellerId: str(o.seller_id),
      price: num(o.price),
      currency: str(o.currency_id),
      condition: str(o.condition),
      international: (() => {
        const mode = str(o.international_delivery_mode);
        const tags = arr(o.tags).map(String);
        if (tags.includes("cbt_item")) return true;
        return mode ? mode !== "none" : null;
      })(),
    }))
    .filter((o) => isValidItemId(o.itemId));
}

async function fetchCatalogOffers(client: MeliClient, productId: string) {
  const res = await client.get(`/products/${productId}/items?limit=100`);
  if (res.status === 404) return { offers: [], total: 0 };
  const body = expectOk(res, "Ofertas del catálogo");
  return { offers: mapOffers(body), total: num(isObj(body.paging) ? body.paging.total : null) ?? 0 };
}

export interface FetchOptions {
  /** ID de la oferta elegida por el usuario cuando el enlace solo apuntaba al producto de catálogo. */
  chosenOfferId?: string | null;
  now?: () => Date;
}

/**
 * Obtiene todos los datos de una publicación, emitiendo el progreso REAL de cada etapa.
 * Si el enlace es de un producto de catálogo sin oferta identificable, NO elige una oferta
 * por su cuenta: emite `offer_selection_required` y termina.
 */
export async function fetchMercadoLibreBundle(
  ids: ParsedListingIds,
  client: MeliClient,
  emit: Emit,
  opts: FetchOptions = {},
): Promise<ListingBundle | null> {
  const now = opts.now ?? (() => new Date());
  const limitations: string[] = [...ids.warnings];
  const stage = (s: ProgressStage, status: "start" | "done" | "skipped" | "error", message?: string) =>
    emit({ type: "stage", stage: s, status, ...(message ? { message } : {}) });

  // ---- 1. Identificar publicación ----
  stage("identify", "start");
  let offerId = ids.selectedOfferId;
  if (!offerId && opts.chosenOfferId) {
    if (!isValidItemId(opts.chosenOfferId)) throw new AdapterError("OFFER_NOT_IDENTIFIED", "La oferta elegida no es válida.");
    offerId = opts.chosenOfferId;
  }
  const catalogId = ids.productId;
  if (!offerId) {
    if (catalogId) {
      const { offers } = await fetchCatalogOffers(client, catalogId);
      if (opts.chosenOfferId && !offers.some((o) => o.itemId === opts.chosenOfferId)) {
        throw new AdapterError("OFFER_NOT_IDENTIFIED", "La oferta elegida no pertenece a este producto de catálogo.");
      }
      stage("identify", "done", "Producto de catálogo sin oferta específica.");
      emit({
        type: "offer_selection_required",
        productId: catalogId,
        offers: offers.slice(0, 30).map(({ itemId, sellerId, price, currency, condition }) => ({ itemId, sellerId, price, currency, condition })),
        message:
          "El enlace apunta a un producto de catálogo con varias ofertas y no indica cuál. Elegí la oferta del vendedor que querés analizar (no se elige una automáticamente).",
      });
      return null;
    }
    throw new AdapterError("OFFER_NOT_IDENTIFIED", "No se pudo identificar la oferta exacta del enlace.");
  }
  const item = expectOk(await client.get(`/items/${offerId}`), "Publicación");
  const listing = mapItem(item);
  if (listing.itemId !== offerId) throw new AdapterError("UPSTREAM_ERROR", "La API devolvió una publicación distinta a la solicitada.");
  if (catalogId && listing.productId && listing.productId !== catalogId) {
    limitations.push(
      `La oferta ${offerId} pertenece al producto de catálogo ${listing.productId}, no al ${catalogId} del enlace. Se analiza la oferta indicada.`,
    );
  }
  stage("identify", "done", `Oferta ${offerId}`);

  // ---- 2. Vendedor ----
  stage("seller", "start");
  let seller: SellerData | null = null;
  if (listing.sellerId) {
    try {
      seller = mapSeller(expectOk(await client.get(`/users/${listing.sellerId}`), "Vendedor"));
      stage("seller", "done", seller.nickname ?? undefined);
    } catch (e) {
      limitations.push(`No se pudieron obtener los datos del vendedor: ${(e as Error).message}`);
      stage("seller", "error", "Datos del vendedor no disponibles");
    }
  } else {
    stage("seller", "skipped", "La publicación no informa vendedor");
  }

  // ---- 3. Especificaciones (descripción, categoría, ficha de catálogo) ----
  stage("specs", "start");
  const [descRes, catRes, prodRes] = await Promise.allSettled([
    client.get(`/items/${offerId}/description`),
    listing.categoryId ? client.get(`/categories/${listing.categoryId}`) : Promise.resolve(null),
    listing.productId ? client.get(`/products/${listing.productId}`) : Promise.resolve(null),
  ]);
  if (descRes.status === "fulfilled" && descRes.value.status === 200 && isObj(descRes.value.body)) {
    listing.description = str(descRes.value.body.plain_text)?.slice(0, 20_000) ?? null;
  } else {
    limitations.push("No se pudo obtener la descripción de la publicación.");
  }
  if (catRes.status === "fulfilled" && catRes.value && catRes.value.status === 200 && isObj(catRes.value.body)) {
    listing.categoryName = str(catRes.value.body.name);
  }
  if (prodRes.status === "fulfilled" && prodRes.value && prodRes.value.status === 200 && isObj(prodRes.value.body)) {
    const catalogAttrs = mapAttributes(prodRes.value.body.attributes, "catalog");
    // Se agregan los atributos del catálogo marcados como tales: pueden no haber sido cargados por el vendedor.
    const present = new Set(listing.attributes.map((a) => `${a.id ?? a.name}`));
    for (const a of catalogAttrs) if (!present.has(`${a.id ?? a.name}`)) listing.attributes.push(a);
  } else if (listing.productId) {
    limitations.push("No se pudo obtener la ficha del producto de catálogo.");
  }
  stage("specs", "done", `${listing.attributes.length} atributos`);

  // ---- 4. Muestra de precios ----
  stage("prices", "start");
  let priceSamples: ListingBundle["priceSamples"] = null;
  if (listing.productId) {
    try {
      const { offers } = await fetchCatalogOffers(client, listing.productId);
      const s: PriceSample[] = offers
        .filter((o) => o.price != null && o.currency)
        .map((o) => ({ itemId: o.itemId, sellerId: o.sellerId, price: o.price!, currency: o.currency!, condition: o.condition, international: o.international ?? null }));
      priceSamples = { method: `Ofertas de otros vendedores en el mismo producto de catálogo (${listing.productId})`, fetchedAt: now().toISOString(), samples: s };
      stage("prices", "done", `${s.length} ofertas`);
    } catch (e) {
      limitations.push(`No se pudo obtener la muestra de precios: ${(e as Error).message}`);
      stage("prices", "error", "Muestra de precios no disponible");
    }
  } else {
    limitations.push(
      "La publicación no está asociada a un producto de catálogo: no hay ofertas equivalentes verificables para comparar precios.",
    );
    stage("prices", "skipped", "Sin producto de catálogo para comparar");
  }

  return {
    marketplace: "mercadolibre_ar",
    identifiers: { ...ids, selectedOfferId: offerId, itemId: offerId },
    listing,
    seller,
    priceSamples,
    fetchedAt: now().toISOString(),
    limitations,
  };
}
