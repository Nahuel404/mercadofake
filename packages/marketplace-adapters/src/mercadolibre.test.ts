import { describe, expect, it } from "vitest";
import type { StreamEvent } from "@mercadofake/shared-types";
import { parseListingUrl } from "@mercadofake/url-parser";
import { analyze } from "@mercadofake/risk-engine";
import { AdapterError, buildManualBundle, fetchMercadoLibreBundle, type MeliClient } from "./index";

// Respuestas con la forma documentada de la API oficial (valores ficticios).
const ITEM = {
  id: "MLA4346118246",
  title: "MSI GeForce RTX 5070 Ventus 2X OC White 12GB",
  seller_id: 555,
  category_id: "MLA1658",
  price: 400000,
  currency_id: "ARS",
  available_quantity: 1,
  sold_quantity: 0,
  condition: "new",
  permalink: "https://articulo.mercadolibre.com.ar/MLA-4346118246-x-_JM",
  pictures: [{ secure_url: "https://http2.mlstatic.com/D_1.jpg" }, { secure_url: "https://evil.example/x.jpg" }],
  attributes: [
    { id: "BRAND", name: "Marca", value_name: "Genérica" },
    { id: "X1", name: "Memoria", value_name: "1 GB" },
    { id: "X2", name: "Tipo de memoria", value_name: "DDR3" },
  ],
  catalog_product_id: "MLA2065657875",
  catalog_listing: true,
  date_created: "2026-12-01T00:00:00.000Z",
  status: "active",
  tags: ["good_quality_picture"],
  international_delivery_mode: "none",
};
const USER = {
  id: 555,
  nickname: "ABC123XYZ",
  registration_date: "2026-12-01T00:00:00.000-04:00",
  country_id: "AR",
  status: { site_status: "active" },
  tags: ["normal"],
  seller_reputation: { level_id: null, power_seller_status: null, transactions: { total: 0, completed: 0, canceled: 0, ratings: { positive: 0, negative: 0, neutral: 0 } }, metrics: { sales: { completed: 0, period: "60 days" }, claims: { rate: 0 }, cancellations: { rate: 0 } } },
};
const OFFERS = {
  paging: { total: 8 },
  results: [
    { item_id: "MLA4346118246", seller_id: 555, price: 400000, currency_id: "ARS", condition: "new" },
    ...Array.from({ length: 7 }, (_, i) => ({ item_id: `MLA70000000${i}`, seller_id: 100 + i, price: 1_100_000 + i * 20_000, currency_id: "ARS", condition: "new", international_delivery_mode: "none" })),
  ],
};

function fakeClient(routes: Record<string, { status: number; body: unknown }>): MeliClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async get(path) {
      calls.push(path);
      const key = path.split("?")[0]!;
      return routes[key] ?? { status: 404, body: { message: "not_found" } };
    },
  };
}

const ROUTES = {
  "/items/MLA4346118246": { status: 200, body: ITEM },
  "/items/MLA4346118246/description": { status: 200, body: { plain_text: "Nueva. Envíos a todo el país." } },
  "/users/555": { status: 200, body: USER },
  "/categories/MLA1658": { status: 200, body: { name: "Placas de Video" } },
  "/products/MLA2065657875": { status: 200, body: { id: "MLA2065657875", attributes: [{ id: "GPU_MODEL", name: "Modelo de GPU", value_name: "RTX 5070" }] } },
  "/products/MLA2065657875/items": { status: 200, body: OFFERS },
};

describe("adaptador Mercado Libre", () => {
  it("analiza la oferta específica del enlace, no la del catálogo", async () => {
    const events: StreamEvent[] = [];
    const client = fakeClient(ROUTES);
    const ids = parseListingUrl("https://www.mercadolibre.com.ar/x/p/MLA2065657875?pdp_filters=item_id%3AMLA4346118246");
    const b = await fetchMercadoLibreBundle(ids, client, (e) => events.push(e));
    expect(b!.listing.itemId).toBe("MLA4346118246");
    expect(b!.seller!.nickname).toBe("ABC123XYZ");
    expect(b!.listing.pictures).toEqual(["https://http2.mlstatic.com/D_1.jpg"]);
    expect(b!.listing.attributes.find((a) => a.id === "GPU_MODEL")!.source).toBe("catalog");
    expect(events.filter((e) => e.type === "stage" && e.status === "done").map((e) => (e as { stage: string }).stage)).toEqual(["identify", "seller", "specs", "prices"]);
    const r = analyze(b!, { now: new Date("2026-12-19T00:00:00Z") });
    expect(r.rules.find((x) => x.id === "COH_MEMORY_SIZE")!.status).toBe("FAIL");
    expect(r.rules.find((x) => x.id === "PRICE_DEVIATION")!.points).toBe(15);
    expect(r.priceStats!.sampleSize).toBe(7); // excluye la propia oferta
  });

  it("producto de catálogo sin oferta: pide elegir y no sustituye", async () => {
    const events: StreamEvent[] = [];
    const client = fakeClient(ROUTES);
    const b = await fetchMercadoLibreBundle(parseListingUrl("https://www.mercadolibre.com.ar/x/p/MLA2065657875"), client, (e) => events.push(e));
    expect(b).toBeNull();
    const sel = events.find((e) => e.type === "offer_selection_required");
    expect(sel).toBeDefined();
    expect(client.calls.some((c) => c.startsWith("/items/"))).toBe(false);
  });

  it("oferta elegida que no pertenece al producto → error", async () => {
    const client = fakeClient(ROUTES);
    await expect(
      fetchMercadoLibreBundle(parseListingUrl("https://www.mercadolibre.com.ar/x/p/MLA2065657875"), client, () => {}, { chosenOfferId: "MLA999999999" }),
    ).rejects.toBeInstanceOf(AdapterError);
  });

  it("publicación sin acceso → ACCESS_DENIED", async () => {
    const client = fakeClient({ "/items/MLA1234567890": { status: 403, body: { message: "forbidden" } } });
    await expect(
      fetchMercadoLibreBundle(parseListingUrl("https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM"), client, () => {}),
    ).rejects.toMatchObject({ code: "ACCESS_DENIED" });
  });

  it("publicación inexistente → NOT_FOUND", async () => {
    await expect(
      fetchMercadoLibreBundle(parseListingUrl("https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM"), fakeClient({}), () => {}),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("fallos parciales se informan como limitaciones, sin inventar datos", async () => {
    const routes = { ...ROUTES, "/users/555": { status: 500, body: {} }, "/items/MLA4346118246/description": { status: 500, body: {} } };
    const b = await fetchMercadoLibreBundle(parseListingUrl("https://articulo.mercadolibre.com.ar/MLA-4346118246-x-_JM"), fakeClient(routes), () => {});
    expect(b!.seller).toBeNull();
    expect(b!.listing.description).toBeNull();
    expect(b!.limitations.length).toBeGreaterThanOrEqual(2);
  });
});

describe("modo manual", () => {
  it("campos vacíos quedan como no disponibles", () => {
    const b = buildManualBundle({ title: "MSI RTX 5070 12GB", brand: "Genérica", memorySize: "1 GB" });
    expect(b.seller).toBeNull();
    expect(b.priceSamples).toBeNull();
    const r = analyze(b);
    expect(r.rules.find((x) => x.id === "COH_MEMORY_SIZE")!.status).toBe("FAIL");
    expect(r.rules.find((x) => x.id === "SEL_REPUTATION")!.status).toBe("UNKNOWN");
  });
});
