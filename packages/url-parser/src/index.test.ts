import { describe, expect, it } from "vitest";
import { parseListingUrl, UrlValidationError, extractPdpFilterItemId } from "./index";

describe("parseListingUrl", () => {
  it("publicación tradicional con tracking", () => {
    const r = parseListingUrl(
      "https://articulo.mercadolibre.com.ar/MLA-1234567890-placa-de-video-rtx-4060-_JM?searchVariation=123&position=3&search_layout=grid&type=item&tracking_id=abc",
    );
    expect(r.kind).toBe("item");
    expect(r.itemId).toBe("MLA1234567890");
    expect(r.selectedOfferId).toBe("MLA1234567890");
    expect(r.normalizedUrl).not.toContain("tracking_id");
    expect(r.normalizedUrl).not.toContain("position");
  });

  it("catálogo con pdp_filters diferencia producto y oferta (ejemplo real)", () => {
    const r = parseListingUrl(
      "https://www.mercadolibre.com.ar/placa-de-video-msi-geforce-rtx-5070/p/MLA2065657875?pdp_filters=item_id%3AMLA4346118246&matt_tool=123",
    );
    expect(r.kind).toBe("catalog_offer");
    expect(r.productId).toBe("MLA2065657875");
    expect(r.selectedOfferId).toBe("MLA4346118246");
    expect(r.pdpFilterItemId).toBe("MLA4346118246");
    expect(r.normalizedUrl).toContain("pdp_filters");
    expect(r.normalizedUrl).not.toContain("matt_tool");
  });

  it("catálogo con wid en el hash", () => {
    const r = parseListingUrl("https://www.mercadolibre.com.ar/algo/p/MLA2065657875#wid=MLA4346118246&sid=share");
    expect(r.wid).toBe("MLA4346118246");
    expect(r.selectedOfferId).toBe("MLA4346118246");
  });

  it("catálogo con item_id", () => {
    const r = parseListingUrl("https://www.mercadolibre.com.ar/algo/p/MLA2065657875?item_id=MLA4346118246");
    expect(r.itemIdParam).toBe("MLA4346118246");
    expect(r.kind).toBe("catalog_offer");
  });

  it("catálogo sin oferta: no inventa una", () => {
    const r = parseListingUrl("https://www.mercadolibre.com.ar/algo/p/MLA2065657875");
    expect(r.kind).toBe("catalog_product");
    expect(r.selectedOfferId).toBeNull();
  });

  it("user product con wid", () => {
    const r = parseListingUrl("https://www.mercadolibre.com.ar/algo/up/MLAU123456789?wid=MLA987654321");
    expect(r.userProductId).toBe("MLAU123456789");
    expect(r.selectedOfferId).toBe("MLA987654321");
  });

  it("enlace corto oficial", () => {
    const r = parseListingUrl("https://meli.la/2AbCdEf");
    expect(r.kind).toBe("short_link");
  });

  it("acepta URL sin esquema", () => {
    expect(parseListingUrl("articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM").itemId).toBe("MLA1234567890");
  });

  it("identificadores contradictorios: advierte", () => {
    const r = parseListingUrl("https://www.mercadolibre.com.ar/x/p/MLA2065657875?wid=MLA111111111&pdp_filters=item_id:MLA222222222");
    expect(r.warnings.length).toBe(1);
    expect(r.selectedOfferId).toBe("MLA111111111");
  });

  it.each([
    ["", "INVALID_URL"],
    ["no es una url", "INVALID_URL"],
    ["https://mercadolibre.com.ar.evil.com/MLA-123456789", "DOMAIN_NOT_ALLOWED"],
    ["https://www.mercadolibre.com.mx/MLM-123456789-x", "DOMAIN_NOT_ALLOWED"],
    ["https://evil.com/?u=https://articulo.mercadolibre.com.ar/MLA-1234567890", "DOMAIN_NOT_ALLOWED"],
    ["https://user:pass@articulo.mercadolibre.com.ar/MLA-1234567890-x", "INVALID_URL"],
    ["https://articulo.mercadolibre.com.ar:8443/MLA-1234567890-x", "INVALID_URL"],
    ["javascript:alert(1)", "INVALID_URL"],
    ["https://127.0.0.1/MLA-1234567890", "DOMAIN_NOT_ALLOWED"],
    ["https://listado.mercadolibre.com.ar/rtx-4060", "DOMAIN_NOT_ALLOWED"],
    ["https://www.mercadolibre.com.ar/ofertas", "UNSUPPORTED_URL"],
  ])("rechaza %s", (input, code) => {
    try {
      parseListingUrl(input);
      throw new Error("debería fallar");
    } catch (e) {
      expect(e).toBeInstanceOf(UrlValidationError);
      expect((e as UrlValidationError).code).toBe(code);
    }
  });
});

describe("extractPdpFilterItemId", () => {
  it("formato compuesto", () => {
    expect(extractPdpFilterItemId("category:MLA1658|item_id:MLA4346118246")).toBe("MLA4346118246");
  });
  it("vacío", () => expect(extractPdpFilterItemId(null)).toBeNull());
});
