import type { ParsedListingIds } from "@mercadofake/shared-types";

/** Dominios oficiales de Mercado Libre Argentina aceptados como publicación. */
export const LISTING_HOSTS = [
  "mercadolibre.com.ar",
  "www.mercadolibre.com.ar",
  "articulo.mercadolibre.com.ar",
] as const;

/** Dominios de enlaces cortos oficiales: requieren resolución del lado del backend. */
export const SHORT_LINK_HOSTS = ["meli.la"] as const;

export const MAX_URL_LENGTH = 2048;

/** Parámetros de tracking que se eliminan de la URL normalizada. */
const TRACKING_PARAMS = /^(utm_|matt_|tracking_id$|searchVariation$|position$|search_layout$|type$|reco_|c_id$|c_uid$|c_element|c_campaign|c_label|c_global_position$|deal_print_id$|polycard_client$|is_advertising$|ad_|sid$|source$|from$|_gl$|fbclid$|gclid$|ref$)/;

const ITEM_ID_RE = /^MLA\d{6,13}$/;
const ITEM_IN_PATH_RE = /(?:^|\/)MLA-?(\d{6,13})(?=[-_/]|$)/i;
const PRODUCT_IN_PATH_RE = /\/p\/(MLA\d{6,13})(?:[/?#]|$)/i;
const USER_PRODUCT_IN_PATH_RE = /\/up\/(MLAU\d{6,13})(?:[/?#]|$)/i;

export class UrlValidationError extends Error {
  constructor(
    public readonly code: "INVALID_URL" | "DOMAIN_NOT_ALLOWED" | "UNSUPPORTED_URL",
    message: string,
  ) {
    super(message);
    this.name = "UrlValidationError";
  }
}

function normalizeId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/^MLA-?/, "MLA");
  return ITEM_ID_RE.test(cleaned) ? cleaned : null;
}

/** Extrae `item_id:MLA...` de pdp_filters (formato `clave:valor|clave:valor` o separado por comas). */
export function extractPdpFilterItemId(pdpFilters: string | null): string | null {
  if (!pdpFilters) return null;
  const decoded = safeDecode(pdpFilters);
  const m = decoded.match(/item_id[:=](MLA-?\d{6,13})/i);
  return m ? normalizeId(m[1]) : null;
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

export function isAllowedListingHost(host: string): boolean {
  return (LISTING_HOSTS as readonly string[]).includes(host.toLowerCase());
}

export function isShortLinkHost(host: string): boolean {
  return (SHORT_LINK_HOSTS as readonly string[]).includes(host.toLowerCase());
}

/** Valida la forma de la URL sin red. Lanza UrlValidationError con mensajes en español. */
export function validateUrl(input: string): URL {
  const trimmed = (input ?? "").trim();
  if (!trimmed) throw new UrlValidationError("INVALID_URL", "Pegá el enlace de una publicación.");
  if (trimmed.length > MAX_URL_LENGTH) throw new UrlValidationError("INVALID_URL", "El enlace es demasiado largo.");
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new UrlValidationError("INVALID_URL", "No parece un enlace válido.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UrlValidationError("INVALID_URL", "Solo se aceptan enlaces http(s).");
  }
  if (url.username || url.password) throw new UrlValidationError("INVALID_URL", "El enlace no puede incluir credenciales.");
  if (url.port) throw new UrlValidationError("INVALID_URL", "El enlace no puede indicar un puerto.");
  const host = url.hostname.toLowerCase();
  if (!isAllowedListingHost(host) && !isShortLinkHost(host)) {
    throw new UrlValidationError(
      "DOMAIN_NOT_ALLOWED",
      "Solo se aceptan publicaciones de Mercado Libre Argentina (mercadolibre.com.ar) o enlaces cortos oficiales (meli.la).",
    );
  }
  url.protocol = "https:";
  return url;
}

/**
 * Analiza una URL de Mercado Libre Argentina y separa los identificadores.
 * Nunca hace peticiones de red. Los enlaces cortos se devuelven como `short_link`
 * para que el backend los resuelva validando cada redirección.
 */
export function parseListingUrl(input: string): ParsedListingIds {
  const url = validateUrl(input);
  const host = url.hostname.toLowerCase();
  const warnings: string[] = [];

  if (isShortLinkHost(host)) {
    if (!/^\/[A-Za-z0-9_-]{3,64}\/?$/.test(url.pathname)) {
      throw new UrlValidationError("UNSUPPORTED_URL", "El enlace corto no tiene el formato esperado.");
    }
    return {
      normalizedUrl: `https://${host}${url.pathname}`,
      host,
      kind: "short_link",
      itemId: null,
      productId: null,
      userProductId: null,
      wid: null,
      itemIdParam: null,
      pdpFilterItemId: null,
      sellerIdParam: null,
      selectedOfferId: null,
      warnings,
    };
  }

  const params = url.searchParams;
  // Algunos enlaces compartidos llevan parámetros en el hash (#wid=...&sid=...).
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
  const getParam = (k: string) => params.get(k) ?? hashParams.get(k);

  const path = safeDecode(url.pathname);
  const productMatch = path.match(PRODUCT_IN_PATH_RE);
  const userProductMatch = path.match(USER_PRODUCT_IN_PATH_RE);
  const productId = productMatch ? normalizeId(productMatch[1]) : null;
  const userProductId = userProductMatch ? userProductMatch[1]!.toUpperCase() : null;

  let pathItemId: string | null = null;
  if (!productMatch && !userProductMatch) {
    const im = path.match(ITEM_IN_PATH_RE);
    if (im) pathItemId = normalizeId(`MLA${im[1]}`);
  }

  const wid = normalizeId(getParam("wid"));
  const itemIdParam = normalizeId(getParam("item_id"));
  const pdpFilterItemId = extractPdpFilterItemId(getParam("pdp_filters"));
  const sellerRaw = getParam("seller_id");
  const sellerIdParam = sellerRaw && /^\d{1,15}$/.test(sellerRaw) ? sellerRaw : null;

  const offerCandidates = [pathItemId, wid, itemIdParam, pdpFilterItemId].filter((x): x is string => !!x);
  const distinct = [...new Set(offerCandidates)];
  let selectedOfferId: string | null = null;
  if (distinct.length === 1) {
    selectedOfferId = distinct[0]!;
  } else if (distinct.length > 1) {
    // Prioridad: ID en la ruta > wid > item_id > pdp_filters. Se informa la ambigüedad.
    selectedOfferId = pathItemId ?? wid ?? itemIdParam ?? pdpFilterItemId;
    warnings.push(
      `El enlace contiene varios identificadores de oferta distintos (${distinct.join(", ")}). Se analiza ${selectedOfferId}.`,
    );
  }

  let kind: ParsedListingIds["kind"];
  if (productId) kind = selectedOfferId ? "catalog_offer" : "catalog_product";
  else if (userProductId) kind = selectedOfferId ? "catalog_offer" : "user_product";
  else if (selectedOfferId) kind = "item";
  else {
    throw new UrlValidationError(
      "UNSUPPORTED_URL",
      "No se encontró un identificador de publicación (MLA...) en el enlace. Verificá que sea una publicación y no un listado de búsqueda.",
    );
  }

  // URL normalizada sin tracking: conservamos solo los parámetros que identifican la oferta.
  const clean = new URL(`https://${host}${url.pathname}`);
  for (const [k, v] of params) {
    if (TRACKING_PARAMS.test(k)) continue;
    if (["wid", "item_id", "pdp_filters", "seller_id"].includes(k)) clean.searchParams.set(k, v);
  }
  if (!params.get("wid") && wid) clean.searchParams.set("wid", wid);

  return {
    normalizedUrl: clean.toString(),
    host,
    kind,
    itemId: pathItemId ?? selectedOfferId,
    productId,
    userProductId,
    wid,
    itemIdParam,
    pdpFilterItemId,
    sellerIdParam,
    selectedOfferId,
    warnings,
  };
}

export function isValidItemId(id: string): boolean {
  return ITEM_ID_RE.test(id);
}
