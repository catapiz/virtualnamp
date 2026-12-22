/** Ajustes y estado guardados en el navegador. */
import { DEFAULT_FX, sanitizeFx, type FxState } from "./effects";
import { DEFAULT_EQ, sanitizeEq, type EqState } from "./eq";
import type { RepeatMode } from "./sequencer";

/** Color de la pantalla; "piel" usa el de la piel elegida. */
export type Theme = "piel" | "verde" | "ambar" | "cian" | "rosa";
export type Skin = "clasica" | "plata" | "cobalto" | "turquesa" | "grafito" | "carbon";
export const SKINS: Skin[] = ["clasica", "plata", "cobalto", "turquesa", "grafito", "carbon"];
export type VisMode = "barras" | "osciloscopio" | "apagado";
export const BIG_VIS = ["ondas", "tunel", "fuego", "estrellas"] as const;
export type BigVisMode = (typeof BIG_VIS)[number];

export interface Settings {
  volume: number;
  balance: number;
  eq: EqState;
  shuffle: boolean;
  repeat: RepeatMode;
  theme: Theme;
  skin: Skin;
  compat: boolean;
  persistImports: boolean;
  musicFolderOnly: boolean;
  timeRemaining: boolean;
  vis: VisMode;
  tab: string;
  country: string;
  showEq: boolean;
  fx: FxState;
  showFx: boolean;
  /** App de escritorio: ventana en modo persiana, siempre visible y zoom. */
  shade: boolean;
  onTop: boolean;
  zoom: number;
  /** App de escritorio: mostrar el panel de lista y biblioteca (si no, solo el reproductor). */
  showPanel: boolean;
  /** Segundos de transición suave entre canciones (0 = sin transición). */
  crossfade: number;
  /** Igualar el volumen entre canciones. */
  level: boolean;
  /** Velocidad de reproducción de las canciones (1 = normal). */
  speed: number;
  /** Efecto del visualizador a pantalla completa. */
  bigVis: BigVisMode;
  /** Usar el ReplayGain de los archivos: por canción, por álbum o no usarlo. */
  replayGain: ReplayGainMode;
  /** Ventanas de letra y de reloj grande. */
  showLyrics: boolean;
  showClock: boolean;
  /** Forma de onda sobre la barra de avance. */
  showWave: boolean;
  /** Seguir donde ibas: al abrir la app y en pistas largas (más de 20 min). */
  resume: boolean;
  /** App de escritorio: teclas multimedia y Ctrl+Alt+flechas aunque la app no esté al frente. */
  globalKeys: boolean;
  /** Quitar de la lista cada canción cuando termina de sonar. */
  removePlayed: boolean;
  /** Claves de servicios que la persona crea en sus cuentas (solo se guardan en el dispositivo). */
  youtubeKey: string;
  jamendoId: string;
  spotifyClientId: string;
}

export type ReplayGainMode = "track" | "album" | "off";

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.8,
  balance: 0,
  eq: DEFAULT_EQ,
  shuffle: false,
  repeat: "all",
  theme: "piel",
  skin: "clasica",
  compat: false,
  persistImports: true,
  musicFolderOnly: false,
  timeRemaining: false,
  vis: "barras",
  tab: "musica",
  country: "CO",
  showEq: true,
  fx: DEFAULT_FX,
  showFx: false,
  shade: false,
  onTop: false,
  zoom: 1,
  showPanel: true,
  crossfade: 0,
  level: false,
  speed: 1,
  bigVis: "ondas",
  replayGain: "track",
  showLyrics: false,
  showClock: false,
  showWave: true,
  resume: true,
  globalKeys: true,
  removePlayed: false,
  youtubeKey: "",
  jamendoId: "",
  spotifyClientId: "",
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
  s.fx = sanitizeFx(raw.fx);
  if (![1, 1.5, 2].includes(s.zoom)) s.zoom = 1;
  s.shade = s.shade === true;
  s.level = s.level === true;
  if (!(BIG_VIS as readonly string[]).includes(s.bigVis)) s.bigVis = "ondas";
  if (!["track", "album", "off"].includes(s.replayGain)) s.replayGain = "track";
  s.showLyrics = s.showLyrics === true;
  s.showClock = s.showClock === true;
  s.showWave = s.showWave !== false;
  s.resume = s.resume !== false;
  s.globalKeys = s.globalKeys !== false;
  s.removePlayed = s.removePlayed === true;
  const key = (v: unknown, re: RegExp) => (typeof v === "string" && re.test(v.trim()) ? v.trim() : "");
  s.youtubeKey = key(s.youtubeKey, /^[\w-]{20,60}$/);
  s.jamendoId = key(s.jamendoId, /^[0-9a-f]{6,40}$/i);
  s.spotifyClientId = key(s.spotifyClientId, /^[0-9a-f]{32}$/i);
  s.crossfade = Math.round(num(s.crossfade, 0, 12, 0));
  s.speed = Math.round(num(s.speed, 0.5, 2, 1) * 20) / 20;
  s.onTop = s.onTop === true;
  s.volume = num(s.volume, 0, 1, DEFAULT_SETTINGS.volume);
  s.balance = num(s.balance, -1, 1, 0);
  if (!["off", "all", "one"].includes(s.repeat)) s.repeat = "all";
  if (!["piel", "verde", "ambar", "cian", "rosa"].includes(s.theme)) s.theme = "piel";
  if (!SKINS.includes(s.skin)) s.skin = "clasica";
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
