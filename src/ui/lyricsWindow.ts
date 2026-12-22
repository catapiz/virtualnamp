/**
 * Ventanas de letra y de reloj grande.
 * - Letra: la que trae la canción o un .lrc/.txt con su mismo nombre. Con tiempos, la línea que
 *   suena se resalta y la ventana la sigue; un clic en una línea salta a ese momento.
 * - Reloj: tiempo transcurrido, restante u hora del día en cifras grandes.
 */
import { lcdGhost, lcdTime } from "../lib/format";
import { lineAt } from "../lib/lyrics";
import type { Player } from "../lib/player";
import { $, esc } from "./dom";

const SIZE_KEY = "virtualnamp.lyricsSize";
type ClockMode = "elapsed" | "remaining" | "hour";
const CLOCK_KEY = "virtualnamp.clockMode";

export function mountLyrics(p: Player): void {
  // ---------------- Letra ----------------
  const win = $("#win-lyrics");
  const box = $("#lyr-box");
  const src = $("#lyr-src");
  const tog = $("#t-lyr");
  let current = -2;
  let size = Number(localStorage.getItem(SIZE_KEY)) || 13;

  function applySize(): void {
    size = Math.max(10, Math.min(24, size));
    box.style.fontSize = `${size}px`;
    localStorage.setItem(SIZE_KEY, String(size));
  }
  applySize();
  $("#lyr-smaller").onclick = () => {
    size -= 1;
    applySize();
  };
  $("#lyr-bigger").onclick = () => {
    size += 1;
    applySize();
  };

  function render(): void {
    current = -2;
    const l = p.lyrics;
    const it = p.current?.item;
    box.classList.remove("synced");
    if (!it) {
      box.innerHTML = `<p class="lyr-empty">Pon una canción para ver su letra.</p>`;
      src.textContent = "";
    } else if (it.kind !== "track") {
      box.innerHTML = `<p class="lyr-empty">${it.kind === "radio" ? "Las radios no envían letras." : "Los podcasts no traen letra."}</p>`;
      src.textContent = "";
    } else if (l === undefined) {
      box.innerHTML = `<p class="lyr-empty">Buscando la letra…</p>`;
      src.textContent = "";
    } else if (!l) {
      box.innerHTML = `<p class="lyr-empty">Esta canción no tiene letra guardada.</p>
        <p class="lyr-tip">Para agregarla, pon junto a la canción un archivo con su mismo nombre y extensión <b>.lrc</b> (con tiempos, la letra avanza sola) o <b>.txt</b>.<br>Ejemplo: <code>${esc(it.track.name.replace(/\.[^.]+$/, ""))}.lrc</code></p>`;
      src.textContent = "";
    } else {
      box.classList.toggle("synced", l.synced);
      box.innerHTML = l.lines
        .map((ln, i) =>
          ln.text
            ? `<p class="lyr-line" data-i="${i}"${ln.time != null ? ` title="Ir a ${lcdTime(ln.time)}"` : ""}>${esc(ln.text)}</p>`
            : `<p class="lyr-gap"></p>`,
        )
        .join("");
      src.textContent = `${l.synced ? "Con tiempos" : "Sin tiempos"} · ${l.source}`;
      box.scrollTop = 0;
      follow(p.engine.currentTime);
    }
  }

  function follow(t: number): void {
    const l = p.lyrics;
    if (!l?.synced || win.hidden) return;
    const i = lineAt(l, t);
    if (i === current) return;
    box.querySelector(".lyr-line.cur")?.classList.remove("cur");
    current = i;
    const el = box.querySelector<HTMLElement>(`.lyr-line[data-i="${i}"]`);
    if (!el) return;
    el.classList.add("cur");
    // Se centra la línea sin mover la página entera.
    const top = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  box.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".lyr-line");
    const l = p.lyrics;
    if (!el || !l?.synced) return;
    const ln = l.lines[Number(el.dataset.i)];
    if (ln?.time != null) p.seek(ln.time);
  });

  function show(): void {
    win.hidden = !p.settings.showLyrics;
    tog.classList.toggle("on", p.settings.showLyrics);
    if (!win.hidden) {
      current = -2;
      follow(p.engine.currentTime);
    }
  }
  tog.onclick = () => p.set("showLyrics", !p.settings.showLyrics);
  $("#lyr-close").onclick = () => p.set("showLyrics", false);
  p.on("lyrics", render);
  p.on("track", () => {
    if (p.current?.item.kind === "radio") render();
  });
  p.on("time", follow);
  p.on("settings", show);
  render();
  show();

  // ---------------- Reloj grande ----------------
  const cwin = $("#win-clock");
  const ctog = $("#t-clk");
  const main = $("#clk-main");
  const ghost = $("#clk-ghost");
  const modeLbl = $("#clk-mode");
  const fill = $("#clk-fill");
  let mode = (localStorage.getItem(CLOCK_KEY) as ClockMode) || "elapsed";
  if (!["elapsed", "remaining", "hour"].includes(mode)) mode = "elapsed";
  const LABEL: Record<ClockMode, string> = { elapsed: "TRANSCURRIDO", remaining: "RESTANTE", hour: "HORA" };

  const hour = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  function tick(): void {
    if (cwin.hidden) return;
    const t = p.engine.currentTime;
    const d = p.engine.duration || p.info?.duration || 0;
    const live = !!p.info?.live;
    const has = !!p.current;
    const rem = d > 0 && !live ? Math.max(0, d - t) : NaN;
    let text: string;
    if (mode === "hour") text = hour();
    else if (!has) text = "00:00";
    else if (mode === "remaining" && Number.isFinite(rem)) text = lcdTime(rem, true);
    else text = lcdTime(t);
    if (main.textContent !== text) {
      main.textContent = text;
      ghost.textContent = lcdGhost(text);
      cwin.dataset.len = String(text.length);
    }
    modeLbl.textContent = mode === "remaining" && !Number.isFinite(rem) ? "TRANSCURRIDO (EN VIVO)" : LABEL[mode];
    $("#clk-total").textContent = d > 0 && !live ? lcdTime(d) : live ? "EN VIVO" : "--:--";
    $("#clk-rem").textContent = Number.isFinite(rem) ? lcdTime(rem) : "--:--";
    $("#clk-hour").textContent = hour();
    fill.style.width = d > 0 && !live ? `${Math.min(100, (t / d) * 100).toFixed(2)}%` : "0%";
  }

  $("#clk-face").onclick = () => {
    mode = mode === "elapsed" ? "remaining" : mode === "remaining" ? "hour" : "elapsed";
    localStorage.setItem(CLOCK_KEY, mode);
    tick();
  };
  function showClock(): void {
    cwin.hidden = !p.settings.showClock;
    ctog.classList.toggle("on", p.settings.showClock);
    tick();
  }
  ctog.onclick = () => p.set("showClock", !p.settings.showClock);
  $("#clk-close").onclick = () => p.set("showClock", false);
  p.on("time", tick);
  p.on("track", tick);
  p.on("state", tick);
  p.on("settings", showClock);
  // La hora avanza aunque no suene nada.
  setInterval(tick, 1000);
  showClock();
}
