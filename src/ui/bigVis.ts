/**
 * Visualizador grande a pantalla completa, con efectos propios: ondas, túnel, fuego y estrellas.
 * Cada cuadro se dibuja sobre el anterior (un poco agrandado, girado o desplazado y más oscuro),
 * lo que deja estelas. Si no hay audio que analizar (pausa o radio sin permiso) se anima solo.
 */
import { isDesktop } from "../lib/desktop";
import type { Player } from "../lib/player";
import { BIG_VIS, type BigVisMode } from "../lib/settings";
import { $, esc } from "./dom";

const NAMES: Record<BigVisMode, string> = { ondas: "Ondas", tunel: "Túnel", fuego: "Fuego", estrellas: "Estrellas" };

interface Star {
  x: number;
  y: number;
  z: number;
}

let openNow: (() => void) | null = null;

export function openBigVis(p: Player): void {
  if (openNow) return openNow();
  const box = document.createElement("div");
  box.className = "bigvis";
  box.innerHTML = `<canvas></canvas>
    <div class="bv-bar">
      <button data-b="prev" title="Efecto anterior (←)">◀</button>
      <span class="bv-mode"></span>
      <button data-b="next" title="Efecto siguiente (→)">▶</button>
      <span class="bv-sp"></span>
      <button data-b="close" title="Salir (Esc)">✕</button>
    </div>
    <div class="bv-title"></div>`;
  document.body.append(box);
  const canvas = $<HTMLCanvasElement>("canvas", box);
  const g = canvas.getContext("2d")!;
  // Segundo lienzo para copiar el cuadro anterior (estelas).
  const back = document.createElement("canvas");
  const bg = back.getContext("2d")!;
  const title = $(".bv-title", box);
  const modeLbl = $(".bv-mode", box);

  let mode: BigVisMode = p.settings.bigVis;
  let w = 0;
  let h = 0;
  const freq = new Uint8Array(1024);
  const wave = new Uint8Array(2048);
  let t0 = performance.now();
  let raf = 0;
  let hue = Math.random() * 360;
  let beat = 0;
  let avgBass = 0;
  const stars: Star[] = [];

  function size(): void {
    // Media resolución: se ve suave y cuesta poco aun en equipos modestos.
    const scale = Math.min(1, 960 / Math.max(1, innerWidth));
    w = Math.max(160, Math.round(innerWidth * scale));
    h = Math.max(120, Math.round(innerHeight * scale));
    canvas.width = back.width = w;
    canvas.height = back.height = h;
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
  }

  function setMode(m: BigVisMode): void {
    mode = m;
    p.set("bigVis", m);
    modeLbl.textContent = NAMES[m];
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    showBar();
  }

  /** Lee el audio; sin audio, inventa una señal tranquila para que siga moviéndose. */
  function sample(now: number): { bass: number; mid: number; high: number; level: number; live: boolean } {
    const a = p.engine.analyser;
    const live = !!a && p.engine.state === "playing" && p.engine.usingGraph;
    if (live) {
      a!.getByteFrequencyData(freq);
      a!.getByteTimeDomainData(wave);
    } else {
      const s = now / 1000;
      for (let i = 0; i < freq.length; i++) freq[i] = Math.max(0, 90 + 60 * Math.sin(s * 1.3 + i * 0.05) * Math.exp(-i / 300));
      for (let i = 0; i < wave.length; i++) wave[i] = 128 + 40 * Math.sin(s * 2 + i * 0.02) * Math.sin(s * 0.7 + i * 0.004);
    }
    const band = (a0: number, a1: number) => {
      let s = 0;
      for (let i = a0; i < a1; i++) s += freq[i];
      return s / (a1 - a0) / 255;
    };
    const bass = band(1, 12);
    const mid = band(12, 120);
    const high = band(120, 500);
    return { bass, mid, high, level: (bass + mid + high) / 3, live };
  }

  /** Copia el cuadro anterior transformado y oscurecido. */
  function feedback(zoom: number, rot: number, dx: number, dy: number, fade: number): void {
    bg.clearRect(0, 0, w, h);
    bg.drawImage(canvas, 0, 0);
    g.fillStyle = `rgba(0,0,0,${fade})`;
    g.fillRect(0, 0, w, h);
    g.save();
    g.globalAlpha = 1 - fade;
    g.translate(w / 2 + dx, h / 2 + dy);
    g.rotate(rot);
    g.scale(zoom, zoom);
    g.drawImage(back, -w / 2, -h / 2);
    g.restore();
    g.fillStyle = `rgba(0,0,0,${fade * 0.6})`;
    g.fillRect(0, 0, w, h);
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - t0) / 1000);
    t0 = now;
    const s = sample(now);
    avgBass = avgBass * 0.95 + s.bass * 0.05;
    const hit = s.bass > avgBass * 1.25 && s.bass > 0.35;
    beat = hit ? 1 : Math.max(0, beat - dt * 3);
    hue = (hue + dt * (12 + s.level * 60) + (hit ? 25 : 0)) % 360;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h);

    if (mode === "ondas") {
      feedback(1.02 + s.bass * 0.03, 0.004 + s.mid * 0.01, 0, 0, 0.08);
      g.lineWidth = 1.5 + beat * 3;
      g.globalCompositeOperation = "lighter";
      for (let k = 0; k < 2; k++) {
        g.strokeStyle = `hsl(${(hue + k * 160) % 360} 95% ${55 + beat * 20}%)`;
        g.beginPath();
        const n = 256;
        for (let i = 0; i <= n; i++) {
          const v = (wave[(i * 7 + k * 300) % wave.length] - 128) / 128;
          const ang = (i / n) * Math.PI * 2;
          const r = R * (0.18 + k * 0.08 + s.bass * 0.08) + v * R * 0.12;
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      }
      g.globalCompositeOperation = "source-over";
    } else if (mode === "tunel") {
      feedback(1.06 + s.bass * 0.06, 0.012 + s.high * 0.02, Math.sin(now / 1700) * 0.6, Math.cos(now / 2100) * 0.6, 0.06);
      const sides = 6;
      const r = R * (0.08 + s.bass * 0.05 + beat * 0.03);
      g.strokeStyle = `hsl(${hue} 100% ${50 + beat * 25}%)`;
      g.lineWidth = 2 + s.mid * 4;
      g.beginPath();
      for (let i = 0; i <= sides; i++) {
        const ang = (i / sides) * Math.PI * 2 + now / 2500;
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
      // Puntos que salen del centro con los agudos
      g.fillStyle = `hsl(${(hue + 180) % 360} 100% 70%)`;
      for (let i = 0; i < 12; i++) {
        const v = freq[40 + i * 20] / 255;
        if (v < 0.3) continue;
        const ang = (i / 12) * Math.PI * 2 - now / 1800;
        g.fillRect(cx + Math.cos(ang) * r * 1.6 - 1.5, cy + Math.sin(ang) * r * 1.6 - 1.5, 3 * v + 1, 3 * v + 1);
      }
    } else if (mode === "fuego") {
      // El cuadro anterior sube y se apaga: llamas.
      bg.clearRect(0, 0, w, h);
      bg.drawImage(canvas, 0, 0);
      g.fillStyle = "rgba(0,0,0,0.11)";
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.9;
      g.drawImage(back, -1.5, -3 - s.level * 3, w + 3, h + 1);
      g.globalAlpha = 1;
      const n = 64;
      const bw = w / n;
      // Colores de fuego (rojo a amarillo); el tono se mueve poco.
      const fh = 8 + 14 * Math.sin(hue / 57);
      for (let i = 0; i < n; i++) {
        // Bandas repartidas de forma simétrica desde el centro: graves al medio, agudos a los lados.
        const j = Math.abs(i - (n - 1) / 2) / (n / 2);
        const bin = Math.floor(2 + Math.pow(j, 1.8) * 300);
        const flicker = 0.06 + 0.05 * Math.sin(now / 90 + i * 1.7) * Math.sin(now / 210 + i);
        const v = Math.min(1, freq[bin] / 255 + flicker + beat * 0.15);
        const bh = v * v * h * 0.5;
        const grad = g.createLinearGradient(0, h, 0, h - bh);
        grad.addColorStop(0, `hsl(${fh + 30} 100% 62%)`);
        grad.addColorStop(0.5, `hsl(${fh + 8} 100% 50% / 0.8)`);
        grad.addColorStop(1, `hsl(${fh} 100% 40% / 0)`);
        g.fillStyle = grad;
        g.fillRect(i * bw, h - bh, bw - 1, bh);
      }
    } else {
      // Estrellas: viaje a una velocidad que depende de la música.
      g.fillStyle = `rgba(0,0,0,${0.35 - s.level * 0.2})`;
      g.fillRect(0, 0, w, h);
      while (stars.length < 420) stars.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() });
      const speed = (0.12 + s.level * 0.9 + beat * 0.8) * dt;
      for (const st of stars) {
        const pz = st.z;
        st.z -= speed;
        if (st.z <= 0.02) {
          st.x = Math.random() * 2 - 1;
          st.y = Math.random() * 2 - 1;
          st.z = 1;
          continue;
        }
        const x = cx + (st.x / st.z) * cx;
        const y = cy + (st.y / st.z) * cy;
        const px = cx + (st.x / pz) * cx;
        const py = cy + (st.y / pz) * cy;
        if (x < 0 || x > w || y < 0 || y > h) {
          st.z = 1;
          continue;
        }
        const b = 1 - st.z;
        g.strokeStyle = `hsl(${(hue + st.x * 90) % 360} 90% ${40 + b * 55}%)`;
        g.lineWidth = 0.5 + b * 2.5;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
      }
    }
    box.classList.toggle("idle", !s.live);
  }

  // Barra de controles: se esconde sola si no se mueve el ratón.
  let barTimer = 0;
  function showBar(): void {
    box.classList.add("bar-on");
    clearTimeout(barTimer);
    barTimer = window.setTimeout(() => box.classList.remove("bar-on"), 2200);
  }
  const renderTitle = () => {
    const i = p.info;
    title.innerHTML = i ? `<b>${esc(i.title)}</b>${esc(i.artist || "")}` : "";
    title.classList.remove("show");
    void title.offsetWidth;
    title.classList.add("show");
  };
  const step = (d: number) => setMode(BIG_VIS[(BIG_VIS.indexOf(mode) + d + BIG_VIS.length) % BIG_VIS.length]);

  box.addEventListener("mousemove", showBar);
  box.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-b]")?.dataset.b;
    if (b === "prev") step(-1);
    else if (b === "next") step(1);
    else if (b === "close") close();
    else if (e.target === canvas) step(1);
  });
  box.addEventListener("dblclick", (e) => e.target === canvas && close());
  const key = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === "escape" || k === "f") close();
    else if (k === "arrowright") step(1);
    else if (k === "arrowleft") step(-1);
    else if (k >= "1" && k <= String(BIG_VIS.length)) setMode(BIG_VIS[Number(k) - 1]);
    else if (k === " ") p.toggle();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener("keydown", key, true);
  const offTrack = p.on("track", renderTitle);
  addEventListener("resize", size);

  async function fullscreen(on: boolean): Promise<void> {
    try {
      if (isDesktop) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().setFullscreen(on);
      } else if (on) await document.documentElement.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* sin pantalla completa: se ve en la ventana */
    }
  }
  const onFs = () => {
    if (!isDesktop && !document.fullscreenElement && openNow) close();
  };

  function close(): void {
    if (!openNow) return;
    openNow = null;
    cancelAnimationFrame(raf);
    document.removeEventListener("keydown", key, true);
    document.removeEventListener("fullscreenchange", onFs);
    removeEventListener("resize", size);
    offTrack?.();
    clearTimeout(barTimer);
    box.remove();
    void fullscreen(false);
  }
  openNow = close;

  size();
  setMode(mode);
  renderTitle();
  void fullscreen(true).then(() => setTimeout(() => document.addEventListener("fullscreenchange", onFs), 300));
  raf = requestAnimationFrame(frame);
}
