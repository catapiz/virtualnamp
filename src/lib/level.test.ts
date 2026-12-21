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
