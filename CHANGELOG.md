# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); las versiones siguen
[Versionado Semántico](https://semver.org/lang/es/).

## 2.0.4
### Cambiado
- Piel **Clásica**: botones más pequeños (cada píxel del dibujo mide 1,5 px; 2 px en pantallas
  táctiles) e íconos redibujados: el triángulo de reproducir es ancho y plano (avanza 2 píxeles por
  fila, con punta fina) para que no parezca un cono; «anterior» y «siguiente» con punta fina y
  espacio claro antes de la barra.

## 2.0.3
### Cambiado
- Piel **Clásica**: botones con estilo de pixel art. Bisel escalonado en bandas nítidas de 2 px
  (borde gris claro y línea blanca arriba e izquierda; tres tonos de sombra y borde oscuro abajo y
  derecha), sin degradados. Íconos de píxeles grabados (línea oscura arriba e izquierda, línea clara
  abajo y derecha). Al presionar, el bisel se invierte y el ícono baja.

## 2.0.2
### Cambiado
- Nuevo ícono de la app (rayo amarillo en un aro sobre fondo oscuro) en Windows, Mac, Linux,
  Android, la bandeja del sistema y la versión web.

## 2.0.1
### Agregado
- Piel **Carbón**: metal oscuro, franjas doradas en los títulos, botones grises, pantalla y
  lista en verde con letra de píxeles y deslizadores del ecualizador rojizos.

### Corregido
- En el teléfono, los menús «Mis listas» y «Ordenar» de la lista se veían vacíos (quedaban de
  29 px de ancho). Ahora se leen y la barra se desliza de lado.

## 2.0.0
### Agregado
- Pestaña **En línea**:
  - **YouTube** (videos, shorts, listas, YouTube Music) y **SoundCloud** con sus reproductores
    oficiales, controlados por los botones, el reloj, la barra y el volumen de la app; se pueden
    mezclar en la lista. Búsqueda en YouTube con clave propia.
  - **Spotify** como control remoto (Spotify Connect) con inicio de sesión OAuth + PKCE.
  - **Música libre**: Internet Archive (solo colecciones con permiso) y Jamendo.
- **⚙ Ajustes → Servicios** para las claves de YouTube, Jamendo y Spotify, con guías.

### Seguridad
- CSP: solo se permiten los iframes de YouTube (modo de privacidad mejorada) y SoundCloud.
- Las páginas externas se abren en el navegador del sistema y solo si son https.
- Las claves de servicios no se incluyen en el respaldo.

### Cambiado
- La lista de reproducción y las listas guardadas aceptan YouTube, SoundCloud y música libre.

## 1.9.0
### Agregado
- **Podcasts**: pestaña nueva para buscar (directorio de Apple Podcasts) o seguir con enlace RSS,
  ver episodios, escucharlos con posición recordada y marcarlos como escuchados.
- **Letras**: ventana LETRA (tecla K) con letras de las etiquetas (ID3 USLT/SYLT, FLAC, OGG, OPUS)
  o de un archivo `.lrc`/`.txt` junto a la canción; resalta la línea actual y salta con un clic.
- **Reloj grande**: ventana RELOJ (tecla G) con tiempo transcurrido, restante u hora.
- **Forma de onda** en la barra de posición y **marcadores** (M, `,` y `.`).
- **Sigue donde ibas**: al reabrir la app y en pistas largas y episodios.
- **ReplayGain** por canción o por álbum (⚙ Ajustes → Sonido).
- **Teclas globales** en la app de escritorio: multimedia y Ctrl+Alt+flechas/Espacio.
- **Saltar a…** (tecla J), **Deshacer** cambios de la lista (Ctrl+Z) y **Quitar al terminar**.
- **Temporizador para apagar** con bajada de volumen al final.

### Cambiado
- Vaciar la lista ya no pregunta: se puede deshacer.

## 1.8.1
### Agregado
- El código de VirtualNamp se publica con licencia MIT (archivo LICENSE, también en
  ⚙ Ajustes → Acerca de).

## 1.8.0
### Agregado
- **App para Windows**: instalador `.exe` (para tu usuario, sin pedir administrador) y `.msi`.
- **⚙ Ajustes → Acerca de**: aviso de privacidad, licencias de terceros y aviso de proyecto
  independiente (sin relación con Winamp).
- Documentos: PRIVACIDAD.md, SECURITY.md, ARCHITECTURE.md, THIRD_PARTY_NOTICES.md y este archivo.
- Controles automáticos en cada compilación: auditoría de dependencias de npm y de Rust (RustSec),
  y verificación de licencias de terceros.

### Seguridad
- La app de escritorio aplica una política de seguridad de contenido (CSP).
- El servidor local rechaza peticiones dirigidas a otro nombre de equipo (DNS rebinding) y compara
  la clave en tiempo constante.
- Dependencia de desarrollo `plist` actualizada a 5.2 (vulnerabilidad alta en versiones
  anteriores; no iba dentro de la app).

### Cambiado
- Las radios `https` usan rustls con ring, que compila igual en Windows, Mac y Linux.
- Las rutas de Windows se muestran sin el prefijo `\\?\`.

## 1.7.3
### Corregido
- Mac: MP3 con carátula u otras etiquetas grandes ya pasan por el ecualizador y el visualizador.
- El botón detener también para el video y lo vuelve al comienzo.

## 1.7.2
### Corregido
- Mac: el video ya no se queda congelado.
- Mac: el visualizador de radio ya no se detiene a los pocos segundos.

## 1.7.1
### Agregado
- Mac: videos con ecualizador, efectos y visualizador; radios con visualizador.

## 1.7.0
### Agregado
- Ayuda dentro de la app (botón ? o tecla H).
- Video: mp4, mov, m4v, webm y mkv, con ventana de video y pantalla completa.
- Más efectos y ambientes listos.

## 1.6.0
### Agregado
- Ventana: siempre visible, modo persiana, doble tamaño, ícono en la bandeja/barra de menú.
- Biblioteca: listas guardadas, historial, más escuchadas, agregadas recientemente, carátula e
  información.
- Sonido: transición entre canciones, nivelación de volumen, velocidad, trémolo, mono e
  intercambio de canales.
- Visualizador a pantalla completa con efectos propios.

## 1.5.0
### Cambiado
- Pantalla con reloj de siete segmentos, letra de píxeles y columna de letras.

## 1.4.1
### Corregido
- La barra de volumen recupera su color en Macs con macOS antiguo.

## 1.4.0
### Agregado
- Cinco pieles, ventana de efectos e ícono propio en todas las plataformas.
### Corregido
- El botón ⏏ abre y reproduce canciones; el reloj ya no se sale del recuadro.

## 1.3.0
### Cambiado
- Ventana sin marco del sistema, con controles propios, como una app nativa.

## 1.2.0
### Corregido
- Mac: las canciones ya no se aceleran ni se frenan.
### Cambiado
- Apariencia clásica de reproductor.

## 1.1.1
### Corregido
- Mac: las canciones de la carpeta Música se cargan y suenan; aviso claro si la carpeta está vacía.

## 1.1.0
### Agregado
- Apps de escritorio para Mac y Linux.

## 1.0.0
### Agregado
- Reproductor de MP3 y radios favoritas, con ecualizador, visualizador y listas; app web y Android.
