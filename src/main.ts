import "./styles.css";
import { helpFirstRun, showHelp } from "./ui/help";
import { mountVideo } from "./ui/videoWindow";
import { mountLyrics } from "./ui/lyricsWindow";
import { mountWave } from "./ui/waveBar";
import { mountSleep } from "./ui/sleepTimer";
import { openJump } from "./ui/jump";
import { openBigVis } from "./ui/bigVis";
import { showInfo } from "./ui/infoDialog";
import { isDesktop } from "./lib/desktop";
import { isNative, NampMedia } from "./lib/native";
import { Player } from "./lib/player";
import { $, isTouch, toast } from "./ui/dom";
import { mountEq } from "./ui/eqWindow";
import { mountFx } from "./ui/fxWindow";
import { mountMainWindow } from "./ui/mainWindow";
import { mountSettings } from "./ui/settingsView";
import { mountViews, setTabSwitcher } from "./ui/views";

const firstRun = localStorage.getItem("virtualnamp.settings.v1") === null;
const p = new Player();
if (firstRun && isTouch) p.set("showEq", false); // en el móvil el ecualizador empieza oculto

// ---------------- Tema ----------------
let vis: ReturnType<typeof mountMainWindow>;
function applyTheme(): void {
  const b = document.body;
  for (const c of [...b.classList]) if (c.startsWith("theme-") || c.startsWith("skin-")) b.classList.remove(c);
  b.classList.add(`theme-${p.settings.theme}`, `skin-${p.settings.skin}`);
  const cs = getComputedStyle(b);
  const v = (name: string) => cs.getPropertyValue(name);
  vis?.setColors(v("--lcd"), v("--lcd-dim"), v("--vis-mid"), v("--vis-top"), v("--vis-peak"));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", v("--win2").trim() || "#14161c");
}
applyTheme();

// ---------------- Pestañas ----------------
const TAB_TITLES: Record<string, string> = {
  lista: "LISTA DE REPRODUCCIÓN",
  musica: "MI MÚSICA",
  radios: "MIS RADIOS",
  buscar: "BUSCAR RADIOS",
  podcasts: "PODCASTS",
  online: "EN LÍNEA",
  ajustes: "AJUSTES",
};
let renderSettings = () => {};
let views: ReturnType<typeof mountViews>;

function showTab(tab: string): void {
  if (!TAB_TITLES[tab]) tab = "musica";
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  document.querySelectorAll<HTMLElement>("[data-panel]").forEach((el) => (el.hidden = el.dataset.panel !== tab));
  $("#panel-title").textContent = TAB_TITLES[tab];
  if (p.settings.tab !== tab) p.set("tab", tab);
  if (tab === "ajustes") renderSettings();
  views?.onTab(tab);
}
setTabSwitcher(showTab);
document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => (b.onclick = () => showTab(b.dataset.tab!)));

// ---------------- Montaje ----------------
vis = mountMainWindow(p, () => void views.openAndPlay());
applyTheme();
mountEq(p);
mountFx(p);
mountVideo(p);
mountLyrics(p);
mountWave(p);
mountSleep(p);
$("#btn-help").onclick = () => showHelp();
helpFirstRun(toast);
views = mountViews(p);
renderSettings = mountSettings(p);
p.on("toast", (m) => toast(m));
p.on("settings", applyTheme);
if (isDesktop) void import("./ui/nativeWindow").then((m) => m.mountNativeWindow(p));
showTab(p.settings.tab);

p.library
  .init()
  .then(() => {
    p.restoreLast();
    // En el teléfono se actualiza la lista de canciones al abrir (si ya se había dado permiso).
    if (isNative && p.library.list.some((t) => t.source === "native")) p.library.scanNative(p.settings.musicFolderOnly).catch(() => {});
  })
  .catch((e) => {
    console.error(e);
    toast("No se pudo abrir la base de datos local. ¿Estás en modo incógnito?", 6000);
  });

// ---------------- Teclado ----------------
document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  // Ctrl+Z (Cmd+Z en Mac): deshacer el último cambio de la lista.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z" && !t.closest("input, select, textarea, dialog, .dlg-back")) {
    e.preventDefault();
    p.undoPlaylist();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (t.closest("input, select, textarea, dialog, .dlg-back") && !(t instanceof HTMLInputElement && t.type === "range")) return;
  const k = e.key.toLowerCase();
  const map: Record<string, () => void> = {
    z: () => p.prev(),
    x: () => p.play(),
    c: () => p.toggle(),
    v: () => p.stop(),
    b: () => p.next(),
    l: () => void views.openAndPlay(),
    i: () => showInfo(p),
    f: () => openBigVis(p),
    h: () => showHelp(),
    k: () => p.set("showLyrics", !p.settings.showLyrics),
    m: () => p.addMark(),
    j: () => openJump(p),
    ",": () => p.jumpMark(-1),
    ".": () => p.jumpMark(1),
    g: () => p.set("showClock", !p.settings.showClock),
    f1: () => showHelp(),
    " ": () => p.toggle(),
    s: () => p.set("shuffle", !p.settings.shuffle),
    r: () => p.set("repeat", ({ off: "all", all: "one", one: "off" } as const)[p.settings.repeat]),
    arrowleft: () => p.seek(p.position - 5),
    arrowright: () => p.seek(p.position + 5),
    arrowup: () => p.set("volume", Math.min(1, p.settings.volume + 0.05)),
    arrowdown: () => p.set("volume", Math.max(0, p.settings.volume - 0.05)),
    "/": () => {
      showTab("musica");
      $<HTMLInputElement>("#lib-q").focus();
    },
  };
  const fn = map[k];
  if (!fn) return;
  if (t instanceof HTMLInputElement && t.type === "range" && k.startsWith("arrow")) return;
  e.preventDefault();
  fn();
});

// ---------------- Guardado al salir ----------------
document.addEventListener("visibilitychange", () => {
  if (document.hidden) p.persist();
});

// ---------------- Android: botón atrás ----------------
if (isNative) {
  document.addEventListener("nampBackButton", () => {
    const open = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (open) open.close();
    else NampMedia.minimize().catch(() => {});
  });
}

// ---------------- Instalación (PWA) ----------------
let installEvt: BeforeInstallPromptEvent | null = null;
const installBtn = $<HTMLButtonElement>("#btn-install");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e as BeforeInstallPromptEvent;
  installBtn.hidden = false;
});
installBtn.onclick = async () => {
  if (!installEvt) return;
  await installEvt.prompt();
  installEvt = null;
  installBtn.hidden = true;
};
window.addEventListener("appinstalled", () => (installBtn.hidden = true));

if (!isNative && !isDesktop && import.meta.env.PROD && "serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("Service worker", e));
  });
}
