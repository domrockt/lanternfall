/**
 * Fetch-Schlange (STRUKTUR L7/K355):
 *  - Startpaket: fetch priority "high"
 *  - Rest (spaeter im Titel/Spiel): priority "low"
 *  - hoechstens 6 Anfragen gleichzeitig
 *  - K355: Ton (/sfx/) und fx-bake.json warten bis nach dem Startpaket;
 *    Tablet-Boden NRH (vom Tablet-Shader nicht gesampelt) wird durch ein
 *    1x1-Bild ersetzt, damit der 10-MB-PC-Rueckfall nicht ins Startpaket faellt.
 * Wird in boot.ts einmal als globales fetch installiert; alle Loader
 * (Figuren, KTX2, Props, GLB, JSON) laufen dadurch.
 */
export const MAX_GLEICHZEITIG = 6;

export type FetchPriority = "high" | "low" | "auto";

export interface FetchSchlangeOptionen {
  maxParallel?: number;
  istLaden?: () => boolean;
  /** Fuer Tests: Protokoll der Prioritaeten. */
  onStart?: (url: string, priority: FetchPriority) => void;
  /** K355: URLs, die bis zum Ende der Ladephase zurueckgehalten werden. */
  halten?: (url: string) => boolean;
  /** K355: Antwort ohne Netz (z. B. Tablet-NRH-Platzhalter). */
  vorab?: (url: string) => Response | null;
}

export function erstelleFetchSchlange(basis: typeof fetch, opts: FetchSchlangeOptionen = {}): typeof fetch {
  const max = Math.max(1, opts.maxParallel ?? MAX_GLEICHZEITIG);
  let aktiv = 0;
  const warteschlange: Array<() => void> = [];
  const gehalten: Array<() => void> = [];
  const istLaden = opts.istLaden ?? (() => true);
  const halteUrl = opts.halten ?? (() => false);
  const schlange = function lfFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const vor = opts.vorab?.(url) ?? null;
    if (vor) return Promise.resolve(vor);
    const extra = init as (RequestInit & { priority?: FetchPriority }) | undefined;
    const start = (): void => {
      const priority: FetchPriority = extra?.priority ?? (istLaden() ? "high" : "low");
      aktiv++;
      opts.onStart?.(url, priority);
      let p: Promise<Response>;
      try {
        p = basis(input, { ...(init ?? {}), priority } as RequestInit);
      } catch (e) {
        p = Promise.reject(e);
      }
      p.then(() => {}, () => {}).finally(() => {
        aktiv--;
        const next = warteschlange.shift();
        if (next) next();
      });
      p.then(resolve, reject);
    };
    let resolve!: (r: Response) => void;
    let reject!: (e: unknown) => void;
    const antwort = new Promise<Response>((res, rej) => { resolve = res; reject = rej; });
    if (halteUrl(url) && istLaden()) gehalten.push(start);
    else if (aktiv < max) start();
    else warteschlange.push(start);
    return antwort;
  } as typeof fetch;
  (schlange as unknown as { _freigeben?: () => void })._freigeben = () => {
    const liste = gehalten.splice(0);
    for (const s of liste) {
      if (aktiv < max) s();
      else warteschlange.push(s);
    }
  };
  return schlange;
}

let ladenAktiv = true;
let installiert = false;
let urspruenglichesFetch: typeof fetch | null = null;
let schlangeAktuell: typeof fetch | null = null;
let tabletProfil = false;

/** K355: Tablet-Profil fuer die NRH-Vermeidung setzen. */
export function setzeTabletProfil(an: boolean): void {
  tabletProfil = an;
}
/** K352: PC laedt die Rest-Ort-Modelle schon beim Laden (kein Rebuild im Spiel). */
export function istTabletProfil(): boolean {
  return tabletProfil;
}

export function setzeLadePhase(an: boolean): void {
  ladenAktiv = an;
  if (!an && schlangeAktuell) {
    (schlangeAktuell as unknown as { _freigeben?: () => void })._freigeben?.();
  }
}

export function istLadePhase(): boolean {
  return ladenAktiv;
}

// K355: Tablet-Bodenshader sampelt uGroundNRH nicht (Relief steckt in der
// Farbe). 1x1-PNG / 4x4-ASTC-KTX2 als gueltiger Platzhalter, kein Netz.
const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";
const KTX2_LEER = "q0tUWCAyMLueAAAAAAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABkAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAgMEBQYHCAkKCwwNDg8=";

function bytesAusBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function antwortMit(bytes: Uint8Array, typ: string): Response {
  return new Response(bytes as unknown as BodyInit, { status: 200, headers: { "content-type": typ } });
}

function nrhaPlatzhalter(url: string): Response | null {
  if (!tabletProfil) return null;
  if (!/\/v2\/textures\/ground\/moor_nrh\.(png|ktx2)(\?|$)/.test(url)) return null;
  return url.includes(".ktx2")
    ? antwortMit(bytesAusBase64(KTX2_LEER), "image/ktx2")
    : antwortMit(bytesAusBase64(PNG_1X1), "image/png");
}

/** K355: URLs, die bis zum Ende der Ladephase zurueckgehalten werden.
 *  Ort-Modelle und Teich-Texturen nur im Tablet-Profil (dort nicht im
 *  Startpaket); im PC-Profil warten Lade-Promises (groundProps/Props/Ort)
 *  darauf, ein Zurueckhalten wuerde das Laden stillstehen lassen. */
export function sollteHalten(url: string, tablet = false): boolean {
  if (/\/sfx\//.test(url) || /fx-bake\.json(\?|$)/.test(url)) return true;
  if (!tablet) return false;
  return /\/v2\/(props-v3\/(totholz|kiesel|stein-mittel)\.glb|textures\/ground\/mud\/)/.test(url);
}

/** Installiert die Schlange einmal als globales fetch (idempotent). */
export function installiereFetchSchlange(): void {
  if (installiert || typeof globalThis.fetch !== "function") return;
  installiert = true;
  urspruenglichesFetch = globalThis.fetch.bind(globalThis);
  schlangeAktuell = erstelleFetchSchlange(urspruenglichesFetch, {
    istLaden: () => ladenAktiv,
    halten: (url) => sollteHalten(url, tabletProfil),
    vorab: nrhaPlatzhalter,
  });
  globalThis.fetch = schlangeAktuell;
}

/** Nur fuer Tests/Diagnose: aktueller globaler Wrapper oder null. */
export function aktuelleFetchSchlange(): typeof fetch | null {
  return schlangeAktuell;
}
