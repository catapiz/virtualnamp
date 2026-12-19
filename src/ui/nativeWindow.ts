/**
 * App de escritorio: la piel es la ventana. Sin marco del sistema, se arrastra por las barras de
 * título, tiene sus propios botones de minimizar y cerrar, y el botón LISTA la reduce a solo el
 * reproductor (y el ecualizador), como los reproductores clásicos.
 */
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Player } from "../lib/player";
import { $ } from "./dom";

const SIZE_KEY = "virtualnamp.window.v1";
const MIN_W = 430;
const MIN_H = 520;
const DEFAULT = { w: 470, h: 820 };

export function mountNativeWindow(p: Player): void {
  const w = getCurrentWindow();
  const body = document.body;
  body.classList.add("native");
  $("#win-btns").hidden = false;
  $("#t-pl").hidden = false;
  $("#w-grip").hidden = false;

  // Menú contextual del navegador ("Recargar", "Inspeccionar"…) fuera de los campos de texto.
  document.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element).closest("input, textarea")) e.preventDefault();
  });

  // Arrastrar la ventana desde cualquier barra de título.
  document.querySelectorAll<HTMLElement>(".titlebar").forEach((tb) =>
    tb.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || (e.target as Element).closest("button, input, select")) return;
      e.preventDefault();
      void w.startDragging().catch(() => {});
    }),
  );
  $("#w-min").onclick = () => void w.minimize().catch(() => {});
  $("#w-close").onclick = () => void w.close().catch(() => {});

  // Tamaño: con el panel se guarda el que elija la persona; sin él, la ventana se ajusta al reproductor.
  const saved = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
      if (v && v.w >= MIN_W && v.h >= MIN_H) return { w: Math.round(v.w), h: Math.round(v.h) };
    } catch {
      /* valor dañado */
    }
    return { ...DEFAULT };
  })();
  const left = document.querySelector<HTMLElement>(".col-left")!;
  let applied: boolean | undefined;
  let busy = Promise.resolve();

  function compactHeight(): number {
    return Math.ceil(left.getBoundingClientRect().height);
  }

  function apply(): void {
    const show = p.settings.showPanel;
    body.classList.toggle("panel-hidden", !show);
    $("#t-pl").classList.toggle("on", show);
    const changed = applied !== show;
    applied = show;
    busy = busy.then(async () => {
      try {
        if (show) {
          await w.setMaxSize(null);
          await w.setMinSize(new LogicalSize(MIN_W, MIN_H));
          if (changed) await w.setSize(new LogicalSize(Math.max(saved.w, MIN_W), saved.h));
        } else {
          const h = compactHeight();
          const width = Math.max(window.innerWidth, MIN_W);
          await w.setMinSize(new LogicalSize(MIN_W, h));
          await w.setMaxSize(new LogicalSize(10000, h));
          await w.setSize(new LogicalSize(width, h));
        }
      } catch (e) {
        console.warn("No se pudo ajustar la ventana", e);
      }
    });
  }

  $("#t-pl").onclick = () => p.set("showPanel", !p.settings.showPanel);
  p.on("settings", () => {
    if (applied !== p.settings.showPanel) apply();
  });
  // Sin panel, la ventana sigue la altura del reproductor (al mostrar u ocultar el ecualizador).
  let lastH = 0;
  new ResizeObserver(() => {
    const h = compactHeight();
    if (!p.settings.showPanel && h && h !== lastH) {
      lastH = h;
      apply();
    }
  }).observe(left);

  let saveTimer = 0;
  window.addEventListener("resize", () => {
    if (!p.settings.showPanel) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      if (!p.settings.showPanel || window.innerHeight < MIN_H) return;
      saved.w = window.innerWidth;
      saved.h = window.innerHeight;
      localStorage.setItem(SIZE_KEY, JSON.stringify(saved));
    }, 300);
  });

  // Asa de la esquina: redimensiona con el sistema y, donde no se puede (Mac), a mano.
  const grip = $("#w-grip");
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sx = e.screenX;
    const sy = e.screenY;
    const ow = window.innerWidth;
    const oh = window.innerHeight;
    let manual = false;
    w.startResizeDragging("SouthEast").catch(() => {
      manual = true;
    });
    grip.setPointerCapture(e.pointerId);
    let raf = 0;
    const move = (ev: PointerEvent) => {
      if (!manual) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const nw = Math.max(MIN_W, ow + ev.screenX - sx);
        const nh = Math.max(MIN_H, oh + ev.screenY - sy);
        void w.setSize(new LogicalSize(nw, nh)).catch(() => {});
      });
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });

  apply();
}
