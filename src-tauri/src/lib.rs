//! VirtualNamp de escritorio (Mac y Linux).
//!
//! La interfaz es la misma app web. Este lado nativo agrega lo que el navegador no puede hacer:
//! - Leer las carpetas de música del computador (sin copiarlas).
//! - Un servidor local (solo 127.0.0.1, con una clave aleatoria por sesión) que entrega los MP3 con
//!   soporte de saltos (Range) y retransmite las emisoras de radio. Así todas las emisoras suenan,
//!   incluidas las que solo usan http:// o no permiten CORS, y el ecualizador funciona con todas.

use std::collections::HashSet;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};

use serde::Serialize;
use tauri::Manager;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const AUDIO_EXT: &[&str] = &["mp3", "m4a", "aac", "ogg", "oga", "opus", "flac", "wav", "weba", "webm"];
const MAX_DEPTH: usize = 16;
const MAX_FILES: usize = 100_000;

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

/// Carpeta "Música" del usuario (~/Music en Mac, XDG_MUSIC_DIR en Linux), si existe.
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
        if let Ok(c) = Path::new(&p).canonicalize() {
            roots.insert(c);
        }
    }
}

/// Lista los archivos de audio de una carpeta (y subcarpetas) y la autoriza.
#[tauri::command]
async fn scan_dir(path: String, state: tauri::State<'_, AppState>) -> Result<Vec<FileEntry>, String> {
    let root = Path::new(&path)
        .canonicalize()
        .map_err(|_| format!("No se encontró la carpeta «{path}»"))?;
    if !root.is_dir() {
        return Err(format!("«{path}» no es una carpeta"));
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
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(FileEntry { path: format!("{prefix}{name}"), size: meta.len(), mtime });
        }
    }
}

fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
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
        Some("weba") | Some("webm") => "audio/webm",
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

fn start_server(roots: Roots, token: String) -> std::io::Result<u16> {
    let server = Server::http("127.0.0.1:0").map_err(|e| std::io::Error::other(e.to_string()))?;
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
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
            std::thread::spawn(move || handle(req, &roots, &token, &agent));
        }
    });
    Ok(port)
}

fn handle(req: Request, roots: &Roots, token: &str, agent: &ureq::Agent) {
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
    if q("t").as_deref() != Some(token) {
        let _ = req.respond(text(403, "Sin permiso"));
        return;
    }
    let resp = match url.path() {
        "/file" => serve_file(&req, q("p"), roots),
        "/radio" => serve_radio(q("u"), agent),
        _ => text(404, "No existe"),
    };
    let _ = req.respond(resp);
}

fn serve_file(req: &Request, p: Option<String>, roots: &Roots) -> Response<Body> {
    let Some(p) = p else { return text(400, "Falta la ruta") };
    let Ok(path) = Path::new(&p).canonicalize() else { return text(404, "No se encontró el archivo") };
    let allowed = is_audio(&path) && roots.lock().unwrap().iter().any(|r| path.starts_with(r));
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

fn serve_radio(u: Option<String>, agent: &ureq::Agent) -> Response<Body> {
    let Some(u) = u else { return text(400, "Falta la dirección") };
    let Ok(target) = tauri::Url::parse(&u) else { return text(400, "Dirección inválida") };
    if !matches!(target.scheme(), "http" | "https") {
        return text(400, "Solo se aceptan direcciones http y https");
    }
    let res = match agent.get(target.as_str()).header("Icy-MetaData", "0").header("Accept", "*/*").call() {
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
    let body: Body = Box::new(res.into_body().into_reader());
    let mut r = Response::new(StatusCode(200), vec![], body, len, None);
    r.add_header(header("Content-Type", &ctype));
    cors(r)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let roots: Roots = Arc::new(Mutex::new(HashSet::new()));
    let token = random_token();
    let port = start_server(roots.clone(), token.clone()).expect("no se pudo iniciar el servidor local");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { port, token, roots })
        .invoke_handler(tauri::generate_handler![server_info, music_dir, allow_roots, scan_dir])
        .run(tauri::generate_context!())
        .expect("no se pudo abrir VirtualNamp");
}

#[cfg(test)]
mod tests {
    use super::parse_range;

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
}
