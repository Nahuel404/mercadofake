import { AdapterError, fetchMercadoLibreBundle, type MeliClient } from "@mercadofake/marketplace-adapters";
import type { ApiErrorCode, ListingBundle, ParsedListingIds, StreamEvent } from "@mercadofake/shared-types";
import { UrlValidationError, isAllowedListingHost, isShortLinkHost, isValidItemId, parseListingUrl, validateUrl } from "@mercadofake/url-parser";
import type { Env } from "./env";
import { kvGet, kvPut, rateLimit } from "./kv";
import { ConfigError, createMeliClient, fetchWithTimeout, isConfigured } from "./meli-client";

export const API_VERSION = "0.1.0";
const MAX_BODY_BYTES = 4096;
const MAX_REDIRECTS = 3;

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const h: Record<string, string> = { vary: "Origin" };
  if (origin && allowed.includes(origin)) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "GET, POST, OPTIONS";
    h["access-control-allow-headers"] = "content-type";
    h["access-control-max-age"] = "86400";
  }
  return h;
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};

function json(data: unknown, status: number, extra: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra } });
}

function errorEvent(code: ApiErrorCode, message: string): StreamEvent {
  return { type: "error", code, message };
}

/**
 * Resuelve un enlace corto oficial siguiendo manualmente cada redirección y validando
 * que cada destino pertenezca a la allowlist. No sigue redirecciones a otros dominios.
 */
export async function resolveShortLink(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  let current = url;
  for (let i = 0; i < MAX_REDIRECTS; i++) {
    const res = await (fetcher === fetch
      ? fetchWithTimeout(current, { method: "GET", redirect: "manual" }, 5000)
      : fetcher(current, { method: "GET", redirect: "manual" }));
    const loc = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !loc) {
      throw new UrlValidationError("UNSUPPORTED_URL", "No se pudo resolver el enlace corto. Abrilo en el navegador y pegá la URL completa de la publicación.");
    }
    const next = validateUrl(new URL(loc, current).toString());
    if (isAllowedListingHost(next.hostname)) return next.toString();
    if (!isShortLinkHost(next.hostname)) throw new UrlValidationError("DOMAIN_NOT_ALLOWED", "El enlace corto redirige fuera de Mercado Libre Argentina.");
    current = next.toString();
  }
  throw new UrlValidationError("UNSUPPORTED_URL", "Demasiadas redirecciones.");
}

interface AnalyzeRequest {
  url: string;
  offerId?: string;
}

function parseBody(raw: string): AnalyzeRequest {
  const data = JSON.parse(raw) as unknown;
  if (typeof data !== "object" || data === null) throw new Error("bad");
  const { url, offerId } = data as Record<string, unknown>;
  if (typeof url !== "string") throw new Error("bad");
  if (offerId !== undefined && (typeof offerId !== "string" || !isValidItemId(offerId))) throw new Error("bad");
  return { url, ...(offerId ? { offerId } : {}) };
}

export interface Deps {
  client?: MeliClient;
  fetcher?: typeof fetch;
}

export async function runAnalysis(env: Env, req: AnalyzeRequest, emit: (e: StreamEvent) => void, deps: Deps = {}): Promise<void> {
  let ids: ParsedListingIds;
  try {
    ids = parseListingUrl(req.url);
    if (ids.kind === "short_link") {
      emit({ type: "stage", stage: "identify", status: "start", message: "Resolviendo enlace corto" });
      ids = parseListingUrl(await resolveShortLink(ids.normalizedUrl!, deps.fetcher));
    }
  } catch (e) {
    if (e instanceof UrlValidationError) return emit(errorEvent(e.code, e.message));
    return emit(errorEvent("INVALID_URL", "No se pudo interpretar el enlace."));
  }

  if (ids.kind === "user_product" && !ids.selectedOfferId) {
    return emit(errorEvent("OFFER_NOT_IDENTIFIED", "El enlace no indica la oferta exacta (falta el parámetro wid). Abrí la publicación y copiá el enlace de la oferta del vendedor."));
  }
  if (!deps.client && !isConfigured(env)) {
    return emit(errorEvent("BACKEND_NOT_CONFIGURED", "El backend todavía no tiene credenciales de la API de Mercado Libre. Podés usar el análisis manual."));
  }

  const ttl = Number(env.CACHE_TTL_SECONDS ?? "600") || 0;
  const cacheKey = ids.selectedOfferId ? `bundle:${ids.selectedOfferId}:${ids.productId ?? ""}:${ids.sellerIdParam ?? ""}` : null;
  if (cacheKey && ttl > 0) {
    const cached = await kvGet(env, cacheKey);
    if (cached) {
      const bundle = JSON.parse(cached) as ListingBundle;
      for (const s of ["identify", "seller", "specs", "prices"] as const) emit({ type: "stage", stage: s, status: "done", message: "Desde caché" });
      bundle.limitations = [...bundle.limitations, `Datos en caché obtenidos el ${bundle.fetchedAt}.`];
      return emit({ type: "result", bundle });
    }
  }

  try {
    const client = deps.client ?? createMeliClient(env);
    const bundle = await fetchMercadoLibreBundle(ids, client, emit, { chosenOfferId: req.offerId ?? null });
    if (!bundle) return; // se pidió elegir una oferta
    if (cacheKey && ttl > 0) await kvPut(env, cacheKey, JSON.stringify(bundle), ttl);
    emit({ type: "result", bundle });
  } catch (e) {
    if (e instanceof AdapterError) return emit(errorEvent(e.code, e.message));
    if (e instanceof ConfigError) return emit(errorEvent("BACKEND_NOT_CONFIGURED", e.message));
    const msg = String((e as Error)?.message ?? e);
    if (/timeout|abort/i.test(msg)) return emit(errorEvent("TIMEOUT", "Mercado Libre tardó demasiado en responder."));
    return emit(errorEvent("UPSTREAM_ERROR", "Error al consultar Mercado Libre."));
  }
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    const cors = corsHeaders(env, origin);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, ...SECURITY_HEADERS } });

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, version: API_VERSION, configured: isConfigured(env), kv: !!env.CACHE }, 200, cors);
    }

    if (url.pathname === "/api/analyze" && request.method === "POST") {
      if (origin && !cors["access-control-allow-origin"]) return json({ error: "Origen no permitido" }, 403, cors);
      const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
      if (!(await rateLimit(env, ip))) return json({ type: "error", code: "RATE_LIMITED", message: "Demasiadas consultas. Esperá un minuto." }, 429, { ...cors, "retry-after": "60" });
      const ct = request.headers.get("content-type") ?? "";
      if (!ct.includes("application/json")) return json({ error: "Se espera JSON" }, 415, cors);
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return json({ error: "Cuerpo demasiado grande" }, 413, cors);
      let body: AnalyzeRequest;
      try {
        body = parseBody(raw);
      } catch {
        return json({ type: "error", code: "INVALID_URL", message: "Solicitud inválida." }, 400, cors);
      }

      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      const enc = new TextEncoder();
      const emit = (e: StreamEvent) => void writer.write(enc.encode(JSON.stringify(e) + "\n"));
      _ctx.waitUntil(
        runAnalysis(env, body, emit)
          .catch(() => emit(errorEvent("UPSTREAM_ERROR", "Error interno.")))
          .finally(() => writer.close()),
      );
      return new Response(readable, { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8", ...SECURITY_HEADERS, ...cors } });
    }

    return json({ error: "No encontrado" }, 404, cors);
  },
} satisfies ExportedHandler<Env>;
