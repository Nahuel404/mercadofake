export { analyze, levelFor, ENGINE_VERSION, type AnalyzeOptions } from "./engine";
export { DEFAULT_CONFIG, RULE_DEFINITIONS, type EngineConfig, type RuleId, type RuleDefinition } from "./config";
export { computePriceStats, quantile } from "./price";
export { RULES } from "./rules";

export const LEVEL_LABELS: Record<string, string> = {
  low: "Riesgo bajo",
  moderate: "Riesgo moderado",
  considerable: "Riesgo considerable",
  high: "Riesgo alto",
  critical: "Riesgo crítico",
  insufficient: "Información insuficiente",
};

export const CATEGORY_LABELS: Record<string, string> = {
  coherence: "Coherencia del producto",
  seller: "Historial del vendedor",
  price: "Precio",
  content: "Contenido de la publicación",
  patterns: "Patrones anómalos",
};
