/** Ventana principal: pantalla, tiempo, barra de posición, volumen, balance y botones. */
import { openBigVis } from "./bigVis";
import { showInfo } from "./infoDialog";
import { isDesktop } from "../lib/desktop";
import { formatTime, lcdGhost, lcdTime } from "../lib/format";
import type { Player } from "../lib/player";
import { $, paintRange } from "./dom";
import { ICONS } from "./icons";
import { Visualizer } from "./visualizer";

export function mountMainWindow(p: Player, openMusic: () => void): Visualizer {
  const time = $<HTMLButtonElement>("#time");
  const timeVal = $(".tv", time);
  const timeGhost = $(".tg", time);
  const shTime = $("#sh-time");
  // Barra del modo persiana (app de escritorio): título, controles y tiempo en una línea.
  const shIcons: Record<string, string> = { prev: ICONS.prev, play: ICONS.play, pause: ICONS.pause, stop: ICONS.stop, next: ICONS.next };
  document.querySelectorAll<HTMLButtonElement>("[data-sh]").forEach((b) => (b.innerHTML = shIcons[b.dataset.sh!]));
  $("#shade-bar").addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-sh]")?.dataset.sh;
    if (a) $(`#b-${a}`).click();
  });
  const stIcon = $("#st-icon");
  const marquee = $("#marquee");
  const mqInner = $(".marquee-inner", marquee);
  // Clic en el título: información de lo que suena.
  const scr = $(".lcd-scr");
  scr.title = "Información de lo que suena (tecla I)";
  scr.style.cursor = "pointer";
  scr.addEventListener("click", () => showInfo(p));
  const seek = $<HTMLInputElement>("#seek");
  const vol = $<HTMLInputElement>("#vol");
  const bal = $<HTMLInputElement>("#bal");
  const kbps = $("#kbps");
  const khz = $("#khz");
  const indMono = $("#ind-mono");
  const indStereo = $("#ind-stereo");
  const indLive = $("#ind-live");
  const vis = new Visualizer($<HTMLCanvasElement>("#vis"));
  vis.mode = p.settings.vis;

  for (const [id, icon] of Object.entries({ "b-prev": ICONS.prev, "b-play": ICONS.play, "b-pause": ICONS.pause, "b-stop": ICONS.stop, "b-next": ICONS.next, "b-open": ICONS.open })) {
    $(`#${id}`).innerHTML = icon;
  }
  $("#b-prev").onclick = () => p.prev();
  $("#b-play").onclick = () => {
    if (p.engine.state === "playing" && p.current?.item.kind === "track") p.seek(0);
    else p.play();
  };
  $("#b-pause").onclick = () => p.toggle();
  $("#b-stop").onclick = () => p.stop();
  $("#b-next").onclick = () => p.next();
  $("#b-open").onclick = openMusic;

  // Volumen y balance
  vol.value = String(Math.round(p.settings.volume * 100));
  bal.value = String(Math.round(p.settings.balance * 100));
  paintRange(vol);
  paintRange(bal);
  vol.oninput = () => {
    paintRange(vol);
    p.set("volume", Number(vol.value) / 100);
  };
  bal.oninput = () => {
    let v = Number(bal.value);
    if (Math.abs(v) < 8) v = 0; // imán en el centro
    bal.value = String(v);
    paintRange(bal);
    p.set("balance", v / 100);
  };
  bal.ondblclick = () => {
    bal.value = "0";
    bal.oninput?.(new Event("input"));
  };
  p.on("settings", () => {
    const v = String(Math.round(p.settings.volume * 100));
    if (vol.value !== v) {
      vol.value = v;
      paintRange(vol);
    }
    syncToggles();
  });

  // Posición
  let dragging = false;
  seek.addEventListener("pointerdown", () => (dragging = true));
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    const d = p.engine.duration;
    if (d > 0) p.seek((Number(seek.value) / 1000) * d);
  };
  seek.addEventListener("pointerup", endDrag);
  seek.addEventListener("change", endDrag);
  seek.addEventListener("input", () => {
    paintRange(seek);
    const d = p.engine.duration;
    if (d > 0) renderTime((Number(seek.value) / 1000) * d);
  });
  seek.addEventListener("keydown", () => (dragging = true));
  seek.addEventListener("keyup", endDrag);

  // Tiempo
  time.onclick = () => {
    p.set("timeRemaining", !p.settings.timeRemaining);
    renderTime(p.engine.currentTime);
  };
  function renderTime(t: number): void {
    const d = p.engine.duration || p.info?.duration || 0;
    const live = p.info?.live;
    const rem = p.settings.timeRemaining && !live && d > 0;
    time.classList.toggle("remaining", rem);
    const text = lcdTime(rem ? Math.max(0, d - t) : t, rem);
    if (timeVal.textContent !== text) {
      timeVal.textContent = text;
      shTime.textContent = text;
      timeGhost.textContent = lcdGhost(text);
      // Con horas (1:39:05) o el signo menos, las cifras se achican para caber en la pantalla.
      time.dataset.len = String(text.length);
    }
  }

  // Columna de letras de la pantalla (funciones rápidas)
  const clutter = $("#clutter");
  clutter.addEventListener("click", (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>("[data-cb]")?.dataset.cb;
    if (k === "t") time.click();
    if (k === "v") $("#vis").click();
    if (k === "e") p.set("showEq", !p.settings.showEq);
    if (k === "f") p.set("showFx", !p.settings.showFx);
    if (k === "a") p.set("onTop", !p.settings.onTop);
    if (k === "d") p.set("zoom", p.settings.zoom === 1 ? 2 : 1);
    if (k === "l") {
      if (isDesktop) p.set("showPanel", !p.settings.showPanel);
      else document.querySelector<HTMLButtonElement>("[data-tab=lista]")?.click();
    }
    syncClutter();
  });
  function syncClutter(): void {
    const on: Record<string, boolean> = {
      t: p.settings.timeRemaining,
      v: p.settings.vis !== "apagado",
      e: p.settings.showEq,
      f: p.settings.showFx || Object.values(p.settings.fx).some((x) => x.on),
      l: isDesktop ? p.settings.showPanel : p.settings.tab === "lista",
      a: p.settings.onTop,
      d: p.settings.zoom !== 1,
    };
    clutter.querySelectorAll<HTMLElement>("[data-cb]").forEach((b) => b.classList.toggle("on", !!on[b.dataset.cb!]));
  }
  p.on("settings", syncClutter);
  syncClutter();
  p.on("time", (t) => {
    if (!dragging) {
      const d = p.engine.duration;
      seek.value = d > 0 ? String(Math.round((t / d) * 1000)) : "0";
      paintRange(seek);
      renderTime(t);
    }
  });

  // Visualizador
  // Un clic cambia el modo; doble clic abre el visualizador a pantalla completa.
  let visClick = 0;
  $("#vis").title = "Clic: cambiar visualizador · Doble clic: pantalla completa (tecla F)";
  $("#vis").addEventListener("dblclick", () => {
    clearTimeout(visClick);
    openBigVis(p);
  });
  $("#vis").onclick = (e) => {
    clearTimeout(visClick);
    if (e.detail > 1) return;
    visClick = window.setTimeout(cycleVis, e.isTrusted ? 260 : 0);
  };
  const cycleVis = () => {
    const order = ["barras", "osciloscopio", "apagado"] as const;
    const next = order[(order.indexOf(p.settings.vis) + 1) % order.length];
    p.set("vis", next);
    vis.mode = next;
    vis.kick();
  };
  const syncVis = () => {
    vis.analyser = p.engine.analyser;
    vis.active = p.engine.state === "playing" && p.engine.canVisualize;
    vis.kick();
  };
  p.engine.on("route", (graph) => {
    const note = $("#eq-note");
    const live = !!p.info?.live;
    note.hidden = graph || p.engine.compat || !p.info || (!live && !p.engine.decode);
    note.textContent = !live
      ? "Esta pista suena directo, sin ecualizador, efectos ni visualizador: es muy larga o el Mac no la pudo preparar."
      : p.engine.decode
        ? "En la app de Mac las radios suenan sin ecualizador ni efectos, para que la velocidad sea exacta. El visualizador sí se mueve."
        : "Esta emisora no permite ecualizar ni ver el espectro (su servidor no lo autoriza). Suena normal.";
    syncVis();
  });

  // Estado
  p.on("state", (s) => {
    stIcon.dataset.state = s;
    // En pausa el reloj parpadea, como en los reproductores clásicos.
    time.classList.toggle("blink", s === "paused");
    $("#b-play").classList.toggle("on", s === "playing");
    syncVis();
    if (s === "stopped") {
      seek.value = "0";
      paintRange(seek);
      renderTime(0);
    }
  });

  // Pista actual
  let lastText = "";
  const renderTrack = () => {
    const i = p.info;
    const idx = p.current ? p.current.key : "";
    let text = "VIRTUALNAMP  ***  Elige una canción o una emisora";
    if (i) {
      const name = i.artist && !i.live ? `${i.artist} - ${i.title}` : i.title;
      const dur = !i.live && i.duration ? ` (${formatTime(i.duration)})` : "";
      text = i.live ? `${name}${i.artist ? `  ·  ${i.artist}` : ""}` : `${name}${dur}`;
      if (p.error) text = `${name}  ***  ${p.error}`;
    }
    if (text + idx !== lastText) {
      lastText = text + idx;
      setMarquee(text);
      $("#sh-title").textContent = i ? (i.artist && !i.live ? `${i.artist} - ${i.title}` : i.title) : "VirtualNamp";
      document.title = i ? `${i.title} · VirtualNamp` : "VirtualNamp";
    }
    kbps.textContent = i?.kbps ? String(i.kbps) : "---";
    khz.textContent = i?.khz ? String(i.khz) : "--";
    indMono.classList.toggle("on", i?.channels === 1);
    indStereo.classList.toggle("on", i?.channels === 2);
    indLive.classList.toggle("on", !!i?.live);
    seek.disabled = !!i?.live || !i;
    renderTime(p.engine.currentTime);
  };
  p.on("track", renderTrack);
  p.on("change", renderTrack);

  function setMarquee(text: string): void {
    marquee.classList.remove("scroll");
    mqInner.textContent = text;
    requestAnimationFrame(() => {
      const w = mqInner.scrollWidth;
      if (w > marquee.clientWidth + 2) {
        const sep = "   ***   ";
        mqInner.textContent = text + sep + text + sep;
        const shift = mqInner.scrollWidth / 2;
        marquee.style.setProperty("--shift", `-${shift}px`);
        marquee.style.setProperty("--dur", `${Math.max(6, shift / 38)}s`);
        marquee.classList.add("scroll");
      }
    });
  }

  // Botones de alternar
  const tShuffle = $("#t-shuffle");
  const tRepeat = $("#t-repeat");
  const tEq = $("#t-eq");
  tShuffle.onclick = () => p.set("shuffle", !p.settings.shuffle);
  tRepeat.onclick = () => {
    const order = ["off", "all", "one"] as const;
    p.set("repeat", order[(order.indexOf(p.settings.repeat) + 1) % 3]);
  };
  tEq.onclick = () => p.set("showEq", !p.settings.showEq);
  function syncToggles(): void {
    tShuffle.classList.toggle("on", p.settings.shuffle);
    tRepeat.classList.toggle("on", p.settings.repeat !== "off");
    tRepeat.textContent = p.settings.repeat === "one" ? "REP 1" : "REP";
    tRepeat.title = { off: "Sin repetir", all: "Repetir la lista", one: "Repetir la canción" }[p.settings.repeat] + " (R)";
    tEq.classList.toggle("on", p.settings.showEq);
    document.body.classList.toggle("eq-hidden", !p.settings.showEq);
  }
  syncToggles();
  renderTrack();
  stIcon.dataset.state = p.engine.state;
  return vis;
}
