import { useState, type ReactNode } from "react";
import type { AnalysisResult, RuleResult } from "@mercadofake/shared-types";
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Cpu,
  Download,
  ExternalLink,
  FileJson,
  FileSearch,
  RotateCcw,
  Share2,
  ShieldAlert,
  User,
  Waypoints,
} from "lucide-react";
import Gauge from "./Gauge";
import { LEVEL, REPUTATION, STATUS, dateTime, money } from "../lib/format";
import { downloadJson, downloadPdf } from "../lib/pdf";

interface Props {
  result: AnalysisResult;
  onReset: () => void;
  shareUrl: string | null;
}

function StatusPill({ status }: { status: RuleResult["status"] }) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap" style={{ color: s.color, background: s.bg }}>
      {s.label}
    </span>
  );
}

function Section({ title, icon, count, children, defaultOpen = false, testId }: { title: string; icon: ReactNode; count?: ReactNode; children: ReactNode; defaultOpen?: boolean; testId?: string }) {
  return (
    <details className="card overflow-hidden" open={defaultOpen} data-testid={testId}>
      <summary className="flex items-center gap-3 px-4 py-3.5 hover:bg-black/[0.02]">
        <span className="text-mf-blue">{icon}</span>
        <span className="font-semibold">{title}</span>
        {count != null && <span className="ml-auto mr-1 text-sm text-mf-muted">{count}</span>}
        <ChevronDown size={18} className={`chev text-mf-muted ${count == null ? "ml-auto" : ""}`} />
      </summary>
      <div className="border-t border-black/5 px-4 py-4 text-sm">{children}</div>
    </details>
  );
}

function RuleCard({ r }: { r: RuleResult }) {
  return (
    <div className="rounded-md border border-black/5 p-3" data-testid={`rule-${r.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{r.name}</span>
        <StatusPill status={r.status} />
        <span className="ml-auto text-xs text-mf-muted tabular-nums">
          {r.status === "UNKNOWN" || r.status === "NOT_APPLICABLE" ? `peso ${r.weight}` : `${r.points} / ${r.weight} pts`}
        </span>
      </div>
      <p className="mt-1.5 text-mf-text/90">{r.explanation}</p>
      {r.evidence.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-mf-muted">
          {r.evidence.map((e, i) => (
            <li key={i}>
              <span className="font-medium text-mf-text/80">{e.label}:</span> {e.published ?? "—"}
              {e.expected ? <> · esperado: {e.expected}</> : null}
              {e.detail ? <> · {e.detail}</> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const iconFor = (s: RuleResult["status"]) =>
  s === "FAIL" ? <ShieldAlert size={16} className="text-mf-red shrink-0" /> : s === "WARNING" ? <AlertTriangle size={16} className="text-mf-orange shrink-0" /> : <CircleCheck size={16} className="text-mf-green shrink-0" />;

export default function ResultView({ result: r, onReset, shareUrl }: Props) {
  const { listing, seller } = r.bundle;
  const lvl = LEVEL[r.level];
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const byCat = (c: RuleResult["category"]) => r.rules.filter((x) => x.category === c);
  const alerts = r.rules.filter((x) => x.status === "FAIL" || x.status === "WARNING").sort((a, b) => b.points - a.points);
  const unknown = r.rules.filter((x) => x.status === "UNKNOWN");
  const techRows = byCat("coherence").flatMap((rule) => rule.evidence.map((e) => ({ e, rule })));
  const picture = listing.pictures[0];
  const link = r.bundle.demo ? null : listing.permalink ?? r.bundle.identifiers.normalizedUrl;
  const nAlerts = (n: number) => `${n} ${n === 1 ? "alerta" : "alertas"}`;

  async function share() {
    const text = `MercadoFake: ${r.riskScore == null ? "información insuficiente" : `${Math.round(r.riskScore)}% de riesgo (${lvl.label.toLowerCase()})`} para "${listing.title}".`;
    try {
      if (shareUrl && navigator.share) {
        await navigator.share({ title: "Análisis de MercadoFake", text, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl ? `${text} ${shareUrl}` : text);
      setShareMsg(shareUrl ? "Enlace copiado: quien lo abra repetirá el análisis con datos actuales." : "Resumen copiado (los análisis manuales y de demostración no generan enlace).");
    } catch {
      setShareMsg("No se pudo compartir.");
    }
    setTimeout(() => setShareMsg(null), 5000);
  }

  return (
    <div className="space-y-4 fade-in" data-testid="result">
      {r.bundle.demo && (
        <div className="rounded-md border border-mf-orange/40 bg-mf-orange/10 px-4 py-2.5 text-sm font-medium" data-testid="demo-banner">
          Modo demostración: datos ficticios que ilustran el funcionamiento. No corresponden a una publicación real.
        </div>
      )}
      {r.bundle.marketplace === "manual" && (
        <div className="rounded-md border border-mf-blue/30 bg-mf-blue/5 px-4 py-2.5 text-sm">Análisis manual con datos transcritos por vos; no se verificaron contra Mercado Libre.</div>
      )}

      {/* Tarjeta del producto */}
      <div className="card p-4 flex gap-4">
        <div className="w-24 h-24 sm:w-32 sm:h-32 shrink-0 rounded bg-black/[0.03] grid place-items-center overflow-hidden">
          {picture ? (
            <img src={picture} alt="" referrerPolicy="no-referrer" loading="lazy" className="max-w-full max-h-full object-contain" />
          ) : (
            <Cpu className="text-black/20" size={40} aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-snug break-words" data-testid="listing-title">{listing.title || "(sin título)"}</h2>
          <div className="mt-1 text-2xl font-light">{money(listing.price, listing.currency ?? "ARS")}</div>
          <div className="mt-1 text-sm text-mf-muted space-y-0.5">
            <div>
              Vendedor: <span className="text-mf-text">{seller?.nickname ?? "—"}</span>
              {r.bundle.identifiers.selectedOfferId && <> · Oferta {r.bundle.identifiers.selectedOfferId}</>}
            </div>
            <div>Analizado el {dateTime(r.analyzedAt)}</div>
          </div>
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="mt-1.5 inline-flex items-center gap-1 text-sm text-mf-blue hover:underline">
              Ver publicación original <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>

      {/* Resultado */}
      <div className="card p-5 sm:p-6">
        <div className="grid gap-6 md:grid-cols-[300px_1fr] items-center">
          <div>
            <Gauge value={r.riskScore} />
            <div className="mt-2 text-center">
              <span className="inline-block rounded-full px-3 py-1 text-sm font-semibold" style={{ color: lvl.color, background: lvl.bg }} data-testid="risk-level">
                {lvl.label}
              </span>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-sm">
                <span className="font-medium">Cobertura del análisis</span>
                <span className="tabular-nums" data-testid="coverage">{Math.round(r.coverage)}%</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-black/[0.06] overflow-hidden">
                <div className="h-full rounded-full bg-mf-blue transition-[width] duration-700" style={{ width: `${r.coverage}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-mf-muted">Proporción ponderada de verificaciones aplicables que se pudieron realizar con datos reales.</p>
            </div>
            {r.riskScore == null && (
              <p className="text-sm rounded-md bg-black/[0.04] p-3">
                Con menos de 40% de cobertura no se muestra un índice para no dar una conclusión engañosa. El valor calculado con los datos disponibles sería {Math.round(r.rawRiskScore)}%. Revisá las alertas individuales.
              </p>
            )}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-mf-red/[0.08] py-2.5">
                <div className="text-xl font-bold text-mf-red tabular-nums" data-testid="count-alerts">{r.counts.alerts}</div>
                <div className="text-xs text-mf-muted">Alertas</div>
              </div>
              <div className="rounded-md bg-mf-green/[0.08] py-2.5">
                <div className="text-xl font-bold text-mf-green tabular-nums">{r.counts.passed}</div>
                <div className="text-xs text-mf-muted">Correctas</div>
              </div>
              <div className="rounded-md bg-black/[0.04] py-2.5">
                <div className="text-xl font-bold text-mf-muted tabular-nums">{r.counts.pending}</div>
                <div className="text-xs text-mf-muted">Sin verificar</div>
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold mb-1.5">Resumen de hallazgos</h3>
              {alerts.length === 0 ? (
                <p className="text-sm text-mf-muted">No se detectaron señales negativas en las verificaciones realizadas.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {alerts.slice(0, 5).map((a) => (
                    <li key={a.id} className="flex gap-2">
                      {iconFor(a.status)}
                      <span>{a.explanation}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
        <p className="mt-5 text-xs text-mf-muted border-t border-black/5 pt-3">
          El índice es heurístico: resume señales verificables y no representa una probabilidad estadística de fraude.
          {r.floorApplied && <> Se aplicó un piso de {r.floorApplied.floor}% por una alerta crítica ({r.rules.find((x) => x.id === r.floorApplied!.ruleId)?.name}).</>}
        </p>
      </div>

      {/* Acciones */}
      <div className="flex flex-wrap gap-2 no-print">
        <button className="btn-primary px-4 py-2.5 inline-flex items-center gap-2 text-sm" onClick={onReset}>
          <RotateCcw size={16} /> Analizar otra publicación
        </button>
        <button className="btn-secondary px-4 py-2.5 inline-flex items-center gap-2 text-sm" onClick={share}>
          <Share2 size={16} /> Compartir análisis
        </button>
        <button
          className="btn-secondary px-4 py-2.5 inline-flex items-center gap-2 text-sm"
          disabled={pdfBusy}
          onClick={async () => {
            setPdfBusy(true);
            try {
              await downloadPdf(r);
            } finally {
              setPdfBusy(false);
            }
          }}
        >
          <Download size={16} /> {pdfBusy ? "Generando…" : "Descargar informe PDF"}
        </button>
        <button className="btn-secondary px-4 py-2.5 inline-flex items-center gap-2 text-sm" onClick={() => downloadJson(r)} data-testid="export-json">
          <FileJson size={16} /> Exportar JSON
        </button>
        {link && (
          <a className="btn-secondary px-4 py-2.5 inline-flex items-center gap-2 text-sm" href={link} target="_blank" rel="noopener noreferrer nofollow">
            <ExternalLink size={16} /> Abrir publicación original
          </a>
        )}
      </div>
      {shareMsg && <p className="text-sm text-mf-muted" role="status">{shareMsg}</p>}

      {/* Secciones */}
      <Section title="Especificaciones técnicas" icon={<Cpu size={18} />} count={r.detectedModel?.name ?? "Modelo no identificado"} defaultOpen testId="section-specs">
        {techRows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left" data-testid="specs-table">
              <thead>
                <tr className="text-xs text-mf-muted border-b border-black/10">
                  <th className="py-2 pr-3 font-semibold">Característica</th>
                  <th className="py-2 pr-3 font-semibold">Publicado</th>
                  <th className="py-2 pr-3 font-semibold">Esperado</th>
                  <th className="py-2 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {techRows.map(({ e, rule }, i) => {
                  const bad = rule.status === "FAIL" || rule.status === "WARNING";
                  const rowStatus = bad ? (e.mismatch ? rule.status : "PASS") : rule.status;
                  return (
                    <tr key={i} className="border-b border-black/5 align-top">
                      <td className="py-2 pr-3">{e.label}</td>
                      <td className="py-2 pr-3 font-medium">{e.published ?? "—"}</td>
                      <td className="py-2 pr-3 text-mf-muted">{e.expected ?? "—"}</td>
                      <td className="py-2"><StatusPill status={rowStatus} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="mt-3 space-y-2">{byCat("coherence").map((x) => <RuleCard key={x.id} r={x} />)}</div>
        {listing.attributes.length > 0 && (
          <details className="mt-3">
            <summary className="text-mf-blue text-sm">Ver todos los atributos ({listing.attributes.length})</summary>
            <ul className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs">
              {listing.attributes.map((a, i) => (
                <li key={i} className="flex justify-between gap-3 border-b border-black/5 py-1">
                  <span className="text-mf-muted">{a.name}{a.source === "catalog" && <span title="Dato de la ficha de catálogo compartida" className="ml-1 rounded bg-black/5 px-1">catálogo</span>}</span>
                  <span className="text-right">{a.value}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Section title="Reputación del vendedor" icon={<User size={18} />} count={seller?.nickname ?? "Sin datos"} testId="section-seller">
        {seller ? (
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3 text-xs">
            {[
              ["Reputación", seller.reputationLevel ? REPUTATION[seller.reputationLevel] : "Sin calificar"],
              ["MercadoLíder", seller.powerSellerStatus ?? "—"],
              ["Cuenta desde", seller.registrationDate ? new Date(seller.registrationDate).toLocaleDateString("es-AR") : "—"],
              ["Ventas completadas", seller.transactionsCompleted ?? "—"],
              ["Reclamos", seller.claimsRate != null ? `${(seller.claimsRate * 100).toFixed(1)}%` : "—"],
              ["Cancelaciones", seller.cancellationsRate != null ? `${(seller.cancellationsRate * 100).toFixed(1)}%` : "—"],
              ["Demoras en despacho", seller.delayedHandlingRate != null ? `${(seller.delayedHandlingRate * 100).toFixed(1)}%` : "—"],
              ["Estado de la cuenta", seller.siteStatus ?? "—"],
              ["Período de métricas", seller.metricsPeriod ?? "—"],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded bg-black/[0.03] p-2">
                <dt className="text-mf-muted">{k}</dt>
                <dd className="font-medium text-sm">{String(v)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p className="text-xs text-mf-muted mb-2">Se evalúa la reputación del vendedor como cuenta. Las opiniones sobre el producto no se mezclan con la reputación del vendedor.</p>
        <div className="space-y-2">{byCat("seller").map((x) => <RuleCard key={x.id} r={x} />)}</div>
      </Section>

      <Section title="Análisis de precio" icon={<BarChart3 size={18} />} count={r.priceStats ? `${r.priceStats.usedSamples} ofertas` : "No disponible"} testId="section-price">
        {r.priceStats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3 text-xs">
            {[
              ["Precio publicado", money(listing.price, r.priceStats.currency)],
              ["Mediana", money(r.priceStats.median, r.priceStats.currency)],
              ["Rango intercuartílico", `${money(r.priceStats.q1, r.priceStats.currency)} – ${money(r.priceStats.q3, r.priceStats.currency)}`],
              ["Desvío", `${r.priceStats.deviation >= 0 ? "+" : ""}${(r.priceStats.deviation * 100).toFixed(1)}%`],
            ].map(([k, v]) => (
              <div key={k} className="rounded bg-black/[0.03] p-2">
                <div className="text-mf-muted">{k}</div>
                <div className="font-medium text-sm">{v}</div>
              </div>
            ))}
          </div>
        )}
        {r.priceStats && (
          <p className="text-xs text-mf-muted mb-2">
            Fuente: {r.priceStats.method}. Muestra: {r.priceStats.sampleSize} ofertas comparables, {r.priceStats.excludedOutliers} atípicas excluidas. Actualizado el {dateTime(r.priceStats.fetchedAt)}.
          </p>
        )}
        <div className="space-y-2">{byCat("price").map((x) => <RuleCard key={x.id} r={x} />)}</div>
      </Section>

      <Section title="Coherencia de la publicación" icon={<FileSearch size={18} />} count={nAlerts(byCat("content").filter((x) => x.status === "FAIL" || x.status === "WARNING").length)}>
        <div className="space-y-2">{byCat("content").map((x) => <RuleCard key={x.id} r={x} />)}</div>
      </Section>

      <Section title="Patrones sospechosos" icon={<Waypoints size={18} />} count={nAlerts(byCat("patterns").filter((x) => x.status === "FAIL" || x.status === "WARNING").length)}>
        <div className="space-y-2">{byCat("patterns").map((x) => <RuleCard key={x.id} r={x} />)}</div>
      </Section>

      <Section title="Información no verificable" icon={<CircleHelp size={18} />} count={unknown.length + r.bundle.limitations.length} testId="section-unknown">
        {r.bundle.limitations.length > 0 && (
          <ul className="mb-3 list-disc pl-5 space-y-1 text-mf-muted">
            {r.bundle.limitations.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        )}
        <div className="space-y-2">{unknown.map((x) => <RuleCard key={x.id} r={x} />)}</div>
        {unknown.length === 0 && r.bundle.limitations.length === 0 && <p className="text-mf-muted">Todas las verificaciones aplicables se pudieron realizar.</p>}
      </Section>

      <Section title="Cómo se calculó el resultado" icon={<Calculator size={18} />} testId="section-breakdown">
        <p className="mb-3 text-mf-muted">
          Índice = puntos de riesgo ÷ peso de las verificaciones realizadas × 100. Cobertura = peso verificado ÷ peso aplicable × 100. Las verificaciones sin datos no suman riesgo ni seguridad.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-mf-muted border-b border-black/10">
                <th className="py-1.5 pr-2">Regla</th>
                <th className="py-1.5 pr-2">Estado</th>
                <th className="py-1.5 pr-2 text-right">Peso</th>
                <th className="py-1.5 pr-2 text-right">Factor</th>
                <th className="py-1.5 text-right">Puntos</th>
              </tr>
            </thead>
            <tbody>
              {r.breakdown.map((b) => (
                <tr key={b.ruleId} className="border-b border-black/5">
                  <td className="py-1.5 pr-2">{b.name} <span className="text-mf-muted">({b.ruleId})</span></td>
                  <td className="py-1.5 pr-2"><StatusPill status={b.status} /></td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{b.weight}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{b.countsForCoverage ? b.riskFactor.toFixed(2) : "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{b.countsForCoverage ? b.points : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="py-2" colSpan={2}>Total</td>
                <td className="py-2 text-right tabular-nums">{r.breakdown.filter((b) => b.countsForCoverage).reduce((a, b) => a + b.weight, 0)}</td>
                <td />
                <td className="py-2 text-right tabular-nums">{r.breakdown.reduce((a, b) => a + b.points, 0).toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-mf-muted">Motor {r.version}. Datos obtenidos el {dateTime(r.bundle.fetchedAt)}.</p>
      </Section>
    </div>
  );
}
