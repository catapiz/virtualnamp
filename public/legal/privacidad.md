# Aviso de privacidad de VirtualNamp

Última actualización: versión 2.0.0.

VirtualNamp es un reproductor de música, video y radios por internet. Este aviso explica qué datos
usa, dónde quedan y a quién se conecta. Aplica a todas sus versiones: la app de escritorio
(Windows, Mac y Linux), la app de Android y la app web.

## Lo esencial

- **No hay cuentas, ni publicidad, ni analítica, ni rastreadores.** La app no envía tus datos
  personales a quien la publica ni a terceros para fines comerciales.
- **Todo lo tuyo se queda en tu dispositivo**: tu biblioteca, tus radios, tus listas y tus ajustes.
- Para buscar radios y escucharlas, la app se conecta a los servicios que se indican abajo, como lo
  haría cualquier navegador.

## Qué se guarda en tu dispositivo

| Dato | Para qué | Dónde |
|------|----------|-------|
| Carpetas conectadas y la lista de tus canciones y videos (nombre, ruta, tamaño, duración, etiquetas como artista, álbum y carátula) | Mostrar y reproducir tu biblioteca | Almacenamiento interno de la app |
| Radios favoritas y listas guardadas | Que estén la próxima vez | Almacenamiento interno de la app |
| Historial: cuántas veces escuchaste cada canción y cuándo fue la última | Ordenar por "más escuchadas" e "historial" | Almacenamiento interno de la app |
| Ajustes (ecualizador, efectos, piel, tamaño de la ventana…) | Recordar tus preferencias | Almacenamiento interno de la app |
| Podcasts que sigues, sus episodios, cuáles escuchaste, dónde ibas en cada pista larga o episodio, y tus marcadores | Mostrarlos y seguir donde ibas | Almacenamiento interno de la app |
| Claves de servicios que tú creas (YouTube, Jamendo, Client ID de Spotify), la sesión de Spotify (claves de acceso temporales, nunca tu contraseña) y los enlaces de YouTube/SoundCloud que abriste hace poco | Buscar en esos servicios, controlar Spotify y mostrar tus recientes | Almacenamiento interno de la app (no se incluyen en el respaldo) |
| Copias de las canciones que agregas a mano (solo en la versión web y en navegadores sin acceso a carpetas) | Poder reproducirlas sin volver a elegirlas | Almacenamiento interno del navegador |

**La app no sube nada de esto a internet.** En Android, si tienes activada la copia de seguridad
de Google, el propio sistema puede incluir los ajustes y las radios de la app en tu copia, dentro
de tu cuenta de Google; se controla en Ajustes del teléfono → Copia de seguridad. Tus archivos de música y video se leen desde donde
están; la app no los modifica ni los copia a otro lugar (salvo el último caso de la tabla).

**Cómo borrarlo:** desinstala la app (en Android y escritorio se borra todo), o en la versión web
borra los datos del sitio desde el navegador. **⚙ Ajustes → Respaldo** genera un archivo con tus
radios, favoritas, listas y ajustes; ese archivo queda donde tú lo guardes y solo tú decides con
quién compartirlo.

## A quién se conecta

| Servicio | Cuándo | Qué recibe |
|----------|--------|------------|
| **Radio Browser** (`*.api.radio-browser.info`), directorio público y comunitario de emisoras | Al buscar radios y al empezar a escuchar una de la búsqueda | El texto que buscas, el país o género elegido y, al escuchar, el identificador de la emisora (así cuenta escuchas para su lista de "más escuchadas"; usa la dirección IP para no contar dos veces la misma). Como toda conexión, ve tu dirección IP. |
| **Las emisoras de radio** que eliges | Mientras las escuchas | La conexión de audio y tu dirección IP, como con cualquier reproductor de radio. Cada emisora tiene su propia política. |
| Los **íconos** de las emisoras | Al mostrar los resultados | Una petición de imagen al sitio de cada emisora. |
| **Directorio de Apple Podcasts** (`itunes.apple.com`) | Solo al buscar podcasts por nombre en la pestaña Podcasts | El texto que buscas y tu dirección IP. No se envía ninguna cuenta ni lo que escuchas. Si pegas el enlace del feed, no se usa. |
| **YouTube** (`youtube-nocookie.com`, `youtube.com`, `googleapis.com`) | Al reproducir un video, al pedir el título de un enlace y al buscar (con tu clave) | Lo que cualquier reproductor de YouTube incrustado en una página recibe (tu IP, el video, la página que lo muestra; se usa el modo de privacidad mejorada) y, al buscar, el texto buscado y tu clave. Aplican la política de privacidad de Google y las condiciones de YouTube. |
| **SoundCloud** (`w.soundcloud.com`, `soundcloud.com`) | Al reproducir un enlace de SoundCloud | Lo que recibe su reproductor oficial incrustado: tu IP y lo que escuchas. Aplica su política de privacidad. |
| **Spotify** (`accounts.spotify.com`, `api.spotify.com`) | Solo si conectas tu cuenta, al iniciar sesión y mientras la pestaña de Spotify está abierta | Inicias sesión en la página de Spotify (tu contraseña no pasa por la app). Con tu permiso, la app lee qué suena, tus equipos, tus listas y tus «Me gusta», y envía órdenes (reproducir, pausa, siguiente, volumen). Aplica la política de privacidad de Spotify. Puedes desconectar en la app y quitar el permiso en tu cuenta de Spotify (Aplicaciones). |
| **Internet Archive** (`archive.org`) y **Jamendo** (`api.jamendo.com`) | Al buscar y escuchar música libre | El texto buscado, tu IP y la canción que escuchas; a Jamendo, además, tu Client ID. |
| Los **podcasts** que sigues | Al seguir uno, al abrir la pestaña Podcasts (busca episodios nuevos) y al escuchar un episodio | La petición del feed, de las imágenes y del audio, con tu dirección IP, como cualquier app de podcasts. Cada podcast y su servicio de alojamiento tienen su propia política (algunos cuentan descargas). |
| El **sitio donde se publique la versión web** (por ejemplo, Cloudflare) | Al abrir la app web | Lo habitual al visitar una página: dirección IP, navegador y hora, en los registros del servidor. La app de escritorio y la de Android no usan este servicio. |

La app de escritorio abre un pequeño servidor **solo dentro de tu computador** (`127.0.0.1`), con
una clave aleatoria que cambia en cada arranque, para leer tus canciones y conectar las radios. No
acepta conexiones de otros equipos de la red.

## Permisos que pide

- **Android:** leer tus archivos de audio (para encontrar tu música), internet (radios), reproducir
  en segundo plano y mantener el equipo despierto mientras suena (para que no se corte con la
  pantalla apagada).
- **Escritorio:** acceso a las carpetas y archivos que tú eliges. En Mac el sistema puede preguntar
  por Escritorio, Documentos o Descargas.
- **Web:** acceso de solo lectura a la carpeta que conectes (Chrome y Edge lo piden).

## Tus derechos

Como la app no recopila tus datos en ningún servidor, quien la publica no tiene datos tuyos que
consultar, corregir o borrar: los controlas tú, en tu dispositivo, con lo descrito arriba. Esto es
coherente con la Ley 1581 de 2012 de protección de datos personales de Colombia y con el Reglamento
General de Protección de Datos de la Unión Europea (RGPD), que regulan a quien recopila y trata
datos personales.

Si publicas o distribuyes VirtualNamp (por ejemplo, la versión web en tu propio dominio), revisa
qué registra tu proveedor de alojamiento y, si cambias la app para que envíe datos a un servidor,
actualiza este aviso antes de publicarla.

## Menores de edad

La app no pide datos personales a nadie, tampoco a menores. El contenido de las radios depende de
cada emisora.

## Cambios

Si una versión nueva cambia lo que aquí se describe, este aviso se actualiza en la misma versión.
