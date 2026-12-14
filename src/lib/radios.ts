/** Emisoras favoritas: modelo, guardado local e importación/exportación (JSON, M3U, PLS). */
import { isHttpUrl, uid } from "./format";

export interface Station {
  id: string;
  name: string;
  /** URL del stream de audio. */
  url: string;
  homepage?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  countrycode?: string;
  codec?: string;
  bitrate?: number;
  /** stationuuid de radio-browser.info, si vino de la búsqueda. */
  uuid?: string;
  added?: number;
}

const KEY = "virtualnamp.radios.v1";

type Listener = () => void;

export class RadioStore {
  private items: Station[] = [];
  private listeners = new Set<Listener>();

  constructor(private storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage()) {
    try {
      const raw = this.storage?.getItem(KEY);
      if (raw) this.items = sanitize(JSON.parse(raw));
    } catch {
      this.items = [];
    }
  }

  get all(): readonly Station[] {
    return this.items;
  }

  get(id: string): Station | undefined {
    return this.items.find((s) => s.id === id);
  }

  findByUrl(url: string): Station | undefined {
    const n = normUrl(url);
    return this.items.find((s) => normUrl(s.url) === n);
  }

  findByUuid(uuid: string): Station | undefined {
    return this.items.find((s) => s.uuid === uuid);
  }

  /** Añade (o devuelve la existente si la URL ya está guardada). */
  add(s: Omit<Station, "id"> & { id?: string }): Station {
    const existing = (s.uuid && this.findByUuid(s.uuid)) || this.findByUrl(s.url);
    if (existing) return existing;
    const st: Station = { ...s, id: s.id && !this.get(s.id) ? s.id : uid(), added: s.added ?? Date.now() };
    this.items.push(st);
    this.save();
    return st;
  }

  update(id: string, patch: Partial<Station>): void {
    const i = this.items.findIndex((s) => s.id === id);
    if (i < 0) return;
    this.items[i] = { ...this.items[i], ...patch, id };
    this.save();
  }

  remove(id: string): void {
    this.items = this.items.filter((s) => s.id !== id);
    this.save();
  }

  move(id: string, delta: number): void {
    const i = this.items.findIndex((s) => s.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= this.items.length) return;
    const [it] = this.items.splice(i, 1);
    this.items.splice(j, 0, it);
    this.save();
  }

  /** Importa emisoras; devuelve cuántas nuevas se añadieron. */
  importMany(list: Array<Omit<Station, "id">>): number {
    let added = 0;
    for (const s of list) {
      if (!isHttpUrl(s.url)) continue;
      if (this.findByUrl(s.url) || (s.uuid && this.findByUuid(s.uuid))) continue;
      this.items.push({ ...s, id: uid(), added: Date.now() });
      added++;
    }
    if (added) this.save();
    return added;
  }

  replaceAll(list: Station[]): void {
    this.items = sanitize(list);
    this.save();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.items));
    } catch {
      /* almacenamiento lleno o bloqueado */
    }
    this.listeners.forEach((fn) => fn());
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function normUrl(u: string): string {
  return u.trim().replace(/\/+$/, "").toLowerCase();
}

function sanitize(x: unknown): Station[] {
  if (!Array.isArray(x)) return [];
  const out: Station[] = [];
  for (const r of x) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const url = typeof o.url === "string" ? o.url.trim() : "";
    if (!isHttpUrl(url)) continue;
    out.push({
      id: typeof o.id === "string" && o.id ? o.id : uid(),
      name: (typeof o.name === "string" && o.name.trim()) || url,
      url,
      homepage: str(o.homepage),
      favicon: str(o.favicon),
      tags: str(o.tags),
      country: str(o.country),
      countrycode: str(o.countrycode),
      codec: str(o.codec),
      bitrate: typeof o.bitrate === "number" && o.bitrate > 0 ? o.bitrate : undefined,
      uuid: str(o.uuid),
      added: typeof o.added === "number" ? o.added : undefined,
    });
  }
  return out;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

// ---------------------------------------------------------------------------
// Formatos de lista
// ---------------------------------------------------------------------------

export type ImportedStation = Omit<Station, "id">;

/** Detecta el formato (JSON, PLS o M3U) y devuelve las emisoras encontradas. */
export function parseStationList(text: string): ImportedStation[] {
  const t = text.replace(/^﻿/, "").trim();
  if (/^\[playlist\]/i.test(t) || /^File\d+=/im.test(t)) return parsePLS(t);
  if (t.startsWith("{") || t.startsWith("[")) {
    try {
      const data = JSON.parse(t);
      const list = Array.isArray(data) ? data : Array.isArray(data?.radios) ? data.radios : [];
      return sanitize(list).map(({ id: _id, ...rest }) => rest);
    } catch {
      return [];
    }
  }
  return parseM3U(t);
}

export function parseM3U(text: string): ImportedStation[] {
  const out: ImportedStation[] = [];
  let pendingName: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const comma = line.indexOf(",");
      pendingName = comma >= 0 ? line.slice(comma + 1).trim() : undefined;
      continue;
    }
    if (line.startsWith("#")) continue;
    if (isHttpUrl(line)) {
      out.push({ name: pendingName || nameFromUrl(line), url: line });
    }
    pendingName = undefined;
  }
  return out;
}

export function parsePLS(text: string): ImportedStation[] {
  const files = new Map<string, string>();
  const titles = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.trim().match(/^(File|Title)(\d+)\s*=\s*(.*)$/i);
    if (!m) continue;
    (m[1].toLowerCase() === "file" ? files : titles).set(m[2], m[3].trim());
  }
  const out: ImportedStation[] = [];
  for (const [n, url] of [...files.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    if (isHttpUrl(url)) out.push({ name: titles.get(n) || nameFromUrl(url), url });
  }
  return out;
}

export function toM3U(list: readonly Station[]): string {
  const lines = ["#EXTM3U"];
  for (const s of list) {
    lines.push(`#EXTINF:-1,${s.name.replace(/[\r\n]+/g, " ")}`, s.url);
  }
  return lines.join("\n") + "\n";
}

export function toJSON(list: readonly Station[]): string {
  return JSON.stringify({ app: "virtualnamp", version: 1, radios: list }, null, 2);
}

function nameFromUrl(u: string): string {
  try {
    const url = new URL(u);
    return url.hostname.replace(/^www\./, "") + (url.pathname.length > 1 ? url.pathname : "");
  } catch {
    return u;
  }
}

/** URL que apunta a una lista (.pls/.m3u) en vez de al stream directo. */
export function isPlaylistUrl(u: string): boolean {
  try {
    return /\.(pls|m3u)$/i.test(new URL(u).pathname);
  } catch {
    return false;
  }
}
