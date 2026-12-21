/**
 * Nivelar el volumen entre canciones: mide el volumen promedio (RMS) de una canción y calcula
 * cuántos dB subirla o bajarla para que todas suenen parecido, sin pasarse del pico (no satura).
 */

/** Volumen promedio al que se llevan todas las canciones (dBFS RMS). */
export const TARGET_RMS_DB = -16;
const MAX_UP = 9;
const MAX_DOWN = -12;

/** Ajuste en dB para `channels` (muestras entre -1 y 1). Pura, para poder probarla. */
export function levelGainDb(channels: Float32Array[], target = TARGET_RMS_DB): number {
  const n = channels[0]?.length ?? 0;
  if (!n) return 0;
  // Con ~200 000 muestras alcanza para un promedio fiable y es rápido aun en canciones largas.
  const step = Math.max(1, Math.floor(n / 200_000));
  let sum = 0;
  let count = 0;
  let peak = 0;
  for (let i = 0; i < n; i += step) {
    let v = 0;
    for (const ch of channels) v += ch[i];
    v /= channels.length;
    sum += v * v;
    count++;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  const rms = Math.sqrt(sum / count);
  if (rms < 1e-5) return 0; // silencio
  const rmsDb = 20 * Math.log10(rms);
  let db = target - rmsDb;
  // Nunca subir tanto que el pico pase de 0 dBFS.
  if (peak > 0) db = Math.min(db, -20 * Math.log10(peak));
  db = Math.max(MAX_DOWN, Math.min(MAX_UP, db));
  return Math.round(db * 10) / 10;
}
