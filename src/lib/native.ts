/** Puente con el código nativo de Android (solo existe dentro del APK de Capacitor). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface NativeTrack {
  id: string;
  uri: string;
  name: string;
  title: string;
  artist: string;
  album: string;
  /** Milisegundos. */
  duration: number;
  size: number;
  /** Carpeta relativa, p. ej. "Music/Salsa/". */
  folder: string;
  /** Segundos desde 1970. */
  modified: number;
  bitrate?: number;
}

export type MediaAction = "play" | "pause" | "next" | "prev" | "stop" | "seek";

interface NampMediaPlugin {
  scanAudio(opts: { musicFolderOnly: boolean }): Promise<{ tracks: NativeTrack[] }>;
  updateNowPlaying(opts: {
    title: string;
    artist: string;
    album: string;
    playing: boolean;
    live: boolean;
    duration: number;
    position: number;
  }): Promise<void>;
  stopNowPlaying(): Promise<void>;
  minimize(): Promise<void>;
  addListener(event: "mediaAction", fn: (e: { action: MediaAction; position?: number }) => void): Promise<PluginListenerHandle>;
}

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform();

export const NampMedia = registerPlugin<NampMediaPlugin>("NampMedia");

/** URL que el WebView puede leer para un content:// de Android. */
export function nativeFileUrl(uri: string): string {
  return Capacitor.convertFileSrc(uri);
}
