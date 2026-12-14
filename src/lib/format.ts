/** Utilidades de texto y formato (sin dependencias del DOM). */

/** 83 → "1:23"; 3723 → "1:02:03"; valores no finitos → "--:--". */
export function formatTime(sec: number | undefined | null): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "--:--";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(r).padStart(2, "0")}`;
}

/** Suma de duraciones legible: "2 h 05 min" o "37 min". */
export function formatTotal(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0 min";
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}

export const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|weba|webm)$/i;

export function isAudioName(name: string): boolean {
  return AUDIO_EXT.test(name);
}

/**
 * Saca artista y título del nombre de archivo cuando no hay etiquetas:
 * "03 - Shakira - Antología.mp3" → { artist: "Shakira", title: "Antología" }.
 */
export function parseFileName(fileName: string): { title: string; artist: string; track?: number } {
  let base = fileName.replace(/\.[^./\\]+$/, "").replace(/_/g, " ").trim();
  let track: number | undefined;
  const num = base.match(/^(\d{1,3})\s*(?:[-.)]\s*|\s+)(?=\S)/);
  if (num) {
    track = Number(num[1]);
    base = base.slice(num[0].length);
  }
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim(), track };
  }
  return { artist: "", title: base || fileName, track };
}

/** Normaliza para buscar sin tildes ni mayúsculas. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Texto que se muestra para una pista: "Artista - Título" o solo el título. */
export function displayName(t: { artist?: string; title: string }): string {
  return t.artist ? `${t.artist} - ${t.title}` : t.title;
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
