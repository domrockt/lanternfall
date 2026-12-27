/**
 * STRUKTUR K355: FX-Atlas-Bilder (/v2/fx/*.png) erst nach dem Startpaket laden.
 * loadFxSpriteAtlas legt alle 75 Frames gleichzeitig an; die ersten 30 s
 * brauchen davon nur wenige. Bis der Atlas da ist, rendert FxLayer seinen
 * dokumentierten prozeduralen Fallback. Alle anderen Bilder (Portraits usw.)
 * laden unveraendert.
 */
let urspruenglich: typeof Image | null = null;
let frei = false;
const warten: Array<() => void> = [];

export function installiereBildAufschub(): void {
  if (urspruenglich || typeof window === "undefined" || typeof window.Image !== "function") return;
  const Orig = window.Image;
  urspruenglich = Orig;
  const Wrapped = function (this: unknown, w?: number, h?: number): HTMLImageElement {
    const img = new Orig(w, h);
    const desc = typeof HTMLImageElement !== "undefined"
      ? Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")
      : undefined;
    if (desc?.set && desc?.get) {
      Object.defineProperty(img, "src", {
        configurable: true,
        get() { return desc.get!.call(img); },
        set(v: string) {
          const sv = String(v);
          if (!frei && /\/v2\/fx\//.test(sv)) {
            warten.push(() => desc.set!.call(img, v));
            return;
          }
          desc.set!.call(img, v);
        },
      });
    }
    return img;
  } as unknown as typeof Image;
  Wrapped.prototype = Orig.prototype;
  (window as unknown as { Image: typeof Image }).Image = Wrapped;
}

/** Nach dem Startpaket: alle zurueckgehaltenen FX-Bilder laden. */
export function gibBilderFrei(): void {
  if (frei) return;
  frei = true;
  const liste = warten.splice(0);
  for (const f of liste) {
    try { f(); } catch { /* defensiv */ }
  }
}

/** K553: FX-Bilder gestaffelt freigeben (1 je Bild), damit die 75 Atlanten
 *  nicht in einem Bild dekodiert/gezeichnet werden (Longtask >400 ms). */
export function gibBilderFreiGestaffelt(proTakt = 1, abstandMs = 16): void {
  if (frei) return;
  frei = true;
  const tick = (): void => {
    let n = 0;
    while (n < proTakt && warten.length > 0) {
      const f = warten.shift()!;
      try { f(); } catch { /* defensiv */ }
      n++;
    }
    if (warten.length > 0 && typeof setTimeout === "function") setTimeout(tick, abstandMs);
  };
  tick();
}
