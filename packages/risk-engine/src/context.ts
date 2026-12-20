import type { ListingAttribute, ListingBundle } from "@mercadofake/shared-types";
import {
  classifyListing,
  detectGpuMentions,
  detectPrimaryModel,
  normalizeText,
  type ListingKind,
  type ModelMention,
} from "@mercadofake/hardware-database";
import { computePriceStats, type PriceComputation } from "./price";
import type { EngineConfig } from "./config";

export interface AttrMatch {
  attr: ListingAttribute;
  value: string;
}

export interface RuleContext {
  bundle: ListingBundle;
  cfg: EngineConfig;
  now: Date;
  kind: ListingKind;
  titleModel: ModelMention | null;
  titleMentions: ModelMention[];
  textBlob: string; // título + descripción normalizados
  attr: {
    brand: AttrMatch | null;
    model: AttrMatch | null;
    memorySize: AttrMatch | null;
    memoryType: AttrMatch | null;
    chipMaker: AttrMatch | null;
    bus: AttrMatch | null;
  };
  /** Todos los valores encontrados (item y catálogo) por clave. */
  allAttr: Record<"brand" | "model" | "memorySize" | "memoryType" | "chipMaker" | "bus", AttrMatch[]>;
  price: PriceComputation;
}

const MATCHERS: Record<keyof RuleContext["attr"], { ids: string[]; name: RegExp; exclude?: RegExp }> = {
  brand: { ids: ["BRAND"], name: /^marca$/ },
  model: { ids: ["MODEL", "GPU_MODEL", "GRAPHICS_PROCESSOR_MODEL"], name: /^(modelo|modelo de (la )?gpu|modelo del (chipset|procesador grafico))$/ },
  memorySize: {
    ids: ["GPU_MEMORY_CAPACITY", "GRAPHICS_CARD_MEMORY_CAPACITY", "VIDEO_MEMORY", "MEMORY_CAPACITY", "GPU_MEMORY_SIZE"],
    name: /(capacidad de (la )?memoria|^memoria( de video| grafica| vram| dedicada)?$|^vram$|memoria de la gpu)/,
    exclude: /tipo|velocidad|frecuencia|interfaz|bus/,
  },
  memoryType: { ids: ["GPU_MEMORY_TYPE", "GRAPHICS_CARD_MEMORY_TYPE", "MEMORY_TYPE", "VIDEO_MEMORY_TYPE"], name: /tipo de memoria/ },
  chipMaker: {
    ids: ["GPU_BRAND", "GRAPHICS_PROCESSOR_BRAND", "GPU_MANUFACTURER", "CHIPSET_MANUFACTURER"],
    name: /(fabricante|marca) (del chip(set)?|de la gpu|del procesador grafico)/,
  },
  bus: { ids: ["MEMORY_INTERFACE", "MEMORY_BUS", "MEMORY_BUS_WIDTH"], name: /(interfaz|bus|ancho de banda de bus) de (la )?memoria/ },
};

function findAll(attrs: ListingAttribute[], key: keyof typeof MATCHERS): AttrMatch[] {
  const m = MATCHERS[key];
  const out: AttrMatch[] = [];
  for (const a of attrs) {
    if (!a.value || !a.value.trim()) continue;
    const n = normalizeText(a.name);
    const byId = a.id != null && m.ids.includes(a.id.toUpperCase());
    const byName = m.name.test(n) && !(m.exclude && m.exclude.test(n));
    if (byId || byName) out.push({ attr: a, value: a.value.trim() });
  }
  // Priorizar atributos del vendedor sobre los del catálogo.
  return out.sort((x, y) => rank(x) - rank(y));
}

const rank = (x: AttrMatch) => (x.attr.source === "item" ? 0 : x.attr.source === "manual" ? 0 : 1);

export function buildContext(bundle: ListingBundle, cfg: EngineConfig, now = new Date()): RuleContext {
  const { listing } = bundle;
  const allAttr = {
    brand: findAll(listing.attributes, "brand"),
    model: findAll(listing.attributes, "model"),
    memorySize: findAll(listing.attributes, "memorySize"),
    memoryType: findAll(listing.attributes, "memoryType"),
    chipMaker: findAll(listing.attributes, "chipMaker"),
    bus: findAll(listing.attributes, "bus"),
  };
  return {
    bundle,
    cfg,
    now,
    kind: classifyListing(listing.title, listing.categoryName),
    titleModel: detectPrimaryModel(listing.title),
    titleMentions: detectGpuMentions(listing.title),
    textBlob: normalizeText(`${listing.title}\n${listing.description ?? ""}`),
    attr: {
      brand: allAttr.brand[0] ?? null,
      model: allAttr.model[0] ?? null,
      memorySize: allAttr.memorySize[0] ?? null,
      memoryType: allAttr.memoryType[0] ?? null,
      chipMaker: allAttr.chipMaker[0] ?? null,
      bus: allAttr.bus[0] ?? null,
    },
    allAttr,
    price: computePriceStats(listing, bundle.priceSamples, cfg),
  };
}
