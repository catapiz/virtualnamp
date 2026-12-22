/** Pantalla completa: la ventana de la app de escritorio, o el navegador en la versión web. */
import { isDesktop } from "../lib/desktop";

export async function setFullscreen(on: boolean): Promise<void> {
  try {
    if (isDesktop) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setFullscreen(on);
    } else if (on) await document.documentElement.requestFullscreen?.();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* sin pantalla completa: se ve dentro de la ventana */
  }
}
