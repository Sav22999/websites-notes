//! What the windows need from macOS and Tauri does not offer
use objc2::{define_class, ffi, msg_send, rc::Retained, runtime::AnyObject, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSEvent, NSTrackingArea, NSTrackingAreaOptions, NSView, NSWindow};
use objc2_foundation::{NSObject, NSRect, NSString};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

fn with_view(window: &WebviewWindow, action: impl FnOnce(&NSWindow, &NSView) + Send + 'static) -> Result<(), String> {
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let Ok(pointer) = target.ns_window() else { return };
            // SAFETY: on the main thread, with the pointer of a window which `target` keeps open
            let window = unsafe { &*pointer.cast::<NSWindow>() };
            if let Some(view) = window.contentView() {
                action(window, &view);
            }
        })
        .map_err(|error| error.to_string())
}

pub fn draw_again(window: &WebviewWindow) -> Result<(), String> {
    with_view(window, |_, view| view.setNeedsDisplay(true))
}

/// The shadow of a transparent window keeps the first shape which was drawn in it, until it is asked again
pub fn refresh_shadow(window: &WebviewWindow) -> Result<(), String> {
    with_view(window, |window, _| window.invalidateShadow())
}

define_class!(
    // SAFETY: NSObject asks nothing to its subclasses, and this one has no Drop
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = (AppHandle, String)]
    struct PointerWatcher;

    impl PointerWatcher {
        #[unsafe(method(mouseEntered:))]
        fn entered(&self, _event: &NSEvent) {
            self.tell(true);
        }

        #[unsafe(method(mouseExited:))]
        fn exited(&self, _event: &NSEvent) {
            self.tell(false);
        }
    }
);

impl PointerWatcher {
    fn new(app: AppHandle, label: String, main_thread: MainThreadMarker) -> Retained<Self> {
        let this = Self::alloc(main_thread).set_ivars((app, label));
        // SAFETY: init of NSObject
        unsafe { msg_send![super(this), init] }
    }

    fn tell(&self, over: bool) {
        let (app, label) = self.ivars();
        let _ = app.emit_to(label, "pointer-over", over);
    }
}

/// A page knows where the pointer is only while its window is in use. This tells it also in the other cases, and shows `tooltip`
pub fn watch_pointer(window: &WebviewWindow, tooltip: Option<String>) -> Result<(), String> {
    static WATCHER: u8 = 0;
    let (app, label) = (window.app_handle().clone(), window.label().to_string());
    with_view(window, move |window, view| {
        window.setAllowsToolTipsWhenApplicationIsInactive(true);
        view.setToolTip(tooltip.map(|text| NSString::from_str(&text)).as_deref());
        let Some(main_thread) = MainThreadMarker::new() else { return };
        let object = std::ptr::from_ref(view).cast::<AnyObject>().cast_mut();
        let key = std::ptr::from_ref(&WATCHER).cast();
        // SAFETY: the view is alive. It keeps the watcher as long as it lives, since the tracking area does not
        unsafe {
            if !ffi::objc_getAssociatedObject(object, key).is_null() {
                return;
            }
            let watcher = PointerWatcher::new(app, label, main_thread);
            ffi::objc_setAssociatedObject(object, key, Retained::as_ptr(&watcher).cast_mut().cast(), ffi::OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            let options = NSTrackingAreaOptions::MouseEnteredAndExited | NSTrackingAreaOptions::ActiveAlways | NSTrackingAreaOptions::InVisibleRect;
            let area = NSTrackingArea::initWithRect_options_owner_userInfo(NSTrackingArea::alloc(), NSRect::ZERO, options, Some(&watcher), None);
            view.addTrackingArea(&area);
        }
    })
}
