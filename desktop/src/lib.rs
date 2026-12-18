//! Låtlistan Light som Mac-app: ett tunt skal runt spelets server. Inga nycklar behövs.
//!
//! 1. Fönstret visar splash.html medan en inbäddad Node startar servern (Resources/spel/dist/index.js)
//!    på port 5002, eller nästa lediga port. Servern lyssnar på hela hemnätet så att gästernas
//!    mobiler når den via QR-koden. (Låtresan använder 5001, så båda kan vara igång.)
//! 2. När servern svarar går fönstret till värdens sida, /master. Externa länkar öppnas i webbläsaren.
//! 3. Serverns utskrifter hamnar i ~/Library/Logs/Låtlistan Light.log. När appen avslutas stoppas servern.

use std::io::Write;
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);
const PORT: u16 = 5002;
const READY_TIMEOUT_SECS: u64 = 60;

pub struct ServerState {
    pub child: Mutex<Option<CommandChild>>,
}

fn show_error(app: &AppHandle, title: &str, msg: String) {
    log::error!("{}: {}", title, msg);
    logga(&format!("FEL {}: {}", title, msg));
    app.dialog().message(msg).title(title).show(|_| {});
}

fn loggfil() -> Option<PathBuf> {
    let dir = dirs::home_dir()?.join("Library").join("Logs");
    let _ = std::fs::create_dir_all(&dir);
    Some(dir.join("Låtlistan Light.log"))
}

fn logga(rad: &str) {
    if let Some(fil) = loggfil() {
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(fil) {
            let _ = writeln!(f, "{}", rad.trim_end());
        }
    }
}

/// Port 5002 om den är ledig på alla nätverkskort, annars en annan ledig port.
fn pick_free_port() -> std::io::Result<u16> {
    if let Ok(l) = TcpListener::bind(("0.0.0.0", PORT)) {
        drop(l);
        return Ok(PORT);
    }
    let l = TcpListener::bind("0.0.0.0:0")?;
    let port = l.local_addr()?.port();
    drop(l);
    Ok(port)
}

async fn wait_for_ready(port: u16) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{}/api/status?quick=1", port);
    let client = reqwest::Client::builder().timeout(Duration::from_millis(1500)).build().map_err(|e| e.to_string())?;
    let deadline = std::time::Instant::now() + Duration::from_secs(READY_TIMEOUT_SECS);
    while std::time::Instant::now() < deadline {
        if let Ok(r) = client.get(&url).send().await {
            if r.status().is_success() {
                return Ok(());
            }
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    Err(format!("Servern svarade inte inom {} sekunder. Se ~/Library/Logs/Låtlistan Light.log.", READY_TIMEOUT_SECS))
}

fn spawn_server(app: &AppHandle) -> Result<(CommandChild, u16), String> {
    let res = app.path().resource_dir().map_err(|e| format!("Resurskatalog saknas: {}", e))?;
    let server_dir = res.join("spel");
    // Node ligger i en egen liten app så att den inte syns i Dock
    let node = res.join("node.app").join("Contents").join("MacOS").join("node");
    for (vad, p) in [("Servern", server_dir.join("dist").join("index.js")), ("Node", node.clone())] {
        if !p.exists() {
            return Err(format!("{} saknas på {}. Bygget är ofullständigt.", vad, p.display()));
        }
    }
    let port = pick_free_port().map_err(|e| format!("Kunde inte hitta en ledig port: {}", e))?;

    let cmd = app
        .shell()
        .command(node.to_string_lossy().to_string())
        .args(["dist/index.js"])
        .current_dir(&server_dir)
        .env("NODE_ENV", "production")
        .env("PORT", port.to_string());
    logga(&format!("--- Startar servern på port {} ---", port));

    let (mut rx, child) = cmd.spawn().map_err(|e| format!("Kunde inte starta servern: {}", e))?;
    let app_for_events = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => logga(&String::from_utf8_lossy(&line)),
                CommandEvent::Terminated(payload) => {
                    if !SHUTTING_DOWN.load(Ordering::SeqCst) {
                        show_error(&app_for_events, "Låtlistan Light stannade", format!(
                            "Spelets server avslutades oväntat (kod {}). Avsluta appen och starta den igen. Pågående spel går då förlorat.",
                            payload.code.map(|c| c.to_string()).unwrap_or_else(|| "okänd".into())
                        ));
                    }
                }
                _ => {}
            }
        }
    });
    Ok((child, port))
}

fn stoppa_server(app: &AppHandle) {
    SHUTTING_DOWN.store(true, Ordering::SeqCst);
    if let Some(state) = app.try_state::<Arc<ServerState>>() {
        let mut guard = state.child.lock().unwrap();
        if let Some(child) = guard.take() {
            let _ = child.kill();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let state = Arc::new(ServerState { child: Mutex::new(None) });

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(state.clone())
        .setup(move |app| {
            let handle = app.handle().clone();
            let state = state.clone();

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("splash.html".into()))
                .title("Låtlistan Light")
                .inner_size(1440.0, 900.0)
                .min_inner_size(960.0, 640.0)
                .on_navigation(|url| {
                    let scheme = url.scheme();
                    if matches!(scheme, "tauri" | "about" | "blob" | "data") {
                        return true;
                    }
                    let loopback = matches!(url.host_str(), Some("127.0.0.1") | Some("localhost"));
                    if loopback && (scheme == "http" || scheme == "https") {
                        return true;
                    }
                    if matches!(scheme, "http" | "https" | "mailto") {
                        let _ = open::that(url.as_str());
                    }
                    false
                })
                .on_new_window(|url, _features| {
                    if matches!(url.scheme(), "http" | "https" | "mailto") {
                        let _ = open::that(url.as_str());
                    }
                    tauri::webview::NewWindowResponse::Deny
                })
                .build();
            if let Err(e) = window {
                log::error!("Kunde inte skapa fönstret: {}", e);
            }

            tauri::async_runtime::spawn(async move {
                match spawn_server(&handle) {
                    Ok((child, port)) => {
                        *state.child.lock().unwrap() = Some(child);
                        match wait_for_ready(port).await {
                            Ok(_) => {
                                if let Some(w) = handle.get_webview_window("main") {
                                    let url = format!("http://127.0.0.1:{}/master", port);
                                    let _ = w.eval(&format!("window.location.replace({:?});", url));
                                }
                            }
                            Err(e) => show_error(&handle, "Låtlistan Light startade inte", e),
                        }
                    }
                    Err(e) => show_error(&handle, "Låtlistan Light startade inte", e),
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                stoppa_server(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("Kunde inte bygga appen");

    app.run(|handle, event| {
        if let RunEvent::ExitRequested { .. } | RunEvent::Exit = event {
            stoppa_server(handle);
        }
    });
}
