import type { AnalysisResult } from "@mercadofake/shared-types";

const KEY = "mercadofake:history:v1";
const MAX = 50;

export interface HistoryEntry {
  id: string;
  savedAt: string;
  mode: "url" | "manual" | "demo";
  url: string | null;
  result: AnalysisResult;
}

function read(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const data = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(data) ? (data as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: HistoryEntry[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}

export const history = {
  list: read,
  get: (id: string) => read().find((e) => e.id === id) ?? null,
  add(entry: Omit<HistoryEntry, "id" | "savedAt">): HistoryEntry {
    const e: HistoryEntry = { ...entry, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, savedAt: new Date().toISOString() };
    write([e, ...read()]);
    return e;
  },
  remove(id: string) {
    write(read().filter((e) => e.id !== id));
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* noop */
    }
  },
};
