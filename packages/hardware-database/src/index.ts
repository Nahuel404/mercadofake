import { GPU_MODELS, BOARD_PARTNERS, GENERIC_BRANDS, type GpuModel, type ChipMaker, type MemoryType } from "./gpus";

export { GPU_MODELS, BOARD_PARTNERS, GENERIC_BRANDS };
export type { GpuModel, ChipMaker, MemoryType, MemoryVariant } from "./gpus";

export const HARDWARE_DB_VERSION = "2026.12.1";

/** Minúsculas, sin acentos, espacios simples. */
export function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_|/\\,;:()[\]{}"'“”´`+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ModelMention {
  /** Modelo encontrado en la base, o null si el número no existe como desktop. */
  model: GpuModel | null;
  chipMaker: ChipMaker;
  number: string;
  suffix: string | null;
  matched: string;
  /** Modelo antiguo fuera del alcance de la base (GT/GTX): no se considera inexistente. */
  legacy?: boolean;
}

function normSuffix(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.replace(/\s+/g, " ").trim().toLowerCase();
  if (!s) return null;
  if (s === "ti super" || s === "tisuper") return "Ti SUPER";
  if (s === "ti") return "Ti";
  if (s === "super") return "SUPER";
  return s.toUpperCase(); // XT, XTX, GRE
}

function findModel(maker: ChipMaker, number: string, suffix: string | null): GpuModel | null {
  return (
    GPU_MODELS.find(
      (m) => m.chipMaker === maker && m.number.toLowerCase() === number.toLowerCase() && (m.suffix ?? null) === suffix,
    ) ?? null
  );
}

const NVIDIA_RE = /\b(?:geforce\s*-?\s*)?(?:rtx|nvidia(?:\s+geforce)?|geforce)\s*-?\s*([2-5]0[0-9]{2})\s*-?\s*(ti\s*super|ti|super)?(?![a-z0-9])/g;
const AMD_RE = /\b(?:radeon\s*-?\s*)?rx\s*-?\s*([5-9][0-9]{3})\s*-?\s*(xtx|xt|gre)?(?![a-z0-9])/g;
const LEGACY_NVIDIA_RE = /\b(gtx|gt)\s*-?\s*([0-9]{3,4})\s*(ti|super)?(?![a-z0-9])/g;
const INTEL_RE = /\b(?:intel\s*-?\s*)?arc\s*-?\s*([ab][0-9]{3})(?![a-z0-9])/g;

/**
 * Detecta menciones de modelos de GPU con normalización de variantes:
 * "RTX5070", "RTX-5070", "RTX 5070", "GeForce RTX 5070", "NVIDIA 5070", "RTX 5070 Ti", "RX 7900 XTX", "Arc B580".
 */
export function detectGpuMentions(text: string): ModelMention[] {
  const t = normalizeText(text);
  const out: ModelMention[] = [];
  const seen = new Set<string>();
  const push = (maker: ChipMaker, number: string, rawSuffix: string | undefined, matched: string) => {
    const suffix = normSuffix(rawSuffix);
    const key = `${maker}:${number}:${suffix ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    const model = findModel(maker, number, suffix);
    // Familias anteriores a la cobertura (RTX 20, RX 5000): desconocidas, no inexistentes.
    const legacy = !model && ((maker === "NVIDIA" && /^20/.test(number)) || (maker === "AMD" && /^5/.test(number)));
    out.push({ model, chipMaker: maker, number, suffix, matched: matched.trim(), ...(legacy ? { legacy: true } : {}) });
  };
  for (const m of t.matchAll(NVIDIA_RE)) push("NVIDIA", m[1]!, m[2], m[0]);
  for (const m of t.matchAll(AMD_RE)) push("AMD", m[1]!, m[2], m[0]);
  for (const m of t.matchAll(INTEL_RE)) push("Intel", m[1]!.toUpperCase(), undefined, m[0]);
  for (const m of t.matchAll(LEGACY_NVIDIA_RE)) {
    const number = `${m[1]!.toUpperCase()} ${m[2]}`;
    const key = `NVIDIA:${number}:${m[3] ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ model: null, chipMaker: "NVIDIA", number, suffix: normSuffix(m[3]), matched: m[0].trim(), legacy: true });
  }
  return out;
}

/** Devuelve el modelo principal mencionado (el primero reconocido en la base). */
export function detectPrimaryModel(text: string): ModelMention | null {
  const mentions = detectGpuMentions(text);
  return mentions.find((m) => m.model) ?? mentions[0] ?? null;
}

/** Convierte "12GB", "12 gb", "12288 MB", "1 GB" a GB. Devuelve null si no se puede interpretar. */
export function parseMemorySizeGb(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = normalizeText(value).replace(",", ".");
  const m = t.match(/(\d+(?:\.\d+)?)\s*(gb|gib|g|mb|mib|tb)\b/);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2]!;
    if (unit.startsWith("m")) return Math.round((n / 1024) * 100) / 100;
    if (unit === "tb") return n * 1024;
    return n;
  }
  const bare = t.match(/^(\d+(?:\.\d+)?)$/);
  return bare ? Number(bare[1]) : null;
}

/** Extrae capacidad de VRAM del título (ej. "... 12GB ..."). */
export function parseTitleMemoryGb(title: string): number | null {
  const t = normalizeText(title);
  const m = t.match(/(?:^|\s)(\d{1,2})\s*(?:gb|g)(?:\s*(?:gddr\d?x?|vram|ddr\d))?(?=\s|$)/);
  return m ? Number(m[1]) : null;
}

/** Normaliza el tipo de memoria. Devuelve el texto en mayúsculas (GDDR6X, DDR3, etc.) o null. */
export function parseMemoryType(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = normalizeText(value).replace(/\s+/g, "");
  const m = t.match(/(g?ddr\d+x?|hbm\d?e?)/);
  return m ? m[1]!.toUpperCase() : null;
}

export function isGenericBrand(brand: string | null | undefined): boolean {
  if (!brand) return false;
  const b = normalizeText(brand);
  return GENERIC_BRANDS.some((g) => normalizeText(g) === b);
}

/** Busca marcas ensambladoras conocidas en un texto. */
export function detectBoardPartners(text: string): string[] {
  const t = ` ${normalizeText(text)} `;
  const all = new Set<string>();
  for (const list of Object.values(BOARD_PARTNERS)) for (const p of list) all.add(p);
  const found: string[] = [];
  for (const p of all) {
    const np = normalizeText(p);
    if (t.includes(` ${np} `)) found.push(p);
  }
  return found;
}

export function sameBrand(a: string, b: string): boolean {
  const n = (s: string) => normalizeText(s).replace(/\s+/g, "");
  const A = n(a);
  const B = n(b);
  if (A === B) return true;
  // Aorus es submarca de Gigabyte; Founders Edition es NVIDIA; KFA2 es Galax en Europa.
  const groups = [["gigabyte", "aorus"], ["nvidia", "foundersedition"], ["galax", "kfa2"], ["palit", "gainward"]];
  return groups.some((g) => g.includes(A) && g.includes(B));
}

export type ListingKind = "gpu" | "accessory" | "laptop" | "complete_pc" | "unknown";

const ACCESSORY_RE =
  /\b(soporte|backplate|cooler|ventilador(?:es)?|fan(?:s)?|disipador|water ?block|waterblock|bloque de agua|caja vacia|solo caja|caja original|cable|riser|adaptador|repuesto|pasta termica|thermal pad|pads? termicos?|sticker|calco|bracket|anti ?sag|funda|carcasa|shroud|kit de refrigeracion|para placa de video|compatible con)\b/;
const LAPTOP_RE = /\b(notebook|laptop|portatil|ultrabook|macbook)\b/;
const PC_RE = /\b(pc gamer|computadora|cpu gamer|equipo completo|pc armada|pc completa|torre gamer|desktop completo|combo pc)\b/;
const GPU_WORDS_RE = /\b(placa de video|tarjeta de video|tarjeta grafica|placa grafica|gpu|graphics card)\b/;

/** Clasifica la publicación para evitar falsos positivos en reglas técnicas. */
export function classifyListing(title: string, categoryName?: string | null): ListingKind {
  const t = normalizeText(title);
  const c = categoryName ? normalizeText(categoryName) : "";
  if (LAPTOP_RE.test(t) || /notebook|laptop/.test(c)) return "laptop";
  if (PC_RE.test(t) || /computadoras de escritorio|pc de escritorio/.test(c)) return "complete_pc";
  if (ACCESSORY_RE.test(t) || /coolers|ventiladores|cables|soportes|accesorios/.test(c)) return "accessory";
  if (GPU_WORDS_RE.test(t) || /placas de video/.test(c) || detectGpuMentions(t).length > 0) return "gpu";
  return "unknown";
}

export function describeVariants(model: GpuModel): string {
  return model.variants.map((x) => `${x.sizeGb} GB ${x.type} (${x.busBits} bits)`).join(" / ");
}
