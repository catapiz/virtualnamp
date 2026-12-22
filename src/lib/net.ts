/**
 * Lectura de datos de internet (feeds, directorios, APIs públicas).
 * En el escritorio pasa por el servidor local; en Android, por la red nativa (sin CORS);
 * en el navegador, directo (algunos servidores no lo permiten).
 */
import { CapacitorHttp } from "@capacitor/core";
import { isDesktop, radioUrl } from "./desktop";
import { isNative } from "./native";

export async function fetchText(url: string, timeoutMs = 15000, headers?: Record<string, string>): Promise<string> {
  if (isNative) {
    const res = await CapacitorHttp.get({ url, headers, responseType: "text", connectTimeout: timeoutMs, readTimeout: timeoutMs });
    if (res.status >= 400) throw new Error(`El servidor respondió con error ${res.status}`);
    return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(isDesktop ? radioUrl(url) : url, { signal: ctrl.signal, headers });
    if (!res.ok) throw new Error(`El servidor respondió con error ${res.status}`);
    return await res.text();
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("El servidor tardó demasiado en responder");
    if (!isDesktop && e instanceof TypeError) throw new Error("Ese servidor no deja leer sus datos desde el navegador. Prueba en la app de escritorio o de Android.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/** Igual, pero directo (para APIs que permiten CORS y no necesitan el servidor local). */
export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = data?.error?.message ?? data?.error_description ?? data?.error ?? data?.headers?.error_message;
      throw Object.assign(new Error(typeof msg === "string" ? msg : `El servidor respondió con error ${res.status}`), { status: res.status });
    }
    return data as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("El servidor tardó demasiado en responder");
    if (e instanceof TypeError) throw new Error("No hay conexión con el servicio. Revisa tu internet.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}
