import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// El WebKit de los Mac con macOS antiguos (Safari 15 y anteriores) descarta toda una regla si
// encuentra una función de color que no conoce: así se perdió el color de la barra de volumen.
describe("estilos compatibles con Mac antiguos", () => {
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  it.each(["color-mix(", "oklch(", "light-dark(", ":has(", "@container", "@layer"])("no usa %s", (f) => {
    expect(css.includes(f)).toBe(false);
  });
});
