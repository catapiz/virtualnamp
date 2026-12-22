/**
 * Pestaña «En línea»: YouTube y SoundCloud (reproductor oficial), Spotify (control remoto) y
 * música libre (Internet Archive y Jamendo, por el motor de la app).
 */
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { isDesktop, serverPort } from "../lib/desktop";
import { describeEmbed, embedKey, parseEmbedUrl, searchYouTube, type EmbedItem, type EmbedProvider } from "../lib/embeds";
import { formatTime } from "../lib/format";
import { archiveTracks, searchArchive, searchJamendo, type ArchiveItem, type RemoteTrack } from "../lib/freeMusic";
import { isNative } from "../lib/native";
import type { Player } from "../lib/player";
import { Spotify, type SpTrackLike } from "../lib/spotify";
import { $, esc, toast } from "./dom";
import { showTab } from "./views";

type Section = "youtube" | "soundcloud" | "spotify" | "libre";
const RECENT_KEY = "virtualnamp.recentEmbeds.v1";

const img = (src?: string, ph = "♪") => (src && /^https:\/\//i.test(src) ? `<img class="logo" loading="lazy" alt="" src="${esc(src)}" />` : `<span class="logo ph">${ph}</span>`);

export const spotify = new Spotify();

export function mountOnline(p: Player): { activate(): void; refresh(): void } {
  const body = $("#on-body");
  const foot = $("#on-foot");
  const seg = $("#on-seg");
  let section: Section = (localStorage.getItem("virtualnamp.onlineSection") as Section) || "youtube";
  if (!["youtube", "soundcloud", "spotify", "libre"].includes(section)) section = "youtube";
  let visible = false;

  // Resultados que se ven en cada sección (se conservan al cambiar de sección).
  const results: Record<"youtube" | "soundcloud", EmbedItem[] | null> = { youtube: null, soundcloud: null };
  const lastQuery: Record<Section, string> = { youtube: "", soundcloud: "", spotify: "", libre: "" };
  let libre: { source: "archive" | "jamendo"; albums: ArchiveItem[] | null; album: ArchiveItem | null; tracks: RemoteTrack[] | null } = {
    source: (localStorage.getItem("virtualnamp.freeSource") as "archive" | "jamendo") || "archive",
    albums: null,
    album: null,
    tracks: null,
  };
  let spView: "listas" | "megusta" | "buscar" = "listas";
  let spItems: SpTrackLike[] | null = null;
  let busy = false;
  let spDragging = false;

  // ---------------- Recientes (YouTube y SoundCloud) ----------------
  const recent = (): EmbedItem[] => {
    try {
      const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(v) ? v.filter((x) => x && typeof x.ref === "string" && (x.provider === "youtube" || x.provider === "soundcloud")) : [];
    } catch {
      return [];
    }
  };
  const remember = (e: EmbedItem) => {
    const list = [e, ...recent().filter((x) => embedKey(x) !== embedKey(e))].slice(0, 40);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  };

  // ---------------- Render ----------------
  function render(): void {
    seg.querySelectorAll<HTMLButtonElement>("[data-src]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.src === section)));
    if (section === "youtube" || section === "soundcloud") renderEmbeds(section);
    else if (section === "spotify") renderSpotify();
    else renderLibre();
  }

  function embedRows(list: EmbedItem[]): string {
    return list
      .map((e, i) => {
        const cur = p.isPlayingItem({ onlineId: embedKey(e) }) ? " cur" : "";
        return `<div class="row${cur}" data-i="${i}">
          ${img(e.thumb, e.provider === "youtube" ? "▶" : "☁")}
          <span class="t"><span class="ti">${esc(e.title)}</span><span class="ar">${esc(e.author ?? "")}</span></span>
          <span class="acts"><button data-a="add" class="hov" title="Agregar a la lista" aria-label="Agregar a la lista">＋</button></span>
        </div>`;
      })
      .join("");
  }

  function renderEmbeds(prov: EmbedProvider): void {
    const yt = prov === "youtube";
    const res = results[prov];
    const list = res ?? recent().filter((e) => e.provider === prov);
    const canSearch = yt && !!p.settings.youtubeKey;
    body.innerHTML = `
      <form class="toolbar wrap on-form" data-f="${prov}">
        <input type="search" name="q" value="${esc(lastQuery[prov])}" placeholder="${yt ? (canSearch ? "Busca en YouTube o pega un enlace" : "Pega un enlace de YouTube (video o lista)") : "Pega un enlace de SoundCloud (canción o lista)"}" aria-label="Buscar o pegar enlace" />
        <button class="btn-t primary" type="submit">${yt && canSearch ? "Buscar" : "Abrir"}</button>
        ${res ? `<button class="btn-t" type="button" data-a="clear">Recientes</button>` : ""}
        ${list.length ? `<button class="btn-t" type="button" data-a="addall" title="Agregar todo a la lista">＋ Todo a la lista</button>` : ""}
      </form>
      <div class="list scroll on-list" data-list="${prov}">${
        list.length
          ? `${res ? "" : `<p class="on-sub">Recientes</p>`}${embedRows(list)}`
          : `<div class="empty"><h4>${yt ? "YouTube" : "SoundCloud"}</h4>${
              yt
                ? `Pega el enlace de un video o de una lista de YouTube (también de YouTube Music) y suena aquí, en la ventana de video, con el reproductor oficial.${
                    canSearch ? "" : `<br>Para <b>buscar por nombre</b> dentro de la app, crea tu clave gratuita de YouTube en <b>⚙ Ajustes → Servicios</b>.<br><button class="btn-t" data-do="ajustes">Configurar la búsqueda</button>`
                  }`
                : "Pega el enlace de una canción, un disco o una lista de SoundCloud y suena aquí con su reproductor oficial."
            }</div>`
      }</div>`;
    foot.textContent = `Reproductor oficial de ${yt ? "YouTube" : "SoundCloud"}: el ecualizador, los efectos y el visualizador no actúan sobre él.`;
  }

  function trackRows(list: RemoteTrack[]): string {
    return list
      .map((t, i) => {
        const cur = p.isPlayingItem({ onlineId: t.id }) ? " cur" : "";
        return `<div class="row${cur}" data-i="${i}">
          <span class="n">${i + 1}.</span>
          <span class="t"><span class="ti">${esc(t.title)}</span><span class="ar">${esc([t.artist, libre.album ? "" : t.album].filter(Boolean).join(" · "))}</span></span>
          ${t.license ? `<span class="badge" title="${esc(t.license)}">CC</span>` : ""}
          <span class="d">${t.duration ? formatTime(t.duration) : ""}</span>
          <span class="acts"><button data-a="add" class="hov" title="Agregar a la lista" aria-label="Agregar a la lista">＋</button></span>
        </div>`;
      })
      .join("");
  }

  function renderLibre(): void {
    const s = libre.source;
    const needKey = s === "jamendo" && !p.settings.jamendoId;
    let list = "";
    if (libre.album && libre.tracks) {
      list = `<div class="pod-head">${img(libre.album.cover)}<div><b>${esc(libre.album.title)}</b><span>${esc([libre.album.creator, libre.album.year].filter(Boolean).join(" · "))}</span><p><a href="https://archive.org/details/${esc(libre.album.id)}" data-ext>Ver en Internet Archive (licencia y créditos)</a></p></div></div>${
        libre.tracks.length ? trackRows(libre.tracks) : `<div class="empty">Este disco no tiene pistas MP3 para escuchar.</div>`
      }`;
    } else if (s === "archive" && libre.albums) {
      list = libre.albums.length
        ? libre.albums
            .map(
              (a, i) => `<div class="row" data-alb="${i}">${img(a.cover)}<span class="t"><span class="ti">${esc(a.title)}</span><span class="ar">${esc([a.creator, a.year].filter(Boolean).join(" · "))}</span></span></div>`,
            )
            .join("")
        : `<div class="empty">No encontré nada con «${esc(lastQuery.libre)}».</div>`;
    } else if (s === "jamendo" && libre.tracks) {
      list = libre.tracks.length ? trackRows(libre.tracks) : `<div class="empty">No encontré nada con «${esc(lastQuery.libre)}».</div>`;
    } else
      list = `<div class="empty"><h4>Música libre y legal</h4>${
        s === "archive"
          ? "<b>Internet Archive</b>: conciertos en vivo autorizados por las bandas, discos antiguos de 78 RPM, radio antigua, audiolibros y música con licencia Creative Commons o de dominio público. Busca un artista, un género o una época (por ejemplo «jazz 1930», «Grateful Dead» o «bolero»)."
          : needKey
            ? `<b>Jamendo</b>: música independiente con licencia libre. Necesita una clave gratuita: créala en <b>⚙ Ajustes → Servicios</b>.<br><button class="btn-t" data-do="ajustes">Configurar Jamendo</button>`
            : "<b>Jamendo</b>: música independiente con licencia libre. Busca por artista, género o ánimo (por ejemplo «lofi», «rock», «piano»)."
      }<br>Suena con el motor de la app: funcionan el ecualizador, los efectos y el visualizador.</div>`;
    body.innerHTML = `
      <form class="toolbar wrap on-form" data-f="libre">
        ${libre.album ? `<button class="btn-t" type="button" data-a="back">◀ Resultados</button>` : ""}
        <select name="src" aria-label="Fuente"><option value="archive" ${s === "archive" ? "selected" : ""}>Internet Archive</option><option value="jamendo" ${s === "jamendo" ? "selected" : ""}>Jamendo</option></select>
        <input type="search" name="q" value="${esc(lastQuery.libre)}" placeholder="Artista, género o época" aria-label="Buscar música libre" ${needKey ? "disabled" : ""} />
        <button class="btn-t primary" type="submit" ${needKey ? "disabled" : ""}>Buscar</button>
        ${libre.tracks?.length && (libre.album || s === "jamendo") ? `<button class="btn-t" type="button" data-a="addall">＋ Todo a la lista</button>` : ""}
      </form>
      <div class="list scroll on-list" data-list="libre">${list}</div>`;
    foot.textContent = s === "archive" ? "Internet Archive · solo colecciones con permiso para escucharse" : "Jamendo · música con licencia Creative Commons";
  }

  // ---------------- Spotify ----------------
  function renderSpotify(): void {
    spotify.clientId = p.settings.spotifyClientId;
    if (isNative) {
      body.innerHTML = `<div class="empty"><h4>Spotify</h4>En el teléfono, controla Spotify desde su propia app. El control de Spotify está en la app de escritorio y en la versión web.</div>`;
      foot.textContent = "";
      return;
    }
    if (!spotify.clientId || !spotify.connected) {
      body.innerHTML = `<div class="empty sp-setup"><h4>Controla tu Spotify desde VirtualNamp</h4>
        <p>La música sigue sonando en tu app de Spotify (PC, teléfono o parlante); aquí ves qué suena, tus listas y buscas, y mandas reproducir, pausa y siguiente. Necesitas <b>Spotify Premium</b>.</p>
        ${
          spotify.clientId
            ? `<button class="btn-t primary" data-a="login">Conectar con Spotify</button><p class="muted">Se abre ${isDesktop ? "tu navegador" : "la página de Spotify"} para que inicies sesión; tu contraseña nunca pasa por VirtualNamp.</p>
              <p class="muted">Si Spotify dice «INVALID_CLIENT: Invalid redirect URI», agrega en tu app de Spotify esta dirección en <b>Redirect URIs</b>: <code class="copy" data-copy="${esc(spotify.redirect)}" title="Clic para copiar">${esc(spotify.redirect)}</code></p>`
            : `<p>Primero, una sola vez:</p>
          <ol>
            <li>Entra a <a href="https://developer.spotify.com/dashboard" data-ext>developer.spotify.com/dashboard</a> con tu cuenta de Spotify y pulsa <b>Create app</b>.</li>
            <li>Ponle cualquier nombre (por ejemplo «Mi VirtualNamp») y una descripción.</li>
            <li>En <b>Redirect URIs</b> pega exactamente: <code class="copy" data-copy="${esc(spotify.redirect)}" title="Clic para copiar">${esc(spotify.redirect)}</code></li>
            <li>Marca <b>Web API</b>, acepta las condiciones y guarda.</li>
            <li>Copia el <b>Client ID</b> de tu app y pégalo aquí:</li>
          </ol>
          <form class="toolbar on-form" data-f="spid"><input name="id" placeholder="Client ID (32 letras y números)" aria-label="Client ID de Spotify" /><button class="btn-t primary" type="submit">Guardar</button></form>`
        }</div>`;
      foot.textContent = "";
      return;
    }
    const pb = spotify.playback;
    const it = pb?.item;
    body.innerHTML = `
      <div class="sp-now">
        ${img(it?.image, "♫")}
        <div class="sp-info">
          <b>${esc(it?.name ?? (pb ? "Nada sonando" : "Spotify no está sonando en ningún equipo"))}</b>
          <span>${esc(it ? [it.artists, it.album].filter(Boolean).join(" · ") : "Abre Spotify en tu PC o teléfono, o elige algo de abajo.")}</span>
          <input type="range" class="sp-seek" min="0" max="${Math.round(it?.duration ?? 0)}" value="${Math.round(pb?.progress ?? 0)}" ${it?.duration ? "" : "disabled"} aria-label="Posición en Spotify" />
          <div class="sp-ctl">
            <button class="btn-t ${pb?.shuffle ? "on" : ""}" data-sp="shuffle" title="Aleatorio">⤮</button>
            <button class="btn-t" data-sp="prev" title="Anterior">⏮</button>
            <button class="btn-t primary" data-sp="toggle" title="${pb?.playing ? "Pausa" : "Reproducir"}">${pb?.playing ? "❚❚" : "▶"}</button>
            <button class="btn-t" data-sp="next" title="Siguiente">⏭</button>
            <span class="sp-time">${it?.duration ? `${formatTime(pb?.progress ?? 0)} / ${formatTime(it.duration)}` : ""}</span>
            <input type="range" class="sp-vol" min="0" max="100" value="${pb?.device?.volume ?? 50}" ${pb?.device ? "" : "disabled"} aria-label="Volumen de Spotify" title="Volumen en ${esc(pb?.device?.name ?? "Spotify")}" />
            <select class="sp-dev" aria-label="Dónde suena"><option value="">${esc(pb?.device ? `En: ${pb.device.name}` : "Elegir dónde suena…")}</option></select>
          </div>
        </div>
      </div>
      <div class="toolbar wrap on-form sp-tabs">
        <button class="btn-t ${spView === "listas" ? "on" : ""}" data-v="listas">Mis listas</button>
        <button class="btn-t ${spView === "megusta" ? "on" : ""}" data-v="megusta">Me gusta</button>
        <form class="sp-search" data-f="sp"><input type="search" name="q" value="${esc(lastQuery.spotify)}" placeholder="Buscar en Spotify" aria-label="Buscar en Spotify" /><button class="btn-t" type="submit">Buscar</button></form>
      </div>
      <div class="list scroll on-list" data-list="spotify">${
        spItems
          ? spItems.length
            ? spItems
                .map(
                  (t, i) => `<div class="row${it?.uri === t.uri ? " cur" : ""}" data-i="${i}">${img(t.image, "♫")}<span class="t"><span class="ti">${esc(t.name)}</span><span class="ar">${esc(t.artists ?? "")}</span></span><span class="d">${t.duration ? formatTime(t.duration) : ""}</span></div>`,
                )
                .join("")
            : `<div class="empty">Nada por aquí.</div>`
          : `<div class="empty">Cargando…</div>`
      }</div>`;
    foot.innerHTML = `<span>Conectado${spotify.user ? ` como <b>${esc(spotify.user)}</b>` : ""}${spotify.premium === false ? " · <b>sin Premium: Spotify no deja controlar la reproducción</b>" : ""}</span><a href="#" data-a="logout">Desconectar</a>`;
    if (!spItems) void loadSp();
  }

  async function loadSp(): Promise<void> {
    try {
      spItems = spView === "listas" ? await spotify.playlists() : spView === "megusta" ? await spotify.liked() : await spotify.search(lastQuery.spotify);
    } catch (e) {
      spItems = [];
      toast((e as Error).message);
    }
    if (section === "spotify") renderSpotify();
  }

  async function fillDevices(sel: HTMLSelectElement): Promise<void> {
    try {
      const ds = await spotify.devices();
      const cur = sel.options[0].outerHTML;
      sel.innerHTML = cur + (ds.length ? ds.map((d) => `<option value="${esc(d.id)}">${d.active ? "● " : ""}${esc(d.name)} (${esc(d.type.toLowerCase())})</option>`).join("") : `<option value="" disabled>No hay ningún Spotify abierto</option>`);
    } catch (e) {
      toast((e as Error).message);
    }
  }

  // Estado de Spotify: se consulta mientras la sección está a la vista.
  let spTimer = 0;
  function poll(): void {
    clearInterval(spTimer);
    if (!(visible && section === "spotify" && spotify.connected && spotify.clientId)) return;
    const tick = () => {
      if (document.hidden) return;
      void spotify.refresh().catch(() => {});
    };
    tick();
    spTimer = window.setInterval(tick, 3000);
  }
  spotify.on("playback", (pb) => {
    if (section !== "spotify" || !visible) return;
    // No se redibuja mientras se arrastra una barra o está abierta la lista de equipos.
    if (spDragging || document.activeElement?.matches(".sp-dev")) return;
    const listScroll = body.querySelector<HTMLElement>(".on-list")?.scrollTop ?? 0;
    renderSpotify();
    const l = body.querySelector<HTMLElement>(".on-list");
    if (l) l.scrollTop = listScroll;
    void pb;
  });
  spotify.on("error", (m) => toast(m));
  spotify.on("change", () => {
    spItems = null;
    if (section === "spotify") render();
    poll();
  });

  async function spLogin(): Promise<void> {
    try {
      const url = await spotify.loginUrl();
      if (isDesktop) {
        await invoke("open_external", { url });
        toast("Inicia sesión en Spotify en tu navegador y vuelve aquí");
      } else location.assign(url);
    } catch (e) {
      toast((e as Error).message);
    }
  }
  async function spFinish(code?: string | null, state?: string | null, error?: string | null): Promise<void> {
    spotify.clientId = p.settings.spotifyClientId;
    try {
      await spotify.finishLogin(code, state, error);
      toast(`Spotify conectado${spotify.user ? `: ${spotify.user}` : ""}`);
      section = "spotify";
      localStorage.setItem("virtualnamp.onlineSection", section);
      showTab("online");
    } catch (e) {
      toast((e as Error).message);
    }
  }
  // Vuelta del inicio de sesión: en el escritorio llega por el servidor local; en la web, en la dirección.
  if (isDesktop) {
    const port = serverPort();
    if (port) spotify.setPort(port);
    void listen<{ code?: string; state?: string; error?: string }>("spotify-code", (e) => void spFinish(e.payload.code, e.payload.state, e.payload.error)).catch(() => {});
  } else {
    const u = new URL(location.href);
    const code = u.searchParams.get("code");
    const state = u.searchParams.get("state");
    const err = u.searchParams.get("error");
    if ((code || err) && state && (sessionStorage.getItem("virtualnamp.spotify.pending") || localStorage.getItem("virtualnamp.spotify.pending"))) {
      history.replaceState(null, "", u.pathname);
      setTimeout(() => void spFinish(code, state, err), 0);
    }
  }

  // ---------------- Acciones ----------------
  async function openLink(prov: EmbedProvider, text: string): Promise<void> {
    const e = parseEmbedUrl(text);
    if (!e || e.provider !== prov) {
      toast(prov === "youtube" ? "Ese no es un enlace de YouTube" : "Ese no es un enlace de SoundCloud");
      return;
    }
    const full = await describeEmbed(e);
    remember(full);
    results[prov] = [full];
    render();
    p.playItems([{ kind: "embed", e: full }]);
  }

  body.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target as HTMLFormElement;
    const kind = f.dataset.f;
    const q = (f.elements.namedItem("q") as HTMLInputElement | null)?.value.trim() ?? "";
    if (busy) return;
    busy = true;
    try {
      if (kind === "youtube" || kind === "soundcloud") {
        lastQuery[kind] = q;
        if (!q) return;
        if (/^https?:\/\//i.test(q) || /^(www\.)?(youtu|soundcloud)/i.test(q)) await openLink(kind, /^https?:/i.test(q) ? q : `https://${q}`);
        else if (kind === "youtube") {
          if (!p.settings.youtubeKey) return toast("Para buscar por nombre, configura tu clave de YouTube en ⚙ Ajustes → Servicios. También puedes pegar un enlace.");
          foot.textContent = "Buscando en YouTube…";
          results.youtube = await searchYouTube(q, p.settings.youtubeKey);
          render();
        } else toast("Pega el enlace completo de SoundCloud (su búsqueda no está abierta a otras apps)");
      } else if (kind === "libre") {
        lastQuery.libre = q;
        if (!q) return;
        foot.textContent = "Buscando…";
        libre.album = null;
        if (libre.source === "archive") {
          libre.albums = await searchArchive(q);
          libre.tracks = null;
        } else libre.tracks = await searchJamendo(q, p.settings.jamendoId);
        render();
      } else if (kind === "spid") {
        const id = (f.elements.namedItem("id") as HTMLInputElement).value.trim();
        if (!/^[0-9a-f]{32}$/i.test(id)) return toast("El Client ID son 32 letras (a-f) y números; cópialo del panel de Spotify");
        p.set("spotifyClientId", id);
        spotify.clientId = id;
        toast("Client ID guardado. Ahora conecta tu cuenta.");
        render();
      } else if (kind === "sp") {
        lastQuery.spotify = q;
        if (!q) return;
        spView = "buscar";
        spItems = null;
        render();
      }
    } catch (e) {
      toast((e as Error).message || "No se pudo completar la búsqueda");
      render();
    } finally {
      busy = false;
    }
  });

  body.addEventListener("change", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.matches("select[name=src]")) {
      libre = { source: (t as HTMLSelectElement).value as "archive" | "jamendo", albums: null, album: null, tracks: null };
      localStorage.setItem("virtualnamp.freeSource", libre.source);
      render();
    } else if (t.matches(".sp-seek")) void spotify.seek(Number((t as HTMLInputElement).value)).catch(() => {});
    else if (t.matches(".sp-vol")) void spotify.volume(Number((t as HTMLInputElement).value)).catch(() => {});
    else if (t.matches(".sp-dev")) {
      const id = (t as HTMLSelectElement).value;
      (t as HTMLSelectElement).blur();
      if (id) void spotify.transfer(id).catch(() => {});
    }
  });
  body.addEventListener("pointerdown", (ev) => {
    if ((ev.target as HTMLElement).matches(".sp-seek, .sp-vol")) spDragging = true;
  });
  document.addEventListener("pointerup", () => (spDragging = false));
  body.addEventListener("focusin", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.matches(".sp-dev")) void fillDevices(t as HTMLSelectElement);
  });

  body.addEventListener("click", async (ev) => {
    const t = ev.target as HTMLElement;
    const copy = t.closest<HTMLElement>("[data-copy]")?.dataset.copy;
    if (copy) {
      void navigator.clipboard?.writeText(copy).then(
        () => toast("Copiado"),
        () => toast(copy),
      );
      return;
    }
    const go = t.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (go) return showTab(go);
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    const row = t.closest<HTMLElement>(".row[data-i]");
    const i = Number(row?.dataset.i);

    if (section === "youtube" || section === "soundcloud") {
      const list = results[section] ?? recent().filter((e) => e.provider === section);
      if (a === "clear") {
        results[section] = null;
        return render();
      }
      if (a === "addall") {
        p.addToPlaylist(list.map((e) => ({ embed: e })));
        return toast(`${list.length} agregados a la lista`);
      }
      if (!row) return;
      const e = list[i];
      if (!e) return;
      remember(e);
      if (a === "add") {
        p.addToPlaylist([{ embed: e }]);
        return toast("Agregado a la lista");
      }
      p.playItems(list.map((x) => ({ kind: "embed", e: x })), i);
      return;
    }
    if (section === "libre") {
      if (a === "back") {
        libre.album = null;
        libre.tracks = null;
        return render();
      }
      const alb = t.closest<HTMLElement>("[data-alb]");
      if (alb && libre.albums) {
        const item = libre.albums[Number(alb.dataset.alb)];
        foot.textContent = "Abriendo…";
        try {
          libre.tracks = await archiveTracks(item);
          libre.album = item;
        } catch (e) {
          toast((e as Error).message);
        }
        render();
        body.querySelector<HTMLElement>(".on-list")!.scrollTop = 0;
        return;
      }
      const list = libre.tracks ?? [];
      if (a === "addall") {
        p.addToPlaylist(list.map((r) => ({ remote: r })));
        return toast(`${list.length} canciones agregadas a la lista`);
      }
      if (!row || !list[i]) return;
      if (a === "add") {
        p.addToPlaylist([{ remote: list[i] }]);
        return toast("Agregada a la lista");
      }
      p.playItems(list.map((s) => ({ kind: "stream", s })), i);
      return;
    }
    // Spotify
    if (a === "login") return void spLogin();
    if (a === "logout") {
      ev.preventDefault();
      spotify.logout();
      return toast("Spotify desconectado");
    }
    const v = t.closest<HTMLElement>("[data-v]")?.dataset.v as typeof spView | undefined;
    if (v) {
      spView = v;
      spItems = null;
      return render();
    }
    const sp = t.closest<HTMLElement>("[data-sp]")?.dataset.sp;
    const pb = spotify.playback;
    if (sp) {
      if (sp === "toggle") {
        if (pb?.playing) await spotify.pause().catch(() => {});
        else {
          if (p.state === "playing") p.pause();
          await spotify.play().catch(() => {});
        }
      } else if (sp === "next") await spotify.next().catch(() => {});
      else if (sp === "prev") await spotify.prev().catch(() => {});
      else if (sp === "shuffle") await spotify.shuffle(!pb?.shuffle).catch(() => {});
      return;
    }
    if (row && spItems?.[i]) {
      // Lo que suena en la app se pausa para no tener dos músicas a la vez.
      if (p.state === "playing") p.pause();
      await spotify.play(spItems[i]).catch(() => {});
    }
  });

  // Enlaces a páginas de servicios (guías): se abren en el navegador del sistema.
  document.addEventListener("click", (ev) => {
    const ext = (ev.target as HTMLElement).closest<HTMLAnchorElement>("a[data-ext]");
    if (!ext || !/^https:\/\//.test(ext.href)) return;
    ev.preventDefault();
    if (isDesktop) void invoke("open_external", { url: ext.href }).catch(() => {});
    else window.open(ext.href, "_blank", "noopener");
  });

  foot.addEventListener("click", (ev) => {
    if (!(ev.target as HTMLElement).closest("[data-a=logout]")) return;
    ev.preventDefault();
    spotify.logout();
    toast("Spotify desconectado");
  });

  seg.addEventListener("click", (ev) => {
    const s = (ev.target as HTMLElement).closest<HTMLElement>("[data-src]")?.dataset.src as Section | undefined;
    if (!s) return;
    section = s;
    localStorage.setItem("virtualnamp.onlineSection", s);
    render();
    poll();
  });

  // Si suena YouTube/SoundCloud/música libre, la fila actual se marca.
  p.on("track", () => visible && section !== "spotify" && render());
  p.on("settings", () => visible && section !== "spotify" && render());

  render();
  return {
    activate() {
      visible = true;
      render();
      poll();
    },
    refresh() {
      const now = document.querySelector('[data-panel="online"]');
      visible = !!now && !(now as HTMLElement).hidden;
      if (!visible) clearInterval(spTimer);
    },
  };
}
