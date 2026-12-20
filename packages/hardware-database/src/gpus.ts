/**
 * Base de conocimiento de placas de video DESKTOP (versión 2026.12.1).
 *
 * Especificaciones de referencia del fabricante del chip (NVIDIA / AMD / Intel).
 * Solo se registran capacidades, tipos de memoria y buses publicados por el fabricante del chip.
 * Las variantes laptop NO están incluidas: el motor las detecta y marca las reglas
 * técnicas como NOT_APPLICABLE para evitar falsos positivos.
 *
 * `verification`:
 *   - "compiled": compilado de fichas oficiales; requiere reverificación manual contra `sourceUrl`.
 *   - "verified": un mantenedor comparó la entrada con la fuente oficial en `verifiedAt`.
 * Ver docs/hardware-database.md para el procedimiento de verificación.
 */

export type ChipMaker = "NVIDIA" | "AMD" | "Intel";
export type MemoryType = "GDDR5" | "GDDR6" | "GDDR6X" | "GDDR7";

export interface MemoryVariant {
  sizeGb: number;
  type: MemoryType;
  busBits: number;
  note?: string;
}

export interface GpuModel {
  id: string;
  name: string;
  chipMaker: ChipMaker;
  family: string;
  architecture: string;
  /** Número de modelo (ej. "5070") y sufijo (ej. "Ti", "SUPER", "XT", "XTX", "GRE"). */
  number: string;
  suffix: string | null;
  aliases: string[];
  variants: MemoryVariant[];
  formFactor: "desktop";
  sourceUrl: string;
  verifiedAt: string;
  verification: "compiled" | "verified";
}

const NV30 = "https://www.nvidia.com/es-la/geforce/graphics-cards/30-series/";
const NV40 = "https://www.nvidia.com/es-la/geforce/graphics-cards/40-series/";
const NV50 = "https://www.nvidia.com/es-la/geforce/graphics-cards/50-series/";
const AMD = "https://www.amd.com/es/products/specifications/graphics.html";
const INTEL = "https://www.intel.la/content/www/xl/es/products/details/discrete-gpus/arc.html";
const D = "2026-12-19";

type Def = [number: string, suffix: string | null, variants: MemoryVariant[]];

const v = (sizeGb: number, type: MemoryType, busBits: number, note?: string): MemoryVariant =>
  note ? { sizeGb, type, busBits, note } : { sizeGb, type, busBits };

function nvidia(family: string, architecture: string, sourceUrl: string, defs: Def[]): GpuModel[] {
  return defs.map(([number, suffix, variants]) => {
    const name = `GeForce RTX ${number}${suffix ? ` ${suffix}` : ""}`;
    return {
      id: `nvidia-rtx-${number}${suffix ? `-${suffix.toLowerCase().replace(/\s+/g, "-")}` : ""}`,
      name,
      chipMaker: "NVIDIA" as const,
      family,
      architecture,
      number,
      suffix,
      aliases: [`RTX ${number}${suffix ? ` ${suffix}` : ""}`, `RTX${number}${suffix ?? ""}`],
      variants,
      formFactor: "desktop" as const,
      sourceUrl,
      verifiedAt: D,
      verification: "compiled" as const,
    };
  });
}

function amd(family: string, architecture: string, defs: Def[]): GpuModel[] {
  return defs.map(([number, suffix, variants]) => ({
    id: `amd-rx-${number}${suffix ? `-${suffix.toLowerCase().replace(/\s+/g, "-")}` : ""}`,
    name: `Radeon RX ${number}${suffix ? ` ${suffix}` : ""}`,
    chipMaker: "AMD" as const,
    family,
    architecture,
    number,
    suffix,
    aliases: [`RX ${number}${suffix ? ` ${suffix}` : ""}`, `RX${number}${suffix ?? ""}`],
    variants,
    formFactor: "desktop" as const,
    sourceUrl: AMD,
    verifiedAt: D,
    verification: "compiled" as const,
  }));
}

function intel(family: string, architecture: string, defs: Def[]): GpuModel[] {
  return defs.map(([number, suffix, variants]) => ({
    id: `intel-arc-${number.toLowerCase()}`,
    name: `Arc ${number}`,
    chipMaker: "Intel" as const,
    family,
    architecture,
    number,
    suffix,
    aliases: [`Arc ${number}`, `Intel ${number}`],
    variants,
    formFactor: "desktop" as const,
    sourceUrl: INTEL,
    verifiedAt: D,
    verification: "compiled" as const,
  }));
}

export const GPU_MODELS: GpuModel[] = [
  // ---------------- NVIDIA RTX 30 (Ampere) ----------------
  ...nvidia("RTX 30", "Ampere", NV30, [
    ["3050", null, [v(8, "GDDR6", 128), v(6, "GDDR6", 96, "Variante 6 GB lanzada en 2024")]],
    ["3060", null, [v(12, "GDDR6", 192), v(8, "GDDR6", 128, "Variante 8 GB")]],
    ["3060", "Ti", [v(8, "GDDR6", 256), v(8, "GDDR6X", 256, "Variante GDDR6X")]],
    ["3070", null, [v(8, "GDDR6", 256)]],
    ["3070", "Ti", [v(8, "GDDR6X", 256)]],
    ["3080", null, [v(10, "GDDR6X", 320), v(12, "GDDR6X", 384, "Variante 12 GB")]],
    ["3080", "Ti", [v(12, "GDDR6X", 384)]],
    ["3090", null, [v(24, "GDDR6X", 384)]],
    ["3090", "Ti", [v(24, "GDDR6X", 384)]],
  ]),
  // ---------------- NVIDIA RTX 40 (Ada Lovelace) ----------------
  ...nvidia("RTX 40", "Ada Lovelace", NV40, [
    ["4060", null, [v(8, "GDDR6", 128)]],
    ["4060", "Ti", [v(8, "GDDR6", 128), v(16, "GDDR6", 128)]],
    ["4070", null, [v(12, "GDDR6X", 192), v(12, "GDDR6", 192, "Variante GDDR6 (2024)")]],
    ["4070", "SUPER", [v(12, "GDDR6X", 192)]],
    ["4070", "Ti", [v(12, "GDDR6X", 192)]],
    ["4070", "Ti SUPER", [v(16, "GDDR6X", 256)]],
    ["4080", null, [v(16, "GDDR6X", 256)]],
    ["4080", "SUPER", [v(16, "GDDR6X", 256)]],
    ["4090", null, [v(24, "GDDR6X", 384)]],
  ]),
  // ---------------- NVIDIA RTX 50 (Blackwell) ----------------
  ...nvidia("RTX 50", "Blackwell", NV50, [
    ["5050", null, [v(8, "GDDR6", 128)]],
    ["5060", null, [v(8, "GDDR7", 128)]],
    ["5060", "Ti", [v(8, "GDDR7", 128), v(16, "GDDR7", 128)]],
    ["5070", null, [v(12, "GDDR7", 192)]],
    ["5070", "Ti", [v(16, "GDDR7", 256)]],
    ["5080", null, [v(16, "GDDR7", 256)]],
    ["5090", null, [v(32, "GDDR7", 512)]],
  ]),
  // ---------------- AMD RX 6000 (RDNA 2) ----------------
  ...amd("RX 6000", "RDNA 2", [
    ["6400", null, [v(4, "GDDR6", 64)]],
    ["6500", "XT", [v(4, "GDDR6", 64), v(8, "GDDR6", 64, "Variante 8 GB de ensambladores")]],
    ["6600", null, [v(8, "GDDR6", 128)]],
    ["6600", "XT", [v(8, "GDDR6", 128)]],
    ["6650", "XT", [v(8, "GDDR6", 128)]],
    ["6700", null, [v(10, "GDDR6", 160)]],
    ["6700", "XT", [v(12, "GDDR6", 192)]],
    ["6750", "XT", [v(12, "GDDR6", 192)]],
    ["6800", null, [v(16, "GDDR6", 256)]],
    ["6800", "XT", [v(16, "GDDR6", 256)]],
    ["6900", "XT", [v(16, "GDDR6", 256)]],
    ["6950", "XT", [v(16, "GDDR6", 256)]],
  ]),
  // ---------------- AMD RX 7000 (RDNA 3) ----------------
  ...amd("RX 7000", "RDNA 3", [
    ["7600", null, [v(8, "GDDR6", 128)]],
    ["7600", "XT", [v(16, "GDDR6", 128)]],
    ["7700", "XT", [v(12, "GDDR6", 192)]],
    ["7800", "XT", [v(16, "GDDR6", 256)]],
    ["7900", "GRE", [v(16, "GDDR6", 256)]],
    ["7900", "XT", [v(20, "GDDR6", 320)]],
    ["7900", "XTX", [v(24, "GDDR6", 384)]],
  ]),
  // ---------------- AMD RX 9000 (RDNA 4) ----------------
  ...amd("RX 9000", "RDNA 4", [
    ["9060", "XT", [v(8, "GDDR6", 128), v(16, "GDDR6", 128)]],
    ["9070", null, [v(16, "GDDR6", 256)]],
    ["9070", "XT", [v(16, "GDDR6", 256)]],
  ]),
  // ---------------- Intel Arc A (Alchemist) ----------------
  ...intel("Arc A", "Xe-HPG (Alchemist)", [
    ["A310", null, [v(4, "GDDR6", 64)]],
    ["A380", null, [v(6, "GDDR6", 96)]],
    ["A580", null, [v(8, "GDDR6", 256)]],
    ["A750", null, [v(8, "GDDR6", 256)]],
    ["A770", null, [v(8, "GDDR6", 256), v(16, "GDDR6", 256)]],
  ]),
  // ---------------- Intel Arc B (Battlemage) ----------------
  ...intel("Arc B", "Xe2-HPG (Battlemage)", [
    ["B570", null, [v(10, "GDDR6", 160)]],
    ["B580", null, [v(12, "GDDR6", 192)]],
  ]),
];

/** Marcas ensambladoras conocidas por fabricante de chip (no exhaustivo; ampliable). */
export const BOARD_PARTNERS: Record<ChipMaker, string[]> = {
  NVIDIA: [
    "ASUS", "MSI", "Gigabyte", "Aorus", "Zotac", "PNY", "Palit", "Gainward", "Inno3D", "EVGA", "Galax", "KFA2",
    "Colorful", "Manli", "Leadtek", "Biostar", "Maxsun", "NVIDIA", "Founders Edition",
  ],
  AMD: ["ASUS", "MSI", "Gigabyte", "Aorus", "Sapphire", "PowerColor", "XFX", "ASRock", "Biostar", "Yeston", "AMD", "Maxsun"],
  Intel: ["Intel", "ASRock", "Sparkle", "Acer", "Gunnir", "Maxsun", "ASUS", "Onix"],
};

/** Valores de "Marca" que indican ausencia de marca real. */
export const GENERIC_BRANDS = ["generica", "generico", "genérica", "genérico", "sin marca", "otra", "otras", "otro", "no aplica", "n/a", "oem genérico"];
