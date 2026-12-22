//! VirtualNamp de escritorio (Mac y Linux).
//!
//! La interfaz es la misma app web. Este lado nativo agrega lo que el navegador no puede hacer:
//! - Leer las carpetas y archivos de música del computador (sin copiarlos).
//! - Un servidor local (solo 127.0.0.1) que entrega la propia interfaz, los archivos de audio (con
//!   soporte de saltos, Range) y retransmite las emisoras de radio. Archivos y radios exigen una
//!   clave aleatoria por sesión.
//!
//! La ventana carga la interfaz desde ese mismo servidor (http://127.0.0.1:puerto) y no desde
//! tauri://: así el WebKit de los Mac antiguos no bloquea las canciones como "contenido mixto", y
//! todas las emisoras suenan (también las http:// y las que no permiten CORS), con ecualizador.

use std::collections::HashSet;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};

use serde::Serialize;
use tauri::webview::Color;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, Wry};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const AUDIO_EXT: &[&str] = &[
    "mp3", "m4a", "aac", "ogg", "oga", "opus", "flac", "wav", "weba", "webm", "mp4", "m4v", "mov", "mkv", "ogv",
];
const MAX_DEPTH: usize = 16;
const MAX_FILES: usize = 100_000;
/// Puerto fijo: el navegador interno guarda los datos (biblioteca, radios, ajustes) por origen,
/// así que debe ser el mismo cada vez. Si está ocupado se prueban los siguientes.
const PREFERRED_PORT: u16 = 47913;

type Roots = Arc<Mutex<HashSet<PathBuf>>>;
type Body = Box<dyn Read + Send>;

struct AppState {
    port: u16,
    token: String,
    roots: Roots,
}

#[derive(Serialize)]
struct ServerInfo {
    port: u16,
    token: String,
}

#[derive(Serialize)]
struct PickedFile {
    /// Ruta absoluta.
    path: String,
    size: u64,
    mtime: u64,
}

#[derive(Serialize)]
struct FileEntry {
    /// Ruta relativa a la carpeta elegida, con "/" como separador.
    path: String,
    size: u64,
    /// Milisegundos desde 1970.
    mtime: u64,
}

#[tauri::command]
fn server_info(state: tauri::State<'_, AppState>) -> ServerInfo {
    ServerInfo { port: state.port, token: state.token.clone() }
}

/// Carpeta "Música" del usuario (~/Music en Mac, XDG_MUSIC_DIR en Linux, Música en Windows), si existe.
#[tauri::command]
fn music_dir(app: tauri::AppHandle) -> Option<String> {
    let dir = app.path().audio_dir().ok()?;
    dir.is_dir().then(|| dir.to_string_lossy().into_owned())
}

/// Autoriza carpetas ya conocidas para que el servidor local pueda entregar sus canciones.
#[tauri::command]
fn allow_roots(paths: Vec<String>, state: tauri::State<'_, AppState>) {
    let mut roots = state.roots.lock().unwrap();
    for p in paths {
        if let Ok(c) = canonical(Path::new(&p)) {
            roots.insert(c);
        }
    }
}

/// Datos de archivos sueltos elegidos con el selector (y los autoriza para reproducirlos).
#[tauri::command]
fn stat_files(paths: Vec<String>, state: tauri::State<'_, AppState>) -> Vec<PickedFile> {
    let mut roots = state.roots.lock().unwrap();
    let mut out = Vec::new();
    for p in paths {
        let Ok(c) = canonical(Path::new(&p)) else { continue };
        let Ok(meta) = c.metadata() else { continue };
        if !meta.is_file() || !is_audio(&c) {
            continue;
        }
        roots.insert(c.clone());
        out.push(PickedFile { path: c.to_string_lossy().into_owned(), size: meta.len(), mtime: mtime_ms(&meta) });
    }
    out
}

/// Ruta real y absoluta. En Windows sin el prefijo `\\?\` que agrega el sistema, para que se
/// compare y se muestre igual que la que eligió la persona.
fn canonical(p: &Path) -> std::io::Result<PathBuf> {
    dunce::canonicalize(p)
}

fn mtime_ms(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Lista los archivos de audio de una carpeta (y subcarpetas) y la autoriza.
#[tauri::command]
async fn scan_dir(path: String, state: tauri::State<'_, AppState>) -> Result<Vec<FileEntry>, String> {
    let root = canonical(Path::new(&path))
        .map_err(|_| format!("No se encontró la carpeta «{path}»"))?;
    if !root.is_dir() {
        return Err(format!("«{path}» no es una carpeta"));
    }
    if let Err(e) = std::fs::read_dir(&root) {
        return Err(if e.kind() == std::io::ErrorKind::PermissionDenied {
            format!(
                "El sistema no deja leer «{path}». En Mac: Ajustes del Sistema → Privacidad y seguridad → \
                 Archivos y carpetas (o Acceso total al disco) → activa VirtualNamp. En Windows: \
                 Configuración → Privacidad y seguridad → Seguridad de Windows → Acceso controlado a carpetas"
            )
        } else {
            format!("No se pudo leer «{path}»: {e}")
        });
    }
    state.roots.lock().unwrap().insert(root.clone());
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        walk(&root, "", 0, &mut out);
        out
    })
    .await
    .map_err(|e| e.to_string())
}

fn walk(dir: &Path, prefix: &str, depth: usize, out: &mut Vec<FileEntry>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        // metadata() sigue enlaces simbólicos; si apunta a algo ilegible se omite.
        let Ok(meta) = entry.path().metadata() else { continue };
        if meta.is_dir() {
            walk(&entry.path(), &format!("{prefix}{name}/"), depth + 1, out);
        } else if meta.is_file() && is_audio(&entry.path()) {
            out.push(FileEntry { path: format!("{prefix}{name}"), size: meta.len(), mtime: mtime_ms(&meta) });
        }
    }
}

fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Letras junto a la canción: "Canción.lrc" o "Canción.txt".
fn is_lyrics(p: &Path) -> bool {
    matches!(p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("lrc") | Some("txt"))
}

/// Una letra se entrega si está en una carpeta autorizada o si tiene el mismo nombre que un
/// archivo suelto autorizado (en la misma carpeta). Nunca más de 1 MB.
fn lyrics_allowed<'a>(path: &Path, roots: impl IntoIterator<Item = &'a PathBuf>) -> bool {
    if std::fs::metadata(path).map(|m| m.len() > 1024 * 1024).unwrap_or(true) {
        return false;
    }
    roots.into_iter().any(|r| {
        path.starts_with(r) || (is_audio(r) && r.parent() == path.parent() && r.file_stem() == path.file_stem())
    })
}

fn mime_for(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("mp3") => "audio/mpeg",
        Some("m4a") => "audio/mp4",
        Some("aac") => "audio/aac",
        Some("ogg") | Some("oga") => "audio/ogg",
        Some("opus") => "audio/ogg; codecs=opus",
        Some("flac") => "audio/flac",
        Some("wav") => "audio/wav",
        Some("weba") => "audio/webm",
        Some("webm") => "video/webm",
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("mov") => "video/quicktime",
        Some("mkv") => "video/x-matroska",
        Some("ogv") => "video/ogg",
        Some("lrc") | Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

// ---------------------------------------------------------------------------
// Servidor local
// ---------------------------------------------------------------------------

fn random_token() -> String {
    let mut b = [0u8; 24];
    getrandom::fill(&mut b).expect("sin fuente de números aleatorios");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("cabecera válida")
}

fn cors(mut r: Response<Body>) -> Response<Body> {
    r.add_header(header("Access-Control-Allow-Origin", "*"));
    r.add_header(header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length, Content-Type"));
    r.add_header(header("Cache-Control", "no-store"));
    r
}

fn text(code: u16, msg: &str) -> Response<Body> {
    let body = msg.as_bytes().to_vec();
    let len = body.len();
    let mut r = Response::new(StatusCode(code), vec![], Box::new(std::io::Cursor::new(body)) as Body, Some(len), None);
    r.add_header(header("Content-Type", "text/plain; charset=utf-8"));
    cors(r)
}

fn bind() -> std::io::Result<Server> {
    for port in PREFERRED_PORT..PREFERRED_PORT + 10 {
        if let Ok(s) = Server::http(("127.0.0.1", port)) {
            return Ok(s);
        }
    }
    Server::http("127.0.0.1:0").map_err(|e| std::io::Error::other(e.to_string()))
}

fn start_server(app: AppHandle, roots: Roots, token: String) -> std::io::Result<u16> {
    let server = bind()?;
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    // Proveedor de cifrado para las radios https (se instala una sola vez). Se usa "ring" porque
    // compila en Windows sin herramientas extra; le faltan los algoritmos post-cuánticos, que no
    // hacen falta para escuchar radios.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(10)))
        .timeout_per_read(Some(Duration::from_secs(30)))
        .http_status_as_error(false)
        .max_redirects(8)
        .user_agent(concat!("VirtualNamp/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    std::thread::spawn(move || {
        for req in server.incoming_requests() {
            let roots = roots.clone();
            let token = token.clone();
            let agent = agent.clone();
            let app = app.clone();
            std::thread::spawn(move || handle(req, &app, &roots, &token, &agent, port));
        }
    });
    Ok(port)
}

/// Solo se atienden peticiones dirigidas a este equipo por su nombre local. Así una página de
/// internet que haga apuntar su propio dominio a 127.0.0.1 ("DNS rebinding") no puede usar el
/// servidor aunque llegue a él.
fn host_ok(host: Option<&str>, port: u16) -> bool {
    let Some(h) = host else { return false };
    let h = h.trim().to_ascii_lowercase();
    ["127.0.0.1", "localhost", "[::1]"].iter().any(|n| h == *n || h == format!("{n}:{port}"))
}

/// Compara la clave sin delatar por el tiempo cuántos caracteres coinciden.
fn same_token(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn handle(req: Request, app: &AppHandle, roots: &Roots, token: &str, agent: &ureq::Agent, port: u16) {
    let host = req.headers().iter().find(|h| h.field.equiv("Host")).map(|h| h.value.as_str().to_string());
    if !host_ok(host.as_deref(), port) {
        let _ = req.respond(text(421, "Petición no dirigida a este equipo"));
        return;
    }
    if *req.method() == Method::Options {
        let mut r = text(204, "");
        r.add_header(header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS"));
        r.add_header(header("Access-Control-Allow-Headers", "Range"));
        r.add_header(header("Access-Control-Max-Age", "86400"));
        let _ = req.respond(r);
        return;
    }
    let Ok(url) = tauri::Url::parse(&format!("http://127.0.0.1{}", req.url())) else {
        let _ = req.respond(text(400, "URL inválida"));
        return;
    };
    let q = |k: &str| url.query_pairs().find(|(n, _)| n == k).map(|(_, v)| v.into_owned());
    let path = url.path();
    // Vuelta del inicio de sesión de Spotify (desde el navegador, que no conoce la clave del
    // servidor): solo se pasa el código a la interfaz, que comprueba que lo pidió ella (state).
    if path == "/spotify-callback" {
        let payload = SpotifyCallback { code: q("code"), state: q("state"), error: q("error") };
        let _ = app.emit("spotify-code", payload);
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_focus();
        }
        let mut r = Response::from_string(SPOTIFY_DONE).with_status_code(200);
        r.add_header(header("Content-Type", "text/html; charset=utf-8"));
        r.add_header(header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'"));
        let _ = req.respond(r.boxed());
        return;
    }
    if path != "/file" && path != "/radio" {
        let _ = req.respond(serve_asset(app, path));
        return;
    }
    if !q("t").is_some_and(|t| same_token(&t, token)) {
        let _ = req.respond(text(403, "Sin permiso"));
        return;
    }
    let resp = if path == "/file" { serve_file(&req, q("p"), roots) } else { serve_radio(&req, q("u"), agent) };
    let _ = req.respond(resp);
}

#[derive(Clone, serde::Serialize)]
struct SpotifyCallback {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

const SPOTIFY_DONE: &str = "<!doctype html><meta charset=utf-8><title>VirtualNamp</title>\
<body style=\"font:16px system-ui;background:#1c1c28;color:#00e600;display:grid;place-items:center;height:90vh\">\
<div style=\"text-align:center\"><h2>Listo</h2><p>Ya puedes cerrar esta pestaña y volver a VirtualNamp.</p></div>";

/// Abre una página en el navegador del sistema (solo https: inicio de sesión de Spotify, guías).
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let u = tauri::Url::parse(&url).map_err(|_| "Dirección inválida".to_string())?;
    if u.scheme() != "https" {
        return Err("Solo se abren direcciones https".into());
    }
    tauri_plugin_opener::open_url(u.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/// Archivos de la interfaz (index.html, JS, CSS, iconos), incluidos dentro del programa.
fn serve_asset(app: &AppHandle, path: &str) -> Response<Body> {
    let Some(asset) = app.asset_resolver().get(path.to_string()) else { return text(404, "No existe") };
    let mime = asset.mime_type().to_string();
    let bytes = asset.bytes().to_vec();
    let len = bytes.len();
    let mut r = Response::new(StatusCode(200), vec![], Box::new(std::io::Cursor::new(bytes)) as Body, Some(len), None);
    r.add_header(header("Content-Type", &mime));
    r.add_header(header("Cache-Control", "no-cache"));
    r.add_header(header("X-Content-Type-Options", "nosniff"));
    if mime.starts_with("text/html") {
        r.add_header(header("Content-Security-Policy", DESKTOP_CSP));
        r.add_header(header("Referrer-Policy", "no-referrer"));
    }
    r
}

/// Qué puede cargar la interfaz: solo su propio código; imágenes, audio y video de cualquier
/// emisora; conexiones al directorio de radios y al puente con la app (`ipc:` en Mac y Linux,
/// `http://ipc.localhost` en Windows). Nada de complementos ni de marcos de otros sitios.
const DESKTOP_CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
    img-src 'self' data: blob: https: http:; media-src 'self' data: blob: https: http:; font-src 'self'; \
    connect-src 'self' ipc: http://ipc.localhost https: http:; worker-src 'self'; manifest-src 'self'; \
    frame-src https://www.youtube-nocookie.com https://www.youtube.com https://w.soundcloud.com; \
    object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

fn serve_file(req: &Request, p: Option<String>, roots: &Roots) -> Response<Body> {
    let Some(p) = p else { return text(400, "Falta la ruta") };
    let Ok(path) = canonical(Path::new(&p)) else { return text(404, "No se encontró el archivo") };
    let allowed = {
        let roots = roots.lock().unwrap();
        (is_audio(&path) && roots.iter().any(|r| path.starts_with(r))) || (is_lyrics(&path) && lyrics_allowed(&path, roots.iter()))
    };
    if !allowed {
        return text(403, "Archivo fuera de tus carpetas de música");
    }
    let Ok(mut f) = File::open(&path) else { return text(404, "No se pudo abrir el archivo") };
    let size = f.metadata().map(|m| m.len()).unwrap_or(0);
    let range = req
        .headers()
        .iter()
        .find(|h| h.field.equiv("Range"))
        .and_then(|h| parse_range(h.value.as_str(), size));

    let head = *req.method() == Method::Head;
    let (code, start, len) = match range {
        Some(Ok((s, e))) => (206, s, e - s + 1),
        Some(Err(())) => {
            let mut r = text(416, "Rango inválido");
            r.add_header(header("Content-Range", &format!("bytes */{size}")));
            return r;
        }
        None => (200, 0, size),
    };
    if f.seek(SeekFrom::Start(start)).is_err() {
        return text(500, "No se pudo leer el archivo");
    }
    let body: Body = if head { Box::new(std::io::empty()) } else { Box::new(f.take(len)) };
    let mut r = Response::new(StatusCode(code), vec![], body, Some(len as usize), None);
    r.add_header(header("Content-Type", mime_for(&path)));
    r.add_header(header("Accept-Ranges", "bytes"));
    if code == 206 {
        r.add_header(header("Content-Range", &format!("bytes {}-{}/{}", start, start + len - 1, size)));
    }
    cors(r)
}

/// "bytes=a-b", "bytes=a-" o "bytes=-n" (solo un rango). None = sin rango válido que aplicar.
fn parse_range(v: &str, size: u64) -> Option<Result<(u64, u64), ()>> {
    let spec = v.trim().strip_prefix("bytes=")?;
    if spec.contains(',') {
        return None;
    }
    let (a, b) = spec.split_once('-')?;
    let (a, b) = (a.trim(), b.trim());
    if size == 0 {
        return Some(Err(()));
    }
    let (s, e) = if a.is_empty() {
        let n: u64 = b.parse().ok()?;
        if n == 0 {
            return Some(Err(()));
        }
        (size.saturating_sub(n), size - 1)
    } else {
        let s: u64 = a.parse().ok()?;
        let e: u64 = if b.is_empty() { size - 1 } else { b.parse::<u64>().ok()?.min(size - 1) };
        (s, e)
    };
    if s > e || s >= size {
        return Some(Err(()));
    }
    Some(Ok((s, e)))
}

/// Retransmite una radio, o un episodio de podcast (con rangos, para poder adelantar).
fn serve_radio(req: &Request, u: Option<String>, agent: &ureq::Agent) -> Response<Body> {
    let Some(u) = u else { return text(400, "Falta la dirección") };
    let Ok(target) = tauri::Url::parse(&u) else { return text(400, "Dirección inválida") };
    if !matches!(target.scheme(), "http" | "https") {
        return text(400, "Solo se aceptan direcciones http y https");
    }
    let mut get = agent.get(target.as_str()).header("Icy-MetaData", "0").header("Accept", "*/*");
    let range = req.headers().iter().find(|h| h.field.equiv("Range")).map(|h| h.value.as_str().to_string());
    if let Some(r) = range.as_deref().filter(|r| r.starts_with("bytes=") && r.len() < 64) {
        get = get.header("Range", r);
    }
    let res = match get.call() {
        Ok(r) => r,
        Err(e) => return text(502, &format!("No se pudo conectar con la emisora: {e}")),
    };
    let status = res.status().as_u16();
    if status >= 400 {
        return text(502, &format!("La emisora respondió con error {status}"));
    }
    let ctype = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("audio/mpeg")
        .to_string();
    let len = res
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<usize>().ok());
    let hdr = |k: &str| res.headers().get(k).and_then(|v| v.to_str().ok()).map(str::to_string);
    let content_range = hdr("content-range").filter(|_| status == 206);
    let ranges = hdr("accept-ranges").filter(|v| v.contains("bytes"));
    let body: Body = Box::new(res.into_body().into_reader());
    let mut r = Response::new(StatusCode(if content_range.is_some() { 206 } else { 200 }), vec![], body, len, None);
    r.add_header(header("Content-Type", &ctype));
    if let Some(cr) = content_range {
        r.add_header(header("Content-Range", &cr));
    }
    if ranges.is_some() || status == 206 {
        r.add_header(header("Accept-Ranges", "bytes"));
    }
    cors(r)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Línea de "sonando ahora" del menú de la barra de menú / bandeja (para cambiarle el texto).
struct TrayState(Mutex<Option<MenuItem<Wry>>>);

/// Actualiza el menú de la barra de menú con la canción actual.
#[tauri::command]
fn tray_now(app: AppHandle, text: String) {
    let text: String = text.chars().take(80).collect();
    let label = if text.is_empty() { "VirtualNamp".to_string() } else { text };
    if let Some(item) = app.state::<TrayState>().0.lock().unwrap().as_ref() {
        let _ = item.set_text(&label);
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(&label));
    }
}

// ---------------------------------------------------------------------------
// Teclas globales: funcionan aunque la app esté minimizada o detrás de otras ventanas.
// ---------------------------------------------------------------------------

use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Teclas multimedia del teclado y Ctrl+Alt+flechas/espacio, con la acción que mandan a la interfaz.
fn hotkeys() -> Vec<(Shortcut, &'static str)> {
    let ca = Some(Modifiers::CONTROL | Modifiers::ALT);
    vec![
        (Shortcut::new(None, Code::MediaPlayPause), "toggle"),
        (Shortcut::new(None, Code::MediaTrackNext), "next"),
        (Shortcut::new(None, Code::MediaTrackPrevious), "prev"),
        (Shortcut::new(None, Code::MediaStop), "stop"),
        (Shortcut::new(ca, Code::Space), "toggle"),
        (Shortcut::new(ca, Code::ArrowRight), "next"),
        (Shortcut::new(ca, Code::ArrowLeft), "prev"),
        (Shortcut::new(ca, Code::ArrowUp), "volup"),
        (Shortcut::new(ca, Code::ArrowDown), "voldown"),
    ]
}

fn hotkey_action(s: &Shortcut) -> Option<&'static str> {
    hotkeys().into_iter().find(|(k, _)| k.id() == s.id()).map(|(_, a)| a)
}

/// Activa o desactiva las teclas globales. Devuelve cuántas quedaron activas (otra app puede
/// tener alguna ocupada; esas se omiten).
#[tauri::command]
fn global_keys(app: AppHandle, on: bool) -> usize {
    let gs = app.global_shortcut();
    let mut n = 0;
    for (k, _) in hotkeys() {
        if on {
            if gs.is_registered(k) || gs.register(k).is_ok() {
                n += 1;
            }
        } else {
            let _ = gs.unregister(k);
        }
    }
    n
}

/// En Linux el ícono de bandeja necesita libappindicator; sin ella, se omite (no se cae la app).
fn tray_supported() -> bool {
    if !cfg!(target_os = "linux") {
        return true;
    }
    let names = ["libayatana-appindicator3.so.1", "libappindicator3.so.1"];
    let dirs = ["/usr/lib", "/usr/lib64", "/usr/lib/x86_64-linux-gnu", "/usr/lib/aarch64-linux-gnu", "/usr/local/lib"];
    std::env::var("APPDIR").is_ok()
        || dirs.iter().any(|d| names.iter().any(|n| Path::new(d).join(n).exists()))
}

/// Ícono en la barra de menú (Mac) o en la bandeja (Linux) con los controles básicos.
fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let h = app.handle();
    let now = MenuItem::with_id(h, "now", "VirtualNamp", false, None::<&str>)?;
    let items = [
        MenuItem::with_id(h, "toggle", "Reproducir / Pausa", true, None::<&str>)?,
        MenuItem::with_id(h, "prev", "Anterior", true, None::<&str>)?,
        MenuItem::with_id(h, "next", "Siguiente", true, None::<&str>)?,
        MenuItem::with_id(h, "stop", "Detener", true, None::<&str>)?,
    ];
    let show = MenuItem::with_id(h, "show", "Mostrar VirtualNamp", true, None::<&str>)?;
    let quit = MenuItem::with_id(h, "quit", "Salir", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(h)?;
    let sep2 = PredefinedMenuItem::separator(h)?;
    let menu = Menu::with_items(h, &[&now, &sep1, &items[0], &items[1], &items[2], &items[3], &sep2, &show, &quit])?;
    TrayIconBuilder::with_id("main")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("VirtualNamp")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.unminimize();
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "quit" => app.exit(0),
            id => {
                let _ = app.emit("tray", id.to_string());
            }
        })
        .build(app)?;
    *app.state::<TrayState>().0.lock().unwrap() = Some(now);
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        if let Some(a) = hotkey_action(shortcut) {
                            let _ = app.emit("tray", a.to_string());
                        }
                    }
                })
                .build(),
        )
        .manage(TrayState(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![server_info, music_dir, allow_roots, scan_dir, stat_files, tray_now, global_keys, open_external])
        .setup(|app| {
            let roots: Roots = Arc::new(Mutex::new(HashSet::new()));
            let token = random_token();
            let port = start_server(app.handle().clone(), roots.clone(), token.clone())?;
            app.manage(AppState { port, token, roots });
            let url = format!("http://127.0.0.1:{port}/").parse()?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("VirtualNamp")
                // Sin marco del sistema: la piel hace de ventana (barras para arrastrar, botones
                // propios). La interfaz ajusta el tamaño al mostrar u ocultar la lista.
                .decorations(false)
                .shadow(true)
                .inner_size(470.0, 820.0)
                .min_inner_size(300.0, 20.0)
                .background_color(Color(13, 15, 20, 255))
                .disable_drag_drop_handler()
                .build()?;
            if tray_supported() {
                if let Err(e) = build_tray(app) {
                    eprintln!("sin ícono en la barra de menú: {e}");
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir VirtualNamp");
}

#[cfg(test)]
mod tests {
    use super::{canonical, host_ok, is_audio, lyrics_allowed, mime_for, parse_range, same_token};
    use std::path::Path;

    #[test]
    fn audio_and_video_types() {
        assert!(is_audio(Path::new("Canción.MP3")));
        assert!(is_audio(Path::new("clip.mov")));
        assert!(!is_audio(Path::new("notas.txt")));
        assert!(!is_audio(Path::new("sin_extension")));
        assert_eq!(mime_for(Path::new("a.mp4")), "video/mp4");
        assert_eq!(mime_for(Path::new("a.FLAC")), "audio/flac");
    }

    /// Una carpeta autorizada cubre sus archivos, también por rutas con "..", pero no los de al lado.
    #[test]
    fn allowed_roots() {
        let base = std::env::temp_dir().join(format!("virtualnamp-test-{}", std::process::id()));
        let music = base.join("Música");
        let other = base.join("Otra");
        std::fs::create_dir_all(music.join("Disco")).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(music.join("Disco").join("a.mp3"), b"x").unwrap();
        std::fs::write(other.join("b.mp3"), b"x").unwrap();
        let root = canonical(&music).unwrap();
        let inside = canonical(&music.join("Disco").join("a.mp3")).unwrap();
        let sneaky = canonical(&music.join("..").join("Otra").join("b.mp3")).unwrap();
        assert!(inside.starts_with(&root));
        assert!(!sneaky.starts_with(&root));
        // Sin el prefijo \\?\ de Windows: se muestra y compara como la ruta normal.
        assert!(!root.to_string_lossy().starts_with(r"\\?\"));
        std::fs::remove_dir_all(&base).unwrap();
    }

    /// Conecta por https con el cifrado de "ring" (necesita internet: `cargo test -- --ignored`).
    #[test]
    #[ignore]
    fn https_with_ring() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        // Con un proxy que reemplaza los certificados (SSL_CERT_FILE), se confía en los suyos;
        // si no, en los certificados raíz incluidos, igual que la app.
        let mut cfg = ureq::Agent::config_builder().http_status_as_error(false);
        if let Some(pem) = std::env::var("SSL_CERT_FILE").ok().and_then(|f| std::fs::read(f).ok()) {
            let certs: Vec<_> = ureq::tls::parse_pem(&pem)
                .filter_map(|i| match i {
                    Ok(ureq::tls::PemItem::Certificate(c)) => Some(c.to_owned()),
                    _ => None,
                })
                .collect();
            let tls = ureq::tls::TlsConfig::builder().root_certs(ureq::tls::RootCerts::new_with_certs(&certs)).build();
            cfg = cfg.tls_config(tls);
        }
        let agent: ureq::Agent = cfg.build().into();
        let res = agent.get("https://pypi.org/simple/").call().expect("conexión https");
        assert!(res.status().as_u16() < 500);
    }

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-9", 100), Some(Ok((0, 9))));
        assert_eq!(parse_range("bytes=90-", 100), Some(Ok((90, 99))));
        assert_eq!(parse_range("bytes=-10", 100), Some(Ok((90, 99))));
        assert_eq!(parse_range("bytes=50-500", 100), Some(Ok((50, 99))));
        assert_eq!(parse_range("bytes=100-", 100), Some(Err(())));
        assert_eq!(parse_range("bytes=0-1,5-6", 100), None);
        assert_eq!(parse_range("items=0-1", 100), None);
    }

    #[test]
    fn local_server_guards() {
        assert!(host_ok(Some("127.0.0.1:47913"), 47913));
        assert!(host_ok(Some("localhost:47913"), 47913));
        assert!(host_ok(Some("127.0.0.1"), 47913));
        assert!(!host_ok(Some("evil.example:47913"), 47913));
        assert!(!host_ok(Some("127.0.0.1:8080"), 47913));
        assert!(!host_ok(None, 47913));
        assert!(same_token("abc123", "abc123"));
        assert!(!same_token("abc123", "abc124"));
        assert!(!same_token("abc", "abc123"));
    }

    #[test]
    fn lyrics_next_to_songs() {
        let dir = std::env::temp_dir().join(format!("vn-lrc-{}", std::process::id()));
        let sub = dir.join("album");
        std::fs::create_dir_all(&sub).unwrap();
        let song = canonical(&sub).unwrap().join("Tema.mp3");
        std::fs::write(&song, b"x").unwrap();
        let lrc = song.with_extension("lrc");
        std::fs::write(&lrc, b"[00:01.00]Hola").unwrap();
        let other = song.with_file_name("Otro.lrc");
        std::fs::write(&other, b"x").unwrap();
        let folder = canonical(&dir).unwrap();
        // Carpeta autorizada: cualquier letra dentro.
        assert!(lyrics_allowed(&lrc, [&folder]));
        // Archivo suelto: solo la letra con su mismo nombre.
        assert!(lyrics_allowed(&lrc, [&song]));
        assert!(!lyrics_allowed(&other, [&song]));
        // Fuera de lo autorizado, no.
        assert!(!lyrics_allowed(&lrc, [&std::env::temp_dir().join("nada")]));
        std::fs::remove_dir_all(&dir).ok();
    }
}
