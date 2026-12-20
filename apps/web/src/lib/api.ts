import type { ApiErrorCode, StreamEvent } from "@mercadofake/shared-types";

export const API_BASE: string = (import.meta.env.PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const apiConfigured = API_BASE.length > 0;

/**
 * Llama al backend y procesa el progreso REAL que emite (NDJSON).
 * Cada evento llega cuando la etapa efectivamente ocurre en el servidor.
 */
export async function streamAnalyze(
  url: string,
  offerId: string | null,
  onEvent: (e: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!apiConfigured) {
    onEvent({ type: "error", code: "BACKEND_NOT_CONFIGURED", message: "Esta instalación no tiene backend configurado. Usá el análisis manual." });
    return;
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(offerId ? { url, offerId } : { url }),
      signal,
    });
  } catch {
    onEvent({ type: "error", code: "UPSTREAM_ERROR", message: "No se pudo conectar con el backend de MercadoFake." });
    return;
  }
  if (!res.ok && !(res.headers.get("content-type") ?? "").includes("ndjson")) {
    let msg = `El backend respondió con error ${res.status}.`;
    let code: ApiErrorCode = "UPSTREAM_ERROR";
    try {
      const j = (await res.json()) as { message?: string; code?: string };
      if (j.message) msg = j.message;
      if (j.code) code = j.code as ApiErrorCode;
    } catch {
      /* noop */
    }
    if (res.status === 429) code = "RATE_LIMITED";
    onEvent({ type: "error", code, message: msg });
    return;
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        onEvent(JSON.parse(line) as StreamEvent);
      } catch {
        /* línea corrupta: se ignora */
      }
    }
  }
}
