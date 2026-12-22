/**
 * Letras de canciones: formato LRC ("[01:23.45] texto") y letras sin tiempos.
 * Vienen de un archivo .lrc o .txt junto a la canción, o de la propia canción (ID3 USLT/SYLT,
 * comentarios LYRICS de FLAC y OGG).
 */

export interface LyricLine {
  /** Segundos desde el comienzo; null si la letra no tiene tiempos. */
  time: number | null;
  text: string;
}

export interface Lyrics {
  lines: LyricLine[];
  synced: boolean;
  /** De dónde salió: "archivo .lrc", "etiqueta de la canción"... */
  source: string;
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/** Lee texto LRC (o texto plano, que queda sin tiempos). */
export function parseLrc(text: string, source = "archivo .lrc"): Lyrics | null {
  const raw = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let offset = 0;
  const off = /^\[offset:\s*([+-]?\d+)\s*\]/im.exec(raw);
  if (off) offset = Number(off[1]) / 1000;
  const timed: LyricLine[] = [];
  const plain: LyricLine[] = [];
  for (const line of raw.split("\n")) {
    // Etiquetas de información: [ar:...], [ti:...], [al:...], [by:...], [length:...]
    if (/^\s*\[[a-z#]+:[^\]]*\]\s*$/i.test(line) && !/^\s*\[\d/.test(line)) continue;
    const times: number[] = [];
    TIME_TAG.lastIndex = 0;
    let m: RegExpExecArray | null;
    let last = 0;
    while ((m = TIME_TAG.exec(line)) && m.index === last) {
      const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0;
      times.push(Number(m[1]) * 60 + Number(m[2]) + frac);
      last = TIME_TAG.lastIndex;
    }
    // Formato "mejorado" con tiempos por palabra: <00:12.34> se quitan.
    const body = line.slice(last).replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "").trim();
    if (times.length) for (const t of times) timed.push({ time: Math.max(0, t - offset), text: body });
    else plain.push({ time: null, text: line.trim() });
  }
  if (timed.length) {
    timed.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    return { lines: timed, synced: true, source };
  }
  const lines = trimBlank(plain);
  return lines.length ? { lines, synced: false, source } : null;
}

function trimBlank(lines: LyricLine[]): LyricLine[] {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a].text) a++;
  while (b > a && !lines[b - 1].text) b--;
  // Más de una línea vacía seguida se reduce a una.
  return lines.slice(a, b).filter((l, i, arr) => l.text || arr[i - 1]?.text);
}

/** Índice de la línea que suena en el segundo `t` (-1 antes de la primera). */
export function lineAt(lyrics: Lyrics, t: number): number {
  if (!lyrics.synced) return -1;
  let lo = 0;
  let hi = lyrics.lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((lyrics.lines[mid].time ?? 0) <= t + 0.05) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Une lo que trae la canción: tiempos de SYLT, o el texto USLT (que a veces es LRC). */
export function fromTags(tag: { lyrics?: string; syncedLyrics?: Array<{ time: number; text: string }> }): Lyrics | null {
  if (tag.syncedLyrics?.length) return { lines: tag.syncedLyrics.map((l) => ({ time: l.time, text: l.text })), synced: true, source: "etiqueta de la canción" };
  if (tag.lyrics) return parseLrc(tag.lyrics, "etiqueta de la canción");
  return null;
}
