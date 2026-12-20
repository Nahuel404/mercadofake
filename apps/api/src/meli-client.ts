import type { MeliClient, MeliResponse } from "@mercadofake/marketplace-adapters";
import type { Env } from "./env";
import { kvGet, kvPut } from "./kv";

export const MELI_API = "https://api.mercadolibre.com";
export const UPSTREAM_TIMEOUT_MS = 8000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/** Solo se permiten rutas construidas con identificadores validados: el host es fijo (sin SSRF). */
const SAFE_PATH = /^\/(items|products|users|categories)\/[A-Z0-9]{3,20}(\/(description|items))?(\?limit=\d{1,3})?$/;

export class ConfigError extends Error {}

export async function readLimited(res: Response, max = MAX_RESPONSE_BYTES): Promise<string> {
  const len = Number(res.headers.get("content-length") ?? "0");
  if (len > max) throw new Error("Respuesta demasiado grande");
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Error("Respuesta demasiado grande");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}

export async function fetchWithTimeout(url: string, init: RequestInit, ms = UPSTREAM_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort("timeout"), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export function isConfigured(env: Env): boolean {
  return !!(env.ML_ACCESS_TOKEN || (env.ML_CLIENT_ID && env.ML_CLIENT_SECRET && env.ML_REFRESH_TOKEN));
}

/** Memoria por instancia como respaldo si no hay KV. */
const memory: { token?: { value: string; exp: number }; refresh?: string } = {};

async function refreshAccessToken(env: Env): Promise<string> {
  if (!env.ML_CLIENT_ID || !env.ML_CLIENT_SECRET) throw new ConfigError("Faltan ML_CLIENT_ID / ML_CLIENT_SECRET");
  // El refresh token de Mercado Libre se rota en cada uso: se guarda el último en KV.
  const refresh = (await kvGet(env, "ml:refresh_token")) ?? memory.refresh ?? env.ML_REFRESH_TOKEN;
  if (!refresh) throw new ConfigError("Falta ML_REFRESH_TOKEN");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: env.ML_CLIENT_ID,
    client_secret: env.ML_CLIENT_SECRET,
    refresh_token: refresh,
  });
  const res = await fetchWithTimeout(`${MELI_API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
  });
  const text = await readLimited(res, 64 * 1024);
  if (!res.ok) throw new ConfigError(`No se pudo renovar el token de Mercado Libre (${res.status}).`);
  const json = JSON.parse(text) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!json.access_token) throw new ConfigError("Respuesta de token inválida");
  const exp = Date.now() + Math.max(60, (json.expires_in ?? 21600) - 300) * 1000;
  memory.token = { value: json.access_token, exp };
  await kvPut(env, "ml:access_token", JSON.stringify(memory.token), Math.max(60, Math.floor((exp - Date.now()) / 1000)));
  if (json.refresh_token) {
    memory.refresh = json.refresh_token;
    await kvPut(env, "ml:refresh_token", json.refresh_token);
  }
  return json.access_token;
}

async function getAccessToken(env: Env, force = false): Promise<string> {
  if (!force) {
    if (memory.token && memory.token.exp > Date.now()) return memory.token.value;
    const cached = await kvGet(env, "ml:access_token");
    if (cached) {
      try {
        const t = JSON.parse(cached) as { value: string; exp: number };
        if (t.exp > Date.now()) {
          memory.token = t;
          return t.value;
        }
      } catch {
        /* ignorar */
      }
    }
  }
  if (env.ML_CLIENT_ID && env.ML_CLIENT_SECRET && (env.ML_REFRESH_TOKEN || (await kvGet(env, "ml:refresh_token")))) {
    return refreshAccessToken(env);
  }
  if (env.ML_ACCESS_TOKEN) return env.ML_ACCESS_TOKEN;
  throw new ConfigError("El backend no tiene credenciales de Mercado Libre configuradas.");
}

export function createMeliClient(env: Env): MeliClient {
  return {
    async get(path: string): Promise<MeliResponse> {
      if (!SAFE_PATH.test(path)) throw new Error(`Ruta no permitida: ${path}`);
      const call = async (token: string) =>
        fetchWithTimeout(`${MELI_API}${path}`, {
          headers: { authorization: `Bearer ${token}`, accept: "application/json", "user-agent": "MercadoFake/0.1 (+https://github.com/Nahuel404/mercadofake)" },
          redirect: "error",
        });
      let res = await call(await getAccessToken(env));
      if (res.status === 401) res = await call(await getAccessToken(env, true));
      const text = await readLimited(res);
      let body: unknown = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      return { status: res.status, body };
    },
  };
}
