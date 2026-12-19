/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  // Rutas relativas: el mismo build sirve en la web (Cloudflare), en el APK (Capacitor) y en la app
  // de escritorio (Tauri).
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    // Safari 15 = el WebKit de los Mac con macOS 10.15 (la app de escritorio usa el del sistema).
    target: ["es2022", "chrome100", "safari15", "firefox100"],
    outDir: "dist",
    assetsInlineLimit: 0,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
