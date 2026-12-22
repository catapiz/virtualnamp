/**
 * Biblioteca de música. Tres orígenes:
 * - "fs": carpetas del PC conectadas con el selector de carpetas (Chrome/Edge). Solo se guarda el
 *   permiso de acceso; los MP3 se leen directo de tu carpeta de Música, sin copiarlos.
 * - "idb"/"mem": archivos elegidos a mano (Android en el navegador, Firefox, Safari...). "idb" guarda
 *   una copia dentro de la app para que sigan ahí al volver a abrirla; "mem" solo dura la sesión.
 * - "native": canciones del teléfono leídas por la app de Android (MediaStore).
 * - "desktop": carpetas del computador en la app de escritorio (Mac y Linux).
 */
import { dbDelete, dbGet, dbGetAll, dbPut, dbPutMany, dbClear } from "./db";
import { isAudioName, isVideoName, parseFileName, uid } from "./format";
import { readMeta, readWavMeta, type AudioMeta, type ByteSource } from "./id3";
import { NampMedia, nativeFileUrl, type NativeTrack } from "./native";
import * as desk from "./desktop";

export type TrackSource = "fs" | "idb" | "mem" | "native" | "desktop";

/** Archivos más grandes que esto (videos, sobre todo) no se copian dentro de la app web. */
const MAX_COPY_BYTES = 300 * 1024 * 1024;

export interface Track {
  id: string;
  source: TrackSource;
  rootId?: string;
  /** Ruta relativa dentro de la carpeta (o nombre del archivo). */
  path: string;
  name: string;
  title: string;
  artist: string;
  album: string;
  track?: number;
  year?: string;
  duration?: number;
  bitrate?: number;
  sampleRate?: number;
  channels?: number;
  size: number;
  mtime: number;
  added: number;
  fav?: boolean;
  /** true si es un video (se ve en la ventana de video). */
  video?: boolean;
  /** Ajuste (dB) para nivelar el volumen con las demás canciones, una vez medido. */
  gainDb?: number;
  /** ReplayGain guardado en el archivo (dB), por canción y por álbum. */
  rgTrack?: number;
  rgAlbum?: number;
  /** Veces escuchada (cuenta al pasar la mitad o 30 s) y cuándo fue la última. */
  plays?: number;
  lastPlayed?: number;
  /** content:// en Android; ruta absoluta de un archivo suelto en la app de escritorio. */
  uri?: string;
}

export interface Root {
  id: string;
  name: string;
  /** Carpeta elegida en el navegador (Chrome/Edge). */
  handle?: FileSystemDirectoryHandle;
  /** Ruta absoluta en la app de escritorio. */
  path?: string;
  added: number;
  lastScan?: number;
}

export type RootStatus = PermissionState | "error";

export interface ScanProgress {
  label: string;
  done: number;
  total: number;
}

export const canPickFolder =
  desk.isDesktop || (typeof window !== "undefined" && typeof window.showDirectoryPicker === "function" && window.isSecureContext);

/** Lo necesario para reproducir una canción y leer sus etiquetas. */
export interface OpenedTrack {
  url: string;
  /** La URL es un blob: hay que liberarla al terminar. */
  revoke: boolean;
  src: ByteSource;
  type: string;
}

export class Library {
  tracks = new Map<string, Track>();
  roots: Root[] = [];
  status = new Map<string, RootStatus>();
  progress: ScanProgress | null = null;
  version = 0;
  private fileHandles = new Map<string, FileSystemFileHandle>();
  private memFiles = new Map<string, File>();
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private emitTimer = 0;
  /** Avisos para la persona (errores de lectura, carpeta sin canciones). */
  notify: (msg: string) => void = () => {};

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Avisa a la interfaz (agrupado para no redibujar cientos de veces durante un escaneo). */
  private changed(now = false): void {
    this.version++;
    if (now) {
      clearTimeout(this.emitTimer);
      this.emitTimer = 0;
      this.listeners.forEach((fn) => fn());
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = window.setTimeout(() => {
      this.emitTimer = 0;
      this.listeners.forEach((fn) => fn());
    }, 150);
  }

  async init(): Promise<void> {
    const [tracks, roots] = await Promise.all([dbGetAll<Track>("tracks"), dbGetAll<Root>("roots")]);
    for (const t of tracks) this.tracks.set(t.id, t);
    this.roots = roots.sort((a, b) => a.added - b.added).filter((r) => (desk.isDesktop ? !!r.path : !!r.handle));
    if (desk.isDesktop) {
      await desk.initDesktop();
      const loose = [...this.tracks.values()].filter((t) => t.source === "desktop" && t.uri).map((t) => t.uri!);
      await desk.allowRoots([...this.roots.map((r) => r.path!), ...loose]).catch(() => {});
      // Primera vez: se conecta sola la carpeta Música del usuario.
      if (!this.roots.length && !(await dbGet<boolean>("kv", "desktopSetup"))) {
        await dbPut("kv", true, "desktopSetup");
        const dir = await desk.musicDir().catch(() => null);
        if (dir) await this.addDesktopRoot(dir, false);
      }
    }
    for (const r of this.roots) this.status.set(r.id, r.path ? "granted" : await queryPerm(r.handle!));
    this.changed(true);
    for (const r of this.roots) if (this.status.get(r.id) === "granted") this.enqueueScan(r);
  }

  get list(): Track[] {
    return [...this.tracks.values()];
  }

  get(id: string): Track | undefined {
    return this.tracks.get(id);
  }

  rootsNeedingPermission(): Root[] {
    return this.roots.filter((r) => this.status.get(r.id) !== "granted");
  }

  // -------------------------------------------------------------------------
  // Carpetas del PC
  // -------------------------------------------------------------------------

  /** Abre el selector de carpetas empezando en "Música". */
  async addFolder(): Promise<Root | null> {
    if (desk.isDesktop) {
      const dir = await desk.pickFolder(this.roots[0]?.path ?? (await desk.musicDir().catch(() => null)) ?? undefined);
      return dir ? this.addDesktopRoot(dir, true, true) : null;
    }
    if (!window.showDirectoryPicker) throw new Error("Este navegador no permite elegir carpetas");
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await window.showDirectoryPicker({ id: "namp-musica", mode: "read", startIn: "music" });
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return null;
      throw e;
    }
    for (const r of this.roots) {
      if (r.handle && (await r.handle.isSameEntry(handle).catch(() => false))) {
        this.status.set(r.id, "granted");
        this.enqueueScan(r);
        return r;
      }
    }
    const root: Root = { id: uid(), name: handle.name, handle, added: Date.now() };
    await dbPut("roots", root);
    this.roots.push(root);
    this.status.set(root.id, "granted");
    this.changed(true);
    this.enqueueScan(root);
    return root;
  }

  private async addDesktopRoot(path: string, scan: boolean, announce = false): Promise<Root> {
    const same = this.roots.find((r) => r.path === path);
    if (same) {
      this.status.set(same.id, "granted");
      if (scan) this.enqueueScan(same, announce);
      return same;
    }
    const name = path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;
    const root: Root = { id: uid(), name, path, added: Date.now() };
    await dbPut("roots", root);
    this.roots.push(root);
    this.status.set(root.id, "granted");
    this.changed(true);
    if (scan) this.enqueueScan(root, announce);
    return root;
  }

  /** App de escritorio: canciones sueltas elegidas con el selector (no se copian). */
  /** `ids`: las canciones elegidas (nuevas o que ya estaban), en orden. */
  async addDesktopFiles(): Promise<{ added: number; skipped: number; ids: string[] }> {
    const paths = await desk.pickAudioFiles((await desk.musicDir().catch(() => null)) ?? undefined);
    if (!paths.length) return { added: 0, skipped: 0, ids: [] };
    const files = await desk.statFiles(paths);
    this.progress = { label: "Agregando canciones", done: 0, total: files.length };
    this.changed(true);
    const byPath = new Map<string, string>();
    for (const t of this.list) {
      if (t.source !== "desktop") continue;
      const root = this.roots.find((r) => r.id === t.rootId)?.path ?? "";
      byPath.set(t.uri ?? desk.joinPath(root, t.path), t.id);
    }
    const have = new Set(byPath.keys());
    const added: Track[] = [];
    try {
      await pool(files, 4, async (f) => {
        if (!have.has(f.path)) {
          have.add(f.path);
          const name = f.path.split(/[\\/]/).pop()!;
          const meta = await safeMeta(new desk.RemoteFile(desk.fileUrl(f.path), f.size), name);
          const t = buildTrack({ id: `dkf:${f.path}`, source: "desktop", path: name, name, size: f.size, mtime: f.mtime }, meta);
          t.uri = f.path;
          this.tracks.set(t.id, t);
          byPath.set(f.path, t.id);
          added.push(t);
        }
        this.progress!.done++;
        this.changed();
      });
      await dbPutMany("tracks", added);
    } finally {
      this.progress = null;
      this.changed(true);
    }
    const ids = files.map((f) => byPath.get(f.path)).filter((id): id is string => !!id);
    return { added: added.length, skipped: paths.length - added.length, ids };
  }

  /** Vuelve a pedir permiso (el navegador lo pide tras reiniciar). Llamar desde un clic. */
  async reconnect(rootId?: string): Promise<boolean> {
    const targets = rootId ? this.roots.filter((r) => r.id === rootId) : this.rootsNeedingPermission();
    let all = true;
    for (const r of targets) {
      if (r.path) {
        this.status.set(r.id, "granted");
        this.enqueueScan(r);
        continue;
      }
      const st = await requestPerm(r.handle!);
      this.status.set(r.id, st);
      if (st === "granted") this.enqueueScan(r);
      else all = false;
    }
    this.changed(true);
    return all;
  }

  rescanAll(): void {
    for (const r of this.roots) if (this.status.get(r.id) === "granted") this.enqueueScan(r);
  }

  async removeRoot(id: string): Promise<void> {
    const ids = this.list.filter((t) => t.rootId === id).map((t) => t.id);
    ids.forEach((k) => {
      this.tracks.delete(k);
      this.fileHandles.delete(k);
    });
    this.roots = this.roots.filter((r) => r.id !== id);
    this.status.delete(id);
    await dbDelete("tracks", ids);
    await dbDelete("roots", id);
    this.changed(true);
  }

  private enqueueScan(root: Root, announce = false): void {
    this.queue = this.queue
      .then(() => this.scanRoot(root, announce))
      .catch((e) => {
        console.warn("Escaneo", e);
        this.notify(typeof e === "string" ? e : (e as Error)?.message || `No se pudo leer la carpeta «${root.name}»`);
      });
  }

  private async scanRoot(root: Root, announce = false): Promise<void> {
    if (!this.roots.includes(root)) return;
    this.progress = { label: `Buscando música en «${root.name}»`, done: 0, total: 0 };
    this.changed(true);
    const found: Found[] = [];
    try {
      if (root.path) {
        const dir = root.path;
        for (const f of await desk.scanDir(dir)) {
          const abs = desk.joinPath(dir, f.path);
          const name = f.path.split("/").pop()!;
          found.push({ path: f.path, open: async () => ({ name, size: f.size, mtime: f.mtime, src: new desk.RemoteFile(desk.fileUrl(abs), f.size) }) });
        }
      } else {
        const files: Array<{ path: string; handle: FileSystemFileHandle }> = [];
        await walk(root.handle!, "", files, 0);
        for (const { path, handle } of files) {
          found.push({
            path,
            handle,
            open: async () => {
              const file = await handle.getFile();
              return { name: file.name, size: file.size, mtime: file.lastModified, src: file, type: file.type };
            },
          });
        }
      }
    } catch (e) {
      this.status.set(root.id, root.handle && (await queryPerm(root.handle)) !== "granted" ? "prompt" : "error");
      this.progress = null;
      this.changed(true);
      throw e;
    }
    const prev = new Map(this.list.filter((t) => t.rootId === root.id).map((t) => [t.id, t]));
    const seen = new Set<string>();
    const pending: Track[] = [];
    this.progress = { label: `Leyendo etiquetas de «${root.name}»`, done: 0, total: found.length };
    this.changed(true);

    const source: TrackSource = root.path ? "desktop" : "fs";
    await pool(found, 4, async ({ path, handle, open }) => {
      const id = `${source === "desktop" ? "dk" : "fs"}:${root.id}:${path}`;
      seen.add(id);
      if (handle) this.fileHandles.set(id, handle);
      try {
        const file = await open();
        const old = prev.get(id);
        if (!old || old.size !== file.size || old.mtime !== file.mtime) {
          const meta = await safeMeta(file.src, file.name, file.type);
          const t = buildTrack({ id, source, rootId: root.id, path, name: file.name, size: file.size, mtime: file.mtime }, meta, old);
          this.tracks.set(id, t);
          pending.push(t);
        }
      } catch {
        /* archivo ilegible: se omite */
      }
      this.progress!.done++;
      if (pending.length >= 100) await dbPutMany("tracks", pending.splice(0));
      this.changed();
    });
    await dbPutMany("tracks", pending);
    const removed = [...prev.keys()].filter((id) => !seen.has(id));
    removed.forEach((id) => {
      this.tracks.delete(id);
      this.fileHandles.delete(id);
    });
    await dbDelete("tracks", removed);
    root.lastScan = Date.now();
    await dbPut("roots", root).catch(() => {});
    this.progress = null;
    this.changed(true);
    if (!found.length) {
      this.notify(`No encontré canciones en «${root.name}». Usa «Conectar otra carpeta» para elegir donde tienes tus MP3, o «Agregar canciones» para elegir archivos.`);
    } else if (announce) {
      this.notify(`${found.length} canciones en «${root.name}»`);
    }
  }

  // -------------------------------------------------------------------------
  // Archivos sueltos
  // -------------------------------------------------------------------------

  /** `ids`: las canciones elegidas que quedaron en la biblioteca (nuevas o que ya estaban), en orden. */
  async importFiles(files: File[], persist: boolean): Promise<{ added: number; skipped: number; error?: string; ids: string[] }> {
    const audio = files.filter((f) => isAudioName(f.name) || f.type.startsWith("audio/") || f.type.startsWith("video/"));
    let added = 0;
    let skipped = files.length - audio.length;
    let error: string | undefined;
    if (persist) navigator.storage?.persist?.().catch(() => {});
    this.progress = { label: persist ? "Copiando canciones a la app" : "Agregando canciones", done: 0, total: audio.length };
    this.changed(true);
    const existing = this.list.filter((t) => t.source === "idb" || t.source === "mem");
    const key = (path: string, size: number) => `${path}|${size}`;
    const have = new Map(existing.map((t) => [key(t.path, t.size), t.id]));
    const ids: string[] = [];
    for (const f of audio) {
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const known = have.get(key(path, f.size));
      if (known) ids.push(known);
      if (known || error) {
        skipped++;
        this.progress.done++;
        continue;
      }
      // Los videos muy grandes no se copian dentro de la app (llenarían el espacio): suenan esta vez.
      const keep = persist && f.size <= MAX_COPY_BYTES;
      const id = `${keep ? "idb" : "mem"}:${uid()}`;
      try {
        if (keep) await dbPut("blobs", f, id);
        else this.memFiles.set(id, f);
        const meta = await safeMeta(f, f.name, f.type);
        const t = buildTrack({ id, source: keep ? "idb" : "mem", path, name: f.name, size: f.size, mtime: f.lastModified }, meta);
        if (f.type.startsWith("video/")) t.video = true;
        this.tracks.set(id, t);
        if (keep) await dbPut("tracks", t);
        have.set(key(path, f.size), id);
        ids.push(id);
        added++;
      } catch (e) {
        const name = (e as DOMException)?.name;
        error = name === "QuotaExceededError" ? "No queda espacio para copiar más canciones" : "No se pudo guardar una canción";
        skipped++;
      }
      this.progress.done++;
      this.changed();
    }
    this.progress = null;
    this.changed(true);
    return { added, skipped, error, ids };
  }

  async removeTracks(ids: string[]): Promise<void> {
    const del = ids.filter((id) => {
      const t = this.tracks.get(id);
      return t && (t.source === "idb" || t.source === "mem" || (t.source === "desktop" && !t.rootId));
    });
    del.forEach((id) => {
      this.tracks.delete(id);
      this.memFiles.delete(id);
    });
    await dbDelete("tracks", del);
    await dbDelete("blobs", del);
    this.changed(true);
  }

  async clearImported(): Promise<void> {
    const ids = this.list.filter((t) => t.source === "idb" || t.source === "mem").map((t) => t.id);
    ids.forEach((id) => this.tracks.delete(id));
    this.memFiles.clear();
    await dbDelete("tracks", ids);
    await dbClear("blobs");
    this.changed(true);
  }

  // -------------------------------------------------------------------------
  // Android (app nativa)
  // -------------------------------------------------------------------------

  async scanNative(musicFolderOnly: boolean): Promise<number> {
    this.progress = { label: "Buscando música en el teléfono", done: 0, total: 0 };
    this.changed(true);
    try {
      const { tracks } = await NampMedia.scanAudio({ musicFolderOnly });
      const prev = new Map(this.list.filter((t) => t.source === "native").map((t) => [t.id, t]));
      const next = tracks.map((n) => fromNative(n, prev.get(`nat:${n.id}`)));
      const keep = new Set(next.map((t) => t.id));
      const removed = [...prev.keys()].filter((id) => !keep.has(id));
      removed.forEach((id) => this.tracks.delete(id));
      next.forEach((t) => this.tracks.set(t.id, t));
      await dbDelete("tracks", removed);
      await dbPutMany("tracks", next);
      return next.length;
    } finally {
      this.progress = null;
      this.changed(true);
    }
  }

  // -------------------------------------------------------------------------
  // Lectura
  // -------------------------------------------------------------------------

  /** Prepara la canción para reproducirla (puede pedir permiso: llamar desde un clic si es posible). */
  async open(t: Track): Promise<OpenedTrack> {
    if (t.source === "desktop") {
      const root = this.roots.find((r) => r.id === t.rootId);
      if (!t.uri && !root?.path) throw new Error("La carpeta de esta canción ya no está conectada");
      const url = desk.fileUrl(t.uri ?? desk.joinPath(root!.path!, t.path));
      return { url, revoke: false, src: new desk.RemoteFile(url, t.size), type: "" };
    }
    const blob = await this.getBlob(t);
    return { url: URL.createObjectURL(blob), revoke: true, src: blob, type: blob.type };
  }

  /**
   * Letra en un archivo junto a la canción ("Canción.lrc" o "Canción.txt"), si existe.
   * Solo para canciones de carpetas del computador (web o escritorio) o archivos sueltos del escritorio.
   */
  async sidecarLyrics(t: Track): Promise<string | null> {
    const swap = (p: string, ext: string) => p.replace(/\.[^./\\]+$/, "") + ext;
    for (const ext of [".lrc", ".txt"]) {
      try {
        if (t.source === "desktop") {
          const root = this.roots.find((r) => r.id === t.rootId);
          const base = t.uri ?? (root?.path ? desk.joinPath(root.path, t.path) : null);
          if (!base) return null;
          const res = await fetch(desk.fileUrl(swap(base, ext)));
          if (res.ok) return await res.text();
        } else if (t.source === "fs") {
          const root = this.roots.find((r) => r.id === t.rootId);
          if (!root?.handle || this.status.get(root.id) !== "granted") return null;
          const f = await (await resolvePath(root.handle, swap(t.path, ext))).getFile();
          if (f.size <= 1024 * 1024) return await f.text();
        } else return null;
      } catch {
        /* no hay archivo con ese nombre */
      }
    }
    return null;
  }

  private async getBlob(t: Track): Promise<Blob> {
    switch (t.source) {
      case "desktop":
        throw new Error("Usa open() para las canciones del computador");
      case "idb": {
        const b = await dbGet<Blob>("blobs", t.id);
        if (!b) throw new Error("La copia de esta canción ya no está en la app");
        return b;
      }
      case "mem": {
        const f = this.memFiles.get(t.id);
        if (!f) throw new Error("Vuelve a agregar este archivo (solo estaba en la sesión anterior)");
        return f;
      }
      case "native": {
        const res = await fetch(nativeFileUrl(t.uri!));
        if (!res.ok) throw new Error("No se pudo abrir la canción en el teléfono");
        return res.blob();
      }
      case "fs": {
        const root = this.roots.find((r) => r.id === t.rootId);
        if (!root) throw new Error("La carpeta de esta canción ya no está conectada");
        if (!root.handle) throw new Error("La carpeta de esta canción ya no está conectada");
        if (this.status.get(root.id) !== "granted") {
          const st = await requestPerm(root.handle);
          this.status.set(root.id, st);
          this.changed(true);
          if (st !== "granted") throw new Error(`Permite el acceso a la carpeta «${root.name}» para reproducir`);
          this.enqueueScan(root);
        }
        let h = this.fileHandles.get(t.id);
        if (!h) {
          h = await resolvePath(root.handle, t.path);
          this.fileHandles.set(t.id, h);
        }
        return h.getFile();
      }
    }
  }

  async update(id: string, patch: Partial<Track>): Promise<void> {
    const t = this.tracks.get(id);
    if (!t) return;
    const n = { ...t, ...patch };
    this.tracks.set(id, n);
    if (t.source !== "mem") await dbPut("tracks", n).catch(() => {});
    this.changed();
  }

  toggleFav(id: string): void {
    const t = this.tracks.get(id);
    if (t) this.update(id, { fav: !t.fav });
  }

  /** Favoritas para el respaldo: ruta y tamaño identifican la canción en otro equipo. */
  favoriteKeys(): string[] {
    return this.list.filter((t) => t.fav).map((t) => `${t.path}|${t.size}`);
  }

  applyFavoriteKeys(keys: string[]): number {
    const set = new Set(keys);
    let n = 0;
    for (const t of this.list) {
      if (!t.fav && set.has(`${t.path}|${t.size}`)) {
        this.update(t.id, { fav: true });
        n++;
      }
    }
    return n;
  }
}

// ---------------------------------------------------------------------------

interface Found {
  path: string;
  handle?: FileSystemFileHandle;
  open(): Promise<{ name: string; size: number; mtime: number; src: ByteSource; type?: string }>;
}

async function walk(dir: FileSystemDirectoryHandle, prefix: string, out: Array<{ path: string; handle: FileSystemFileHandle }>, depth: number): Promise<void> {
  if (depth > 16) return;
  for await (const entry of dir.values()) {
    if (entry.name.startsWith(".")) continue;
    if (entry.kind === "directory") {
      try {
        await walk(entry as FileSystemDirectoryHandle, `${prefix}${entry.name}/`, out, depth + 1);
      } catch {
        /* subcarpeta sin acceso */
      }
    } else if (isAudioName(entry.name)) {
      out.push({ path: prefix + entry.name, handle: entry as FileSystemFileHandle });
    }
  }
}

async function resolvePath(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemFileHandle> {
  const parts = path.split("/");
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  return dir.getFileHandle(parts[parts.length - 1]);
}

async function queryPerm(h: FileSystemHandle): Promise<RootStatus> {
  try {
    return (await h.queryPermission?.({ mode: "read" })) ?? "granted";
  } catch {
    return "prompt";
  }
}

async function requestPerm(h: FileSystemHandle): Promise<RootStatus> {
  try {
    const st = await queryPerm(h);
    if (st === "granted") return st;
    return (await h.requestPermission?.({ mode: "read" })) ?? "granted";
  } catch {
    return "prompt";
  }
}

async function safeMeta(src: ByteSource, name: string, type = ""): Promise<AudioMeta> {
  const wav = /\.wav$/i.test(name) || /^audio\/(x-)?wav/.test(type);
  if (!wav && !/\.mp3$/i.test(name) && type !== "audio/mpeg") return {};
  try {
    return wav ? await readWavMeta(src) : await readMeta(src);
  } catch (e) {
    console.warn("No se pudieron leer las etiquetas de", name, e);
    return {};
  }
}

export function buildTrack(
  base: Pick<Track, "id" | "source" | "path" | "name" | "size" | "mtime"> & { rootId?: string },
  meta: AudioMeta,
  prev?: Track,
): Track {
  const fromName = parseFileName(base.name);
  const folders = base.path.split("/").slice(0, -1);
  return {
    ...base,
    title: meta.title || fromName.title,
    artist: meta.artist || fromName.artist || "",
    album: meta.album || (folders.length ? folders[folders.length - 1] : ""),
    track: meta.track ?? fromName.track,
    year: meta.year,
    video: isVideoName(base.name) || undefined,
    duration: meta.duration ?? prev?.duration,
    bitrate: meta.bitrate,
    sampleRate: meta.sampleRate,
    channels: meta.channels,
    added: prev?.added ?? Date.now(),
    fav: prev?.fav,
    ...kept(prev, base.size),
  };
}

function clean(s: string | undefined): string {
  const v = (s ?? "").trim();
  return /^<unknown>$/i.test(v) ? "" : v;
}

function fromNative(n: NativeTrack, prev?: Track): Track {
  const fromName = parseFileName(n.name);
  return {
    id: `nat:${n.id}`,
    source: "native",
    uri: n.uri,
    path: `${n.folder ?? ""}${n.name}`,
    name: n.name,
    title: clean(n.title) || fromName.title,
    artist: clean(n.artist) || fromName.artist,
    album: clean(n.album),
    duration: n.duration > 0 ? n.duration / 1000 : prev?.duration,
    bitrate: n.bitrate ? Math.round(n.bitrate / 1000) : prev?.bitrate,
    sampleRate: prev?.sampleRate,
    channels: prev?.channels,
    size: n.size,
    mtime: n.modified * 1000,
    added: prev?.added ?? Date.now(),
    fav: prev?.fav,
    ...kept(prev, n.size),
  };
}

/** Datos propios de la persona que se conservan al volver a leer un archivo. */
function kept(prev: Track | undefined, size: number): Partial<Track> {
  if (!prev) return {};
  const k: Partial<Track> = {};
  if (prev.plays) k.plays = prev.plays;
  if (prev.lastPlayed) k.lastPlayed = prev.lastPlayed;
  // El nivel medido solo vale si el archivo no cambió.
  if (prev.gainDb != null && prev.size === size) k.gainDb = prev.gainDb;
  return k;
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}
