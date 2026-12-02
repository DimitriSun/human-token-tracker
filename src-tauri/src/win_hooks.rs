use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::Sender;
use std::sync::OnceLock;

#[derive(Debug, Clone)]
pub enum HookEvent {
    WindowChanged,
    Scrolled { up: bool },
}

static EVENT_TX: OnceLock<Sender<HookEvent>> = OnceLock::new();
static LAST_KEY_MS: AtomicI64 = AtomicI64::new(0);
static ALPHA_STREAK: AtomicU32 = AtomicU32::new(0);
static PENDING_KEYS: AtomicU64 = AtomicU64::new(0);
static PENDING_TOKENS_X100: AtomicU64 = AtomicU64::new(0);
static PENDING_TOOLS: AtomicU64 = AtomicU64::new(0);
static PAUSED_FLAG: AtomicBool = AtomicBool::new(false);

pub fn set_hooks_paused(paused: bool) {
    PAUSED_FLAG.store(paused, Ordering::Relaxed);
}

/// Drain accumulated keyboard counts (called every ~250ms by tracker thread).
/// Guarantees zero keystroke content is ever stored or transmitted.
pub fn drain_keyboard_counters() -> (u64, u64, u64) {
    let keys = PENDING_KEYS.swap(0, Ordering::Relaxed);
    let tok_x100 = PENDING_TOKENS_X100.swap(0, Ordering::Relaxed);
    let tools = PENDING_TOOLS.swap(0, Ordering::Relaxed);
    let tokens = tok_x100 / 100;
    let rem = tok_x100 % 100;
    if rem > 0 {
        PENDING_TOKENS_X100.fetch_add(rem, Ordering::Relaxed);
    }
    (keys, tokens, tools)
}

#[cfg(windows)]
pub fn system_boot_uptime_secs() -> u64 {
    unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() / 1000 }
}

#[cfg(not(windows))]
pub fn system_boot_uptime_secs() -> u64 {
    0
}

#[cfg(windows)]
pub fn system_idle_secs() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii) == 0 {
            return 0;
        }
        let now32 = (GetTickCount64() & 0xFFFF_FFFF) as u32;
        let diff_ms = now32.wrapping_sub(lii.dwTime);
        (diff_ms / 1000) as u64
    }
}

#[cfg(not(windows))]
pub fn system_idle_secs() -> u64 {
    0
}

#[cfg(windows)]
pub fn get_foreground_app_name(own_pid: u32) -> Option<String> {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let (pid, name) = crate::ink_engine::get_process_name_for_hwnd(hwnd)?;
        if pid == own_pid {
            return None;
        }
        Some(name)
    }
}

#[cfg(not(windows))]
pub fn get_foreground_app_name(_own_pid: u32) -> Option<String> {
    None
}

#[cfg(windows)]
pub fn set_windows_autostart(enabled: bool) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_WRITE, REG_SZ,
    };

    fn wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    let subkey = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let val_name = wide("HumanTokenTracker");

    unsafe {
        let mut hkey: HKEY = std::ptr::null_mut();
        let rc = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_WRITE,
            &mut hkey,
        );
        if rc != 0 {
            return Err(format!("RegOpenKeyExW failed: {}", rc));
        }

        let res = if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .to_string();
            let quoted = wide(&format!("\"{}\"", exe));
            let bytes_len = (quoted.len() * 2) as u32;
            let rc2 = RegSetValueExW(
                hkey,
                val_name.as_ptr(),
                0,
                REG_SZ,
                quoted.as_ptr() as *const u8,
                bytes_len,
            );
            if rc2 == 0 {
                Ok(())
            } else {
                Err(format!("RegSetValueExW failed: {}", rc2))
            }
        } else {
            let _ = RegDeleteValueW(hkey, val_name.as_ptr());
            Ok(())
        };

        RegCloseKey(hkey);
        res
    }
}

#[cfg(not(windows))]
pub fn set_windows_autostart(_enabled: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
pub fn start_windows_hooks(tx: Sender<HookEvent>) {
    let _ = EVENT_TX.set(tx);
    std::thread::Builder::new()
        .name("htt-win-hooks".into())
        .spawn(|| unsafe {
            run_hook_loop();
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_windows_hooks(_tx: Sender<HookEvent>) {}

#[cfg(windows)]
unsafe fn run_hook_loop() {
    use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
        EVENT_OBJECT_NAMECHANGE, EVENT_SYSTEM_FOREGROUND, MSG, WH_KEYBOARD_LL, WH_MOUSE_LL,
        WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
    };

    let kb_hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), std::ptr::null_mut(), 0);
    let ms_hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), std::ptr::null_mut(), 0);
    let fg_hook = SetWinEventHook(
        EVENT_SYSTEM_FOREGROUND,
        EVENT_SYSTEM_FOREGROUND,
        std::ptr::null_mut(),
        Some(win_event_proc),
        0,
        0,
        WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
    );
    let title_hook = SetWinEventHook(
        EVENT_OBJECT_NAMECHANGE,
        EVENT_OBJECT_NAMECHANGE,
        std::ptr::null_mut(),
        Some(win_event_proc),
        0,
        0,
        WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
    );

    let mut msg: MSG = std::mem::zeroed();
    while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    if !kb_hook.is_null() {
        UnhookWindowsHookEx(kb_hook);
    }
    if !ms_hook.is_null() {
        UnhookWindowsHookEx(ms_hook);
    }
    if !fg_hook.is_null() {
        UnhookWinEvent(fg_hook);
    }
    if !title_hook.is_null() {
        UnhookWinEvent(title_hook);
    }
}

#[cfg(windows)]
unsafe extern "system" fn win_event_proc(
    _h_win_event_hook: windows_sys::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    hwnd: windows_sys::Win32::Foundation::HWND,
    id_object: i32,
    _id_child: i32,
    _dw_event_thread: u32,
    _dwms_event_time: u32,
) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, EVENT_OBJECT_NAMECHANGE,
    };

    if PAUSED_FLAG.load(Ordering::Relaxed) {
        return;
    }
    // For name-change events (tab switches / IDE file changes), only trigger for foreground top-level window
    if event == EVENT_OBJECT_NAMECHANGE {
        if id_object != 0 || hwnd != GetForegroundWindow() {
            return;
        }
    }
    if let Some(tx) = EVENT_TX.get() {
        let _ = tx.send(HookEvent::WindowChanged);
    }
}

#[cfg(windows)]
unsafe extern "system" fn mouse_proc(
    code: i32,
    wparam: windows_sys::Win32::Foundation::WPARAM,
    lparam: windows_sys::Win32::Foundation::LPARAM,
) -> windows_sys::Win32::Foundation::LRESULT {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, MSLLHOOKSTRUCT, WM_MOUSEHWHEEL, WM_MOUSEWHEEL,
    };

    if code >= 0 && !PAUSED_FLAG.load(Ordering::Relaxed) {
        let msg = wparam as u32;
        if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            let info = &*(lparam as *const MSLLHOOKSTRUCT);
            let delta = ((info.mouseData >> 16) as u16) as i16;
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(HookEvent::Scrolled { up: delta > 0 });
            }
        }
    }
    CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
}

#[cfg(windows)]
unsafe extern "system" fn keyboard_proc(
    code: i32,
    wparam: windows_sys::Win32::Foundation::WPARAM,
    lparam: windows_sys::Win32::Foundation::LPARAM,
) -> windows_sys::Win32::Foundation::LRESULT {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_MENU, VK_RETURN, VK_SPACE, VK_TAB,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, KBDLLHOOKSTRUCT, WM_KEYDOWN, WM_SYSKEYDOWN,
    };

    if code >= 0 && !PAUSED_FLAG.load(Ordering::Relaxed) {
        let msg = wparam as u32;
        if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
            let info = &*(lparam as *const KBDLLHOOKSTRUCT);
            let vk = info.vkCode;
            let ctrl_down = (GetAsyncKeyState(VK_CONTROL as i32) as u16 & 0x8000) != 0;
            let alt_down = (GetAsyncKeyState(VK_MENU as i32) as u16 & 0x8000) != 0;

            // Tool Calls: Ctrl+C (0x43), Ctrl+V (0x56), Ctrl+F (0x46), Alt+Tab
            if ctrl_down && (vk == 0x43 || vk == 0x56 || vk == 0x46) {
                PENDING_TOOLS.fetch_add(1, Ordering::Relaxed);
                ALPHA_STREAK.store(0, Ordering::Relaxed);
            } else if alt_down && vk == VK_TAB as u32 {
                PENDING_TOOLS.fetch_add(1, Ordering::Relaxed);
                ALPHA_STREAK.store(0, Ordering::Relaxed);
            } else if !ctrl_down && !alt_down {
                // PageUp (0x21), PageDown (0x22), Up (0x26), Down (0x28) also act as reading scroll
                if vk == 0x21 || vk == 0x26 {
                    if let Some(tx) = EVENT_TX.get() {
                        let _ = tx.send(HookEvent::Scrolled { up: true });
                    }
                } else if vk == 0x22 || vk == 0x28 {
                    if let Some(tx) = EVENT_TX.get() {
                        let _ = tx.send(HookEvent::Scrolled { up: false });
                    }
                } else {
                    let now_ms = GetTickCount64() as i64;
                    let prev_ms = LAST_KEY_MS.swap(now_ms, Ordering::Relaxed);
                    if now_ms - prev_ms > 2200 {
                        ALPHA_STREAK.store(0, Ordering::Relaxed);
                    }

                    // Letters A-Z (0x41..=0x5A)
                    if (0x41..=0x5A).contains(&vk) {
                        PENDING_KEYS.fetch_add(1, Ordering::Relaxed);
                        ALPHA_STREAK.fetch_add(1, Ordering::Relaxed);
                        // ~0.27 token per raw letter keystroke (approx 1 token / 3.7 chars)
                        PENDING_TOKENS_X100.fetch_add(27, Ordering::Relaxed);
                    } else if vk == VK_SPACE as u32 || vk == VK_RETURN as u32 {
                        PENDING_KEYS.fetch_add(1, Ordering::Relaxed);
                        let streak = ALPHA_STREAK.swap(0, Ordering::Relaxed);
                        // If a burst of 2..14 letters ends with Space/Enter (Chinese IME commit or word end),
                        // add a gentle IME token adjustment so Chinese typing feels accurate without reading IME text!
                        if (2..=14).contains(&streak) {
                            PENDING_TOKENS_X100.fetch_add(65, Ordering::Relaxed);
                        } else {
                            PENDING_TOKENS_X100.fetch_add(20, Ordering::Relaxed);
                        }
                    } else if (0x30..=0x39).contains(&vk)
                        || (0x60..=0x6F).contains(&vk)
                        || (0xBA..=0xC0).contains(&vk)
                        || (0xDB..=0xDF).contains(&vk)
                    {
                        // Numbers, punctuation, numpad
                        PENDING_KEYS.fetch_add(1, Ordering::Relaxed);
                        ALPHA_STREAK.store(0, Ordering::Relaxed);
                        PENDING_TOKENS_X100.fetch_add(30, Ordering::Relaxed);
                    }
                }
            }
        }
    }

    CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
}
