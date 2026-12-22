/**
 * App de escritorio: la piel es la ventana. Sin marco del sistema, se arrastra por las barras de
 * título y tiene sus propios botones. Además:
 * - LISTA reduce la ventana a solo el reproductor (y el ecualizador y los efectos, si se ven).
 * - Modo persiana (doble clic en la barra de título o botón ▴): solo una barra delgada.
 * - Siempre visible y tamaño (normal, 1,5× o doble).
 * - Ícono en la barra de menú (Mac) o bandeja del sistema (Windows y Linux) con los controles.
 */
import { invoke } from "@tauri-apps/api/core";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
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
  for (const id of ["#win-btns", "#t-pl", "#w-grip"]) $(id).hidden = false;
  document.querySelectorAll<HTMLElement>(".desk-only").forEach((e) => (e.hidden = false));

  // Menú contextual del navegador ("Recargar", "Inspeccionar"…) fuera de los campos de texto.
  document.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element).closest("input, textarea")) e.preventDefault();
  });

  // Arrastrar la ventana desde cualquier barra de título; doble clic en la del reproductor: persiana.
  let lastDown = 0;
  document.querySelectorAll<HTMLElement>(".titlebar").forEach((tb) =>
    tb.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || (e.target as Element).closest("button, input, select")) return;
      e.preventDefault();
      const now = Date.now();
      if (tb.closest("#win-main") && now - lastDown < 350) {
        lastDown = 0;
        p.set("shade", !p.settings.shade);
        return;
      }
      lastDown = now;
      void w.startDragging().catch(() => {});
    }),
  );
  $("#w-min").onclick = () => void w.minimize().catch(() => {});
  $("#w-close").onclick = () => void w.close().catch(() => {});
  $("#w-shade").onclick = () => p.set("shade", !p.settings.shade);

  // ---------------- Tamaño ----------------
  // Con el panel se guarda el tamaño que elija la persona (en px de la interfaz, sin zoom); sin él
  // o en persiana, la ventana se ajusta a lo que se ve.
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
  let applied = "";
  let busy = Promise.resolve();
  const zoom = () => p.settings.zoom;
  const compact = () => p.settings.shade || !p.settings.showPanel;

  function apply(force = false): void {
    const shade = p.settings.shade;
    const show = p.settings.showPanel && !shade;
    body.classList.toggle("shade", shade);
    body.classList.toggle("panel-hidden", !show);
    $("#t-pl").classList.toggle("on", p.settings.showPanel);
    $("#w-shade").textContent = shade ? "▾" : "▴";
    const key = `${shade}|${show}|${zoom()}`;
    const changed = force || applied !== key;
    applied = key;
    const z = zoom();
    busy = busy.then(async () => {
      try {
        if (show) {
          await w.setMaxSize(null);
          // Con tamaño grande o doble la ventana no debe pasar del alto de la pantalla.
          const top = Math.max(300, (window.screen?.availHeight || 900) - 40);
          await w.setMinSize(new LogicalSize(MIN_W * z, Math.min(MIN_H * z, top)));
          if (changed) await w.setSize(new LogicalSize(Math.max(saved.w, MIN_W) * z, Math.min(saved.h * z, top)));
        } else {
          const h = Math.ceil(left.getBoundingClientRect().height);
          const width = Math.max(window.innerWidth, MIN_W);
          await w.setMinSize(new LogicalSize(MIN_W * z, h * z));
          await w.setMaxSize(new LogicalSize(10000, h * z));
          await w.setSize(new LogicalSize(width * z, h * z));
        }
      } catch (e) {
        console.warn("No se pudo ajustar la ventana", e);
      }
    });
  }

  async function applyZoom(): Promise<void> {
    try {
      await getCurrentWebview().setZoom(zoom());
    } catch (e) {
      console.warn("Sin zoom", e);
    }
    apply(true);
  }

  async function applyOnTop(): Promise<void> {
    await w.setAlwaysOnTop(p.settings.onTop).catch(() => {});
  }

  $("#t-pl").onclick = () => {
    if (p.settings.shade) p.set("shade", false);
    p.set("showPanel", !p.settings.showPanel);
  };
  let lastZoom = zoom();
  let lastTop = p.settings.onTop;
  p.on("settings", () => {
    if (zoom() !== lastZoom) {
      lastZoom = zoom();
      void applyZoom();
      return;
    }
    if (p.settings.onTop !== lastTop) {
      lastTop = p.settings.onTop;
      void applyOnTop();
    }
    const key = `${p.settings.shade}|${p.settings.showPanel && !p.settings.shade}|${zoom()}`;
    if (key !== applied) apply();
  });
  // Ventana ajustada: sigue la altura de lo que se ve (al mostrar u ocultar ecualizador o efectos).
  let lastH = 0;
  new ResizeObserver(() => {
    const h = Math.ceil(left.getBoundingClientRect().height);
    if (compact() && h && h !== lastH) {
      lastH = h;
      apply(true);
    }
  }).observe(left);

  let saveTimer = 0;
  window.addEventListener("resize", () => {
    if (compact()) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      if (compact() || window.innerHeight < MIN_H) return;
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
    const z = zoom();
    const ow = window.innerWidth * z;
    const oh = window.innerHeight * z;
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
        const nw = Math.max(MIN_W * z, ow + (ev.screenX - sx) * z);
        const nh = Math.max(MIN_H * z, oh + (ev.screenY - sy) * z);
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

  // ---------------- Barra de menú / bandeja ----------------
  // Bandeja y teclas globales (multimedia y Ctrl+Alt+flechas/espacio).
  void listen<string>("tray", (e) => {
    const a = e.payload;
    if (["toggle", "next", "prev", "stop", "volup", "voldown"].includes(a)) p.remote(a as "toggle");
  }).catch(() => {});
  let keysOn: boolean | null = null;
  const syncKeys = () => {
    if (keysOn === p.settings.globalKeys) return;
    keysOn = p.settings.globalKeys;
    void invoke<number>("global_keys", { on: keysOn }).catch(() => {});
  };
  p.on("settings", syncKeys);
  syncKeys();
  let lastNow = "";
  const sendNow = () => {
    const i = p.info;
    const icon = { playing: "▶", paused: "❚❚", loading: "…", stopped: "■", error: "!" }[p.engine.state] ?? "";
    const text = i ? `${icon} ${i.artist && !i.live ? `${i.artist} - ` : ""}${i.title}` : "VirtualNamp";
    if (text === lastNow) return;
    lastNow = text;
    void invoke("tray_now", { text }).catch(() => {});
  };
  p.on("track", sendNow);
  p.on("state", sendNow);
  sendNow();

  if (zoom() !== 1) void applyZoom();
  else apply();
  if (p.settings.onTop) void applyOnTop();
}
