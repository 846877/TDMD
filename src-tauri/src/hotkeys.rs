//! Multi-compte : raccourcis globaux (clavier et boutons de souris), roue de sélection des persos,
//! et suivi de la fenêtre Dofus active. La fenêtre du jeu est mise au premier plan au moment même où
//! Windows signale la touche (sinon il refuse souvent le changement de fenêtre).
//! Rien n'est lu dans le jeu et rien ne lui est envoyé : on ne fait que choisir quelle fenêtre passe devant.

use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(serde::Deserialize, Clone, Default)]
pub struct Perso {
    pub pid: String,
    /// Pseudo cherché dans le titre de la fenêtre du jeu (vide : pas de changement de fenêtre).
    pub window: String,
    /// Raccourci propre à ce perso (vide : aucun).
    pub combo: String,
}

#[derive(serde::Deserialize, Clone, Default)]
pub struct Config {
    pub persos: Vec<Perso>,
    pub next: String,
    pub prev: String,
    #[serde(default)]
    pub wheel: String,
    pub focus: bool,
    /// Suivre la fenêtre Dofus active : TDMD passe sur le bon perso quand on change de fenêtre à la main.
    #[serde(default)]
    pub follow: bool,
}

#[derive(serde::Serialize, Clone)]
struct Fired {
    pid: String,
    ok: bool,
    /// La fenêtre existe (si ok est faux : Windows a refusé de la passer devant).
    found: bool,
    focused: bool,
    /// Vrai quand c'est le suivi de la fenêtre active (pas de message à afficher).
    follow: bool,
    /// Suivant / précédent : persos sautés (fenêtre pas connectée) et rang dans l'ordre d'initiative.
    skipped: Vec<String>,
    rank: Option<(usize, usize)>,
}

#[derive(Clone)]
enum Action {
    Perso(String),
    Next,
    Prev,
    Wheel,
    /// Bouton de la roue relâché (maintenir, glisser sur une tête, relâcher).
    WheelRelease,
}

static APP: OnceLock<AppHandle> = OnceLock::new();
static CONFIG: Mutex<Option<Config>> = Mutex::new(None);
static CURRENT: Mutex<String> = Mutex::new(String::new());
/// Raccourcis à la souris : (bouton, Ctrl, Alt, Maj, action).
static MOUSE: Mutex<Vec<(MouseBtn, bool, bool, bool, Action)>> = Mutex::new(Vec::new());

#[derive(Clone, Copy, PartialEq)]
enum MouseBtn {
    Middle,
    X1,
    X2,
    Left,
    Right,
}

fn config() -> Option<Config> {
    CONFIG.lock().unwrap().clone()
}

fn fire(app: &AppHandle, pid: &str) {
    fire_with(app, pid, Vec::new(), None)
}

fn fire_with(app: &AppHandle, pid: &str, skipped: Vec<String>, rank: Option<(usize, usize)>) {
    let Some(cfg) = config() else { return };
    let Some(p) = cfg.persos.iter().find(|p| p.pid == pid) else { return };
    let focused = cfg.focus && !p.window.trim().is_empty();
    let ok = if focused { crate::winfocus::focus_game_window(&p.window) } else { true };
    let found = ok || !focused || crate::winfocus::game_window_exists(&p.window);
    *CURRENT.lock().unwrap() = pid.to_string();
    let _ = app.emit("tdmd-hotkey", Fired { pid: pid.to_string(), ok, found, focused, follow: false, skipped, rank });
}

fn cycle(app: &AppHandle, dir: i32) {
    let Some(cfg) = config() else { return };
    if cfg.persos.is_empty() {
        return;
    }
    // L'ordre reçu est déjà celui de l'initiative (plus haute d'abord).
    let n = cfg.persos.len() as i32;
    // Point de départ : le perso de la fenêtre Dofus actuellement devant (c'est là que le joueur est vraiment).
    // Sinon, le dernier perso choisi dans TDMD.
    let fg = crate::winfocus::foreground_game().map(|w| w.pseudo.to_lowercase()).filter(|p| !p.is_empty());
    let from_fg = fg.and_then(|f| cfg.persos.iter().position(|p| p.window.trim().to_lowercase() == f));
    let cur = CURRENT.lock().unwrap().clone();
    let i = from_fg.or_else(|| cfg.persos.iter().position(|p| p.pid == cur)).map(|i| i as i32).unwrap_or(-1);
    // Avec la mise au premier plan : on saute les persos dont la fenêtre n'est pas ouverte et connectée.
    let connected: Option<Vec<String>> = if cfg.focus {
        let v = crate::winfocus::connected_pseudos();
        if v.is_empty() { None } else { Some(v) }
    } else {
        None
    };
    let ok = |p: &Perso| match &connected {
        Some(v) => { let w = p.window.trim().to_lowercase(); !w.is_empty() && v.contains(&w) }
        None => true,
    };
    let mut skipped = Vec::new();
    for k in 1..=n {
        let j = (((i + dir * k) % n) + n) % n;
        let p = &cfg.persos[j as usize];
        if ok(p) {
            let pid = p.pid.clone();
            fire_with(app, &pid, skipped, Some((j as usize + 1, n as usize)));
            return;
        }
        skipped.push(p.pid.clone());
    }
}

/// Un seul fil de travail pour les raccourcis clavier : les appuis sont traités dans l'ordre, sans bloquer l'appli.
fn queue(app: &AppHandle, a: Action) {
    static TX: OnceLock<Mutex<std::sync::mpsc::Sender<Action>>> = OnceLock::new();
    let tx = TX.get_or_init(|| {
        let (tx, rx) = std::sync::mpsc::channel::<Action>();
        let app = app.clone();
        std::thread::spawn(move || {
            while let Ok(a) = rx.recv() {
                run(&app, &a);
            }
        });
        Mutex::new(tx)
    });
    let _ = tx.lock().unwrap().send(a);
}

fn run(app: &AppHandle, a: &Action) {
    match a {
        Action::Perso(pid) => fire(app, pid),
        Action::Next => cycle(app, 1),
        Action::Prev => cycle(app, -1),
        Action::Wheel => open_wheel(app),
        Action::WheelRelease => wheel_release(app),
    }
}

/// « Mouse4 », « Ctrl+Mouse5 »… → bouton de souris + modificateurs.
fn parse_mouse(combo: &str) -> Option<(MouseBtn, bool, bool, bool)> {
    let mut ctrl = false;
    let mut alt = false;
    let mut shift = false;
    let mut btn = None;
    for t in combo.split('+') {
        match t.trim().to_lowercase().as_str() {
            "control" | "ctrl" => ctrl = true,
            "alt" => alt = true,
            "shift" => shift = true,
            "mousemiddle" => btn = Some(MouseBtn::Middle),
            "mouse4" => btn = Some(MouseBtn::X1),
            "mouse5" => btn = Some(MouseBtn::X2),
            "mouseleft" => btn = Some(MouseBtn::Left),
            "mouseright" => btn = Some(MouseBtn::Right),
            _ => return None,
        }
    }
    // Clic gauche / droit seulement avec un modificateur, sinon plus aucun clic normal ne passerait.
    if matches!(btn, Some(MouseBtn::Left | MouseBtn::Right)) && !(ctrl || alt || shift) {
        return None;
    }
    btn.map(|b| (b, ctrl, alt, shift))
}

/// Remplace tous les raccourcis. Renvoie ceux qui n'ont pas pu être pris (déjà utilisés ailleurs, touche inconnue).
#[tauri::command]
pub fn set_hotkeys(app: AppHandle, config: Config, current: String) -> Vec<String> {
    let _ = APP.set(app.clone());
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    *CONFIG.lock().unwrap() = Some(config.clone());
    *CURRENT.lock().unwrap() = current;

    let mut bindings: Vec<(String, Action)> = Vec::new();
    for p in &config.persos {
        bindings.push((p.combo.clone(), Action::Perso(p.pid.clone())));
    }
    bindings.push((config.next.clone(), Action::Next));
    bindings.push((config.prev.clone(), Action::Prev));
    bindings.push((config.wheel.clone(), Action::Wheel));

    let mut failed = Vec::new();
    let mut mouse = Vec::new();
    for (combo, action) in bindings {
        if combo.trim().is_empty() {
            continue;
        }
        if let Some((b, c, a, s)) = parse_mouse(&combo) {
            mouse.push((b, c, a, s, action));
            continue;
        }
        let res = gs.on_shortcut(combo.as_str(), move |app, _s, ev| {
            if ev.state == ShortcutState::Pressed {
                // Hors du fil principal : il ne doit jamais attendre (sinon les appuis suivants traînent).
                queue(app, action.clone());
            }
        });
        if res.is_err() {
            failed.push(combo);
        }
    }
    let has_mouse = !mouse.is_empty();
    *MOUSE.lock().unwrap() = mouse;
    // Le crochet souris n'est posé que s'il y a au moins un raccourci souris, et retiré sinon.
    if has_mouse { mouse_hook::start() } else { mouse_hook::stop() }
    follow::start();
    failed
}

/// Coupe tous les raccourcis (pendant qu'on en enregistre un nouveau).
#[tauri::command]
pub fn pause_hotkeys(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
    MOUSE.lock().unwrap().clear();
    mouse_hook::stop();
}

/// Perso affiché dans TDMD (pour « suivant / précédent »).
#[tauri::command]
pub fn set_current_perso(pid: String) {
    *CURRENT.lock().unwrap() = pid;
}

// ---------- Roue de sélection ----------

const WHEEL_SIZE: f64 = 300.0;

/// Crée la roue (cachée) au lancement : créer une fenêtre au moment d'un raccourci peut bloquer l'appli sous Windows.
pub fn create_wheel(app: &AppHandle) {
    if app.get_webview_window("wheel").is_some() {
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "wheel", WebviewUrl::App("index.html#wheel".into()))
        .title("TDMD")
        .inner_size(WHEEL_SIZE, WHEEL_SIZE)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .focused(false)
        .build();
}

static WHEEL_OPENED: Mutex<Option<std::time::Instant>> = Mutex::new(None);

fn open_wheel(app: &AppHandle) {
    let Some(win) = app.get_webview_window("wheel") else { return };
    *WHEEL_OPENED.lock().unwrap() = Some(std::time::Instant::now());
    // Centrée sur le curseur de la souris.
    if let Some((x, y)) = cursor_pos() {
        let scale = win.scale_factor().unwrap_or(1.0);
        let half = (WHEEL_SIZE * scale / 2.0) as i32;
        let _ = win.set_position(tauri::PhysicalPosition::new(x - half, y - half));
    }
    let _ = win.emit("tdmd-wheel-open", ());
    let _ = win.show();
    let _ = win.set_focus();
}

#[cfg(windows)]
fn cursor_pos() -> Option<(i32, i32)> {
    use windows_sys::Win32::Foundation::POINT;
    use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut p = POINT { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut p) } != 0 { Some((p.x, p.y)) } else { None }
}
#[cfg(not(windows))]
fn cursor_pos() -> Option<(i32, i32)> {
    None
}

#[derive(serde::Serialize, Clone)]
struct Release {
    /// Position du curseur dans la roue (pixels CSS).
    x: f64,
    y: f64,
    /// Temps passé bouton enfoncé (ms) : un simple clic laisse la roue ouverte.
    held: u64,
}

/// Bouton relâché : la roue choisit la tête sous le curseur (ou se ferme si on a glissé ailleurs).
fn wheel_release(app: &AppHandle) {
    let Some(win) = app.get_webview_window("wheel") else { return };
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    let held = WHEEL_OPENED.lock().unwrap().map(|t| t.elapsed().as_millis() as u64).unwrap_or(0);
    let Some((cx, cy)) = cursor_pos() else { return };
    let Ok(pos) = win.inner_position() else { return };
    let scale = win.scale_factor().unwrap_or(1.0);
    let x = (cx - pos.x) as f64 / scale;
    let y = (cy - pos.y) as f64 / scale;
    let _ = win.emit("tdmd-wheel-release", Release { x, y, held });
}

/// Choix d'un perso dans la roue.
#[tauri::command]
pub fn wheel_pick(app: AppHandle, pid: String) {
    if let Some(w) = app.get_webview_window("wheel") {
        let _ = w.hide();
    }
    fire(&app, &pid);
}

#[tauri::command]
pub fn wheel_close(app: AppHandle) {
    if let Some(w) = app.get_webview_window("wheel") {
        let _ = w.hide();
    }
}

// ---------- Suivi de la fenêtre active ----------

mod follow {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    static STARTED: AtomicBool = AtomicBool::new(false);

    pub fn start() {
        if STARTED.swap(true, Ordering::SeqCst) {
            return;
        }
        std::thread::spawn(|| {
            let mut last = 0i64;
            loop {
                std::thread::sleep(Duration::from_millis(300));
                let Some(cfg) = config() else { continue };
                if !cfg.follow {
                    continue;
                }
                let id = crate::winfocus::foreground_id();
                if id == last {
                    continue;
                }
                last = id;
                let Some(w) = crate::winfocus::foreground_game() else { continue };
                let pseudo = w.pseudo.to_lowercase();
                let Some(p) = cfg.persos.iter().find(|p| !p.window.trim().is_empty() && p.window.trim().to_lowercase() == pseudo) else { continue };
                let mut cur = CURRENT.lock().unwrap();
                if *cur == p.pid {
                    continue;
                }
                *cur = p.pid.clone();
                drop(cur);
                if let Some(app) = APP.get() {
                    let _ = app.emit("tdmd-hotkey", Fired { pid: p.pid.clone(), ok: true, found: true, focused: false, follow: true, skipped: Vec::new(), rank: None });
                }
            }
        });
    }
}

// ---------- Boutons de souris (Windows) ----------

#[cfg(windows)]
mod mouse_hook {
    //! Crochet souris : il ne fait que repérer le bouton et passe la main à un autre fil d'exécution.
    //! Il ne doit jamais attendre quoi que ce soit, sinon toute la souris de Windows ralentit ou se bloque.
    use super::*;
    use std::sync::atomic::{AtomicU32, AtomicU8, Ordering};
    use std::sync::mpsc::{Sender, channel};
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_CONTROL, VK_MENU, VK_SHIFT};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, GetMessageW, MSG, MSLLHOOKSTRUCT, PostThreadMessageW, SetWindowsHookExW, UnhookWindowsHookEx,
        WH_MOUSE_LL, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_QUIT, WM_RBUTTONDOWN, WM_RBUTTONUP,
        WM_XBUTTONDOWN, WM_XBUTTONUP,
    };

    /// Fil du crochet (0 : pas de crochet posé).
    static THREAD: AtomicU32 = AtomicU32::new(0);
    /// Boutons dont on a gardé l'appui (bit = MouseBtn) : seul leur relâchement est gardé aussi.
    static SWALLOWED: AtomicU8 = AtomicU8::new(0);
    /// Boutons qui ont ouvert la roue et sont encore enfoncés.
    static WHEEL_HELD: AtomicU8 = AtomicU8::new(0);

    fn send(a: Action) {
        if let Ok(g) = WORK.try_lock() {
            if let Some(tx) = g.as_ref() {
                let _ = tx.send(a);
            }
        }
    }
    static WORK: Mutex<Option<Sender<Action>>> = Mutex::new(None);

    fn down(vk: u16) -> bool {
        unsafe { (GetAsyncKeyState(vk as i32) as u16 & 0x8000) != 0 }
    }

    fn matching(btn: MouseBtn) -> Option<Action> {
        // try_lock : si la liste est en cours de mise à jour, on laisse passer le clic plutôt que d'attendre.
        let list = MOUSE.try_lock().ok()?;
        if !list.iter().any(|x| x.0 == btn) {
            return None;
        }
        let (c, a, s) = (down(VK_CONTROL), down(VK_MENU), down(VK_SHIFT));
        list.iter().find(|(b, bc, ba, bs, _)| *b == btn && *bc == c && *ba == a && *bs == s).map(|x| x.4.clone())
    }

    unsafe extern "system" fn proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
        unsafe {
            if code >= 0 {
                let msg = w as u32;
                let btn = match msg {
                    WM_MBUTTONDOWN | WM_MBUTTONUP => Some(MouseBtn::Middle),
                    WM_LBUTTONDOWN | WM_LBUTTONUP => Some(MouseBtn::Left),
                    WM_RBUTTONDOWN | WM_RBUTTONUP => Some(MouseBtn::Right),
                    WM_XBUTTONDOWN | WM_XBUTTONUP => {
                        let info = &*(l as *const MSLLHOOKSTRUCT);
                        Some(if (info.mouseData >> 16) & 0xFFFF == 1 { MouseBtn::X1 } else { MouseBtn::X2 })
                    }
                    _ => None,
                };
                if let Some(b) = btn {
                    let bit = 1u8 << (b as u8);
                    if msg == WM_MBUTTONDOWN || msg == WM_XBUTTONDOWN || msg == WM_LBUTTONDOWN || msg == WM_RBUTTONDOWN {
                        if let Some(action) = matching(b) {
                            if matches!(action, Action::Wheel) {
                                WHEEL_HELD.fetch_or(bit, Ordering::SeqCst);
                            }
                            send(action);
                            // Le bouton sert de raccourci : on ne le transmet pas, et on retient qu'il faudra aussi garder son relâchement.
                            SWALLOWED.fetch_or(bit, Ordering::SeqCst);
                            return 1;
                        }
                    } else if SWALLOWED.fetch_and(!bit, Ordering::SeqCst) & bit != 0 {
                        // Relâchement d'un appui qu'on a gardé (pour la roue : choix de la tête sous le curseur).
                        if WHEEL_HELD.fetch_and(!bit, Ordering::SeqCst) & bit != 0 {
                            send(Action::WheelRelease);
                        }
                        return 1;
                    }
                    // Sinon le relâchement passe TOUJOURS : une fenêtre qui a reçu l'appui (par exemple TDMD pendant
                    // qu'on enregistre le raccourci) doit recevoir le relâchement, sinon elle garde la souris
                    // et plus rien n'est cliquable dans Windows.
                }
            }
            CallNextHookEx(std::ptr::null_mut(), code, w, l)
        }
    }

    pub fn start() {
        if THREAD.load(Ordering::SeqCst) != 0 {
            return;
        }
        // Fil de travail : c'est lui qui change de fenêtre, en dehors du crochet.
        let (tx, rx) = channel::<Action>();
        *WORK.lock().unwrap() = Some(tx);
        std::thread::spawn(move || {
            while let Ok(a) = rx.recv() {
                if let Some(app) = APP.get() {
                    run(app, &a);
                }
            }
        });
        let (ready_tx, ready_rx) = channel::<u32>();
        std::thread::spawn(move || unsafe {
            let hook = SetWindowsHookExW(WH_MOUSE_LL, Some(proc), std::ptr::null_mut(), 0);
            if hook.is_null() {
                let _ = ready_tx.send(0);
                return;
            }
            let _ = ready_tx.send(GetCurrentThreadId());
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {}
            UnhookWindowsHookEx(hook);
        });
        // On attend que le crochet soit posé (quelques millisecondes) pour pouvoir le retirer proprement ensuite.
        let id = ready_rx.recv_timeout(Duration::from_secs(2)).unwrap_or(0);
        THREAD.store(id, Ordering::SeqCst);
    }

    /// Retire le crochet (plus aucun raccourci souris).
    pub fn stop() {
        let t = THREAD.swap(0, Ordering::SeqCst);
        if t != 0 {
            unsafe {
                PostThreadMessageW(t, WM_QUIT, 0, 0);
            }
        }
        // Fermer le canal arrête le fil de travail.
        *WORK.lock().unwrap() = None;
    }
}

#[cfg(not(windows))]
mod mouse_hook {
    pub fn start() {}
    pub fn stop() {}
}
