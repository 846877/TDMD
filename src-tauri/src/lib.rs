mod winfocus;

/// Multi-compte : fenêtres Dofus ouvertes (titre + exécutable).
#[tauri::command]
fn list_game_windows() -> Vec<winfocus::GameWindow> {
    winfocus::list_game_windows()
}

/// Multi-compte : passe au premier plan la fenêtre Dofus du perso (titre « Pseudo - Classe - … »).
#[tauri::command]
fn focus_game_window(name: String) -> bool {
    winfocus::focus_game_window(&name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![list_game_windows, focus_game_window])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
