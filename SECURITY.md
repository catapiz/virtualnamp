# Seguridad de VirtualNamp

## Versiones con soporte

Solo la versión más reciente recibe correcciones. Las apps no se actualizan solas: instala la
última desde GitHub (Actions → la ejecución más reciente en verde → *Artifacts*).

## Cómo reportar un problema de seguridad

No lo publiques como *issue*. Usa **Security → Report a vulnerability** en el repositorio de
GitHub (aviso privado). Incluye la versión, el sistema, los pasos para reproducirlo y qué se puede
lograr con él. Se responde lo antes posible y se avisa cuando haya una versión corregida.

## Modelo de amenazas

La app maneja archivos de la persona y contenido de internet que no controla: nombres y etiquetas
de canciones, datos del directorio de radios y las propias emisoras. Lo que se protege:

1. Que una página web o un programa ajeno no pueda leer los archivos del computador a través de
   la app.
2. Que un texto o archivo malicioso (etiqueta ID3, nombre de emisora, lista M3U) no pueda ejecutar
   código dentro de la app.
3. Que los datos de la persona no salgan del dispositivo (ver PRIVACIDAD.md).

## Controles

### Servidor local (app de escritorio)
- Escucha solo en `127.0.0.1`: otros equipos de la red no pueden conectarse.
- Rechaza peticiones con un nombre de equipo distinto de `127.0.0.1`/`localhost`, para frenar el
  *DNS rebinding* (una página que hace apuntar su dominio a tu computador).
- Archivos y radios exigen una clave aleatoria de 192 bits que cambia en cada arranque y que solo
  conoce la ventana de la app. Se compara en tiempo constante.
- Solo entrega archivos de audio o video que estén dentro de las carpetas o archivos que la persona
  autorizó. Las rutas se resuelven a su forma canónica antes de comprobarlas, así que `..` o
  enlaces simbólicos no sirven para salir de ellas.
- La retransmisión de radios acepta solo direcciones `http` y `https`.

### Interfaz
- Política de seguridad de contenido (CSP) en la app web (`public/_headers`) y en la de escritorio
  (la envía el servidor local): solo se ejecuta el código propio de la app, sin `eval`, sin
  complementos y sin marcos de otros sitios.
- Todo texto ajeno (etiquetas, nombres de archivos y emisoras, documentos) se escapa antes de
  mostrarse, con `esc()` o `renderMarkdown()`, y no se usa `eval` ni `new Function`.
- La app de escritorio solo concede a la ventana los permisos de Tauri que usa
  (`src-tauri/capabilities/default.json`): elegir archivos, controlar su propia ventana y los
  comandos propios de la app (leer carpetas autorizadas). No tiene acceso general al sistema de
  archivos ni puede ejecutar programas. Esos permisos solo valen para la interfaz servida desde
  `http://127.0.0.1`, que es el servidor de la propia app.

### Android
- Permisos mínimos: leer audio, internet, reproducir en segundo plano.
- La copia de seguridad de Android puede incluir los ajustes y las radios de la app (no hay datos
  sensibles); los archivos de música no se copian.

### Dependencias y compilación
- En cada envío, GitHub ejecuta `npm audit` (falla con vulnerabilidades altas o críticas) y
  `cargo audit` contra la base de RustSec.
- Versiones fijadas con `package-lock.json` y `Cargo.lock`; la compilación usa `npm ci` y
  `--locked`.
- Las licencias de terceros se verifican en cada compilación (THIRD_PARTY_NOTICES.md).

## Limitaciones conocidas

- **Firma de código:** los instaladores no están firmados con un certificado comercial. Windows
  muestra SmartScreen y macOS pide abrir con clic derecho la primera vez. El APK de Android está
  firmado con una clave de desarrollo. Para distribuir públicamente conviene firmar (Apple
  Developer ID y notarización, certificado de firma de código de Windows, clave propia de Android).
- **Sin actualizaciones automáticas:** hay que instalar las versiones nuevas a mano.
- Las radios por `http` viajan sin cifrar, como en cualquier reproductor.
