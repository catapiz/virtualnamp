import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { id3v2Length, parseFrameHeader, parseId3v1, parseId3v2, parseMpegInfo, readMeta, readWavMeta, type ByteSource } from "./id3";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url)));

function source(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    slice: (s = 0, e = bytes.length) => ({
      arrayBuffer: async () => bytes.slice(s, e).buffer as ArrayBuffer,
    }),
  };
}

const enc = new TextEncoder();
const latin = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ss32 = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];

function frame(ver: 3 | 4, id: string, data: number[] | Uint8Array): number[] {
  const d = [...data];
  return [...latin(id), ...(ver === 4 ? ss32(d.length) : be32(d.length)), 0, 0, ...d];
}
function tag(ver: 3 | 4, frames: number[][], padding = 0): Uint8Array {
  const body = frames.flat().concat(new Array(padding).fill(0));
  return Uint8Array.from([0x49, 0x44, 0x33, ver, 0, 0, ...ss32(body.length), ...body]);
}
function utf16(s: string): number[] {
  const out = [0xff, 0xfe];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    out.push(c & 255, c >> 8);
  }
  return out;
}

/** Cuadros MPEG1 capa III, 128 kbps, 44,1 kHz, estéreo (417 bytes cada uno). */
function mpegFrames(count: number, xing?: { frames: number; bytes: number }): Uint8Array {
  const len = 417;
  const out = new Uint8Array(len * count);
  for (let i = 0; i < count; i++) out.set([0xff, 0xfb, 0x90, 0x00], i * len);
  if (xing) {
    out.set([...latin("Xing"), ...be32(3), ...be32(xing.frames), ...be32(xing.bytes)], 36);
  }
  return out;
}

describe("ID3v2", () => {
  it("lee texto latin1 y UTF-16, pista, año y artista del álbum como respaldo", () => {
    const t = tag(3, [
      frame(3, "TIT2", [0, ...latin("Canción")]),
      frame(3, "TPE2", [1, ...utf16("Grupo Niche")]),
      frame(3, "TALB", [1, ...utf16("Cielo de tambores")]),
      frame(3, "TRCK", [0, ...latin("3/10")]),
      frame(3, "TYER", [0, ...latin("1990")]),
    ], 32);
    expect(id3v2Length(t)).toBe(t.length);
    expect(parseId3v2(t)).toEqual({
      title: "Canción",
      artist: "Grupo Niche",
      album: "Cielo de tambores",
      track: 3,
      year: "1990",
    });
  });

  it("v2.4: UTF-8, tamaños synchsafe, TDRC y varios valores", () => {
    const big = "x".repeat(200); // > 127 bytes: el tamaño synchsafe importa
    const t = tag(4, [
      frame(4, "TIT2", [3, ...enc.encode("Ojalá " + big)]),
      frame(4, "TPE1", [3, ...enc.encode("Silvio\0Pablo")]),
      frame(4, "TDRC", [3, ...enc.encode("1978-05-01")]),
    ]);
    const m = parseId3v2(t);
    expect(m.title).toBe("Ojalá " + big);
    expect(m.artist).toBe("Silvio / Pablo");
    expect(m.year).toBe("1978");
  });

  it("extrae la carátula solo cuando se pide", () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3];
    const t = tag(3, [frame(3, "APIC", [0, ...latin("image/png"), 0, 3, ...latin("cover"), 0, ...png])]);
    expect(parseId3v2(t).cover).toBeUndefined();
    const m = parseId3v2(t, { cover: true });
    expect(m.cover?.mime).toBe("image/png");
    expect([...m.cover!.data]).toEqual(png);
  });

  it("se detiene sin fallar con una etiqueta cortada o dañada", () => {
    const t = tag(3, [frame(3, "TIT2", [0, ...latin("Hola")]), frame(3, "APIC", new Array(5000).fill(1))]);
    expect(parseId3v2(t.slice(0, 200))).toEqual({ title: "Hola" });
    expect(parseId3v2(latin("nada que ver aquí"))).toEqual({});
  });
});

describe("ID3v1", () => {
  it("lee campos de 30 bytes y número de pista", () => {
    const b = new Uint8Array(128);
    b.set(latin("TAG"), 0);
    b.set(latin("Titulo"), 3);
    b.set(latin("Artista"), 33);
    b.set(latin("Album"), 63);
    b.set(latin("2001"), 93);
    b[126] = 5;
    expect(parseId3v1(b)).toEqual({ title: "Titulo", artist: "Artista", album: "Album", year: "2001", track: 5 });
    expect(parseId3v1(new Uint8Array(128))).toBeNull();
  });
});

describe("cuadros MPEG", () => {
  it("interpreta la cabecera", () => {
    expect(parseFrameHeader(Uint8Array.from([0xff, 0xfb, 0x90, 0x00]), 0)).toMatchObject({
      version: 3,
      layer: 3,
      bitrate: 128,
      sampleRate: 44100,
      channels: 2,
      length: 417,
    });
    expect(parseFrameHeader(Uint8Array.from([0xff, 0xfb, 0xf0, 0x00]), 0)).toBeNull();
  });

  it("estima la duración en CBR e ignora basura inicial", () => {
    const frames = mpegFrames(10);
    const withJunk = new Uint8Array(frames.length + 7);
    withJunk.set([0xff, 0xfb, 0, 0, 0xff, 1, 2]);
    withJunk.set(frames, 7);
    const info = parseMpegInfo(withJunk, withJunk.length);
    expect(info?.bitrate).toBe(128);
    expect(info?.duration).toBeCloseTo((frames.length * 8) / 128000, 5);
  });

  it("usa la cabecera Xing para VBR", () => {
    const info = parseMpegInfo(mpegFrames(4, { frames: 1000, bytes: 3_000_000 }), 10_000_000);
    expect(info?.vbr).toBe(true);
    expect(info?.duration).toBeCloseTo((1000 * 1152) / 44100, 5);
    expect(info?.bitrate).toBe(Math.round((3_000_000 * 8) / ((1000 * 1152) / 44100) / 1000));
  });
});

describe("archivos reales (generados con ffmpeg/LAME)", () => {
  it("CBR con ID3v2.3 + ID3v1", async () => {
    const m = await readMeta(source(fixture("cbr-v23.mp3")));
    expect(m.title).toBe("Canción de prueba");
    expect(m.artist).toBe("Ñandú & Cía");
    expect(m.album).toBe("Álbum Uno");
    expect(m.track).toBe(7);
    expect(m.year).toBe("2024");
    expect(m.sampleRate).toBe(22050);
    expect(m.channels).toBe(1);
    expect(m.bitrate).toBeGreaterThanOrEqual(30);
    expect(m.duration).toBeGreaterThan(2.9);
    expect(m.duration).toBeLessThan(3.2);
  });

  it("VBR con ID3v2.4", async () => {
    const m = await readMeta(source(fixture("vbr-v24.mp3")));
    expect(m.title).toBe("Variable");
    expect(m.artist).toBe("Artista 2.4");
    expect(m.sampleRate).toBe(44100);
    expect(m.channels).toBe(2);
    expect(m.duration).toBeGreaterThan(3.9);
    expect(m.duration).toBeLessThan(4.2);
  });
});

describe("WAV", () => {
  function wav(rate: number, channels: number, seconds: number, extra = 0): Uint8Array {
    const data = rate * channels * 2 * seconds;
    const b = new Uint8Array(44 + extra + data);
    const dv = new DataView(b.buffer);
    const put = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
    put(0, "RIFF");
    dv.setUint32(4, b.length - 8, true);
    put(8, "WAVE");
    put(12, "fmt ");
    dv.setUint32(16, 16 + extra, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, channels, true);
    dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * channels * 2, true);
    dv.setUint16(32, channels * 2, true);
    dv.setUint16(34, 16, true);
    put(36 + extra, "data");
    dv.setUint32(40 + extra, data, true);
    return b;
  }
  const src = (b: Uint8Array): ByteSource => new Blob([b as BlobPart]);

  it("lee duración, frecuencia y canales", async () => {
    const m = await readWavMeta(src(wav(44100, 2, 3)));
    expect(m.duration).toBeCloseTo(3, 5);
    expect(m.sampleRate).toBe(44100);
    expect(m.channels).toBe(2);
    expect(m.bitrate).toBe(1411);
  });

  it("acepta cabecera fmt extendida y rechaza lo que no es WAV", async () => {
    const m = await readWavMeta(src(wav(22050, 1, 2, 2)));
    expect(m.duration).toBeCloseTo(2, 5);
    expect(await readWavMeta(src(new Uint8Array(100)))).toEqual({});
  });
});
