# Arquitectura de VirtualNamp

Este documento describe cómo está construida la app, por qué se tomaron las decisiones principales
y qué reglas siguen los cambios. Para usarla, ver el [README](README.md); para la seguridad,
[SECURITY.md](SECURITY.md); para los datos personales, [PRIVACIDAD.md](PRIVACIDAD.md).

## 1. Contexto

VirtualNamp reproduce música y video locales y radios por internet, con ecualizador, efectos,
visualizador y listas. Un mismo código web corre en cuatro lugares:

| Plataforma | Envoltorio | Motor web | Acceso a archivos | Audio |
|------------|-----------|-----------|-------------------|-------|
| Navegador (PWA) | — | Chrome, Edge, Safari, Firefox | File System Access API o copia en IndexedDB | Web Audio |
| Escritorio Windows | Tauri 2 (Rust) | WebView2 (Chromium) | Rust lee las carpetas; servidor local | Web Audio |
| Escritorio Linux | Tauri 2 (Rust) | WebKitGTK | Igual que Windows | Web Audio |
| Escritorio Mac | Tauri 2 (Rust) | WKWebView (WebKit del sistema) | Igual que Windows | Web Audio con canciones decodificadas (ver §5.3) |
| Android | Capacitor 8 (Java) | WebView de Android | MediaStore (plugin propio) | Web Audio + servicio en primer plano |

No hay servidor propio ni cuentas: todo el estado vive en el dispositivo.

## 2. Vista de capas

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Interfaz (src/ui)                                                        │
│  mainWindow · eqWindow · fxWindow · videoWindow · views (lista,          │
│  biblioteca, radios, búsqueda) · settingsView · help · legal · bigVis    │
│  Solo DOM y eventos: lee el estado del controlador y le pide acciones.   │
├──────────────────────────────────────────────────────────────────────────┤
│ Controlador (src/lib/player.ts)                                          │
│  Lista, orden (sequencer), contexto, siguiente/anterior, transición,     │
│  historial, ajustes, listas guardadas, respaldo. Emite eventos.          │
├───────────────────────────────┬──────────────────────────────────────────┤
│ Motor de audio                │ Biblioteca y datos                       │
│ engine · effects · eq · level │ library · id3 · radios · radioBrowser    │
│ frames (cortes MP3/AAC)       │ settings · db (IndexedDB) · format       │
├───────────────────────────────┴──────────────────────────────────────────┤
│ Adaptadores de plataforma                                                │
│  desktop.ts (Tauri: carpetas, servidor local) · native.ts (Android)      │
│  mediaSession.ts (teclas multimedia, pantalla de bloqueo)                │
├──────────────────────────────────────────────────────────────────────────┤
│ Nativo                                                                   │
│  src-tauri/src/lib.rs (Rust) · android/.../NampMediaPlugin.java,         │
│  PlaybackService.java                                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

**Regla de dependencias:** cada capa usa solo las de abajo. `src/lib` no importa nada de
`src/ui`; la interfaz se entera de los cambios por eventos (`Emitter`), no al revés. Las
diferencias entre plataformas se resuelven en los adaptadores y en banderas (`isDesktop`,
`isNative`, `engine.decode`), no repartidas por la interfaz.

## 3. Módulos

| Módulo | Responsabilidad | Pruebas |
|--------|-----------------|---------|
| `lib/engine.ts` | Reproducción: elementos de medios, grafo Web Audio (preamp, 10 filtros, efectos, balance, analizador), transición, velocidad, nivel, reconexión de radios, modo `decode`, visualizador aparte de radios, video sincronizado | navegador y escritorio |
| `lib/effects.ts` | Cadena de efectos y ambientes; estado validado (`sanitizeFx`) | `effects.test.ts` |
| `lib/eq.ts` | Bandas y preajustes del ecualizador | `logic.test.ts` |
| `lib/level.ts` | Volumen medio de cada pista para nivelar | `level.test.ts` |
| `lib/frames.ts` | Cuadros MP3/AAC: cortes para el visualizador de radios, MP3 sin etiquetas | `frames.test.ts` |
| `lib/player.ts` | Controlador y estado de la sesión; guardado y respaldo | navegador |
| `lib/library.ts` | Biblioteca: carpetas (web, escritorio), archivos copiados, música del teléfono; reescaneo | navegador |
| `lib/id3.ts` | Etiquetas ID3 (incluidas letras USLT/SYLT y ReplayGain) y duración/kbps de MP3 | `id3.test.ts`, `lyrics.test.ts` |
| `lib/vorbis.ts` | Comentarios de FLAC, OGG y OPUS: letra y ReplayGain | `lyrics.test.ts` |
| `lib/lyrics.ts` | Letras: LRC con tiempos, texto plano, línea actual | `lyrics.test.ts` |
| `lib/podcasts.ts` | Feeds RSS, búsqueda en el directorio, suscripciones y episodios escuchados | `podcasts.test.ts` |
| `lib/net.ts` | Lectura de datos de internet según la plataforma (servidor local, red nativa o directo) | navegador y escritorio |
| `lib/embeds.ts` | Enlaces de YouTube/SoundCloud, oEmbed, búsqueda de YouTube y control de sus reproductores oficiales por postMessage | `embeds.test.ts`, navegador |
| `lib/spotify.ts` | Spotify Connect: OAuth con PKCE, estado, controles, equipos, listas y búsqueda | `embeds.test.ts`, navegador y escritorio |
| `lib/freeMusic.ts` | Internet Archive (colecciones con permiso) y Jamendo | `embeds.test.ts`, navegador |
| `lib/radios.ts`, `lib/radioBrowser.ts` | Favoritas, M3U/PLS/JSON; directorio con servidores espejo | `logic.test.ts` |
| `lib/sequencer.ts` | Aleatorio y repetición | `logic.test.ts` |
| `lib/settings.ts` | Ajustes con valores por defecto y saneados al leer | `logic.test.ts` |
| `lib/markdown.ts` | Muestra los documentos legales (HTML escapado) | `markdown.test.ts` |
| `ui/*` | Ventanas, listas virtuales, visualizadores, diálogos | navegador y escritorio |
| `src-tauri/src/lib.rs` | Escaneo de carpetas, permisos por carpeta, servidor local de archivos, letras y radios/podcasts (con rangos), bandeja y teclas globales | `cargo test` |

## 4. Flujo de una canción

1. La biblioteca entrega una `Track` (ruta relativa, tamaño, etiquetas).
2. El controlador arma un `PlayItem` y le pide la URL al origen: en escritorio,
   `http://127.0.0.1:<puerto>/file?t=<clave>&p=<ruta>`; en la web, un `blob:`; en Android, la
   URL del contenido.
3. El motor carga la URL en un elemento de medios conectado al grafo Web Audio (o, en Mac,
   decodifica el archivo; §5.3) y emite `state`, `time`, `route`, `video`.
4. La interfaz se actualiza con esos eventos; los ajustes (EQ, efectos, volumen) se aplican al
   grafo sin recargar.

## 5. Decisiones de arquitectura

Cada decisión lleva su motivo y su costo, para poder revisarla si el contexto cambia.

### 5.1 Tauri en lugar de Electron
- **Motivo:** instaladores de 3 a 6 MB y poco consumo de memoria; usa el motor web del sistema.
- **Costo:** cada sistema tiene un motor distinto (WebView2, WebKitGTK, WKWebView) y hay que
  probar en los tres; los Mac antiguos traen WebKit viejo (sin `color-mix`, por ejemplo). Una
  prueba (`styles.test.ts`) impide usar CSS que ese WebKit no entiende.

### 5.2 Servidor local en 127.0.0.1 para la interfaz, los archivos y las radios
- **Motivo:** el WebKit de Mac bloquea audio `http` dentro de páginas `tauri://` (contenido
  mixto) y muchas emisoras no permiten CORS. Sirviendo todo desde el mismo origen local, todas las
  emisoras suenan y pasan por el ecualizador.
- **Controles:** escucha solo en `127.0.0.1`; clave aleatoria de 192 bits por arranque; solo
  entrega archivos de audio/video dentro de las carpetas que la persona autorizó (rutas
  canónicas, sin `..`); la retransmisión de radio acepta solo `http`/`https`. Ver SECURITY.md.

### 5.3 Modo `decode` en Mac
- **Problema:** en el WebKit de macOS, el audio que pasa por `MediaElementSource` cambia de
  velocidad.
- **Decisión:** en Mac cada pista se decodifica completa (`decodeAudioData`) y suena con un
  `AudioBufferSourceNode`. Los videos decodifican su sonido y muestran la imagen en silencio,
  sincronizada suavemente con el audio (corrige el ritmo hasta un 10 %; solo salta si se aleja más
  de 1,5 s). Los MP3 se decodifican sin etiquetas ID3, que hacen fallar a algunos Mac.
- **Límites:** pistas de más de 25 min o 120 MB suenan directo (sin EQ) para no agotar memoria.
  Las radios suenan directo; el visualizador las lee aparte, cortadas en cuadros completos.

### 5.4 Sin framework de interfaz
- **Motivo:** la interfaz es un conjunto fijo de ventanas con mucho dibujo en `<canvas>`; DOM y
  CSS directos evitan dependencias y mantienen el arranque rápido en equipos viejos.
- **Costo:** el escape de HTML es manual: todo texto ajeno pasa por `esc()` o por
  `renderMarkdown()` antes de insertarse.

### 5.5 HTTPS con rustls + ring
- **Motivo:** compila igual en Windows, Mac y Linux sin herramientas extra; certificados raíz
  incluidos (webpki-roots).
- **Costo:** ring no trae algoritmos post-cuánticos; no hacen falta para escuchar radios.

### 5.6 Datos solo en el dispositivo
- **Motivo:** privacidad por diseño (PRIVACIDAD.md) y funcionamiento sin conexión.
- **Cómo:** `localStorage` para ajustes y listas; IndexedDB para la biblioteca, las carpetas
  autorizadas y los archivos copiados. El respaldo es un archivo JSON que controla la persona.

### 5.7 Servicios en línea con sus reproductores y APIs oficiales
- **Motivo:** las condiciones de YouTube y SoundCloud prohíben descargar o separar su audio, y
  Spotify protege el suyo. Extraerlo sería ilegal y frágil.
- **Cómo:** YouTube y SoundCloud suenan en su iframe oficial (modo de privacidad mejorada en
  YouTube), visible en la ventana de video; la app los controla por postMessage con la misma
  interfaz que el motor (`Player.state/position/duration`). Spotify se controla por su Web API
  (Spotify Connect) con OAuth + PKCE: sin secretos en la app; cada persona usa su propio Client ID.
  En el escritorio, la vuelta del inicio de sesión llega a `/spotify-callback` del servidor local,
  que solo reenvía el código; la interfaz lo acepta si coincide el `state` que generó.
- **Consecuencia:** el ecualizador, los efectos y el visualizador no actúan sobre YouTube,
  SoundCloud ni Spotify. La música libre (Internet Archive, Jamendo) sí pasa por el motor.

## 6. Atributos de calidad

| Atributo | Cómo se cumple |
|----------|----------------|
| Seguridad | CSP en web y escritorio; servidor local restringido; HTML escapado; auditorías de dependencias en cada compilación (SECURITY.md) |
| Privacidad | Sin cuentas, sin analítica; datos locales; aviso dentro de la app |
| Mantenibilidad | Capas con dependencias en un solo sentido; TypeScript estricto; módulos pequeños con pruebas |
| Portabilidad | Un solo código web; adaptadores por plataforma; compilación automática para las cinco salidas |
| Rendimiento | Listas virtuales para bibliotecas grandes; visualizador a media resolución; sin framework |
| Accesibilidad | Botones con `aria-label` y `title`; atajos de teclado; ayuda dentro de la app |
| Cumplimiento | Inventario de licencias de terceros generado y verificado (THIRD_PARTY_NOTICES.md) |

## 7. Controles automáticos (GitHub Actions, en cada envío)

1. `npm audit --audit-level=high`: dependencias de npm sin vulnerabilidades altas.
2. `npm run check`: TypeScript estricto y pruebas unitarias (Vitest).
3. Compilación web, APK de Android y apps de escritorio para Windows (`.exe`, `.msi`), Mac
   (`.dmg` universal) y Linux (`.deb`, `.AppImage`).
4. `cargo test`: pruebas del lado nativo en los tres sistemas.
5. `node scripts/third-party.mjs --check`: licencias de terceros al día y todas aprobadas.
6. `cargo audit`: dependencias de Rust contra la base RustSec.

Además, antes de cada versión se corren pruebas de extremo a extremo con navegador real
(Playwright) y con la app de escritorio real (WebDriver), incluido el modo de Mac.

## 8. Reglas para cambios

- Una capa no importa de una capa superior; lo propio de una plataforma va en su adaptador.
- Todo texto que venga de archivos, emisoras o del directorio se escapa antes de mostrarse.
- Ningún dato sale del dispositivo sin actualizar PRIVACIDAD.md en la misma versión.
- Una dependencia nueva debe tener licencia aprobada (la compilación lo comprueba) y se regenera
  THIRD_PARTY_NOTICES.md.
- Cada cambio de comportamiento sube la versión (`package.json`, `src-tauri/Cargo.toml`) y se anota
  en CHANGELOG.md.
- CSS: nada que el WebKit de macOS 10.15 no entienda (lo vigila `styles.test.ts`).
