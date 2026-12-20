import type { RuleCategory, Severity } from "@mercadofake/shared-types";

/**
 * Configuración del motor. Todos los pesos y umbrales viven aquí para poder
 * calibrarlos en el futuro con datos reales etiquetados, sin tocar las reglas.
 */
export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  weight: number;
  severity: Severity;
}

export const RULE_DEFINITIONS = {
  // A. Coherencia del producto — 40
  COH_MEMORY_SIZE: { name: "Memoria compatible con el modelo", category: "coherence", weight: 15, severity: "critical", description: "Compara la capacidad de VRAM publicada con las variantes oficiales del modelo." },
  COH_BRAND: { name: "Marca coherente", category: "coherence", weight: 10, severity: "high", description: "Compara la marca del atributo con la marca ensambladora mencionada en el título." },
  COH_MODEL: { name: "Modelo existente y coherente", category: "coherence", weight: 10, severity: "high", description: "Verifica que el modelo exista como placa desktop y que el atributo de modelo no contradiga al título." },
  COH_TECH_OTHER: { name: "Otras especificaciones técnicas", category: "coherence", weight: 5, severity: "medium", description: "Tipo de memoria, fabricante del chip y bus contra la ficha oficial." },
  // B. Historial del vendedor — 25
  SEL_REPUTATION: { name: "Reputación del vendedor", category: "seller", weight: 8, severity: "high", description: "Nivel de reputación oficial (termómetro) del vendedor." },
  SEL_CLAIMS: { name: "Proporción de reclamos", category: "seller", weight: 7, severity: "high", description: "Tasa de reclamos sobre ventas del período informado por Mercado Libre." },
  SEL_CANCELLATIONS: { name: "Cancelaciones", category: "seller", weight: 4, severity: "medium", description: "Tasa de ventas canceladas por el vendedor." },
  SEL_NEW_ACCOUNT: { name: "Trayectoria de la cuenta", category: "seller", weight: 4, severity: "medium", description: "Cuenta reciente combinada con escasas operaciones." },
  SEL_IDENTITY: { name: "Identidad comercial", category: "seller", weight: 2, severity: "medium", description: "Estado de la cuenta y coincidencia del vendedor indicado en el enlace." },
  // C. Precio — 15
  PRICE_DEVIATION: { name: "Precio frente a ofertas equivalentes", category: "price", weight: 15, severity: "high", description: "Desvío respecto de la mediana de ofertas comparables (tramos mutuamente excluyentes)." },
  // D. Contenido — 10
  CNT_TITLE_DESC: { name: "Título y descripción coherentes", category: "content", weight: 2, severity: "medium", description: "La descripción no contradice el modelo anunciado en el título." },
  CNT_ACCESSORY_AS_PRODUCT: { name: "Accesorio anunciado como producto", category: "content", weight: 2, severity: "critical", description: "Detecta cajas vacías, fotos ilustrativas o accesorios vendidos como la placa." },
  CNT_KEYWORD_STUFFING: { name: "Uso engañoso de palabras clave", category: "content", weight: 2, severity: "low", description: "Título con varios modelos distintos para aparecer en más búsquedas." },
  CNT_CONDITION: { name: "Condición coherente", category: "content", weight: 2, severity: "medium", description: "La condición declarada no contradice el texto (usado, reparado, sin funcionar)." },
  CNT_OFF_PLATFORM: { name: "Pagos o contacto por fuera de la plataforma", category: "content", weight: 2, severity: "critical", description: "Pedidos de WhatsApp, transferencias, CBU/alias u otros medios externos." },
  // E. Patrones anómalos — 10
  PAT_LOW_PRICE_CLUSTER: { name: "Ofertas anómalas agrupadas", category: "patterns", weight: 2.5, severity: "medium", description: "Varias ofertas del mismo producto con precios anómalamente bajos." },
  PAT_SHARED_ERRORS: { name: "Errores compartidos entre vendedores", category: "patterns", weight: 2.5, severity: "medium", description: "Mismos errores poco comunes en publicaciones de distintos vendedores." },
  PAT_CATALOG_ANOMALY: { name: "Ficha de catálogo con anomalías", category: "patterns", weight: 2.5, severity: "medium", description: "La ficha compartida del catálogo contradice las especificaciones oficiales." },
  PAT_AUTOMATED: { name: "Patrones de publicación automatizada", category: "patterns", weight: 2.5, severity: "low", description: "Stock masivo en cuenta nueva sin ventas u otros indicios de carga masiva." },
} as const satisfies Record<string, Omit<RuleDefinition, "id">>;

export type RuleId = keyof typeof RULE_DEFINITIONS;

export interface EngineConfig {
  version: string;
  warningFactor: number;
  coverageThreshold: number;
  levels: { min: number; level: "low" | "moderate" | "considerable" | "high" | "critical" }[];
  /** Piso de riesgo cuando ciertas reglas fallan con evidencia de la propia publicación. */
  floors: Partial<Record<RuleId, number>>;
  price: {
    minSamples: number;
    iqrMultiplier: number;
    tiers: { minBelow: number; maxBelow: number; points: number }[];
    clusterThreshold: number;
  };
  seller: {
    claimsWarning: number;
    claimsFail: number;
    cancellationsWarning: number;
    cancellationsFail: number;
    minSalesForRates: number;
    newAccountDays: number;
    newAccountMaxSales: number;
    youngAccountDays: number;
    youngAccountMaxSales: number;
  };
  automation: { massiveStock: number; newAccountDays: number };
}

export const DEFAULT_CONFIG: EngineConfig = {
  version: "1.0.0",
  warningFactor: 0.5,
  coverageThreshold: 40,
  levels: [
    { min: 80, level: "critical" },
    { min: 60, level: "high" },
    { min: 40, level: "considerable" },
    { min: 20, level: "moderate" },
    { min: 0, level: "low" },
  ],
  floors: { COH_MEMORY_SIZE: 60, CNT_OFF_PLATFORM: 60, CNT_ACCESSORY_AS_PRODUCT: 60 },
  price: {
    minSamples: 5,
    iqrMultiplier: 1.5,
    tiers: [
      { minBelow: 0.5, maxBelow: Infinity, points: 15 },
      { minBelow: 0.4, maxBelow: 0.5, points: 12 },
      { minBelow: 0.3, maxBelow: 0.4, points: 8 },
      { minBelow: 0.2, maxBelow: 0.3, points: 4 },
    ],
    clusterThreshold: 0.4,
  },
  seller: {
    claimsWarning: 0.02,
    claimsFail: 0.04,
    cancellationsWarning: 0.015,
    cancellationsFail: 0.03,
    minSalesForRates: 10,
    newAccountDays: 90,
    newAccountMaxSales: 10,
    youngAccountDays: 180,
    youngAccountMaxSales: 5,
  },
  automation: { massiveStock: 50, newAccountDays: 90 },
};
