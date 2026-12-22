/** Pestaña de ajustes. */
import { showLegal } from "./legal";
import { showHelp } from "./help";
import { formatBytes } from "../lib/format";
import { isDesktop } from "../lib/desktop";
import { isNative } from "../lib/native";
import type { Player } from "../lib/player";
import type { Skin, Theme } from "../lib/settings";
import { $, download, esc, isTouch, pickFiles, toast } from "./dom";

/** Nombre y colores de muestra: panel (2), pantalla y letra. */
const SKIN_INFO: Array<[Skin, string, string, string, string, string]> = [
  ["clasica", "Clásica", "#3d3d58", "#262638", "#000", "#00e600"],
  ["plata", "Plata", "#a9aab4", "#7b7c88", "#000", "#59e05a"],
  ["cobalto", "Cobalto", "#e3e7ef", "#adb5c7", "#1d3d8d", "#eef4ff"],
  ["turquesa", "Turquesa", "#262a30", "#111316", "#072b35", "#86f6ff"],
  ["grafito", "Grafito", "#2d2f34", "#2a2c31", "#1c1e22", "#2fe06a"],
  ["carbon", "Carbón", "#3a3a3a", "#232323", "#000", "#28e028"],
];

const THEMES: Array<[Theme, string, string]> = [
  ["piel", "De la piel", "#d6d8e6"],
  ["verde", "Verde", "#3dff7f"],
  ["ambar", "Ámbar", "#ffb32b"],
  ["cian", "Cian", "#3be6ff"],
  ["rosa", "Rosa", "#ff73b5"],
];

export function mountSettings(p: Player): () => void {
  const box = $("#settings");

  function render(): void {
    const s = p.settings;
    const imported = p.library.list.filter((t) => t.source === "idb").length;
    box.innerHTML = `
      <fieldset>
        <legend>PIEL</legend>
        <div class="skins">${SKIN_INFO.map(
          ([id, name, a, b, sc, c]) =>
            `<button class="skin-sw" data-skin="${id}" aria-pressed="${s.skin === id}" style="--a:${a};--b:${b};--s:${sc};--c:${c}"><span class="pv"><i></i><i></i></span>${name}</button>`,
        ).join("")}</div>
      </fieldset>

      <fieldset>
        <legend>COLOR DE PANTALLA</legend>
        <div class="themes">${THEMES.map(([id, name, c]) => `<button class="theme-sw" data-theme="${id}" style="color:${c}" aria-pressed="${s.theme === id}">${name}</button>`).join("")}</div>
      </fieldset>

      <fieldset>
        <legend>MÚSICA</legend>
        ${
          isNative
            ? `<label class="check"><input type="checkbox" data-set="musicFolderOnly" ${s.musicFolderOnly ? "checked" : ""}/> Solo canciones de la carpeta <b>Music</b> del teléfono</label>
               <p>Si lo desactivas se incluyen todas las canciones que Android reconoce (también en Descargas).</p>`
            : `<label class="check"><input type="checkbox" data-set="persistImports" ${s.persistImports ? "checked" : ""}/> Guardar una copia de las canciones que agregas a mano</label>
               <p>Así siguen disponibles al volver a abrir la app (útil en Android y en navegadores sin acceso a carpetas). Las carpetas conectadas del PC nunca se copian.</p>
               <p id="storage-info">${imported ? `${imported} canciones copiadas en la app.` : ""}</p>
               <div class="row-btns"><button class="btn-t danger" data-do="clear-imported" ${imported ? "" : "disabled"}>Borrar canciones copiadas</button></div>`
        }
      </fieldset>

      ${
        isDesktop
          ? `<fieldset>
        <legend>VENTANA</legend>
        <label class="check"><input type="checkbox" data-set="onTop" ${s.onTop ? "checked" : ""}/> Siempre visible (encima de las demás ventanas)</label>
        <label class="check"><input type="checkbox" data-set="globalKeys" ${s.globalKeys ? "checked" : ""}/> Teclas globales: las teclas multimedia del teclado y Ctrl+Alt+← → ↑ ↓ / Espacio funcionan aunque la app esté minimizada</label>
        <label class="field">Tamaño <select data-zoom>
          ${[[1, "Normal"], [1.5, "Grande (1,5×)"], [2, "Doble (2×)"]].map(([v, t]) => `<option value="${v}" ${s.zoom === v ? "selected" : ""}>${t}</option>`).join("")}
        </select></label>
        <p>Doble clic en la barra de título del reproductor (o el botón ▴) lo recoge a una barra delgada. El ícono de VirtualNamp en la barra de menú tiene los controles.</p>
      </fieldset>`
          : ""
      }

      <fieldset>
        <legend>SONIDO</legend>
        <label class="check"><input type="checkbox" data-set="compat" ${s.compat ? "checked" : ""}/> Modo compatible (sin ecualizador ni visualizador)</label>
        <p>Actívalo si en tu teléfono la música se corta al bloquear la pantalla o no aparecen los controles en la pantalla de bloqueo. Se aplica desde la próxima canción.</p>
        <label class="field">ReplayGain <select data-rg>
          ${[["track", "Por canción"], ["album", "Por álbum"], ["off", "No usar"]].map(([v, t]) => `<option value="${v}" ${s.replayGain === v ? "selected" : ""}>${t}</option>`).join("")}
        </select></label>
        <p>Muchos archivos traen guardado cuánto subir o bajar su volumen (ReplayGain). «Por álbum» respeta las diferencias entre canciones de un mismo disco. Si un archivo no lo trae, se usa NIVELAR (ventana FX).</p>
        <label class="check"><input type="checkbox" data-set="showWave" ${s.showWave ? "checked" : ""}/> Forma de onda sobre la barra de avance</label>
        <label class="check"><input type="checkbox" data-set="resume" ${s.resume ? "checked" : ""}/> Seguir donde ibas (al abrir la app y en pistas de más de 20 minutos)</label>
      </fieldset>

      <fieldset>
        <legend>SERVICIOS</legend>
        <p>Claves que creas gratis en tus propias cuentas. Se guardan solo en este dispositivo y no viajan en el respaldo.</p>
        <label class="field">Clave de YouTube <input type="password" data-key="youtubeKey" value="${esc(s.youtubeKey)}" placeholder="Para buscar videos por nombre" autocomplete="off" spellcheck="false" /></label>
        <details class="svc-help"><summary>Cómo crear la clave de YouTube</summary><ol>
          <li>Entra a <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" data-ext>Google Cloud Console → YouTube Data API v3</a> con tu cuenta de Google y crea un proyecto (cualquier nombre).</li>
          <li>Pulsa <b>Habilitar</b>.</li>
          <li>Ve a <b>Credenciales → Crear credenciales → Clave de API</b> y cópiala aquí.</li>
          <li>Recomendado: en la clave, en <b>Restricciones de API</b>, deja solo «YouTube Data API v3».</li>
        </ol><p>Es gratis (alcanza para unas 100 búsquedas al día). Sin clave igual puedes pegar enlaces.</p></details>
        <label class="field">Client ID de Jamendo <input type="password" data-key="jamendoId" value="${esc(s.jamendoId)}" placeholder="Para buscar en Jamendo" autocomplete="off" spellcheck="false" /></label>
        <details class="svc-help"><summary>Cómo crear la clave de Jamendo</summary><ol>
          <li>Regístrate en <a href="https://devportal.jamendo.com" data-ext>devportal.jamendo.com</a>.</li>
          <li>En <b>My apps</b> crea una aplicación (uso personal, no comercial).</li>
          <li>Copia su <b>Client ID</b> aquí.</li>
        </ol></details>
        <label class="field">Client ID de Spotify <input type="password" data-key="spotifyClientId" value="${esc(s.spotifyClientId)}" placeholder="32 letras y números" autocomplete="off" spellcheck="false" /></label>
        <p>Spotify se configura paso a paso en <b>En línea → Spotify</b>.</p>
      </fieldset>

      <fieldset>
        <legend>RESPALDO</legend>
        <p>Guarda tus radios favoritas, canciones favoritas y ecualizador en un archivo, para pasarlos al celular o a otro PC.</p>
        <div class="row-btns">
          <button class="btn-t" data-do="export">Descargar respaldo</button>
          <button class="btn-t" data-do="import">Restaurar respaldo</button>
        </div>
      </fieldset>

      ${
        isTouch
          ? ""
          : `<fieldset>
        <legend>ATAJOS DE TECLADO</legend>
        <div class="keys">
          <kbd>Espacio</kbd><span>Reproducir / pausa</span>
          <kbd>Z</kbd><span>Anterior</span>
          <kbd>X</kbd><span>Reproducir</span>
          <kbd>C</kbd><span>Pausa</span>
          <kbd>V</kbd><span>Detener</span>
          <kbd>B</kbd><span>Siguiente</span>
          <kbd>← →</kbd><span>Retroceder / adelantar 5 s</span>
          <kbd>↑ ↓</kbd><span>Volumen</span>
          <kbd>S</kbd><span>Aleatorio</span>
          <kbd>R</kbd><span>Repetir</span>
          <kbd>/</kbd><span>Buscar en la música</span>
          <kbd>K</kbd><span>Letra de la canción</span>
          <kbd>G</kbd><span>Reloj grande</span>
          <kbd>J</kbd><span>Saltar a una canción o radio (buscar)</span>
          <kbd>Ctrl+Z</kbd><span>Deshacer el último cambio de la lista</span>
          <kbd>M</kbd><span>Poner un marcador</span>
          <kbd>, .</kbd><span>Marcador anterior / siguiente</span>
          <kbd>L</kbd><span>Abrir canciones o videos</span>
          <kbd>I</kbd><span>Información de lo que suena</span>
          <kbd>F</kbd><span>Visualizador a pantalla completa</span>
          <kbd>H</kbd><span>Ayuda</span>
        </div>
      </fieldset>`
      }

      <fieldset>
        <legend>ACERCA DE</legend>
        <p>VirtualNamp ${esc(__APP_VERSION__)} · ${isNative ? "app de Android" : isDesktop ? "app de escritorio" : "app web"}. Tus datos se guardan solo en este dispositivo. Directorio de radios: radio-browser.info.</p>
        <p class="muted">Código abierto con licencia MIT: puedes usarlo, modificarlo y compartirlo, conservando el aviso de copyright y la licencia. Se entrega "tal cual", sin garantías.</p>
        <p class="muted">VirtualNamp es un proyecto independiente: no está afiliado ni respaldado por Winamp, YouTube, Google, SoundCloud, Spotify, Internet Archive ni Jamendo. YouTube y SoundCloud suenan con sus reproductores oficiales y Spotify con su API oficial, según sus condiciones. Las marcas mencionadas pertenecen a sus titulares. No incluye gráficos, sonidos ni código de otros reproductores.</p>
        <p class="muted">Reproduce tus propios archivos y emisoras públicas. Respeta los derechos de autor de lo que escuchas: la app no graba ni descarga radios.</p>
        <div class="row-btns">
          <button class="btn-t primary" data-do="help">? Ver la ayuda y los trucos</button>
          <button class="btn-t" data-do="privacy">Privacidad</button>
          <button class="btn-t" data-do="license">Licencia (MIT)</button>
          <button class="btn-t" data-do="licenses">Licencias de terceros</button>
        </div>
      </fieldset>`;

    if (!isNative) {
      navigator.storage
        ?.estimate?.()
        .then((est) => {
          const el = document.getElementById("storage-info");
          if (el && est.usage != null) el.textContent += ` Espacio usado por la app: ${formatBytes(est.usage)}${est.quota ? ` de ${formatBytes(est.quota)} disponibles` : ""}.`;
        })
        .catch(() => {});
    }
  }

  box.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    const key = t.dataset.set as "compat" | "persistImports" | "musicFolderOnly" | "onTop" | "showWave" | "resume" | "globalKeys" | undefined;
    if (key) p.set(key, t.checked);
    if (t.matches("[data-zoom]")) p.set("zoom", Number(t.value));
    if (t.matches("[data-rg]")) p.set("replayGain", t.value as "track" | "album" | "off");
    const svc = t.dataset.key as "youtubeKey" | "jamendoId" | "spotifyClientId" | undefined;
    if (svc) {
      const v = t.value.trim();
      const shape = { youtubeKey: /^[\w-]{20,60}$/, jamendoId: /^[0-9a-f]{6,40}$/i, spotifyClientId: /^[0-9a-f]{32}$/i }[svc];
      if (v && !shape.test(v)) {
        toast("Esa clave no tiene la forma esperada; revisa que la copiaste completa");
        return;
      }
      p.set(svc, v);
      toast(v ? "Clave guardada" : "Clave borrada");
    }
  });
  box.addEventListener("click", async (e) => {
    const t = e.target as HTMLElement;
    const theme = t.closest<HTMLElement>("[data-theme]")?.dataset.theme as Theme | undefined;
    if (theme) {
      p.set("theme", theme);
      render();
      return;
    }
    const skin = t.closest<HTMLElement>("[data-skin]")?.dataset.skin as Skin | undefined;
    if (skin) {
      // Cada piel trae su color de pantalla.
      p.set("theme", "piel");
      p.set("skin", skin);
      render();
      return;
    }
    const d = t.closest<HTMLElement>("[data-do]")?.dataset.do;
    if (d === "help") showHelp();
    if (d === "privacy") void showLegal("privacidad");
    if (d === "licenses") void showLegal("licencias");
    if (d === "license") void showLegal("licencia");
    if (d === "export") download(`respaldo-virtualnamp-${new Date().toISOString().slice(0, 10)}.json`, p.exportBackup());
    if (d === "import") {
      const [f] = await pickFiles($<HTMLInputElement>("#file-import"));
      if (f) {
        toast(p.importBackup(await f.text()), 5000);
        render();
      }
    }
    if (d === "clear-imported" && confirm("¿Borrar las copias de canciones guardadas en la app? Tus archivos originales no se tocan.")) {
      await p.library.clearImported();
      toast("Copias borradas");
      render();
    }
  });
  return render;
}
