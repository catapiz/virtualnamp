/**
 * YouTube y SoundCloud con sus reproductores oficiales (iframe). El audio no pasa por la app:
 * así lo exigen sus condiciones, y por eso el ecualizador, los efectos y el visualizador no
 * actúan sobre ellos. La app manda las órdenes (reproducir, pausa, posición, volumen) y recibe el
 * estado por postMessage, el canal que ofrecen ambos reproductores.
 */
import { Emitter } from "./emitter";
import type { EngineState } from "./engine";
import { fetchJson, fetchText } from "./net";

export type EmbedProvider = "youtube" | "soundcloud";

export interface EmbedItem {
  provider: EmbedProvider;
  /** YouTube: id del video (o "" si es solo una lista). SoundCloud: enlace de la canción o lista. */
  ref: string;
  /** YouTube: id de la lista de reproducción, si la hay. */
  list?: string;
  title: string;
  author?: string;
  thumb?: string;
  duration?: number;
}

export const embedKey = (e: EmbedItem) => `${e.provider}:${e.ref}${e.list ? `#${e.list}` : ""}`;

const YT_ID = /^[\w-]{11}$/;

/** Reconoce enlaces de YouTube (videos, shorts, listas, music.youtube) y de SoundCloud. */
export function parseEmbedUrl(raw: string): EmbedItem | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    return YT_ID.test(id) ? { provider: "youtube", ref: id, list: u.searchParams.get("list") ?? undefined, title: "Video de YouTube" } : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const list = u.searchParams.get("list") ?? undefined;
    let id = u.searchParams.get("v") ?? "";
    const m = /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
    if (m) id = m[1];
    if (YT_ID.test(id)) return { provider: "youtube", ref: id, list, title: "Video de YouTube" };
    if (list && /^[\w-]{10,}$/.test(list)) return { provider: "youtube", ref: "", list, title: "Lista de YouTube" };
    return null;
  }
  if (host === "soundcloud.com" || host === "on.soundcloud.com") {
    const path = u.pathname.replace(/\/+$/, "");
    if (path.split("/").filter(Boolean).length < (host === "on.soundcloud.com" ? 1 : 2)) return null;
    return { provider: "soundcloud", ref: `https://${u.hostname}${path}`, title: "SoundCloud" };
  }
  return null;
}

/** Título, autor y miniatura con oEmbed (sin cuenta ni clave). */
export async function describeEmbed(e: EmbedItem): Promise<EmbedItem> {
  const page =
    e.provider === "soundcloud" ? e.ref : e.ref ? `https://www.youtube.com/watch?v=${e.ref}` : `https://www.youtube.com/playlist?list=${e.list}`;
  const api = e.provider === "soundcloud" ? "https://soundcloud.com/oembed" : "https://www.youtube.com/oembed";
  try {
    const j = JSON.parse(await fetchText(`${api}?format=json&url=${encodeURIComponent(page)}`, 10000)) as { title?: string; author_name?: string; thumbnail_url?: string };
    return { ...e, title: j.title || e.title, author: j.author_name || e.author, thumb: j.thumbnail_url || e.thumb };
  } catch {
    return { ...e, thumb: e.thumb ?? (e.provider === "youtube" && e.ref ? `https://i.ytimg.com/vi/${e.ref}/hqdefault.jpg` : undefined) };
  }
}

/** Búsqueda en YouTube con la API oficial (necesita una clave de Google del usuario). */
export async function searchYouTube(q: string, key: string): Promise<EmbedItem[]> {
  const params = new URLSearchParams({ part: "snippet", type: "video", maxResults: "25", q, key, safeSearch: "moderate", videoEmbeddable: "true" });
  const data = await fetchJson<{ items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } } }> }>(
    `https://www.googleapis.com/youtube/v3/search?${params}`,
  ).catch((e: Error & { status?: number }) => {
    if (e.status === 400 || e.status === 403) throw new Error(`YouTube rechazó la búsqueda: ${e.message}. Revisa tu clave en ⚙ Ajustes → Servicios.`);
    throw e;
  });
  const dec = (s = "") => new DOMParser().parseFromString(s, "text/html").documentElement.textContent ?? s;
  return (data.items ?? [])
    .filter((i) => i.id?.videoId && YT_ID.test(i.id.videoId))
    .map((i) => ({ provider: "youtube" as const, ref: i.id!.videoId!, title: dec(i.snippet?.title) || "Video de YouTube", author: dec(i.snippet?.channelTitle), thumb: i.snippet?.thumbnails?.medium?.url }));
}

// ---------------------------------------------------------------------------
// Reproductor
// ---------------------------------------------------------------------------

const YT_ORIGIN = "https://www.youtube-nocookie.com";
const SC_ORIGIN = "https://w.soundcloud.com";

type EmbedEvents = {
  state: EngineState;
  time: number;
  ended: void;
  info: void;
  error: string;
};

export class EmbedPlayer extends Emitter<EmbedEvents> {
  state: EngineState = "stopped";
  currentTime = 0;
  duration = 0;
  item: EmbedItem | null = null;
  private host: HTMLElement | null = null;
  private frame: HTMLIFrameElement | null = null;
  private volume = 1;
  private listenTimer = 0;
  private ready = false;
  private queue: Array<() => void> = [];

  constructor() {
    super();
    window.addEventListener("message", (e) => this.onMessage(e));
  }

  /** Dónde va el reproductor (la ventana de video). */
  attach(host: HTMLElement): void {
    this.host = host;
  }

  get active(): boolean {
    return !!this.frame;
  }

  load(item: EmbedItem, volume: number): void {
    this.unload();
    this.item = item;
    this.volume = volume;
    this.currentTime = 0;
    this.duration = item.duration ?? 0;
    this.ready = false;
    const f = document.createElement("iframe");
    f.className = "embed-frame";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.title = item.provider === "youtube" ? "Reproductor de YouTube" : "Reproductor de SoundCloud";
    if (item.provider === "youtube") {
      const q = new URLSearchParams({ enablejsapi: "1", autoplay: "1", playsinline: "1", rel: "0", origin: location.origin, widget_referrer: location.origin });
      if (item.list) {
        q.set("list", item.list);
        if (!item.ref) q.set("listType", "playlist");
      }
      f.src = `${YT_ORIGIN}/embed/${item.ref || "videoseries"}?${q}`;
    } else {
      const q = new URLSearchParams({ url: item.ref, auto_play: "true", visual: "true", hide_related: "true", show_comments: "false", show_teaser: "false" });
      f.src = `${SC_ORIGIN}/player/?${q}`;
    }
    f.addEventListener("load", () => this.handshake());
    this.frame = f;
    (this.host ?? document.body).append(f);
    this.setState("loading");
  }

  unload(): void {
    clearInterval(this.listenTimer);
    this.frame?.remove();
    this.frame = null;
    this.item = null;
    this.ready = false;
    this.queue = [];
    if (this.state !== "stopped") this.setState("stopped");
  }

  play(): void {
    this.cmd(() => (this.item?.provider === "youtube" ? this.yt("playVideo") : this.sc("play")));
  }

  pause(): void {
    this.cmd(() => (this.item?.provider === "youtube" ? this.yt("pauseVideo") : this.sc("pause")));
  }

  stop(): void {
    this.cmd(() => {
      if (this.item?.provider === "youtube") this.yt("stopVideo");
      else {
        this.sc("pause");
        this.sc("seekTo", 0);
      }
    });
    this.currentTime = 0;
    this.setState("stopped");
    this.emit("time", 0);
  }

  seek(t: number): void {
    const s = Math.max(0, this.duration ? Math.min(t, this.duration - 1) : t);
    this.cmd(() => (this.item?.provider === "youtube" ? this.yt("seekTo", s, true) : this.sc("seekTo", Math.round(s * 1000))));
    this.currentTime = s;
    this.emit("time", s);
  }

  setVolume(v: number): void {
    this.volume = v;
    const pct = Math.round(Math.max(0, Math.min(1, v)) * 100);
    this.cmd(() => (this.item?.provider === "youtube" ? this.yt("setVolume", pct) : this.sc("setVolume", pct)));
  }

  // ---------------- Protocolo ----------------

  private cmd(fn: () => void): void {
    if (!this.frame) return;
    if (this.ready) fn();
    else this.queue.push(fn);
  }

  private post(msg: unknown, origin: string): void {
    this.frame?.contentWindow?.postMessage(JSON.stringify(msg), origin);
  }

  private yt(func: string, ...args: unknown[]): void {
    this.post({ event: "command", func, args, id: 1, channel: "widget" }, YT_ORIGIN);
  }

  private sc(method: string, value?: unknown): void {
    this.post(value === undefined ? { method } : { method, value }, SC_ORIGIN);
  }

  /** YouTube responde solo si la página le avisa que está escuchando (se repite hasta que conteste). */
  private handshake(): void {
    clearInterval(this.listenTimer);
    if (this.item?.provider !== "youtube") return;
    let n = 0;
    const hello = () => {
      this.post({ event: "listening", id: 1, channel: "widget" }, YT_ORIGIN);
      if (this.ready || ++n > 40) clearInterval(this.listenTimer);
    };
    hello();
    this.listenTimer = window.setInterval(hello, 250);
  }

  private becomeReady(): void {
    if (this.ready) return;
    this.ready = true;
    clearInterval(this.listenTimer);
    if (this.item?.provider === "youtube") this.yt("addEventListener", "onStateChange");
    else for (const ev of ["playProgress", "play", "pause", "finish", "error"]) this.sc("addEventListener", ev);
    this.setVolume(this.volume);
    if (this.item?.provider === "soundcloud") {
      this.sc("getDuration");
      this.sc("getCurrentSound");
    }
    const q = this.queue;
    this.queue = [];
    q.forEach((fn) => fn());
  }

  private onMessage(e: MessageEvent): void {
    if (!this.frame || e.source !== this.frame.contentWindow) return;
    if (e.origin !== YT_ORIGIN && e.origin !== "https://www.youtube.com" && e.origin !== SC_ORIGIN) return;
    let m: Record<string, unknown>;
    try {
      m = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (this.item?.provider === "youtube") this.onYouTube(m);
    else this.onSoundCloud(m);
  }

  private onYouTube(m: Record<string, unknown>): void {
    const ev = m.event;
    if (ev === "onReady" || ev === "initialDelivery") this.becomeReady();
    if (ev === "infoDelivery" || ev === "initialDelivery") {
      this.becomeReady();
      const info = (m.info ?? {}) as { currentTime?: number; duration?: number; playerState?: number; videoData?: { title?: string; author?: string; video_id?: string } };
      if (typeof info.duration === "number" && info.duration > 0) this.duration = info.duration;
      if (typeof info.currentTime === "number") {
        this.currentTime = info.currentTime;
        this.emit("time", info.currentTime);
      }
      if (typeof info.playerState === "number") this.ytState(info.playerState);
      const vd = info.videoData;
      if (vd?.title && this.item && (vd.title !== this.item.title || vd.author !== this.item.author)) {
        this.item.title = vd.title;
        this.item.author = vd.author || this.item.author;
        if (vd.video_id && YT_ID.test(vd.video_id) && this.item.list) this.item.thumb = `https://i.ytimg.com/vi/${vd.video_id}/hqdefault.jpg`;
        this.emit("info", undefined);
      }
    } else if (ev === "onStateChange" && typeof m.info === "number") this.ytState(m.info);
    else if (ev === "onError") {
      const code = Number(m.info);
      this.setState("error");
      this.emit(
        "error",
        code === 101 || code === 150 || code === 152 || code === 153
          ? "El dueño de este video no permite verlo fuera de YouTube"
          : code === 100
            ? "Ese video no existe o es privado"
            : "YouTube no pudo reproducir este video",
      );
    }
  }

  /** -1 sin empezar, 0 terminó, 1 suena, 2 pausa, 3 cargando, 5 en cola. */
  private ytState(s: number): void {
    if (s === 1) this.setState("playing");
    else if (s === 2) this.setState("paused");
    else if (s === 3) this.setState("loading");
    else if (s === 0) {
      this.setState("stopped");
      this.emit("ended", undefined);
    }
  }

  private onSoundCloud(m: Record<string, unknown>): void {
    const method = m.method;
    const v = m.value as Record<string, unknown> | number | undefined;
    if (method === "ready") this.becomeReady();
    else if (method === "playProgress" && v && typeof v === "object") {
      const pos = Number(v.currentPosition);
      if (Number.isFinite(pos)) {
        this.currentTime = pos / 1000;
        this.emit("time", this.currentTime);
      }
      if (this.state !== "playing") this.setState("playing");
    } else if (method === "play") this.setState("playing");
    else if (method === "pause") this.setState("paused");
    else if (method === "finish") {
      this.setState("stopped");
      this.emit("ended", undefined);
    } else if (method === "error") {
      this.setState("error");
      this.emit("error", "SoundCloud no pudo reproducir esto");
    } else if (method === "getDuration" && typeof v === "number" && v > 0) this.duration = v / 1000;
    else if (method === "getCurrentSound" && v && typeof v === "object" && this.item) {
      const s = v as { title?: string; user?: { username?: string }; artwork_url?: string; duration?: number };
      if (s.title) this.item.title = s.title;
      if (s.user?.username) this.item.author = s.user.username;
      if (s.artwork_url) this.item.thumb = s.artwork_url;
      if (s.duration) this.duration = s.duration / 1000;
      this.emit("info", undefined);
    }
  }

  private setState(s: EngineState): void {
    if (s === this.state) return;
    this.state = s;
    this.emit("state", s);
  }
}
