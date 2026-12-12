// Keep the platform registration lifetime separate from the action routing so
// transitions can be tested without acquiring system-wide shortcuts.
#[cfg(any(windows, target_os = "macos", test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Action {
    ToggleGhost,
    ToggleVisibility,
    FocusUrgent,
}

#[cfg(any(windows, target_os = "macos", test))]
fn action_for_id(id: u32) -> Option<Action> {
    match id {
        1 => Some(Action::ToggleGhost),
        2 => Some(Action::ToggleVisibility),
        3 => Some(Action::FocusUrgent),
        _ => None,
    }
}

#[cfg(any(windows, target_os = "macos"))]
fn dispatch(app: &tauri::AppHandle, id: u32) {
    let result = match action_for_id(id) {
        Some(Action::ToggleGhost) => crate::toggle_ghost_mode(app),
        Some(Action::ToggleVisibility) => crate::toggle_pet_visibility(app),
        Some(Action::FocusUrgent) => crate::focus_most_urgent_session(app).map(|_| ()),
        None => return,
    };
    if let Err(error) = result {
        eprintln!("BossCat hotkey action failed: {error}");
    }
}

#[cfg(any(windows, target_os = "macos", test))]
fn update_registration<T>(
    slot: &mut Option<T>,
    enabled: bool,
    start: impl FnOnce() -> Result<T, String>,
    stop: impl FnOnce(&mut T) -> Result<(), String>,
) -> Result<bool, String> {
    if enabled {
        if slot.is_none() {
            *slot = Some(start()?);
        }
    } else if let Some(registration) = slot.as_mut() {
        stop(registration)?;
        *slot = None;
    }
    Ok(slot.is_some())
}

pub fn set_enabled(app: &tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    platform::set_enabled(app, enabled)
}

pub fn shutdown(app: &tauri::AppHandle) {
    if let Err(error) = set_enabled(app, false) {
        eprintln!("BossCat hotkey shutdown failed: {error}");
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::{dispatch, update_registration};
    use std::{cell::RefCell, ffi::c_void, ptr, sync::mpsc};

    pub(super) const EVENT_CLASS: u32 = u32::from_be_bytes(*b"keyb");
    pub(super) const EVENT_KIND: u32 = 5;
    pub(super) const DIRECT_OBJECT: u32 = u32::from_be_bytes(*b"----");
    pub(super) const HOTKEY_TYPE: u32 = u32::from_be_bytes(*b"hkid");
    pub(super) const MODIFIERS: u32 = (1 << 11) | (1 << 9);
    pub(super) const KEY_G: u32 = 0x05;
    pub(super) const KEY_B: u32 = 0x0b;
    pub(super) const KEY_N: u32 = 0x2d;
    const SIGNATURE: u32 = u32::from_be_bytes(*b"Bcat");

    // Carbon headers use #pragma pack(push, 2), including on 64-bit macOS.
    #[repr(C, packed(2))]
    pub(super) struct EventTypeSpec {
        event_class: u32,
        event_kind: u32,
    }

    #[repr(C, packed(2))]
    #[derive(Clone, Copy)]
    pub(super) struct EventHotKeyID {
        signature: u32,
        id: u32,
    }

    // Check field offsets as well as sizes: these structs cross the C ABI.
    const _: () = {
        assert!(std::mem::offset_of!(EventTypeSpec, event_class) == 0);
        assert!(std::mem::offset_of!(EventTypeSpec, event_kind) == 4);
        assert!(std::mem::offset_of!(EventHotKeyID, signature) == 0);
        assert!(std::mem::offset_of!(EventHotKeyID, id) == 4);
    };

    type EventHandlerUPP = unsafe extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32;

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn GetApplicationEventTarget() -> *mut c_void;
        fn InstallEventHandler(
            target: *mut c_void,
            handler: EventHandlerUPP,
            num_types: usize,
            list: *const EventTypeSpec,
            user_data: *mut c_void,
            out_ref: *mut *mut c_void,
        ) -> i32;
        fn RemoveEventHandler(handler: *mut c_void) -> i32;
        fn GetEventParameter(
            event: *mut c_void,
            name: u32,
            desired_type: u32,
            actual_type: *mut u32,
            buffer_size: usize,
            actual_size: *mut usize,
            data: *mut c_void,
        ) -> i32;
        fn RegisterEventHotKey(
            code: u32,
            modifiers: u32,
            id: EventHotKeyID,
            target: *mut c_void,
            options: u32,
            out_ref: *mut *mut c_void,
        ) -> i32;
        fn UnregisterEventHotKey(hotkey: *mut c_void) -> i32;
    }

    struct Registration {
        hotkeys: [*mut c_void; 3],
        handler: *mut c_void,
        // Box gives the C callback a stable address until the handler is removed.
        app: Option<Box<tauri::AppHandle>>,
    }

    impl Drop for Registration {
        fn drop(&mut self) {
            // All creation and destruction happens inside run_on_main_thread.
            unsafe {
                for hotkey in &mut self.hotkeys {
                    if !hotkey.is_null() {
                        let status = UnregisterEventHotKey(*hotkey);
                        if status != 0 {
                            eprintln!("BossCat could not unregister hotkey ({status})");
                        }
                        *hotkey = ptr::null_mut();
                    }
                }
                if !self.handler.is_null() {
                    let status = RemoveEventHandler(self.handler);
                    if status != 0 {
                        // Keep callback data alive if Carbon still owns the handler.
                        eprintln!("BossCat could not remove hotkey handler ({status})");
                        if let Some(app) = self.app.take() {
                            let _ = Box::leak(app);
                        }
                    }
                }
            }
        }
    }

    thread_local! {
        static REGISTRATION: RefCell<Option<Registration>> = const { RefCell::new(None) };
    }

    unsafe extern "C" fn handle_event(
        _handler: *mut c_void,
        event: *mut c_void,
        user_data: *mut c_void,
    ) -> i32 {
        // Never unwind through the Carbon ABI, including during application exit.
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let mut id = EventHotKeyID {
                signature: 0,
                id: 0,
            };
            let status = GetEventParameter(
                event,
                DIRECT_OBJECT,
                HOTKEY_TYPE,
                ptr::null_mut(),
                std::mem::size_of::<EventHotKeyID>(),
                ptr::null_mut(),
                (&mut id as *mut EventHotKeyID).cast(),
            );
            if status != 0 || id.signature != SIGNATURE || user_data.is_null() {
                return -9874; // eventNotHandledErr
            }
            dispatch(&*user_data.cast::<tauri::AppHandle>(), id.id);
            0
        }))
        .unwrap_or(-9874)
    }

    fn register(app: tauri::AppHandle) -> Result<Registration, String> {
        let mut registration = Registration {
            hotkeys: [ptr::null_mut(); 3],
            handler: ptr::null_mut(),
            app: Some(Box::new(app)),
        };
        unsafe {
            let target = GetApplicationEventTarget();
            let event_type = EventTypeSpec {
                event_class: EVENT_CLASS,
                event_kind: EVENT_KIND,
            };
            let status = InstallEventHandler(
                target,
                handle_event,
                1,
                &event_type,
                (&mut **registration
                    .app
                    .as_mut()
                    .ok_or("Missing shortcut callback data")?
                    as *mut tauri::AppHandle)
                    .cast(),
                &mut registration.handler,
            );
            if status != 0 {
                return Err(format!(
                    "Could not install global shortcut handler ({status})"
                ));
            }
            for (index, key) in [KEY_G, KEY_B, KEY_N].into_iter().enumerate() {
                let status = RegisterEventHotKey(
                    key,
                    MODIFIERS,
                    EventHotKeyID {
                        signature: SIGNATURE,
                        id: index as u32 + 1,
                    },
                    target,
                    0,
                    &mut registration.hotkeys[index],
                );
                if status != 0 {
                    let key = ["G", "B", "N"][index];
                    return Err(format!(
                        "Option+Shift+{key} is unavailable; another app may be using it ({status})"
                    ));
                }
            }
        }
        Ok(registration)
    }

    pub(super) fn set_enabled(app: &tauri::AppHandle, enabled: bool) -> Result<bool, String> {
        let handle = app.clone();
        let (send, receive) = mpsc::sync_channel(1);
        // Tauri executes this immediately if already on the main thread.
        app.run_on_main_thread(move || {
            let result = REGISTRATION.with(|slot| {
                update_registration(
                    &mut slot.borrow_mut(),
                    enabled,
                    || register(handle),
                    |_| Ok(()),
                )
            });
            let _ = send.send(result);
        })
        .map_err(|e| e.to_string())?;
        receive
            .recv()
            .map_err(|_| "Global shortcut registration interrupted".to_string())?
    }
}

#[cfg(windows)]
mod platform {
    use super::{dispatch, update_registration};
    use std::{
        ffi::c_void,
        ptr,
        sync::{mpsc, Mutex},
        thread::{self, JoinHandle},
    };

    pub(super) const MODIFIERS: u32 = 0x0001 | 0x0004 | 0x4000;
    pub(super) const KEY_G: u32 = 0x47;
    pub(super) const KEY_B: u32 = 0x42;
    pub(super) const KEY_N: u32 = 0x4e;
    const WM_HOTKEY: u32 = 0x0312;
    const WM_QUIT: u32 = 0x0012;

    #[repr(C)]
    #[derive(Default)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct Message {
        hwnd: *mut c_void,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        point: Point,
        private: u32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterHotKey(window: *mut c_void, id: i32, modifiers: u32, key: u32) -> i32;
        fn UnregisterHotKey(window: *mut c_void, id: i32) -> i32;
        fn GetMessageW(message: *mut Message, window: *mut c_void, min: u32, max: u32) -> i32;
        fn PeekMessageW(
            message: *mut Message,
            window: *mut c_void,
            min: u32,
            max: u32,
            remove: u32,
        ) -> i32;
        fn PostThreadMessageW(thread: u32, message: u32, w_param: usize, l_param: isize) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentThreadId() -> u32;
    }

    struct Registration {
        thread_id: u32,
        worker: Option<JoinHandle<()>>,
    }
    static REGISTRATION: Mutex<Option<Registration>> = Mutex::new(None);

    fn register(app: tauri::AppHandle) -> Result<Registration, String> {
        let (send, receive) = mpsc::sync_channel(1);
        let worker = thread::Builder::new().name("bosscat-hotkeys".into()).spawn(move || {
            unsafe {
                let mut message = Message::default();
                // Explicitly create the queue before publishing its ID for shutdown.
                PeekMessageW(&mut message, ptr::null_mut(), 0, 0, 0);
                for (id, key) in [(1, KEY_G), (2, KEY_B), (3, KEY_N)] {
                    if RegisterHotKey(ptr::null_mut(), id, MODIFIERS, key) == 0 {
                        let error = std::io::Error::last_os_error();
                        for previous in 1..id { UnregisterHotKey(ptr::null_mut(), previous); }
                        let key = ["G", "B", "N"][(id - 1) as usize];
                        let _ = send.send(Err(format!("Alt+Shift+{key} is unavailable; another app may be using it ({error})")));
                        return;
                    }
                }
                if send.send(Ok(GetCurrentThreadId())).is_ok() {
                    loop {
                        let result = GetMessageW(&mut message, ptr::null_mut(), 0, 0);
                        if result <= 0 { break; }
                        if message.message == WM_HOTKEY {
                            let handle = app.clone();
                            let id = message.w_param as u32;
                            // Do not block the message loop on a UI action during shutdown.
                            let _ = app.run_on_main_thread(move || dispatch(&handle, id));
                        }
                    }
                }
                UnregisterHotKey(ptr::null_mut(), 1);
                UnregisterHotKey(ptr::null_mut(), 2);
                UnregisterHotKey(ptr::null_mut(), 3);
            }
        }).map_err(|e| format!("Could not start global shortcut thread: {e}"))?;
        match receive.recv() {
            Ok(Ok(thread_id)) => Ok(Registration {
                thread_id,
                worker: Some(worker),
            }),
            result => {
                let _ = worker.join();
                Err(match result {
                    Ok(Err(error)) => error,
                    _ => "Global shortcut registration interrupted".into(),
                })
            }
        }
    }

    fn stop(registration: &mut Registration) -> Result<(), String> {
        if let Some(worker) = &registration.worker {
            if !worker.is_finished()
                && unsafe { PostThreadMessageW(registration.thread_id, WM_QUIT, 0, 0) } == 0
            {
                return Err(format!(
                    "Could not stop global shortcuts: {}",
                    std::io::Error::last_os_error()
                ));
            }
        }
        if let Some(worker) = registration.worker.take() {
            let _ = worker.join();
        }
        Ok(())
    }

    pub(super) fn set_enabled(app: &tauri::AppHandle, enabled: bool) -> Result<bool, String> {
        let mut slot = REGISTRATION
            .lock()
            .map_err(|_| "Global shortcuts unavailable")?;
        if slot.as_ref().is_some_and(|registration| {
            registration
                .worker
                .as_ref()
                .is_some_and(JoinHandle::is_finished)
        }) {
            if let Some(mut old) = slot.take() {
                stop(&mut old)?;
            }
        }
        update_registration(&mut slot, enabled, || register(app.clone()), stop)
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform {
    pub(super) fn set_enabled(_app: &tauri::AppHandle, _enabled: bool) -> Result<bool, String> {
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    #[test]
    fn action_routes_are_stable_and_unknown_ids_are_ignored() {
        assert_eq!(action_for_id(1), Some(Action::ToggleGhost));
        assert_eq!(action_for_id(2), Some(Action::ToggleVisibility));
        assert_eq!(action_for_id(3), Some(Action::FocusUrgent));
        for id in [0, 4, u32::MAX] {
            assert_eq!(action_for_id(id), None);
        }
    }

    #[test]
    fn repeated_enable_disable_is_idempotent() {
        let mut slot = None;
        let starts = Cell::new(0);
        let stops = Cell::new(0);
        for enabled in [false, false, true, true, false, false, true, false] {
            assert_eq!(
                update_registration(
                    &mut slot,
                    enabled,
                    || {
                        starts.set(starts.get() + 1);
                        Ok(())
                    },
                    |_| {
                        stops.set(stops.get() + 1);
                        Ok(())
                    }
                )
                .unwrap(),
                enabled
            );
        }
        assert_eq!(starts.get(), 2);
        assert_eq!(stops.get(), 2);
    }

    #[test]
    fn failed_registration_does_not_claim_enabled_and_can_be_retried() {
        let mut slot = None;
        assert!(update_registration(
            &mut slot,
            true,
            || Err::<(), _>("occupied".into()),
            |_| Ok(())
        )
        .is_err());
        assert!(slot.is_none());
        assert!(update_registration(&mut slot, true, || Ok(()), |_| Ok(())).unwrap());
        assert!(update_registration(&mut slot, false, || Ok(()), |_| Err("busy".into())).is_err());
        assert!(slot.is_some());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn carbon_constants_and_layout_match_sdk() {
        use platform::*;
        assert_eq!(EVENT_CLASS, 0x6b65_7962);
        assert_eq!(EVENT_KIND, 5);
        assert_eq!(DIRECT_OBJECT, 0x2d2d_2d2d);
        assert_eq!(HOTKEY_TYPE, 0x686b_6964);
        assert_eq!(MODIFIERS, 2560);
        assert_eq!((KEY_G, KEY_B, KEY_N), (5, 11, 45));
        assert_eq!(std::mem::size_of::<EventHotKeyID>(), 8);
        assert_eq!(std::mem::align_of::<EventHotKeyID>(), 2);
        assert_eq!(std::mem::size_of::<EventTypeSpec>(), 8);
        assert_eq!(std::mem::align_of::<EventTypeSpec>(), 2);
    }

    #[cfg(windows)]
    #[test]
    fn windows_constants_match_system_shortcuts() {
        assert_eq!(platform::MODIFIERS, 0x4005);
        assert_eq!(
            (platform::KEY_G, platform::KEY_B, platform::KEY_N),
            (0x47, 0x42, 0x4e)
        );
    }
}
