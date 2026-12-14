/** Ecualizador gráfico de 10 bandas: frecuencias y preajustes (dB, de -12 a +12). */

export const EQ_BANDS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000] as const;
export const EQ_LABELS = ["60", "170", "310", "600", "1K", "3K", "6K", "12K", "14K", "16K"];
export const EQ_MAX_DB = 12;

export const EQ_PRESETS: Record<string, number[]> = {
  Plano: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Graves +": [8, 6, 4, 2, 0, 0, 0, 0, 0, 0],
  "Agudos +": [0, 0, 0, 0, 0, 2, 4, 6, 7, 8],
  "Graves y agudos": [6, 4, 1, -1, -2, -1, 1, 4, 5, 6],
  Rock: [5, 3, -2, -4, -1, 2, 5, 6, 6, 6],
  Pop: [-1, 2, 4, 5, 3, 0, -1, -1, -1, -1],
  Salsa: [3, 2, 0, -1, 1, 3, 4, 4, 3, 2],
  Reggaetón: [7, 6, 2, 0, -1, 1, 2, 3, 3, 3],
  Vallenato: [2, 2, 1, 2, 3, 3, 2, 2, 1, 1],
  Electrónica: [6, 5, 1, -2, -1, 1, 1, 4, 5, 5],
  Jazz: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  Clásica: [0, 0, 0, 0, 0, 0, -3, -3, -3, -5],
  Voz: [-3, -2, 0, 3, 5, 5, 3, 1, 0, -2],
  Audífonos: [4, 3, 1, -1, -1, 1, 3, 4, 4, 4],
  Fiesta: [6, 5, 0, 0, 0, 0, 0, 0, 5, 6],
};

export interface EqState {
  enabled: boolean;
  preamp: number;
  bands: number[];
  preset: string;
}

export const DEFAULT_EQ: EqState = { enabled: true, preamp: 0, bands: [...EQ_PRESETS.Plano], preset: "Plano" };

export function sanitizeEq(x: unknown): EqState {
  const o = (x && typeof x === "object" ? x : {}) as Partial<EqState>;
  const bands =
    Array.isArray(o.bands) && o.bands.length === EQ_BANDS.length
      ? o.bands.map((v) => clampDb(Number(v)))
      : [...DEFAULT_EQ.bands];
  return {
    enabled: o.enabled !== false,
    preamp: clampDb(Number(o.preamp ?? 0)),
    bands,
    preset: typeof o.preset === "string" ? o.preset : "Personalizado",
  };
}

function clampDb(v: number): number {
  return Number.isFinite(v) ? Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, v)) : 0;
}
