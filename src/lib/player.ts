/** Controlador: une biblioteca, emisoras, lista de reproducción y motor de audio. */
import { AudioEngine, type EngineState } from "./engine";
import { Emitter } from "./emitter";
import { displayName, uid } from "./format";
import { dbGet, dbPut } from "./db";
import { formatTime } from "./format";
import { readMeta } from "./id3";
import { fromTags, parseLrc, type Lyrics } from "./lyrics";
import { readVorbisTags } from "./vorbis";
import { isDesktop, radioUrl } from "./desktop";
import { Library, type OpenedTrack, type Track } from "./library";
import { setupMediaSession, updateMediaSession } from "./mediaSession";
import { countClick } from "./radioBrowser";
import { isPlaylistUrl, parseStationList, RadioStore, type Station } from "./radios";
import { PodcastStore, type Episode, type Feed } from "./podcasts";
import { EmbedPlayer, embedKey, type EmbedItem } from "./embeds";
import type { RemoteTrack } from "./freeMusic";
import { Sequencer } from "./sequencer";
import { loadSettings, saveSettings, SKINS, type Settings } from "./settings";

export type PlayItem =
  | { kind: "track"; track: Track }
  | { kind: "radio"; station: Station }
  | { kind: "episode"; feed: Feed; ep: Episode }
  /** YouTube o SoundCloud con su reproductor oficial. */
  | { kind: "embed"; e: EmbedItem }
  /** Canción de internet (música libre) que suena por el motor de la app. */
  | { kind: "stream"; s: RemoteTrack };
export type ContextKind = "library" | "playlist" | "radios" | "search" | "podcasts" | "online";

export interface PlaylistEntry {
  key: string;
  track?: string;
  station?: Station;
  embed?: EmbedItem;
  remote?: RemoteTrack;
}

/** Elemento que se puede agregar a la lista. */
export type EntryData = Omit<PlaylistEntry, "key">;

export interface NowInfo {
  title: string;
  artist: string;
  album: string;
  live: boolean;
  kbps?: number;
  khz?: number;
  channels?: number;
  codec?: string;
  duration?: number;
}

type PlayerEvents = {
  change: void;
  track: void;
  state: EngineState;
  time: number;
  toast: string;
  playlist: void;
  settings: void;
  lyrics: void;
  wave: void;
  marks: void;
  sleep: void;
};

const STATE_KEY = "virtualnamp.state.v1";
const LISTS_KEY = "virtualnamp.lists.v1";
const MARKS_KEY = "virtualnamp.marks.v1";
const POS_KEY = "virtualnamp.positions.v1";
/** Pistas más largas que esto recuerdan dónde ibas (audiolibros, mezclas, podcasts). */
const LONG_TRACK = 20 * 60;

/** Lista de reproducción guardada con nombre. */
export interface SavedList {
  id: string;
  name: string;
  items: Array<{ track?: string; station?: Station }>;
  updated: number;
}

export class Player extends Emitter<PlayerEvents> {
  readonly engine = new AudioEngine();
  readonly library = new Library();
  readonly radios = new RadioStore();
  readonly podcasts = new PodcastStore();
  /** Reproductor oficial de YouTube / SoundCloud (cuando suena uno de ellos). */
  readonly embed = new EmbedPlayer();
  private onlineItems = new Map<string, PlayItem>();
  settings: Settings = loadSettings();
  playlist: PlaylistEntry[] = [];
  lists: SavedList[] = loadLists();

  context: ContextKind | null = null;
  current: { key: string; item: PlayItem } | null = null;
  info: NowInfo | null = null;
  cover?: string;
  error?: string;
  /** Letra de lo que suena: undefined mientras se busca, null si no hay. */
  lyrics: Lyrics | null | undefined = null;
  /** Forma de onda de la pista que suena (null si no hay). */
  wave: Uint8Array | null = null;
  /** Marcadores por pista: segundos. */
  private marks: Record<string, number[]> = loadJson(MARKS_KEY, {});
  /** Dónde ibas en cada pista larga. */
  private positions: Record<string, number> = loadJson(POS_KEY, {});
  /** Segundo en el que debe empezar la próxima carga (al seguir donde ibas). */
  private resumeAt: { key: string; t: number } | null = null;
  private lastPosSave = 0;

  private trackSeq = new Sequencer();
  private stationSeq = new Sequencer();
  private episodeSeq = new Sequencer();
  private searchItems = new Map<string, Station>();
  private objectUrl?: string;
  private loadToken = 0;
  private failures = 0;
  private saveTimer = 0;

  constructor() {
    super();
    this.library.notify = (m) => this.emit("toast", m);
    // App de escritorio en Mac: ver "modo decode" en engine.ts.
    this.engine.decode =
      (isDesktop && /Mac/i.test(navigator.platform || navigator.userAgent)) || localStorage.getItem("virtualnamp.decode") === "1";
    const e = this.engine;
    e.setVolume(this.settings.volume);
    e.setBalance(this.settings.balance);
    e.setEq(this.settings.eq);
    e.setFx(this.settings.fx);
    e.setRate(this.settings.speed);
    e.compat = this.settings.compat;
    this.trackSeq.shuffle = this.settings.shuffle;
    this.trackSeq.repeat = this.settings.repeat;
    this.stationSeq.repeat = "all";

    e.on("state", (s) => {
      if (this.isEmbed) return;
      this.xfading = false;
      if (s === "playing") {
        this.failures = 0;
        this.error = undefined;
      }
      this.emit("state", s);
      this.syncMediaSession();
    });
    e.on("time", (t) => {
      if (this.isEmbed) return;
      this.emit("time", t);
      // Cada 5 s se guarda dónde vas (por si la app se cierra de golpe).
      if (Math.abs(t - this.lastPosSave) > 5 && this.engine.state === "playing") {
        this.lastPosSave = t;
        this.rememberPosition();
        this.schedulePersist();
      }
      this.countPlay(t);
      this.maybeCrossfade(t);
    });
    e.on("duration", (d) => {
      const cur = this.current;
      if (cur?.item.kind === "track" && d > 0 && this.info) {
        this.info.duration = d;
        const known = cur.item.track.duration;
        if (!known || Math.abs(known - d) > 1.5) this.library.update(cur.item.track.id, { duration: d });
        this.emit("track", undefined);
        this.syncMediaSession();
      }
    });
    e.on("ended", () => {
      if (this.isEmbed) return;
      if (this.sleepEnd) return this.sleepNow();
      this.next(true);
    });
    // YouTube y SoundCloud: sus avisos pasan por los mismos eventos que el motor.
    const em = this.embed;
    em.on("state", (s) => {
      if (!this.isEmbed) return;
      if (s === "playing") {
        this.failures = 0;
        this.error = undefined;
      }
      this.emit("state", s);
      this.syncMediaSession();
    });
    em.on("time", (t) => this.isEmbed && this.emit("time", t));
    em.on("ended", () => {
      if (!this.isEmbed) return;
      if (this.sleepEnd) return this.sleepNow();
      this.next(true);
    });
    em.on("info", () => {
      const it = this.current?.item;
      if (it?.kind !== "embed" || !this.info) return;
      this.info.title = it.e.title;
      this.info.artist = it.e.author ?? this.info.artist;
      this.info.duration = em.duration || undefined;
      this.cover = it.e.thumb ?? this.cover;
      this.emit("track", undefined);
      this.syncMediaSession();
    });
    em.on("error", (msg) => {
      if (!this.isEmbed) return;
      this.error = msg;
      this.emit("toast", msg);
      this.emit("change", undefined);
      this.skipAfterError();
    });
    // Un archivo que resultó tener imagen (un .webm, por ejemplo) queda marcado como video.
    e.on("video", (has) => {
      const cur = this.current?.item;
      if (has && cur?.kind === "track" && !cur.track.video) {
        cur.track.video = true;
        this.library.update(cur.track.id, { video: true });
      }
    });
    e.on("error", (msg) => {
      this.error = msg;
      this.emit("toast", msg);
      this.emit("change", undefined);
      this.skipAfterError();
    });

    this.radios.subscribe(() => {
      if (this.context === "radios") this.stationSeq.setList(this.radios.all.map((s) => s.id), this.current?.key);
      this.emit("change", undefined);
    });
    this.library.subscribe(() => this.emit("change", undefined));

    setupMediaSession({
      play: () => this.remote("play"),
      pause: () => this.remote("pause"),
      stop: () => this.remote("stop"),
      next: () => this.remote("next"),
      prev: () => this.remote("prev"),
      seekTo: (t) => this.seek(t),
    });
    this.restore();
    window.addEventListener("pagehide", () => this.persist());
  }

  private lastRemote = 0;
  /**
   * Órdenes de fuera de la ventana (teclas multimedia, bandeja, pantalla de bloqueo). Una misma
   * tecla puede llegar dos veces (por el sistema y por las teclas globales): se atiende una sola.
   */
  remote(action: "play" | "pause" | "toggle" | "stop" | "next" | "prev" | "volup" | "voldown"): void {
    const now = performance.now();
    if (action !== "volup" && action !== "voldown") {
      if (now - this.lastRemote < 350) return;
      this.lastRemote = now;
    }
    if (action === "play") void this.play();
    else if (action === "pause") this.pause();
    else if (action === "toggle") this.toggle();
    else if (action === "stop") this.stop();
    else if (action === "next") this.next();
    else if (action === "prev") this.prev();
    else this.set("volume", Math.max(0, Math.min(1, this.settings.volume + (action === "volup" ? 0.05 : -0.05))));
  }

  // -------------------------------------------------------------------------
  // Reproducción
  // -------------------------------------------------------------------------

  /** Empieza a reproducir `startKey` dentro de una lista (biblioteca filtrada, lista, radios...). */
  playIn(context: ContextKind, keys: string[], startKey: string, searchResults?: Station[]): void {
    if (searchResults) {
      this.searchItems.clear();
      for (const s of searchResults) if (s.uuid) this.searchItems.set(s.uuid, s);
    }
    this.context = context;
    const seq = this.seqFor(context);
    seq.setList(keys, startKey);
    seq.jumpTo(startKey);
    this.loadKey(startKey);
  }

  private seqFor(ctx: ContextKind | null): Sequencer {
    if (ctx === "podcasts") return this.episodeSeq;
    return ctx === "radios" || ctx === "search" ? this.stationSeq : this.trackSeq;
  }

  private resolve(key: string, ctx = this.context): PlayItem | null {
    switch (ctx) {
      case "library": {
        const t = this.library.get(key);
        return t ? { kind: "track", track: t } : null;
      }
      case "radios": {
        const s = this.radios.get(key);
        return s ? { kind: "radio", station: s } : null;
      }
      case "search": {
        const s = this.searchItems.get(key);
        return s ? { kind: "radio", station: s } : null;
      }
      case "podcasts": {
        const f = this.podcasts.episode(key);
        return f ? { kind: "episode", feed: f.feed, ep: f.ep } : null;
      }
      case "online":
        return this.onlineItems.get(key) ?? null;
      case "playlist": {
        const e = this.playlist.find((p) => p.key === key);
        if (!e) return null;
        if (e.station) return { kind: "radio", station: e.station };
        if (e.embed) return { kind: "embed", e: e.embed };
        if (e.remote) return { kind: "stream", s: e.remote };
        const t = e.track ? this.library.get(e.track) : undefined;
        return t ? { kind: "track", track: t } : null;
      }
      default:
        return null;
    }
  }

  private async loadKey(key: string): Promise<void> {
    const item = this.resolve(key);
    if (!item) {
      this.engine.fadeNext = 0;
      this.emit("toast", "Ese elemento ya no está disponible");
      this.skipAfterError();
      return;
    }
    await this.loadItem(key, item);
  }

  private setInfo(item: PlayItem): void {
    if (item.kind === "track") {
      const t = item.track;
      this.info = {
        title: t.title,
        artist: t.artist,
        album: t.album,
        live: false,
        kbps: t.bitrate,
        khz: t.sampleRate ? Math.round(t.sampleRate / 1000) : undefined,
        channels: t.channels,
        codec: (t.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || undefined,
        duration: t.duration,
      };
    } else if (item.kind === "embed") {
      const e = item.e;
      this.info = {
        title: e.title,
        artist: e.author ?? "",
        album: e.provider === "youtube" ? "YouTube" : "SoundCloud",
        live: false,
        codec: e.provider === "youtube" ? "YOUTUBE" : "SOUNDCLOUD",
        duration: e.duration,
      };
    } else if (item.kind === "stream") {
      const s = item.s;
      this.info = {
        title: s.title,
        artist: s.artist ?? "",
        album: s.album ?? (s.source === "archive" ? "Internet Archive" : "Jamendo"),
        live: false,
        codec: "MP3",
        duration: s.duration,
      };
    } else if (item.kind === "episode") {
      const { feed, ep } = item;
      this.info = {
        title: ep.title,
        artist: feed.title,
        album: feed.author ? `Podcast · ${feed.author}` : "Podcast",
        live: false,
        codec: (ep.url.split("?")[0].match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? "").toUpperCase() || undefined,
        duration: ep.duration,
      };
    } else {
      const s = item.station;
      this.info = {
        title: s.name,
        artist: [s.country, s.tags?.split(",").slice(0, 3).join(", ")].filter(Boolean).join(" · "),
        album: "Radio en vivo",
        live: true,
        kbps: s.bitrate,
        codec: s.codec,
      };
    }
  }

  private async loadItem(key: string, item: PlayItem): Promise<void> {
    this.rememberPosition();
    const token = ++this.loadToken;
    this.lastPosSave = 0;
    this.wave = null;
    this.emit("wave", undefined);
    // YouTube / SoundCloud: se quita el reproductor oficial si lo que sigue es otra cosa, y al revés.
    if (item.kind === "embed") this.engine.stop();
    else this.embed.unload();
    this.current = { key, item };
    this.error = undefined;
    this.setInfo(item);
    this.releaseUrls();
    this.emit("track", undefined);
    this.schedulePersist();

    if (item.kind === "track") {
      let media: OpenedTrack;
      try {
        media = await this.library.open(item.track);
      } catch (e) {
        if (token !== this.loadToken) return;
        this.engine.fadeNext = 0;
        this.engine.clear();
        this.error = (e as Error).message || "No se pudo abrir la canción";
        this.emit("toast", this.error);
        this.emit("change", undefined);
        this.skipAfterError();
        return;
      }
      if (token !== this.loadToken) {
        if (media.revoke) URL.revokeObjectURL(media.url);
        return;
      }
      if (media.revoke) this.objectUrl = media.url;
      const tr = item.track;
      this.engine.prepareLevel(this.gainFor(tr));
      const loaded = this.engine.load(media.url, false, media.url, tr.size, tr.duration, !!tr.video || media.type?.startsWith("video/"));
      if (this.settings.level && tr.gainDb == null) void loaded.then((ok) => ok && this.measure(token, tr, media.url));
      // Seguir donde ibas: al reabrir la app o en una pista larga que quedó a medias.
      const saved = this.resumeAt?.key === key ? this.resumeAt.t : this.settings.resume ? this.positions[tr.id] : undefined;
      this.resumeAt = null;
      if (saved && saved > 3) {
        void loaded.then((ok) => {
          if (!ok || token !== this.loadToken) return;
          this.engine.seek(saved);
          this.emit("toast", `Sigue donde ibas: ${formatTime(saved)}`);
        });
      }
      if (this.settings.showWave && !tr.video) void loaded.then((ok) => (ok ? this.loadWave(token, tr, media.url) : undefined));
      // Carátula, letra, ReplayGain y datos exactos del archivo, sin frenar el arranque.
      this.lyrics = undefined;
      this.emit("lyrics", undefined);
      const sidecar = this.library.sidecarLyrics(tr).catch(() => null);
      let tags: Promise<{ lyrics?: string; syncedLyrics?: Array<{ time: number; text: string }>; rgTrack?: number; rgAlbum?: number } | null>;
      if (/\.mp3$/i.test(tr.name) || media.type === "audio/mpeg") {
        tags = readMeta(media.src, { cover: true }).then((m) => {
          if (token !== this.loadToken || !this.info) return m;
          if (m.cover) this.cover = URL.createObjectURL(new Blob([m.cover.data as BlobPart], { type: m.cover.mime }));
          if (m.bitrate) this.info.kbps = m.bitrate;
          if (m.sampleRate) this.info.khz = Math.round(m.sampleRate / 1000);
          if (m.channels) this.info.channels = m.channels;
          this.emit("track", undefined);
          this.syncMediaSession();
          return m;
        });
      } else if (/\.(flac|ogg|oga|opus)$/i.test(tr.name)) tags = readVorbisTags(media.src);
      else tags = Promise.resolve(null);
      void Promise.all([sidecar, tags.catch(() => null)]).then(([side, tag]) => {
        if (token !== this.loadToken) return;
        // Ganancia del archivo: se guarda para aplicarla desde el comienzo la próxima vez.
        if (tag && (tag.rgTrack !== tr.rgTrack || tag.rgAlbum !== tr.rgAlbum)) {
          tr.rgTrack = tag.rgTrack;
          tr.rgAlbum = tag.rgAlbum;
          this.library.update(tr.id, { rgTrack: tag.rgTrack, rgAlbum: tag.rgAlbum });
          this.engine.setLevel(this.gainFor(tr));
        }
        // Letra: el .lrc con tiempos manda; luego la de la canción; luego el .lrc/.txt sin tiempos.
        const fromFile = side ? parseLrc(side) : null;
        const fromTag = tag ? fromTags(tag) : null;
        this.lyrics = (fromFile?.synced ? fromFile : null) ?? (fromTag?.synced ? fromTag : null) ?? fromTag ?? fromFile ?? null;
        this.emit("lyrics", undefined);
      });
    } else if (item.kind === "embed") {
      this.lyrics = null;
      this.emit("lyrics", undefined);
      this.cover = item.e.thumb;
      this.embed.load(item.e, this.settings.volume);
    } else if (item.kind === "stream") {
      this.lyrics = null;
      this.emit("lyrics", undefined);
      const s = item.s;
      this.cover = s.cover;
      this.engine.prepareLevel(0);
      // En el escritorio pasa por el servidor local (deja adelantar y analizar el audio).
      await this.engine.load(isDesktop ? radioUrl(s.url) : s.url, false, s.url, 0, s.duration ?? 0);
    } else if (item.kind === "episode") {
      this.lyrics = null;
      this.emit("lyrics", undefined);
      const { feed, ep } = item;
      this.cover = feed.image;
      this.engine.prepareLevel(0);
      // En el escritorio pasa por el servidor local (sirve http:// y deja adelantar).
      const loaded = this.engine.load(isDesktop ? radioUrl(ep.url) : ep.url, false, ep.url, ep.size ?? 0, ep.duration ?? 0, !!ep.type?.startsWith("video/"));
      const saved = this.settings.resume ? this.positions[ep.id] : undefined;
      if (saved && saved > 3) {
        void loaded.then((ok) => {
          if (!ok || token !== this.loadToken) return;
          this.engine.seek(saved);
          this.emit("toast", `Sigue donde ibas: ${formatTime(saved)}`);
        });
      }
    } else {
      this.lyrics = null;
      this.emit("lyrics", undefined);
      const st = item.station;
      let url = st.url;
      if (isPlaylistUrl(url)) url = (await resolvePlaylist(url)) ?? url;
      if (token !== this.loadToken) return;
      // En la app de escritorio la radio pasa por el servidor local (si falla, se intenta directo).
      this.engine.prepareLevel(0);
      const ok = await this.engine.load(isDesktop ? radioUrl(url) : url, true, url);
      if (ok && st.uuid) countClick(st.uuid);
    }
  }

  private counted = -1;
  /** Cuenta una reproducción cuando se escuchó la mitad de la canción o 30 s. */
  private countPlay(t: number): void {
    const cur = this.current;
    if (cur?.item.kind !== "track" || this.counted === this.loadToken || this.engine.state !== "playing") return;
    const d = this.engine.duration;
    if (t < Math.min(30, d > 0 ? d / 2 : 30)) return;
    this.counted = this.loadToken;
    const t0 = this.library.get(cur.item.track.id);
    if (t0) this.library.update(t0.id, { plays: (t0.plays ?? 0) + 1, lastPlayed: Date.now() });
  }

  /**
   * Ajuste de volumen de una canción: el ReplayGain del archivo si lo trae (y está activado), si no
   * el volumen medido por la app (NIVELAR), si no nada.
   */
  gainFor(tr: Track): number {
    const mode = this.settings.replayGain;
    const rg = mode === "album" ? (tr.rgAlbum ?? tr.rgTrack) : mode === "track" ? (tr.rgTrack ?? tr.rgAlbum) : undefined;
    if (rg != null) return rg;
    return this.settings.level ? (tr.gainDb ?? 0) : 0;
  }

  /** Forma de onda: guardada de antes o calculada (una vez) a partir del archivo. */
  private async loadWave(token: number, tr: Track, url: string): Promise<void> {
    const key = `wave:${tr.id}:${tr.size}`;
    let w = await dbGet<Uint8Array>("kv", key).catch(() => undefined);
    if (!w) {
      // Muy grandes no: habría que decodificarlas enteras en memoria.
      if (tr.size > 60 * 1024 * 1024 || (tr.duration ?? 0) > 20 * 60) return;
      await new Promise((r) => setTimeout(r, 900));
      if (token !== this.loadToken) return;
      w = (await this.engine.wave(url)) ?? undefined;
      if (!w) return;
      void dbPut("kv", w, key).catch(() => {});
    }
    if (token !== this.loadToken) return;
    this.wave = w;
    this.emit("wave", undefined);
  }

  // ---------------- Marcadores ----------------

  private currentTrackId(): string | undefined {
    const it = this.current?.item;
    return it?.kind === "track" ? it.track.id : undefined;
  }

  marksFor(id = this.currentTrackId()): number[] {
    return id ? (this.marks[id] ?? []) : [];
  }

  /** Marca el segundo actual (tecla M). */
  addMark(): void {
    const id = this.currentTrackId();
    if (!id) return void this.emit("toast", "Los marcadores son para canciones y videos, no para radios");
    const t = Math.round(this.engine.currentTime * 10) / 10;
    const list = this.marksFor(id).filter((x) => Math.abs(x - t) > 1);
    this.marks[id] = [...list, t].sort((a, b) => a - b).slice(0, 50);
    this.saveMarks();
    this.emit("toast", `Marcador en ${formatTime(t)}`);
  }

  removeMark(t: number, id = this.currentTrackId()): void {
    if (!id) return;
    this.marks[id] = this.marksFor(id).filter((x) => x !== t);
    if (!this.marks[id].length) delete this.marks[id];
    this.saveMarks();
  }

  /** Salta al marcador anterior o siguiente (teclas , y .). */
  jumpMark(dir: 1 | -1): void {
    const list = this.marksFor();
    if (!list.length) return void this.emit("toast", "Esta pista no tiene marcadores: pon uno con la tecla M");
    const t = this.engine.currentTime;
    const target = dir > 0 ? list.find((x) => x > t + 0.5) : [...list].reverse().find((x) => x < t - 1.5);
    if (target == null) return void this.emit("toast", dir > 0 ? "No hay más marcadores adelante" : "No hay marcadores antes");
    this.seek(target);
  }

  private saveMarks(): void {
    saveJson(MARKS_KEY, this.marks);
    this.emit("marks", undefined);
  }

  /** Guarda dónde vas en una pista larga (o lo borra si ya casi terminó). */
  private rememberPosition(): void {
    const it = this.current?.item;
    const ep = it?.kind === "episode" ? it.ep : undefined;
    const id = ep ? ep.id : this.currentTrackId();
    const d = this.engine.duration;
    if (!id || !d || !this.engine.src) return;
    const t = this.engine.currentTime;
    const had = id in this.positions;
    // Episodio casi terminado: queda como escuchado.
    if (ep && t >= d - 60 && d > 60 && !this.podcasts.done.has(ep.id)) this.podcasts.markDone(ep.id);
    if ((d >= LONG_TRACK || ep) && t > 30 && t < d - 30) this.positions[id] = Math.round(t);
    else if (had) delete this.positions[id];
    else return;
    // Solo las 300 más recientes.
    const keys = Object.keys(this.positions);
    if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete this.positions[k];
    saveJson(POS_KEY, this.positions);
  }

  /** Mide el volumen de la canción (una sola vez) para nivelarla con las demás. */
  private measure(token: number, tr: Track, url: string): void {
    // Muy grandes no: habría que decodificarlas enteras en memoria.
    if (tr.size > 40 * 1024 * 1024 || (tr.duration ?? 0) > 15 * 60) return;
    setTimeout(async () => {
      if (token !== this.loadToken) return;
      const db = await this.engine.measureLevel(url);
      if (db == null) return;
      this.library.update(tr.id, { gainDb: db });
      tr.gainDb = db;
      if (token === this.loadToken && this.settings.level) this.engine.setLevel(this.gainFor(tr));
    }, 1200);
  }

  /** Ya se pidió la transición y la canción nueva aún no empieza a cargar. */
  private xfading = false;
  /** Al acercarse el final de una canción empieza la siguiente con transición suave. */
  private maybeCrossfade(t: number): void {
    const secs = this.settings.crossfade;
    const cur = this.current;
    if (!secs || cur?.item.kind !== "track" || this.xfading || !this.engine.canCrossfade || this.sleepEnd) return;
    const d = this.engine.duration;
    if (!d || d < secs * 2 + 4) return;
    if ((d - t) / this.engine.speed > secs) return;
    const seq = this.seqFor(this.context);
    if (!seq.hasNext(true) || seq.repeat === "one") return;
    this.xfading = true;
    this.engine.fadeNext = secs;
    this.next(true);
  }

  /** Tras un error salta a la siguiente pista (máx. 5 seguidas) para no quedarse trabado. */
  private skipAfterError(): void {
    if (!this.current || this.current.item.kind === "radio") return;
    this.failures++;
    const seq = this.seqFor(this.context);
    if (this.failures >= Math.min(5, seq.list.length)) return;
    const token = this.loadToken;
    setTimeout(() => {
      if (token === this.loadToken) this.next(true);
    }, 1200);
  }

  async play(): Promise<void> {
    if (!this.current) {
      // Nada elegido: empieza la lista de reproducción o la biblioteca.
      if (this.playlist.length) this.playIn("playlist", this.playlist.map((p) => p.key), this.playlist[0].key);
      else {
        const first = this.library.list[0];
        if (first) this.playIn("library", this.library.list.map((t) => t.id), first.id);
      }
      return;
    }
    if (this.isEmbed) {
      if (!this.embed.active || this.embed.state === "error") await this.loadItem(this.current.key, this.current.item);
      else this.embed.play();
      return;
    }
    if (!this.engine.src || this.engine.state === "error") {
      await this.loadItem(this.current.key, this.current.item);
      return;
    }
    await this.engine.play();
  }

  pause(): void {
    if (this.isEmbed) this.embed.pause();
    else this.engine.pause();
  }

  // ---- Lo que suena, venga del motor o de un reproductor oficial (YouTube/SoundCloud) ----

  get isEmbed(): boolean {
    return this.current?.item.kind === "embed";
  }
  get state(): EngineState {
    return this.isEmbed ? this.embed.state : this.engine.state;
  }
  get position(): number {
    return this.isEmbed ? this.embed.currentTime : this.engine.currentTime;
  }
  get duration(): number {
    return this.isEmbed ? this.embed.duration : this.engine.duration;
  }

  toggle(): void {
    const s = this.state;
    if (s === "playing" || s === "loading") this.pause();
    else this.play();
  }

  stop(): void {
    if (this.isEmbed) this.embed.stop();
    else this.engine.stop();
    this.syncMediaSession();
  }

  next(auto = false): void {
    const seq = this.seqFor(this.context);
    // "Quitar al terminar": la canción que acaba de sonar sale de la lista.
    const done = auto && this.settings.removePlayed && this.context === "playlist" ? this.current?.key : undefined;
    const key = seq.next(auto);
    if (!key) this.engine.stop();
    else void this.loadKey(key);
    if (done && done !== key) this.removeFromPlaylist([done], false);
  }

  prev(): void {
    if (this.current?.item.kind === "track" && this.engine.currentTime > 3) {
      this.engine.seek(0);
      return;
    }
    const key = this.seqFor(this.context).prev();
    if (key) this.loadKey(key);
  }

  seek(t: number): void {
    if (this.isEmbed) this.embed.seek(t);
    else this.engine.seek(t);
    this.syncMediaSession();
  }

  /** Reproduce resultados de internet (YouTube, SoundCloud, música libre) en orden. */
  playItems(items: PlayItem[], start = 0): void {
    this.onlineItems.clear();
    const keys = items.map((it, i) => {
      const k = `o${i}:${it.kind === "embed" ? embedKey(it.e) : it.kind === "stream" ? it.s.id : i}`;
      this.onlineItems.set(k, it);
      return k;
    });
    if (keys[start]) this.playIn("online", keys, keys[start]);
  }

  isCurrent(ctx: ContextKind, key: string): boolean {
    return !!this.current && this.context === ctx && this.current.key === key;
  }

  /** ¿Está sonando esta pista o emisora, venga de donde venga? */
  isPlayingItem(match: { trackId?: string; stationUrl?: string; onlineId?: string }): boolean {
    const it = this.current?.item;
    if (!it) return false;
    if (match.onlineId) return (it.kind === "embed" && embedKey(it.e) === match.onlineId) || (it.kind === "stream" && it.s.id === match.onlineId);
    if (match.trackId) return it.kind === "track" && it.track.id === match.trackId;
    if (match.stationUrl) return it.kind === "radio" && it.station.url === match.stationUrl;
    return false;
  }

  private releaseUrls(): void {
    const old = this.objectUrl;
    // Durante una transición la canción anterior sigue sonando unos segundos más.
    if (old) setTimeout(() => URL.revokeObjectURL(old), this.engine.fadeNext ? (this.engine.fadeNext + 2) * 1000 : 0);
    if (this.cover) URL.revokeObjectURL(this.cover);
    this.objectUrl = undefined;
    this.cover = undefined;
  }

  private syncMediaSession(): void {
    const i = this.info;
    const st = this.state;
    if (!i || st === "stopped" || st === "error") {
      updateMediaSession(i && st !== "error" ? { ...i, artwork: this.cover } : null, false);
      return;
    }
    const it = this.current?.item;
    const station = it?.kind === "radio" ? it.station : undefined;
    updateMediaSession(
      { title: i.title, artist: i.artist, album: i.album, live: i.live, artwork: this.cover ?? station?.favicon },
      st === "playing" || st === "loading",
      this.duration,
      this.position,
    );
  }

  // -------------------------------------------------------------------------
  // Temporizador para apagar
  // -------------------------------------------------------------------------

  /** Hora (ms) a la que se apaga, o null. */
  sleepAt: number | null = null;
  /** Apagar al terminar la canción que suena. */
  sleepEnd = false;
  private sleepTimer = 0;
  private sleepFading = false;

  /** minutos > 0: apaga en ese tiempo (bajando el volumen el último medio minuto); "end": al terminar la canción; 0: cancela. */
  setSleep(minutes: number | "end"): void {
    clearInterval(this.sleepTimer);
    this.restoreSleepVolume();
    this.sleepAt = null;
    this.sleepEnd = minutes === "end";
    if (typeof minutes === "number" && minutes > 0) {
      this.sleepAt = Date.now() + minutes * 60_000;
      this.sleepTimer = window.setInterval(() => this.sleepTick(), 1000);
    }
    this.emit("sleep", undefined);
  }

  /** Segundos que faltan para apagar (null si no hay temporizador por tiempo). */
  get sleepLeft(): number | null {
    return this.sleepAt == null ? null : Math.max(0, Math.round((this.sleepAt - Date.now()) / 1000));
  }

  private sleepTick(): void {
    const left = this.sleepLeft;
    if (left == null) return;
    if (left <= 30 && this.state === "playing") {
      // Baja el volumen poco a poco hasta el silencio.
      this.sleepFading = true;
      this.engine.setVolume(this.settings.volume * (left / 30));
      this.embed.setVolume(this.settings.volume * (left / 30));
    }
    if (left <= 0) this.sleepNow();
    this.emit("sleep", undefined);
  }

  private sleepNow(): void {
    clearInterval(this.sleepTimer);
    this.sleepAt = null;
    this.sleepEnd = false;
    this.pause();
    this.restoreSleepVolume();
    this.emit("sleep", undefined);
    this.emit("toast", "Temporizador: la música se apagó");
  }

  private restoreSleepVolume(): void {
    if (!this.sleepFading) return;
    this.sleepFading = false;
    // Un momento después de pausar, para que no suene un golpe de volumen.
    setTimeout(() => {
      this.engine.setVolume(this.settings.volume);
      this.embed.setVolume(this.settings.volume);
    }, 400);
  }

  // -------------------------------------------------------------------------
  // Ajustes
  // -------------------------------------------------------------------------

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings[key] = value;
    const e = this.engine;
    if (key === "volume") {
      e.setVolume(value as number);
      this.embed.setVolume(value as number);
    }
    if (key === "balance") e.setBalance(value as number);
    if (key === "eq") e.setEq(value as Settings["eq"]);
    if (key === "fx") e.setFx(value as Settings["fx"]);
    if (key === "speed") e.setRate(value as number);
    if (key === "level" || key === "replayGain") {
      const cur = this.current?.item;
      const tr = cur?.kind === "track" ? cur.track : undefined;
      e.setLevel(tr ? this.gainFor(tr) : 0);
      if (key === "level" && value && tr && tr.gainDb == null && e.src) this.measure(this.loadToken, tr, e.src);
    }
    if (key === "compat") e.compat = value as boolean;
    if (key === "shuffle") this.trackSeq.setShuffle(value as boolean);
    if (key === "repeat") this.trackSeq.repeat = value as Settings["repeat"];
    saveSettings(this.settings);
    this.emit("settings", undefined);
  }

  // -------------------------------------------------------------------------
  // Lista de reproducción
  // -------------------------------------------------------------------------

  /** Copias de la lista antes de cada cambio, para deshacer (Ctrl+Z). */
  private undoStack: PlaylistEntry[][] = [];
  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  private snapshot(): void {
    this.undoStack.push(this.playlist.map((e) => ({ ...e })));
    if (this.undoStack.length > 30) this.undoStack.shift();
  }
  undoPlaylist(): void {
    const prev = this.undoStack.pop();
    if (!prev) return void this.emit("toast", "No hay cambios de la lista para deshacer");
    this.playlist = prev;
    this.playlistChanged();
    this.emit("toast", "Lista: se deshizo el último cambio");
  }

  addToPlaylist(items: EntryData[], playNow = false): void {
    this.snapshot();
    const entries = items.map((i) => ({ key: uid(), ...i }));
    this.playlist.push(...entries);
    this.playlistChanged();
    if (playNow && entries[0]) this.playIn("playlist", this.playlist.map((p) => p.key), entries[0].key);
  }

  removeFromPlaylist(keys: string[], undoable = true): void {
    if (undoable) this.snapshot();
    const set = new Set(keys);
    this.playlist = this.playlist.filter((p) => !set.has(p.key));
    this.playlistChanged();
  }

  movePlaylist(key: string, delta: number): void {
    const i = this.playlist.findIndex((p) => p.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= this.playlist.length) return;
    this.snapshot();
    const [e] = this.playlist.splice(i, 1);
    this.playlist.splice(j, 0, e);
    this.playlistChanged();
  }

  clearPlaylist(): void {
    this.snapshot();
    this.playlist = [];
    this.playlistChanged();
  }

  sortPlaylist(by: "title" | "artist" | "random"): void {
    const name = (p: PlaylistEntry) => {
      const t = p.track ? this.library.get(p.track) : undefined;
      return (by === "artist" ? `${t?.artist ?? ""} ${t?.title ?? p.station?.name ?? ""}` : t?.title ?? p.station?.name ?? "").toLowerCase();
    };
    this.snapshot();
    if (by === "random") {
      for (let i = this.playlist.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.playlist[i], this.playlist[j]] = [this.playlist[j], this.playlist[i]];
      }
    } else this.playlist.sort((a, b) => name(a).localeCompare(name(b), "es"));
    this.playlistChanged();
  }

  private playlistChanged(): void {
    if (this.context === "playlist") this.trackSeq.setList(this.playlist.map((p) => p.key), this.current?.key);
    this.schedulePersist();
    this.emit("playlist", undefined);
  }

  entryLabel(p: PlaylistEntry): { title: string; duration?: number; missing: boolean; live: boolean } {
    if (p.station) return { title: p.station.name, live: true, missing: false };
    if (p.embed) return { title: `${p.embed.provider === "youtube" ? "▶ " : "☁ "}${p.embed.author ? `${p.embed.author} - ` : ""}${p.embed.title}`, duration: p.embed.duration, missing: false, live: false };
    if (p.remote) return { title: `${p.remote.artist ? `${p.remote.artist} - ` : ""}${p.remote.title}`, duration: p.remote.duration, missing: false, live: false };
    const t = p.track ? this.library.get(p.track) : undefined;
    return t ? { title: displayName(t), duration: t.duration, missing: false, live: false } : { title: "(canción no disponible)", missing: true, live: false };
  }

  // -------------------------------------------------------------------------
  // Guardado
  // -------------------------------------------------------------------------

  private schedulePersist(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), 400);
  }

  persist(): void {
    const cur = this.current;
    const last = cur
      ? {
          context: this.context,
          key: cur.key,
          track: cur.item.kind === "track" ? cur.item.track.id : undefined,
          station: cur.item.kind === "radio" ? cur.item.station : undefined,
          pos: cur.item.kind === "track" && this.engine.src ? Math.round(this.engine.currentTime) : undefined,
        }
      : null;
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ playlist: this.playlist, last }));
    } catch {
      /* sin espacio */
    }
  }

  private restore(): void {
    try {
      const raw = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
      if (Array.isArray(raw?.playlist)) {
        this.playlist = raw.playlist.filter(
          (p: PlaylistEntry) => p && typeof p.key === "string" && validEntry(p),
        );
      }
      this.pendingLast = raw?.last ?? null;
    } catch {
      this.playlist = [];
    }
  }

  private pendingLast: { context: ContextKind | null; key: string; track?: string; station?: Station; pos?: number } | null = null;

  /** Tras cargar la biblioteca, muestra la última canción o emisora (sin reproducirla). */
  restoreLast(): void {
    const last = this.pendingLast;
    this.pendingLast = null;
    if (!last || this.current) return;
    let item: PlayItem | null = null;
    if (last.track) {
      const t = this.library.get(last.track);
      if (t) item = { kind: "track", track: t };
    } else if (last.station?.url) item = { kind: "radio", station: last.station };
    if (!item) return;
    let ctx: ContextKind = last.context ?? "library";
    let keys: string[];
    let key = last.key;
    if (ctx === "playlist" && this.playlist.some((p) => p.key === key)) keys = this.playlist.map((p) => p.key);
    else if (ctx === "radios" && item.kind === "radio" && this.radios.get(key)) keys = this.radios.all.map((s) => s.id);
    else if (item.kind === "track") {
      ctx = "library";
      key = item.track.id;
      keys = this.library.list.map((t) => t.id);
    } else {
      ctx = "search";
      key = item.station.uuid ?? item.station.id;
      this.searchItems.set(key, item.station);
      keys = [key];
    }
    this.context = ctx;
    this.seqFor(ctx).setList(keys, key);
    this.current = { key, item };
    this.setInfo(item);
    // Al darle play, sigue donde quedó.
    if (this.settings.resume && item.kind === "track" && last.pos && last.pos > 3) this.resumeAt = { key, t: last.pos };
    this.emit("track", undefined);
  }

  // -------------------------------------------------------------------------
  // Listas guardadas
  // -------------------------------------------------------------------------

  /** Guarda la lista actual con un nombre (si ya existe una con ese nombre, la reemplaza). */
  saveList(name: string): SavedList {
    const items = this.playlist.map(({ key: _k, ...e }) => e);
    const same = this.lists.find((l) => l.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
    const list: SavedList = { id: same?.id ?? uid(), name, items, updated: Date.now() };
    this.lists = [...this.lists.filter((l) => l.id !== list.id), list].sort((a, b) => a.name.localeCompare(b.name, "es"));
    this.saveLists();
    return list;
  }

  /** Reemplaza la lista de reproducción por una guardada. Devuelve cuántos elementos faltan. */
  openList(id: string): number {
    const l = this.lists.find((x) => x.id === id);
    if (!l) return 0;
    const ok = l.items.filter((i) => (i.track ? !!this.library.get(i.track) : validEntry(i)));
    this.snapshot();
    this.playlist = ok.map((i) => ({ key: uid(), ...i }));
    this.playlistChanged();
    return l.items.length - ok.length;
  }

  renameList(id: string, name: string): void {
    this.lists = this.lists.map((l) => (l.id === id ? { ...l, name } : l)).sort((a, b) => a.name.localeCompare(b.name, "es"));
    this.saveLists();
  }

  deleteList(id: string): void {
    this.lists = this.lists.filter((l) => l.id !== id);
    this.saveLists();
  }

  private saveLists(): void {
    try {
      localStorage.setItem(LISTS_KEY, JSON.stringify(this.lists));
    } catch {
      /* sin espacio */
    }
    this.emit("playlist", undefined);
  }

  // -------------------------------------------------------------------------
  // Respaldo
  // -------------------------------------------------------------------------

  exportBackup(): string {
    return JSON.stringify(
      {
        app: "virtualnamp",
        version: 1,
        exported: new Date().toISOString(),
        radios: this.radios.all,
        favorites: this.library.favoriteKeys(),
        lists: this.lists,
        // Las claves de servicios no viajan en el respaldo.
        settings: { ...this.settings, tab: undefined, youtubeKey: undefined, jamendoId: undefined, spotifyClientId: undefined },
      },
      null,
      2,
    );
  }

  importBackup(text: string): string {
    let data: { radios?: unknown; favorites?: unknown; settings?: Partial<Settings>; lists?: unknown };
    try {
      data = JSON.parse(text);
    } catch {
      // Quizá es una lista M3U/PLS de emisoras.
      const n = this.radios.importMany(parseStationList(text));
      return n ? `${n} emisoras importadas` : "El archivo no tiene emisoras válidas";
    }
    const radios = this.radios.importMany(parseStationList(JSON.stringify(data.radios ?? data)));
    const favs = Array.isArray(data.favorites) ? this.library.applyFavoriteKeys(data.favorites.filter((x): x is string => typeof x === "string")) : 0;
    const lists = sanitizeLists(data.lists).filter((l) => !this.lists.some((x) => x.id === l.id));
    if (lists.length) {
      this.lists = [...this.lists, ...lists].sort((a, b) => a.name.localeCompare(b.name, "es"));
      this.saveLists();
    }
    if (data.settings && typeof data.settings === "object") {
      const s = data.settings;
      if (s.eq) this.set("eq", { ...this.settings.eq, ...s.eq });
      if (typeof s.theme === "string" && ["piel", "verde", "ambar", "cian", "rosa"].includes(s.theme)) this.set("theme", s.theme as Settings["theme"]);
      if (typeof s.skin === "string" && (SKINS as string[]).includes(s.skin)) this.set("skin", s.skin as Settings["skin"]);
    }
    return `Importado: ${radios} emisoras nuevas, ${favs} canciones favoritas${lists.length ? ` y ${lists.length} listas` : ""}`;
  }
}

/** ¿Es un elemento de lista válido (canción, radio, YouTube/SoundCloud o música de internet)? */
function validEntry(i: EntryData): boolean {
  if (typeof i.track === "string") return true;
  if (i.station && typeof i.station.url === "string") return true;
  if (i.embed && (i.embed.provider === "youtube" || i.embed.provider === "soundcloud") && typeof i.embed.ref === "string" && typeof i.embed.title === "string") return true;
  return !!i.remote && typeof i.remote.url === "string" && /^https:\/\//.test(i.remote.url) && typeof i.remote.title === "string";
}

function sanitizeLists(raw: unknown): SavedList[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is SavedList => !!l && typeof l.id === "string" && typeof l.name === "string" && Array.isArray(l.items))
    .map((l) => ({
      id: l.id,
      name: l.name.slice(0, 80),
      updated: Number(l.updated) || Date.now(),
      items: l.items.filter((i) => i && validEntry(i)),
    }));
}

function loadJson<T>(key: string, def: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v && typeof v === "object" ? (v as T) : def;
  } catch {
    return def;
  }
}

function saveJson(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* sin espacio */
  }
}

function loadLists(): SavedList[] {
  try {
    return sanitizeLists(JSON.parse(localStorage.getItem(LISTS_KEY) || "[]"));
  } catch {
    return [];
  }
}

/** Saca la primera URL de stream de una lista .pls/.m3u (si el servidor permite leerla). */
async function resolvePlaylist(url: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(isDesktop ? radioUrl(url) : url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const first = parseStationList(await res.text())[0];
    return first?.url ?? null;
  } catch {
    return null;
  }
}
