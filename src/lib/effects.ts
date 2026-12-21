/**
 * Efectos de sonido (Web Audio), después del ecualizador:
 * graves → normalizador → estéreo (amplitud, karaoke, mono o canales invertidos) → trémolo →
 * eco y reverberación sumados a la señal.
 * Todo se ajusta con parámetros; el eco y la reverberación solo se conectan cuando están activos.
 */

export type RoomSize = "cuarto" | "sala" | "catedral";
export type EchoTime = "corto" | "medio" | "largo";
export type TremoloSpeed = "lento" | "medio" | "rapido";
export type ChannelMode = "mono" | "invertir";

export interface FxState {
  reverb: { on: boolean; amount: number; size: RoomSize };
  echo: { on: boolean; amount: number; time: EchoTime };
  bass: { on: boolean; amount: number };
  wide: { on: boolean; amount: number };
  normalize: { on: boolean };
  karaoke: { on: boolean };
  tremolo: { on: boolean; amount: number; speed: TremoloSpeed };
  channels: { on: boolean; mode: ChannelMode };
}

/** Efectos que usan la misma mezcla estéreo: solo uno a la vez. */
export const STEREO_FX = ["wide", "karaoke", "channels"] as const;

export const DEFAULT_FX: FxState = {
  reverb: { on: false, amount: 0.35, size: "sala" },
  echo: { on: false, amount: 0.35, time: "medio" },
  bass: { on: false, amount: 0.5 },
  wide: { on: false, amount: 0.5 },
  normalize: { on: false },
  karaoke: { on: false },
  tremolo: { on: false, amount: 0.5, speed: "medio" },
  channels: { on: false, mode: "mono" },
};

const TREMOLO_HZ: Record<TremoloSpeed, number> = { lento: 2.5, medio: 5, rapido: 9 };

const ROOM_SECONDS: Record<RoomSize, number> = { cuarto: 0.8, sala: 2, catedral: 4.2 };
const ECHO_SECONDS: Record<EchoTime, number> = { corto: 0.16, medio: 0.32, largo: 0.55 };
/** Refuerzo máximo de graves (dB). */
const MAX_BASS_DB = 12;

const clamp01 = (n: unknown, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d);
const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

/** Valida lo guardado (o importado) y completa lo que falte. */
export function sanitizeFx(raw: unknown): FxState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const on = (k: keyof FxState) => r[k]?.on === true;
  const d = DEFAULT_FX;
  return {
    reverb: { on: on("reverb"), amount: clamp01(r.reverb?.amount, d.reverb.amount), size: pick(r.reverb?.size, ["cuarto", "sala", "catedral"] as const, d.reverb.size) },
    echo: { on: on("echo"), amount: clamp01(r.echo?.amount, d.echo.amount), time: pick(r.echo?.time, ["corto", "medio", "largo"] as const, d.echo.time) },
    bass: { on: on("bass"), amount: clamp01(r.bass?.amount, d.bass.amount) },
    wide: { on: on("wide"), amount: clamp01(r.wide?.amount, d.wide.amount) },
    normalize: { on: on("normalize") },
    karaoke: { on: on("karaoke") },
    tremolo: { on: on("tremolo"), amount: clamp01(r.tremolo?.amount, d.tremolo.amount), speed: pick(r.tremolo?.speed, ["lento", "medio", "rapido"] as const, d.tremolo.speed) },
    channels: { on: on("channels"), mode: pick(r.channels?.mode, ["mono", "invertir"] as const, d.channels.mode) },
  };
}

export function anyFxOn(fx: FxState): boolean {
  return Object.values(fx).some((e) => e.on);
}

/**
 * Coeficientes de la mezcla estéreo [LL, RL, LR, RR] (salida izquierda = LL·L + RL·R, etc.).
 * Karaoke: L − R en ambos lados (lo que está en el centro, normalmente la voz, se cancela).
 */
export function stereoMatrix(fx: FxState): [number, number, number, number] {
  if (fx.karaoke.on) return [1, -1, 1, -1];
  if (fx.channels.on) return fx.channels.mode === "mono" ? [0.5, 0.5, 0.5, 0.5] : [0, 1, 1, 0];
  if (fx.wide.on) {
    const w = 1 + fx.wide.amount; // 1 = normal, 2 = el doble de ancho
    const a = (1 + w) / 2;
    const b = (1 - w) / 2;
    return [a, b, b, a];
  }
  return [1, 0, 0, 1];
}

/** Respuesta al impulso sintética: ruido estéreo con caída exponencial. */
export function makeImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < rate * 0.004 ? i / (rate * 0.004) : 1);
    }
  }
  return buf;
}

export class Effects {
  readonly input: GainNode;
  readonly output: GainNode;
  private bass: BiquadFilterNode;
  private comp: DynamicsCompressorNode;
  private makeup: GainNode;
  private mx: GainNode[];
  private stereoOut: GainNode;
  private trem: GainNode;
  private lfo: OscillatorNode;
  private lfoDepth: GainNode;
  private delay: DelayNode;
  private feedback: GainNode;
  private echoWet: GainNode;
  private conv: ConvolverNode;
  private revWet: GainNode;
  private echoLinked = false;
  private revLinked = false;
  private room?: RoomSize;
  private state: FxState = DEFAULT_FX;

  constructor(private ctx: BaseAudioContext) {
    const c = ctx;
    this.input = c.createGain();
    this.bass = c.createBiquadFilter();
    this.bass.type = "lowshelf";
    this.bass.frequency.value = 110;
    this.bass.gain.value = 0;
    this.comp = c.createDynamicsCompressor();
    this.makeup = c.createGain();
    // Antes de separar canales: convierte mono en estéreo (si no, el lado derecho quedaría mudo).
    const up = c.createGain();
    up.channelCount = 2;
    up.channelCountMode = "explicit";
    up.channelInterpretation = "speakers";
    const split = c.createChannelSplitter(2);
    const merge = c.createChannelMerger(2);
    this.mx = [0, 1, 2, 3].map(() => c.createGain());
    // mx[0]: L→L, mx[1]: R→L, mx[2]: L→R, mx[3]: R→R
    split.connect(this.mx[0], 0).connect(merge, 0, 0);
    split.connect(this.mx[1], 1).connect(merge, 0, 0);
    split.connect(this.mx[2], 0).connect(merge, 0, 1);
    split.connect(this.mx[3], 1).connect(merge, 0, 1);
    this.stereoOut = c.createGain();
    this.output = c.createGain();
    this.input.connect(this.bass).connect(this.comp).connect(this.makeup).connect(up).connect(split);
    // Trémolo: un oscilador lento sube y baja el volumen.
    this.trem = c.createGain();
    this.lfo = c.createOscillator();
    this.lfo.type = "sine";
    this.lfoDepth = c.createGain();
    this.lfoDepth.gain.value = 0;
    this.lfo.connect(this.lfoDepth).connect(this.trem.gain);
    this.lfo.start();
    merge.connect(this.trem).connect(this.stereoOut).connect(this.output);

    this.delay = c.createDelay(1.5);
    this.feedback = c.createGain();
    this.echoWet = c.createGain();
    this.delay.connect(this.feedback).connect(this.delay);
    this.delay.connect(this.echoWet).connect(this.output);

    this.conv = c.createConvolver();
    this.revWet = c.createGain();
    this.conv.connect(this.revWet).connect(this.output);
    this.apply(DEFAULT_FX);
  }

  apply(fx: FxState): void {
    this.state = fx;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.03);

    set(this.bass.gain, fx.bass.on ? fx.bass.amount * MAX_BASS_DB : 0);

    const n = fx.normalize.on;
    set(this.comp.threshold, n ? -26 : 0);
    set(this.comp.ratio, n ? 4 : 1);
    set(this.comp.knee, n ? 24 : 0);
    set(this.comp.attack, 0.004);
    set(this.comp.release, 0.25);
    set(this.makeup.gain, n ? 1.6 : 1);

    stereoMatrix(fx).forEach((v, i) => set(this.mx[i].gain, v));

    // Trémolo: el volumen oscila entre 1 y 1 − profundidad.
    const depth = fx.tremolo.on ? 0.15 + fx.tremolo.amount * 0.75 : 0;
    set(this.trem.gain, 1 - depth / 2);
    set(this.lfoDepth.gain, depth / 2);
    set(this.lfo.frequency, TREMOLO_HZ[fx.tremolo.speed]);

    // Eco
    if (fx.echo.on && !this.echoLinked) {
      this.stereoOut.connect(this.delay);
      this.echoLinked = true;
    }
    set(this.delay.delayTime, ECHO_SECONDS[fx.echo.time]);
    set(this.feedback.gain, fx.echo.on ? 0.15 + fx.echo.amount * 0.45 : 0);
    set(this.echoWet.gain, fx.echo.on ? 0.2 + fx.echo.amount * 0.5 : 0);
    if (!fx.echo.on && this.echoLinked) this.unlinkLater("echo");

    // Reverberación
    if (fx.reverb.on) {
      if (this.room !== fx.reverb.size) {
        this.conv.buffer = makeImpulse(this.ctx, ROOM_SECONDS[fx.reverb.size]);
        this.room = fx.reverb.size;
      }
      if (!this.revLinked) {
        this.stereoOut.connect(this.conv);
        this.revLinked = true;
      }
    }
    set(this.revWet.gain, fx.reverb.on ? fx.reverb.amount * 0.9 : 0);
    if (!fx.reverb.on && this.revLinked) this.unlinkLater("reverb");
  }

  /** Desconecta el eco o la reverberación cuando ya se apagó su cola (ahorra CPU). */
  private unlinkLater(which: "echo" | "reverb"): void {
    setTimeout(() => {
      try {
        if (which === "echo" && !this.state.echo.on && this.echoLinked) {
          this.stereoOut.disconnect(this.delay);
          this.echoLinked = false;
        }
        if (which === "reverb" && !this.state.reverb.on && this.revLinked) {
          this.stereoOut.disconnect(this.conv);
          this.revLinked = false;
        }
      } catch {
        /* navegadores antiguos sin desconexión selectiva: se queda conectado, en silencio */
      }
    }, 5000);
  }
}
