import { describe, expect, it } from "vitest";
import { anyFxOn, applyPreset, DEFAULT_FX, distortionCurve, FX_PRESETS, sanitizeFx, stereoMatrix } from "./effects";

describe("efectos", () => {
  it("completa y corrige lo guardado", () => {
    expect(sanitizeFx(undefined)).toEqual(DEFAULT_FX);
    const fx = sanitizeFx({ reverb: { on: true, amount: 7, size: "estadio" }, echo: { on: "sí", time: "largo" }, bass: { amount: -1 } });
    expect(fx.reverb).toEqual({ on: true, amount: 1, size: "sala" });
    expect(fx.echo).toEqual({ on: false, amount: DEFAULT_FX.echo.amount, time: "largo" });
    expect(fx.bass.amount).toBe(0);
    expect(anyFxOn(fx)).toBe(true);
    expect(anyFxOn(DEFAULT_FX)).toBe(false);
  });

  it("mezcla estéreo: normal, amplia y karaoke", () => {
    expect(stereoMatrix(DEFAULT_FX)).toEqual([1, 0, 0, 1]);
    const [ll, rl, lr, rr] = stereoMatrix({ ...DEFAULT_FX, wide: { on: true, amount: 1 } });
    // Mono (L = R) no cambia de volumen al ampliar; solo crece la diferencia entre lados.
    expect(ll + rl).toBeCloseTo(1);
    expect(lr + rr).toBeCloseTo(1);
    expect(ll - rl).toBeCloseTo(2);
    const k = stereoMatrix({ ...DEFAULT_FX, karaoke: { on: true }, wide: { on: true, amount: 1 } });
    // L − R en ambos lados: lo que es igual en los dos canales (la voz al centro) se cancela.
    expect(k[0] + k[1]).toBe(0);
    expect(k[2] + k[3]).toBe(0);
  });

  it("mono, canales invertidos y trémolo", () => {
    expect(stereoMatrix({ ...DEFAULT_FX, channels: { on: true, mode: "mono" } })).toEqual([0.5, 0.5, 0.5, 0.5]);
    // Invertir: la izquierda sale por la derecha y al revés.
    expect(stereoMatrix({ ...DEFAULT_FX, channels: { on: true, mode: "invertir" } })).toEqual([0, 1, 1, 0]);
    const fx = sanitizeFx({ tremolo: { on: true, amount: 0.3, speed: "turbo" }, channels: { on: true, mode: "raro" } });
    expect(fx.tremolo).toEqual({ on: true, amount: 0.3, speed: "medio" });
    expect(fx.channels).toEqual({ on: true, mode: "mono" });
  });

  it("efectos nuevos y ambientes", () => {
    const fx = sanitizeFx({ lofi: { on: true, mode: "radio" }, spin: { on: true, amount: 2 }, treble: { on: true, amount: 0.2 } });
    expect(fx.lofi).toEqual({ on: true, mode: "am" });
    expect(fx.spin.amount).toBe(1);
    expect(fx.treble).toEqual({ on: true, amount: 0.2 });
    // Un ambiente apaga lo que había y enciende lo suyo.
    const st = applyPreset({ ...DEFAULT_FX, karaoke: { on: true } }, "estadio");
    expect(st.karaoke.on).toBe(false);
    expect(st.reverb).toEqual({ on: true, amount: 0.55, size: "catedral" });
    expect(st.echo.on).toBe(true);
    for (const k of Object.keys(FX_PRESETS)) expect(anyFxOn(applyPreset(DEFAULT_FX, k))).toBe(true);
    // Todos los ambientes usan efectos que existen.
    for (const v of Object.values(FX_PRESETS)) for (const k of Object.keys(v.fx)) expect(k in DEFAULT_FX).toBe(true);
  });

  it("curva de distorsión: simétrica y sin pasarse de ±1", () => {
    const c = distortionCurve(0.5, 101);
    expect(c[0]).toBeCloseTo(-1);
    expect(c[100]).toBeCloseTo(1);
    expect(c[50]).toBeCloseTo(0);
    expect(Math.max(...c)).toBeLessThanOrEqual(1);
  });
});
