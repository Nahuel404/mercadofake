import type { ListingAttribute, ListingBundle, PriceSample, ReputationLevel } from "@mercadofake/shared-types";

/**
 * Modo de análisis manual: el usuario transcribe los datos que ve en la publicación.
 * Los campos vacíos quedan como "no disponible" (null), nunca como valores neutros.
 */
export interface ManualInput {
  title: string;
  description?: string;
  price?: number | null;
  condition?: "new" | "used" | "refurbished" | null;
  brand?: string;
  model?: string;
  memorySize?: string;
  memoryType?: string;
  sellerNickname?: string;
  sellerAccountAgeDays?: number | null;
  sellerCompletedSales?: number | null;
  sellerReputation?: ReputationLevel | null;
  sellerClaimsPct?: number | null;
  sellerCancellationsPct?: number | null;
  /** Precios de publicaciones equivalentes que el usuario comparó manualmente (ARS). */
  comparablePrices?: number[];
  url?: string | null;
}

const blank = (s: string | undefined | null) => (s && s.trim() ? s.trim() : null);

export function buildManualBundle(input: ManualInput, now: Date = new Date()): ListingBundle {
  const attrs: ListingAttribute[] = [];
  const add = (id: string | null, name: string, value: string | undefined) => {
    const v = blank(value);
    if (v) attrs.push({ id, name, value: v, source: "manual" });
  };
  add("BRAND", "Marca", input.brand);
  add("MODEL", "Modelo", input.model);
  add(null, "Capacidad de memoria", input.memorySize);
  add(null, "Tipo de memoria", input.memoryType);

  const hasSeller =
    blank(input.sellerNickname) != null ||
    input.sellerAccountAgeDays != null ||
    input.sellerCompletedSales != null ||
    input.sellerReputation != null ||
    input.sellerClaimsPct != null ||
    input.sellerCancellationsPct != null;

  const regDate =
    input.sellerAccountAgeDays != null && Number.isFinite(input.sellerAccountAgeDays)
      ? new Date(now.getTime() - input.sellerAccountAgeDays * 86_400_000).toISOString()
      : null;

  const prices = (input.comparablePrices ?? []).filter((p) => Number.isFinite(p) && p > 0);
  const samples: PriceSample[] = prices.map((p, i) => ({
    itemId: `MANUAL${i}`,
    sellerId: null,
    price: p,
    currency: "ARS",
    condition: null,
    international: null,
  }));

  return {
    marketplace: "manual",
    identifiers: {
      normalizedUrl: blank(input.url ?? null),
      host: null,
      kind: "manual",
      itemId: null,
      productId: null,
      userProductId: null,
      wid: null,
      itemIdParam: null,
      pdpFilterItemId: null,
      sellerIdParam: null,
      selectedOfferId: null,
      warnings: [],
    },
    listing: {
      itemId: null,
      productId: null,
      sellerId: null,
      title: input.title.trim(),
      description: blank(input.description),
      permalink: null,
      pictures: [],
      categoryId: null,
      categoryName: null,
      condition: input.condition ?? null,
      price: input.price != null && input.price > 0 ? input.price : null,
      currency: input.price != null ? "ARS" : null,
      availableQuantity: null,
      soldQuantity: null,
      warranty: null,
      attributes: attrs,
      catalogListing: null,
      dateCreated: null,
      international: null,
      shippingOrigin: null,
      status: null,
    },
    seller: hasSeller
      ? {
          id: null,
          nickname: blank(input.sellerNickname),
          registrationDate: regDate,
          countryId: null,
          reputationLevel: input.sellerReputation ?? null,
          powerSellerStatus: null,
          transactionsTotal: input.sellerCompletedSales ?? null,
          transactionsCompleted: input.sellerCompletedSales ?? null,
          transactionsCanceled: null,
          ratingsPositive: null,
          ratingsNegative: null,
          ratingsNeutral: null,
          claimsRate: input.sellerClaimsPct != null ? input.sellerClaimsPct / 100 : null,
          cancellationsRate: input.sellerCancellationsPct != null ? input.sellerCancellationsPct / 100 : null,
          delayedHandlingRate: null,
          metricsSalesCompleted: input.sellerCompletedSales ?? null,
          metricsPeriod: null,
          siteStatus: null,
          isOfficialStore: null,
        }
      : null,
    priceSamples: samples.length ? { method: "Precios comparables ingresados manualmente", fetchedAt: now.toISOString(), samples } : null,
    fetchedAt: now.toISOString(),
    limitations: ["Análisis manual: los datos fueron transcritos por el usuario y no se verificaron contra la API de Mercado Libre."],
  };
}
