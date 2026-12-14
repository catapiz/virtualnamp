import { describe, expect, it } from "vitest";
import { formatTime, formatTotal, parseFileName, fold } from "./format";
import { Sequencer } from "./sequencer";
import { RadioStore, parseM3U, parsePLS, parseStationList, toM3U, isPlaylistUrl } from "./radios";
import { buildSearchQuery, searchStations, toStation, type RBStation } from "./radioBrowser";
import { sanitizeEq } from "./eq";

describe("formato", () => {
  it("tiempos", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(83.9)).toBe("1:23");
    expect(formatTime(3723)).toBe("1:02:03");
    expect(formatTime(NaN)).toBe("--:--");
    expect(formatTime(Infinity)).toBe("--:--");
    expect(formatTotal(3 * 3600 + 5 * 60)).toBe("3 h 05 min");
  });

  it("artista y título desde el nombre del archivo", () => {
    expect(parseFileName("03 - Shakira - Antología.mp3")).toEqual({ artist: "Shakira", title: "Antología", track: 3 });
    expect(parseFileName("Joe_Arroyo_-_La_rebelión.mp3")).toEqual({ artist: "Joe Arroyo", title: "La rebelión", track: undefined });
    expect(parseFileName("Solo título.flac")).toEqual({ artist: "", title: "Solo título", track: undefined });
    expect(parseFileName("1979.mp3").title).toBe("1979");
  });

  it("búsqueda sin tildes", () => {
    expect(fold("Canción ÑANDÚ")).toBe("cancion nandu");
  });
});

describe("secuenciador", () => {
  const ids = ["a", "b", "c"];

  it("orden normal, fin de lista y repetir", () => {
    const s = new Sequencer();
    s.setList(ids, "a");
    expect(s.next(true)).toBe("b");
    expect(s.next(true)).toBe("c");
    expect(s.next(true)).toBeUndefined(); // sin repetir: se detiene al terminar
    expect(s.next(false)).toBe("a"); // botón siguiente da la vuelta
    s.repeat = "one";
    expect(s.next(true)).toBe("a");
    expect(s.next(false)).toBe("b");
    s.repeat = "all";
    s.jumpTo("c");
    expect(s.next(true)).toBe("a");
    expect(s.prev()).toBe("c");
  });

  it("aleatorio recorre todas sin repetir y conserva la actual", () => {
    const s = new Sequencer(() => 0.42);
    s.setList(["1", "2", "3", "4", "5"], "3");
    s.setShuffle(true);
    expect(s.current()).toBe("3");
    const seen = new Set([s.current()]);
    for (let i = 0; i < 4; i++) seen.add(s.next(true));
    expect(seen.size).toBe(5);
    expect(s.next(true)).toBeUndefined();
  });

  it("cambiar la lista mantiene la pista en curso", () => {
    const s = new Sequencer();
    s.setList(ids, "b");
    s.setList(["x", "b", "y", "z"], "b");
    expect(s.current()).toBe("b");
    expect(s.next()).toBe("y");
  });
});

describe("emisoras", () => {
  function memory() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it("guarda, evita duplicados, ordena y persiste", () => {
    const mem = memory();
    const st = new RadioStore(mem);
    const a = st.add({ name: "Uno", url: "https://a.example/stream" });
    const again = st.add({ name: "Uno bis", url: "https://A.example/stream/" });
    expect(again.id).toBe(a.id);
    const b = st.add({ name: "Dos", url: "https://b.example/live" });
    st.move(b.id, -1);
    expect(st.all.map((s) => s.name)).toEqual(["Dos", "Uno"]);
    const reloaded = new RadioStore(mem);
    expect(reloaded.all.map((s) => s.name)).toEqual(["Dos", "Uno"]);
    reloaded.remove(a.id);
    expect(reloaded.all).toHaveLength(1);
  });

  it("ignora datos dañados", () => {
    const mem = memory();
    mem.setItem("virtualnamp.radios.v1", JSON.stringify([{ name: "x", url: "javascript:alert(1)" }, null, { url: "https://ok.example" }]));
    expect(new RadioStore(mem).all.map((s) => s.url)).toEqual(["https://ok.example"]);
    mem.setItem("virtualnamp.radios.v1", "{no es json");
    expect(new RadioStore(mem).all).toEqual([]);
  });

  it("importa M3U, PLS y JSON y exporta M3U", () => {
    const m3u = "#EXTM3U\n#EXTINF:-1,Radio Uno\nhttp://uno.example:8000/stream\n\n# comentario\nhttps://dos.example/live.mp3\n";
    expect(parseM3U(m3u)).toEqual([
      { name: "Radio Uno", url: "http://uno.example:8000/stream" },
      { name: "dos.example/live.mp3", url: "https://dos.example/live.mp3" },
    ]);
    const pls = "[playlist]\nNumberOfEntries=2\nFile2=https://b.example/s\nTitle2=B\nFile1=https://a.example/s\nTitle1=A\n";
    expect(parsePLS(pls).map((s) => s.name)).toEqual(["A", "B"]);
    expect(parseStationList(pls)).toHaveLength(2);
    expect(parseStationList(JSON.stringify({ radios: [{ name: "J", url: "https://j.example" }] }))[0].name).toBe("J");
    expect(parseStationList(toM3U([{ id: "1", name: "Z", url: "https://z.example/s" }]))).toEqual([
      { name: "Z", url: "https://z.example/s" },
    ]);
    expect(isPlaylistUrl("https://x.example/listen.pls")).toBe(true);
    expect(isPlaylistUrl("https://x.example/stream")).toBe(false);
  });
});

describe("radio-browser", () => {
  it("arma la consulta", () => {
    const q = buildSearchQuery({ name: " caracol ", countrycode: "CO", tag: "Salsa" });
    expect(q).toContain("/json/stations/search?");
    expect(q).toContain("name=caracol");
    expect(q).toContain("countrycode=CO");
    expect(q).toContain("tag=salsa");
    expect(q).toContain("hidebroken=true");
  });

  it("prueba otro servidor si el primero falla", async () => {
    const calls: string[] = [];
    const st: Partial<RBStation> = { stationuuid: "u1", name: " Radio ", url: "http://x/pls", url_resolved: "https://x/stream", bitrate: 128 };
    const fetcher = (async (url: string) => {
      calls.push(url);
      if (calls.length === 1) throw new TypeError("network");
      return new Response(JSON.stringify([st, { stationuuid: "bad" }]), { status: 200 });
    }) as unknown as typeof fetch;
    const res = await searchStations({ name: "x" }, fetcher);
    expect(calls).toHaveLength(2);
    expect(new URL(calls[0]).host).not.toBe(new URL(calls[1]).host);
    expect(res).toHaveLength(1);
    expect(toStation(res[0])).toMatchObject({ name: "Radio", url: "https://x/stream", uuid: "u1", bitrate: 128 });
  });
});

describe("ecualizador", () => {
  it("normaliza valores guardados", () => {
    expect(sanitizeEq({ bands: [99, -99, 0, 0, 0, 0, 0, 0, 0, "x"], preamp: 3 })).toMatchObject({
      enabled: true,
      preamp: 3,
      bands: [12, -12, 0, 0, 0, 0, 0, 0, 0, 0],
    });
    expect(sanitizeEq(null).bands).toHaveLength(10);
  });
});
