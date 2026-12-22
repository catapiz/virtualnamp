/** Ayuda: cómo se usa VirtualNamp y cómo sacarle el máximo provecho. */
import { isDesktop } from "../lib/desktop";
import { isNative } from "../lib/native";
import { ask } from "./dom";

interface Section {
  id: string;
  title: string;
  html: string;
  /** Solo en la app de escritorio / solo en Android / solo en la web. */
  only?: "desktop" | "android" | "web";
}

const k = (s: string) => `<kbd>${s}</kbd>`;

const SECTIONS: Section[] = [
  {
    id: "inicio",
    title: "Primeros pasos",
    html: `<ol>
      <li><b>Agrega tu música.</b> Pulsa <b>⏏</b> (o la tecla ${k("L")}) para elegir canciones o videos: se agregan a la lista y empiezan a sonar. En la pestaña <b>Música</b> puedes conectar tu carpeta completa.</li>
      <li><b>Agrega radios.</b> En <b>Buscar radios</b> escribe un nombre, país o género y pulsa <b>☆</b> en las que te gusten: quedan en <b>Radios</b>.</li>
      <li><b>Dale tu sonido.</b> Elige un preajuste en el <b>Ecualizador</b> y prueba los <b>Ambientes</b> en la ventana <b>FX</b>.</li>
      <li><b>Escoge tu estilo.</b> En <b>⚙ Ajustes → Piel</b> hay cinco pieles y varios colores de pantalla.</li>
    </ol>`,
  },
  {
    id: "musica",
    title: "Tu música y tus videos",
    html: `<ul>
      <li><b>Formatos:</b> MP3, WAV, M4A, AAC, FLAC, OGG y OPUS; videos MP4, MOV, M4V, WEBM y MKV (este último depende del equipo).</li>
      <li><b>Carpeta conectada:</b> la app lee los archivos desde donde están, sin copiarlos. Si agregas canciones nuevas a la carpeta, pulsa <b>↻ Actualizar</b>.</li>
      <li><b>Buscar:</b> escribe en el buscador de la pestaña Música; no importan las tildes ni mayúsculas. Con ${k("/")} saltas directo al buscador.</li>
      <li><b>Ordenar:</b> por artista, título, álbum, carpeta, las agregadas hace poco, las <b>más escuchadas</b> o el <b>historial</b>.</li>
      <li><b>Favoritas:</b> pulsa ☆ en una canción; el botón ★ junto al orden muestra solo tus favoritas.</li>
      <li><b>Reproducir todo</b> toca lo que estás viendo (por ejemplo, el resultado de una búsqueda) y <b>A la lista</b> lo agrega a la lista de reproducción.</li>
    </ul>`,
  },
  {
    id: "radios",
    title: "Radios por internet",
    html: `<ul>
      <li>En <b>Buscar radios</b> hay emisoras de todo el mundo; filtra por país y ordena por las más votadas o más escuchadas.</li>
      <li>Toca una emisora para escucharla y <b>☆</b> para guardarla en <b>Radios</b>. También puedes agregar una por su dirección (URL) o importar una lista M3U/PLS.</li>
      <li>Si una emisora se corta, la app se reconecta sola hasta tres veces.</li>
      <li>Algunas emisoras no permiten procesar su sonido: suenan, pero sin ecualizador ni efectos (la app te avisa).</li>
      ${isDesktop && /Mac/i.test(navigator.platform || navigator.userAgent) ? "<li>En la app de Mac las radios suenan sin ecualizador ni efectos, para que la velocidad sea exacta; el visualizador sí se mueve con la música.</li>" : ""}
    </ul>`,
  },
  {
    id: "lista",
    title: "Lista de reproducción y listas guardadas",
    html: `<ul>
      <li>La <b>Lista</b> mezcla canciones, videos y radios. Usa ▲ ▼ para moverlas y ✕ para quitarlas; <b>Ordenar</b> las ordena o las mezcla.</li>
      <li><b>Mis listas…</b> guarda la lista actual con un nombre (por ejemplo «Para correr» o «Domingo»). Después la abres, la actualizas con <b>Guardar cambios</b>, la renombras o la borras desde el mismo menú.</li>
      <li><b>⇩ .m3u</b> descarga la lista para usarla en otros reproductores.</li>
      <li><b>↶ Deshacer</b> (${k("Ctrl+Z")}) recupera la lista tal como estaba antes del último cambio: si la vaciaste o quitaste algo sin querer, no se pierde nada.</li>
      <li><b>Quitar al terminar</b> saca de la lista cada canción cuando acaba de sonar: la lista queda como una fila de lo que falta por oír.</li>
      <li>${k("J")} abre <b>Saltar a…</b>: escribe parte del título, artista o radio y pulsa ${k("Enter")} para ponerla, o ${k("Mayús+Enter")} para agregarla a la lista.</li>
      <li><b>ALEAT</b> (${k("S")}) reproduce en orden aleatorio; <b>REP</b> (${k("R")}) repite la lista, una sola canción o nada.</li>
    </ul>`,
  },
  {
    id: "pantalla",
    title: "La pantalla del reproductor",
    html: `<ul>
      <li><b>Reloj:</b> clic para alternar entre el tiempo transcurrido y el restante. En pausa parpadea.</li>
      <li><b>Título:</b> clic (o ${k("I")}) para ver la información de lo que suena: carátula, álbum, calidad, archivo y cuántas veces la escuchaste.</li>
      <li><b>Visualizador:</b> clic para cambiar entre barras, osciloscopio o apagado; <b>doble clic</b> (o ${k("F")}) para la pantalla completa.</li>
      <li><b>Columna de letras</b> a la izquierda del reloj, se encienden cuando su función está activa:
        <table class="help-keys"><tr><td>${k("T")}</td><td>Tiempo restante</td></tr><tr><td>${k("V")}</td><td>Cambiar visualizador</td></tr><tr><td>${k("E")}</td><td>Ecualizador</td></tr><tr><td>${k("F")}</td><td>Efectos</td></tr><tr><td>${k("L")}</td><td>Lista y biblioteca</td></tr>${isDesktop ? `<tr><td>${k("A")}</td><td>Siempre visible</td></tr><tr><td>${k("D")}</td><td>Tamaño doble</td></tr>` : ""}</table>
      </li>
    </ul>`,
  },
  {
    id: "letra",
    title: "Letras, reloj grande, forma de onda y marcadores",
    html: `<ul>
      <li><b>LETRA</b> (${k("K")}) abre la ventana de letras. Lee la letra guardada en la canción (MP3, FLAC, OGG, OPUS) o un archivo con el mismo nombre de la canción y extensión <b>.lrc</b> o <b>.txt</b> en la misma carpeta. Si la letra trae tiempos (.lrc), la línea que suena se resalta sola; clic en una línea para saltar ahí. <b>A−</b> / <b>A+</b> cambian el tamaño.</li>
      <li><b>RELOJ</b> (${k("G")}) abre un reloj grande: clic para alternar entre tiempo transcurrido, restante y la hora.</li>
      <li>La <b>forma de onda</b> de la canción se dibuja sobre la barra de posición: ves dónde están las partes fuertes y suaves, y haces clic para ir ahí.</li>
      <li><b>Marcadores:</b> ${k("M")} pone uno en el segundo actual; ${k(",")} y ${k(".")} saltan al anterior y al siguiente. Se ven en amarillo sobre la forma de onda y en la ventana de información (${k("I")}), donde también se borran. Ideal para mezclas largas, clases y audiolibros.</li>
      <li><b>Sigue donde ibas:</b> al reabrir la app vuelve a la canción y al segundo exacto. Las pistas de más de 20 minutos y los episodios de podcast recuerdan su posición aunque pongas otra cosa en medio.</li>
    </ul>`,
  },
  {
    id: "podcasts",
    title: "Podcasts",
    html: `<ul>
      <li>En la pestaña <b>Podcasts</b> busca por nombre y toca <b>＋ Seguir</b>, o pega la dirección del feed RSS con <b>＋ Con enlace</b>.</li>
      <li>Toca un podcast para ver sus episodios (los más nuevos arriba) y toca un episodio para escucharlo. Puedes adelantar, cambiar la velocidad y usar el ecualizador como con cualquier canción.</li>
      <li>Cada episodio recuerda dónde ibas. Al terminarlo queda marcado como escuchado (✓); el número junto a cada podcast cuenta los que te faltan.</li>
      <li>Al abrir la pestaña la app busca episodios nuevos; ${k("↻")} lo hace cuando quieras.</li>
      ${isDesktop ? "" : "<li>En la versión web algunos podcasts no dejan leerse desde el navegador; en la app de escritorio y en la de Android funcionan todos.</li>"}
    </ul>`,
  },
  {
    id: "online",
    title: "En línea: YouTube, SoundCloud, Spotify y música libre",
    html: `<ul>
      <li><b>YouTube:</b> en <b>En línea → YouTube</b> pega el enlace de un video o una lista (también de YouTube Music). Suena en la ventana <b>YOUTUBE</b> con el reproductor oficial, y los botones, el reloj, la barra y el volumen de VirtualNamp lo controlan. Con ＋ lo agregas a la lista, junto a tus canciones. Para <b>buscar por nombre</b> crea tu clave gratuita en <b>⚙ Ajustes → Servicios</b>.</li>
      <li><b>SoundCloud:</b> pega el enlace de una canción, un disco o una lista; suena con su reproductor oficial.</li>
      <li>YouTube y SoundCloud no dejan que otra app toque su sonido: con ellos no actúan el ecualizador, los efectos ni el visualizador. Su ventana debe quedar a la vista; en modo persiana se pausan.</li>
      <li><b>Spotify:</b> controla tu Spotify desde aquí: qué suena, tus listas, tus «Me gusta», buscar, pausa, siguiente, volumen y en qué equipo suena. La música sale por tu app de Spotify (PC, teléfono o parlante). Necesitas <b>Spotify Premium</b> y registrar una vez tu app gratuita en developer.spotify.com; los pasos están en la misma pantalla.</li>
      <li><b>Música libre:</b> busca en <b>Internet Archive</b> (conciertos autorizados, discos de 78 RPM, radio antigua, audiolibros y música con licencia libre) o en <b>Jamendo</b> (música independiente; necesita una clave gratuita). Suena con el motor de la app: <b>sí</b> funcionan el ecualizador, los efectos y el visualizador.</li>
    </ul>`,
  },
  {
    id: "eq",
    title: "Ecualizador",
    html: `<ul>
      <li>Diez bandas, de los graves (60 Hz, a la izquierda) a los agudos (16 kHz). <b>PRE</b> sube o baja todo a la vez.</li>
      <li>Hay preajustes para Rock, Pop, Salsa, Reggaetón, Vallenato, Electrónica, Jazz, Clásica, Voz y más. <b>PLANO</b> deja todo en cero y <b>ON</b> lo apaga sin perder tus ajustes.</li>
      <li>La curva verde muestra cómo queda el sonido.</li>
    </ul>`,
  },
  {
    id: "fx",
    title: "Efectos y ambientes",
    html: `<ul>
      <li>Abre la ventana con el botón <b>FX</b> del ecualizador. Mover un deslizador enciende el efecto; el botón de su nombre lo apaga.</li>
      <li><b>Ambiente:</b> reverberación (cuarto, sala o catedral), eco y coro.</li>
      <li><b>Tono:</b> graves, agudos, distorsión, radio antigua (radio AM, teléfono o vinilo) y compresor.</li>
      <li><b>Espacio:</b> estéreo más amplio, karaoke (quita la voz), giro 8D, trémolo y canales (mono o lados invertidos).</li>
      <li><b>Ambientes…</b> aplica combinaciones listas: Concierto, Estadio, Club, En el carro, Radio vieja, Teléfono, Vinilo, Audio 8D, Sueño, Rock pesado y Karaoke. <b>Apagar todo</b> vuelve al sonido original.</li>
    </ul>`,
  },
  {
    id: "repro",
    title: "Transición, velocidad y nivel",
    html: `<ul>
      <li><b>TRANSIC.</b> (en la ventana FX): la canción que termina baja mientras empieza la siguiente. Entre 4 y 8 segundos suena como en la radio.</li>
      <li><b>VELOC.</b> de 0,5× a 2×: ideal para practicar un instrumento, aprender una letra o escuchar audiolibros más rápido. Clic en el botón para volver a 1×.</li>
      <li><b>NIVELAR</b> iguala el volumen entre canciones: mide cada una la primera vez que suena, así no tienes que mover el volumen.</li>
      <li><b>ReplayGain:</b> si tus archivos ya traen su ajuste de volumen (lo agregan programas como foobar2000 o MusicBrainz Picard), la app lo usa de inmediato. En <b>⚙ Ajustes → Sonido</b> eliges por canción, por álbum (respeta las diferencias dentro del disco) o no usarlo.</li>
      <li><b>APAGAR</b> es un temporizador: la música se apaga sola en 15 minutos a 2 horas, bajando el volumen el último medio minuto, o al terminar la canción. Mientras está activo, la pantalla muestra <b>ZZ</b> con los minutos que faltan.</li>
    </ul>`,
  },
  {
    id: "video",
    title: "Videos",
    html: `<ul>
      <li>Cuando suena un video aparece la ventana <b>VIDEO</b> encima del reproductor. Funcionan el ecualizador, los efectos y la lista como con cualquier canción.</li>
      <li>Clic en el video: pausa o sigue. <b>Doble clic</b> o <b>▣</b>: pantalla completa; ${k("Esc")} para salir.</li>
      <li><b>✕</b> oculta la imagen y sigue sonando (útil para escuchar videoclips como música).</li>
      ${isDesktop ? "<li>En Mac, los videos de más de 120 MB o de más de 25 minutos suenan sin ecualizador ni efectos.</li>" : ""}
    </ul>`,
  },
  {
    id: "vis",
    title: "Visualizador a pantalla completa",
    html: `<ul>
      <li>Doble clic en el visualizador pequeño o ${k("F")}. Cuatro efectos: <b>ondas, túnel, fuego y estrellas</b>, que se mueven con la música.</li>
      <li>Clic o ${k("←")} ${k("→")} para cambiar de efecto, ${k("1")}–${k("4")} para elegir uno, ${k("Espacio")} para pausa y ${k("Esc")} para salir.</li>
    </ul>`,
  },
  {
    id: "ventana",
    title: "La ventana (app de escritorio)",
    only: "desktop",
    html: `<ul>
      <li>Muévela arrastrando cualquier barra de título dorada; la esquina de abajo a la derecha cambia el tamaño.</li>
      <li><b>Modo persiana:</b> doble clic en la barra del reproductor o <b>▴</b>: queda una barra delgada con título, controles y tiempo.</li>
      <li><b>LISTA</b> oculta la biblioteca y deja solo el reproductor; con <b>EQ</b> también ocultas el ecualizador.</li>
      <li><b>A</b>: siempre visible encima de las demás ventanas. <b>D</b>: tamaño doble (en <b>⚙ Ajustes → Ventana</b> también hay 1,5×).</li>
      <li>El <b>ícono de la barra de menú</b> (Mac) o de la bandeja del sistema (Windows y Linux) tiene reproducir/pausa, anterior, siguiente y detener sin abrir la ventana.</li>
      <li><b>Teclas globales:</b> las teclas multimedia del teclado y ${k("Ctrl+Alt+Espacio")} (pausa), ${k("Ctrl+Alt+← →")} (anterior/siguiente) y ${k("Ctrl+Alt+↑ ↓")} (volumen) funcionan aunque la app esté minimizada o detrás de otra ventana. Se apagan en <b>⚙ Ajustes → Ventana</b>. En Mac, la primera vez el sistema puede pedir permiso de <b>Accesibilidad</b> para las teclas multimedia.</li>
    </ul>`,
  },
  {
    id: "android",
    title: "En el teléfono",
    only: "android",
    html: `<ul>
      <li>En la pestaña <b>Música</b>, <b>Buscar música en el teléfono</b> carga todas tus canciones (la primera vez pide permiso).</li>
      <li>Sigue sonando con la pantalla apagada; los controles aparecen en la notificación y en la pantalla de bloqueo.</li>
      <li>Si desconectas los audífonos, la música se pausa.</li>
    </ul>`,
  },
  {
    id: "teclas",
    title: "Atajos de teclado",
    html: `<table class="help-keys">
      <tr><td>${k("X")} / ${k("C")} / ${k("Espacio")}</td><td>Reproducir / pausa</td></tr>
      <tr><td>${k("Z")} · ${k("B")}</td><td>Anterior · siguiente</td></tr>
      <tr><td>${k("V")}</td><td>Detener</td></tr>
      <tr><td>${k("←")} ${k("→")}</td><td>Retroceder / adelantar 5 s</td></tr>
      <tr><td>${k("↑")} ${k("↓")}</td><td>Volumen</td></tr>
      <tr><td>${k("S")} · ${k("R")}</td><td>Aleatorio · repetir</td></tr>
      <tr><td>${k("L")}</td><td>Abrir canciones o videos</td></tr>
      <tr><td>${k("I")}</td><td>Información de lo que suena</td></tr>
      <tr><td>${k("J")}</td><td>Saltar a una canción o radio</td></tr>
      <tr><td>${k("K")} · ${k("G")}</td><td>Letra · reloj grande</td></tr>
      <tr><td>${k("M")} · ${k(",")} ${k(".")}</td><td>Poner marcador · saltar entre marcadores</td></tr>
      <tr><td>${k("Ctrl+Z")}</td><td>Deshacer el último cambio de la lista</td></tr>
      <tr><td>${k("F")}</td><td>Visualizador a pantalla completa</td></tr>
      <tr><td>${k("/")}</td><td>Buscar en tu música</td></tr>
      <tr><td>${k("H")} · ${k("F1")}</td><td>Esta ayuda</td></tr>
    </table>`,
  },
  {
    id: "trucos",
    title: "Trucos para sacarle el máximo provecho",
    html: `<ul>
      <li><b>Fiesta sin silencios:</b> activa <b>TRANSIC.</b> (6 s), <b>NIVELAR</b> y <b>ALEAT</b>, y elige el ambiente <b>Club / fiesta</b>.</li>
      <li><b>Con audífonos:</b> prueba <b>Audio 8D</b> o el <b>Estéreo</b> al 60 %: el sonido se abre alrededor de tu cabeza.</li>
      <li><b>Parlantes pequeños o del portátil:</b> sube <b>Graves</b> un poco y activa el <b>Compresor</b>; se oye más lleno sin saturar.</li>
      <li><b>Karaoke en casa:</b> el ambiente <b>Karaoke</b> quita la voz principal (funciona mejor con grabaciones de estudio) y deja algo de eco.</li>
      <li><b>Aprender una canción:</b> baja la <b>velocidad</b> a 0,75× y usa ${k("←")} para repetir una parte.</li>
      <li><b>Videoclips como música:</b> ponlos en la lista y oculta la imagen con ✕; siguen sonando como cualquier canción.</li>
      <li><b>Arma listas por momento</b> (trabajo, ejercicio, viaje) en <b>Mis listas…</b> y ábrelas con un clic.</li>
      <li><b>Descubre lo que más escuchas:</b> ordena tu música por <b>Más escuchadas</b>.</li>
      <li><b>Para dormir:</b> pon una lista tranquila, activa <b>APAGAR</b> en 30 minutos y la música se irá apagando sola.</li>
      <li><b>Mezclas y audiolibros largos:</b> pon marcadores con ${k("M")} en tus partes favoritas; la app además recuerda dónde ibas.</li>
      <li><b>Mezcla todo:</b> arma una lista con tus MP3, radios, videos de YouTube y conciertos de Internet Archive; suenan uno tras otro.</li>
      <li><b>Canta con la letra:</b> guarda el archivo .lrc junto a la canción y abre <b>LETRA</b>; combínalo con el ambiente <b>Karaoke</b>.</li>
      ${isDesktop ? "<li><b>Mientras trabajas:</b> modo persiana + <b>A</b> (siempre visible): queda una barrita encima de todo; o controla la música desde el ícono de la barra de menú.</li>" : ""}
      <li><b>Pasa todo a otro equipo:</b> <b>⚙ Ajustes → Respaldo</b> guarda tus radios, favoritas, listas y ajustes en un archivo.</li>
    </ul>`,
  },
  {
    id: "problemas",
    title: "Si algo no funciona",
    html: `<ul>
      <li><b>No aparecen mis canciones:</b> revisa que la carpeta conectada sea donde están tus archivos y pulsa <b>↻ Actualizar</b>. Si tus MP3 están en otra carpeta, usa <b>Conectar otra carpeta</b>.</li>
      <li><b>Una radio no suena:</b> puede estar caída o transmitir en un formato que el equipo no entiende; prueba otra con la misma búsqueda.</li>
      ${!isDesktop && !isNative ? "<li><b>Radios con http://:</b> la versión web no las puede reproducir; en la app de escritorio y en la de Android sí.</li>" : ""}
      <li><b>El ecualizador o los efectos no hacen nada:</b> esa emisora no permite procesar su sonido, o está activado el <b>modo compatible</b> en Ajustes.</li>
      <li><b>Un video se oye pero no se ve:</b> su formato de imagen no es compatible con este equipo; los MP4 (H.264) son los que funcionan en todos.</li>
    </ul>`,
  },
];

const FIRST_KEY = "virtualnamp.help.seen";

export function showHelp(section?: string): void {
  localStorage.setItem(FIRST_KEY, "1");
  const where = isDesktop ? "desktop" : isNative ? "android" : "web";
  const list = SECTIONS.filter((s) => !s.only || s.only === where);
  const toc = list.map((s) => `<button class="btn-t help-chip" data-go="${s.id}">${s.title}</button>`).join("");
  const body = list.map((s) => `<section class="help-sec" id="help-${s.id}"><h4>${s.title}</h4>${s.html}</section>`).join("");
  void ask({
    title: "Ayuda de VirtualNamp",
    html: `<div class="help"><nav class="help-toc">${toc}</nav><div class="help-body">${body}</div></div>`,
    ok: "Cerrar",
    cancel: false,
    wide: true,
    cls: "help-dlg",
  });
  const dlg = document.querySelector<HTMLElement>(".dlg.help-dlg");
  const scroller = dlg?.querySelector<HTMLElement>(".help-body");
  dlg?.querySelector(".help-toc")?.addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
    const el = id ? dlg.querySelector<HTMLElement>(`#help-${id}`) : null;
    if (el && scroller) scroller.scrollTo({ top: el.offsetTop - scroller.offsetTop, behavior: "smooth" });
  });
  if (section && scroller) {
    const el = dlg!.querySelector<HTMLElement>(`#help-${section}`);
    if (el) scroller.scrollTop = el.offsetTop - scroller.offsetTop;
  }
}

/** La primera vez que se abre la app sugiere la ayuda (una sola vez). */
export function helpFirstRun(toast: (m: string, ms?: number) => void): void {
  if (localStorage.getItem(FIRST_KEY)) return;
  localStorage.setItem(FIRST_KEY, "1");
  setTimeout(() => toast("¿Primera vez? Pulsa ? (arriba) para ver cómo sacarle provecho", 7000), 1500);
}
