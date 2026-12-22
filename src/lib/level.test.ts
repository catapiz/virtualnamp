import { describe, expect, it } from "vitest";
import { levelGainDb } from "./level";

const sine = (amp: number, n = 44100) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * 440 * i) / 44100));

describe("levelGainDb", () => {
  it("baja una canción muy fuerte", () => {
    expect(levelGainDb([sine(1), sine(1)])).toBeLessThan(-10);
  });
  it("sube una canción suave sin pasarse del pico", () => {
    const db = levelGainDb([sine(0.1)]);
    expect(db).toBeGreaterThan(0);
    expect(0.1 * Math.pow(10, db / 20)).toBeLessThanOrEqual(1.0001);
  });
  it("deja igual el silencio", () => {
    expect(levelGainDb([new Float32Array(1000)])).toBe(0);
    expect(levelGainDb([])).toBe(0);
  });
  it("dos canciones con distinto volumen quedan al mismo nivel", () => {
    const a = levelGainDb([sine(0.5)]);
    const b = levelGainDb([sine(0.25)]);
    expect(Math.abs(20 * Math.log10(0.5) + a - (20 * Math.log10(0.25) + b))).toBeLessThan(0.2);
  });
});

describe("forma de onda", () => {
  it("sigue la intensidad del audio", async () => {
    const { wavePeaks } = await import("./level");
    const n = 48000;
    const ch = new Float32Array(n);
    // Silencio, luego una subida, luego fuerte.
    for (let i = 0; i < n; i++) ch[i] = i < n / 3 ? 0 : Math.sin(i / 5) * (i < (2 * n) / 3 ? 0.25 : 1);
    const w = wavePeaks([ch], 30);
    expect(w.length).toBe(30);
    expect(w[0]).toBe(0);
    expect(w[15]).toBeGreaterThan(80);
    expect(w[15]).toBeLessThan(200);
    expect(w[29]).toBeGreaterThan(240);
  });
});
