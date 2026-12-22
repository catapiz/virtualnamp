/** Controlador: une biblioteca, emisoras, lista de reproducción y motor de audio. */
import { AudioEngine, type EngineState } from "./engine";
import { Emitter } from "./emitter";
import { displayName, uid } from "./format";
import { readMeta } from "./id3";
import { isDesktop, radioUrl } from "./desktop";
import { Library, type OpenedTrack, type Track } from "./library";
import { setupMediaSession, updateMediaSession } from "./mediaSession";
import { countClick } from "./radioBrowser";
import { isPlaylistUrl, parseStationList, RadioStore, type Station } from "./radios";
import { Sequencer } from "./sequencer";
import { loadSettings, saveSettings, SKINS, type Settings } from "./settings";

export type PlayItem = { kind: "track"; track: Track } | { kind: "radio"; station: Station };
export type ContextKind = "library" | "playlist" | "radios" | "search";

export interface PlaylistEntry {
  key: string;
  track?: string;
  station?: Station;
}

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
};

const STATE_KEY = "virtualnamp.state.v1";
const LISTS_KEY = "virtualnamp.lists.v1";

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
  settings: Settings = loadSettings();
  playlist: PlaylistEntry[] = [];
  lists: SavedList[] = loadLists();

  context: ContextKind | null = null;
  current: { key: string; item: PlayItem } | null = null;
  info: NowInfo | null = null;
  cover?: string;
  error?: string;

  private trackSeq = new Sequencer();
  private stationSeq = new Sequencer();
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
      this.xfading = false;
      if (s === "playing") {
        this.failures = 0;
        this.error = undefined;
      }
      this.emit("state", s);
      this.syncMediaSession();
    });
    e.on("time", (t) => {
      this.emit("time", t);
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
    e.on("ended", () => this.next(true));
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
      play: () => this.play(),
      pause: () => this.pause(),
      stop: () => this.stop(),
      next: () => this.next(),
      prev: () => this.prev(),
      seekTo: (t) => this.seek(t),
    });
    this.restore();
    window.addEventListener("pagehide", () => this.persist());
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
      case "playlist": {
        const e = this.playlist.find((p) => p.key === key);
        if (!e) return null;
        if (e.station) return { kind: "radio", station: e.station };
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
    const token = ++this.loadToken;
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
      this.engine.prepareLevel(this.settings.level ? (tr.gainDb ?? 0) : 0);
      const loaded = this.engine.load(media.url, false, media.url, tr.size, tr.duration, !!tr.video || media.type?.startsWith("video/"));
      if (this.settings.level && tr.gainDb == null) void loaded.then((ok) => ok && this.measure(token, tr, media.url));
      // Carátula y datos exactos del archivo, sin frenar el arranque.
      if (/\.mp3$/i.test(item.track.name) || media.type === "audio/mpeg") {
        readMeta(media.src, { cover: true })
          .then((m) => {
            if (token !== this.loadToken || !this.info) return;
            if (m.cover) this.cover = URL.createObjectURL(new Blob([m.cover.data as BlobPart], { type: m.cover.mime }));
            if (m.bitrate) this.info.kbps = m.bitrate;
            if (m.sampleRate) this.info.khz = Math.round(m.sampleRate / 1000);
            if (m.channels) this.info.channels = m.channels;
            this.emit("track", undefined);
            this.syncMediaSession();
          })
          .catch(() => {});
      }
    } else {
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
      if (token === this.loadToken && this.settings.level) this.engine.setLevel(db);
    }, 1200);
  }

  /** Ya se pidió la transición y la canción nueva aún no empieza a cargar. */
  private xfading = false;
  /** Al acercarse el final de una canción empieza la siguiente con transición suave. */
  private maybeCrossfade(t: number): void {
    const secs = this.settings.crossfade;
    const cur = this.current;
    if (!secs || cur?.item.kind !== "track" || this.xfading || !this.engine.canCrossfade) return;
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
    if (!this.engine.src || this.engine.state === "error") {
      await this.loadItem(this.current.key, this.current.item);
      return;
    }
    await this.engine.play();
  }

  pause(): void {
    this.engine.pause();
  }

  toggle(): void {
    const s = this.engine.state;
    if (s === "playing" || s === "loading") this.pause();
    else this.play();
  }

  stop(): void {
    this.engine.stop();
    this.syncMediaSession();
  }

  next(auto = false): void {
    const seq = this.seqFor(this.context);
    const key = seq.next(auto);
    if (!key) {
      this.engine.stop();
      return;
    }
    this.loadKey(key);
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
    this.engine.seek(t);
    this.syncMediaSession();
  }

  isCurrent(ctx: ContextKind, key: string): boolean {
    return !!this.current && this.context === ctx && this.current.key === key;
  }

  /** ¿Está sonando esta pista o emisora, venga de donde venga? */
  isPlayingItem(match: { trackId?: string; stationUrl?: string }): boolean {
    const it = this.current?.item;
    if (!it) return false;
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
    const st = this.engine.state;
    if (!i || st === "stopped" || st === "error") {
      updateMediaSession(i && st !== "error" ? { ...i, artwork: this.cover } : null, false);
      return;
    }
    const station = this.current?.item.kind === "radio" ? this.current.item.station : undefined;
    updateMediaSession(
      { title: i.title, artist: i.artist, album: i.album, live: i.live, artwork: this.cover ?? station?.favicon },
      st === "playing" || st === "loading",
      this.engine.duration,
      this.engine.currentTime,
    );
  }

  // -------------------------------------------------------------------------
  // Ajustes
  // -------------------------------------------------------------------------

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings[key] = value;
    const e = this.engine;
    if (key === "volume") e.setVolume(value as number);
    if (key === "balance") e.setBalance(value as number);
    if (key === "eq") e.setEq(value as Settings["eq"]);
    if (key === "fx") e.setFx(value as Settings["fx"]);
    if (key === "speed") e.setRate(value as number);
    if (key === "level") {
      const cur = this.current?.item;
      const tr = cur?.kind === "track" ? cur.track : undefined;
      e.setLevel(value && tr ? (tr.gainDb ?? 0) : 0);
      if (value && tr && tr.gainDb == null && e.src) this.measure(this.loadToken, tr, e.src);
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

  addToPlaylist(items: Array<{ track?: string; station?: Station }>, playNow = false): void {
    const entries = items.map((i) => ({ key: uid(), ...i }));
    this.playlist.push(...entries);
    this.playlistChanged();
    if (playNow && entries[0]) this.playIn("playlist", this.playlist.map((p) => p.key), entries[0].key);
  }

  removeFromPlaylist(keys: string[]): void {
    const set = new Set(keys);
    this.playlist = this.playlist.filter((p) => !set.has(p.key));
    this.playlistChanged();
  }

  movePlaylist(key: string, delta: number): void {
    const i = this.playlist.findIndex((p) => p.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= this.playlist.length) return;
    const [e] = this.playlist.splice(i, 1);
    this.playlist.splice(j, 0, e);
    this.playlistChanged();
  }

  clearPlaylist(): void {
    this.playlist = [];
    this.playlistChanged();
  }

  sortPlaylist(by: "title" | "artist" | "random"): void {
    const name = (p: PlaylistEntry) => {
      const t = p.track ? this.library.get(p.track) : undefined;
      return (by === "artist" ? `${t?.artist ?? ""} ${t?.title ?? p.station?.name ?? ""}` : t?.title ?? p.station?.name ?? "").toLowerCase();
    };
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
          (p: PlaylistEntry) => p && typeof p.key === "string" && (typeof p.track === "string" || (p.station && typeof p.station.url === "string")),
        );
      }
      this.pendingLast = raw?.last ?? null;
    } catch {
      this.playlist = [];
    }
  }

  private pendingLast: { context: ContextKind | null; key: string; track?: string; station?: Station } | null = null;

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
    this.emit("track", undefined);
  }

  // -------------------------------------------------------------------------
  // Listas guardadas
  // -------------------------------------------------------------------------

  /** Guarda la lista actual con un nombre (si ya existe una con ese nombre, la reemplaza). */
  saveList(name: string): SavedList {
    const items = this.playlist.map((e) => (e.station ? { station: e.station } : { track: e.track }));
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
    const ok = l.items.filter((i) => (i.track ? !!this.library.get(i.track) : !!i.station?.url));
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
        settings: { ...this.settings, tab: undefined },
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

function sanitizeLists(raw: unknown): SavedList[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is SavedList => !!l && typeof l.id === "string" && typeof l.name === "string" && Array.isArray(l.items))
    .map((l) => ({
      id: l.id,
      name: l.name.slice(0, 80),
      updated: Number(l.updated) || Date.now(),
      items: l.items.filter((i) => i && (typeof i.track === "string" || (i.station && typeof i.station.url === "string"))),
    }));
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
