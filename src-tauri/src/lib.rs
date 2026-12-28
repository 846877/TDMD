use tauri::Manager;

mod hotkeys;
mod winfocus;

/// Multi-compte : fenêtres Dofus ouvertes (titre + exécutable).
// async : la commande tourne hors du fil principal de l'appli (qui reçoit aussi les raccourcis clavier).
#[tauri::command]
async fn list_game_windows() -> Vec<winfocus::GameWindow> {
    winfocus::list_game_windows()
}

/// Multi-compte : passe au premier plan la fenêtre Dofus du perso (titre « Pseudo - Classe - … »).
#[tauri::command]
async fn focus_game_window(name: String) -> bool {
    winfocus::focus_game_window(&name)
}

/// Multi-compte : passe au premier plan une fenêtre précise (choisie dans la liste détectée).
#[tauri::command]
async fn focus_game_window_id(id: i64) -> bool {
    winfocus::focus_game_window_id(id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        // La fenêtre principale fermée, on quitte tout (la roue des persos reste sinon cachée en arrière-plan).
        .setup(|app| {
            hotkeys::create_wheel(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_game_windows,
            focus_game_window,
            focus_game_window_id,
            hotkeys::set_hotkeys,
            hotkeys::pause_hotkeys,
            hotkeys::set_current_perso,
            hotkeys::wheel_pick,
            hotkeys::wheel_close
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
