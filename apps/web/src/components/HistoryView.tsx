import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Eye, RefreshCcw, Trash2 } from "lucide-react";
import { history, type HistoryEntry } from "../lib/history";
import { LEVEL, colorForScore, dateTime, money } from "../lib/format";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

function Score({ e }: { e: HistoryEntry }) {
  const s = e.result.riskScore;
  return (
    <span className="text-lg font-bold tabular-nums" style={{ color: s == null ? "#666" : colorForScore(s) }}>
      {s == null ? "—" : `${Math.round(s)}%`}
    </span>
  );
}

export default function HistoryView() {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => setItems(history.list()), []);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));
  const compare = useMemo(() => selected.map((id) => items.find((i) => i.id === id)).filter((x): x is HistoryEntry => !!x), [selected, items]);

  if (items.length === 0) {
    return (
      <div className="card p-8 text-center text-mf-muted" data-testid="history-empty">
        Todavía no hay análisis guardados. El historial se guarda solo en este navegador.
        <div className="mt-4">
          <a href={`${base}/`} className="btn-primary inline-block px-4 py-2 text-sm">Analizar una publicación</a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-mf-muted">{items.length} análisis guardados en este navegador. Elegí dos para compararlos.</p>
        <button
          className="ml-auto text-sm text-mf-red hover:underline"
          onClick={() => {
            if (confirm("¿Borrar todo el historial de este navegador?")) {
              history.clear();
              setItems([]);
              setSelected([]);
            }
          }}
          data-testid="history-clear"
        >
          Borrar todo el historial
        </button>
      </div>

      {compare.length === 2 && (
        <div className="card p-4 overflow-x-auto fade-in" data-testid="compare">
          <h2 className="font-semibold mb-3 flex items-center gap-2"><ArrowLeftRight size={18} className="text-mf-blue" /> Comparación</h2>
          <table className="w-full text-sm text-left">
            <tbody>
              {[
                ["Publicación", (e: HistoryEntry) => e.result.bundle.listing.title],
                ["Índice de riesgo", (e: HistoryEntry) => <Score e={e} />],
                ["Nivel", (e: HistoryEntry) => LEVEL[e.result.level].label],
                ["Cobertura", (e: HistoryEntry) => `${Math.round(e.result.coverage)}%`],
                ["Precio", (e: HistoryEntry) => money(e.result.bundle.listing.price, e.result.bundle.listing.currency ?? "ARS")],
                ["Vendedor", (e: HistoryEntry) => e.result.bundle.seller?.nickname ?? "—"],
                ["Modelo detectado", (e: HistoryEntry) => e.result.detectedModel?.name ?? "—"],
                ["Alertas", (e: HistoryEntry) => e.result.rules.filter((r) => r.status === "FAIL" || r.status === "WARNING").map((r) => r.name).join(", ") || "Ninguna"],
                ["Analizado", (e: HistoryEntry) => dateTime(e.result.analyzedAt)],
              ].map(([label, fn]) => (
                <tr key={label as string} className="border-b border-black/5 align-top">
                  <th className="py-2 pr-3 text-mf-muted font-medium w-36">{label as string}</th>
                  {compare.map((e) => (
                    <td key={e.id} className="py-2 pr-3">{(fn as (e: HistoryEntry) => React.ReactNode)(e)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ul className="space-y-2" data-testid="history-list">
        {items.map((e) => (
          <li key={e.id} className="card p-3 flex items-center gap-3">
            <input type="checkbox" aria-label="Seleccionar para comparar" checked={selected.includes(e.id)} onChange={() => toggle(e.id)} className="h-4 w-4 accent-mf-blue" />
            <Score e={e} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{e.result.bundle.listing.title}</div>
              <div className="text-xs text-mf-muted">
                {dateTime(e.savedAt)} · {e.mode === "url" ? "Automático" : e.mode === "manual" ? "Manual" : "Demostración"} · {LEVEL[e.result.level].label}
              </div>
            </div>
            <a className="rounded p-2 text-mf-muted hover:bg-black/5 hover:text-mf-blue" href={`${base}/?h=${e.id}`} title="Ver análisis" aria-label="Ver análisis"><Eye size={18} /></a>
            {e.url && (
              <a className="rounded p-2 text-mf-muted hover:bg-black/5 hover:text-mf-blue" href={`${base}/?url=${encodeURIComponent(e.url)}`} title="Repetir análisis" aria-label="Repetir análisis"><RefreshCcw size={18} /></a>
            )}
            <button
              className="rounded p-2 text-mf-muted hover:bg-black/5 hover:text-mf-red"
              title="Eliminar"
              aria-label="Eliminar"
              onClick={() => {
                history.remove(e.id);
                setItems(history.list());
                setSelected((s) => s.filter((x) => x !== e.id));
              }}
            >
              <Trash2 size={18} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
