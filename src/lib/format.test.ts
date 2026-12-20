import { describe, expect, it } from "vitest";
import { lcdGhost, lcdTime } from "./format";

describe("reloj de la pantalla", () => {
  it("minutos con dos cifras, horas cuando hacen falta y signo para el restante", () => {
    expect(lcdTime(83)).toBe("01:23");
    expect(lcdTime(0)).toBe("00:00");
    expect(lcdTime(5945)).toBe("1:39:05");
    expect(lcdTime(130, true)).toBe("-02:10");
    expect(lcdTime(NaN)).toBe("00:00");
    expect(lcdGhost("-1:39:05")).toBe("88:88:88");
  });
});
