/** Pestañas de listas: lista de reproducción, música, radios favoritas y búsqueda de radios. */
import { displayName, fold, formatTime, formatTotal } from "../lib/format";
import { canPickFolder, type Track } from "../lib/library";
import { isDesktop } from "../lib/desktop";
import { isNative } from "../lib/native";
import type { Player, PlaylistEntry } from "../lib/player";
import { COUNTRIES, GENRES, searchStations, toStation, type RBStation } from "../lib/radioBrowser";
import { toJSON, toM3U, type Station } from "../lib/radios";
import { mountPodcasts } from "./podcastsView";
import { mountOnline } from "./onlineView";
import { $, ask, download, esc, isTouch, pickFiles, toast } from "./dom";
import { VirtualList } from "./virtualList";

export interface ViewsApi {
  addMusic(): void;
  /** Botón ⏏: elegir canciones, ponerlas en la lista y reproducirlas. */
  openAndPlay(): Promise<void>;
  onTab(tab: string): void;
}

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
const webHttps = !isNative && typeof location !== "undefined" && location.protocol === "https:";

function logo(src?: string): string {
  if (src && /^https?:\/\//i.test(src)) {
    return `<img class="logo" loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(src)}" />`;
  }
  return `<span class="logo ph">♪</span>`;
}

/** Cambia de pestaña (lo registra main.ts). */
export let showTab: (tab: string) => void = () => {};
export function setTabSwitcher(fn: (tab: string) => void): void {
  showTab = fn;
}

export function mountViews(p: Player): ViewsApi {
  // Las imágenes rotas de logos se reemplazan por un símbolo (CSP no permite onerror en línea).
  document.addEventListener(
    "error",
    (e) => {
      const t = e.target;
      if (t instanceof HTMLImageElement && t.classList.contains("logo")) {
        const ph = document.createElement("span");
        ph.className = "logo ph";
        ph.textContent = "♪";
        t.replaceWith(ph);
      }
    },
    true,
  );

  const lib = mountLibrary(p);
  const pl = mountPlaylist(p);
  const rad = mountRadios(p);
  const sr = mountSearch(p);
  const pod = mountPodcasts(p);
  const onl = mountOnline(p);
  p.on("track", () => {
    lib.refresh();
    pl.refresh();
    rad.refresh();
    sr.refresh();
    pod.refresh();
    onl.refresh();
  });
  p.on("state", () => {
    pl.refresh();
    rad.refresh();
    sr.refresh();
    lib.refresh();
  });
  return {
    addMusic: lib.addMusic,
    openAndPlay: lib.openAndPlay,
    onTab(tab) {
      if (tab === "buscar") sr.activate();
      if (tab === "podcasts") pod.activate();
      onl.refresh();
      if (tab === "online") onl.activate();
    },
  };
}

// ---------------------------------------------------------------------------
// Música
// ---------------------------------------------------------------------------

function mountLibrary(p: Player) {
  const L = p.library;
  const box = $("#lib-list");
  const q = $<HTMLInputElement>("#lib-q");
  const sort = $<HTMLSelectElement>("#lib-sort");
  const favBtn = $("#lib-fav");
  const sources = $("#lib-sources");
  const perm = $("#lib-perm");
  const progress = $("#lib-progress");
  const count = $("#lib-count");
  const fileAudio = $<HTMLInputElement>("#file-audio");
  const fileDir = $<HTMLInputElement>("#file-dir");
  let onlyFav = false;
  let items: Track[] = [];
  let cacheKey = "";

  const vl = new VirtualList<Track>(box, (t, i) => {
    const cur = p.isPlayingItem({ trackId: t.id }) ? " cur" : "";
    const sub = [t.artist, t.album].filter(Boolean).join(" · ");
    const imported = t.source === "idb" || t.source === "mem" || (t.source === "desktop" && !t.rootId);
    return `<div class="row${cur}" data-k="${esc(t.id)}">
      <span class="n">${i + 1}.</span>
      <span class="t"><span class="ti">${esc(t.title)}</span><span class="ar">${esc(sub)}</span></span>
      ${t.video ? `<span class="badge vid" title="Video">VIDEO</span>` : ""}<span class="d">${formatTime(t.duration)}</span>
      <span class="acts">
        <button data-a="fav" class="${t.fav ? "fav-on" : "hov"}" title="${t.fav ? "Quitar de favoritas" : "Marcar como favorita"}" aria-label="Favorita">${t.fav ? "★" : "☆"}</button>
        <button data-a="add" class="hov" title="Añadir a la lista" aria-label="Añadir a la lista">＋</button>
        ${imported ? `<button data-a="del" class="hov desk" title="Quitar de la app" aria-label="Quitar">✕</button>` : ""}
      </span>
    </div>`;
  });

  box.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>(".row");
    if (!row) {
      const b = t.closest<HTMLElement>("[data-do]");
      if (b) actions[b.dataset.do!]?.();
      return;
    }
    const id = row.dataset.k!;
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "fav") L.toggleFav(id);
    else if (a === "add") {
      p.addToPlaylist([{ track: id }]);
      toast("Añadida a la lista");
    } else if (a === "del") L.removeTracks([id]);
    else p.playIn("library", items.map((x) => x.id), id);
  });

  q.addEventListener("input", () => update());
  sort.onchange = () => update();
  favBtn.onclick = () => {
    onlyFav = !onlyFav;
    favBtn.classList.toggle("on", onlyFav);
    update();
  };
  $("#lib-playall").onclick = () => {
    if (items.length) p.playIn("library", items.map((x) => x.id), items[0].id);
  };
  $("#lib-queueall").onclick = () => {
    if (!items.length) return;
    p.addToPlaylist(items.map((t) => ({ track: t.id })));
    toast(`${items.length} canciones añadidas a la lista`);
  };

  const actions: Record<string, () => void> = {
    folder: async () => {
      try {
        await L.addFolder();
      } catch (e) {
        toast((e as Error).message);
      }
    },
    files: async () => {
      if (isDesktop) {
        try {
          const r = await L.addDesktopFiles();
          if (r.added || r.skipped) toast(`${r.added} canciones agregadas${r.skipped ? ` (${r.skipped} ya estaban o no son audio)` : ""}`);
        } catch (e) {
          toast(`No se pudieron agregar: ${(e as Error)?.message ?? e}`, 6000);
        }
        return;
      }
      const files = await pickFiles(fileAudio);
      if (files.length) importFiles(files);
    },
    dir: async () => {
      const files = await pickFiles(fileDir);
      if (files.length) importFiles(files);
    },
    rescan: () => L.rescanAll(),
    native: async () => {
      try {
        const n = await L.scanNative(p.settings.musicFolderOnly);
        toast(n ? `${n} canciones encontradas` : "No se encontraron canciones en el teléfono");
      } catch (e) {
        const msg = (e as Error).message || "";
        toast(/permis|denied/i.test(msg) ? "Sin permiso para leer tu música. Actívalo en Ajustes de Android → Apps → VirtualNamp." : `No se pudo leer la música: ${msg}`, 6000);
      }
    },
    reconnect: async () => {
      const ok = await L.reconnect();
      if (!ok) toast("Sin permiso no se pueden leer las canciones de esa carpeta");
    },
  };

  async function importFiles(files: File[]): Promise<string[]> {
    const r = await L.importFiles(files, p.settings.persistImports);
    if (r.error) toast(r.error, 5000);
    else toast(`${r.added} canciones agregadas${r.skipped ? ` (${r.skipped} omitidas)` : ""}`);
    return r.ids;
  }

  function renderSources(): void {
    const btns: string[] = [];
    if (isNative) {
      btns.push(`<button class="btn-t primary" data-do="native">📱 Buscar música en el teléfono</button>`);
    } else if (canPickFolder) {
      btns.push(`<button class="btn-t primary" data-do="folder">📁 ${L.roots.length ? "Conectar otra carpeta" : "Conectar carpeta de Música"}</button>`);
      if (L.roots.length) btns.push(`<button class="btn-t" data-do="rescan" title="Buscar canciones nuevas">↻ Actualizar</button>`);
    }
    btns.push(`<button class="btn-t${!isNative && !canPickFolder ? " primary" : ""}" data-do="files">＋ Agregar canciones</button>`);
    if (!isNative && !canPickFolder && !isTouch && "webkitdirectory" in HTMLInputElement.prototype) {
      btns.push(`<button class="btn-t" data-do="dir">＋ Agregar carpeta</button>`);
    }
    const chips = L.roots
      .map((r) => {
        const st = L.status.get(r.id);
        const warn = st !== "granted";
        return `<span class="chip${warn ? " warn" : ""}" title="${esc(warn ? (r.path ? "No se encontró la carpeta" : "Necesita permiso") : r.path ?? "Conectada")}">📁 ${esc(r.name)}${warn ? " ⚠" : ""}<button data-root="${esc(r.id)}" title="Desconectar carpeta" aria-label="Desconectar">✕</button></span>`;
      })
      .join("");
    sources.innerHTML = btns.join("") + (chips ? `<span class="chips">${chips}</span>` : "");

    const need = L.rootsNeedingPermission();
    perm.hidden = !need.length;
    if (need.length) {
      perm.innerHTML = `<span>🔒 El navegador pide permiso otra vez para leer ${need.map((r) => `«${esc(r.name)}»`).join(", ")}.</span><button class="btn-t primary" data-do="reconnect">Permitir acceso</button>`;
    }
  }
  for (const el of [sources, perm]) {
    el.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement;
      const root = t.closest<HTMLElement>("[data-root]")?.dataset.root;
      if (root) {
        const r = L.roots.find((x) => x.id === root);
        if (r && confirm(`¿Desconectar la carpeta «${r.name}»? Tus archivos no se borran.`)) await L.removeRoot(root);
        return;
      }
      const d = t.closest<HTMLElement>("[data-do]")?.dataset.do;
      if (d) actions[d]?.();
    });
  }

  function emptyHtml(): string {
    if (L.tracks.size && (q.value || onlyFav)) {
      return `<div class="empty">${onlyFav && !q.value ? "Aún no marcas canciones como favoritas. Toca ☆ en una canción." : `Sin resultados para «${esc(q.value)}».`}</div>`;
    }
    if (L.progress) return `<div class="empty">Buscando canciones…</div>`;
    if (isNative) {
      return `<div class="empty"><h4>Tu música del teléfono</h4>Toca el botón para cargar las canciones guardadas en tu teléfono (MP3 y otros formatos). La primera vez Android te pedirá permiso para leer tu música.<br><button class="btn-t primary" data-do="native">📱 Buscar música en el teléfono</button></div>`;
    }
    if (canPickFolder && L.roots.length) {
      const names = L.roots.map((r) => `«${esc(r.name)}»`).join(", ");
      return `<div class="empty"><h4>No encontré canciones</h4>Revisé ${names} (con sus subcarpetas) y no hay archivos de audio (MP3, WAV, M4A, FLAC, OGG). Elige la carpeta donde tienes tu música, o elige los archivos uno por uno.<br><button class="btn-t primary" data-do="folder">📁 Elegir otra carpeta</button><button class="btn-t" data-do="files">＋ Elegir archivos</button></div>`;
    }
    if (canPickFolder) {
      return `<div class="empty"><h4>Conecta tu carpeta de Música</h4>Elige tu carpeta <b>Música</b> (o <b>Music</b>) y VirtualNamp leerá tus MP3 directamente de ahí, sin copiarlos. Se incluyen las subcarpetas.${isDesktop ? "" : " La próxima vez que abras la app solo tendrás que confirmar el permiso."}<br><button class="btn-t primary" data-do="folder">📁 Conectar carpeta de Música</button><button class="btn-t" data-do="files">＋ Elegir archivos sueltos</button></div>`;
    }
    return `<div class="empty"><h4>Agrega tus canciones</h4>Toca <b>Agregar canciones</b>, entra a la carpeta <b>Music</b> y selecciona tus MP3 (mantén pulsado uno para elegir varios). ${p.settings.persistImports ? "Se guarda una copia dentro de la app para que sigan aquí la próxima vez." : ""}<br><button class="btn-t primary" data-do="files">＋ Agregar canciones</button></div>`;
  }

  function update(): void {
    const key = `${L.version}|${q.value}|${sort.value}|${onlyFav}`;
    if (key !== cacheKey) {
      cacheKey = key;
      const words = fold(q.value).split(/\s+/).filter(Boolean);
      let list = L.list;
      if (onlyFav) list = list.filter((t) => t.fav);
      // Más escuchadas e historial: solo las que ya sonaron.
      if (sort.value === "plays" || sort.value === "recent") list = list.filter((t) => t.plays);
      if (words.length) {
        list = list.filter((t) => {
          const hay = fold(`${t.title} ${t.artist} ${t.album} ${t.path}`);
          return words.every((w) => hay.includes(w));
        });
      }
      const by = sort.value;
      const cmp = (a: string, b: string) => collator.compare(a || "￿", b || "￿");
      list.sort((a, b) => {
        if (by === "added") return b.added - a.added || cmp(a.title, b.title);
        if (by === "plays") return (b.plays ?? 0) - (a.plays ?? 0) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0);
        if (by === "recent") return (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0);
        if (by === "title") return cmp(a.title, b.title);
        if (by === "path") return cmp(a.path, b.path);
        if (by === "album") return cmp(a.album, b.album) || (a.track ?? 0) - (b.track ?? 0) || cmp(a.title, b.title);
        return cmp(a.artist, b.artist) || cmp(a.album, b.album) || (a.track ?? 0) - (b.track ?? 0) || cmp(a.title, b.title);
      });
      items = list;
      vl.setEmpty(
        (sort.value === "plays" || sort.value === "recent") && L.list.length
          ? `<div class="empty"><h4>Todavía no hay historial</h4>Aquí aparecen las canciones que escuches (cuentan cuando pasa la mitad o 30 segundos).</div>`
          : emptyHtml(),
      );
      vl.setItems(items);
      const total = items.reduce((s, t) => s + (t.duration || 0), 0);
      count.textContent = items.length ? `${items.length.toLocaleString("es")} ${items.length === 1 ? "canción" : "canciones"} · ${formatTotal(total)}` : "";
    }
    renderSources();
    const pr = L.progress;
    progress.hidden = !pr;
    if (pr) {
      progress.classList.toggle("indet", !pr.total);
      ($(".bar", progress) as HTMLElement).style.width = pr.total ? `${(pr.done / pr.total) * 100}%` : "";
      $("span", progress).textContent = pr.total ? `${pr.label}: ${pr.done} / ${pr.total}` : pr.label;
    }
  }

  p.on("change", update);
  p.on("settings", () => {
    cacheKey = "";
    update();
  });
  update();

  return {
    update,
    refresh: () => vl.refresh(),
    addMusic(): void {
      if (isNative) actions.native();
      else if (canPickFolder && !L.roots.length) actions.folder();
      else actions.files();
    },
    async openAndPlay(): Promise<void> {
      if (isNative) {
        // Android lee la música del teléfono: se muestra para elegir.
        showTab("musica");
        if (!L.tracks.size) actions.native();
        return;
      }
      let ids: string[] = [];
      try {
        if (isDesktop) {
          const r = await L.addDesktopFiles();
          ids = r.ids;
          if (r.added) toast(`${r.added} canciones agregadas a tu música`);
        } else {
          const files = await pickFiles(fileAudio);
          if (files.length) ids = await importFiles(files);
        }
      } catch (e) {
        toast(`No se pudieron abrir: ${(e as Error)?.message ?? e}`, 6000);
        return;
      }
      if (!ids.length) return;
      p.addToPlaylist(
        ids.map((track) => ({ track })),
        true,
      );
      showTab("lista");
    },
  };
}

// ---------------------------------------------------------------------------
// Lista de reproducción
// ---------------------------------------------------------------------------

function mountPlaylist(p: Player) {
  const box = $("#pl-list");
  const foot = $("#pl-foot");
  const vl = new VirtualList<PlaylistEntry>(box, (e, i) => {
    const l = p.entryLabel(e);
    const cur = p.isCurrent("playlist", e.key) ? " cur" : "";
    return `<div class="row${cur}${l.missing ? " missing" : ""}" data-k="${esc(e.key)}">
      <span class="n">${i + 1}.</span>
      <span class="t"><span class="ti">${esc(l.title)}</span></span>
      ${l.live ? `<span class="badge">EN VIVO</span>` : `<span class="d">${formatTime(l.duration)}</span>`}
      <span class="acts">
        <button data-a="up" class="hov desk" title="Subir" aria-label="Subir">▲</button>
        <button data-a="down" class="hov desk" title="Bajar" aria-label="Bajar">▼</button>
        <button data-a="del" class="hov" title="Quitar de la lista" aria-label="Quitar">✕</button>
      </span>
    </div>`;
  });
  vl.setEmpty(`<div class="empty"><h4>La lista está vacía</h4>Añade canciones con <b>＋</b> desde la pestaña Música, o emisoras desde Radios. También puedes pulsar «A la lista» para añadir todas las canciones que estás viendo.<br><button class="btn-t" data-do="musica">Ir a Música</button><button class="btn-t" data-do="radios">Ir a Radios</button></div>`);

  box.addEventListener("click", (ev) => {
    const t = ev.target as HTMLElement;
    const go = t.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (go) return showTab(go);
    const row = t.closest<HTMLElement>(".row");
    if (!row) return;
    const k = row.dataset.k!;
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "up") p.movePlaylist(k, -1);
    else if (a === "down") p.movePlaylist(k, 1);
    else if (a === "del") p.removeFromPlaylist([k]);
    else p.playIn("playlist", p.playlist.map((x) => x.key), k);
  });

  $("#pl-addall").onclick = () => showTab("musica");
  $("#pl-clear").onclick = () => {
    if (!p.playlist.length) return;
    p.clearPlaylist();
    toast("Lista vaciada · ↶ Deshacer (Ctrl+Z) la recupera");
  };
  // Deshacer y "quitar al terminar"
  const undoBtn = $<HTMLButtonElement>("#pl-undo");
  const autoBtn = $("#pl-autoremove");
  undoBtn.onclick = () => p.undoPlaylist();
  autoBtn.onclick = () => {
    p.set("removePlayed", !p.settings.removePlayed);
    toast(p.settings.removePlayed ? "Cada canción sale de la lista cuando termina" : "Las canciones se quedan en la lista");
  };
  const syncPlTools = () => {
    undoBtn.disabled = !p.canUndo;
    autoBtn.classList.toggle("on", p.settings.removePlayed);
    autoBtn.setAttribute("aria-pressed", String(p.settings.removePlayed));
  };
  p.on("playlist", syncPlTools);
  p.on("settings", syncPlTools);
  syncPlTools();
  // Listas guardadas
  const saved = $<HTMLSelectElement>("#pl-saved");
  let active = "";
  function renderSaved(): void {
    const ls = p.lists;
    const cur = ls.find((l) => l.id === active);
    const opt = (v: string, t: string) => `<option value="${esc(v)}">${esc(t)}</option>`;
    saved.innerHTML =
      opt("", cur ? `Lista: ${cur.name}` : "Mis listas…") +
      (ls.length ? `<optgroup label="Abrir">${ls.map((l) => opt(`open:${l.id}`, `${l.name} (${l.items.length})`)).join("")}</optgroup>` : "") +
      `<optgroup label="Guardar">${cur ? opt(`save:${cur.id}`, `Guardar cambios en «${cur.name}»`) : ""}${opt("new", "Guardar como lista nueva…")}</optgroup>` +
      (cur ? `<optgroup label="«${esc(cur.name)}»">${opt(`ren:${cur.id}`, "Renombrar…")}${opt(`del:${cur.id}`, "Borrar…")}</optgroup>` : "");
    saved.value = "";
  }
  saved.onchange = async () => {
    const v = saved.value;
    saved.value = "";
    const [cmd, id] = v.split(":");
    const l = p.lists.find((x) => x.id === id);
    if (cmd === "open" && l) {
      if (p.playlist.length && active !== l.id) {
        const r = await ask({ title: "Abrir lista", text: `La lista actual se reemplaza por «${l.name}». Si quieres conservarla, guárdala primero.`, ok: "Abrir" });
        if (r == null) return renderSaved();
      }
      const missing = p.openList(l.id);
      active = l.id;
      toast(missing ? `«${l.name}»: ${missing} canciones ya no están en tu música` : `Lista «${l.name}» abierta`);
    } else if (cmd === "save" && l) {
      p.saveList(l.name);
      toast(`Lista «${l.name}» guardada`);
    } else if (cmd === "new") {
      if (!p.playlist.length) {
        toast("La lista está vacía: agrega canciones o radios primero");
        return renderSaved();
      }
      const name = await ask({ title: "Guardar lista", text: "Nombre de la lista:", input: "", ok: "Guardar" });
      if (name) {
        const exists = p.lists.some((x) => x.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
        if (exists && (await ask({ title: "Reemplazar", text: `Ya tienes una lista «${name}». ¿Reemplazarla?`, ok: "Reemplazar" })) == null) return renderSaved();
        active = p.saveList(name).id;
        toast(`Lista «${name}» guardada`);
      }
    } else if (cmd === "ren" && l) {
      const name = await ask({ title: "Renombrar lista", input: l.name, ok: "Renombrar" });
      if (name) p.renameList(l.id, name);
    } else if (cmd === "del" && l) {
      if ((await ask({ title: "Borrar lista", text: `¿Borrar la lista guardada «${l.name}»? Las canciones no se borran.`, ok: "Borrar" })) != null) {
        p.deleteList(l.id);
        active = "";
      }
    }
    renderSaved();
  };
  p.on("playlist", renderSaved);
  renderSaved();

  const sortSel = $<HTMLSelectElement>("#pl-sort");
  sortSel.onchange = () => {
    if (sortSel.value) p.sortPlaylist(sortSel.value as "title" | "artist" | "random");
    sortSel.value = "";
  };
  $("#pl-m3u").onclick = () => {
    if (!p.playlist.length) return toast("La lista está vacía");
    const lines = ["#EXTM3U"];
    for (const e of p.playlist) {
      if (e.station) lines.push(`#EXTINF:-1,${e.station.name}`, e.station.url);
      else {
        const t = e.track ? p.library.get(e.track) : undefined;
        if (t) lines.push(`#EXTINF:${Math.round(t.duration ?? -1)},${displayName(t)}`, t.path);
      }
    }
    download("lista-virtualnamp.m3u", lines.join("\n") + "\n", "audio/x-mpegurl");
  };

  function update(): void {
    vl.setItems(p.playlist);
    const total = p.playlist.reduce((s, e) => s + (p.entryLabel(e).duration || 0), 0);
    foot.textContent = p.playlist.length ? `${p.playlist.length} elementos · ${formatTotal(total)}` : "";
  }
  p.on("playlist", update);
  p.on("change", () => {
    vl.refresh();
  });
  update();
  return { update, refresh: () => vl.refresh() };
}

// ---------------------------------------------------------------------------
// Radios favoritas
// ---------------------------------------------------------------------------

function stationSub(s: Pick<Station, "country" | "codec" | "bitrate" | "tags">): string {
  return [s.country, [s.codec, s.bitrate ? `${s.bitrate} kbps` : ""].filter(Boolean).join(" "), s.tags?.split(",").slice(0, 3).join(", ")]
    .filter(Boolean)
    .join(" · ");
}

function mountRadios(p: Player) {
  const box = $("#rad-list");
  const foot = $("#rad-foot");
  const dlg = $<HTMLDialogElement>("#dlg-station");
  const form = $<HTMLFormElement>("#st-form");
  let editing: string | null = null;

  const vl = new VirtualList<Station>(box, (s) => {
    const cur = p.isPlayingItem({ stationUrl: s.url }) ? " cur" : "";
    const warn = webHttps && s.url.startsWith("http:") ? `<span class="badge warn" title="Con http puede no sonar en la versión web; en la app de Android sí">http</span>` : "";
    return `<div class="row${cur}" data-k="${esc(s.id)}">
      ${logo(s.favicon)}
      <span class="t"><span class="ti">${esc(s.name)}</span><span class="ar">${esc(stationSub(s))}</span></span>
      ${warn}
      <span class="acts">
        <button data-a="add" class="hov desk" title="Añadir a la lista" aria-label="Añadir a la lista">＋</button>
        <button data-a="up" class="hov desk" title="Subir" aria-label="Subir">▲</button>
        <button data-a="down" class="hov desk" title="Bajar" aria-label="Bajar">▼</button>
        <button data-a="edit" class="hov" title="Editar" aria-label="Editar">✎</button>
        <button data-a="del" class="hov" title="Eliminar" aria-label="Eliminar">✕</button>
      </span>
    </div>`;
  });
  vl.setEmpty(`<div class="empty"><h4>Aún no tienes radios favoritas</h4>Búscalas por nombre, país o género en <b>Buscar radios</b> y toca ☆ para guardarlas. También puedes añadir una emisora con su enlace de streaming.<br><button class="btn-t primary" data-do="buscar">Buscar radios</button><button class="btn-t" data-do="add">＋ Añadir con enlace</button></div>`);

  box.addEventListener("click", (ev) => {
    const t = ev.target as HTMLElement;
    const go = t.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (go === "add") return openDialog(null);
    if (go) return showTab(go);
    const row = t.closest<HTMLElement>(".row");
    if (!row) return;
    const id = row.dataset.k!;
    const s = p.radios.get(id);
    if (!s) return;
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "up") p.radios.move(id, -1);
    else if (a === "down") p.radios.move(id, 1);
    else if (a === "edit") openDialog(s);
    else if (a === "add") {
      p.addToPlaylist([{ station: s }]);
      toast("Emisora añadida a la lista");
    } else if (a === "del") {
      if (confirm(`¿Quitar «${s.name}» de tus radios?`)) p.radios.remove(id);
    } else p.playIn("radios", p.radios.all.map((x) => x.id), id);
  });

  function openDialog(s: Station | null): void {
    editing = s?.id ?? null;
    $("#st-title").textContent = s ? "Editar emisora" : "Añadir emisora";
    const f = form.elements as unknown as Record<string, HTMLInputElement>;
    f.name.value = s?.name ?? "";
    f.url.value = s?.url ?? "";
    f.homepage.value = s?.homepage ?? "";
    f.favicon.value = s?.favicon ?? "";
    dlg.showModal();
  }
  dlg.addEventListener("close", () => {
    if (dlg.returnValue !== "ok") return;
    const f = form.elements as unknown as Record<string, HTMLInputElement>;
    const data = {
      name: f.name.value.trim(),
      url: f.url.value.trim(),
      homepage: f.homepage.value.trim() || undefined,
      favicon: f.favicon.value.trim() || undefined,
    };
    if (!data.name || !/^https?:\/\//i.test(data.url)) return toast("Revisa el nombre y el enlace (debe empezar por http:// o https://)");
    if (editing) p.radios.update(editing, data);
    else {
      const before = p.radios.all.length;
      p.radios.add(data);
      toast(p.radios.all.length > before ? "Emisora guardada" : "Esa emisora ya estaba en tus favoritas");
    }
  });

  $("#rad-add").onclick = () => openDialog(null);
  $("#rad-export").onclick = () => {
    if (!p.radios.all.length) return toast("No hay emisoras para exportar");
    const m3u = confirm("¿Exportar como lista .m3u (compatible con otros reproductores)?\n\nAceptar: .m3u · Cancelar: .json (con logos y detalles)");
    if (m3u) download("radios-virtualnamp.m3u", toM3U(p.radios.all), "audio/x-mpegurl");
    else download("radios-virtualnamp.json", toJSON(p.radios.all));
  };
  $("#rad-import").onclick = async () => {
    const [file] = await pickFiles($<HTMLInputElement>("#file-import"));
    if (!file) return;
    toast(p.importBackup(await file.text()));
  };

  function update(): void {
    vl.setItems([...p.radios.all]);
    foot.textContent = p.radios.all.length ? `${p.radios.all.length} emisoras favoritas` : "";
  }
  p.on("change", update);
  update();
  return { update, refresh: () => vl.refresh() };
}

// ---------------------------------------------------------------------------
// Buscar radios (radio-browser.info)
// ---------------------------------------------------------------------------

function mountSearch(p: Player) {
  const box = $("#sr-list");
  const form = $<HTMLFormElement>("#sr-form");
  const name = $<HTMLInputElement>("#sr-name");
  const tag = $<HTMLInputElement>("#sr-tag");
  const country = $<HTMLSelectElement>("#sr-country");
  const order = $<HTMLSelectElement>("#sr-order");
  const httpsOnly = $<HTMLInputElement>("#sr-https");
  const foot = $("#sr-foot");
  $("#sr-https-wrap").hidden = !webHttps;
  $("#sr-genres").innerHTML = GENRES.map((g) => `<option value="${g}"></option>`).join("");
  country.innerHTML = COUNTRIES.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("");
  country.value = p.settings.country;

  type Result = Station & { votes: number };
  let results: Result[] = [];
  let raw: RBStation[] = [];
  let offset = 0;
  let loading = false;
  let searched = false;
  let lastQuery = "";

  const isFav = (s: Station) => !!((s.uuid && p.radios.findByUuid(s.uuid)) || p.radios.findByUrl(s.url));
  const vl = new VirtualList<Result>(box, (s) => {
    const cur = p.isPlayingItem({ stationUrl: s.url }) ? " cur" : "";
    const fav = isFav(s);
    const warn = webHttps && s.url.startsWith("http:") ? `<span class="badge warn" title="Puede no sonar en la versión web">http</span>` : "";
    return `<div class="row${cur}" data-k="${esc(s.id)}">
      ${logo(s.favicon)}
      <span class="t"><span class="ti">${esc(s.name)}</span><span class="ar">${esc(stationSub(s))}${s.votes ? ` · ♥ ${s.votes}` : ""}</span></span>
      ${warn}
      <span class="acts">
        <button data-a="add" class="hov desk" title="Añadir a la lista" aria-label="Añadir a la lista">＋</button>
        <button data-a="fav" class="${fav ? "fav-on" : ""}" title="${fav ? "Quitar de favoritas" : "Guardar en favoritas"}" aria-label="Favorita">${fav ? "★" : "☆"}</button>
      </span>
    </div>`;
  });

  box.addEventListener("click", (ev) => {
    const t = ev.target as HTMLElement;
    const row = t.closest<HTMLElement>(".row");
    if (!row) return;
    const s = results.find((r) => r.id === row.dataset.k);
    if (!s) return;
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    if (a === "fav") {
      const existing = (s.uuid && p.radios.findByUuid(s.uuid)) || p.radios.findByUrl(s.url);
      if (existing) {
        p.radios.remove(existing.id);
        toast(`«${s.name}» quitada de favoritas`);
      } else {
        const { votes: _v, id: _id, ...st } = s;
        p.radios.add(st);
        toast(`«${s.name}» guardada en tus radios`);
      }
      vl.refresh();
    } else if (a === "add") {
      const { votes: _v, ...st } = s;
      p.addToPlaylist([{ station: st }]);
      toast("Emisora añadida a la lista");
    } else {
      p.playIn("search", results.map((r) => r.id), s.id, results);
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(false);
  });
  country.onchange = () => {
    p.set("country", country.value);
    run(false);
  };
  order.onchange = () => run(false);
  httpsOnly.onchange = () => apply();

  function apply(): void {
    const filtered = raw.filter((s) => !(webHttps && httpsOnly.checked && (s.url_resolved || s.url).startsWith("http:")));
    results = filtered.map((s) => ({ ...toStation(s), id: s.stationuuid, votes: s.votes }));
    vl.setItems(results);
    const hidden = raw.length - filtered.length;
    foot.innerHTML = raw.length
      ? `${results.length} emisoras${hidden ? ` (${hidden} ocultas por usar http)` : ""} · <button class="btn-t" data-more>Más resultados</button>`
      : "Directorio libre de radio-browser.info";
    foot.querySelector("[data-more]")?.addEventListener("click", () => run(true));
  }

  async function run(more: boolean): Promise<void> {
    if (loading) return;
    const params = { name: name.value, tag: tag.value, countrycode: country.value, order: order.value as "votes" };
    const qkey = JSON.stringify(params);
    if (!more || qkey !== lastQuery) {
      offset = 0;
      raw = [];
    }
    lastQuery = qkey;
    loading = true;
    searched = true;
    if (!more) {
      vl.setEmpty(`<div class="empty">Buscando emisoras…</div>`);
      vl.setItems([]);
    }
    try {
      const list = await searchStations({ ...params, offset, limit: 60 });
      offset += list.length;
      const seen = new Set(raw.map((r) => r.stationuuid));
      raw = raw.concat(list.filter((s) => !seen.has(s.stationuuid)));
      vl.setEmpty(`<div class="empty">No se encontraron emisoras. Prueba con otro nombre, género o «Todos los países».</div>`);
      apply();
      if (more && !list.length) toast("No hay más resultados");
    } catch {
      vl.setEmpty(`<div class="empty"><h4>Sin conexión con el directorio</h4>No se pudo consultar radio-browser.info. Revisa tu conexión a internet y vuelve a intentar.<br><button class="btn-t" data-do="retry">Reintentar</button></div>`);
      vl.setItems([]);
      box.querySelector("[data-do=retry]")?.addEventListener("click", () => run(false));
    } finally {
      loading = false;
    }
  }

  p.on("change", () => vl.refresh());
  return {
    refresh: () => vl.refresh(),
    /** Primera vez que se abre la pestaña: muestra las más votadas del país. */
    activate(): void {
      if (!searched) run(false);
    },
  };
}
