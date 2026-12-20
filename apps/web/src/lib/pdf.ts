import type { AnalysisResult } from "@mercadofake/shared-types";
import { CATEGORY_LABELS } from "@mercadofake/risk-engine";
import { LEVEL, STATUS, dateTime, money } from "./format";

const DISCLAIMER =
  "MercadoFake es un proyecto independiente de código abierto. No está afiliado, patrocinado ni respaldado por Mercado Libre. Los resultados constituyen estimaciones de riesgo y no determinan la existencia de fraude.";

/** Genera un informe PDF de texto (sin imágenes externas) y lo descarga. */
export async function downloadPdf(r: AnalysisResult): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 44;
  let y = M;
  const line = (text: string, size = 10, bold = false, color: [number, number, number] = [51, 51, 51]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    for (const l of doc.splitTextToSize(text, W - M * 2) as string[]) {
      if (y > H - M) {
        doc.addPage();
        y = M;
      }
      doc.text(l, M, y);
      y += size * 1.35;
    }
  };
  const gap = (n = 8) => (y += n);

  doc.setFillColor(255, 230, 0);
  doc.rect(0, 0, W, 8, "F");
  line("MercadoFake — Informe de análisis de riesgo", 16, true, [16, 40, 85]);
  line(`Generado: ${dateTime(new Date().toISOString())} · Análisis: ${dateTime(r.analyzedAt)} · Motor ${r.version}`, 8, false, [102, 102, 102]);
  if (r.bundle.demo) line("DATOS DE DEMOSTRACIÓN — no corresponden a una publicación real.", 10, true, [242, 61, 79]);
  gap();
  line(r.bundle.listing.title || "(sin título)", 12, true);
  line(`Precio: ${money(r.bundle.listing.price, r.bundle.listing.currency ?? "ARS")} · Vendedor: ${r.bundle.seller?.nickname ?? "—"}`);
  if (r.bundle.identifiers.normalizedUrl) line(`Publicación: ${r.bundle.identifiers.normalizedUrl}`, 9, false, [52, 131, 250]);
  if (r.bundle.identifiers.selectedOfferId) line(`Oferta analizada: ${r.bundle.identifiers.selectedOfferId}${r.bundle.identifiers.productId ? ` · Producto de catálogo: ${r.bundle.identifiers.productId}` : ""}`, 9);
  gap();
  line(
    `Índice de riesgo: ${r.riskScore == null ? "Información insuficiente" : `${Math.round(r.riskScore)}%`} — ${LEVEL[r.level].label}`,
    14,
    true,
  );
  line(`Cobertura del análisis: ${Math.round(r.coverage)}% · Alertas: ${r.counts.alerts} · Correctas: ${r.counts.passed} · Sin verificar: ${r.counts.pending}`);
  if (r.floorApplied) line(`Se aplicó un piso de ${r.floorApplied.floor}% por la regla ${r.floorApplied.ruleId}.`, 9);
  line("El índice es heurístico: no representa una probabilidad estadística de fraude.", 9, false, [102, 102, 102]);
  gap(10);

  for (const cat of Object.keys(CATEGORY_LABELS)) {
    const rules = r.rules.filter((x) => x.category === cat);
    if (!rules.length) continue;
    line(CATEGORY_LABELS[cat]!, 12, true, [16, 40, 85]);
    for (const rule of rules) {
      line(`[${STATUS[rule.status].label}] ${rule.name} — ${rule.points}/${rule.weight} pts`, 10, true);
      line(rule.explanation, 9);
      for (const e of rule.evidence) {
        line(`  · ${e.label}: ${e.published ?? "—"}${e.expected ? ` (esperado: ${e.expected})` : ""}${e.detail ? ` — ${e.detail}` : ""}`, 8.5, false, [80, 80, 80]);
      }
      gap(3);
    }
    gap(6);
  }
  if (r.bundle.limitations.length) {
    line("Limitaciones de esta obtención de datos", 12, true, [16, 40, 85]);
    for (const l of r.bundle.limitations) line(`· ${l}`, 9);
    gap(6);
  }
  gap(6);
  line(DISCLAIMER, 8, false, [102, 102, 102]);
  const id = r.bundle.identifiers.selectedOfferId ?? "manual";
  doc.save(`mercadofake-${id}-${r.analyzedAt.slice(0, 10)}.pdf`);
}

export function downloadJson(r: AnalysisResult): void {
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mercadofake-${r.bundle.identifiers.selectedOfferId ?? "manual"}-${r.analyzedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
