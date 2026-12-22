import { describe, expect, it } from "vitest";
import { findFrame, frameLength, mp3Audio, takeFrames } from "./frames";

/** Cuadro MP3 (MPEG-1 capa III, 128 kbps, 44,1 kHz) de 417 bytes. */
function mp3Frame(): Uint8Array {
  const f = new Uint8Array(417);
  f.set([0xff, 0xfb, 0x90, 0x00]);
  return f;
}
/** Cuadro AAC ADTS de `len` bytes. */
function aacFrame(len: number): Uint8Array {
  const f = new Uint8Array(len);
  f.set([0xff, 0xf1, 0x50, 0x80 | ((len >> 11) & 3), (len >> 3) & 0xff, ((len & 7) << 5) | 0x1f, 0xfc]);
  return f;
}
function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe("cuadros de radio", () => {
  it("mide cuadros MP3 y AAC", () => {
    expect(frameLength(mp3Frame(), 0)).toBe(417);
    const padded = mp3Frame();
    padded[2] = 0x92;
    expect(frameLength(padded, 0)).toBe(418);
    expect(frameLength(aacFrame(371), 0)).toBe(371);
    expect(frameLength(new Uint8Array([0xff, 0x00, 0, 0, 0, 0, 0]), 0)).toBe(0);
  });

  it("encuentra el primer cuadro aunque la transmisión empiece a mitad de uno", () => {
    const junk = new Uint8Array([1, 2, 0xff, 0xfb, 0x90, 9, 9, 9, 3]);
    const b = join(junk, mp3Frame(), mp3Frame());
    expect(findFrame(b)).toBe(junk.length);
  });

  it("corta pedazos de cuadros completos y guarda el resto", () => {
    const frames = Array.from({ length: 10 }, mp3Frame);
    const b = join(new Uint8Array([7, 7, 7]), ...frames, mp3Frame().slice(0, 100));
    const cut = takeFrames(b, 1000)!;
    expect(cut.piece.length).toBe(417 * 3);
    expect(frameLength(cut.piece, 0)).toBe(417);
    // Lo que sobra empieza en un cuadro y conserva el último cuadro a medias.
    expect(frameLength(cut.rest, 0)).toBe(417);
    expect(cut.rest.length).toBe(417 * 7 + 100);
    // Con un cuadro a medias al final no se corta hasta que llegue completo.
    expect(takeFrames(cut.rest.slice(417 * 6), 500)).toBeNull();
  });

  it("funciona con AAC y no corta datos que no son audio", () => {
    const b = join(...Array.from({ length: 8 }, () => aacFrame(371)));
    expect(takeFrames(b, 700)!.piece.length).toBe(371 * 2);
    expect(takeFrames(new Uint8Array(5000).fill(0x4f), 100)).toBeNull();
  });

  it("quita las etiquetas ID3 de un MP3 y deja solo el audio", () => {
    const tag = new Uint8Array(10 + 300);
    tag.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 2, 44]); // 2*128 + 44 = 300 bytes
    const v1 = new Uint8Array(128);
    v1.set([0x54, 0x41, 0x47]);
    const audio = join(mp3Frame(), mp3Frame(), mp3Frame());
    const out = mp3Audio(join(tag, audio, v1))!;
    expect(out.length).toBe(audio.length);
    expect(frameLength(out, 0)).toBe(417);
    expect(mp3Audio(audio)).toBeNull(); // nada que quitar
    expect(mp3Audio(new Uint8Array(2000).fill(1))).toBeNull(); // no es MP3
  });
});
