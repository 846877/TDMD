//! Fenêtres du jeu (multi-compte) : liste les fenêtres Dofus ouvertes et en passe une au premier plan.
//! Ne lit rien dans le jeu et n'envoie aucune touche : équivalent d'un clic sur la barre des tâches.

#[derive(serde::Serialize, Clone)]
pub struct GameWindow {
    pub title: String,
    pub exe: String,
    /// Pseudo du perso : début du titre du jeu (« Pseudo - Classe - version - Release »).
    pub pseudo: String,
    /// Classe du perso : 2e partie du titre (« Pseudo - Classe - version »), vide sinon.
    pub breed: String,
    /// Identifiant de la fenêtre, pour la passer devant sans ambiguïté.
    pub id: i64,
}

#[cfg(windows)]
mod imp {
    use super::GameWindow;
    use windows_sys::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_MOVE, MOUSEINPUT, SendInput};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, EnumWindows, GetForegroundWindow, InternalGetWindowText, GetWindowThreadProcessId,
        IsIconic, IsWindow, IsWindowVisible, SW_RESTORE, SetForegroundWindow, ShowWindow, SwitchToThisWindow,
    };

    /// Pseudo du perso : seulement quand le titre a la forme « Pseudo - Classe - version ». Avant la connexion
    /// d'un perso, le jeu affiche juste « Dofus » : pas de pseudo.
    fn pseudo_of(title: &str) -> String {
        let parts: Vec<&str> = title.split(" - ").collect();
        if parts.len() >= 3 { parts[0].trim().to_string() } else { String::new() }
    }

    fn breed_of(title: &str) -> String {
        let parts: Vec<&str> = title.split(" - ").collect();
        if parts.len() >= 3 { parts[1].trim().to_string() } else { String::new() }
    }

    fn title_of(h: HWND) -> String {
        // InternalGetWindowText lit le titre gardé par Windows sans rien demander à la fenêtre.
        // GetWindowText, lui, attend la réponse du jeu : avec plusieurs clients Dofus occupés (chargement,
        // PC portable), chaque lecture pouvait prendre du temps et le changement de perso traînait.
        unsafe {
            let mut buf = [0u16; 512];
            let got = InternalGetWindowText(h, buf.as_mut_ptr(), buf.len() as i32);
            String::from_utf16_lossy(&buf[..got.max(0) as usize])
        }
    }

    /// Nom de l'exécutable, gardé en mémoire par processus (évite d'ouvrir chaque processus à chaque fois).
    fn exe_of(h: HWND) -> String {
        use std::collections::HashMap;
        use std::sync::Mutex;
        static CACHE: Mutex<Option<HashMap<u32, String>>> = Mutex::new(None);
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(h, &mut pid) };
        if pid == 0 {
            return String::new();
        }
        if let Some(e) = CACHE.lock().unwrap().get_or_insert_with(HashMap::new).get(&pid) {
            return e.clone();
        }
        let e = exe_of_pid(pid);
        let mut c = CACHE.lock().unwrap();
        let m = c.get_or_insert_with(HashMap::new);
        if m.len() > 500 {
            m.clear();
        }
        m.insert(pid, e.clone());
        e
    }

    fn exe_of_pid(pid: u32) -> String {
        unsafe {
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
                        let pseudo = pseudo_of(&title);
                        out.push((h, GameWindow { breed: breed_of(&title), title, exe: exe_of(h), pseudo, id: h as i64 }));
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
            let pseudo = pseudo_of(&title);
            let w = GameWindow { breed: breed_of(&title), title, exe: exe_of(h), pseudo, id: h as i64 };
            if is_game(&w) { Some((h as i64, w)) } else { None }
        }
    }

    /// Identifiant de la fenêtre au premier plan (pour repérer un changement sans tout relire).
    pub fn foreground_id() -> i64 {
        unsafe { GetForegroundWindow() as i64 }
    }

    // Fenêtres du jeu gardées en mémoire et rafraîchies en continu par un fil à part (toutes les 0,5 s) :
    // un raccourci n'a plus à parcourir toutes les fenêtres de Windows, il prend directement la bonne.
    static GAMES: std::sync::Mutex<Vec<(isize, GameWindow)>> = std::sync::Mutex::new(Vec::new());
    static WATCH: std::sync::Once = std::sync::Once::new();

    fn refresh() -> Vec<(isize, GameWindow)> {
        let v: Vec<(isize, GameWindow)> = all().into_iter().filter(|(_, w)| is_game(w)).map(|(h, w)| (h as isize, w)).collect();
        *GAMES.lock().unwrap() = v.clone();
        v
    }

    fn games() -> Vec<(isize, GameWindow)> {
        WATCH.call_once(|| {
            refresh();
            std::thread::spawn(|| loop {
                std::thread::sleep(std::time::Duration::from_millis(500));
                refresh();
            });
        });
        GAMES.lock().unwrap().clone()
    }

    /// Pseudos des persos connectés (fenêtres du jeu ouvertes), sans attendre.
    pub fn connected() -> Vec<String> {
        games().into_iter().map(|(_, w)| w.pseudo.to_lowercase()).filter(|p| !p.is_empty()).collect()
    }

    fn pick(wins: &[(isize, GameWindow)], needle: &str) -> Option<isize> {
        wins.iter()
            .find(|(_, w)| w.title.to_lowercase().split(" - ").next().map(|s| s.trim()) == Some(needle))
            .or_else(|| wins.iter().find(|(_, w)| w.title.to_lowercase().contains(needle)))
            .map(|(h, _)| *h)
    }

    pub fn focus(name: &str) -> bool {
        let needle = name.trim().to_lowercase();
        if needle.is_empty() {
            return false;
        }
        // D'abord la liste en mémoire ; on vérifie que la fenêtre existe toujours avec ce perso.
        if let Some(h) = pick(&games(), &needle) {
            let h = h as HWND;
            if unsafe { IsWindow(h) } != 0 && title_of(h).to_lowercase().contains(&needle) {
                return bring(h);
            }
        }
        // Fenêtre fermée ou changée entre-temps : on relit tout une fois.
        match pick(&refresh(), &needle) {
            Some(h) => bring(h as HWND),
            None => false,
        }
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
            // Pas de rattachement à la file d'entrée d'une autre appli (AttachThreadInput) : ça pouvait
            // bloquer la souris et le clavier de tout Windows. Si Windows refuse le premier plan,
            // on passe par la bascule de fenêtre du système (comme Alt+Tab).
            // Le « coup de pouce » d'abord (instantané) : la fenêtre passe devant du premier coup, sans attente.
            let nudge = INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: 0, dwFlags: MOUSEEVENTF_MOVE, time: 0, dwExtraInfo: 0 } },
            };
            SendInput(1, &nudge, std::mem::size_of::<INPUT>() as i32);
            let mut ok = SetForegroundWindow(h) != 0;
            if !ok {
                // Windows ne laisse passer une fenêtre devant qu'à l'appli qui a reçu la dernière action de
                // l'utilisateur. Un bouton de souris intercepté ne compte pas : on signale donc un mouvement
                // de souris nul (le curseur ne bouge pas, rien n'est envoyé au jeu), puis on réessaie.
                let nudge = INPUT {
                    r#type: INPUT_MOUSE,
                    Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: 0, dwFlags: MOUSEEVENTF_MOVE, time: 0, dwExtraInfo: 0 } },
                };
                SendInput(1, &nudge, std::mem::size_of::<INPUT>() as i32);
                ok = SetForegroundWindow(h) != 0;
            }
            if !ok {
                SwitchToThisWindow(h, 1);
                // La bascule se fait parfois un instant après : on vérifie quelques fois (au plus ~100 ms).
                for _ in 0..4 {
                    if GetForegroundWindow() == h {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(25));
                    SetForegroundWindow(h);
                }
                ok = GetForegroundWindow() == h;
            }
            BringWindowToTop(h);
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
    pub fn connected() -> Vec<String> {
        Vec::new()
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

pub fn connected_pseudos() -> Vec<String> {
    imp::connected()
}
pub fn list_game_windows() -> Vec<GameWindow> {
    imp::list()
}
/// Une fenêtre du jeu porte-t-elle ce pseudo ? (pour distinguer « introuvable » de « Windows a refusé »)
pub fn game_window_exists(name: &str) -> bool {
    let n = name.trim().to_lowercase();
    !n.is_empty() && imp::list().iter().any(|w| w.pseudo.to_lowercase() == n || w.title.to_lowercase().contains(&n))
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
