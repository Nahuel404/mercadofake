import { describe, expect, it } from "vitest";
import { analyze, DEFAULT_CONFIG, RULE_DEFINITIONS, computePriceStats } from "./index";
import { DEMO_SCAM, baseListing, bundle, goodSeller, newSeller, samples } from "./fixtures";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const run = (b = bundle()) => analyze(b, { now: NOW });
const rule = (r: ReturnType<typeof run>, id: string) => r.rules.find((x) => x.id === id)!;

describe("configuración", () => {
  it("los pesos suman 100", () => {
    const total = Object.values(RULE_DEFINITIONS).reduce((a, r) => a + r.weight, 0);
    expect(total).toBe(100);
  });
  it("distribución por categoría", () => {
    const by: Record<string, number> = {};
    for (const r of Object.values(RULE_DEFINITIONS)) by[r.category] = (by[r.category] ?? 0) + r.weight;
    expect(by).toEqual({ coherence: 40, seller: 25, price: 15, content: 10, patterns: 10 });
  });
});

describe("ejemplo del enunciado (MSI RTX 5070 / Genérica / 1 GB / DDR3)", () => {
  const r = run(DEMO_SCAM);
  it("detecta las tres inconsistencias", () => {
    expect(rule(r, "COH_MEMORY_SIZE").status).toBe("FAIL");
    expect(rule(r, "COH_BRAND").status).toBe("FAIL");
    expect(rule(r, "COH_TECH_OTHER").status).toBe("FAIL");
    expect(rule(r, "COH_TECH_OTHER").explanation).toMatch(/DDR3 es memoria de sistema/);
  });
  it("muestra tabla publicado/esperado", () => {
    const ev = rule(r, "COH_MEMORY_SIZE").evidence.find((e) => e.label.startsWith("Memoria (atributo)"))!;
    expect(ev.published).toBe("1 GB");
    expect(ev.expected).toBe("12 GB");
  });
  it("riesgo alto o crítico con cobertura suficiente", () => {
    expect(r.riskScore).not.toBeNull();
    expect(r.riskScore!).toBeGreaterThanOrEqual(60);
    expect(r.coverage).toBeGreaterThanOrEqual(40);
  });
  it("precio > 50% bajo la mediana → 15 puntos", () => {
    expect(rule(r, "PRICE_DEVIATION").points).toBe(15);
  });
  it("cuenta nueva sin ventas: penaliza trayectoria pero no reputación inexistente", () => {
    expect(rule(r, "SEL_NEW_ACCOUNT").status).toBe("FAIL");
    expect(rule(r, "SEL_REPUTATION").status).toBe("UNKNOWN");
  });
});

describe("producto legítimo", () => {
  const r = run();
  it("riesgo bajo, sin alertas", () => {
    expect(r.level).toBe("low");
    expect(r.counts.alerts).toBe(0);
    expect(r.riskScore).toBe(0);
  });
  it("modelo detectado", () => expect(r.detectedModel?.id).toBe("nvidia-rtx-4060"));
});

describe("datos faltantes", () => {
  it("sin vendedor ni precios ni descripción: no se convierte en señal de seguridad", () => {
    const r = run(bundle({ seller: null, priceSamples: null, listing: baseListing({ description: null, attributes: [] }) }));
    expect(rule(r, "SEL_REPUTATION").status).toBe("UNKNOWN");
    expect(rule(r, "PRICE_DEVIATION").status).toBe("UNKNOWN");
    expect(r.coverage).toBeLessThan(40);
    expect(r.riskScore).toBeNull();
    expect(r.level).toBe("insufficient");
  });
  it("categoría no soportada → no aplica y cobertura baja", () => {
    const r = run(bundle({ seller: null, priceSamples: null, listing: baseListing({ title: "Zapatillas Running Hombre", categoryName: null, attributes: [], description: null }) }));
    expect(rule(r, "COH_MEMORY_SIZE").status).toBe("NOT_APPLICABLE");
    expect(r.level).toBe("insufficient");
  });
});

describe("prevención de falsos positivos", () => {
  it("accesorio con nombre de modelo no dispara reglas técnicas", () => {
    const r = run(bundle({ listing: baseListing({ title: "Soporte Anti Sag Para Placa De Video Rtx 4090", attributes: [{ id: "BRAND", name: "Marca", value: "Genérica", source: "item" }], price: 15000 }), priceSamples: null }));
    expect(rule(r, "COH_BRAND").status).toBe("NOT_APPLICABLE");
    expect(rule(r, "COH_MEMORY_SIZE").status).toBe("NOT_APPLICABLE");
  });
  it("notebook no se compara con placas desktop", () => {
    const r = run(bundle({ listing: baseListing({ title: "Notebook Lenovo Legion Rtx 4070 8gb 32gb Ram", attributes: [{ id: null, name: "Memoria", value: "32 GB", source: "item" }] }) }));
    expect(rule(r, "COH_MEMORY_SIZE").status).toBe("NOT_APPLICABLE");
  });
  it("cuenta antigua sin ventas no se penaliza", () => {
    const r = run(bundle({ seller: goodSeller({ registrationDate: "2015-01-01T00:00:00Z", transactionsCompleted: 0, transactionsTotal: 0, reputationLevel: null, metricsSalesCompleted: 0 }) }));
    expect(rule(r, "SEL_NEW_ACCOUNT").status).toBe("PASS");
  });
  it("vendedor internacional no se penaliza por serlo", () => {
    const r = run(bundle({ seller: goodSeller({ countryId: "CN" }), listing: baseListing({ international: true }) }));
    expect(r.counts.alerts).toBe(0);
  });
  it("vendedor alfanumérico no se penaliza", () => {
    const r = run(bundle({ seller: goodSeller({ nickname: "XJ8823KLM2" }) }));
    expect(r.counts.alerts).toBe(0);
  });
  it("marca = fabricante del chip es válido", () => {
    const r = run(bundle({ listing: baseListing({ attributes: [{ id: "BRAND", name: "Marca", value: "NVIDIA", source: "item" }] }) }));
    expect(rule(r, "COH_BRAND").status).toBe("PASS");
  });
  it("EAN en la descripción no se confunde con teléfono", () => {
    const r = run(bundle({ listing: baseListing({ description: "EAN 4711081234567. Part number 90YV0JC0-M0NA00." }) }));
    expect(rule(r, "CNT_OFF_PLATFORM").status).toBe("PASS");
  });
});

describe("especificaciones contradictorias y contenido", () => {
  it("modelo inexistente", () => {
    const r = run(bundle({ listing: baseListing({ title: "Placa De Video Rtx 5075 12gb", attributes: [] }) }));
    expect(rule(r, "COH_MODEL").status).toBe("FAIL");
  });
  it("atributo de modelo contradictorio", () => {
    const r = run(bundle({ listing: baseListing({ attributes: [{ id: "MODEL", name: "Modelo", value: "GT 710", source: "item" }, { id: "GPU_MODEL", name: "Modelo de GPU", value: "RTX 3050", source: "item" }] }) }));
    expect(rule(r, "COH_MODEL").status).toBe("FAIL");
  });
  it("error de catálogo → advertencia, no falla del vendedor, y sin doble conteo", () => {
    const r = run(bundle({ listing: baseListing({ catalogListing: true, attributes: [{ id: null, name: "Capacidad de memoria", value: "4 GB", source: "catalog" }] }) }));
    expect(rule(r, "COH_MEMORY_SIZE").status).toBe("WARNING");
    expect(rule(r, "PAT_CATALOG_ANOMALY").status).toBe("WARNING");
    expect(rule(r, "PAT_CATALOG_ANOMALY").points).toBe(0);
  });
  it("pago por fuera de la plataforma", () => {
    const r = run(bundle({ listing: baseListing({ description: "Escribime por WhatsApp y te hago precio por transferencia" }) }));
    expect(rule(r, "CNT_OFF_PLATFORM").status).toBe("FAIL");
    expect(r.riskScore!).toBeGreaterThanOrEqual(60);
  });
  it("caja vacía", () => {
    const r = run(bundle({ listing: baseListing({ description: "Se vende solo la caja original, no incluye placa." }) }));
    expect(rule(r, "CNT_ACCESSORY_AS_PRODUCT").status).toBe("FAIL");
  });
  it("keyword stuffing", () => {
    const r = run(bundle({ listing: baseListing({ title: "Placa Video Rtx 3060 3070 Rtx 3080 Rx 6600" }) }));
    expect(rule(r, "CNT_KEYWORD_STUFFING").status).toBe("FAIL");
  });
  it("condición nueva pero texto dice que no funciona", () => {
    const r = run(bundle({ listing: baseListing({ description: "No da video, para repuesto." }) }));
    expect(rule(r, "CNT_CONDITION").status).toBe("FAIL");
  });
});

describe("vendedor", () => {
  it("reputación roja y reclamos altos", () => {
    const r = run(bundle({ seller: goodSeller({ reputationLevel: "1_red", claimsRate: 0.06, cancellationsRate: 0.02 }) }));
    expect(rule(r, "SEL_REPUTATION").status).toBe("FAIL");
    expect(rule(r, "SEL_CLAIMS").status).toBe("FAIL");
    expect(rule(r, "SEL_CANCELLATIONS").status).toBe("WARNING");
  });
  it("tasas con poco volumen → desconocido", () => {
    const r = run(bundle({ seller: newSeller({ claimsRate: 0.5, metricsSalesCompleted: 2, transactionsCompleted: 2 }) }));
    expect(rule(r, "SEL_CLAIMS").status).toBe("UNKNOWN");
  });
  it("vendedor del enlace distinto al de la publicación", () => {
    const b = bundle();
    b.identifiers.sellerIdParam = "999";
    expect(rule(run(b), "SEL_IDENTITY").status).toBe("FAIL");
  });
});

describe("precios", () => {
  it.each([
    [0.75, 4],
    [0.65, 8],
    [0.55, 12],
    [0.45, 15],
    [0.85, 0],
  ])("precio = %s × mediana → %s puntos (tramos excluyentes)", (ratio, pts) => {
    const r = run(bundle({ listing: baseListing({ price: 500000 * ratio }), priceSamples: { method: "t", fetchedAt: "x", samples: samples(500000) } }));
    expect(rule(r, "PRICE_DEVIATION").points).toBe(pts);
  });
  it("excluye la propia publicación y otra condición", () => {
    const l = baseListing();
    const s = samples(500000, 4, [
      { itemId: l.itemId!, sellerId: "x", price: 1, currency: "ARS", condition: "new", international: false },
      { itemId: "MLA1", sellerId: "y", price: 100, currency: "ARS", condition: "used", international: false },
    ]);
    const c = computePriceStats(l, { method: "t", fetchedAt: "x", samples: s }, DEFAULT_CONFIG);
    expect(c.stats).toBeNull();
    expect(c.reason).toMatch(/insuficiente/);
  });
  it("elimina atípicos con IQR", () => {
    const l = baseListing({ price: 500000 });
    const s = samples(500000, 10, [{ itemId: "MLAX", sellerId: "z", price: 50_000_000, currency: "ARS", condition: "new", international: false }]);
    const c = computePriceStats(l, { method: "t", fetchedAt: "x", samples: s }, DEFAULT_CONFIG);
    expect(c.stats!.excludedOutliers).toBe(1);
    expect(Math.abs(c.stats!.median - 500000)).toBeLessThan(20000);
  });
  it("no mezcla nacionales e internacionales", () => {
    const l = baseListing({ international: false });
    const intl = samples(100000, 10).map((x) => ({ ...x, international: true }));
    const c = computePriceStats(l, { method: "t", fetchedAt: "x", samples: intl }, DEFAULT_CONFIG);
    expect(c.stats).toBeNull();
  });
});
