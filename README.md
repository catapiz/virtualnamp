# VirtualNamp

Reproductor de **tus MP3** y de **tus radios favoritas** con el estilo de los reproductores de
escritorio clásicos: pantalla LCD con tiempo y título en marquesina, analizador de espectro,
ecualizador gráfico de 10 bandas y lista de reproducción. Funciona como **programa de escritorio
para Windows, Mac y Linux**, en el **navegador** del PC (app web instalable) y en **Android** (app web
instalable o APK).

![VirtualNamp en el escritorio](docs/escritorio.png)

## Qué hace

- **Música del PC**: conectas tu carpeta **Música** (con subcarpetas) y la app lee los MP3
  directamente de ahí, sin copiarlos. Lee título, artista, álbum, carátula, duración, kbps y kHz
  de las etiquetas ID3. Al volver a abrir la app solo confirmas el permiso.
- **Música del teléfono**: en el APK, un botón carga todas las canciones del teléfono (o solo
  las de la carpeta *Music*). En el navegador del celular eliges los archivos y la app guarda una
  copia para que sigan ahí.
- **Radios favoritas**: buscador de emisoras de todo el mundo por nombre, país y género
  (directorio libre [radio-browser.info](https://www.radio-browser.info)), ☆ para guardarlas,
  añadir una con su enlace (también `.pls` y `.m3u`), ordenar, editar, importar y exportar.
- **Reproductor**: anterior/reproducir/pausa/detener/siguiente, aleatorio, repetir (lista o
  canción), volumen, balance, barra de posición, tiempo transcurrido o restante. El botón **⏏**
  (o la tecla **L**) abre canciones, las pone en la lista y las reproduce.
- **Ecualizador** de 10 bandas con preamplificador, curva de respuesta y preajustes (Rock, Pop,
  Salsa, Reggaetón, Vallenato, Electrónica, Jazz, Clásica, Voz, Graves +…).
- **Efectos** (botón **FX** del ecualizador): reverberación (cuarto, sala o catedral), eco, coro,
  graves, agudos, distorsión, radio antigua (radio AM, teléfono o vinilo), compresor, amplitud
  estéreo, karaoke (quita la voz), giro 8D, trémolo y canales (mono o lados invertidos).
  **Ambientes…** aplica combinaciones listas: Concierto, Estadio, Club, En el carro, Radio vieja,
  Teléfono, Vinilo, Audio 8D, Sueño, Rock pesado y Karaoke.
- **Videos**: MP4, MOV, M4V, WEBM y MKV (según lo que soporte el equipo) se agregan como cualquier
  canción. Al sonar aparece la ventana **VIDEO** encima del reproductor; clic para pausa, doble
  clic para pantalla completa y ✕ para ocultar la imagen sin dejar de oírlo. En Android, los
  videos se agregan con **Agregar canciones** (la búsqueda del teléfono lee solo música).
- **Ayuda** (botón **?** arriba a la derecha, o la tecla **H**): cómo se usa cada parte, todos los
  atajos y trucos para sacarle el máximo provecho.
- **Reproducción** (en la misma ventana de efectos): **transición suave** entre canciones (de 1 a
  12 segundos, la que termina baja mientras empieza la siguiente), **velocidad** de 0,5× a 2×
  (conserva el tono; en la app de Mac cambia también el tono) y **nivelar volumen**, que mide cada
  canción la primera vez que suena para que todas se oigan parejo.
- **Pantalla clásica**: reloj de siete segmentos con los segmentos apagados visibles (parpadea en
  pausa), título y datos en letra de píxeles y una columna de letras para funciones rápidas:
  **T** tiempo restante, **V** visualizador, **E** ecualizador, **F** efectos y **L** lista.
- **Visualizador**: barras de espectro u osciloscopio (clic en la pantalla para cambiar). Con
  **doble clic** (o la tecla **F**) se abre a **pantalla completa** con cuatro efectos animados:
  ondas, túnel, fuego y estrellas (clic o flechas para cambiar, **Esc** para salir).
- **Lista de reproducción** con canciones y radios mezcladas, ordenar, mezclar y guardar `.m3u`.
  En **Mis listas…** guardas la lista con un nombre y la vuelves a abrir cuando quieras.
  **↶ Deshacer** (Ctrl+Z) recupera el último cambio, **Quitar al terminar** saca cada canción
  cuando acaba y la tecla **J** abre **Saltar a…** para encontrar cualquier canción o radio.
- **Podcasts**: búscalos por nombre (directorio de Apple Podcasts) o síguelos con su enlace RSS;
  episodios nuevos al abrir la pestaña, cada episodio recuerda dónde ibas y se marca al terminarlo.
- **Letras y reloj grande**: ventana **LETRA** (tecla **K**) con la letra guardada en la canción
  (MP3, FLAC, OGG, OPUS) o en un archivo `.lrc`/`.txt` junto a ella; si tiene tiempos, la línea
  actual se resalta. Ventana **RELOJ** (tecla **G**) con tiempo transcurrido, restante u hora.
- **Forma de onda y marcadores**: la barra de posición dibuja la onda de la canción; **M** pone un
  marcador y **,** / **.** saltan entre ellos. Al reabrir la app sigue donde ibas.
- **ReplayGain**: usa el ajuste de volumen guardado en tus archivos (por canción o por álbum).
- **En línea**:
  - **YouTube** y **SoundCloud** con sus reproductores oficiales: pega un enlace (o busca en
    YouTube con tu clave gratuita) y suena en la ventana de video; se controla con los botones de
    VirtualNamp y se mezcla en la lista con tus canciones. Por sus condiciones, su sonido no pasa
    por el ecualizador ni los efectos, y su ventana debe quedar a la vista.
  - **Spotify** como control remoto (Spotify Connect): qué suena, tus listas, «Me gusta», buscar,
    reproducir, pausa, siguiente, volumen y elegir el equipo. Requiere Spotify Premium y registrar
    tu propia app gratuita en developer.spotify.com (la app guía los pasos). No disponible en Android.
  - **Música libre**: Internet Archive (solo colecciones con permiso: licencias libres, dominio
    público, conciertos autorizados, 78 RPM, radio antigua, LibriVox) y Jamendo (con clave gratuita).
    Suena por el motor de la app, con ecualizador, efectos y visualizador.
- **Temporizador para apagar** (**APAGAR** en la ventana FX): en 15 minutos a 2 horas, con el
  volumen bajando al final, o al terminar la canción.
- **Historial**: la biblioteca se puede ordenar por **Más escuchadas** e **Historial** (una canción
  cuenta como escuchada al pasar la mitad o 30 segundos).
- **Información** de lo que suena (clic en el título o tecla **I**): carátula, álbum, calidad,
  archivo, cuántas veces la escuchaste y cuándo.
- **Favoritas** (★) y búsqueda sin tildes en la biblioteca.
- **Controles del sistema**: teclas multimedia, pantalla de bloqueo y notificación en Android,
  auriculares Bluetooth; se pausa al desconectar los audífonos (APK). En la app de escritorio, las
  teclas multimedia y **Ctrl+Alt+flechas/Espacio** funcionan aunque la app esté minimizada.
- **Pieles**: Clásica, Plata, Cobalto, Turquesa, Grafito y Carbón (en **Ajustes → Piel**), con color de
  pantalla a elección (verde, ámbar, cian, rosa). Todas son originales, dibujadas con CSS.
- **Atajos de teclado** (Z X C V B, L, I, F, H, espacio, flechas) y
  **respaldo** de radios, favoritas, listas guardadas y ecualizador en un archivo para pasarlos a
  otro equipo.
- Funciona **sin conexión** para tu música local. Todo se guarda solo en tu dispositivo.

## App de escritorio (Windows, Mac y Linux)

Es un programa normal: no necesita navegador, Node.js ni terminal. Pesa unos 3 MB en Linux y usa el
motor web del propio sistema, así que funciona también en **Mac antiguos (macOS 10.15 Catalina o
más nuevo)**, con procesador Intel o Apple (M1, M2…).

**Descargar:** en GitHub, pestaña **Actions → VirtualNamp** → la última ejecución en verde →
sección *Artifacts*:

| Archivo | Para |
|---------|------|
| **virtualnamp-windows** | Windows 10 u 11 (zip con el instalador `.exe` y el `.msi`) |
| **virtualnamp-mac** | Mac (zip con `VirtualNamp_x.y.z_universal.dmg`) |
| **virtualnamp-linux** | Linux (zip con el `.deb` y el `.AppImage`) |

### Windows

1. Descomprime el zip y abre **`VirtualNamp_x.y.z_x64-setup.exe`** (el `.msi` es para instalar en
   varios equipos o con las herramientas de una empresa; cualquiera de los dos sirve).
2. Como el instalador no está firmado con un certificado de pago, Windows puede mostrar
   **"Windows protegió su PC"** (SmartScreen): pulsa **Más información → Ejecutar de todas formas**.
3. Se instala solo para tu usuario (no pide contraseña de administrador) y queda en el menú Inicio.
   Si al equipo le falta el motor web de Windows (WebView2, viene con Windows 10 actualizado y 11),
   el instalador lo descarga.
4. La carpeta **Música** se conecta sola. Si tienes activado el *Acceso controlado a carpetas* de
   Seguridad de Windows y no aparecen tus canciones, permite VirtualNamp en **Configuración →
   Privacidad y seguridad → Seguridad de Windows → Protección contra virus y amenazas → Protección
   contra ransomware**.
5. Para desinstalarla: **Configuración → Aplicaciones → VirtualNamp → Desinstalar**.

### Mac

1. Abre el `.dmg` y arrastra **VirtualNamp** a **Aplicaciones**.
2. La primera vez, macOS avisa que la app no es de un "desarrollador identificado" (no está firmada
   con un certificado de Apple de pago):
   - **macOS 10.15 a 14**: en Aplicaciones, **clic derecho (o Control + clic) sobre VirtualNamp →
     Abrir → Abrir**.
   - **macOS 15 o más nuevo**: ábrela una vez (saldrá el aviso), luego ve a **Ajustes del Sistema →
     Privacidad y seguridad**, baja hasta *VirtualNamp fue bloqueada* y pulsa **Abrir igualmente**.
   - Si dice que la app "está dañada", en la Terminal ejecuta
     `xattr -cr /Applications/VirtualNamp.app` y ábrela de nuevo.
3. Las siguientes veces se abre normal, desde el Launchpad o el Dock.
4. Si tus canciones están en **Escritorio, Documentos, Descargas** o en un disco externo, macOS
   pedirá permiso la primera vez: pulsa **Permitir**. Si lo negaste, actívalo en **Ajustes del
   Sistema → Privacidad y seguridad → Archivos y carpetas → VirtualNamp**.

### Linux

- **Ubuntu, Debian, Linux Mint, Pop!_OS…**: doble clic en el `.deb` (o
  `sudo apt install ./VirtualNamp_*.deb`). Queda en el menú de aplicaciones.
- **Cualquier otra distribución**: el `.AppImage` no se instala; dale permiso de ejecución
  (clic derecho → Propiedades → Permitir ejecutar, o `chmod +x VirtualNamp_*.AppImage`) y ábrelo.
- Si alguna canción no suena, instala los códecs: `sudo apt install gstreamer1.0-plugins-good gstreamer1.0-libav`.

### Qué cambia frente a la versión web

- **Ventana propia, como un reproductor clásico:** sin el marco del sistema. Se mueve arrastrando
  cualquier barra de título dorada, tiene sus botones **_** (minimizar) y **✕** (cerrar), y la
  esquina inferior derecha sirve para cambiar el tamaño. El botón **LISTA** oculta la lista y la
  biblioteca y deja solo el reproductor (con **EQ** también puedes ocultar el ecualizador).
- **Modo persiana:** doble clic en la barra de título del reproductor (o el botón **▴**) lo recoge
  a una barra delgada con título, controles y tiempo.
- **Siempre visible** (letra **A** de la pantalla, o **Ajustes → Ventana**): queda encima de las
  demás ventanas. **Tamaño doble** (letra **D**) o grande (1,5×) para pantallas de alta resolución.
- **Ícono en la barra de menú** (Mac) o en la bandeja del sistema (Windows y Linux) con reproducir/pausa,
  anterior, siguiente, detener y la canción que suena. En Linux necesita la biblioteca
  *appindicator* (el `.deb` la instala; en GNOME hace falta la extensión *AppIndicator*).
- La carpeta **Música** se conecta sola la primera vez; con **Conectar otra carpeta** agregas más
  (un disco externo, por ejemplo). No hay que dar permisos cada vez que la abres.
- **Agregar canciones** abre el selector del sistema para elegir archivos sueltos (MP3, WAV, M4A,
  FLAC, OGG); se reproducen desde donde están, sin copiarlos.
- **Todas las emisoras suenan**, también las que solo transmiten por `http://`. En Linux el
  ecualizador y el visualizador funcionan con todas (en Windows también); en Mac las radios suenan sin ecualizador
  (ver abajo).
- **En Mac las canciones suenan a velocidad exacta:** el motor web de macOS acelera y frena el
  audio que pasa por el ecualizador, así que la app decodifica cada canción completa antes de
  tocarla (tarda un instante al empezar) y la reproduce con ecualizador y visualizador sin ese
  problema. Las mezclas de más de 25 minutos (o de más de 120 MB) suenan directo, sin ecualizador.
  Los videos se tratan igual: el sonido se decodifica y la imagen se muestra sincronizada. Las
  radios suenan directo, sin ecualizador ni efectos, pero el visualizador las lee aparte y se mueve.
- Tus datos (biblioteca, radios, ajustes) se guardan en el computador, aparte de los del navegador:
  para pasarlos usa **Ajustes → Respaldo**.

## Usarla en el navegador del PC

Necesitas **Chrome** o **Edge** (son los que permiten leer una carpeta del disco).

1. Abre la app (ver *Publicarla* más abajo, o en local con `npm run dev`).
2. Pestaña **Música → Conectar carpeta de Música** y elige tu carpeta *Música* / *Music*.
3. Para tenerla como programa: botón **Instalar** arriba (o menú ⋮ → *Instalar VirtualNamp*).
   Al instalarla, Chrome puede recordar el permiso de la carpeta ("Permitir siempre").

En Firefox o Safari también funciona, pero agregando canciones o carpetas con el botón
**Agregar** (el navegador no deja leer la carpeta directamente).

## Usarla en Android

Tienes dos opciones:

**A. App web instalada (recomendada si ya la publicaste):** abre la dirección en Chrome →
menú ⋮ → **Instalar app**. La música sigue con la pantalla apagada y aparecen los controles en
la pantalla de bloqueo. Agrega tus canciones con **Agregar canciones** (mantén pulsado para elegir
varias); se guarda una copia dentro de la app.

**B. APK:** no necesita publicar nada y además lee **sola** la música del teléfono y reproduce
radios que solo transmiten por `http://`.

1. En GitHub: pestaña **Actions → VirtualNamp** → la última ejecución en verde →
   sección *Artifacts* → descarga **virtualnamp-apk** (es un .zip con `virtualnamp.apk`).
2. Pásalo al teléfono, ábrelo y acepta *instalar apps de origen desconocido*.
3. En la app: **Música → Buscar música en el teléfono** y acepta el permiso.

> Sin almacén de claves (ver abajo) el APK es de **depuración**: cada compilación se firma con
> una clave distinta, así que para actualizar hay que desinstalar la versión anterior. Antes,
> usa **Ajustes → Descargar respaldo** para no perder tus radios.

### Firmar el APK (para poder actualizar sin desinstalar)

Una sola vez, en tu PC (necesitas Java):

```bash
keytool -genkeypair -v -keystore virtualnamp.jks -alias virtualnamp -keyalg RSA -keysize 2048 -validity 10000
```

Guarda `virtualnamp.jks` y su contraseña en un lugar seguro (no lo subas al repositorio). Luego, en
GitHub → **Settings → Secrets and variables → Actions → New repository secret**, crea:

| Secreto | Valor |
|---------|-------|
| `NAMP_KEYSTORE_BASE64` | el archivo en base64: `base64 -w0 virtualnamp.jks` (Linux) o `certutil -encode virtualnamp.jks salida.txt` (Windows, sin las líneas BEGIN/END) |
| `NAMP_KEYSTORE_PASSWORD` | contraseña del almacén |
| `NAMP_KEY_ALIAS` | `virtualnamp` |
| `NAMP_KEY_PASSWORD` | contraseña de la clave |

Desde entonces Actions genera un APK de *release* firmado siempre con tu clave.

## Publicarla en internet (Cloudflare)

Como Worker de archivos estáticos (gratis):

1. <https://dash.cloudflare.com> → **Workers & Pages → Create → Import a repository** → `catapiz/virtualnamp`.
2. **Build command**: `npm run build` · **Deploy command**: `npx wrangler deploy`.
3. Variable de build `NODE_VERSION` = `22.23.5`.

Queda en `https://virtualnamp.TU-SUBDOMINIO.workers.dev` (se puede poner un dominio propio).
Cada push a la rama elegida vuelve a publicar.

> En la versión web (https) el navegador bloquea las emisoras que solo transmiten por `http://`;
> el buscador las oculta por defecto. En el APK sí suenan.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
```

| Script | Qué hace |
|--------|----------|
| `dev` | Servidor de desarrollo |
| `build` | Tipos + versión web en `dist/` |
| `test` | Pruebas (lector de MP3, orden de reproducción, radios, directorio) |
| `check` | Tipos + pruebas (lo mismo que CI) |
| `licenses` | Regenera la lista de licencias de terceros (después de cambiar dependencias) |
| `android:sync` | Compila y copia la web al proyecto Android |
| `android:open` | Abre el proyecto en Android Studio |
| `desktop:dev` | App de escritorio en modo desarrollo |
| `desktop:build` | Compila la app de escritorio para el sistema actual |

Para compilar el APK en tu PC: Android Studio (con SDK 36 y JDK 21), luego
`npm run android:sync` y `cd android && ./gradlew assembleDebug`.

Para compilar la app de escritorio: [Rust](https://rustup.rs) y, en Linux,
`sudo apt install libwebkit2gtk-4.1-dev librsvg2-dev libxdo-dev libssl-dev`; luego
`npm run desktop:build`. En Mac hace falta macOS 11 o más nuevo con Xcode para *compilarla*
(la app ya compilada funciona desde 10.15); lo más simple es usar los archivos que genera GitHub.

### Estructura

```
index.html                 Ventanas: reproductor, ecualizador y panel con pestañas
src/main.ts                Arranque, pestañas, atajos, instalación, botón atrás de Android
src/lib/engine.ts          Motor de audio (Web Audio: ecualizador, balance, analizador; respaldo sin CORS;
                           transición entre canciones, velocidad y nivel)
src/lib/effects.ts         Efectos (reverberación, eco, graves, estéreo, compresor, karaoke, trémolo)
src/lib/level.ts           Medición del volumen de cada canción para nivelarlas
src/ui/videoWindow.ts      Ventana de video y pantalla completa
src/ui/help.ts             Ayuda dentro de la app
src/lib/player.ts          Controlador: lista, contexto, siguiente/anterior, guardado, respaldo
src/lib/library.ts         Biblioteca: carpetas del PC, archivos copiados, música del teléfono
src/lib/id3.ts             Lector de etiquetas ID3 y cuadros MPEG (duración, kbps)
src/lib/radios.ts          Radios favoritas, M3U/PLS/JSON
src/lib/radioBrowser.ts    Búsqueda en radio-browser.info con servidores espejo
src/lib/sequencer.ts       Aleatorio y repetición
src/lib/mediaSession.ts    Pantalla de bloqueo / notificación / teclas multimedia
src/ui/*                   Ventanas, listas virtuales, visualizador (también a pantalla completa), ajustes
src/lib/desktop.ts         Puente con la app de escritorio
src/lib/frames.ts          Cuadros MP3/AAC (visualizador de radios en Mac, MP3 sin etiquetas)
src/lib/markdown.ts        Muestra los documentos legales dentro de la app
src/ui/legal.ts            Privacidad y licencias en Ajustes → Acerca de
scripts/third-party.mjs    Genera y verifica THIRD_PARTY_NOTICES.md
public/sw.js               Funcionamiento sin conexión
src-tauri/                 App de escritorio (Tauri, Rust)
  src/lib.rs                 Lee las carpetas de música y sirve canciones y radios por 127.0.0.1
android/                   Proyecto Android (Capacitor)
  .../NampMediaPlugin.java   Lee la música del teléfono (MediaStore) y conecta la notificación
  .../PlaybackService.java   Servicio en primer plano: música con pantalla apagada y controles
```

### Notas técnicas

- El ecualizador y el visualizador usan Web Audio. Algunas emisoras no lo permiten (sin CORS):
  la app lo detecta y las reproduce por una vía directa, sin ecualizador.
- Si en algún teléfono la música se corta al bloquear la pantalla, activa **Ajustes → Modo
  compatible** (reproduce sin Web Audio).
- Los archivos de las carpetas del PC nunca se copian ni se suben: solo se guarda el permiso de
  acceso y la lista de canciones (con sus etiquetas) en el navegador.
- En la app de escritorio, la parte nativa (Rust) lee las carpetas y abre un pequeño servidor solo
  en `127.0.0.1` (puerto 47913) que entrega la interfaz y, con una clave aleatoria en cada inicio,
  los archivos de audio de las carpetas y archivos que elegiste, además de retransmitir las radios.
  La ventana carga la interfaz desde ese servidor (no desde `tauri://`): así el WebKit de los Mac
  antiguos no bloquea las canciones como contenido mixto y todas las emisoras suenan, con
  ecualizador.
- La apariencia es una piel clásica propia hecha con CSS (sin imágenes de otros reproductores).
  Las tipografías de la pantalla son libres, con licencia SIL Open Font License (en
  `public/fonts/`): [DSEG7](https://www.keshikan.net/fonts-e.html) para el reloj,
  [Silkscreen](https://fonts.google.com/specimen/Silkscreen) para el título y los datos, y
  [VT323](https://fonts.google.com/specimen/VT323).

## Documentación, privacidad y licencias

| Documento | Contenido |
|-----------|-----------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Capas, módulos, flujo de datos, decisiones técnicas y reglas para cambios |
| [SECURITY.md](SECURITY.md) | Modelo de amenazas, controles y cómo reportar un problema de seguridad |
| [PRIVACIDAD.md](PRIVACIDAD.md) | Qué datos usa la app, dónde quedan y a quién se conecta (también en la app) |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Licencias de todo el código y las fuentes de terceros (también en la app) |
| [CHANGELOG.md](CHANGELOG.md) | Cambios de cada versión |
| [LICENSE](LICENSE) | Licencia del código de VirtualNamp (MIT) |

VirtualNamp es un proyecto independiente: no está afiliado ni respaldado por YouTube, Google,
SoundCloud, Spotify, Internet Archive, Jamendo ni Winamp ni por sus
dueños, y no incluye gráficos, sonidos ni código de otros reproductores. Las marcas mencionadas
pertenecen a sus titulares. La app reproduce los archivos de cada persona y emisoras públicas; no
graba ni descarga radios.

El código de VirtualNamp es abierto, con licencia [MIT](LICENSE): cualquiera puede usarlo,
modificarlo y distribuirlo, también con fines comerciales, siempre que conserve el aviso de
copyright y la licencia. Se entrega "tal cual", sin garantías.

Todos los componentes de terceros tienen licencias permisivas (MIT, Apache 2.0, BSD, ISC, OFL,
entre otras); la compilación de GitHub falla si entra uno con una licencia no aprobada.
