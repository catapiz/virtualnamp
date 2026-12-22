/**
 * Música libre y legal en internet: Internet Archive (dominio público, licencias Creative Commons y
 * conciertos autorizados por las bandas) y Jamendo (música independiente con licencia libre).
 * Suena por el motor de la app, así que funcionan el ecualizador, los efectos y el visualizador.
 */
import { fetchJson } from "./net";

/** Canción de internet que suena por el motor de la app (no en vivo, se puede adelantar). */
export interface RemoteTrack {
  id: string;
  source: "archive" | "jamendo";
  title: string;
  artist?: string;
  album?: string;
  url: string;
  duration?: number;
  cover?: string;
  /** Página de la canción o del disco (para ver la licencia y dar crédito). */
  page?: string;
  license?: string;
}

/** Disco o concierto de Internet Archive (se abre para ver sus pistas). */
export interface ArchiveItem {
  id: string;
  title: string;
  creator?: string;
  year?: string;
  cover: string;
}

/**
 * Solo colecciones con permiso para escucharse: obras con licencia declarada (Creative Commons o
 * dominio público), el Live Music Archive (bandas que permiten grabar sus conciertos), los discos
 * de 78 RPM, la radio antigua y los audiolibros de LibriVox.
 */
const ARCHIVE_SCOPE = "mediatype:(audio) AND (licenseurl:* OR collection:(etree) OR collection:(georgeblood) OR collection:(78rpm) OR collection:(oldtimeradio) OR collection:(librivoxaudio))";

const clean = (s: string) => s.replace(/[():"\\[\]{}^~*?!+&|-]/g, " ").replace(/\s+/g, " ").trim();
const one = (v: unknown): string | undefined => (Array.isArray(v) ? (v[0] as string) : typeof v === "string" ? v : undefined);

export async function searchArchive(q: string): Promise<ArchiveItem[]> {
  const words = clean(q);
  if (!words) return [];
  const query = `(${words}) AND ${ARCHIVE_SCOPE}`;
  const params = new URLSearchParams({ q: query, rows: "40", output: "json" });
  for (const f of ["identifier", "title", "creator", "year"]) params.append("fl[]", f);
  params.append("sort[]", "downloads desc");
  const data = await fetchJson<{ response?: { docs?: Array<Record<string, unknown>> } }>(`https://archive.org/advancedsearch.php?${params}`);
  return (data.response?.docs ?? [])
    .filter((d) => typeof d.identifier === "string" && /^[\w.-]+$/.test(d.identifier as string))
    .map((d) => {
      const id = d.identifier as string;
      return { id, title: one(d.title) ?? id, creator: one(d.creator), year: one(d.year), cover: `https://archive.org/services/img/${id}` };
    });
}

/** "123.4" o "2:03" o "1:02:03" → segundos. */
function secs(v: unknown): number | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const s = String(v);
  const n = s.includes(":") ? s.split(":").reduce((a, x) => a * 60 + Number(x), 0) : Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

const MP3_PREF = ["VBR MP3", "128Kbps MP3", "MP3", "64Kbps MP3"];

export async function archiveTracks(item: ArchiveItem): Promise<RemoteTrack[]> {
  const data = await fetchJson<{ files?: Array<Record<string, unknown>>; metadata?: Record<string, unknown>; is_dark?: boolean }>(
    `https://archive.org/metadata/${encodeURIComponent(item.id)}`,
  );
  if (data.is_dark) return [];
  const meta = data.metadata ?? {};
  const files = (data.files ?? []).filter((f) => typeof f.name === "string" && MP3_PREF.includes(String(f.format)));
  // Una versión por pista: la de mejor calidad disponible.
  const byBase = new Map<string, Record<string, unknown>>();
  for (const f of files) {
    const base = String(f.original ?? f.name).replace(/\.[^.]+$/, "").replace(/_vbr$/, "");
    const prev = byBase.get(base);
    if (!prev || MP3_PREF.indexOf(String(f.format)) < MP3_PREF.indexOf(String(prev.format))) byBase.set(base, f);
  }
  const license = one(meta.licenseurl);
  const tracks = [...byBase.values()].map((f) => {
    const name = String(f.name);
    return {
      id: `ia:${item.id}/${name}`,
      source: "archive" as const,
      title: (typeof f.title === "string" && f.title) || name.replace(/\.[^.]+$/, "").replace(/_/g, " "),
      artist: (typeof f.creator === "string" && f.creator) || (typeof f.artist === "string" && f.artist) || item.creator,
      album: item.title,
      url: `https://archive.org/download/${encodeURIComponent(item.id)}/${name.split("/").map(encodeURIComponent).join("/")}`,
      duration: secs(f.length),
      cover: item.cover,
      page: `https://archive.org/details/${item.id}`,
      license,
      n: Number(String(f.track ?? "").split("/")[0]) || 0,
    };
  });
  tracks.sort((a, b) => (a.n && b.n ? a.n - b.n : a.url.localeCompare(b.url, undefined, { numeric: true })));
  return tracks.map(({ n: _n, ...t }) => t);
}

export async function searchJamendo(q: string, clientId: string): Promise<RemoteTrack[]> {
  const params = new URLSearchParams({ client_id: clientId, format: "json", limit: "40", search: q, audioformat: "mp32", include: "licenses", order: "popularity_total" });
  const data = await fetchJson<{ headers?: { status?: string; error_message?: string }; results?: Array<Record<string, unknown>> }>(
    `https://api.jamendo.com/v3.0/tracks/?${params}`,
  );
  if (data.headers?.status && data.headers.status !== "success") throw new Error(`Jamendo: ${data.headers.error_message || "la clave no es válida"}. Revísala en ⚙ Ajustes → Servicios.`);
  return (data.results ?? [])
    .filter((r) => typeof r.audio === "string" && /^https:\/\//.test(r.audio as string))
    .map((r) => ({
      id: `jm:${r.id}`,
      source: "jamendo" as const,
      title: String(r.name ?? "Sin título"),
      artist: typeof r.artist_name === "string" ? r.artist_name : undefined,
      album: typeof r.album_name === "string" ? r.album_name : undefined,
      url: r.audio as string,
      duration: Number(r.duration) || undefined,
      cover: typeof r.image === "string" ? r.image : undefined,
      page: typeof r.shareurl === "string" ? r.shareurl : undefined,
      license: typeof r.license_ccurl === "string" ? r.license_ccurl : undefined,
    }));
}
