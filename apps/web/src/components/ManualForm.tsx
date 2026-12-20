import { useState, type FormEvent } from "react";
import type { ListingBundle, ReputationLevel } from "@mercadofake/shared-types";
import { buildManualBundle } from "@mercadofake/marketplace-adapters/manual";

interface Props {
  onSubmit: (b: ListingBundle) => void;
  onCancel: () => void;
}

const numOrNull = (s: string): number | null => {
  const t = s.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const field = "w-full rounded-md border border-black/15 bg-white px-3 py-2 text-sm focus:border-mf-blue focus:outline-none focus:ring-2 focus:ring-mf-blue/25";

export default function ManualForm({ onSubmit, onCancel }: Props) {
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const v = (k: string) => f[k] ?? "";

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!v("title").trim()) return setErr("El título es obligatorio.");
    const prices = v("prices")
      .split(/[\n;]+|,(?=\s)/)
      .map(numOrNull)
      .filter((n): n is number => n != null && n > 0);
    onSubmit(
      buildManualBundle({
        title: v("title"),
        description: v("description"),
        price: numOrNull(v("price")),
        condition: (v("condition") || null) as "new" | "used" | null,
        brand: v("brand"),
        model: v("model"),
        memorySize: v("memorySize"),
        memoryType: v("memoryType"),
        sellerNickname: v("seller"),
        sellerAccountAgeDays: numOrNull(v("age")),
        sellerCompletedSales: numOrNull(v("sales")),
        sellerReputation: (v("rep") || null) as ReputationLevel | null,
        sellerClaimsPct: numOrNull(v("claims")),
        sellerCancellationsPct: numOrNull(v("cancels")),
        comparablePrices: prices,
        url: v("url") || null,
      }),
    );
  }

  const L = ({ k, label, hint, ...rest }: { k: string; label: string; hint?: string; placeholder?: string; inputMode?: "numeric" | "decimal" | "text" }) => (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input className={`${field} mt-1`} value={v(k)} onChange={set(k)} {...rest} data-testid={`manual-${k}`} />
      {hint && <span className="text-xs text-mf-muted">{hint}</span>}
    </label>
  );

  return (
    <form onSubmit={submit} className="card p-4 sm:p-6 space-y-5 fade-in" data-testid="manual-form">
      <div>
        <h2 className="text-lg font-semibold">Análisis manual</h2>
        <p className="text-sm text-mf-muted mt-1">
          Transcribí lo que ves en la publicación. Dejá vacío lo que no sepas: los campos vacíos se tratan como “sin verificar”, nunca como datos favorables.
        </p>
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="text-sm font-semibold text-mf-navy mb-2">Publicación</legend>
        <div className="sm:col-span-2">{L({ k: "title", label: "Título *", placeholder: "Ej.: MSI GeForce RTX 5070 Ventus 2X OC 12GB" })}</div>
        {L({ k: "price", label: "Precio (ARS)", inputMode: "numeric" })}
        <label className="block">
          <span className="text-sm font-medium">Condición</span>
          <select className={`${field} mt-1`} value={v("condition")} onChange={set("condition")}>
            <option value="">Sin dato</option>
            <option value="new">Nuevo</option>
            <option value="used">Usado</option>
          </select>
        </label>
        {L({ k: "brand", label: "Marca (características)" })}
        {L({ k: "model", label: "Modelo (características)" })}
        {L({ k: "memorySize", label: "Memoria", placeholder: "Ej.: 12 GB" })}
        {L({ k: "memoryType", label: "Tipo de memoria", placeholder: "Ej.: GDDR7" })}
        <label className="block sm:col-span-2">
          <span className="text-sm font-medium">Descripción</span>
          <textarea className={`${field} mt-1 min-h-24`} value={v("description")} onChange={set("description")} />
        </label>
        <div className="sm:col-span-2">{L({ k: "url", label: "Enlace (opcional, solo como referencia)" })}</div>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="text-sm font-semibold text-mf-navy mb-2">Vendedor</legend>
        {L({ k: "seller", label: "Nombre del vendedor" })}
        <label className="block">
          <span className="text-sm font-medium">Reputación (termómetro)</span>
          <select className={`${field} mt-1`} value={v("rep")} onChange={set("rep")}>
            <option value="">Sin dato / sin calificar</option>
            <option value="5_green">Verde</option>
            <option value="4_light_green">Verde claro</option>
            <option value="3_yellow">Amarilla</option>
            <option value="2_orange">Naranja</option>
            <option value="1_red">Roja</option>
          </select>
        </label>
        {L({ k: "age", label: "Antigüedad de la cuenta (días)", inputMode: "numeric" })}
        {L({ k: "sales", label: "Ventas concretadas", inputMode: "numeric" })}
        {L({ k: "claims", label: "Reclamos (%)", inputMode: "decimal" })}
        {L({ k: "cancels", label: "Cancelaciones (%)", inputMode: "decimal" })}
      </fieldset>
      <fieldset>
        <legend className="text-sm font-semibold text-mf-navy mb-2">Precios comparables</legend>
        <textarea
          className={`${field} min-h-20`}
          placeholder={"Precios de publicaciones equivalentes (mismo modelo, memoria y condición), uno por línea.\n1.150.000\n1.199.999"}
          value={v("prices")}
          onChange={set("prices")}
        />
        <span className="text-xs text-mf-muted">Se necesitan al menos 5 para comparar.</span>
      </fieldset>
      {err && <p className="text-sm text-mf-red" role="alert">{err}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary px-5 py-2.5" data-testid="manual-submit">Analizar</button>
        <button type="button" className="btn-secondary px-5 py-2.5" onClick={onCancel}>Volver</button>
      </div>
    </form>
  );
}
