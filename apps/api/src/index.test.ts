import { afterEach, describe, expect, it, vi } from "vitest";
import type { StreamEvent } from "@mercadofake/shared-types";
import worker, { resolveShortLink } from "./index";
import type { Env } from "./env";

const ORIGIN = "https://nahuel404.github.io";
const ctx = { waitUntil: (p: Promise<unknown>) => void p, passThroughOnException() {} } as unknown as ExecutionContext;
let ipCounter = 0;

function req(body: unknown, init: { origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": init.ip ?? `10.0.0.${++ipCounter}` };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  return new Request("https://api.test/api/analyze", { method: "POST", headers, body: JSON.stringify(body) });
}

async function events(res: Response): Promise<StreamEvent[]> {
  const text = await res.text();
  return text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as StreamEvent);
}

const env = (over: Partial<Env> = {}): Env => ({ ALLOWED_ORIGINS: ORIGIN, CACHE_TTL_SECONDS: "0", RATE_LIMIT_PER_MINUTE: "5", ...over });

afterEach(() => vi.unstubAllGlobals());

describe("worker", () => {
  it("health", async () => {
    const res = await worker.fetch(new Request("https://api.test/api/health"), env(), ctx);
    expect(await res.json()).toMatchObject({ ok: true, configured: false });
  });

  it("CORS: rechaza orígenes no permitidos", async () => {
    const res = await worker.fetch(req({ url: "x" }, { origin: "https://evil.example" }), env(), ctx);
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("URL inválida → evento de error, sin llamar afuera", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const ev = await events(await worker.fetch(req({ url: "https://evil.example/MLA-1234567890" }), env({ ML_ACCESS_TOKEN: "t" }), ctx));
    expect(ev[0]).toMatchObject({ type: "error", code: "DOMAIN_NOT_ALLOWED" });
    expect(f).not.toHaveBeenCalled();
  });

  it("sin credenciales → BACKEND_NOT_CONFIGURED", async () => {
    const ev = await events(await worker.fetch(req({ url: "https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM" }), env(), ctx));
    expect(ev.at(-1)).toMatchObject({ code: "BACKEND_NOT_CONFIGURED" });
  });

  it("rechaza offerId malformado", async () => {
    const res = await worker.fetch(req({ url: "https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM", offerId: "../../etc" }), env(), ctx);
    expect(res.status).toBe(400);
  });

  it("rate limiting", async () => {
    const e = env({ RATE_LIMIT_PER_MINUTE: "2" });
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await worker.fetch(req({ url: "x" }, { ip: "1.2.3.4" }), e, ctx)).status);
    expect(codes.at(-1)).toBe(429);
  });

  it("fallo del backend de Mercado Libre → UPSTREAM_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })));
    const ev = await events(await worker.fetch(req({ url: "https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM" }), env({ ML_ACCESS_TOKEN: "t" }), ctx));
    expect(ev.at(-1)).toMatchObject({ type: "error", code: "UPSTREAM_ERROR" });
  });

  it("solo consulta api.mercadolibre.com con token Bearer", async () => {
    const calls: { url: string; auth: string | null }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: string, init: RequestInit) => {
        calls.push({ url: u, auth: new Headers(init.headers).get("authorization") });
        if (u.endsWith("/items/MLA1234567890"))
          return Response.json({ id: "MLA1234567890", title: "Placa De Video Asus Rtx 4060 8gb", seller_id: 1, price: 500000, currency_id: "ARS", condition: "new", attributes: [] });
        return new Response("{}", { status: 404 });
      }),
    );
    const ev = await events(await worker.fetch(req({ url: "https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM" }), env({ ML_ACCESS_TOKEN: "tok" }), ctx));
    expect(ev.at(-1)!.type).toBe("result");
    expect(calls.every((c) => c.url.startsWith("https://api.mercadolibre.com/") && c.auth === "Bearer tok")).toBe(true);
  });
});

describe("enlaces cortos", () => {
  it("sigue redirecciones dentro de la allowlist", async () => {
    const f = vi.fn(async () => new Response(null, { status: 301, headers: { location: "https://articulo.mercadolibre.com.ar/MLA-1234567890-x-_JM" } }));
    expect(await resolveShortLink("https://meli.la/abc", f as unknown as typeof fetch)).toContain("MLA-1234567890");
  });
  it("bloquea redirecciones a otros dominios (SSRF)", async () => {
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    await expect(resolveShortLink("https://meli.la/abc", f as unknown as typeof fetch)).rejects.toMatchObject({ code: "DOMAIN_NOT_ALLOWED" });
  });
});
