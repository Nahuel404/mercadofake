import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AnalysisResult, ApiErrorCode, ListingBundle, OfferCandidate, ProgressStage, StreamEvent } from "@mercadofake/shared-types";
import { analyze } from "@mercadofake/risk-engine";
import { DEMO_SCAM, DEMO_LEGIT } from "@mercadofake/risk-engine/fixtures";
import { UrlValidationError, parseListingUrl } from "@mercadofake/url-parser";
import { AlertCircle, CheckCircle2, CircleDashed, ClipboardPaste, Loader2, MinusCircle, PencilLine, Search, XCircle } from "lucide-react";
import ResultView from "./ResultView";
import ManualForm from "./ManualForm";
import { apiConfigured, streamAnalyze } from "../lib/api";
import { history } from "../lib/history";
import { money } from "../lib/format";

type StepStatus = "pending" | "running" | "done" | "skipped" | "error";
const STEPS: { id: ProgressStage; label: string }[] = [
  { id: "identify", label: "Identificando publicación" },
  { id: "seller", label: "Consultando vendedor" },
  { id: "specs", label: "Extrayendo especificaciones" },
  { id: "prices", label: "Comparando precios" },
  { id: "coherence", label: "Verificando coherencia del producto" },
  { id: "score", label: "Calculando índice de riesgo" },
];

type Phase =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "select_offer"; productId: string; offers: OfferCandidate[]; message: string }
  | { kind: "error"; code: ApiErrorCode | "CLIENT"; message: string }
  | { kind: "result"; result: AnalysisResult; shareUrl: string | null }
  | { kind: "manual" };

const initialSteps = () => Object.fromEntries(STEPS.map((s) => [s.id, { status: "pending" as StepStatus, message: "" }])) as Record<ProgressStage, { status: StepStatus; message: string }>;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function shareLink(url: string): string {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("url", url);
  return u.toString();
}

export default function Analyzer() {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [steps, setSteps] = useState(initialSteps);
  const [inputError, setInputError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const setStep = (id: ProgressStage, status: StepStatus, message = "") => setSteps((s) => ({ ...s, [id]: { status, message } }));

  const finish = useCallback(async (bundle: ListingBundle, mode: "url" | "manual" | "demo", sourceUrl: string | null) => {
    setStep("coherence", "running");
    await nextFrame();
    const result = analyze(bundle);
    setStep("coherence", "done", result.detectedModel?.name ?? "Modelo no identificado");
    setStep("score", "running");
    await nextFrame();
    setStep("score", "done", result.riskScore == null ? "Información insuficiente" : `${Math.round(result.riskScore)}%`);
    history.add({ mode, url: sourceUrl, result });
    setPhase({ kind: "result", result, shareUrl: mode === "url" && sourceUrl ? shareLink(sourceUrl) : null });
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const run = useCallback(
    async (rawUrl: string, offerId: string | null = null) => {
      setInputError(null);
      try {
        parseListingUrl(rawUrl);
      } catch (e) {
        setInputError(e instanceof UrlValidationError ? e.message : "Enlace inválido.");
        return;
      }
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setSteps(initialSteps());
      setPhase({ kind: "running" });
      let bundle: ListingBundle | null = null;
      let ended = false;
      const onEvent = (e: StreamEvent) => {
        if (e.type === "stage") {
          setStep(e.stage, e.status === "start" ? "running" : e.status, e.message ?? "");
        } else if (e.type === "offer_selection_required") {
          ended = true;
          setPhase({ kind: "select_offer", productId: e.productId, offers: e.offers, message: e.message });
        } else if (e.type === "error") {
          ended = true;
          setSteps((s) => {
            const running = STEPS.find((x) => s[x.id].status === "running");
            return running ? { ...s, [running.id]: { status: "error", message: "" } } : s;
          });
          setPhase({ kind: "error", code: e.code, message: e.message });
        } else if (e.type === "result") {
          bundle = e.bundle;
        }
      };
      await streamAnalyze(rawUrl, offerId, onEvent, ctrl.signal).catch(() => {
        if (!ctrl.signal.aborted) onEvent({ type: "error", code: "UPSTREAM_ERROR", message: "Se interrumpió la conexión con el backend." });
      });
      if (ctrl.signal.aborted) return;
      if (bundle) await finish(bundle, "url", rawUrl);
      else if (!ended) setPhase({ kind: "error", code: "UPSTREAM_ERROR", message: "El backend no devolvió un resultado." });
    },
    [finish],
  );

  const runDemo = useCallback(
    async (which: "scam" | "legit") => {
      setSteps(initialSteps());
      setPhase({ kind: "running" });
      for (const s of ["identify", "seller", "specs", "prices"] as const) setStep(s, "skipped", "Datos de demostración");
      await finish(structuredClone(which === "scam" ? DEMO_SCAM : DEMO_LEGIT), "demo", null);
    },
    [finish],
  );

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const h = p.get("h");
    const u = p.get("url");
    if (h) {
      const entry = history.get(h);
      if (entry) setPhase({ kind: "result", result: entry.result, shareUrl: entry.url ? shareLink(entry.url) : null });
    } else if (u) {
      setUrl(u);
      void run(u);
    } else if (p.get("demo") === "1") {
      void runDemo("scam");
    } else if (p.get("manual") === "1") {
      setPhase({ kind: "manual" });
    }
  }, [run, runDemo]);

  async function paste() {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setUrl(t.trim());
    } catch {
      setInputError("El navegador no permitió leer el portapapeles. Pegá el enlace con Ctrl+V.");
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(url);
  }

  function reset() {
    abortRef.current?.abort();
    setPhase({ kind: "idle" });
    setSteps(initialSteps());
    setUrl("");
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }

  return (
    <div ref={topRef} className="scroll-mt-4">
      {(phase.kind === "idle" || phase.kind === "running" || phase.kind === "error" || phase.kind === "select_offer") && (
        <form onSubmit={onSubmit} className="card p-4 sm:p-5" noValidate>
          <label htmlFor="url" className="sr-only">Enlace de la publicación de Mercado Libre</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                id="url"
                name="url"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="Pegá el enlace de la publicación (mercadolibre.com.ar)"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full h-14 rounded-md border border-black/15 bg-white pl-4 pr-12 text-base placeholder:text-black/40 focus:border-mf-blue focus:outline-none focus:ring-2 focus:ring-mf-blue/25"
                aria-invalid={!!inputError}
                aria-describedby={inputError ? "url-error" : undefined}
                data-testid="url-input"
              />
              <button type="button" onClick={paste} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-2 text-mf-muted hover:bg-black/5 hover:text-mf-blue" title="Pegar desde el portapapeles" aria-label="Pegar desde el portapapeles">
                <ClipboardPaste size={20} />
              </button>
            </div>
            <button type="submit" className="btn-primary h-14 px-6 inline-flex items-center justify-center gap-2 text-base" disabled={phase.kind === "running"} data-testid="analyze-btn">
              {phase.kind === "running" ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
              Analizar publicación
            </button>
          </div>
          {inputError && (
            <p id="url-error" className="mt-2 text-sm text-mf-red flex items-center gap-1.5" role="alert" data-testid="url-error">
              <AlertCircle size={16} /> {inputError}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <button type="button" className="text-mf-blue hover:underline inline-flex items-center gap-1" onClick={() => setPhase({ kind: "manual" })} data-testid="manual-link">
              <PencilLine size={14} /> Análisis manual
            </button>
            <button type="button" className="text-mf-blue hover:underline" onClick={() => void runDemo("scam")} data-testid="demo-link">
              Ver demostración
            </button>
            {!apiConfigured && <span className="text-mf-muted">Backend no configurado en esta instalación: usá el análisis manual.</span>}
          </div>
        </form>
      )}

      {(phase.kind === "running" || phase.kind === "error" || phase.kind === "select_offer") && (
        <div className="card mt-4 p-4 sm:p-5 fade-in" aria-live="polite" data-testid="progress">
          <ol className="space-y-2.5">
            {STEPS.map((s) => {
              const st = steps[s.id];
              return (
                <li key={s.id} className="flex items-center gap-3 text-sm" data-testid={`step-${s.id}`} data-status={st.status}>
                  {st.status === "running" ? (
                    <Loader2 size={18} className="animate-spin text-mf-blue" />
                  ) : st.status === "done" ? (
                    <CheckCircle2 size={18} className="text-mf-green" />
                  ) : st.status === "error" ? (
                    <XCircle size={18} className="text-mf-red" />
                  ) : st.status === "skipped" ? (
                    <MinusCircle size={18} className="text-mf-muted" />
                  ) : (
                    <CircleDashed size={18} className="text-black/20" />
                  )}
                  <span className={st.status === "pending" ? "text-mf-muted" : ""}>{s.label}</span>
                  {st.message && <span className="ml-auto text-xs text-mf-muted truncate max-w-[45%]">{st.message}</span>}
                </li>
              );
            })}
          </ol>
          {phase.kind === "running" && (
            <div className="mt-5 grid gap-2" aria-hidden>
              <div className="skeleton h-4 w-3/4" />
              <div className="skeleton h-4 w-1/2" />
            </div>
          )}
          {phase.kind === "error" && (
            <div className="mt-4 rounded-md bg-mf-red/[0.07] p-3 text-sm" role="alert" data-testid="error">
              <p className="font-medium text-mf-red">No se pudo completar el análisis automático.</p>
              <p className="mt-1">{phase.message}</p>
              <button type="button" className="btn-secondary mt-3 px-3 py-2 text-sm" onClick={() => setPhase({ kind: "manual" })}>
                Analizar manualmente
              </button>
            </div>
          )}
          {phase.kind === "select_offer" && (
            <div className="mt-4" data-testid="offer-picker">
              <p className="text-sm">{phase.message}</p>
              {phase.offers.length === 0 ? (
                <p className="mt-2 text-sm text-mf-muted">No hay ofertas activas visibles para este producto.</p>
              ) : (
                <ul className="mt-3 divide-y divide-black/5 rounded-md border border-black/10">
                  {phase.offers.map((o) => (
                    <li key={o.itemId} className="flex items-center gap-3 p-3 text-sm">
                      <div className="flex-1">
                        <div className="font-medium">{money(o.price, o.currency ?? "ARS")}</div>
                        <div className="text-xs text-mf-muted">Oferta {o.itemId} · vendedor {o.sellerId ?? "—"} · {o.condition === "new" ? "Nuevo" : o.condition === "used" ? "Usado" : o.condition ?? ""}</div>
                      </div>
                      <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => void run(url, o.itemId)}>
                        Analizar esta oferta
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {phase.kind === "manual" && (
        <ManualForm
          onCancel={() => setPhase({ kind: "idle" })}
          onSubmit={(bundle) => {
            setSteps(initialSteps());
            for (const s of ["identify", "seller", "specs", "prices"] as const) setStep(s, "skipped", "Datos ingresados manualmente");
            void finish(bundle, "manual", bundle.identifiers.normalizedUrl);
          }}
        />
      )}

      {phase.kind === "result" && <ResultView result={phase.result} onReset={reset} shareUrl={phase.shareUrl} />}
    </div>
  );
}
