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
    );
    cover = p.cover ?? "";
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
  const html = `<div class="info-lcd"><b>${esc(info.title)}</b>${esc(info.artist || (info.live ? "Radio en vivo" : ""))}</div>
    <div class="info-grid">${art}<dl>${dl}</dl></div>`;
  void ask({ title: "Información", html, ok: "Cerrar", cancel: false, wide: true });
  // La imagen se pone desde el código (no dentro del HTML) para que ninguna dirección rara lo rompa.
  const box = document.querySelector<HTMLElement>(".dlg .info-cover");
  if (box && cover) box.style.backgroundImage = `url(${JSON.stringify(cover)})`;
}
