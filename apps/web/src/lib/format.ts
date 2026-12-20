import type { RiskLevel, RuleStatus } from "@mercadofake/shared-types";

export const money = (n: number | null | undefined, cur = "ARS") =>
  n == null ? "—" : new Intl.NumberFormat("es-AR", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n);

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export const pct = (n: number) => `${Math.round(n)}%`;

export const LEVEL: Record<RiskLevel, { label: string; color: string; bg: string }> = {
  low: { label: "Riesgo bajo", color: "#00A650", bg: "rgb(0 166 80 / 0.1)" },
  moderate: { label: "Riesgo moderado", color: "#8a7a00", bg: "rgb(255 230 0 / 0.25)" },
  considerable: { label: "Riesgo considerable", color: "#b36b00", bg: "rgb(255 159 0 / 0.15)" },
  high: { label: "Riesgo alto", color: "#e0561a", bg: "rgb(242 100 50 / 0.12)" },
  critical: { label: "Riesgo crítico", color: "#F23D4F", bg: "rgb(242 61 79 / 0.12)" },
  insufficient: { label: "Información insuficiente", color: "#666666", bg: "rgb(0 0 0 / 0.06)" },
};

export function colorForScore(s: number): string {
  if (s >= 80) return "#F23D4F";
  if (s >= 60) return "#f2643a";
  if (s >= 40) return "#FF9F00";
  if (s >= 20) return "#e6c700";
  return "#00A650";
}

export const STATUS: Record<RuleStatus, { label: string; color: string; bg: string }> = {
  PASS: { label: "Correcto", color: "#00A650", bg: "rgb(0 166 80 / 0.1)" },
  WARNING: { label: "Advertencia", color: "#b36b00", bg: "rgb(255 159 0 / 0.15)" },
  FAIL: { label: "Alerta", color: "#d42a3c", bg: "rgb(242 61 79 / 0.12)" },
  UNKNOWN: { label: "Sin verificar", color: "#666", bg: "rgb(0 0 0 / 0.06)" },
  NOT_APPLICABLE: { label: "No aplica", color: "#999", bg: "rgb(0 0 0 / 0.04)" },
};

export const REPUTATION: Record<string, string> = {
  "1_red": "Roja",
  "2_orange": "Naranja",
  "3_yellow": "Amarilla",
  "4_light_green": "Verde claro",
  "5_green": "Verde",
};
