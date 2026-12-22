import { describe, expect, it } from "vitest";
import { parseId3v2 } from "./id3";
import { fromTags, lineAt, parseLrc } from "./lyrics";
import { parseCommentList, parseFlac, parseOgg } from "./vorbis";

const latin = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const utf8 = (s: string) => [...new TextEncoder().encode(s)];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ss32 = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const frame = (id: string, d: number[]) => [...latin(id), ...be32(d.length), 0, 0, ...d];
const tag = (frames: number[][]) => {
  const body = frames.flat();
  return Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, ...ss32(body.length), ...body]);
};

describe("LRC", () => {
  it("lee tiempos, varias marcas por línea, desfase y etiquetas", () => {
    const l = parseLrc("[ar:Alguien]\n[offset:+500]\n[00:01.50]Hola\n[00:10.00][00:20.00]Coro <00:10.50>dos\nsin tiempo\n")!;
    expect(l.synced).toBe(true);
    expect(l.lines).toEqual([
      { time: 1, text: "Hola" },
      { time: 9.5, text: "Coro dos" },
      { time: 19.5, text: "Coro dos" },
    ]);
    expect(lineAt(l, 0.5)).toBe(-1);
    expect(lineAt(l, 1)).toBe(0);
    expect(lineAt(l, 12)).toBe(1);
    expect(lineAt(l, 100)).toBe(2);
  });

  it("texto sin tiempos queda como letra simple", () => {
    const l = parseLrc("\n\nPrimera\n\n\nSegunda\n\n")!;
    expect(l.synced).toBe(false);
    expect(l.lines.map((x) => x.text)).toEqual(["Primera", "", "Segunda"]);
    expect(parseLrc("  \n ")).toBeNull();
  });
});

describe("letra y ReplayGain en ID3", () => {
  it("USLT, SYLT y TXXX", () => {
    const uslt = [3, ...latin("spa"), 0, ...utf8("Línea uno\r\nLínea dos")];
    const sylt = [0, ...latin("spa"), 2, 1, 0, ...latin("Hola"), 0, ...be32(1500), ...latin("Chao"), 0, ...be32(500)];
    const rg = [0, ...latin("REPLAYGAIN_TRACK_GAIN"), 0, ...latin("-7.25 dB")];
    const rga = [0, ...latin("replaygain_album_gain"), 0, ...latin("+1,5 dB")];
    const m = parseId3v2(tag([frame("USLT", uslt), frame("SYLT", sylt), frame("TXXX", rg), frame("TXXX", rga)]));
    expect(m.lyrics).toBe("Línea uno\nLínea dos");
    expect(m.syncedLyrics).toEqual([
      { time: 0.5, text: "Chao" },
      { time: 1.5, text: "Hola" },
    ]);
    expect(m.rgTrack).toBe(-7.25);
    expect(m.rgAlbum).toBe(1.5);
    expect(fromTags(m)!.synced).toBe(true);
    expect(fromTags({ lyrics: "[00:02.00]LRC dentro de USLT" })!.lines[0]).toEqual({ time: 2, text: "LRC dentro de USLT" });
  });
});

function comments(list: string[]): number[] {
  const vendor = utf8("prueba");
  return [...le32(vendor.length), ...vendor, ...le32(list.length), ...list.flatMap((c) => [...le32(utf8(c).length), ...utf8(c)])];
}

describe("comentarios Vorbis", () => {
  it("FLAC", () => {
    const vc = comments(["TITLE=Canción", "LYRICS=[00:01.00]Uno", "REPLAYGAIN_TRACK_GAIN=-3.10 dB"]);
    const streaminfo = new Array(34).fill(0);
    const b = Uint8Array.from([...latin("fLaC"), 0, 0, 0, 34, ...streaminfo, 0x84, (vc.length >> 16) & 255, (vc.length >> 8) & 255, vc.length & 255, ...vc]);
    const t = parseFlac(b)!;
    expect(t.title).toBe("Canción");
    expect(t.lyrics).toBe("[00:01.00]Uno");
    expect(t.rgTrack).toBeCloseTo(-3.1);
  });

  it("Opus en OGG (R128 a ReplayGain)", () => {
    const head = [...latin("OpusHead"), 1, 2, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0];
    const tags = [...latin("OpusTags"), ...comments(["R128_TRACK_GAIN=-1280", "UNSYNCEDLYRICS=Hola"])];
    const page = (seq: number, pk: number[]) => {
      const segs: number[] = [];
      let n = pk.length;
      while (n >= 255) {
        segs.push(255);
        n -= 255;
      }
      segs.push(n);
      return [...latin("OggS"), 0, seq ? 0 : 2, ...new Array(8).fill(0), 1, 0, 0, 0, ...le32(seq), 0, 0, 0, 0, segs.length, ...segs, ...pk];
    };
    const t = parseOgg(Uint8Array.from([...page(0, head), ...page(1, tags)]))!;
    expect(t.lyrics).toBe("Hola");
    expect(t.rgTrack).toBeCloseTo(0); // -1280/256 = -5 dB respecto a -23 LUFS → 0 dB en ReplayGain
    expect(parseCommentList(Uint8Array.from([1, 2]))).toEqual(new Map());
  });
});
