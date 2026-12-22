//! Fenêtres du jeu (multi-compte) : liste les fenêtres Dofus ouvertes et en passe une au premier plan.
//! Ne lit rien dans le jeu et n'envoie aucune touche : équivalent d'un clic sur la barre des tâches.

#[derive(serde::Serialize, Clone)]
pub struct GameWindow {
    pub title: String,
    pub exe: String,
    /// Pseudo du perso : début du titre du jeu (« Pseudo - Classe - version - Release »).
    pub pseudo: String,
    /// Identifiant de la fenêtre, pour la passer devant sans ambiguïté.
    pub id: i64,
}

#[cfg(windows)]
mod imp {
    use super::GameWindow;
    use windows_sys::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, GetCurrentThreadId, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, EnumWindows, GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        IsIconic, IsWindowVisible, SW_RESTORE, SetForegroundWindow, ShowWindow,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::SetFocus;
    use windows_sys::Win32::System::Threading::AttachThreadInput;

    fn title_of(h: HWND) -> String {
        unsafe {
            let n = GetWindowTextLengthW(h);
            if n <= 0 {
                return String::new();
            }
            let mut buf = vec![0u16; n as usize + 1];
            let got = GetWindowTextW(h, buf.as_mut_ptr(), buf.len() as i32);
            String::from_utf16_lossy(&buf[..got.max(0) as usize])
        }
    }

    fn exe_of(h: HWND) -> String {
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, &mut pid);
            if pid == 0 {
                return String::new();
            }
            let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if proc.is_null() {
                return String::new();
            }
            let mut buf = vec![0u16; 1024];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(proc, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut len);
            CloseHandle(proc);
            if ok == 0 {
                return String::new();
            }
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit(['\\', '/']).next().unwrap_or("").to_string()
        }
    }

    fn all() -> Vec<(HWND, GameWindow)> {
        unsafe extern "system" fn cb(h: HWND, l: LPARAM) -> BOOL {
            unsafe {
                let out = &mut *(l as *mut Vec<(HWND, GameWindow)>);
                let mut pid = 0u32;
                GetWindowThreadProcessId(h, &mut pid);
                // On ignore les fenêtres de TDMD lui-même.
                if IsWindowVisible(h) != 0 && pid != GetCurrentProcessId() {
                    let title = title_of(h);
                    if !title.is_empty() {
                        let pseudo = title.split(" - ").next().unwrap_or("").trim().to_string();
                        out.push((h, GameWindow { title, exe: exe_of(h), pseudo, id: h as i64 }));
                    }
                }
            }
            1
        }
        let mut out: Vec<(HWND, GameWindow)> = Vec::new();
        unsafe {
            EnumWindows(Some(cb), &mut out as *mut _ as LPARAM);
        }
        out
    }

    /// Fenêtre du jeu : exécutable Dofus, ou titre au format du client (« Pseudo - Classe - 3.x.y - Release »)
    /// quand Windows refuse de donner le nom de l'exécutable.
    fn is_game(w: &GameWindow) -> bool {
        let e = w.exe.to_lowercase();
        if e.contains("dofus") && !e.contains("launcher") {
            return true;
        }
        let parts: Vec<&str> = w.title.split(" - ").collect();
        let has_version = parts.iter().any(|p| {
            let p = p.trim();
            p.contains('.') && p.chars().all(|c| c.is_ascii_digit() || c == '.')
        });
        let t = w.title.to_lowercase();
        (parts.len() >= 3 && has_version) || (t.starts_with("dofus") && !t.contains("launcher"))
    }

    pub fn list() -> Vec<GameWindow> {
        all().into_iter().map(|(_, w)| w).filter(is_game).collect()
    }

    /// Fenêtre au premier plan, si c'est une fenêtre du jeu (identifiant + description).
    pub fn foreground() -> Option<(i64, GameWindow)> {
        unsafe {
            let h = GetForegroundWindow();
            if h.is_null() {
                return None;
            }
            let title = title_of(h);
            if title.is_empty() {
                return None;
            }
            let pseudo = title.split(" - ").next().unwrap_or("").trim().to_string();
            let w = GameWindow { title, exe: exe_of(h), pseudo, id: h as i64 };
            if is_game(&w) { Some((h as i64, w)) } else { None }
        }
    }

    /// Identifiant de la fenêtre au premier plan (pour repérer un changement sans tout relire).
    pub fn foreground_id() -> i64 {
        unsafe { GetForegroundWindow() as i64 }
    }

    pub fn focus(name: &str) -> bool {
        let needle = name.trim().to_lowercase();
        if needle.is_empty() {
            return false;
        }
        // Titre du jeu : « Pseudo - Classe - version - Release ». On cherche d'abord le pseudo exact en début de titre.
        let wins: Vec<(HWND, GameWindow)> = all().into_iter().filter(|(_, w)| is_game(w)).collect();
        let pick = wins
            .iter()
            .find(|(_, w)| w.title.to_lowercase().split(" - ").next().map(|s| s.trim()) == Some(needle.as_str()))
            .or_else(|| wins.iter().find(|(_, w)| w.title.to_lowercase().contains(&needle)));
        let Some((h, _)) = pick else { return false };
        bring(*h)
    }

    pub fn focus_id(id: i64) -> bool {
        let wins = all();
        let Some((h, _)) = wins.iter().find(|(_, w)| w.id == id) else { return false };
        bring(*h)
    }

    fn bring(h: HWND) -> bool {
        unsafe {
            if IsIconic(h) != 0 {
                ShowWindow(h, SW_RESTORE);
            }
            // Windows refuse parfois le premier plan à une autre appli : on se rattache un instant
            // à la fenêtre active (méthode classique des gestionnaires de fenêtres).
            let fg = GetForegroundWindow();
            let fg_thread = GetWindowThreadProcessId(fg, std::ptr::null_mut());
            let me = GetCurrentThreadId();
            let attached = fg_thread != 0 && fg_thread != me && AttachThreadInput(me, fg_thread, 1) != 0;
            BringWindowToTop(h);
            let ok = SetForegroundWindow(h) != 0;
            SetFocus(h);
            if attached {
                AttachThreadInput(me, fg_thread, 0);
            }
            ok
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::GameWindow;
    pub fn list() -> Vec<GameWindow> {
        Vec::new()
    }
    pub fn focus(_name: &str) -> bool {
        false
    }
    pub fn focus_id(_id: i64) -> bool {
        false
    }
    pub fn foreground() -> Option<(i64, GameWindow)> {
        None
    }
    pub fn foreground_id() -> i64 {
        0
    }
}

pub fn list_game_windows() -> Vec<GameWindow> {
    imp::list()
}
pub fn focus_game_window(name: &str) -> bool {
    imp::focus(name)
}
pub fn focus_game_window_id(id: i64) -> bool {
    imp::focus_id(id)
}
pub fn foreground_game() -> Option<GameWindow> {
    imp::foreground().map(|(_, w)| w)
}
pub fn foreground_id() -> i64 {
    imp::foreground_id()
}
