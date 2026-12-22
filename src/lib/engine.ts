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
 * Para la transición suave entre canciones hay dos elementos con Web Audio que se turnan: el que
 * sale baja de volumen mientras el nuevo sube. Cada uno tiene su ganancia de transición y su
 * ganancia de nivel (para igualar el volumen entre canciones).
 *
 * Modo `decode` (app de escritorio en Mac): el WebKit de macOS acelera y frena el audio que pasa de
 * un <audio> a Web Audio. Ahí las canciones se decodifican enteras y suenan con un
 * AudioBufferSourceNode (velocidad exacta, con ecualizador); las radios van por la vía directa.
 */
import { Emitter } from "./emitter";
import { mp3Audio, takeFrames } from "./frames";
import { DEFAULT_FX, Effects, type FxState } from "./effects";
import { EQ_BANDS, type EqState } from "./eq";
import { levelGainDb, wavePeaks } from "./level";

export type EngineState = "stopped" | "loading" | "playing" | "paused" | "error";

type Events = {
  state: EngineState;
  time: number;
  duration: number;
  ended: void;
  error: string;
  route: boolean; // true = con Web Audio (ecualizador y visualizador disponibles)
  video: boolean; // true = lo que suena tiene imagen
  format: { khz: number; channels: number }; // datos del audio decodificado
};

function decodeOnce(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    // Forma con callbacks: la única que entiende el WebKit de Mac antiguos.
    const pr = ctx.decodeAudioData(data, resolve, reject);
    pr?.catch?.(reject);
  });
}

/**
 * Decodifica un archivo completo. En los MP3 prueba primero solo el audio (sin la etiqueta con la
 * carátula, que hace fallar a algunos Mac) y, si no resulta, el archivo tal cual.
 */
let offline: OfflineAudioContext | null | undefined;
function offlineCtx(): OfflineAudioContext | null {
  if (offline === undefined) {
    const OAC = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    try {
      offline = OAC ? new OAC(1, 1, 44100) : null;
    } catch {
      offline = null;
    }
  }
  return offline;
}

async function decodeAudio(ctx: BaseAudioContext, data: Uint8Array, video: boolean): Promise<AudioBuffer> {
  const audio = video ? null : mp3Audio(data);
  const tries = audio ? [audio, data] : [data];
  let last: unknown;
  for (const t of tries) {
    try {
      // decodeAudioData se queda con los datos: se le pasa una copia.
      return await decodeOnce(ctx, t.slice().buffer);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** Bytes de radio que se juntan para cada pedazo que analiza el visualizador (modo decode). */
const SIDE_CHUNK = 24 * 1024;

const RECONNECT_TRIES = 3;
/** Más allá de esto (mezclas muy largas) no se decodifica entero: ocuparía demasiada memoria. */
const MAX_DECODE_SECONDS = 25 * 60;
const MAX_DECODE_BYTES = 120 * 1024 * 1024;

export class AudioEngine extends Emitter<Events> {
  private graphEls: HTMLVideoElement[];
  private gIdx = 0;
  readonly plainEl: HTMLVideoElement;
  /** Ganancias por elemento con Web Audio: transición y nivel. */
  private chan: GainNode[] = [];
  private lvl: GainNode[] = [];
  private el: HTMLVideoElement;
  private ctx?: AudioContext;
  private preamp?: GainNode;
  private filters: BiquadFilterNode[] = [];
  private panner?: StereoPannerNode;
  private mainAnalyser?: AnalyserNode;
  /** Modo decode: analizador aparte para el visualizador de las radios (no suena). */
  private sideAnalyser?: AnalyserNode;
  private sideCtl?: AbortController;
  private sideNext = 0;
  /** true mientras el visualizador de una radio recibe datos por la vía aparte. */
  sideActive = false;
  /** Modo decode: video que se muestra en silencio, sincronizado con el audio decodificado. */
  private picture?: HTMLVideoElement;
  private pictureSeek = 0;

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
  /** Velocidad (1 = normal). */
  private rate = 1;
  /** Ganancia lineal para igualar el volumen de la canción actual. */
  private level = 1;
  /** La próxima `load` hace transición de estos segundos (lo pide el reproductor). */
  fadeNext = 0;
  private fadeIn = 0;
  private outgoing?: { el?: HTMLVideoElement; node?: AudioBufferSourceNode; fade: GainNode; extra?: GainNode; timer: number };
  private bufFade?: GainNode;
  private bufLevel?: GainNode;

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
    this.graphEls = [this.makeEl(true), this.makeEl(true)];
    this.plainEl = this.makeEl(false);
    this.el = this.graphEls[0];
  }

  /** Elemento con Web Audio que toca ahora (o el que se usará). */
  get graphEl(): HTMLVideoElement {
    return this.graphEls[this.gIdx];
  }

  /** true si la canción actual puede hacer transición suave a la siguiente. */
  get canCrossfade(): boolean {
    return !this.live && this.usingGraph && this.state === "playing";
  }

  get speed(): number {
    return this.live ? 1 : this.rate;
  }

  get usingGraph(): boolean {
    return (this.buffered || this.el === this.graphEl) && !!this.ctx;
  }

  get currentTime(): number {
    if (this.buffered) {
      const t = this.bufNode && this.ctx ? this.bufOffset + (this.ctx.currentTime - this.bufStartedAt) * this.rate : this.bufOffset;
      return Math.max(0, Math.min(t, this.buf?.duration ?? t));
    }
    return this.el.currentTime || 0;
  }

  get duration(): number {
    if (this.buffered) return this.buf?.duration ?? 0;
    const d = this.el.duration;
    return Number.isFinite(d) ? d : 0;
  }

  get element(): HTMLVideoElement {
    return this.picture ?? this.el;
  }

  /** true si lo que suena tiene imagen (un video). */
  get hasVideo(): boolean {
    const v = this.picture ?? (this.buffered ? undefined : this.el);
    return !!v && v.videoWidth > 0 && !!v.getAttribute("src");
  }

  /** Analizador para el visualizador. */
  get analyser(): AnalyserNode | undefined {
    return this.sideActive ? this.sideAnalyser : this.mainAnalyser;
  }

  /** true si el visualizador tiene datos reales de lo que suena. */
  get canVisualize(): boolean {
    return this.usingGraph || this.sideActive;
  }

  private makeEl(cors: boolean): HTMLVideoElement {
    // Elementos <video>: sirven igual para canciones y además muestran la imagen de los videos.
    // Viven en el documento (ocultos) para poder moverlos a la ventana de video sin que se pausen.
    const el = document.createElement("video");
    el.preload = "auto";
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    mediaHolder().append(el);
    const vid = () => (el === this.el || el === this.picture) && this.emit("video", this.hasVideo);
    el.addEventListener("loadedmetadata", vid);
    el.addEventListener("resize", vid);
    el.addEventListener("emptied", vid);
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
      const preamp = ctx.createGain();
      this.chan = [];
      this.lvl = [];
      for (const el of this.graphEls) {
        const fade = ctx.createGain();
        const lvl = ctx.createGain();
        ctx.createMediaElementSource(el).connect(fade).connect(lvl).connect(preamp);
        this.chan.push(fade);
        this.lvl.push(lvl);
      }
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
      let node: AudioNode = preamp;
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
      this.mainAnalyser = analyser;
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
  async load(src: string, live: boolean, direct = src, sizeHint = 0, durationHint = 0, video = false): Promise<boolean> {
    const token = ++this.token;
    const fade = this.fadeNext;
    this.fadeNext = 0;
    this.fadeIn = 0;
    if (fade > 0 && !live && this.ctx && this.state === "playing" && this.usingGraph) this.beginFadeOut(fade);
    else this.endOutgoing();
    this.unload();
    if (this.decode && live) {
      // Mac: las radios suenan directo (por Web Audio cambiarían de velocidad).
      this.corsBlocked.add(this.routeKey(direct));
    }
    const blocked = live && this.corsBlocked.has(this.routeKey(direct));
    const proxied = src;
    if (blocked) src = direct;
    if (this.decode && !live) {
      // Los videos también: el sonido se decodifica y la imagen se muestra aparte, sincronizada.
      const small = (!sizeHint || sizeHint <= MAX_DECODE_BYTES) && (!durationHint || durationHint <= MAX_DECODE_SECONDS);
      if (small && !this.compat && this.ensureGraph()) {
        this.src = src;
        this.live = false;
        this.reconnects = 0;
        this.setState("loading");
        const ok = await this.loadBuffer(src, token, video);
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
    // Mac: la radio suena directo; el visualizador la lee aparte para mostrar el espectro.
    if (ok && live && this.decode && !this.compat && this.ensureGraph()) void this.runSide(proxied, token);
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

  private async loadBuffer(src: string, token: number, video = false): Promise<boolean> {
    const ctx = this.ctx!;
    try {
      if (this.bufUrl !== src || !this.buf) {
        this.buf = undefined;
        this.bufUrl = "";
        const res = await fetch(src);
        if (!res.ok) throw new Error(String(res.status));
        const data = new Uint8Array(await res.arrayBuffer());
        if (token !== this.token) return false;
        const buf = await decodeAudio(ctx, data, video);
        if (token !== this.token) return false;
        this.buf = buf;
        this.bufUrl = src;
      }
      this.buffered = true;
      this.el = this.graphEl;
      if (!video) this.clearPicture();
      else {
        // La imagen se muestra con el otro elemento, en silencio, siguiendo al audio.
        const v = this.plainEl;
        v.src = src;
        this.silence(v, true);
        this.picture = v;
      }
      this.emit("route", true);
      this.emit("duration", this.buf.duration);
      this.emit("format", { khz: Math.round(this.buf.sampleRate / 1000), channels: this.buf.numberOfChannels });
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
    node.playbackRate.value = this.rate;
    const fade = ctx.createGain();
    const lvl = ctx.createGain();
    lvl.gain.value = this.level;
    node.connect(fade).connect(lvl).connect(this.bufGain!);
    this.rampIn(fade);
    this.bufFade = fade;
    this.bufLevel = lvl;
    node.onended = () => {
      if (node !== this.bufNode) return;
      this.bufNode = undefined;
      this.bufOffset = this.buf?.duration ?? 0;
      clearInterval(this.bufTimer);
      this.picture?.pause();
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
    this.bufTimer = window.setInterval(() => {
      this.emit("time", this.currentTime);
      this.syncPicture(false);
    }, 250);
    this.syncPicture(true);
    this.reconnects = 0;
    this.setState("playing");
    this.emit("time", at);
    return true;
  }

  /** La imagen del video no debe sonar: el sonido sale del audio decodificado. */
  private silence(v: HTMLVideoElement, on: boolean): void {
    v.muted = on;
    v.defaultMuted = on;
    v.volume = on ? 0 : this.volume;
  }

  /** Mantiene la imagen del video al mismo tiempo que el audio decodificado. */
  private syncPicture(hard: boolean): void {
    const v = this.picture;
    if (!v) return;
    // Algunos WebKit quitan el silencio al cargar: se vuelve a poner siempre.
    if (!v.muted || v.volume > 0) this.silence(v, true);
    if (!this.bufNode) {
      v.pause();
      return;
    }
    const t = this.currentTime;
    // Mientras busca o junta datos no se le pide nada más: cada salto en Mac tarda y, si se
    // repiten, la imagen se queda congelada.
    if (v.seeking && !hard) return;
    const diff = (v.currentTime || 0) - t;
    const now = performance.now();
    const far = Math.abs(diff) > 1.5 && now - this.pictureSeek > 4000;
    if (hard || far) {
      if (Math.abs(diff) > 0.15 || hard) {
        try {
          v.currentTime = t;
          this.pictureSeek = now;
        } catch {
          /* aún sin datos */
        }
      }
      if (v.playbackRate !== this.rate) v.playbackRate = this.rate;
    } else if (v.readyState >= 3) {
      // Diferencias chicas: se corrigen acelerando o frenando apenas la imagen (hasta 10 %).
      // Solo si cambia de verdad: en Mac cada cambio de ritmo reinicia el reproductor de video.
      const want = this.rate * (1 - Math.max(-0.1, Math.min(0.1, Math.round(diff * 10) / 25)));
      if (Math.abs(v.playbackRate - want) > 0.015) v.playbackRate = want;
    }
    if (v.paused) v.play().catch(() => {});
  }

  private clearPicture(): void {
    const v = this.picture;
    if (!v) return;
    this.picture = undefined;
    v.pause();
    this.silence(v, false);
    v.removeAttribute("src");
    v.load();
    this.emit("video", false);
  }

  // ---------------------------------------------------------------------------
  // Visualizador de radios en Mac (vía aparte, en silencio)
  // ---------------------------------------------------------------------------

  private async runSide(url: string, token: number): Promise<void> {
    const ctx = this.ctx!;
    if (!this.sideAnalyser) {
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      an.smoothingTimeConstant = 0.72;
      // Casi en silencio (no en cero: con ganancia cero algunos WebKit dejan de analizar).
      const mute = ctx.createGain();
      mute.gain.value = 0.00001;
      an.connect(mute).connect(ctx.destination);
      this.sideAnalyser = an;
    }
    this.stopSide();
    const ctl = new AbortController();
    this.sideCtl = ctl;
    this.sideNext = 0;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let fails = 0;
    // Si el servidor corta la conexión aparte, se reintenta mientras la radio siga sonando.
    for (let attempt = 0; attempt < 4 && fails <= 4; attempt++) {
      if (token !== this.token || ctl.signal.aborted) break;
      if (attempt) await wait(1500);
      try {
        if (ctx.state !== "running") await ctx.resume().catch(() => {});
        const res = await fetch(url, { signal: ctl.signal });
        const reader = res.body?.getReader();
        if (!res.ok || !reader) break;
        let pend = new Uint8Array(0);
        for (;;) {
          const { done, value } = await reader.read();
          if (done || token !== this.token || ctl.signal.aborted) break;
          if (value?.length) {
            const all = new Uint8Array(pend.length + value.length);
            all.set(pend);
            all.set(value, pend.length);
            pend = all;
          }
          // Se analiza en pedazos de cuadros completos (Mac rechaza cuadros cortados).
          for (;;) {
            const cut = takeFrames(pend, SIDE_CHUNK);
            if (!cut) break;
            pend = cut.rest;
            // No adelantarse demasiado: el visualizador debe ir con lo que se oye.
            while (this.sideNext - ctx.currentTime > 4 && token === this.token && !ctl.signal.aborted) await wait(300);
            if (token !== this.token || ctl.signal.aborted) break;
            try {
              const buf = await new Promise<AudioBuffer>((resolve, reject) => {
                const pr = ctx.decodeAudioData(cut.piece.buffer, resolve, reject);
                pr?.catch?.(reject);
              });
              if (token !== this.token || ctl.signal.aborted) break;
              this.scheduleSide(buf);
              fails = 0;
              if (!this.sideActive) {
                this.sideActive = true;
                this.emit("route", false);
              }
            } catch {
              if (++fails > 4) break;
            }
          }
          // Sin cuadros MP3 ni AAC (por ejemplo, Ogg): esta emisora queda sin visualizador.
          if (fails > 4 || pend.length > 512 * 1024) {
            fails = 5;
            break;
          }
        }
        reader.cancel().catch(() => {});
      } catch {
        if (ctl.signal.aborted) break;
      }
    }
    // Si la transmisión terminó, el visualizador sigue hasta que acabe lo que ya se programó.
    const left = this.sideNext - ctx.currentTime;
    if (this.sideCtl !== ctl) return;
    if (left > 0 && token === this.token && !ctl.signal.aborted) {
      setTimeout(() => this.sideCtl === ctl && this.stopSide(), left * 1000);
    } else this.stopSide();
  }

  private scheduleSide(buf: AudioBuffer): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(this.sideAnalyser!);
    const at = Math.max(this.sideNext, now + 0.05);
    node.start(at);
    node.onended = () => node.disconnect();
    this.sideNext = at + buf.duration;
  }

  private stopSide(): void {
    const ctl = this.sideCtl;
    this.sideCtl = undefined;
    ctl?.abort();
    if (this.sideActive) {
      this.sideActive = false;
      this.emit("route", this.usingGraph);
    }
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
    this.bufFade?.disconnect();
    this.bufLevel?.disconnect();
    this.bufFade = this.bufLevel = undefined;
  }

  /** Sube desde cero si viene de una transición; si no, deja la ganancia en 1. */
  private rampIn(g: GainNode): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    if (this.fadeIn > 0) {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + this.fadeIn);
      this.fadeIn = 0;
    } else g.gain.setValueAtTime(1, t);
  }

  /** La canción actual empieza a bajar y sigue sonando aparte mientras arranca la siguiente. */
  private beginFadeOut(seconds: number): void {
    this.endOutgoing();
    const ctx = this.ctx!;
    let out: typeof this.outgoing;
    if (this.buffered && this.bufNode && this.bufFade) {
      const node = this.bufNode;
      node.onended = null;
      out = { node, fade: this.bufFade, extra: this.bufLevel, timer: 0 };
      // Se suelta sin detenerlo: stopNode ya no lo toca.
      this.bufNode = undefined;
      this.bufFade = this.bufLevel = undefined;
      clearInterval(this.bufTimer);
    } else if (this.el !== this.plainEl) {
      out = { el: this.el, fade: this.chan[this.gIdx], timer: 0 };
      this.gIdx = 1 - this.gIdx;
    } else return;
    const g = out.fade.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + seconds);
    out.timer = window.setTimeout(() => this.endOutgoing(), seconds * 1000 + 150);
    this.outgoing = out;
    this.fadeIn = seconds;
  }

  /** Termina de golpe la canción que estaba saliendo. */
  private endOutgoing(): void {
    const o = this.outgoing;
    if (!o) return;
    this.outgoing = undefined;
    clearTimeout(o.timer);
    if (o.node) {
      try {
        o.node.stop();
      } catch {
        /* ya terminó */
      }
      o.node.disconnect();
      o.fade.disconnect();
      o.extra?.disconnect();
    }
    if (o.el) {
      o.el.pause();
      o.el.removeAttribute("src");
      o.el.load();
      if (this.ctx) {
        o.fade.gain.cancelScheduledValues(this.ctx.currentTime);
        o.fade.gain.setValueAtTime(1, this.ctx.currentTime);
      }
    }
  }

  private async start(el: HTMLVideoElement, src: string, token: number): Promise<boolean> {
    el.src = src;
    el.volume = this.volume;
    this.applyRate(el);
    const gi = this.graphEls.indexOf(el);
    if (gi >= 0 && this.ctx) {
      this.rampIn(this.chan[gi]);
      const g = this.lvl[gi].gain;
      g.cancelScheduledValues(this.ctx.currentTime);
      g.setValueAtTime(this.level, this.ctx.currentTime);
    } else this.fadeIn = 0;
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
    this.endOutgoing();
    if (this.decode && !this.live && !this.buffered && this.state === "loading" && this.el !== this.plainEl) {
      this.token++;
      this.setState("paused");
      return;
    }
    if (this.buffered && (this.state === "playing" || this.state === "loading")) {
      this.bufOffset = this.currentTime;
      this.stopNode();
      this.picture?.pause();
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
    this.endOutgoing();
    if (this.buffered) {
      // Se conserva la canción decodificada para volver a darle play sin esperar.
      this.stopNode();
      this.bufOffset = 0;
      // La imagen del video también se detiene y vuelve al comienzo.
      const v = this.picture;
      if (v) {
        v.pause();
        try {
          v.currentTime = 0;
        } catch {
          /* sin datos */
        }
      }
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
    this.stopSide();
    this.clearPicture();
    this.buffered = false;
    this.bufOffset = 0;
    for (const el of [...this.graphEls, this.plainEl]) {
      if (el === this.outgoing?.el) continue;
      el.pause();
      if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        el.load();
      }
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    for (const el of this.graphEls) el.volume = this.volume;
    if (this.picture !== this.plainEl) this.plainEl.volume = this.volume;
    if (this.bufGain && this.ctx) this.bufGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  /** Velocidad de reproducción (0,5 a 2). En Mac (canciones decodificadas) también cambia el tono. */
  setRate(r: number): void {
    const rate = Math.max(0.5, Math.min(2, Number.isFinite(r) ? r : 1));
    if (this.buffered && this.bufNode && this.ctx) {
      // Se fija la posición antes de cambiar la velocidad para que el tiempo siga exacto.
      this.bufOffset = this.currentTime;
      this.bufStartedAt = this.ctx.currentTime;
      this.bufNode.playbackRate.setValueAtTime(rate, this.ctx.currentTime);
    }
    this.rate = rate;
    this.applyRate(this.el);
  }

  private applyRate(el: HTMLVideoElement): void {
    const r = this.live ? 1 : this.rate;
    const a = el as HTMLVideoElement & { webkitPreservesPitch?: boolean };
    a.preservesPitch = true;
    a.webkitPreservesPitch = true;
    el.defaultPlaybackRate = r;
    el.playbackRate = r;
  }

  /** Nivel (dB) para igualar el volumen de la canción actual con las demás. 0 = sin cambio. */
  setLevel(db: number): void {
    this.prepareLevel(db);
    this.applyLevel(false);
  }

  /** Nivel para la próxima canción que se cargue (no toca la que suena). */
  prepareLevel(db: number): void {
    this.level = Math.pow(10, Math.max(-15, Math.min(12, Number.isFinite(db) ? db : 0)) / 20);
  }

  private applyLevel(now: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.buffered ? this.bufLevel : this.lvl[this.graphEls.indexOf(this.el)];
    if (!g) return;
    if (now) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(this.level, t);
    } else g.gain.setTargetAtTime(this.level, t, 0.4);
  }

  /**
   * Mide el volumen de una canción para nivelarla (dB a sumar) o null si no se pudo.
   * Si la canción ya está decodificada (Mac) no se vuelve a leer.
   */
  async measureLevel(src: string): Promise<number | null> {
    return (await this.analyze(src))?.db ?? null;
  }

  /** Forma de onda de un archivo (para la barra de avance). */
  async wave(src: string): Promise<Uint8Array | null> {
    return (await this.analyze(src))?.peaks ?? null;
  }

  private lastAnalysis?: { src: string; run: Promise<{ db: number; peaks: Uint8Array } | null> };
  /** Decodifica el archivo una sola vez y saca a la vez el volumen medio y la forma de onda. */
  private analyze(src: string): Promise<{ db: number; peaks: Uint8Array } | null> {
    if (this.lastAnalysis?.src === src) return this.lastAnalysis.run;
    const run = (async () => {
      // Sin el grafo (modo compatible) se decodifica con un contexto que no suena.
      const ctx: BaseAudioContext | null = this.ctx ?? offlineCtx();
      if (!ctx) return null;
      try {
        let buf = this.bufUrl === src ? this.buf : undefined;
        if (!buf) {
          const res = await fetch(src);
          if (!res.ok) return null;
          buf = await decodeAudio(ctx, new Uint8Array(await res.arrayBuffer()), false);
        }
        const chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf!.getChannelData(i));
        return { db: levelGainDb(chs), peaks: wavePeaks(chs) };
      } catch {
        return null;
      }
    })();
    this.lastAnalysis = { src, run };
    return run;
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

/** Contenedor oculto de los elementos de audio y video. */
function mediaHolder(): HTMLElement {
  let h = document.getElementById("media-holder");
  if (!h) {
    h = document.createElement("div");
    h.id = "media-holder";
    h.hidden = true;
    document.body.append(h);
  }
  return h;
}
