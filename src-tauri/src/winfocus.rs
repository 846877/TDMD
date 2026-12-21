//! Fenêtres du jeu (multi-compte) : liste les fenêtres Dofus ouvertes et en passe une au premier plan.
//! Ne lit rien dans le jeu et n'envoie aucune touche : équivalent d'un clic sur la barre des tâches.

#[derive(serde::Serialize, Clone)]
pub struct GameWindow {
    pub title: String,
    pub exe: String,
}

#[cfg(windows)]
mod imp {
    use super::GameWindow;
    use windows_sys::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::System::Threading::{
        GetCurrentThreadId, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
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
                if IsWindowVisible(h) != 0 {
                    let title = title_of(h);
                    if !title.is_empty() {
                        out.push((h, GameWindow { title, exe: exe_of(h) }));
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

    fn is_game(w: &GameWindow) -> bool {
        let e = w.exe.to_lowercase();
        e.starts_with("dofus") || e.contains("dofus")
    }

    pub fn list() -> Vec<GameWindow> {
        all().into_iter().map(|(_, w)| w).filter(is_game).collect()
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
        unsafe {
            let h = *h;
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
}

pub fn list_game_windows() -> Vec<GameWindow> {
    imp::list()
}
pub fn focus_game_window(name: &str) -> bool {
    imp::focus(name)
}
