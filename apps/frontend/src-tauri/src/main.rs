#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]
#[cfg(target_os = "windows")]
use std::path::PathBuf;
use std::time::Duration;

use reqwest::{Client, Url};
use serde::Serialize;
use serde_json::Value;
use std::sync::Arc;
use tauri::async_runtime::Mutex;
use tauri::Manager;

mod lolmix;
#[cfg(windows)]
mod owned_process;

struct AppState {
    lcu_data: Mutex<Option<LcuData>>,
    client: Client,
}

#[derive(Serialize, Debug)]
struct LcuData {
    port: u16,
    password: String,
    username: String,
}

#[cfg(target_os = "windows")]
fn parse_lcu_lockfile(content: &str) -> Result<LcuData, String> {
    let parts: Vec<&str> = content.trim().split(':').collect();
    if parts.len() != 5 {
        return Err(format!("Expected 5 lockfile fields, found {}", parts.len()));
    }

    if parts[0] != "LeagueClient" {
        return Err(format!("Unexpected lockfile process name: {}", parts[0]));
    }

    let _pid: u32 = parts[1]
        .parse()
        .map_err(|_| "Could not parse League Client process id".to_owned())?;

    let port: u16 = parts[2]
        .parse()
        .map_err(|_| "Could not parse LCU port".to_owned())?;

    if parts[3].is_empty() {
        return Err("LCU password is empty".to_owned());
    }

    if parts[4] != "https" {
        return Err(format!("Unsupported LCU protocol: {}", parts[4]));
    }

    Ok(LcuData {
        port,
        password: parts[3].to_owned(),
        username: "riot".to_owned(),
    })
}

#[cfg(target_os = "windows")]
fn league_lockfile_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if let Ok(path) = std::env::var("DRAFTGAP_LEAGUE_LOCKFILE") {
        paths.push(PathBuf::from(path));
    }

    if let Ok(path) = std::env::var("DRAFTGAP_LEAGUE_DIR") {
        paths.push(PathBuf::from(path).join("lockfile"));
    }

    paths.push(PathBuf::from(r"C:\Riot Games\League of Legends\lockfile"));

    if let Ok(path) = std::env::var("ProgramFiles") {
        paths.push(PathBuf::from(path).join(r"Riot Games\League of Legends\lockfile"));
    }

    if let Ok(path) = std::env::var("ProgramFiles(x86)") {
        paths.push(PathBuf::from(path).join(r"Riot Games\League of Legends\lockfile"));
    }

    paths.dedup();
    paths
}

#[cfg(target_os = "windows")]
fn get_league_lcu_data() -> Result<LcuData, String> {
    let mut errors = Vec::new();

    for path in league_lockfile_paths() {
        match std::fs::read_to_string(&path) {
            Ok(content) => {
                return parse_lcu_lockfile(&content)
                    .map_err(|e| format!("Could not parse {}: {e}", path.display()));
            }
            Err(e) => errors.push(format!("{} ({e})", path.display())),
        }
    }

    Err(format!(
        "Could not read League lockfile from known paths: {}",
        errors.join(", ")
    ))
}

#[cfg(not(target_os = "windows"))]
fn get_league_lcu_data() -> Result<LcuData, String> {
    let output = std::process::Command::new("sh")
        .arg("-lc")
        .arg("ps axww -o args | grep -F 'LeagueClientUx ' | grep -v grep | head -n 1")
        .output()
        .map_err(|_| "Could not run command")?;

    let output_str = String::from_utf8_lossy(&output.stdout);

    let port_regex = "--app-port=([0-9]+)";
    let password_regex = "--remoting-auth-token=([a-zA-Z0-9_-]+)";

    let port: u16 = regex::Regex::new(port_regex)
        .expect("Could not create port regex")
        .captures(&output_str)
        .ok_or_else(|| {
            "Could not find process, powershell output: \"".to_owned() + &output_str + "\""
        })?
        .get(1)
        .ok_or_else(|| "Could not find port")?
        .as_str()
        .parse()
        .map_err(|_| "Could not parse port")?;

    let password = regex::Regex::new(password_regex)
        .expect("Could not create password regex")
        .captures(&output_str)
        .ok_or_else(|| "Could not find password")?
        .get(1)
        .ok_or_else(|| "Could not find password")?
        .as_str()
        .to_owned();

    Ok(LcuData {
        port,
        password,
        username: "riot".to_owned(),
    })
}

async fn get_lcu_response(
    state: &tauri::State<'_, AppState>,
    path: &str,
) -> Result<serde_json::Value, String> {
    let mut lcu_data_mutex = state.lcu_data.lock().await;

    if lcu_data_mutex.is_none() {
        let new_lcu_data =
            get_league_lcu_data().map_err(|e| "Could not get lcu data: ".to_owned() + &e)?;
        *lcu_data_mutex = Some(new_lcu_data);
    }
    let lcu_data = lcu_data_mutex.as_ref().unwrap();

    let res = state
        .client
        .get(format!("https://127.0.0.1:{}/{}", lcu_data.port, path))
        .basic_auth(&lcu_data.username, Some(&lcu_data.password))
        .send()
        .await;

    let res = match res {
        Ok(res) => res,
        Err(e) => {
            *lcu_data_mutex = None;
            return Err("Could not get response: ".to_owned() + &e.to_string());
        }
    };

    let status = res.status();
    let body = res
        .text()
        .await
        .map_err(|e| format!("Could not read response body: {e}"))?;

    // 404: endpoint not found
    // 403: champ-select endpoints can be forbidden when not currently in champion select
    let is_champ_select_endpoint = path.starts_with("lol-champ-select/");

    if status == reqwest::StatusCode::NOT_FOUND
        || (is_champ_select_endpoint && status == reqwest::StatusCode::FORBIDDEN)
    {
        return Ok(serde_json::Value::Null);
    }

    if status == reqwest::StatusCode::UNAUTHORIZED {
        *lcu_data_mutex = None;
        return Err("Unauthorized".to_owned());
    }

    if !status.is_success() {
        return Err(format!("LCU returned {status}: {body}"));
    }

    let json = serde_json::from_str(&body).map_err(|e| {
        format!(
            "Could not parse json: {e}; body={}",
            body.chars().take(300).collect::<String>()
        )
    })?;

    Ok(json)
}

#[tauri::command]
async fn fetch_lolalytics_page(
    state: tauri::State<'_, AppState>,
    url: String,
) -> Result<String, String> {
    let parsed = Url::parse(&url).map_err(|e| format!("Invalid Lolalytics URL: {e}"))?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("lolalytics.com")
        || !parsed.path().starts_with("/lol/")
    {
        return Err("Only https://lolalytics.com/lol/... pages can be fetched".to_owned());
    }

    let res = state
        .client
        .get(parsed)
        .header(
            "user-agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
             (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
        )
        .header(
            "accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header("accept-language", "en-US,en;q=0.9")
        .header("referer", "https://lolalytics.com/")
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Could not fetch Lolalytics page: {e}"))?;

    let status = res.status();
    let body = res
        .text()
        .await
        .map_err(|e| format!("Could not read Lolalytics response body: {e}"))?;

    if !status.is_success() {
        return Err(format!(
            "Lolalytics returned {status}: {}",
            body.chars().take(300).collect::<String>()
        ));
    }

    Ok(body)
}

#[tauri::command]
async fn get_champ_select_session(
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    get_lcu_response(&state, "lol-champ-select/v1/session").await
}

#[tauri::command]
async fn get_current_summoner(state: tauri::State<'_, AppState>) -> Result<Value, String> {
    get_lcu_response(&state, "lol-summoner/v1/current-summoner").await
}

#[tauri::command]
async fn get_grid_champions(state: tauri::State<'_, AppState>) -> Result<Value, String> {
    get_lcu_response(&state, "lol-champ-select/v1/all-grid-champions").await
}

#[tauri::command]
async fn get_pickable_champion_ids(state: tauri::State<'_, AppState>) -> Result<Value, String> {
    get_lcu_response(&state, "lol-champ-select/v1/pickable-champion-ids").await
}

#[tauri::command]
async fn ensure_lolmix_server(
    state: tauri::State<'_, Arc<lolmix::Service>>,
    host: String,
    port: u16,
) -> Result<(), String> {
    let service = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.ensure(&host, port))
        .await
        .map_err(|e| e.to_string())?
}

fn main() {
    let client = Client::builder()
        .danger_accept_invalid_certs(true)
        .build()
        .expect("Could not build client");

    let state = AppState {
        lcu_data: Mutex::new(None),
        client,
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(state)
        .setup(|app| {
            let log = app.path().app_log_dir()?.join("lolmix-server.log");
            app.manage(Arc::new(lolmix::Service::new(log)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ensure_lolmix_server,
            fetch_lolalytics_page,
            get_champ_select_session,
            get_current_summoner,
            get_grid_champions,
            get_pickable_champion_ids
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if matches!(
                event,
                tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
            ) {
                if let Some(service) = app.try_state::<Arc<lolmix::Service>>() {
                    service.stop();
                }
            }
        });
}
