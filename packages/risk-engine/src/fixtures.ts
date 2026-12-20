/**
 * Datos de prueba FICTICIOS. Solo se usan en tests y en el "modo demostración"
 * explícitamente identificado de la interfaz. Nunca en análisis reales.
 */
import type { ListingBundle, ListingData, ParsedListingIds, PriceSample, SellerData } from "@mercadofake/shared-types";

const ids = (over: Partial<ParsedListingIds> = {}): ParsedListingIds => ({
  normalizedUrl: "https://articulo.mercadolibre.com.ar/MLA-000000001-demo-_JM",
  host: "articulo.mercadolibre.com.ar",
  kind: "item",
  itemId: "MLA000000001",
  productId: null,
  userProductId: null,
  wid: null,
  itemIdParam: null,
  pdpFilterItemId: null,
  sellerIdParam: null,
  selectedOfferId: "MLA000000001",
  warnings: [],
  ...over,
});

export const baseListing = (over: Partial<ListingData> = {}): ListingData => ({
  itemId: "MLA000000001",
  productId: null,
  sellerId: "1001",
  title: "Placa De Video Asus Dual Geforce Rtx 4060 8gb Gddr6",
  description: "Placa de video nueva, sellada, con factura A/B y garantía oficial de 3 años.",
  permalink: "https://articulo.mercadolibre.com.ar/MLA-000000001-demo-_JM",
  pictures: [],
  categoryId: "MLA1658",
  categoryName: "Placas de Video",
  condition: "new",
  price: 520000,
  currency: "ARS",
  availableQuantity: 5,
  soldQuantity: 50,
  warranty: "Garantía de fábrica: 36 meses",
  attributes: [
    { id: "BRAND", name: "Marca", value: "ASUS", source: "item" },
    { id: "MODEL", name: "Modelo", value: "RTX 4060", source: "item" },
    { id: null, name: "Capacidad de memoria", value: "8 GB", source: "item" },
    { id: null, name: "Tipo de memoria", value: "GDDR6", source: "item" },
  ],
  catalogListing: false,
  dateCreated: "2025-03-01T00:00:00.000Z",
  international: false,
  shippingOrigin: "Buenos Aires",
  status: "active",
  ...over,
});

export const goodSeller = (over: Partial<SellerData> = {}): SellerData => ({
  id: "1001",
  nickname: "TIENDA_DEMO",
  registrationDate: "2018-05-10T00:00:00.000Z",
  countryId: "AR",
  reputationLevel: "5_green",
  powerSellerStatus: "platinum",
  transactionsTotal: 15000,
  transactionsCompleted: 14800,
  transactionsCanceled: 200,
  ratingsPositive: 0.97,
  ratingsNegative: 0.02,
  ratingsNeutral: 0.01,
  claimsRate: 0.004,
  cancellationsRate: 0.002,
  delayedHandlingRate: 0.01,
  metricsSalesCompleted: 1200,
  metricsPeriod: "60 days",
  siteStatus: "active",
  isOfficialStore: false,
  ...over,
});

export const newSeller = (over: Partial<SellerData> = {}): SellerData =>
  goodSeller({
    id: "2002",
    nickname: "VENDEDOR_DEMO_NUEVO",
    registrationDate: "2026-11-29T00:00:00.000Z",
    reputationLevel: null,
    powerSellerStatus: null,
    transactionsTotal: 0,
    transactionsCompleted: 0,
    transactionsCanceled: 0,
    claimsRate: null,
    cancellationsRate: null,
    delayedHandlingRate: null,
    metricsSalesCompleted: 0,
    ...over,
  });

export const samples = (median: number, n = 10, extra: PriceSample[] = []): PriceSample[] => {
  const out: PriceSample[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      itemId: `MLA90000000${i}`,
      sellerId: `s${i}`,
      price: Math.round(median * (0.92 + (i / (n - 1)) * 0.16)),
      currency: "ARS",
      condition: "new",
      international: false,
    });
  }
  return [...out, ...extra];
};

export const bundle = (over: Partial<ListingBundle> = {}): ListingBundle => ({
  marketplace: "mercadolibre_ar",
  identifiers: ids(),
  listing: baseListing(),
  seller: goodSeller(),
  priceSamples: { method: "Ofertas del mismo producto de catálogo (demo)", fetchedAt: "2026-12-19T00:00:00.000Z", samples: samples(520000) },
  fetchedAt: "2026-12-19T00:00:00.000Z",
  limitations: [],
  ...over,
});

/** El ejemplo del enunciado: RTX 5070 con marca Genérica, 1 GB DDR3. */
export const DEMO_SCAM: ListingBundle = bundle({
  demo: true,
  identifiers: ids({
    kind: "catalog_offer",
    productId: "MLA000000099",
    normalizedUrl: "https://www.mercadolibre.com.ar/demo/p/MLA000000099?pdp_filters=item_id%3AMLA000000002",
    itemId: "MLA000000002",
    selectedOfferId: "MLA000000002",
    pdpFilterItemId: "MLA000000002",
  }),
  listing: baseListing({
    itemId: "MLA000000002",
    productId: "MLA000000099",
    sellerId: "2002",
    title: "MSI GeForce RTX 5070 Ventus 2X OC White 12GB",
    description: "Producto nuevo. Consultar disponibilidad antes de comprar. Envíos a todo el país.",
    price: 410000,
    availableQuantity: 100,
    soldQuantity: 0,
    permalink: null,
    attributes: [
      { id: "BRAND", name: "Marca", value: "Genérica", source: "item" },
      { id: null, name: "Memoria", value: "1 GB", source: "item" },
      { id: null, name: "Tipo de memoria", value: "DDR3", source: "item" },
    ],
  }),
  seller: newSeller(),
  priceSamples: { method: "Ofertas del mismo producto de catálogo (demo)", fetchedAt: "2026-12-19T00:00:00.000Z", samples: samples(1150000) },
  limitations: ["Datos ficticios de demostración: no corresponden a una publicación real."],
});

export const DEMO_LEGIT: ListingBundle = bundle({ demo: true, limitations: ["Datos ficticios de demostración: no corresponden a una publicación real."] });
