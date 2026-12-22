/** Ventana con la información de lo que suena: carátula, datos del archivo y estadísticas. */
import { formatBytes, formatTime } from "../lib/format";
import type { Player } from "../lib/player";
import { ask, esc, toast } from "./dom";

export function showInfo(p: Player): void {
  const cur = p.current;
  const info = p.info;
  if (!cur || !info) return toast("No hay nada sonando");
  const rows: Array<[string, string | number | undefined]> = [];
  let cover = "";
  if (cur.item.kind === "track") {
    const t = p.library.get(cur.item.track.id) ?? cur.item.track;
    rows.push(
      ["Álbum", t.album],
      ["Pista", t.track],
      ["Año", t.year],
      ["Duración", t.duration ? formatTime(t.duration) : undefined],
      ["Calidad", [info.kbps && `${info.kbps} kbps`, info.khz && `${info.khz} kHz`, info.channels ? (info.channels > 1 ? "estéreo" : "mono") : ""].filter(Boolean).join(" · ")],
      ["Archivo", t.path],
      ["Tamaño", t.size ? formatBytes(t.size) : undefined],
      ["Escuchada", t.plays ? `${t.plays} ${t.plays === 1 ? "vez" : "veces"}` : "Aún no"],
      ["Última vez", t.lastPlayed ? new Date(t.lastPlayed).toLocaleString("es") : undefined],
      ["Agregada", t.added ? new Date(t.added).toLocaleDateString("es") : undefined],
      ["Nivel", t.gainDb != null ? `${t.gainDb > 0 ? "+" : ""}${t.gainDb.toFixed(1).replace(".", ",")} dB` : undefined],
      ["ReplayGain", t.rgTrack != null ? `${t.rgTrack > 0 ? "+" : ""}${t.rgTrack.toFixed(2).replace(".", ",")} dB${t.rgAlbum != null ? ` (álbum ${t.rgAlbum > 0 ? "+" : ""}${t.rgAlbum.toFixed(2).replace(".", ",")} dB)` : ""}` : undefined],
      ["Letra", p.lyrics ? `${p.lyrics.synced ? "con tiempos" : "sin tiempos"} (${p.lyrics.source})` : p.lyrics === null ? "No tiene" : undefined],
    );
    cover = p.cover ?? "";
  } else if (cur.item.kind === "episode") {
    const { feed, ep } = cur.item;
    rows.push(
      ["Podcast", feed.title],
      ["Autor", feed.author],
      ["Publicado", ep.date ? new Date(ep.date).toLocaleDateString("es") : undefined],
      ["Duración", ep.duration ? formatTime(ep.duration) : undefined],
      ["Tamaño", ep.size ? formatBytes(ep.size) : undefined],
      ["Dirección", ep.url],
      ["Descripción", ep.summary],
    );
    cover = feed.image ?? "";
  } else if (cur.item.kind === "embed") {
    const e = cur.item.e;
    const url = e.provider === "soundcloud" ? e.ref : e.ref ? `https://www.youtube.com/watch?v=${e.ref}` : `https://www.youtube.com/playlist?list=${e.list}`;
    rows.push(
      ["Servicio", e.provider === "youtube" ? "YouTube (reproductor oficial)" : "SoundCloud (reproductor oficial)"],
      ["Canal", e.author],
      ["Duración", p.duration ? formatTime(p.duration) : undefined],
      ["Dirección", url],
      ["Sonido", "Lo reproduce el servicio: el ecualizador y los efectos no actúan aquí"],
    );
    cover = e.thumb ?? "";
  } else if (cur.item.kind === "stream") {
    const s = cur.item.s;
    rows.push(
      ["Álbum", s.album],
      ["Fuente", s.source === "archive" ? "Internet Archive" : "Jamendo"],
      ["Duración", s.duration ? formatTime(s.duration) : undefined],
      ["Licencia", s.license],
      ["Página", s.page],
    );
    cover = s.cover ?? "";
  } else {
    const s = cur.item.station;
    rows.push(
      ["País", s.country],
      ["Género", s.tags?.split(",").slice(0, 4).join(", ")],
      ["Calidad", [s.codec, s.bitrate && `${s.bitrate} kbps`].filter(Boolean).join(" · ")],
      ["Dirección", s.url],
      ["Sitio", s.homepage],
    );
    cover = s.favicon ?? "";
  }
  const dl = rows
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
    .join("");
  const art = `<div class="info-cover">${cover ? "" : "♪"}</div>`;
  const marks = cur.item.kind === "track" ? p.marksFor() : [];
  const markHtml = cur.item.kind === "track"
    ? `<div class="info-marks"><b>Marcadores</b>${
        marks.length
          ? marks.map((m) => `<span class="mk"><button class="btn-t" data-go="${m}" title="Ir a ${formatTime(m)}">${formatTime(m)}</button><button class="btn-t mk-x" data-del="${m}" title="Quitar" aria-label="Quitar el marcador de ${formatTime(m)}">✕</button></span>`).join("")
          : `<span class="muted">Ninguno. Pon uno con la tecla <b>M</b>; salta entre ellos con <b>,</b> y <b>.</b></span>`
      }</div>`
    : "";
  const html = `<div class="info-lcd"><b>${esc(info.title)}</b>${esc(info.artist || (info.live ? "Radio en vivo" : ""))}</div>
    <div class="info-grid">${art}<dl>${dl}</dl></div>${markHtml}`;
  void ask({ title: "Información", html, ok: "Cerrar", cancel: false, wide: true });
  // La imagen se pone desde el código (no dentro del HTML) para que ninguna dirección rara lo rompa.
  document.querySelector(".dlg .info-marks")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-go],[data-del]");
    if (!b) return;
    if (b.dataset.go) p.seek(Number(b.dataset.go));
    if (b.dataset.del) {
      p.removeMark(Number(b.dataset.del));
      b.closest(".mk")?.remove();
    }
  });
  const box = document.querySelector<HTMLElement>(".dlg .info-cover");
  if (box && cover) box.style.backgroundImage = `url(${JSON.stringify(cover)})`;
}
