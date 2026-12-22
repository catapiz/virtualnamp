import { describe, expect, it } from "vitest";
import { decodeEntities, hashId, parseDuration, parseFeed } from "./podcasts";

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel>
  <title><![CDATA[Historias & Café]]></title>
  <itunes:author>Radio Ejemplo</itunes:author>
  <itunes:image href="https://ejemplo.org/portada.jpg"/>
  <description>Un podcast de &lt;prueba&gt; con &#233;nfasis</description>
  <item>
    <title>Episodio 1: El comienzo</title>
    <enclosure url="https://cdn.ejemplo.org/ep1.mp3?x=1&amp;y=2" length="12345678" type="audio/mpeg"/>
    <guid isPermaLink="false">ep-1</guid>
    <pubDate>Mon, 01 Dec 2025 10:00:00 +0000</pubDate>
    <itunes:duration>1:02:03</itunes:duration>
    <description><![CDATA[<p>Hola <b>mundo</b></p><p>Segunda</p>]]></description>
  </item>
  <item>
    <title>Episodio 2</title>
    <enclosure url='https://cdn.ejemplo.org/ep2.mp3' type='audio/mpeg' />
    <pubDate>Tue, 02 Dec 2025 10:00:00 +0000</pubDate>
    <itunes:duration>1800</itunes:duration>
  </item>
  <item><title>Sin audio</title></item>
</channel>
</rss>`;

describe("podcasts", () => {
  it("lee el feed RSS", () => {
    const f = parseFeed(FEED, "https://ejemplo.org/feed.xml");
    expect(f.title).toBe("Historias & Café");
    expect(f.author).toBe("Radio Ejemplo");
    expect(f.image).toBe("https://ejemplo.org/portada.jpg");
    expect(f.summary).toBe("Un podcast de <prueba> con énfasis");
    expect(f.episodes.map((e) => e.title)).toEqual(["Episodio 2", "Episodio 1: El comienzo"]);
    const e1 = f.episodes[1];
    expect(e1.url).toBe("https://cdn.ejemplo.org/ep1.mp3?x=1&y=2");
    expect(e1.size).toBe(12345678);
    expect(e1.duration).toBe(3723);
    expect(e1.summary).toBe("Hola mundo\nSegunda");
    expect(f.episodes[0].duration).toBe(1800);
    // Identificadores estables
    expect(parseFeed(FEED, "https://ejemplo.org/feed.xml").episodes[1].id).toBe(e1.id);
  });

  it("rechaza lo que no es un feed", () => {
    expect(() => parseFeed("<html><body>hola</body></html>", "https://x")).toThrow(/no es un podcast/);
  });

  it("utilidades", () => {
    expect(parseDuration("45:10")).toBe(2710);
    expect(parseDuration("abc")).toBeUndefined();
    expect(decodeEntities("a &amp; b &#x1F600; &unknown;")).toBe("a & b 😀 &unknown;");
    expect(hashId("a")).not.toBe(hashId("b"));
  });
});
