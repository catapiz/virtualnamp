/**
 * Ventana de video: aparece sola cuando lo que suena tiene imagen (mp4, mov, webm...).
 * El elemento que reproduce se mueve dentro de la ventana; doble clic la pone a pantalla completa.
 */
import type { Player } from "../lib/player";
import { $, toast } from "./dom";
import { setFullscreen } from "./fullscreen";

export function mountVideo(p: Player): void {
  const win = $("#win-video");
  const box = $("#video-box");
  let shown: HTMLVideoElement | null = null;
  /** Video que la persona ocultó con ✕ (se vuelve a mostrar con el siguiente). */
  let closedFor = "";
  let full = false;
  // YouTube y SoundCloud: su reproductor oficial vive en esta ventana y debe quedar a la vista.
  const host = document.createElement("div");
  host.className = "embed-host";
  host.hidden = true;
  box.append(host);
  p.embed.attach(host);
  const title = win.querySelector<HTMLElement>(".wtitle")!;
  const closeBtn = $("#vid-close");

  function sync(): void {
    const e = p.engine;
    const el = e.element;
    const it = p.current?.item;
    const embed = it?.kind === "embed" && p.embed.active;
    host.hidden = !embed;
    win.classList.toggle("is-embed", !!embed);
    title.textContent = embed ? (it.e.provider === "youtube" ? "YOUTUBE" : "SOUNDCLOUD") : "VIDEO";
    closeBtn.hidden = !!embed;
    const has = e.hasVideo && it?.kind === "track";
    const key = p.current?.key ?? "";
    const visible = embed || (has && closedFor !== key);
    if (visible && shown !== el) {
      // El que estaba vuelve al contenedor oculto (puede seguir sonando en una transición).
      if (shown) document.getElementById("media-holder")?.append(shown);
      box.prepend(el);
      shown = el;
    }
    if ((!visible || embed) && shown) {
      document.getElementById("media-holder")?.append(shown);
      shown = null;
      if (full) void toggleFull(false);
    }
    if (win.hidden === visible) {
      win.hidden = !visible;
      document.body.classList.toggle("has-video", visible);
    }
  }

  async function toggleFull(on = !full): Promise<void> {
    if (on && !shown && host.hidden) return;
    full = on;
    win.classList.toggle("vfull", on);
    await setFullscreen(on);
  }

  $("#vid-close").onclick = () => {
    closedFor = p.current?.key ?? "";
    sync();
  };
  $("#vid-full").onclick = () => void toggleFull();
  // Un clic en el video: pausa o sigue (como en los reproductores de video); doble clic: pantalla completa.
  let clickTimer = 0;
  box.addEventListener("click", () => {
    clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => p.toggle(), 250);
  });
  box.addEventListener("dblclick", () => {
    clearTimeout(clickTimer);
    void toggleFull();
  });
  document.addEventListener(
    "keydown",
    (e) => {
      if (full && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        void toggleFull(false);
      }
    },
    true,
  );
  document.addEventListener("fullscreenchange", () => {
    if (full && !document.fullscreenElement && !("__TAURI_INTERNALS__" in window)) {
      full = false;
      win.classList.remove("vfull");
    }
  });
  p.embed.on("state", sync);
  // Modo persiana: el reproductor de YouTube/SoundCloud quedaría oculto, así que se pausa.
  new MutationObserver(() => {
    if (document.body.classList.contains("shade") && p.isEmbed && p.state === "playing") {
      p.pause();
      toast("YouTube y SoundCloud necesitan su ventana a la vista: se pausó");
    }
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  p.engine.on("video", sync);
  p.engine.on("route", sync);
  p.engine.on("state", sync);
  p.on("track", () => {
    if (p.current?.key !== closedFor) closedFor = "";
    sync();
  });
  sync();
}
