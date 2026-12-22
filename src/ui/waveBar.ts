/**
 * Franja con la forma de onda de la pista sobre la barra de avance: lo ya escuchado se ve
 * encendido; los marcadores son líneas verticales. Clic o arrastre: ir a ese momento.
 */
import type { Player } from "../lib/player";
import { $ } from "./dom";

export function mountWave(p: Player): void {
  const cv = $<HTMLCanvasElement>("#wave");
  const g = cv.getContext("2d");
  let lastW = 0;

  function colors(): { on: string; off: string; mark: string } {
    const cs = getComputedStyle(document.body);
    const lcd = cs.getPropertyValue("--lcd").trim() || "#3dff7f";
    const dim = cs.getPropertyValue("--lcd-dim").trim() || "#15703a";
    return { on: lcd, off: dim, mark: "#ffd34d" };
  }

  function draw(): void {
    const w = p.wave;
    const show = !!w && p.settings.showWave && p.current?.item.kind === "track";
    cv.hidden = !show;
    if (!show || !g || !w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(100, Math.round(cv.clientWidth * dpr));
    const H = Math.round(26 * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const d = p.engine.duration || p.info?.duration || 0;
    const t = p.engine.currentTime;
    const played = d > 0 ? t / d : 0;
    const c = colors();
    g.clearRect(0, 0, W, H);
    const n = w.length;
    const bw = W / n;
    const mid = H / 2;
    for (let i = 0; i < n; i++) {
      const h = Math.max(1, (w[i] / 255) * (H - 2));
      g.fillStyle = i / n < played ? c.on : c.off;
      g.fillRect(i * bw, mid - h / 2, Math.max(1, bw - (bw > 2 ? 0.6 : 0)), h);
    }
    if (d > 0) {
      g.fillStyle = c.mark;
      for (const m of p.marksFor()) g.fillRect(Math.round((m / d) * W) - dpr / 2, 0, Math.max(1, dpr), H);
      // Cabezal
      g.fillStyle = "#fff";
      g.fillRect(Math.round(played * W), 0, Math.max(1, dpr), H);
    }
    lastW = played;
  }

  function seekAt(e: PointerEvent): void {
    const d = p.engine.duration;
    if (!(d > 0)) return;
    const r = cv.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    p.seek(x * d);
    draw();
  }
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    seekAt(e);
  });
  cv.addEventListener("pointermove", (e) => {
    if (cv.hasPointerCapture(e.pointerId)) seekAt(e);
  });

  p.on("wave", draw);
  p.on("marks", draw);
  p.on("settings", draw);
  p.on("track", draw);
  p.on("time", () => {
    const d = p.engine.duration;
    // Se redibuja solo cuando el avance cambia lo suficiente como para notarse.
    if (d > 0 && Math.abs(p.engine.currentTime / d - lastW) * cv.width >= 1) draw();
  });
  window.addEventListener("resize", draw);
  draw();
}
