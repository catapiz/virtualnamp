/** Ajustes y estado guardados en el navegador. */
import { DEFAULT_EQ, sanitizeEq, type EqState } from "./eq";
import type { RepeatMode } from "./sequencer";

export type Theme = "verde" | "ambar" | "cian" | "rosa";
export type VisMode = "barras" | "osciloscopio" | "apagado";

export interface Settings {
  volume: number;
  balance: number;
  eq: EqState;
  shuffle: boolean;
  repeat: RepeatMode;
  theme: Theme;
  compat: boolean;
  persistImports: boolean;
  musicFolderOnly: boolean;
  timeRemaining: boolean;
  vis: VisMode;
  tab: string;
  country: string;
  showEq: boolean;
  /** App de escritorio: mostrar el panel de lista y biblioteca (si no, solo el reproductor). */
  showPanel: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.8,
  balance: 0,
  eq: DEFAULT_EQ,
  shuffle: false,
  repeat: "all",
  theme: "verde",
  compat: false,
  persistImports: true,
  musicFolderOnly: false,
  timeRemaining: false,
  vis: "barras",
  tab: "musica",
  country: "CO",
  showEq: true,
  showPanel: true,
};

const KEY = "virtualnamp.settings.v1";

export function loadSettings(): Settings {
  let raw: Partial<Settings> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) || "{}") ?? {};
  } catch {
    raw = {};
  }
  const s = { ...DEFAULT_SETTINGS, ...raw };
  s.eq = sanitizeEq(raw.eq ?? DEFAULT_EQ);
  s.volume = num(s.volume, 0, 1, DEFAULT_SETTINGS.volume);
  s.balance = num(s.balance, -1, 1, 0);
  if (!["off", "all", "one"].includes(s.repeat)) s.repeat = "all";
  if (!["verde", "ambar", "cian", "rosa"].includes(s.theme)) s.theme = "verde";
  if (!["barras", "osciloscopio", "apagado"].includes(s.vis)) s.vis = "barras";
  return s;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* sin espacio */
  }
}

function num(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
