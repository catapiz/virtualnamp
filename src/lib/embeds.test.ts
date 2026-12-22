import { afterEach, describe, expect, it, vi } from "vitest";
import { embedKey, parseEmbedUrl } from "./embeds";
import { archiveTracks, searchArchive } from "./freeMusic";
import { challengeFor, randomString } from "./spotify";

describe("enlaces de YouTube y SoundCloud", () => {
  it("reconoce las formas de YouTube", () => {
    const id = "dQw4w9WgXcQ";
    for (const u of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}?t=42`,
      `https://m.youtube.com/watch?v=${id}&feature=share`,
      `https://music.youtube.com/watch?v=${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
    ])
      expect(parseEmbedUrl(u)).toMatchObject({ provider: "youtube", ref: id });
    expect(parseEmbedUrl(`https://www.youtube.com/watch?v=${id}&list=PL1234567890ab`)).toMatchObject({ ref: id, list: "PL1234567890ab" });
    expect(parseEmbedUrl("https://www.youtube.com/playlist?list=PL1234567890ab")).toMatchObject({ ref: "", list: "PL1234567890ab" });
  });

  it("reconoce SoundCloud y rechaza lo demás", () => {
    expect(parseEmbedUrl("https://soundcloud.com/artista/cancion/")).toMatchObject({ provider: "soundcloud", ref: "https://soundcloud.com/artista/cancion" });
    expect(parseEmbedUrl("https://soundcloud.com/artista")).toBeNull();
    expect(parseEmbedUrl("https://www.youtube.com/watch?v=corto")).toBeNull();
    expect(parseEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(parseEmbedUrl("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseEmbedUrl("no es un enlace")).toBeNull();
  });

  it("clave estable para no repetir", () => {
    const a = parseEmbedUrl("https://youtu.be/dQw4w9WgXcQ")!;
    const b = parseEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")!;
    expect(embedKey(a)).toBe(embedKey(b));
  });
});

describe("Spotify (PKCE)", () => {
  it("calcula el desafío SHA-256 en base64url sin relleno", async () => {
    expect(await challengeFor("dBjftJeZ4CVP-mJ92K1ccuuZBiG4ewWW4y4jjVkKEjQ")).toBe("WzD7ggu2G0gBV7GJx8HkmXi98vwHp6FalEvPMzqmmj4");
  });
  it("verificador aleatorio con los caracteres permitidos", () => {
    const v = randomString(64);
    expect(v).toMatch(/^[A-Za-z0-9\-._~]{64}$/);
    expect(randomString(64)).not.toBe(v);
  });
});

describe("Internet Archive", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (o: unknown) => vi.fn(async () => new Response(JSON.stringify(o), { status: 200 }));

  it("busca solo en colecciones con permiso", async () => {
    const f = reply({ response: { docs: [{ identifier: "ok_1", title: "Disco" }, { identifier: "../malo", title: "x" }] } });
    vi.stubGlobal("fetch", f);
    const r = await searchArchive('jazz "1930"');
    expect(r).toHaveLength(1);
    const q = new URL(String((f.mock.calls[0] as unknown[])[0])).searchParams.get("q")!;
    expect(q).toContain("mediatype:(audio)");
    expect(q).toContain("licenseurl:*");
    expect(q).toContain("collection:(etree)");
    expect(q).not.toContain('"');
  });

  it("una versión por pista, la de mejor calidad, en orden", async () => {
    vi.stubGlobal(
      "fetch",
      reply({
        metadata: { licenseurl: "https://creativecommons.org/publicdomain/mark/1.0/" },
        files: [
          { name: "b.flac", format: "Flac" },
          { name: "b_64kb.mp3", format: "64Kbps MP3", original: "b.flac", track: "2" },
          { name: "b.mp3", format: "VBR MP3", original: "b.flac", track: "2", title: "Dos", length: "1:05" },
          { name: "a.mp3", format: "VBR MP3", original: "a.flac", track: "1", title: "Uno", length: "62.5" },
          { name: "cover.jpg", format: "JPEG" },
        ],
      }),
    );
    const t = await archiveTracks({ id: "disco_1", title: "Disco", cover: "" });
    expect(t.map((x) => x.title)).toEqual(["Uno", "Dos"]);
    expect(t[1].url).toBe("https://archive.org/download/disco_1/b.mp3");
    expect(t[1].duration).toBe(65);
    expect(t[0].license).toContain("publicdomain");
  });
});
