import type { AnalysisResult, ListingBundle, RiskLevel, RuleResult, ScoreBreakdownLine } from "@mercadofake/shared-types";
import { DEFAULT_CONFIG, RULE_DEFINITIONS, type EngineConfig, type RuleId } from "./config";
import { buildContext } from "./context";
import { RULES, type RuleOutcome } from "./rules";

export const ENGINE_VERSION = "1.0.0";

const EVALUATED = new Set(["PASS", "WARNING", "FAIL"]);

function factorFor(o: RuleOutcome, cfg: EngineConfig): number {
  if (o.riskFactor != null) return Math.max(0, Math.min(1, o.riskFactor));
  if (o.status === "FAIL") return 1;
  if (o.status === "WARNING") return cfg.warningFactor;
  return 0;
}

export function levelFor(score: number, cfg: EngineConfig): Exclude<RiskLevel, "insufficient"> {
  for (const l of cfg.levels) if (score >= l.min) return l.level;
  return "low";
}

export interface AnalyzeOptions {
  config?: EngineConfig;
  now?: Date;
}

/**
 * Ejecuta todas las reglas sobre un paquete de datos normalizado.
 *
 * - Índice de riesgo = puntos de riesgo / peso de las reglas efectivamente evaluadas.
 *   Las reglas UNKNOWN no suman ni restan: la falta de datos no se convierte en señal de seguridad.
 * - Cobertura = peso evaluado / peso aplicable (se excluyen NOT_APPLICABLE).
 * - Si la cobertura es menor al umbral, el índice es null ("Información insuficiente").
 */
export function analyze(bundle: ListingBundle, opts: AnalyzeOptions = {}): AnalysisResult {
  const cfg = opts.config ?? DEFAULT_CONFIG;
  const now = opts.now ?? new Date();
  const ctx = buildContext(bundle, cfg, now);

  const rules: RuleResult[] = [];
  let catalogIssueCounted = false;
  for (const id of Object.keys(RULE_DEFINITIONS) as RuleId[]) {
    const def = RULE_DEFINITIONS[id];
    const outcome = RULES[id](ctx);
    let factor = EVALUATED.has(outcome.status) ? factorFor(outcome, cfg) : 0;
    let explanation = outcome.explanation;
    if (outcome.catalogOnly && factor > 0) catalogIssueCounted = true;
    // Evitar doble conteo: si una regla de coherencia ya puntuó un error del catálogo, la regla de patrones lo informa sin sumar.
    if (id === "PAT_CATALOG_ANOMALY" && catalogIssueCounted && factor > 0) {
      factor = 0;
      explanation += " (Ya contabilizado en Coherencia del producto: no suma puntos adicionales.)";
    }
    rules.push({
      id,
      name: def.name,
      description: def.description,
      category: def.category,
      weight: def.weight,
      severity: def.severity,
      status: outcome.status,
      riskFactor: factor,
      evidence: outcome.evidence,
      source: outcome.source,
      explanation,
      points: round2(def.weight * factor),
    });
  }

  const applicable = rules.filter((r) => r.status !== "NOT_APPLICABLE");
  const evaluated = applicable.filter((r) => EVALUATED.has(r.status));
  const applicableWeight = sum(applicable.map((r) => r.weight));
  const evaluatedWeight = sum(evaluated.map((r) => r.weight));
  const points = sum(evaluated.map((r) => r.points));

  const coverage = applicableWeight > 0 ? round1((evaluatedWeight / applicableWeight) * 100) : 0;
  let raw = evaluatedWeight > 0 ? (points / evaluatedWeight) * 100 : 0;

  let floorApplied: AnalysisResult["floorApplied"] = null;
  for (const r of rules) {
    const floor = cfg.floors[r.id as RuleId];
    if (floor != null && r.status === "FAIL" && r.riskFactor >= 1 && raw < floor) {
      raw = floor;
      floorApplied = { ruleId: r.id, floor };
    }
  }
  raw = round1(Math.min(100, raw));

  const insufficient = coverage < cfg.coverageThreshold;
  const breakdown: ScoreBreakdownLine[] = rules.map((r) => ({
    ruleId: r.id,
    name: r.name,
    status: r.status,
    weight: r.weight,
    riskFactor: r.riskFactor,
    points: r.points,
    countsForCoverage: EVALUATED.has(r.status),
  }));

  return {
    version: `${ENGINE_VERSION}+cfg${cfg.version}`,
    analyzedAt: now.toISOString(),
    bundle,
    rules,
    riskScore: insufficient ? null : raw,
    rawRiskScore: raw,
    coverage,
    level: insufficient ? "insufficient" : levelFor(raw, cfg),
    floorApplied,
    counts: {
      alerts: rules.filter((r) => r.status === "FAIL" || r.status === "WARNING").length,
      passed: rules.filter((r) => r.status === "PASS").length,
      pending: rules.filter((r) => r.status === "UNKNOWN").length,
      notApplicable: rules.filter((r) => r.status === "NOT_APPLICABLE").length,
    },
    breakdown,
    detectedModel: ctx.titleModel?.model ? { id: ctx.titleModel.model.id, name: ctx.titleModel.model.name } : null,
    priceStats: ctx.price.stats,
  };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round1 = (x: number) => Math.round(x * 10) / 10;
const round2 = (x: number) => Math.round(x * 100) / 100;
