/** Analizador de espectro y osciloscopio en la pantalla LCD. */
import type { VisMode } from "../lib/settings";

export class Visualizer {
  private ctx: CanvasRenderingContext2D;
  private freq = new Uint8Array(1024);
  private wave = new Uint8Array(2048);
  private bars: number[] = [];
  private peaks: number[] = [];
  private peakHold: number[] = [];
  private running = false;
  private color = "#3dff7f";
  private mid = "#e6e600";
  private top = "#ff3c00";
  private peak = "#c9cbd6";
  private dim = "#15703a";
  private w = 0;
  private h = 0;
  private dpr = 1;

  mode: VisMode = "barras";
  analyser?: AnalyserNode;
  /** true mientras suena audio que pasa por el analizador. */
  active = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.addEventListener("visibilitychange", () => this.kick());
  }

  setColors(color: string, dim: string, mid = "", top = "", peak = ""): void {
    this.color = color.trim() || this.color;
    this.dim = dim.trim() || this.dim;
    this.mid = mid.trim() || this.mid;
    this.top = top.trim() || this.top;
    this.peak = peak.trim() || this.peak;
    this.kick();
  }

  private resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(40, Math.round(r.width));
    this.h = Math.max(20, Math.round(r.height));
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    const n = Math.max(8, Math.floor(this.w / 6));
    this.bars = new Array(n).fill(0);
    this.peaks = new Array(n).fill(0);
    this.peakHold = new Array(n).fill(0);
    this.kick();
  }

  /** Arranca el bucle de dibujo si hace falta (se detiene solo cuando todo llega a cero). */
  kick(): void {
    if (this.running || document.hidden) {
      if (!this.running) this.drawFrame();
      return;
    }
    this.running = true;
    const loop = () => {
      const moving = this.drawFrame();
      if ((moving || this.active) && !document.hidden && this.mode !== "apagado") requestAnimationFrame(loop);
      else this.running = false;
    };
    requestAnimationFrame(loop);
  }

  private drawFrame(): boolean {
    const { ctx, w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (this.mode === "apagado") return false;
    const live = this.active && !!this.analyser;
    if (this.mode === "osciloscopio") return this.drawScope(live);
    return this.drawBars(live);
  }

  private drawBars(live: boolean): boolean {
    const { ctx, w, h } = this;
    const n = this.bars.length;
    if (live) {
      const a = this.analyser!;
      if (this.freq.length !== a.frequencyBinCount) this.freq = new Uint8Array(a.frequencyBinCount);
      a.getByteFrequencyData(this.freq);
    }
    const bins = this.freq.length;
    const sr = this.analyser?.context.sampleRate ?? 44100;
    const fMin = 40;
    const fMax = Math.min(16000, sr / 2);
    let moving = false;
    const bw = w / n;
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    // Clásico: verde abajo, amarillo y rojo en los picos.
    grad.addColorStop(0, this.color);
    grad.addColorStop(0.55, this.mid);
    grad.addColorStop(1, this.top);
    for (let i = 0; i < n; i++) {
      let v = 0;
      if (live) {
        // Bandas logarítmicas, como el oído.
        const f0 = fMin * Math.pow(fMax / fMin, i / n);
        const f1 = fMin * Math.pow(fMax / fMin, (i + 1) / n);
        const b0 = Math.max(0, Math.floor((f0 / (sr / 2)) * bins));
        const b1 = Math.max(b0 + 1, Math.min(bins, Math.ceil((f1 / (sr / 2)) * bins)));
        for (let b = b0; b < b1; b++) v = Math.max(v, this.freq[b]);
        v = Math.pow(v / 255, 1.6);
      }
      const cur = this.bars[i];
      this.bars[i] = v > cur ? v : Math.max(0, cur - 0.035);
      if (this.bars[i] >= this.peaks[i]) {
        this.peaks[i] = this.bars[i];
        this.peakHold[i] = 18;
      } else if (this.peakHold[i] > 0) this.peakHold[i]--;
      else this.peaks[i] = Math.max(0, this.peaks[i] - 0.015);
      if (this.bars[i] > 0.001 || this.peaks[i] > 0.001) moving = true;
      const x = Math.round(i * bw);
      const bh = Math.round(this.bars[i] * (h - 2));
      ctx.fillStyle = grad;
      if (bh > 0) ctx.fillRect(x, h - bh, Math.max(1, Math.round(bw) - 1), bh);
      const py = Math.round(h - this.peaks[i] * (h - 2)) - 1;
      ctx.fillStyle = this.peak;
      if (this.peaks[i] > 0.01) ctx.fillRect(x, py, Math.max(1, Math.round(bw) - 1), 1);
    }
    // Línea base tenue
    ctx.fillStyle = this.dim;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(0, h - 1, w, 1);
    ctx.globalAlpha = 1;
    return moving;
  }

  private drawScope(live: boolean): boolean {
    const { ctx, w, h } = this;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.2;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    if (live) {
      const a = this.analyser!;
      if (this.wave.length !== a.fftSize) this.wave = new Uint8Array(a.fftSize);
      a.getByteTimeDomainData(this.wave);
      const step = this.wave.length / w;
      for (let x = 0; x < w; x++) {
        const v = this.wave[Math.floor(x * step)] / 255;
        const y = v * (h - 2) + 1;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    } else {
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    return false;
  }
}
