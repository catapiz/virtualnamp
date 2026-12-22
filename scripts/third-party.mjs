#!/usr/bin/env node
/**
 * Inventario de licencias de terceros.
 *
 * Reúne todo el código ajeno que va DENTRO de las apps (no las herramientas de desarrollo):
 * - paquetes de npm de producción (package-lock.json, sin los marcados "dev");
 * - crates de Rust que se enlazan en la app de escritorio, de todas las plataformas
 *   (cargo metadata, solo dependencias normales: ni de compilación ni de pruebas);
 * - fuentes tipográficas y bibliotecas de Android, que se declaran a mano abajo.
 *
 * Uso:
 *   node scripts/third-party.mjs          escribe THIRD_PARTY_NOTICES.md
 *   node scripts/third-party.mjs --check  falla si el archivo no está al día o si aparece una
 *                                         licencia no aprobada (por ejemplo GPL)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "THIRD_PARTY_NOTICES.md");
/** Copias que viajan dentro de las apps (se muestran en ⚙ Ajustes → Acerca de). */
const COPIES = [
  ["THIRD_PARTY_NOTICES.md", "public/legal/licencias.md"],
  ["PRIVACIDAD.md", "public/legal/privacidad.md"],
  ["LICENSE", "public/legal/licencia.md"],
];

/**
 * Licencias permitidas en el código que se distribuye. Todas son permisivas: dejan usar,
 * modificar y distribuir con la condición de conservar el aviso de copyright y la licencia.
 * MPL-2.0 es copyleft solo por archivo: se puede usar sin modificar esos archivos.
 */
const ALLOWED = new Set([
  "MIT", "MIT-0", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause",
  "ISC", "0BSD", "Zlib", "BSL-1.0", "CC0-1.0", "Unlicense", "Unicode-3.0", "Unicode-DFS-2016",
  "MPL-2.0", "OFL-1.1", "CDLA-Permissive-2.0", "BlueOak-1.0.0",
]);

/** Lo que no viene de npm ni de cargo. */
const MANUAL = [
  { name: "DSEG7 Classic (fuente del reloj)", version: "0.46", license: "OFL-1.1", source: "https://github.com/keshikan/DSEG", file: "public/fonts/DSEG-OFL.txt" },
  { name: "Silkscreen (fuente de la pantalla)", version: "Google Fonts", license: "OFL-1.1", source: "https://fonts.google.com/specimen/Silkscreen", file: "public/fonts/Silkscreen-OFL.txt" },
  { name: "VT323 (fuente)", version: "Google Fonts", license: "OFL-1.1", source: "https://fonts.google.com/specimen/VT323", file: "public/fonts/VT323-OFL.txt" },
  { name: "AndroidX (appcompat, core, media)", version: "según android/variables.gradle", license: "Apache-2.0", source: "https://developer.android.com/jetpack/androidx" },
  { name: "Capacitor para Android", version: "8", license: "MIT", source: "https://github.com/ionic-team/capacitor" },
];

/** Evalúa una expresión SPDX sencilla ("A OR B", "A AND B", con paréntesis). */
export function allowed(expr) {
  const e = expr.replace(/\s+/g, " ").trim();
  if (ALLOWED.has(e)) return true;
  // Quita paréntesis que envuelven todo.
  if (e.startsWith("(") && e.endsWith(")") && balanced(e.slice(1, -1))) return allowed(e.slice(1, -1));
  const or = splitTop(e, " OR ");
  if (or.length > 1) return or.some(allowed);
  const and = splitTop(e, " AND ");
  if (and.length > 1) return and.every(allowed);
  // Notación antigua de cargo: "MIT/Apache-2.0".
  if (e.includes("/")) return e.split("/").some((x) => allowed(x));
  return false;
}
function balanced(s) {
  let d = 0;
  for (const c of s) {
    if (c === "(") d++;
    if (c === ")" && --d < 0) return false;
  }
  return d === 0;
}
function splitTop(s, sep) {
  const out = [];
  let d = 0;
  let last = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") d++;
    else if (s[i] === ")") d--;
    else if (d === 0 && s.startsWith(sep, i)) {
      out.push(s.slice(last, i));
      last = i + sep.length;
      i += sep.length - 1;
    }
  }
  out.push(s.slice(last));
  return out.map((x) => x.trim());
}

function npmPackages() {
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const out = [];
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path || p.dev || p.link) continue;
    const name = path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
    let license = p.license;
    if (!license) {
      try {
        license = JSON.parse(readFileSync(join(ROOT, path, "package.json"), "utf8")).license;
      } catch {
        /* sin package.json local */
      }
    }
    out.push({ name, version: p.version, license: license ?? "DESCONOCIDA", source: `https://www.npmjs.com/package/${name}` });
  }
  return out;
}

function cargoPackages() {
  const meta = JSON.parse(
    execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", "--manifest-path", join(ROOT, "src-tauri/Cargo.toml")], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const stack = [meta.resolve.root];
  while (stack.length) {
    const id = stack.pop();
    for (const d of nodes.get(id)?.deps ?? []) {
      // Solo lo que se enlaza en el programa (dep_kinds sin "kind" = dependencia normal).
      if (!d.dep_kinds.some((k) => k.kind === null)) continue;
      if (seen.has(d.pkg)) continue;
      seen.add(d.pkg);
      stack.push(d.pkg);
    }
  }
  return [...seen]
    .map((id) => byId.get(id))
    .filter((p) => p && p.source) // los locales (la propia app) no cuentan
    .map((p) => ({ name: p.name, version: p.version, license: p.license ?? (p.license_file ? `ver ${p.license_file}` : "DESCONOCIDA"), source: p.repository ?? `https://crates.io/crates/${p.name}` }));
}

function render(groups) {
  const lines = [
    "# Avisos de terceros",
    "",
    "VirtualNamp incluye software y fuentes de otras personas, cada uno con su licencia. Todas son",
    "licencias permisivas: permiten usar, modificar y distribuir el software, con la condición de",
    "conservar el aviso de copyright y el texto de la licencia. El texto completo de cada licencia",
    "está en el paquete original (enlace de cada línea) y, en el caso de las fuentes, en `public/fonts/`.",
    "",
    "Este archivo se genera con `node scripts/third-party.mjs`; la compilación de GitHub comprueba que",
    "esté al día y que no entre ninguna licencia no aprobada.",
    "",
  ];
  for (const [title, list] of groups) {
    lines.push(`## ${title}`, "");
    const byLicense = new Map();
    for (const p of list) {
      if (!byLicense.has(p.license)) byLicense.set(p.license, []);
      byLicense.get(p.license).push(p);
    }
    for (const lic of [...byLicense.keys()].sort()) {
      const items = byLicense.get(lic).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
      lines.push(`### ${lic} (${items.length})`, "");
      for (const p of items) lines.push(`- [${p.name}](${p.source}) ${p.version}${p.file ? ` — licencia en \`${p.file}\`` : ""}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}

const groups = [
  ["Fuentes y bibliotecas de Android", MANUAL],
  ["Paquetes de JavaScript (app web, escritorio y Android)", npmPackages()],
  ["Bibliotecas de Rust (app de escritorio: Windows, Mac y Linux)", cargoPackages()],
];
const bad = groups.flatMap(([, l]) => l).filter((p) => !allowed(p.license));
const text = render(groups);

if (process.argv.includes("--check")) {
  let fail = false;
  if (bad.length) {
    console.error("Licencias no aprobadas:\n" + bad.map((p) => `  ${p.name} ${p.version}: ${p.license}`).join("\n"));
    fail = true;
  }
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {
    /* no existe */
  }
  if (current !== text) {
    console.error("THIRD_PARTY_NOTICES.md no está al día: ejecuta `node scripts/third-party.mjs` y súbelo.");
    fail = true;
  }
  for (const [from, to] of COPIES) {
    let copy = "";
    try {
      copy = readFileSync(join(ROOT, to), "utf8");
    } catch {
      /* no existe */
    }
    if (copy !== (from === "THIRD_PARTY_NOTICES.md" ? text : readFileSync(join(ROOT, from), "utf8"))) {
      console.error(`${to} no es igual a ${from}: ejecuta \`node scripts/third-party.mjs\` y súbelo.`);
      fail = true;
    }
  }
  if (fail) process.exit(1);
  console.log(`Licencias en orden: ${groups.reduce((n, [, l]) => n + l.length, 0)} componentes de terceros.`);
} else {
  writeFileSync(OUT, text);
  mkdirSync(join(ROOT, "public/legal"), { recursive: true });
  for (const [from, to] of COPIES) writeFileSync(join(ROOT, to), readFileSync(join(ROOT, from), "utf8"));
  console.log(`THIRD_PARTY_NOTICES.md: ${groups.map(([t, l]) => `${l.length} ${t.split(" ")[0].toLowerCase()}`).join(", ")}.`);
  if (bad.length) {
    console.error("Atención, licencias no aprobadas:\n" + bad.map((p) => `  ${p.name} ${p.version}: ${p.license}`).join("\n"));
    process.exit(1);
  }
}
