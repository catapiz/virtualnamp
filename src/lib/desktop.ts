/**
 * Puente con la app de escritorio (Tauri, Mac y Linux). En el navegador y en Android no hace nada.
 *
 * El lado nativo lee las carpetas del computador y levanta un servidor local (127.0.0.1, con una
 * clave por sesión) que entrega las canciones y retransmite las radios.
 */
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { ByteSource } from "./id3";

export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface DesktopFile {
  /** Ruta relativa a la carpeta, con "/". */
  path: string;
  size: number;
  /** Milisegundos desde 1970. */
  mtime: number;
}

interface ServerInfo {
  port: number;
  token: string;
}

let server: ServerInfo | null = null;

/** Hay que llamarlo una vez antes de pedir direcciones de archivos o radios. */
export async function initDesktop(): Promise<void> {
  if (isDesktop && !server) server = await invoke<ServerInfo>("server_info");
}

/** Puerto del servidor local (para la dirección de vuelta de Spotify). */
export function serverPort(): number | undefined {
  return server?.port;
}

function base(path: string): string {
  if (!server) throw new Error("La app de escritorio aún no está lista");
  return `http://127.0.0.1:${server.port}${path}?t=${server.token}`;
}

export function musicDir(): Promise<string | null> {
  return invoke<string | null>("music_dir");
}

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  const r = await open({ directory: true, multiple: false, defaultPath, title: "Elige tu carpeta de música" });
  return typeof r === "string" ? r : null;
}

const AUDIO_EXTENSIONS = ["mp3", "m4a", "aac", "ogg", "oga", "opus", "flac", "wav", "weba", "webm", "mp4", "m4v", "mov", "mkv", "ogv"];

/** Selector nativo de archivos de audio (varios a la vez). */
export async function pickAudioFiles(defaultPath?: string): Promise<string[]> {
  const r = await open({
    multiple: true,
    defaultPath,
    title: "Elige tus canciones",
    filters: [{ name: "Música y video", extensions: AUDIO_EXTENSIONS }],
  });
  if (!r) return [];
  return Array.isArray(r) ? r : [r];
}

export interface PickedFile {
  /** Ruta absoluta. */
  path: string;
  size: number;
  mtime: number;
}

export function statFiles(paths: string[]): Promise<PickedFile[]> {
  return invoke<PickedFile[]>("stat_files", { paths });
}

export function scanDir(path: string): Promise<DesktopFile[]> {
  return invoke<DesktopFile[]>("scan_dir", { path });
}

export function allowRoots(paths: string[]): Promise<void> {
  return invoke("allow_roots", { paths });
}

export function joinPath(dir: string, rel: string): string {
  return dir.replace(/[\\/]+$/, "") + "/" + rel;
}

export function fileUrl(absPath: string): string {
  return `${base("/file")}&p=${encodeURIComponent(absPath)}`;
}

/** La radio pasa por el servidor local: suena aunque sea http:// o no permita CORS. */
export function radioUrl(url: string): string {
  return `${base("/radio")}&u=${encodeURIComponent(url)}`;
}

/** Archivo local leído por partes (para las etiquetas ID3) sin cargarlo entero. */
export class RemoteFile implements ByteSource {
  constructor(
    readonly url: string,
    readonly size: number,
  ) {}

  slice(start = 0, end = this.size): { arrayBuffer(): Promise<ArrayBuffer> } {
    const url = this.url;
    return {
      async arrayBuffer() {
        if (end <= start) return new ArrayBuffer(0);
        const res = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` } });
        if (!res.ok) throw new Error(`No se pudo leer el archivo (${res.status})`);
        return res.arrayBuffer();
      },
    };
  }
}
