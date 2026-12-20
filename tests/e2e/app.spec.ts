import { expect, test, type Page } from "@playwright/test";
import { DEMO_SCAM } from "../../packages/risk-engine/src/fixtures";

// El build de E2E usa PUBLIC_API_URL=https://api.mercadofake.test (ver package.json → test:e2e:build).
const API = "https://api.mercadofake.test/api/analyze";
const LISTING_URL = "https://www.mercadolibre.com.ar/placa/p/MLA2065657875?pdp_filters=item_id%3AMLA4346118246";

function ndjson(events: unknown[]) {
  return events.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

async function mockApi(page: Page, events: unknown[], status = 200) {
  await page.route(API, (route) =>
    route.fulfill({ status, contentType: "application/x-ndjson", headers: { "access-control-allow-origin": "*" }, body: ndjson(events) }),
  );
}

const realBundle = { ...DEMO_SCAM, demo: undefined, limitations: [] };

test("portada: título, disclaimer y logo propio", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "¿Es segura esta publicación?" })).toBeVisible();
  await expect(page.getByTestId("disclaimer")).toContainText("No está afiliado, patrocinado ni respaldado por Mercado Libre");
  await expect(page.getByRole("button", { name: /Analizar publicación/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("valida URLs en el navegador sin llamar al backend", async ({ page }) => {
  let called = false;
  await page.route(API, (r) => {
    called = true;
    return r.abort();
  });
  await page.goto("./");
  await page.getByTestId("url-input").fill("https://www.mercadolibre.com.mx/MLM-123456789-x");
  await page.getByTestId("analyze-btn").click();
  await expect(page.getByTestId("url-error")).toContainText("Mercado Libre Argentina");
  expect(called).toBe(false);
});

test("análisis completo con progreso real y tabla de inconsistencias", async ({ page }) => {
  await mockApi(page, [
    { type: "stage", stage: "identify", status: "start" },
    { type: "stage", stage: "identify", status: "done", message: "Oferta MLA000000002" },
    { type: "stage", stage: "seller", status: "start" },
    { type: "stage", stage: "seller", status: "done" },
    { type: "stage", stage: "specs", status: "start" },
    { type: "stage", stage: "specs", status: "done" },
    { type: "stage", stage: "prices", status: "start" },
    { type: "stage", stage: "prices", status: "done" },
    { type: "result", bundle: realBundle },
  ]);
  await page.goto("./");
  await page.getByTestId("url-input").fill(LISTING_URL);
  await page.getByTestId("analyze-btn").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await expect(page.getByTestId("risk-level")).toHaveText(/Riesgo (alto|crítico)/);
  const table = page.getByTestId("specs-table");
  await expect(table).toContainText("1 GB");
  await expect(table).toContainText("DDR3");
  await expect(table).toContainText("Genérica");
  await expect(page.getByTestId("demo-banner")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByTestId("export-json").click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test("fallo del backend: muestra error y ofrece análisis manual", async ({ page }) => {
  await mockApi(page, [{ type: "stage", stage: "identify", status: "start" }, { type: "error", code: "UPSTREAM_ERROR", message: "Error al consultar Mercado Libre." }]);
  await page.goto("./");
  await page.getByTestId("url-input").fill(LISTING_URL);
  await page.getByTestId("analyze-btn").click();
  await expect(page.getByTestId("error")).toContainText("Error al consultar Mercado Libre");
  await expect(page.getByTestId("step-identify")).toHaveAttribute("data-status", "error");
  await page.getByRole("button", { name: "Analizar manualmente" }).click();
  await expect(page.getByTestId("manual-form")).toBeVisible();
});

test("backend caído (sin conexión)", async ({ page }) => {
  await page.route(API, (r) => r.abort("connectionrefused"));
  await page.goto("./");
  await page.getByTestId("url-input").fill(LISTING_URL);
  await page.getByTestId("analyze-btn").click();
  await expect(page.getByTestId("error")).toBeVisible();
});

test("producto de catálogo sin oferta: pide elegir", async ({ page }) => {
  await mockApi(page, [
    { type: "stage", stage: "identify", status: "start" },
    { type: "stage", stage: "identify", status: "done" },
    { type: "offer_selection_required", productId: "MLA2065657875", message: "Elegí la oferta", offers: [{ itemId: "MLA111111111", sellerId: "1", price: 1000000, currency: "ARS", condition: "new" }] },
  ]);
  await page.goto("./");
  await page.getByTestId("url-input").fill("https://www.mercadolibre.com.ar/placa/p/MLA2065657875");
  await page.getByTestId("analyze-btn").click();
  await expect(page.getByTestId("offer-picker")).toContainText("MLA111111111");
});

test("modo demostración está identificado", async ({ page }) => {
  await page.goto("./?demo=1");
  await expect(page.getByTestId("demo-banner")).toBeVisible();
  await expect(page.getByTestId("risk-value")).toBeVisible();
});

test("análisis manual con pocos datos → información insuficiente", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("manual-link").click();
  await page.getByTestId("manual-title").fill("Placa de video MSI RTX 5070 12GB");
  await page.getByTestId("manual-submit").click();
  await expect(page.getByTestId("risk-level")).toHaveText("Información insuficiente");
});

test("historial: guarda, compara y elimina", async ({ page }) => {
  await page.goto("./?demo=1");
  await expect(page.getByTestId("result")).toBeVisible();
  await page.goto("./");
  await page.getByTestId("manual-link").click();
  await page.getByTestId("manual-title").fill("Asus RTX 4060 8GB");
  await page.getByTestId("manual-submit").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await page.goto("./historial/");
  const items = page.getByTestId("history-list").locator("li");
  await expect(items).toHaveCount(2);
  await items.nth(0).getByRole("checkbox").check();
  await items.nth(1).getByRole("checkbox").check();
  await expect(page.getByTestId("compare")).toBeVisible();
  await items.nth(0).getByRole("button", { name: "Eliminar" }).click();
  await expect(items).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("history-clear").click();
  await expect(page.getByTestId("history-empty")).toBeVisible();
});

test("metodología y cómo funciona", async ({ page }) => {
  await page.goto("./metodologia/");
  await expect(page.getByRole("heading", { name: "Metodología" })).toBeVisible();
  await expect(page.getByText("COH_MEMORY_SIZE")).toBeVisible();
  await page.goto("./como-funciona/");
  await expect(page.getByRole("heading", { name: "Cómo funciona" })).toBeVisible();
});
