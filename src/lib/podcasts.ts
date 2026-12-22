/**
 * Podcasts: suscripciones por RSS, episodios y búsqueda en el directorio de Apple Podcasts.
 * Las suscripciones y los episodios se guardan solo en el dispositivo.
 */
import { CapacitorHttp } from "@capacitor/core";
import { dbGet, dbPut } from "./db";
import { isDesktop, radioUrl } from "./desktop";
import { Emitter } from "./emitter";
import { isNative } from "./native";

export interface Episode {
  id: string;
  title: string;
  /** Archivo de audio (o video) del episodio. */
  url: string;
  type?: string;
  size?: number;
  /** Fecha de publicación (ms). */
  date?: number;
  /** Segundos. */
  duration?: number;
  summary?: string;
}

export interface Feed {
  id: string;
  url: string;
  title: string;
  author?: string;
  image?: string;
  summary?: string;
  episodes: Episode[];
  updated: number;
}

export interface PodcastHit {
  title: string;
  author?: string;
  feedUrl: string;
  image?: string;
  genre?: string;
}

const MAX_EPISODES = 300;
const DB_KEY = "podcasts.v1";
const DONE_KEY = "virtualnamp.podcastDone.v1";

// ---------------------------------------------------------------------------
// Lectura del RSS (sin dependencias: tolera los feeds reales, que a veces no son XML perfecto)
// ---------------------------------------------------------------------------

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

/** Texto de un elemento: quita CDATA, etiquetas HTML y espacios de más. */
function clean(raw: string | undefined, keepLines = false): string {
  if (!raw) return "";
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  s = s.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return keepLines ? s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : s.replace(/\s+/g, " ").trim();
}

function tag(xml: string, name: string): string | undefined {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i");
  return re.exec(xml)?.[1];
}

function attr(xml: string, name: string, at: string): string | undefined {
  const re = new RegExp(`<${name}\\s[^>]*?${at}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i");
  const m = re.exec(xml);
  return m ? decodeEntities(m[2] ?? m[3] ?? "") : undefined;
}

/** "1:02:03", "62:03", "3723" → segundos. */
export function parseDuration(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const parts = v.trim().split(":").map((x) => Number(x));
  if (!parts.length || parts.some((x) => !Number.isFinite(x))) return undefined;
  const s = parts.reduce((a, x) => a * 60 + x, 0);
  return s > 0 ? s : undefined;
}

/** Identificador corto y estable a partir de un texto. */
export function hashId(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

export function parseFeed(xml: string, feedUrl: string): Feed {
  if (!/<rss[\s>]|<channel[\s>]/i.test(xml)) throw new Error("Esa dirección no es un podcast (no es un feed RSS)");
  const head = xml.split(/<item[\s>]/i)[0];
  const channelImage = attr(head, "itunes:image", "href") ?? clean(tag(tag(head, "image") ?? "", "url"));
  const fid = hashId(feedUrl);
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const episodes: Episode[] = [];
  for (const it of items) {
    const url = attr(it, "enclosure", "url");
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const guid = clean(tag(it, "guid")) || url;
    const date = Date.parse(clean(tag(it, "pubDate")));
    const size = Number(attr(it, "enclosure", "length"));
    episodes.push({
      id: `${fid}-${hashId(guid)}`,
      title: clean(tag(it, "title")) || "(sin título)",
      url,
      type: attr(it, "enclosure", "type"),
      size: Number.isFinite(size) && size > 0 ? size : undefined,
      date: Number.isFinite(date) ? date : undefined,
      duration: parseDuration(clean(tag(it, "itunes:duration"))),
      summary: clean(tag(it, "itunes:summary") ?? tag(it, "description"), true).slice(0, 600) || undefined,
    });
    if (episodes.length >= MAX_EPISODES) break;
  }
  // Más nuevos primero.
  episodes.sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
  return {
    id: fid,
    url: feedUrl,
    title: clean(tag(head, "title")) || feedUrl,
    author: clean(tag(head, "itunes:author")) || undefined,
    image: channelImage || undefined,
    summary: clean(tag(head, "itunes:summary") ?? tag(head, "description"), true).slice(0, 600) || undefined,
    episodes,
    updated: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// Red: en el escritorio pasa por el servidor local; en Android, por la red nativa (sin CORS);
// en el navegador, directo (algunos podcasts no lo permiten).
// ---------------------------------------------------------------------------

export async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  if (isNative) {
    const res = await CapacitorHttp.get({ url, responseType: "text", connectTimeout: timeoutMs, readTimeout: timeoutMs });
    if (res.status >= 400) throw new Error(`El servidor respondió con error ${res.status}`);
    return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(isDesktop ? radioUrl(url) : url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`El servidor respondió con error ${res.status}`);
    return await res.text();
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("El servidor tardó demasiado en responder");
    if (!isDesktop && e instanceof TypeError) throw new Error("Ese servidor no deja leer el podcast desde el navegador. Prueba en la app de escritorio o de Android.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/** Busca podcasts en el directorio público de Apple Podcasts (solo se envía el texto buscado). */
export async function searchPodcasts(term: string, country = "CO"): Promise<PodcastHit[]> {
  const q = new URLSearchParams({ media: "podcast", entity: "podcast", limit: "30", term, country });
  const data = JSON.parse(await fetchText(`https://itunes.apple.com/search?${q}`)) as {
    results?: Array<{ collectionName?: string; artistName?: string; feedUrl?: string; artworkUrl100?: string; primaryGenreName?: string }>;
  };
  return (data.results ?? [])
    .filter((r) => r.feedUrl && /^https?:\/\//i.test(r.feedUrl))
    .map((r) => ({ title: r.collectionName ?? r.feedUrl!, author: r.artistName, feedUrl: r.feedUrl!, image: r.artworkUrl100, genre: r.primaryGenreName }));
}

// ---------------------------------------------------------------------------
// Suscripciones guardadas
// ---------------------------------------------------------------------------

export class PodcastStore extends Emitter<{ change: void }> {
  feeds: Feed[] = [];
  /** Episodios ya escuchados. */
  done = new Set<string>(loadDone());
  private ready: Promise<void>;

  constructor() {
    super();
    this.ready = dbGet<Feed[]>("kv", DB_KEY)
      .then((f) => {
        if (Array.isArray(f)) this.feeds = f.filter((x) => x && typeof x.url === "string" && Array.isArray(x.episodes));
        this.emit("change", undefined);
      })
      .catch(() => {});
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  get(id: string): Feed | undefined {
    return this.feeds.find((f) => f.id === id);
  }

  episode(id: string): { feed: Feed; ep: Episode } | undefined {
    for (const feed of this.feeds) {
      const ep = feed.episodes.find((e) => e.id === id);
      if (ep) return { feed, ep };
    }
    return undefined;
  }

  isSubscribed(url: string): boolean {
    return this.feeds.some((f) => f.url === url);
  }

  async subscribe(url: string): Promise<Feed> {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) throw new Error("Escribe la dirección completa del feed (empieza por https://)");
    const feed = parseFeed(await fetchText(u), u);
    this.feeds = [...this.feeds.filter((f) => f.url !== u), feed].sort((a, b) => a.title.localeCompare(b.title, "es"));
    await this.save();
    return feed;
  }

  unsubscribe(id: string): void {
    this.feeds = this.feeds.filter((f) => f.id !== id);
    void this.save();
  }

  /** Vuelve a leer todos los feeds. Devuelve cuántos episodios nuevos llegaron. */
  async refresh(only?: string): Promise<number> {
    let added = 0;
    const list = this.feeds.filter((f) => !only || f.id === only);
    await Promise.all(
      list.map(async (f) => {
        try {
          const n = parseFeed(await fetchText(f.url), f.url);
          const old = new Set(f.episodes.map((e) => e.id));
          added += n.episodes.filter((e) => !old.has(e.id)).length;
          Object.assign(f, { ...n, title: n.title || f.title });
        } catch {
          /* se intenta la próxima vez */
        }
      }),
    );
    await this.save();
    return added;
  }

  markDone(id: string, done = true): void {
    if (done) this.done.add(id);
    else this.done.delete(id);
    const arr = [...this.done].slice(-3000);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(arr));
    } catch {
      /* sin espacio */
    }
    this.emit("change", undefined);
  }

  private async save(): Promise<void> {
    await dbPut("kv", this.feeds, DB_KEY).catch(() => {});
    this.emit("change", undefined);
  }
}

function loadDone(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
