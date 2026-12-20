/**
 * Tipos compartidos de MercadoFake.
 * Todo dato proveniente de una publicación es externo y no confiable.
 * Un campo `null` significa "no disponible", nunca "valor neutro".
 */

export type DataSource =
  | "item" // atributos cargados en la publicación del vendedor
  | "catalog" // ficha técnica del producto de catálogo de Mercado Libre
  | "seller"
  | "description"
  | "price_sample"
  | "manual" // ingresado por el usuario en modo manual
  | "url";

export interface ListingAttribute {
  id: string | null;
  name: string;
  value: string | null;
  /** De dónde viene el atributo: publicación del vendedor o catálogo compartido. */
  source: "item" | "catalog" | "manual";
}

export interface ListingData {
  itemId: string | null;
  productId: string | null;
  sellerId: string | null;
  title: string;
  description: string | null;
  permalink: string | null;
  pictures: string[];
  categoryId: string | null;
  categoryName: string | null;
  condition: "new" | "used" | "refurbished" | "not_specified" | null;
  price: number | null;
  currency: string | null;
  availableQuantity: number | null;
  soldQuantity: number | null;
  warranty: string | null;
  attributes: ListingAttribute[];
  catalogListing: boolean | null;
  dateCreated: string | null;
  /** true si el envío o la venta es internacional (CBT). No se penaliza por sí solo. */
  international: boolean | null;
  shippingOrigin: string | null;
  status: string | null;
}

export type ReputationLevel = "1_red" | "2_orange" | "3_yellow" | "4_light_green" | "5_green";

export interface SellerData {
  id: string | null;
  nickname: string | null;
  registrationDate: string | null;
  countryId: string | null;
  reputationLevel: ReputationLevel | null;
  powerSellerStatus: string | null;
  transactionsTotal: number | null;
  transactionsCompleted: number | null;
  transactionsCanceled: number | null;
  ratingsPositive: number | null;
  ratingsNegative: number | null;
  ratingsNeutral: number | null;
  /** Tasas en fracción (0.02 = 2%) según métricas oficiales del período informado. */
  claimsRate: number | null;
  cancellationsRate: number | null;
  delayedHandlingRate: number | null;
  metricsSalesCompleted: number | null;
  metricsPeriod: string | null;
  siteStatus: string | null;
  isOfficialStore: boolean | null;
}

export interface PriceSample {
  itemId: string;
  sellerId: string | null;
  price: number;
  currency: string;
  condition: string | null;
  international: boolean | null;
}

export interface PriceSampleSet {
  /** Cómo se obtuvo la muestra (ej. "ofertas del mismo producto de catálogo"). */
  method: string;
  fetchedAt: string;
  samples: PriceSample[];
}

export interface OfferCandidate {
  itemId: string;
  sellerId: string | null;
  price: number | null;
  currency: string | null;
  condition: string | null;
  international?: boolean | null;
}

/** Paquete de datos normalizado que entrega un adaptador de marketplace. */
export interface ListingBundle {
  marketplace: "mercadolibre_ar" | "manual";
  identifiers: ParsedListingIds;
  listing: ListingData;
  seller: SellerData | null;
  priceSamples: PriceSampleSet | null;
  fetchedAt: string;
  /** Limitaciones conocidas de esta obtención de datos (se muestran al usuario). */
  limitations: string[];
  demo?: boolean;
}

export interface ParsedListingIds {
  /** URL normalizada (sin tracking) o null en modo manual. */
  normalizedUrl: string | null;
  host: string | null;
  kind: "item" | "catalog_offer" | "catalog_product" | "short_link" | "user_product" | "manual";
  itemId: string | null;
  productId: string | null;
  /** Identificador de user product (MLAU...) si aparece. */
  userProductId: string | null;
  wid: string | null;
  itemIdParam: string | null;
  pdpFilterItemId: string | null;
  sellerIdParam: string | null;
  /** El ID de la oferta exacta a analizar, si se pudo determinar sin ambigüedad. */
  selectedOfferId: string | null;
  warnings: string[];
}

// ---------------- Motor de reglas ----------------

export type RuleStatus = "PASS" | "WARNING" | "FAIL" | "UNKNOWN" | "NOT_APPLICABLE";
export type Severity = "low" | "medium" | "high" | "critical";
export type RuleCategory = "coherence" | "seller" | "price" | "content" | "patterns";

export interface Evidence {
  label: string;
  published?: string | null;
  expected?: string | null;
  source: DataSource;
  detail?: string;
  /** true si este dato puntual contradice lo esperado. */
  mismatch?: boolean;
}

export interface RuleResult {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  weight: number;
  severity: Severity;
  status: RuleStatus;
  /** 0..1 — fracción del peso que se aplica como riesgo (FAIL suele ser 1, WARNING 0.5, tramos de precio intermedios). */
  riskFactor: number;
  evidence: Evidence[];
  source: DataSource[];
  explanation: string;
  /** Puntos de riesgo efectivamente aportados (weight * riskFactor) si fue evaluada. */
  points: number;
}

export type RiskLevel = "low" | "moderate" | "considerable" | "high" | "critical" | "insufficient";

export interface ScoreBreakdownLine {
  ruleId: string;
  name: string;
  status: RuleStatus;
  weight: number;
  riskFactor: number;
  points: number;
  countsForCoverage: boolean;
}

export interface AnalysisResult {
  version: string;
  analyzedAt: string;
  bundle: ListingBundle;
  rules: RuleResult[];
  riskScore: number | null; // null cuando la cobertura es insuficiente
  rawRiskScore: number; // valor calculado aunque la cobertura sea baja (para transparencia)
  coverage: number;
  level: RiskLevel;
  floorApplied: { ruleId: string; floor: number } | null;
  counts: { alerts: number; passed: number; pending: number; notApplicable: number };
  breakdown: ScoreBreakdownLine[];
  detectedModel: { id: string; name: string } | null;
  priceStats: PriceStats | null;
}

export interface PriceStats {
  method: string;
  fetchedAt: string;
  sampleSize: number;
  usedSamples: number;
  excludedOutliers: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  currency: string;
  deviation: number; // fracción: -0.35 = 35% por debajo de la mediana
}

// ---------------- API ----------------

export type ProgressStage =
  | "identify"
  | "seller"
  | "specs"
  | "coherence"
  | "prices"
  | "score";

export type StreamEvent =
  | { type: "stage"; stage: ProgressStage; status: "start" | "done" | "skipped" | "error"; message?: string }
  | { type: "offer_selection_required"; productId: string; offers: OfferCandidate[]; message: string }
  | { type: "result"; bundle: ListingBundle }
  | { type: "error"; code: ApiErrorCode; message: string };

export type ApiErrorCode =
  | "INVALID_URL"
  | "DOMAIN_NOT_ALLOWED"
  | "UNSUPPORTED_URL"
  | "NOT_FOUND"
  | "ACCESS_DENIED"
  | "UPSTREAM_ERROR"
  | "BACKEND_NOT_CONFIGURED"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "OFFER_NOT_IDENTIFIED";
