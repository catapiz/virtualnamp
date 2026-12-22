/**
 * Comentarios Vorbis de FLAC, OGG Vorbis y Opus: letra y ReplayGain.
 * Solo se leen los primeros bytes del archivo (los metadatos van al comienzo).
 */
import { parseGain, type ByteSource } from "./id3";

export interface VorbisTags {
  lyrics?: string;
  rgTrack?: number;
  rgAlbum?: number;
  title?: string;
  artist?: string;
}

const utf8 = new TextDecoder("utf-8");
const MAX_READ = 2 * 1024 * 1024;

function le32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

/** Lista de comentarios "CLAVE=valor" (formato común a FLAC, Vorbis y Opus). */
export function parseCommentList(b: Uint8Array, o = 0): Map<string, string> {
  const out = new Map<string, string>();
  if (o + 4 > b.length) return out;
  const vendor = le32(b, o);
  o += 4 + vendor;
  if (o + 4 > b.length) return out;
  const n = le32(b, o);
  o += 4;
  for (let i = 0; i < n && o + 4 <= b.length; i++) {
    const len = le32(b, o);
    o += 4;
    if (o + len > b.length) break;
    const s = utf8.decode(b.subarray(o, o + len));
    o += len;
    const eq = s.indexOf("=");
    if (eq <= 0) continue;
    const key = s.slice(0, eq).toUpperCase();
    if (!out.has(key)) out.set(key, s.slice(eq + 1));
  }
  return out;
}

function toTags(c: Map<string, string>): VorbisTags {
  const lyrics = c.get("LYRICS") ?? c.get("UNSYNCEDLYRICS") ?? c.get("UNSYNCED LYRICS");
  // Opus: R128_TRACK_GAIN en 1/256 dB y referido a -23 LUFS (ReplayGain usa -18: +5 dB).
  const r128 = (k: string) => {
    const v = c.get(k);
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n / 256 + 5 : undefined;
  };
  return {
    lyrics: lyrics?.trim() || undefined,
    rgTrack: parseGain(c.get("REPLAYGAIN_TRACK_GAIN") ?? "") ?? r128("R128_TRACK_GAIN"),
    rgAlbum: parseGain(c.get("REPLAYGAIN_ALBUM_GAIN") ?? "") ?? r128("R128_ALBUM_GAIN"),
    title: c.get("TITLE"),
    artist: c.get("ARTIST"),
  };
}

/** FLAC: "fLaC" y bloques de metadatos; el tipo 4 es VORBIS_COMMENT. */
export function parseFlac(b: Uint8Array): VorbisTags | null {
  if (b[0] !== 0x66 || b[1] !== 0x4c || b[2] !== 0x61 || b[3] !== 0x43) return null;
  let o = 4;
  while (o + 4 <= b.length) {
    const last = b[o] & 0x80;
    const type = b[o] & 0x7f;
    const len = (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    o += 4;
    if (type === 4) return toTags(parseCommentList(b.subarray(o, Math.min(b.length, o + len))));
    o += len;
    if (last) break;
  }
  return {};
}

/** OGG: junta los paquetes de las primeras páginas y busca la cabecera de comentarios. */
export function parseOgg(b: Uint8Array): VorbisTags | null {
  if (b[0] !== 0x4f || b[1] !== 0x67 || b[2] !== 0x67 || b[3] !== 0x53) return null;
  const packets: Uint8Array[] = [];
  let cur: number[] = [];
  let o = 0;
  while (o + 27 <= b.length && packets.length < 3) {
    if (b[o] !== 0x4f || b[o + 1] !== 0x67 || b[o + 2] !== 0x67 || b[o + 3] !== 0x53) break;
    const segs = b[o + 26];
    const table = b.subarray(o + 27, o + 27 + segs);
    let p = o + 27 + segs;
    for (const len of table) {
      if (p + len > b.length) {
        // Se cortó (una carátula grande, por ejemplo): se lee lo que alcanzó a llegar.
        packets.push(Uint8Array.from([...cur, ...b.subarray(p)]));
        return findComments(packets);
      }
      for (let i = 0; i < len; i++) cur.push(b[p + i]);
      p += len;
      if (len < 255) {
        packets.push(Uint8Array.from(cur));
        cur = [];
      }
    }
    o = p;
  }
  return findComments(packets);
}

function findComments(packets: Uint8Array[]): VorbisTags {
  for (const pk of packets) {
    // Vorbis: 0x03 "vorbis"; Opus: "OpusTags".
    if (pk[0] === 3 && utf8.decode(pk.subarray(1, 7)) === "vorbis") return toTags(parseCommentList(pk, 7));
    if (utf8.decode(pk.subarray(0, 8)) === "OpusTags") return toTags(parseCommentList(pk, 8));
  }
  return {};
}

/** Lee letra y ReplayGain de un FLAC u OGG/Opus. null si el archivo no es de esos formatos. */
export async function readVorbisTags(src: ByteSource): Promise<VorbisTags | null> {
  const head = new Uint8Array(await src.slice(0, Math.min(src.size, MAX_READ)).arrayBuffer());
  return parseFlac(head) ?? parseOgg(head);
}
