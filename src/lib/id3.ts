/**
 * Lector de metadatos de MP3 sin dependencias:
 * - Etiquetas ID3v2.2 / 2.3 / 2.4 (título, artista, álbum, pista, año, carátula) e ID3v1.
 * - Primer cuadro MPEG: kbps, kHz, canales y duración (cabecera Xing/Info/VBRI o estimada en CBR).
 * Lee solo los trozos necesarios del archivo (no lo carga entero).
 */

export interface Cover {
  mime: string;
  data: Uint8Array;
}

export interface AudioMeta {
  title?: string;
  artist?: string;
  album?: string;
  track?: number;
  year?: string;
  /** Segundos. */
  duration?: number;
  /** kbps (promedio si es VBR). */
  bitrate?: number;
  sampleRate?: number;
  channels?: number;
  vbr?: boolean;
  cover?: Cover;
  /** Letra guardada en el archivo (sin tiempos, o en formato LRC). */
  lyrics?: string;
  /** Letra con tiempos (cuadro SYLT): segundos y texto. */
  syncedLyrics?: Array<{ time: number; text: string }>;
  /** ReplayGain en dB (por canción y por álbum), si el archivo lo trae. */
  rgTrack?: number;
  rgAlbum?: number;
}

const MAX_TAG_READ = 512 * 1024; // para listar: suficiente para los cuadros de texto
const MAX_TAG_READ_COVER = 12 * 1024 * 1024;

/** Interfaz mínima de Blob para poder probar con datos en memoria. */
export interface ByteSource {
  size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

async function read(src: ByteSource, start: number, end: number): Promise<Uint8Array> {
  const s = Math.max(0, Math.min(start, src.size));
  const e = Math.max(s, Math.min(end, src.size));
  return new Uint8Array(await src.slice(s, e).arrayBuffer());
}

export async function readMeta(src: ByteSource, opts: { cover?: boolean } = {}): Promise<AudioMeta> {
  const head = await read(src, 0, 10);
  let meta: AudioMeta = {};
  let audioStart = 0;
  const tagLen = id3v2Length(head);
  if (tagLen > 0) {
    const limit = opts.cover ? MAX_TAG_READ_COVER : MAX_TAG_READ;
    const tagBytes = await read(src, 0, Math.min(tagLen, limit));
    meta = parseId3v2(tagBytes, { cover: opts.cover });
    audioStart = tagLen;
  }
  let hasV1 = false;
  if (src.size >= 128) {
    const tail = await read(src, src.size - 128, src.size);
    const v1 = parseId3v1(tail);
    if (v1) {
      hasV1 = true;
      meta.title ||= v1.title;
      meta.artist ||= v1.artist;
      meta.album ||= v1.album;
      meta.year ||= v1.year;
      meta.track ||= v1.track;
    }
  }
  // Algunos archivos tienen basura o relleno antes del primer cuadro: se busca en 64 KB.
  const audio = await read(src, audioStart, audioStart + 64 * 1024);
  const audioBytes = src.size - audioStart - (hasV1 ? 128 : 0);
  const info = parseMpegInfo(audio, audioBytes);
  if (info) Object.assign(meta, info);
  return meta;
}

/** Tamaño total de la etiqueta ID3v2 (cabecera incluida) o 0 si no hay. */
export function id3v2Length(head: Uint8Array): number {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;
  if (head[3] === 0xff || head[4] === 0xff) return 0;
  if ((head[6] | head[7] | head[8] | head[9]) & 0x80) return 0;
  const size = synchsafe(head, 6);
  const footer = head[3] === 4 && head[5] & 0x10 ? 10 : 0;
  return 10 + size + footer;
}

function synchsafe(b: Uint8Array, o: number): number {
  return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
}

function u32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}

/** Quita la "desincronización" (0xFF 0x00 → 0xFF). */
function unsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, j);
}

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");
const utf16le = new TextDecoder("utf-16le");
const utf16be = new TextDecoder("utf-16be");

function decodeText(enc: number, b: Uint8Array): string {
  let s: string;
  if (enc === 1) {
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) s = utf16be.decode(b.subarray(2));
    else if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) s = utf16le.decode(b.subarray(2));
    else s = utf16le.decode(b);
  } else if (enc === 2) s = utf16be.decode(b);
  else if (enc === 3) s = utf8.decode(b);
  else s = latin1.decode(b);
  // En 2.4 varios valores van separados por \0. Las BOM intermedias se eliminan.
  return s
    .replace(/﻿/g, "")
    .split("\0")
    .map((x) => x.trim())
    .filter(Boolean)
    .join(" / ");
}

/** Posición del terminador nulo según la codificación (1 byte o 2 alineados). */
function findNull(b: Uint8Array, from: number, enc: number): number {
  if (enc === 1 || enc === 2) {
    for (let i = from; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i;
    return b.length;
  }
  for (let i = from; i < b.length; i++) if (b[i] === 0) return i;
  return b.length;
}

const FRAME_MAP: Record<string, keyof AudioMeta> = {
  TIT2: "title",
  TT2: "title",
  TPE1: "artist",
  TP1: "artist",
  TPE2: "artist", // artista del álbum, solo si no hay TPE1
  TP2: "artist",
  TALB: "album",
  TAL: "album",
  TRCK: "track",
  TRK: "track",
  TYER: "year",
  TYE: "year",
  TDRC: "year",
};

export function parseId3v2(bytes: Uint8Array, opts: { cover?: boolean } = {}): AudioMeta {
  const meta: AudioMeta = {};
  if (id3v2Length(bytes) === 0) return meta;
  const ver = bytes[3];
  const flags = bytes[5];
  let body = bytes.subarray(10);
  if (ver < 4 && flags & 0x80) body = unsync(body);
  let pos = 0;
  if (flags & 0x40) {
    // Cabecera extendida
    if (ver === 3) pos = 4 + u32(body, 0);
    else if (ver === 4) pos = synchsafe(body, 0);
  }
  const idLen = ver === 2 ? 3 : 4;
  const hdrLen = ver === 2 ? 6 : 10;
  let albumArtist: string | undefined;

  while (pos + hdrLen <= body.length) {
    if (body[pos] === 0) break; // relleno
    const id = latin1.decode(body.subarray(pos, pos + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let size: number;
    let fflags = 0;
    if (ver === 2) size = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
    else if (ver === 4) size = synchsafe(body, pos + 4);
    else size = u32(body, pos + 4);
    if (ver !== 2) fflags = (body[pos + 8] << 8) | body[pos + 9];
    const start = pos + hdrLen;
    const end = start + size;
    pos = end;
    if (size <= 0) continue;
    if (end > body.length) break; // cuadro cortado (normalmente una carátula grande)

    let data = body.subarray(start, end);
    if (ver === 3 && fflags & 0x00c0) continue; // comprimido o cifrado: se ignora
    if (ver === 4) {
      if (fflags & 0x000c) continue; // comprimido o cifrado
      if (fflags & 0x0001) data = data.subarray(4); // indicador de longitud
      if (fflags & 0x0002 || flags & 0x80) data = unsync(data);
    }

    if (id === "APIC" || id === "PIC") {
      if (opts.cover && !meta.cover) meta.cover = parsePicture(id, data);
      continue;
    }
    if ((id === "USLT" || id === "ULT") && data.length > 4) {
      const text = parseUslt(data);
      if (text && !meta.lyrics) meta.lyrics = text;
      continue;
    }
    if ((id === "SYLT" || id === "SLT") && data.length > 6 && !meta.syncedLyrics) {
      const lines = parseSylt(data);
      if (lines.length) meta.syncedLyrics = lines;
      continue;
    }
    if ((id === "TXXX" || id === "TXX") && data.length > 2) {
      const enc = data[0];
      const z = findNull(data, 1, enc);
      const desc = decodeRaw(enc, data.subarray(1, z)).trim().toUpperCase();
      const value = decodeRaw(enc, data.subarray(z + (enc === 1 || enc === 2 ? 2 : 1)));
      if (desc === "REPLAYGAIN_TRACK_GAIN") meta.rgTrack = parseGain(value) ?? meta.rgTrack;
      if (desc === "REPLAYGAIN_ALBUM_GAIN") meta.rgAlbum = parseGain(value) ?? meta.rgAlbum;
      continue;
    }
    const key = FRAME_MAP[id];
    if (!key || data.length < 2) continue;
    const text = decodeText(data[0], data.subarray(1));
    if (!text) continue;
    if (id === "TPE2" || id === "TP2") {
      albumArtist = text;
    } else if (key === "track") {
      const n = parseInt(text, 10);
      if (Number.isFinite(n) && n > 0) meta.track = n;
    } else if (key === "year") {
      meta.year = text.slice(0, 4);
    } else if (key === "title" || key === "artist" || key === "album") {
      meta[key] = text;
    }
  }
  if (!meta.artist && albumArtist) meta.artist = albumArtist;
  return meta;
}

/** Texto tal cual (para letras: conserva saltos de línea). */
function decodeRaw(enc: number, b: Uint8Array): string {
  let s: string;
  if (enc === 1) {
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) s = utf16be.decode(b.subarray(2));
    else if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) s = utf16le.decode(b.subarray(2));
    else s = utf16le.decode(b);
  } else if (enc === 2) s = utf16be.decode(b);
  else if (enc === 3) s = utf8.decode(b);
  else s = latin1.decode(b);
  return s.replace(/\uFEFF/g, "").replace(/\0+$/, "");
}

/** "-6.48 dB" → -6.48. */
export function parseGain(v: string): number | undefined {
  const n = parseFloat(v.replace(",", ".").replace(/db/i, "").trim());
  return Number.isFinite(n) && Math.abs(n) < 60 ? n : undefined;
}

/** USLT: codificación, idioma (3), descripción terminada en nulo, letra. */
function parseUslt(d: Uint8Array): string {
  const enc = d[0];
  const z = findNull(d, 4, enc);
  const text = decodeRaw(enc, d.subarray(z + (enc === 1 || enc === 2 ? 2 : 1)));
  return text.replace(/\r\n?/g, "\n").trim();
}

/** SYLT: codificación, idioma, formato de tiempo (2 = milisegundos), tipo, descripción, luego texto + tiempo. */
function parseSylt(d: Uint8Array): Array<{ time: number; text: string }> {
  const enc = d[0];
  const fmt = d[4];
  if (fmt !== 2) return []; // solo tiempos en milisegundos (los de cuadros MPEG casi no se usan)
  const step = enc === 1 || enc === 2 ? 2 : 1;
  let p = findNull(d, 6, enc) + step;
  const out: Array<{ time: number; text: string }> = [];
  while (p < d.length) {
    const z = findNull(d, p, enc);
    if (z + step + 4 > d.length) break;
    // En UTF-16 cada texto lleva su propia BOM.
    const text = decodeRaw(enc, d.subarray(p, z)).replace(/^\n/, "");
    const ms = u32(d, z + step);
    out.push({ time: ms / 1000, text: text.trim() });
    p = z + step + 4;
  }
  return out.sort((a, b) => a.time - b.time);
}

function parsePicture(id: string, d: Uint8Array): Cover | undefined {
  const enc = d[0];
  let p = 1;
  let mime: string;
  if (id === "PIC") {
    const fmt = latin1.decode(d.subarray(1, 4)).toLowerCase();
    mime = fmt === "png" ? "image/png" : "image/jpeg";
    p = 4;
  } else {
    const z = findNull(d, 1, 0);
    mime = latin1.decode(d.subarray(1, z)).toLowerCase() || "image/jpeg";
    if (!mime.includes("/")) mime = `image/${mime === "jpg" ? "jpeg" : mime}`;
    p = z + 1;
  }
  p += 1; // tipo de imagen
  const z2 = findNull(d, p, enc);
  p = z2 + (enc === 1 || enc === 2 ? 2 : 1);
  if (p >= d.length) return undefined;
  const data = d.slice(p);
  // Corrige el MIME por la firma real del archivo.
  if (data[0] === 0x89 && data[1] === 0x50) mime = "image/png";
  else if (data[0] === 0xff && data[1] === 0xd8) mime = "image/jpeg";
  return { mime, data };
}

export function parseId3v1(tail: Uint8Array): AudioMeta | null {
  if (tail.length < 128 || tail[0] !== 0x54 || tail[1] !== 0x41 || tail[2] !== 0x47) return null;
  const field = (a: number, b: number) => latin1.decode(tail.subarray(a, b)).replace(/\0.*$/s, "").trim();
  const meta: AudioMeta = {};
  const title = field(3, 33);
  const artist = field(33, 63);
  const album = field(63, 93);
  const year = field(93, 97);
  if (title) meta.title = title;
  if (artist) meta.artist = artist;
  if (album) meta.album = album;
  if (/^\d{4}$/.test(year)) meta.year = year;
  if (tail[125] === 0 && tail[126] !== 0) meta.track = tail[126];
  return meta;
}

// ---------------------------------------------------------------------------
// Cuadros MPEG
// ---------------------------------------------------------------------------

const BITRATES: Record<string, number[]> = {
  // [versión][capa]: índice 1..14
  V1L1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  V1L2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  V1L3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  V2L1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  V2L23: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG1
  2: [22050, 24000, 16000], // MPEG2
  0: [11025, 12000, 8000], // MPEG2.5
};

export interface FrameHeader {
  version: number; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  layer: number; // 1, 2 o 3
  bitrate: number; // kbps
  sampleRate: number;
  channels: number;
  samples: number; // muestras por cuadro
  length: number; // bytes del cuadro
}

export function parseFrameHeader(b: Uint8Array, o: number): FrameHeader | null {
  if (o + 4 > b.length) return null;
  if (b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[o + 1] >> 3) & 3;
  const layerBits = (b[o + 1] >> 1) & 3;
  const brIdx = b[o + 2] >> 4;
  const srIdx = (b[o + 2] >> 2) & 3;
  const padding = (b[o + 2] >> 1) & 1;
  const mode = b[o + 3] >> 6;
  if (version === 1 || layerBits === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const layer = 4 - layerBits;
  const v1 = version === 3;
  const table = v1 ? (layer === 1 ? "V1L1" : layer === 2 ? "V1L2" : "V1L3") : layer === 1 ? "V2L1" : "V2L23";
  const bitrate = BITRATES[table][brIdx];
  const sampleRate = SAMPLE_RATES[version][srIdx];
  const samples = layer === 1 ? 384 : layer === 2 ? 1152 : v1 ? 1152 : 576;
  const length =
    layer === 1
      ? Math.floor((12 * bitrate * 1000) / sampleRate + padding) * 4
      : Math.floor(((samples / 8) * bitrate * 1000) / sampleRate) + padding;
  if (length < 21) return null;
  return { version, layer, bitrate, sampleRate, channels: mode === 3 ? 1 : 2, samples, length };
}

/**
 * Busca el primer cuadro válido (comprobando que le siga otro) y calcula la información
 * del audio. `audioBytes` es el tamaño del audio sin etiquetas, para estimar la duración en CBR.
 */
export function parseMpegInfo(b: Uint8Array, audioBytes: number): Omit<AudioMeta, "title" | "artist" | "album"> | null {
  for (let o = 0; o + 4 <= b.length; o++) {
    if (b[o] !== 0xff) continue;
    const h = parseFrameHeader(b, o);
    if (!h) continue;
    const next = o + h.length;
    if (next + 4 <= b.length) {
      const h2 = parseFrameHeader(b, next);
      if (!h2 || h2.sampleRate !== h.sampleRate || h2.layer !== h.layer) continue;
    } else if (b.length >= 64 * 1024) {
      continue; // no se puede comprobar el siguiente cuadro: puede ser un falso inicio
    }
    const usable = Math.max(0, audioBytes - o);
    const vbr = readVbrHeader(b, o, h);
    if (vbr && vbr.frames > 0) {
      const duration = (vbr.frames * h.samples) / h.sampleRate;
      const bytes = vbr.bytes > 0 ? vbr.bytes : usable;
      const bitrate = duration > 0 ? Math.round((bytes * 8) / duration / 1000) : h.bitrate;
      return { duration, bitrate, sampleRate: h.sampleRate, channels: h.channels, vbr: vbr.isVbr };
    }
    return {
      duration: usable > 0 ? (usable * 8) / (h.bitrate * 1000) : undefined,
      bitrate: h.bitrate,
      sampleRate: h.sampleRate,
      channels: h.channels,
      vbr: false,
    };
  }
  return null;
}

function readVbrHeader(b: Uint8Array, o: number, h: FrameHeader): { frames: number; bytes: number; isVbr: boolean } | null {
  if (h.layer === 3) {
    const side = h.version === 3 ? (h.channels === 1 ? 17 : 32) : h.channels === 1 ? 9 : 17;
    const x = o + 4 + side;
    if (x + 16 <= b.length) {
      const tag = latin1.decode(b.subarray(x, x + 4));
      if (tag === "Xing" || tag === "Info") {
        const flags = u32(b, x + 4);
        let p = x + 8;
        let frames = 0;
        let bytes = 0;
        if (flags & 1) {
          frames = u32(b, p);
          p += 4;
        }
        if (flags & 2 && p + 4 <= b.length) bytes = u32(b, p);
        return { frames, bytes, isVbr: tag === "Xing" };
      }
    }
  }
  const v = o + 36;
  if (v + 18 <= b.length && latin1.decode(b.subarray(v, v + 4)) === "VBRI") {
    return { bytes: u32(b, v + 10), frames: u32(b, v + 14), isVbr: true };
  }
  return null;
}

/** Duración y formato de un WAV (PCM) leyendo sus cabeceras "fmt " y "data". */
export async function readWavMeta(src: ByteSource): Promise<AudioMeta> {
  const b = await read(src, 0, 64 * 1024);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return {};
  let o = 12;
  let rate = 0;
  let channels = 0;
  let byteRate = 0;
  while (o + 8 <= b.length) {
    const id = tag(o);
    const size = dv.getUint32(o + 4, true);
    if (id === "fmt " && o + 24 <= b.length) {
      channels = dv.getUint16(o + 10, true);
      rate = dv.getUint32(o + 12, true);
      byteRate = dv.getUint32(o + 16, true);
    } else if (id === "data") {
      // Algunos programas dejan el tamaño en 0 o 0xFFFFFFFF: se usa lo que queda del archivo.
      const bytes = size > 0 && size !== 0xffffffff ? Math.min(size, src.size - o - 8) : src.size - o - 8;
      if (!byteRate) return {};
      return { duration: bytes / byteRate, sampleRate: rate, channels, bitrate: Math.round((byteRate * 8) / 1000) };
    }
    o += 8 + size + (size & 1);
  }
  return {};
}
