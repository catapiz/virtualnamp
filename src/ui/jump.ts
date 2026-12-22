/**
 * Saltar a… (tecla J): busca entre tus canciones y radios mientras escribes.
 * Enter reproduce; Mayús+Enter la agrega a la lista; flechas para elegir.
 */
import { displayName, formatTime } from "../lib/format";
import type { Player } from "../lib/player";
import { esc } from "./dom";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

interface Hit {
  kind: "track" | "radio";
  id: string;
  title: string;
  sub: string;
}

export function openJump(p: Player): void {
  if (document.querySelector(".jump-dlg")) return;
  const tracks: Array<Hit & { hay: string }> = p.library.list.map((t) => ({
    kind: "track",
    id: t.id,
    title: displayName(t),
    sub: [t.album, t.duration ? formatTime(t.duration) : ""].filter(Boolean).join(" · "),
    hay: norm(`${t.title} ${t.artist} ${t.album} ${t.name}`),
  }));
  const radios: Array<Hit & { hay: string }> = p.radios.all.map((s) => ({
    kind: "radio",
    id: s.id,
    title: s.name,
    sub: ["Radio", s.country, s.tags?.split(",")[0]].filter(Boolean).join(" · "),
    hay: norm(`${s.name} ${s.tags ?? ""} ${s.country ?? ""}`),
  }));
  const all = [...tracks, ...radios];

  const back = document.createElement("div");
  back.className = "dlg-back";
  back.innerHTML = `<div class="win dlg wide jump-dlg" role="dialog" aria-modal="true" aria-label="Saltar a">
    <header class="titlebar"><span class="grip"></span><span class="wtitle">SALTAR A…</span><span class="grip"></span></header>
    <input class="dlg-input" type="search" placeholder="Escribe parte del título, artista, álbum o radio" aria-label="Buscar" autocomplete="off" />
    <div class="jump-list" role="listbox"></div>
    <p class="jump-help">Enter: reproducir · Mayús+Enter: agregar a la lista · ↑ ↓: elegir · Esc: cerrar</p>
  </div>`;
  const input = back.querySelector<HTMLInputElement>("input")!;
  const list = back.querySelector<HTMLElement>(".jump-list")!;
  let hits: Hit[] = [];
  let sel = 0;

  function search(): void {
    const words = norm(input.value).split(/\s+/).filter(Boolean);
    hits = (words.length ? all.filter((h) => words.every((w) => h.hay.includes(w))) : all).slice(0, 80);
    sel = 0;
    draw();
  }
  function draw(): void {
    list.innerHTML = hits.length
      ? hits
          .map(
            (h, i) =>
              `<div class="jump-row${i === sel ? " sel" : ""}" role="option" aria-selected="${i === sel}" data-i="${i}"><span class="jt">${h.kind === "radio" ? "📻 " : ""}${esc(h.title)}</span><span class="js">${esc(h.sub)}</span></div>`,
          )
          .join("")
      : `<p class="jump-none">${all.length ? "Nada coincide" : "Todavía no hay canciones ni radios"}</p>`;
    list.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }
  function close(): void {
    back.remove();
    document.removeEventListener("keydown", key, true);
  }
  function choose(i: number, queue: boolean): void {
    const h = hits[i];
    if (!h) return;
    close();
    if (h.kind === "track") {
      if (queue) {
        p.addToPlaylist([{ track: h.id }]);
        p.emit("toast", "Agregada a la lista");
      } else p.playIn("library", p.library.list.map((t) => t.id), h.id);
    } else {
      const st = p.radios.get(h.id);
      if (queue && st) {
        p.addToPlaylist([{ station: st }]);
        p.emit("toast", "Agregada a la lista");
      } else p.playIn("radios", p.radios.all.map((s) => s.id), h.id);
    }
  }
  function key(e: KeyboardEvent): void {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)));
      draw();
    } else if (e.key === "Enter") choose(sel, e.shiftKey);
    else {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  input.addEventListener("input", search);
  list.addEventListener("click", (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>(".jump-row");
    if (r) choose(Number(r.dataset.i), false);
  });
  back.addEventListener("click", (e) => {
    if (e.target === back) close();
  });
  document.addEventListener("keydown", key, true);
  document.body.append(back);
  search();
  input.focus();
}
