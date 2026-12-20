import type { ListingData, PriceSampleSet, PriceStats } from "@mercadofake/shared-types";
import type { EngineConfig } from "./config";

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const a = sorted[base]!;
  const b = sorted[base + 1];
  return b !== undefined ? a + rest * (b - a) : a;
}

export interface PriceComputation {
  stats: PriceStats | null;
  reason: string | null;
  comparable: number[];
}

/**
 * Calcula estadísticas robustas (mediana, IQR, cercas de Tukey) sobre ofertas comparables.
 * Excluye la propia publicación, otras monedas, otra condición e internacionales vs. nacionales.
 */
export function computePriceStats(listing: ListingData, set: PriceSampleSet | null, cfg: EngineConfig): PriceComputation {
  if (!set) return { stats: null, reason: "No se obtuvieron ofertas comparables.", comparable: [] };
  if (listing.price == null || listing.price <= 0) return { stats: null, reason: "La publicación no informa precio.", comparable: [] };
  const filtered = set.samples.filter((s) => {
    if (listing.itemId && s.itemId === listing.itemId) return false;
    if (!(s.price > 0)) return false;
    if (listing.currency && s.currency !== listing.currency) return false;
    if (listing.condition && s.condition && listing.condition !== s.condition) return false;
    if (listing.international != null && s.international != null && listing.international !== s.international) return false;
    return true;
  });
  const prices = filtered.map((s) => s.price).sort((a, b) => a - b);
  if (prices.length < cfg.price.minSamples) {
    return {
      stats: null,
      reason: `Muestra insuficiente: ${prices.length} ofertas comparables (mínimo ${cfg.price.minSamples}).`,
      comparable: prices,
    };
  }
  const q1 = quantile(prices, 0.25);
  const q3 = quantile(prices, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - cfg.price.iqrMultiplier * iqr;
  const hi = q3 + cfg.price.iqrMultiplier * iqr;
  const kept = prices.filter((p) => p >= lo && p <= hi);
  const usable = kept.length >= cfg.price.minSamples ? kept : prices;
  const median = quantile(usable, 0.5);
  return {
    stats: {
      method: set.method,
      fetchedAt: set.fetchedAt,
      sampleSize: prices.length,
      usedSamples: usable.length,
      excludedOutliers: prices.length - usable.length,
      median,
      q1: quantile(usable, 0.25),
      q3: quantile(usable, 0.75),
      iqr: quantile(usable, 0.75) - quantile(usable, 0.25),
      currency: listing.currency ?? "ARS",
      deviation: (listing.price - median) / median,
    },
    reason: null,
    comparable: usable,
  };
}
