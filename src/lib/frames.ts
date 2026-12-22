/**
 * Cortes de transmisiones MP3 y AAC (ADTS) justo entre cuadros de audio.
 *
 * El decodificador de Mac rechaza pedazos que empiezan o terminan a mitad de un cuadro, así que
 * el visualizador de radios corta la transmisión siempre en el borde de un cuadro.
 */

const MP3_KBPS: Record<string, number[]> = {
  "1-1": [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  "1-2": [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  "2-2": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Largo en bytes del cuadro que empieza en `i` (MP3 o AAC ADTS), o 0 si ahí no hay uno válido. */
export function frameLength(b: Uint8Array, i: number): number {
  if (i + 7 > b.length || b[i] !== 0xff) return 0;
  const b1 = b[i + 1];
  // AAC ADTS: 1111 1111 1111 x00x
  if ((b1 & 0xf6) === 0xf0) {
    if (((b[i + 2] >> 2) & 0x0f) > 12) return 0;
    const len = ((b[i + 3] & 0x03) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    return len >= 7 ? len : 0;
  }
  if ((b1 & 0xe0) !== 0xe0) return 0;
  const ver = (b1 >> 3) & 3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
  const layer = 4 - ((b1 >> 1) & 3); // 1, 2 o 3
  if (ver === 1 || layer === 4) return 0;
  const b2 = b[i + 2];
  const bi = b2 >> 4;
  const si = (b2 >> 2) & 3;
  if (bi === 0 || bi === 15 || si === 3) return 0;
  const kbps = MP3_KBPS[`${ver === 3 ? 1 : 2}-${layer}`][bi];
  const rate = MP3_RATES[ver][si];
  const pad = (b2 >> 1) & 1;
  if (layer === 1) return Math.floor((12 * kbps * 1000) / rate + pad) * 4;
  const k = layer === 3 && ver !== 3 ? 72 : 144;
  return Math.floor((k * kbps * 1000) / rate) + pad;
}

/** Primer cuadro válido desde `from` (confirmado por el cuadro siguiente), o -1. */
export function findFrame(b: Uint8Array, from = 0): number {
  for (let i = from; i + 7 <= b.length; i++) {
    if (b[i] !== 0xff) continue;
    const n = frameLength(b, i);
    if (!n) continue;
    // Si el siguiente cuadro ya llegó, debe ser válido también (evita falsos comienzos).
    if (i + n + 7 > b.length || frameLength(b, i + n) > 0) return i;
  }
  return -1;
}

/**
 * Separa de `b` un pedazo de cuadros completos de al menos `min` bytes.
 * Devuelve el pedazo y lo que sobra (para juntarlo con lo próximo que llegue), o `null` si todavía
 * no hay suficiente. Los bytes que no son audio antes del primer cuadro se descartan.
 */
export function takeFrames(b: Uint8Array, min: number): { piece: Uint8Array; rest: Uint8Array } | null {
  let start = findFrame(b);
  if (start < 0) return null;
  let i = start;
  while (i - start < min) {
    const n = frameLength(b, i);
    if (!n) {
      // Se perdió la sincronía: se busca el próximo cuadro y se empieza de nuevo desde ahí.
      const next = findFrame(b, i + 1);
      if (next < 0) return null;
      start = next;
      i = next;
      continue;
    }
    if (i + n > b.length) return null; // el cuadro aún no llegó completo
    i += n;
  }
  return { piece: b.slice(start, i), rest: b.slice(i) };
}

/**
 * Solo el audio de un MP3: sin la etiqueta ID3v2 del comienzo (donde va la carátula) ni la ID3v1
 * del final. Algunos Mac no logran decodificar MP3 con etiquetas grandes. Devuelve `null` si el
 * archivo no tiene nada que quitar o no parece un MP3.
 */
export function mp3Audio(b: Uint8Array): Uint8Array | null {
  let start = 0;
  // Puede haber más de una etiqueta seguida.
  while (b.length > start + 10 && b[start] === 0x49 && b[start + 1] === 0x44 && b[start + 2] === 0x33) {
    const size = ((b[start + 6] & 0x7f) << 21) | ((b[start + 7] & 0x7f) << 14) | ((b[start + 8] & 0x7f) << 7) | (b[start + 9] & 0x7f);
    start += 10 + size + (b[start + 5] & 0x10 ? 10 : 0);
  }
  if (start >= b.length) return null;
  // Desde el primer cuadro (algunos programas dejan relleno después de la etiqueta).
  const first = frameLength(b, start) ? start : findFrame(b.subarray(0, Math.min(b.length, start + 256 * 1024)), start);
  if (first < 0) return null;
  let end = b.length;
  if (end - 128 > first && b[end - 128] === 0x54 && b[end - 127] === 0x41 && b[end - 126] === 0x47) end -= 128;
  if (first === 0 && end === b.length) return null;
  return b.subarray(first, end);
}
