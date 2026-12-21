import { describe, expect, it } from "vitest";
import { anyFxOn, DEFAULT_FX, sanitizeFx, stereoMatrix } from "./effects";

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
});
