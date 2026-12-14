/**
 * Búsqueda de emisoras en radio-browser.info (directorio libre y comunitario, con CORS).
 * Se prueban varios servidores espejo por si alguno no responde.
 */
import type { ImportedStation } from "./radios";

const SERVERS = [
  "https://de1.api.radio-browser.info",
  "https://nl1.api.radio-browser.info",
  "https://at1.api.radio-browser.info",
  "https://de2.api.radio-browser.info",
  "https://fi1.api.radio-browser.info",
];

let preferred = 0;

export interface SearchParams {
  name?: string;
  tag?: string;
  countrycode?: string;
  limit?: number;
  offset?: number;
  order?: "votes" | "clickcount" | "name" | "bitrate";
}

export interface RBStation {
  stationuuid: string;
  name: string;
  url: string;
  url_resolved: string;
  homepage: string;
  favicon: string;
  tags: string;
  country: string;
  countrycode: string;
  codec: string;
  bitrate: number;
  votes: number;
  clickcount: number;
  lastcheckok: number;
  hls: number;
}

async function get<T>(path: string, fetcher: typeof fetch = fetch): Promise<T> {
  let lastErr: unknown;
  for (let k = 0; k < SERVERS.length; k++) {
    const i = (preferred + k) % SERVERS.length;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetcher(SERVERS[i] + path, { signal: ctrl.signal, headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as T;
      preferred = i;
      return data;
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Sin conexión con el directorio de radios");
}

export function buildSearchQuery(p: SearchParams): string {
  const q = new URLSearchParams();
  if (p.name?.trim()) q.set("name", p.name.trim());
  if (p.tag?.trim()) q.set("tag", p.tag.trim().toLowerCase());
  if (p.countrycode) q.set("countrycode", p.countrycode);
  q.set("hidebroken", "true");
  q.set("order", p.order ?? "votes");
  q.set("reverse", p.order === "name" ? "false" : "true");
  q.set("limit", String(p.limit ?? 60));
  if (p.offset) q.set("offset", String(p.offset));
  return `/json/stations/search?${q.toString()}`;
}

export async function searchStations(p: SearchParams, fetcher?: typeof fetch): Promise<RBStation[]> {
  const list = await get<RBStation[]>(buildSearchQuery(p), fetcher);
  return Array.isArray(list) ? list.filter((s) => s && (s.url_resolved || s.url)) : [];
}

/** Avisa al directorio de que se escuchó la emisora (lo piden para ordenar por popularidad). */
export function countClick(uuid: string): void {
  get(`/json/url/${encodeURIComponent(uuid)}`).catch(() => {});
}

export function toStation(s: RBStation): ImportedStation {
  return {
    name: s.name.trim() || "Emisora",
    url: (s.url_resolved || s.url).trim(),
    homepage: s.homepage || undefined,
    favicon: s.favicon || undefined,
    tags: s.tags || undefined,
    country: s.country || undefined,
    countrycode: s.countrycode || undefined,
    codec: s.codec || undefined,
    bitrate: s.bitrate > 0 ? s.bitrate : undefined,
    uuid: s.stationuuid,
  };
}

export const COUNTRIES: Array<[string, string]> = [
  ["", "Todos los países"],
  ["CO", "Colombia"],
  ["MX", "México"],
  ["AR", "Argentina"],
  ["CL", "Chile"],
  ["PE", "Perú"],
  ["EC", "Ecuador"],
  ["VE", "Venezuela"],
  ["BO", "Bolivia"],
  ["UY", "Uruguay"],
  ["PY", "Paraguay"],
  ["CR", "Costa Rica"],
  ["PA", "Panamá"],
  ["DO", "República Dominicana"],
  ["PR", "Puerto Rico"],
  ["CU", "Cuba"],
  ["GT", "Guatemala"],
  ["SV", "El Salvador"],
  ["HN", "Honduras"],
  ["NI", "Nicaragua"],
  ["ES", "España"],
  ["US", "Estados Unidos"],
  ["BR", "Brasil"],
  ["GB", "Reino Unido"],
  ["FR", "Francia"],
  ["DE", "Alemania"],
  ["IT", "Italia"],
  ["JP", "Japón"],
];

export const GENRES = [
  "salsa",
  "vallenato",
  "reggaeton",
  "rock",
  "pop",
  "jazz",
  "classical",
  "electronic",
  "news",
  "cumbia",
  "merengue",
  "bachata",
  "lounge",
  "80s",
  "90s",
];
