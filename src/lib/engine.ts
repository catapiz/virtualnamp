/**
 * Motor de audio.
 *
 * Hay dos elementos <audio>:
 * - `graphEl` pasa por Web Audio (preamplificador, ecualizador de 10 bandas, balance y analizador
 *   para el visualizador). Para radios exige que el servidor permita CORS.
 * - `plainEl` suena directo, sin Web Audio. Se usa para emisoras que no permiten CORS
 *   (si no, sonarían en silencio) y en "modo compatible".
 * Si una emisora falla por la vía con Web Audio, se reintenta sola por la vía directa.
 *
 * Modo `decode` (app de escritorio en Mac): el WebKit de macOS acelera y frena el audio que pasa de
 * un <audio> a Web Audio. Ahí las canciones se decodifican enteras y suenan con un
 * AudioBufferSourceNode (velocidad exacta, con ecualizador); las radios van por la vía directa.
 */
import { Emitter } from "./emitter";
import { DEFAULT_FX, Effects, type FxState } from "./effects";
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
/** Más allá de esto (mezclas muy largas) no se decodifica entero: ocuparía demasiada memoria. */
const MAX_DECODE_SECONDS = 25 * 60;
const MAX_DECODE_BYTES = 120 * 1024 * 1024;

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
  private fx: FxState = DEFAULT_FX;
  private effects?: Effects;
  private balance = 0;

  /** Ver comentario del archivo. */
  decode = false;
  private bufGain?: GainNode;
  private buf?: AudioBuffer;
  private bufUrl = "";
  private bufNode?: AudioBufferSourceNode;
  /** Posición (s) donde empezó a sonar el nodo actual y hora del contexto en ese momento. */
  private bufOffset = 0;
  private bufStartedAt = 0;
  private bufTimer = 0;
  /** true mientras suena una canción decodificada (en vez de un <audio>). */
  private buffered = false;

  constructor() {
    super();
    this.graphEl = this.makeEl(true);
    this.plainEl = this.makeEl(false);
    this.el = this.graphEl;
  }

  get usingGraph(): boolean {
    return (this.buffered || this.el === this.graphEl) && !!this.ctx;
  }

  get currentTime(): number {
    if (this.buffered) {
      const t = this.bufNode && this.ctx ? this.bufOffset + (this.ctx.currentTime - this.bufStartedAt) : this.bufOffset;
      return Math.max(0, Math.min(t, this.buf?.duration ?? t));
    }
    return this.el.currentTime || 0;
  }

  get duration(): number {
    if (this.buffered) return this.buf?.duration ?? 0;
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
      const bufGain = ctx.createGain();
      bufGain.gain.value = this.volume;
      bufGain.connect(preamp);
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
      const fx = new Effects(ctx);
      node.connect(fx.input);
      fx.output.connect(panner).connect(analyser).connect(ctx.destination);
      this.ctx = ctx;
      this.effects = fx;
      this.bufGain = bufGain;
      this.preamp = preamp;
      this.filters = filters;
      this.panner = panner;
      this.analyser = analyser;
      this.applyEq();
      this.applyBalance();
      fx.apply(this.fx);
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
  async load(src: string, live: boolean, direct = src, sizeHint = 0, durationHint = 0): Promise<boolean> {
    const token = ++this.token;
    this.unload();
    if (this.decode && live) {
      // Mac: las radios suenan directo (por Web Audio cambiarían de velocidad).
      this.corsBlocked.add(this.routeKey(direct));
    }
    const blocked = live && this.corsBlocked.has(this.routeKey(direct));
    if (blocked) src = direct;
    if (this.decode && !live) {
      const small = (!sizeHint || sizeHint <= MAX_DECODE_BYTES) && (!durationHint || durationHint <= MAX_DECODE_SECONDS);
      if (small && !this.compat && this.ensureGraph()) {
        this.src = src;
        this.live = false;
        this.reconnects = 0;
        this.setState("loading");
        const ok = await this.loadBuffer(src, token);
        if (ok || token !== this.token) return ok;
      }
      // Muy larga o no se pudo decodificar: suena directo, sin ecualizador.
      this.unload();
      this.src = src;
      this.live = false;
      this.el = this.plainEl;
      this.emit("route", false);
      this.setState("loading");
      const ok = await this.start(this.el, src, token);
      if (!ok && token === this.token && this.state !== "paused") this.fail("No se pudo reproducir este archivo");
      return ok;
    }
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

  // ---------------------------------------------------------------------------
  // Canciones decodificadas (modo `decode`)
  // ---------------------------------------------------------------------------

  private async loadBuffer(src: string, token: number): Promise<boolean> {
    const ctx = this.ctx!;
    try {
      if (this.bufUrl !== src || !this.buf) {
        this.buf = undefined;
        this.bufUrl = "";
        const res = await fetch(src);
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.arrayBuffer();
        if (token !== this.token) return false;
        const buf = await new Promise<AudioBuffer>((resolve, reject) => {
          // Forma con callbacks: la única que entiende el WebKit de Mac antiguos.
          const pr = ctx.decodeAudioData(data, resolve, reject);
          pr?.catch?.(reject);
        });
        if (token !== this.token) return false;
        this.buf = buf;
        this.bufUrl = src;
      }
      this.buffered = true;
      this.el = this.graphEl;
      this.emit("route", true);
      this.emit("duration", this.buf.duration);
      this.bufOffset = 0;
      return await this.startBuffer(token);
    } catch (e) {
      console.warn("No se pudo decodificar", e);
      this.buffered = false;
      return false;
    }
  }

  private async startBuffer(token: number): Promise<boolean> {
    const ctx = this.ctx!;
    if (ctx.state !== "running") await ctx.resume().catch(() => {});
    if (token !== this.token || !this.buf) return false;
    if (ctx.state !== "running") {
      this.setState("paused");
      return false;
    }
    this.stopNode();
    const node = ctx.createBufferSource();
    node.buffer = this.buf;
    node.connect(this.bufGain!);
    node.onended = () => {
      if (node !== this.bufNode) return;
      this.bufNode = undefined;
      this.bufOffset = this.buf?.duration ?? 0;
      clearInterval(this.bufTimer);
      this.setState("stopped");
      this.emit("time", this.bufOffset);
      this.emit("ended", undefined);
    };
    const at = Math.max(0, Math.min(this.bufOffset, this.buf.duration - 0.05));
    node.start(0, at);
    this.bufNode = node;
    this.bufOffset = at;
    this.bufStartedAt = ctx.currentTime;
    clearInterval(this.bufTimer);
    this.bufTimer = window.setInterval(() => this.emit("time", this.currentTime), 250);
    this.reconnects = 0;
    this.setState("playing");
    this.emit("time", at);
    return true;
  }

  /** Detiene el nodo actual sin disparar "ended". */
  private stopNode(): void {
    const n = this.bufNode;
    this.bufNode = undefined;
    clearInterval(this.bufTimer);
    if (n) {
      n.onended = null;
      try {
        n.stop();
      } catch {
        /* ya estaba detenido */
      }
      n.disconnect();
    }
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
    if (this.decode && !this.live && !this.buffered && this.el !== this.plainEl) {
      // Se pausó mientras se decodificaba: se vuelve a cargar.
      await this.load(this.src, false);
      return;
    }
    if (this.buffered && this.buf && (this.state === "paused" || this.state === "stopped")) {
      if (this.state === "stopped") this.bufOffset = 0;
      await this.startBuffer(this.token);
      return;
    }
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
    if (this.decode && !this.live && !this.buffered && this.state === "loading" && this.el !== this.plainEl) {
      this.token++;
      this.setState("paused");
      return;
    }
    if (this.buffered && (this.state === "playing" || this.state === "loading")) {
      this.bufOffset = this.currentTime;
      this.stopNode();
      this.setState("paused");
      this.emit("time", this.bufOffset);
      return;
    }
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
    if (this.buffered) {
      // Se conserva la canción decodificada para volver a darle play sin esperar.
      this.stopNode();
      this.bufOffset = 0;
    } else this.unload();
    this.setState("stopped");
    this.emit("time", 0);
  }

  /** Olvida la fuente (tras cerrar una pista). */
  clear(): void {
    this.stop();
    this.unload();
    this.buf = undefined;
    this.bufUrl = "";
    this.src = "";
  }

  seek(t: number): void {
    if (this.live || !Number.isFinite(t)) return;
    if (this.buffered && this.buf) {
      this.bufOffset = Math.max(0, Math.min(t, this.buf.duration - 0.25));
      if (this.bufNode) this.startBuffer(this.token);
      else this.emit("time", this.bufOffset);
      return;
    }
    const d = this.duration;
    this.el.currentTime = Math.max(0, d ? Math.min(t, d - 0.25) : t);
    this.emit("time", this.el.currentTime);
  }

  private unload(): void {
    this.stopNode();
    this.buffered = false;
    this.bufOffset = 0;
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
    if (this.bufGain && this.ctx) this.bufGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  setBalance(b: number): void {
    this.balance = Math.max(-1, Math.min(1, b));
    this.applyBalance();
  }

  setFx(fx: FxState): void {
    this.fx = fx;
    this.effects?.apply(fx);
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
