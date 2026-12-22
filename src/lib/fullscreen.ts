// Full screen for the whole page. iPhone's Safari has none for pages: there the caller's own fixed layer covers
// the app, and `supported` is false so no button promises more. Older iPads only know the webkit- names.
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };

const doc = () => document as WebkitDocument;

export const fullscreen = {
  supported: () => !!(doc().fullscreenEnabled ?? doc().webkitFullscreenEnabled),
  active: () => !!(doc().fullscreenElement ?? doc().webkitFullscreenElement),
  /** Only works from a click, tap or key press. */
  enter() {
    if (!fullscreen.supported() || fullscreen.active()) return;
    const el = document.documentElement as WebkitElement;
    // Refused (a browser setting, an embedded page): the fixed layer still fills the window.
    if (el.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    else el.webkitRequestFullscreen?.();
  },
  exit() {
    if (!fullscreen.active()) return;
    if (doc().exitFullscreen) doc().exitFullscreen().catch(() => {});
    else doc().webkitExitFullscreen?.();
  },
  subscribe(cb: () => void) {
    document.addEventListener("fullscreenchange", cb);
    document.addEventListener("webkitfullscreenchange", cb);
    return () => {
      document.removeEventListener("fullscreenchange", cb);
      document.removeEventListener("webkitfullscreenchange", cb);
    };
  },
};
