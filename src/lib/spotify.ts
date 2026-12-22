/**
 * Control remoto de Spotify (Spotify Connect) con su API oficial. La música suena en la app de
 * Spotify de la persona (PC, teléfono, parlante); VirtualNamp muestra qué suena y manda las órdenes.
 *
 * Inicio de sesión con OAuth + PKCE: no hay contraseña ni secreto en la app. La persona registra
 * gratis su propia app en developer.spotify.com y pega aquí su «Client ID».
 */
import { isDesktop } from "./desktop";
import { Emitter } from "./emitter";
import { fetchJson } from "./net";

const AUTH = "https://accounts.spotify.com/authorize";
const TOKEN = "https://accounts.spotify.com/api/token";
const API = "https://api.spotify.com/v1";
const STORE = "virtualnamp.spotify.v1";
const PENDING = "virtualnamp.spotify.pending";
const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
].join(" ");

export interface SpTrackLike {
  uri: string;
  name: string;
  artists?: string;
  album?: string;
  image?: string;
  duration?: number;
  /** Disco o lista (se reproduce completo). */
  context?: boolean;
  /** Canción dentro de una lista o disco. */
  contextUri?: string;
}

export interface SpPlayback {
  playing: boolean;
  item?: SpTrackLike;
  progress: number;
  device?: { id: string; name: string; type: string; volume?: number };
  shuffle: boolean;
  repeat: "off" | "context" | "track";
}

export interface SpDevice {
  id: string;
  name: string;
  type: string;
  active: boolean;
}

interface Tokens {
  access: string;
  refresh?: string;
  expires: number;
  user?: string;
  premium?: boolean;
}

// ---------------------------------------------------------------------------
// PKCE
// ---------------------------------------------------------------------------

function b64url(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomString(n = 64): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const v = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(v, (x) => chars[x % chars.length]).join("");
}

export async function challengeFor(verifier: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(d));
}

/** Dirección a la que Spotify devuelve el inicio de sesión (hay que registrarla igual en Spotify). */
export function redirectUri(desktopPort?: number): string {
  if (isDesktop) return `http://127.0.0.1:${desktopPort ?? 47913}/spotify-callback`;
  return `${location.origin}${location.pathname}`;
}

// ---------------------------------------------------------------------------

type Events = { change: void; playback: SpPlayback | null; error: string };

export class Spotify extends Emitter<Events> {
  clientId = "";
  private tokens: Tokens | null = load();
  playback: SpPlayback | null = null;
  private port?: number;

  setPort(port: number): void {
    this.port = port;
  }

  get redirect(): string {
    return redirectUri(this.port);
  }

  get connected(): boolean {
    return !!this.tokens?.refresh || (!!this.tokens && this.tokens.expires > Date.now());
  }

  get user(): string | undefined {
    return this.tokens?.user;
  }

  get premium(): boolean | undefined {
    return this.tokens?.premium;
  }

  /** Arma la dirección de inicio de sesión y guarda el verificador (PKCE) hasta la vuelta. */
  async loginUrl(): Promise<string> {
    if (!/^[0-9a-f]{32}$/i.test(this.clientId)) throw new Error("Primero pega tu Client ID de Spotify en ⚙ Ajustes → Servicios");
    const verifier = randomString(64);
    const state = randomString(24);
    sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, redirect: this.redirect, t: Date.now() }));
    localStorage.setItem(PENDING, JSON.stringify({ verifier, state, redirect: this.redirect, t: Date.now() }));
    const q = new URLSearchParams({
      response_type: "code",
      client_id: this.clientId,
      scope: SCOPES,
      redirect_uri: this.redirect,
      state,
      code_challenge_method: "S256",
      code_challenge: await challengeFor(verifier),
    });
    return `${AUTH}?${q}`;
  }

  /** Vuelta del inicio de sesión: cambia el código por las claves de acceso. */
  async finishLogin(code: string | null | undefined, state: string | null | undefined, error?: string | null): Promise<void> {
    const raw = sessionStorage.getItem(PENDING) ?? localStorage.getItem(PENDING);
    sessionStorage.removeItem(PENDING);
    localStorage.removeItem(PENDING);
    if (error) throw new Error(error === "access_denied" ? "Cancelaste el inicio de sesión en Spotify" : `Spotify respondió: ${error}`);
    const pending = raw ? (JSON.parse(raw) as { verifier: string; state: string; redirect: string; t: number }) : null;
    // Solo se acepta la respuesta al inicio de sesión que pidió esta app, y reciente.
    if (!pending || !code || state !== pending.state || Date.now() - pending.t > 15 * 60_000) throw new Error("El inicio de sesión no coincide; vuelve a intentarlo");
    const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: pending.redirect, client_id: this.clientId, code_verifier: pending.verifier });
    const t = await fetchJson<{ access_token: string; refresh_token?: string; expires_in: number }>(TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    this.tokens = { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
    try {
      const me = await this.api<{ display_name?: string; id?: string; product?: string }>("/me");
      this.tokens.user = me.display_name || me.id;
      this.tokens.premium = me.product === "premium";
    } catch {
      /* se sabrá después */
    }
    save(this.tokens);
    this.emit("change", undefined);
  }

  logout(): void {
    this.tokens = null;
    this.playback = null;
    localStorage.removeItem(STORE);
    this.emit("change", undefined);
    this.emit("playback", null);
  }

  private async token(): Promise<string> {
    const t = this.tokens;
    if (!t) throw new Error("No has conectado Spotify");
    if (t.expires > Date.now()) return t.access;
    if (!t.refresh || !this.clientId) {
      this.logout();
      throw new Error("La sesión de Spotify terminó; vuelve a conectar");
    }
    try {
      const r = await fetchJson<{ access_token: string; refresh_token?: string; expires_in: number }>(TOKEN, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: this.clientId }),
      });
      Object.assign(t, { access: r.access_token, refresh: r.refresh_token ?? t.refresh, expires: Date.now() + (r.expires_in - 60) * 1000 });
      save(t);
      return t.access;
    } catch (e) {
      if ((e as { status?: number }).status === 400) {
        this.logout();
        throw new Error("Spotify cerró la sesión; vuelve a conectar");
      }
      throw e;
    }
  }

  async api<T>(path: string, init: RequestInit & { query?: Record<string, string> } = {}): Promise<T> {
    const q = init.query ? `${path.includes("?") ? "&" : "?"}${new URLSearchParams(init.query)}` : "";
    const res = await fetch(`${API}${path}${q}`, {
      ...init,
      headers: { Authorization: `Bearer ${await this.token()}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
    }).catch(() => {
      throw new Error("No hay conexión con Spotify");
    });
    if (res.status === 204 || res.status === 202) return undefined as T;
    const text = await res.text();
    const data = text ? (JSON.parse(text) as T & { error?: { message?: string; reason?: string } }) : (undefined as T);
    if (!res.ok) {
      const reason = (data as { error?: { reason?: string; message?: string } } | undefined)?.error;
      if (res.status === 401) this.tokens && (this.tokens.expires = 0);
      if (reason?.reason === "PREMIUM_REQUIRED" || res.status === 403)
        throw new Error("Spotify solo deja controlar la reproducción con una cuenta Premium");
      if (reason?.reason === "NO_ACTIVE_DEVICE" || res.status === 404) throw new Error("No hay ningún Spotify abierto. Abre Spotify en tu PC o teléfono y vuelve a intentarlo.");
      if (res.status === 429) throw new Error("Spotify pidió esperar un momento");
      throw new Error(reason?.message ? `Spotify: ${reason.message}` : `Spotify respondió con error ${res.status}`);
    }
    return data;
  }

  // ---------------- Estado y controles ----------------

  async refresh(): Promise<SpPlayback | null> {
    const d = await this.api<{
      is_playing: boolean;
      progress_ms?: number;
      shuffle_state?: boolean;
      repeat_state?: "off" | "context" | "track";
      device?: { id: string; name: string; type: string; volume_percent?: number };
      item?: RawTrack & { show?: { name?: string; images?: Array<{ url: string }> } };
    } | undefined>("/me/player", { query: { additional_types: "episode" } });
    this.playback = d
      ? {
          playing: d.is_playing,
          progress: (d.progress_ms ?? 0) / 1000,
          shuffle: !!d.shuffle_state,
          repeat: d.repeat_state ?? "off",
          device: d.device ? { id: d.device.id, name: d.device.name, type: d.device.type, volume: d.device.volume_percent } : undefined,
          item: d.item ? trackLike(d.item) : undefined,
        }
      : null;
    this.emit("playback", this.playback);
    return this.playback;
  }

  private async act(fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
      setTimeout(() => void this.refresh().catch(() => {}), 350);
    } catch (e) {
      this.emit("error", (e as Error).message);
      throw e;
    }
  }

  play(target?: SpTrackLike, deviceId?: string): Promise<void> {
    const body = !target
      ? undefined
      : target.context
        ? { context_uri: target.uri }
        : target.contextUri
          ? { context_uri: target.contextUri, offset: { uri: target.uri } }
          : { uris: [target.uri] };
    return this.act(() =>
      this.api("/me/player/play", { method: "PUT", body: body ? JSON.stringify(body) : undefined, query: deviceId ? { device_id: deviceId } : undefined }),
    );
  }
  pause(): Promise<void> {
    return this.act(() => this.api("/me/player/pause", { method: "PUT" }));
  }
  next(): Promise<void> {
    return this.act(() => this.api("/me/player/next", { method: "POST" }));
  }
  prev(): Promise<void> {
    return this.act(() => this.api("/me/player/previous", { method: "POST" }));
  }
  seek(seconds: number): Promise<void> {
    return this.act(() => this.api("/me/player/seek", { method: "PUT", query: { position_ms: String(Math.max(0, Math.round(seconds * 1000))) } }));
  }
  volume(pct: number): Promise<void> {
    return this.act(() => this.api("/me/player/volume", { method: "PUT", query: { volume_percent: String(Math.round(Math.max(0, Math.min(100, pct)))) } }));
  }
  shuffle(on: boolean): Promise<void> {
    return this.act(() => this.api("/me/player/shuffle", { method: "PUT", query: { state: String(on) } }));
  }
  repeat(mode: "off" | "context" | "track"): Promise<void> {
    return this.act(() => this.api("/me/player/repeat", { method: "PUT", query: { state: mode } }));
  }

  async devices(): Promise<SpDevice[]> {
    const d = await this.api<{ devices?: Array<{ id: string; name: string; type: string; is_active: boolean }> }>("/me/player/devices");
    return (d?.devices ?? []).filter((x) => x.id).map((x) => ({ id: x.id, name: x.name, type: x.type, active: x.is_active }));
  }

  transfer(deviceId: string): Promise<void> {
    return this.act(() => this.api("/me/player", { method: "PUT", body: JSON.stringify({ device_ids: [deviceId], play: true }) }));
  }

  // ---------------- Tu música ----------------

  async playlists(): Promise<SpTrackLike[]> {
    const d = await this.api<{ items?: Array<{ uri: string; name: string; images?: Array<{ url: string }> | null; owner?: { display_name?: string }; tracks?: { total?: number } }> }>(
      "/me/playlists",
      { query: { limit: "50" } },
    );
    return (d?.items ?? [])
      .filter((p) => p && p.uri)
      .map((p) => ({ uri: p.uri, name: p.name, artists: [p.owner?.display_name, p.tracks?.total != null ? `${p.tracks.total} canciones` : ""].filter(Boolean).join(" · "), image: p.images?.[0]?.url, context: true }));
  }

  async liked(): Promise<SpTrackLike[]> {
    const d = await this.api<{ items?: Array<{ track?: RawTrack }> }>("/me/tracks", { query: { limit: "50" } });
    return (d?.items ?? []).filter((i) => i.track?.uri).map((i) => trackLike(i.track!));
  }

  async search(q: string): Promise<SpTrackLike[]> {
    const d = await this.api<{
      tracks?: { items?: RawTrack[] };
      albums?: { items?: Array<{ uri: string; name: string; artists?: Array<{ name: string }>; images?: Array<{ url: string }> }> };
      playlists?: { items?: Array<{ uri: string; name: string; owner?: { display_name?: string }; images?: Array<{ url: string }> } | null> };
    }>("/search", { query: { q, type: "track,album,playlist", limit: "15" } });
    const tracks = (d?.tracks?.items ?? []).filter((t) => t?.uri).map(trackLike);
    const albums = (d?.albums?.items ?? []).filter((a) => a?.uri).map((a) => ({ uri: a.uri, name: `💿 ${a.name}`, artists: a.artists?.map((x) => x.name).join(", "), image: a.images?.[0]?.url, context: true }));
    const lists = (d?.playlists?.items ?? []).filter((p): p is NonNullable<typeof p> => !!p?.uri).map((p) => ({ uri: p.uri, name: `☰ ${p.name}`, artists: p.owner?.display_name, image: p.images?.[0]?.url, context: true }));
    return [...tracks, ...albums, ...lists];
  }
}

interface RawTrack {
  uri: string;
  name: string;
  duration_ms?: number;
  artists?: Array<{ name: string }>;
  album?: { name?: string; images?: Array<{ url: string }> };
  show?: { name?: string; images?: Array<{ url: string }> };
  images?: Array<{ url: string }>;
}

function trackLike(t: RawTrack): SpTrackLike {
  return {
    uri: t.uri,
    name: t.name,
    artists: t.artists?.map((a) => a.name).join(", ") || t.show?.name,
    album: t.album?.name,
    image: t.album?.images?.[0]?.url ?? t.show?.images?.[0]?.url ?? t.images?.[0]?.url,
    duration: t.duration_ms ? t.duration_ms / 1000 : undefined,
  };
}

function load(): Tokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(STORE) || "null");
    return t && typeof t.access === "string" ? (t as Tokens) : null;
  } catch {
    return null;
  }
}

function save(t: Tokens): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(t));
  } catch {
    /* sin espacio */
  }
}
