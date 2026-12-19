/**
 * Motor de audio.
 *
 * Hay dos elementos <audio>:
 * - `graphEl` pasa por Web Audio (preamplificador, ecualizador de 10 bandas, balance y analizador
 *   para el visualizador). Para radios exige que el servidor permita CORS.
 * - `plainEl` suena directo, sin Web Audio. Se usa para emisoras que no permiten CORS
 *   (si no, sonarían en silencio) y en "modo compatible".
 * Si una emisora falla por la vía con Web Audio, se reintenta sola por la vía directa.
 */
import { Emitter } from "./emitter";
import { EQ_BANDS, type EqState } from "./eq";

export type EngineState = "stopped" | "loading" | "playing" | "paused" | "error";

type Events = {
  state: EngineState;
  time: number;
  duration: number;
  ended: void;
  error: string;
  route: boolean; // true = con Web Audio (ecualizador y visualizador disponibles)
};

const RECONNECT_TRIES = 3;

export class AudioEngine extends Emitter<Events> {
  readonly graphEl: HTMLAudioElement;
  readonly plainEl: HTMLAudioElement;
  private el: HTMLAudioElement;
  private ctx?: AudioContext;
  private preamp?: GainNode;
  private filters: BiquadFilterNode[] = [];
  private panner?: StereoPannerNode;
  analyser?: AnalyserNode;

  state: EngineState = "stopped";
  live = false;
  src = "";
  /** Nunca usar Web Audio (para equipos donde da problemas en segundo plano). */
  compat = false;
  private corsBlocked = new Set<string>();
  private token = 0;
  private reconnects = 0;
  private volume = 0.8;
  private eq?: EqState;
  private balance = 0;

  constructor() {
    super();
    this.graphEl = this.makeEl(true);
    this.plainEl = this.makeEl(false);
    this.el = this.graphEl;
  }

  get usingGraph(): boolean {
    return this.el === this.graphEl && !!this.ctx;
  }

  get currentTime(): number {
    return this.el.currentTime || 0;
  }

  get duration(): number {
    const d = this.el.duration;
    return Number.isFinite(d) ? d : 0;
  }

  get element(): HTMLAudioElement {
    return this.el;
  }

  private makeEl(cors: boolean): HTMLAudioElement {
    const el = new Audio();
    el.preload = "auto";
    if (cors) el.crossOrigin = "anonymous";
    el.volume = this.volume ?? 0.8;
    el.addEventListener("timeupdate", () => el === this.el && this.emit("time", el.currentTime));
    el.addEventListener("durationchange", () => el === this.el && this.emit("duration", this.duration));
    el.addEventListener("playing", () => {
      if (el !== this.el) return;
      this.reconnects = 0;
      this.setState("playing");
    });
    el.addEventListener("waiting", () => el === this.el && this.state === "playing" && this.setState("loading"));
    el.addEventListener("pause", () => {
      if (el === this.el && this.state === "playing" && !el.ended) this.setState("paused");
    });
    el.addEventListener("ended", () => {
      if (el !== this.el) return;
      if (this.live) this.tryReconnect();
      else {
        this.setState("stopped");
        this.emit("ended", undefined);
      }
    });
    el.addEventListener("error", () => {
      // Errores a mitad de reproducción (p. ej. se cayó la conexión de la radio).
      if (el !== this.el || this.state === "loading" || this.state === "stopped") return;
      if (this.live) this.tryReconnect();
      else this.fail("No se pudo leer el archivo");
    });
    return el;
  }

  private setState(s: EngineState): void {
    if (this.state === s) return;
    this.state = s;
    this.emit("state", s);
  }

  private fail(msg: string): void {
    this.setState("error");
    this.emit("error", msg);
  }

  /** Crea el grafo de Web Audio la primera vez (debe ocurrir tras un toque/clic del usuario). */
  private ensureGraph(): boolean {
    if (this.ctx) return true;
    if (this.compat) return false;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;
    try {
      const ctx = new AC({ latencyHint: "playback" });
      const source = ctx.createMediaElementSource(this.graphEl);
      const preamp = ctx.createGain();
      const filters = EQ_BANDS.map((f, i) => {
        const b = ctx.createBiquadFilter();
        b.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
        b.frequency.value = f;
        b.Q.value = 1.25;
        return b;
      });
      const panner = ctx.createStereoPanner();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;
      let node: AudioNode = source.connect(preamp);
      for (const f of filters) node = node.connect(f);
      node.connect(panner).connect(analyser).connect(ctx.destination);
      this.ctx = ctx;
      this.preamp = preamp;
      this.filters = filters;
      this.panner = panner;
      this.analyser = analyser;
      this.applyEq();
      this.applyBalance();
      return true;
    } catch {
      return false;
    }
  }

  private routeKey(src: string): string {
    try {
      return new URL(src).host;
    } catch {
      return src;
    }
  }

  /** Carga y reproduce. `live` = radio (sin duración, se reconecta si se cae). */
  /**
   * `direct` es la dirección original de una radio cuando `src` pasa por un intermediario (app de
   * escritorio): si el intermediario falla, se intenta directo sin Web Audio.
   */
  async load(src: string, live: boolean, direct = src): Promise<boolean> {
    const token = ++this.token;
    this.unload();
    const blocked = live && this.corsBlocked.has(this.routeKey(direct));
    if (blocked) src = direct;
    this.src = src;
    this.live = live;
    this.reconnects = 0;
    this.setState("loading");
    const wantGraph = !this.compat && !blocked;
    const graph = wantGraph && this.ensureGraph();
    this.el = graph ? this.graphEl : this.plainEl;
    this.emit("route", this.usingGraph);
    const ok = await this.start(this.el, src, token);
    if (ok || token !== this.token) return ok;
    if (live && this.el === this.graphEl) {
      // Probablemente la emisora no permite CORS: se intenta sin Web Audio.
      this.corsBlocked.add(this.routeKey(direct));
      this.unload();
      this.src = direct;
      this.el = this.plainEl;
      this.emit("route", false);
      this.setState("loading");
      const ok2 = await this.start(this.el, direct, token);
      if (ok2 || token !== this.token) return ok2;
    }
    if (token === this.token && this.state !== "paused") {
      this.fail(live ? "No se pudo conectar con la emisora" : "No se pudo reproducir este archivo");
    }
    return false;
  }

  private async start(el: HTMLAudioElement, src: string, token: number): Promise<boolean> {
    el.src = src;
    el.volume = this.volume;
    try {
      if (this.ctx && el === this.graphEl && this.ctx.state !== "running") await this.ctx.resume().catch(() => {});
      await el.play();
      return token === this.token;
    } catch (e) {
      if (token !== this.token) return false;
      const name = (e as DOMException)?.name;
      if (name === "NotAllowedError") {
        // El navegador exige un toque antes de sonar: queda en pausa, listo.
        this.setState("paused");
        return false;
      }
      if (name === "AbortError") return false;
      return false;
    }
  }

  private tryReconnect(): void {
    if (this.reconnects >= RECONNECT_TRIES) {
      this.fail("Se perdió la conexión con la emisora");
      return;
    }
    this.reconnects++;
    const token = ++this.token;
    const src = this.src;
    const el = this.el;
    this.setState("loading");
    setTimeout(() => {
      if (token !== this.token) return;
      el.src = src;
      el.play().catch(() => token === this.token && this.tryReconnect());
    }, 1500 * this.reconnects);
  }

  async play(): Promise<void> {
    if (!this.src) return;
    if (this.state === "error" || this.state === "stopped") {
      await this.load(this.src, this.live);
      return;
    }
    if (this.ctx && this.el === this.graphEl && this.ctx.state !== "running") await this.ctx.resume().catch(() => {});
    if (this.live && this.state === "paused") {
      // Al reanudar una radio se vuelve al directo, no a lo que quedó en el búfer.
      await this.load(this.src, true);
      return;
    }
    try {
      await this.el.play();
    } catch {
      /* el estado lo informan los eventos */
    }
  }

  pause(): void {
    if (this.state === "playing" || this.state === "loading") {
      this.el.pause();
      this.setState("paused");
      if (this.live) {
        // Corta la descarga del stream mientras está en pausa.
        this.token++;
        this.unload();
        this.setState("paused");
      }
    }
  }

  stop(): void {
    this.token++;
    this.unload();
    this.setState("stopped");
    this.emit("time", 0);
  }

  /** Olvida la fuente (tras cerrar una pista). */
  clear(): void {
    this.stop();
    this.src = "";
  }

  seek(t: number): void {
    if (this.live || !Number.isFinite(t)) return;
    const d = this.duration;
    this.el.currentTime = Math.max(0, d ? Math.min(t, d - 0.25) : t);
    this.emit("time", this.el.currentTime);
  }

  private unload(): void {
    for (const el of [this.graphEl, this.plainEl]) {
      el.pause();
      if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        el.load();
      }
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.graphEl.volume = this.volume;
    this.plainEl.volume = this.volume;
  }

  setBalance(b: number): void {
    this.balance = Math.max(-1, Math.min(1, b));
    this.applyBalance();
  }

  setEq(eq: EqState): void {
    this.eq = { ...eq, bands: [...eq.bands] };
    this.applyEq();
  }

  private applyBalance(): void {
    if (this.panner && this.ctx) this.panner.pan.setTargetAtTime(this.balance, this.ctx.currentTime, 0.02);
  }

  private applyEq(): void {
    if (!this.ctx || !this.preamp || !this.eq) return;
    const on = this.eq.enabled;
    const t = this.ctx.currentTime;
    this.preamp.gain.setTargetAtTime(on ? Math.pow(10, this.eq.preamp / 20) : 1, t, 0.03);
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(on ? this.eq!.bands[i] : 0, t, 0.03));
  }

  /** Curva de respuesta del ecualizador en dB para dibujarla (o null si no hay Web Audio). */
  response(freqs: Float32Array): Float32Array | null {
    if (!this.filters.length) return null;
    const total = new Float32Array(freqs.length);
    const mag = new Float32Array(freqs.length);
    const phase = new Float32Array(freqs.length);
    for (const f of this.filters) {
      f.getFrequencyResponse(freqs as Float32Array<ArrayBuffer>, mag as Float32Array<ArrayBuffer>, phase as Float32Array<ArrayBuffer>);
      for (let i = 0; i < freqs.length; i++) total[i] += 20 * Math.log10(mag[i] || 1e-6);
    }
    return total;
  }
}
