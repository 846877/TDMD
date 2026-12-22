//! Raccourcis clavier globaux du multi-compte, gérés côté Rust : la fenêtre Dofus est mise au premier plan
//! au moment même où Windows signale la touche (sinon il refuse souvent le changement de fenêtre).

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(serde::Deserialize, Clone)]
pub struct Perso {
    pub pid: String,
    /// Pseudo cherché dans le titre de la fenêtre du jeu (vide : pas de changement de fenêtre).
    pub window: String,
    /// Raccourci propre à ce perso (vide : aucun).
    pub combo: String,
}

#[derive(serde::Deserialize, Clone)]
pub struct Config {
    pub persos: Vec<Perso>,
    pub next: String,
    pub prev: String,
    pub focus: bool,
}

#[derive(serde::Serialize, Clone)]
struct Fired {
    pid: String,
    ok: bool,
    focused: bool,
}

#[derive(Default)]
pub struct State {
    config: Mutex<Option<Config>>,
    current: Mutex<String>,
}

fn fire<R: Runtime>(app: &AppHandle<R>, pid: &str) {
    let st = app.state::<State>();
    let cfg = st.config.lock().unwrap().clone();
    let Some(cfg) = cfg else { return };
    let Some(p) = cfg.persos.iter().find(|p| p.pid == pid) else { return };
    let focused = cfg.focus && !p.window.trim().is_empty();
    let ok = if focused { crate::winfocus::focus_game_window(&p.window) } else { true };
    *st.current.lock().unwrap() = pid.to_string();
    let _ = app.emit("tdmd-hotkey", Fired { pid: pid.to_string(), ok, focused });
}

fn cycle<R: Runtime>(app: &AppHandle<R>, dir: i32) {
    let st = app.state::<State>();
    let cfg = st.config.lock().unwrap().clone();
    let Some(cfg) = cfg else { return };
    if cfg.persos.is_empty() {
        return;
    }
    let cur = st.current.lock().unwrap().clone();
    let n = cfg.persos.len() as i32;
    let i = cfg.persos.iter().position(|p| p.pid == cur).map(|i| i as i32).unwrap_or(-1);
    let j = ((i + dir) % n + n) % n;
    let pid = cfg.persos[j as usize].pid.clone();
    fire(app, &pid);
}

/// Remplace tous les raccourcis. Renvoie ceux qui n'ont pas pu être pris (déjà utilisés ailleurs, touche inconnue).
#[tauri::command]
pub fn set_hotkeys<R: Runtime>(app: AppHandle<R>, config: Config, current: String) -> Vec<String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let st = app.state::<State>();
    *st.config.lock().unwrap() = Some(config.clone());
    *st.current.lock().unwrap() = current;
    let mut failed = Vec::new();
    let mut reg = |combo: &str, action: Box<dyn Fn(&AppHandle<R>) + Send + Sync>| {
        if combo.trim().is_empty() {
            return;
        }
        let res = gs.on_shortcut(combo, move |app, _s, ev| {
            if ev.state == ShortcutState::Pressed {
                action(app);
            }
        });
        if res.is_err() {
            failed.push(combo.to_string());
        }
    };
    for p in &config.persos {
        let pid = p.pid.clone();
        reg(&p.combo, Box::new(move |app| fire(app, &pid)));
    }
    reg(&config.next, Box::new(|app| cycle(app, 1)));
    reg(&config.prev, Box::new(|app| cycle(app, -1)));
    failed
}

/// Coupe tous les raccourcis (pendant qu'on en enregistre un nouveau).
#[tauri::command]
pub fn pause_hotkeys<R: Runtime>(app: AppHandle<R>) {
    let _ = app.global_shortcut().unregister_all();
}

/// Perso affiché dans TDMD (pour « suivant / précédent »).
#[tauri::command]
pub fn set_current_perso<R: Runtime>(app: AppHandle<R>, pid: String) {
    *app.state::<State>().current.lock().unwrap() = pid;
}
