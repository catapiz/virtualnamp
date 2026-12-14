/**
 * Controles del sistema: pantalla de bloqueo y notificación en Android (Chrome o app nativa),
 * teclas multimedia del teclado y auriculares Bluetooth.
 */
import { isNative, NampMedia, type MediaAction } from "./native";

export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  artwork?: string;
  live: boolean;
}

export interface MediaHandlers {
  play(): void;
  pause(): void;
  stop(): void;
  next(): void;
  prev(): void;
  seekTo(t: number): void;
}

const ms = typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;

export function setupMediaSession(h: MediaHandlers): void {
  if (ms) {
    const set = (a: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, fn);
      } catch {
        /* acción no soportada */
      }
    };
    set("play", () => h.play());
    set("pause", () => h.pause());
    set("stop", () => h.stop());
    set("nexttrack", () => h.next());
    set("previoustrack", () => h.prev());
    set("seekto", (d) => d.seekTime != null && h.seekTo(d.seekTime));
  }
  if (isNative) {
    NampMedia.addListener("mediaAction", ({ action, position }: { action: MediaAction; position?: number }) => {
      if (action === "seek" && position != null) h.seekTo(position);
      else if (action === "play") h.play();
      else if (action === "pause") h.pause();
      else if (action === "next") h.next();
      else if (action === "prev") h.prev();
      else if (action === "stop") h.stop();
    }).catch(() => {});
  }
}

let last = "";

export function updateMediaSession(np: NowPlaying | null, playing: boolean, duration = 0, position = 0): void {
  if (ms) {
    try {
      if (!np) {
        ms.metadata = null;
        ms.playbackState = "none";
      } else {
        const key = `${np.title}|${np.artist}|${np.album}|${np.artwork}`;
        if (key !== last) {
          last = key;
          ms.metadata = new MediaMetadata({
            title: np.title,
            artist: np.live ? np.artist || "Radio en vivo" : np.artist,
            album: np.album,
            artwork: np.artwork ? [{ src: np.artwork, sizes: "512x512" }] : [{ src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }],
          });
        }
        ms.playbackState = playing ? "playing" : "paused";
        if (!np.live && duration > 0 && ms.setPositionState) {
          ms.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 });
        }
      }
    } catch {
      /* navegador sin soporte completo */
    }
  }
  if (isNative) {
    if (!np) NampMedia.stopNowPlaying().catch(() => {});
    else
      NampMedia.updateNowPlaying({
        title: np.title,
        artist: np.artist,
        album: np.album,
        playing,
        live: np.live,
        duration,
        position,
      }).catch(() => {});
  }
}
