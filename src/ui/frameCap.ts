/**
 * Bildraten-Deckel fuer den 3D-Renderer (Menue-Option 30/60/Auto).
 * 30 FPS: jeder zweite vsync-Tick wird uebersprungen (ruhiger 30er-Takt);
 * 60 FPS und Auto: direktes requestAnimationFrame. Die Option wird nur bei
 * Aenderung gelesen (kein getSettings()-Objekt je Frame).
 */
import { getSettings, onSettingsChanged } from "../audio/settings";
import { probeDeviceNode, resolveFpsLimit } from "../logic/fps-cap";

let limit: number | null = null;
let lastRender = 0;
let active = false;
let pendingFn: ((now: number) => void) | null = null;
let initialized = false;

function currentLimit(): number | null {
  const s = getSettings();
  return resolveFpsLimit(s.fps, probeDeviceNode());
}

export function refreshFrameCap(): void {
  limit = currentLimit();
  initialized = true;
}

if (typeof window !== "undefined") {
  refreshFrameCap();
  onSettingsChanged(() => refreshFrameCap());
}

/** Naechsten vsync-Tick anfordern ohne FPS-Deckel (Tablet-Takt hat eigenes
 *  30-FPS-Zeitfenster, das sonst mit dem Deckel kollidiert). */
export function requestVsyncFrame(fn: (now: number) => void): number {
  return window.requestAnimationFrame(fn);
}

/** Naechsten Frame anfordern; bei 30 FPS wird jeder zweite vsync uebersprungen. */
export function requestCappedFrame(fn: (now: number) => void): void {
  if (!initialized) refreshFrameCap();
  pendingFn = fn;
  if (active) return;
  active = true;
  const tick = (now: number): void => {
    const lim = limit;
    if (lim !== null && lim < 60) {
      const interval = 1000 / Math.max(1, lim);
      if (now - lastRender < interval - 4) {
        window.requestAnimationFrame(tick);
        return;
      }
      lastRender = now;
    }
    active = false;
    const f = pendingFn;
    pendingFn = null;
    f?.(now);
  };
  window.requestAnimationFrame(tick);
}
