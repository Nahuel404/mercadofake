import { describe, expect, it } from "vitest";
import {
  GPU_MODELS,
  classifyListing,
  detectBoardPartners,
  detectGpuMentions,
  detectPrimaryModel,
  isGenericBrand,
  parseMemorySizeGb,
  parseMemoryType,
  parseTitleMemoryGb,
} from "./index";

describe("base de conocimiento", () => {
  it("ids únicos y datos completos", () => {
    const ids = GPU_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of GPU_MODELS) {
      expect(m.variants.length).toBeGreaterThan(0);
      expect(m.sourceUrl).toMatch(/^https:\/\/(www\.)?(nvidia|amd|intel)\./);
    }
  });
  it("cubre las familias pedidas", () => {
    const fams = new Set(GPU_MODELS.map((m) => m.family));
    for (const f of ["RTX 30", "RTX 40", "RTX 50", "RX 6000", "RX 7000", "RX 9000", "Arc A", "Arc B"]) expect(fams.has(f)).toBe(true);
  });
});

describe("normalización de modelos", () => {
  it.each(["RTX5070", "RTX-5070", "RTX 5070", "GeForce RTX 5070", "NVIDIA 5070", "Placa Msi Geforce Rtx 5070 Ventus"])("%s → RTX 5070", (t) => {
    expect(detectPrimaryModel(t)?.model?.id).toBe("nvidia-rtx-5070");
  });
  it("distingue Ti, SUPER y Ti SUPER", () => {
    expect(detectPrimaryModel("RTX 4070 Ti Super 16gb")?.model?.id).toBe("nvidia-rtx-4070-ti-super");
    expect(detectPrimaryModel("RTX4070TI")?.model?.id).toBe("nvidia-rtx-4070-ti");
    expect(detectPrimaryModel("rtx 4070 super")?.model?.id).toBe("nvidia-rtx-4070-super");
  });
  it("AMD e Intel", () => {
    expect(detectPrimaryModel("Sapphire Pulse Radeon RX 7900 XTX 24GB")?.model?.id).toBe("amd-rx-7900-xtx");
    expect(detectPrimaryModel("RX9060XT 16GB")?.model?.id).toBe("amd-rx-9060-xt");
    expect(detectPrimaryModel("Intel Arc B580 Limited Edition")?.model?.id).toBe("intel-arc-b580");
  });
  it("modelo inexistente se reporta sin modelo", () => {
    const m = detectPrimaryModel("RTX 5075 12GB");
    expect(m?.model).toBeNull();
    expect(m?.number).toBe("5075");
  });
  it("familias antiguas se marcan como legacy, no inexistentes", () => {
    expect(detectPrimaryModel("RTX 2060 Super")?.legacy).toBe(true);
    expect(detectPrimaryModel("GTX 1660 Ti")?.legacy).toBe(true);
    expect(detectPrimaryModel("RX 8800 XT")?.legacy).toBeUndefined();
  });
  it("detecta múltiples modelos (keyword stuffing)", () => {
    expect(detectGpuMentions("RTX 3060 3070 RTX 3080 RTX 4060 RX 6600").length).toBeGreaterThanOrEqual(3);
  });
});

describe("parsers", () => {
  it("memoria", () => {
    expect(parseMemorySizeGb("1 GB")).toBe(1);
    expect(parseMemorySizeGb("12GB")).toBe(12);
    expect(parseMemorySizeGb("12288 MB")).toBe(12);
    expect(parseMemorySizeGb("sin dato")).toBeNull();
    expect(parseTitleMemoryGb("MSI GeForce RTX 5070 Ventus 2X OC White 12GB")).toBe(12);
    expect(parseMemoryType("DDR3")).toBe("DDR3");
    expect(parseMemoryType("Gddr6x")).toBe("GDDR6X");
  });
  it("marcas", () => {
    expect(isGenericBrand("Genérica")).toBe(true);
    expect(isGenericBrand("MSI")).toBe(false);
    expect(detectBoardPartners("MSI GeForce RTX 5070 Ventus")).toContain("MSI");
  });
});

describe("clasificación (prevención de falsos positivos)", () => {
  it.each([
    ["Soporte Anti Sag Para Placa De Video RTX 4090", "accessory"],
    ["Backplate Rtx 3080 Aluminio", "accessory"],
    ["Caja Vacía Rtx 4070 Original", "accessory"],
    ["Notebook Asus Tuf Rtx 4060 16gb", "laptop"],
    ["Pc Gamer Ryzen 7 Rtx 4070 32gb", "complete_pc"],
    ["Placa De Video Msi Rtx 5070 Ventus 12gb", "gpu"],
    ["Zapatillas Running", "unknown"],
  ])("%s → %s", (title, kind) => {
    expect(classifyListing(title)).toBe(kind);
  });
});
