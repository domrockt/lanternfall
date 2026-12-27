/**
 * TABLET K553: Titelmaterial parallel zum Boot laden.
 *
 * Der Titel braucht nur den festen Friedhof, Boden-KTX2, die Heldin Mira und
 * Manifeste. Diese Dateien werden hier beim App-Start (vor Renderer/Modulen)
 * angestossen und als fertige ArrayBuffer vorgehalten; die vorhandenen Loader
 * fragen dieselben URLs per fetch() ab und bekommen die Bytes ohne zweite
 * Netzanfrage. Kein zusaetzliches Asset, keine Umrechnung.
 */
const TITEL_URLS = [
  "/v2/orte/friedhof.titel.bin",
  "/v2/orte/friedhof-atlas.ktx2",
  "/v2/orte/friedhof.maske.bin",
  "/v2/textures/ground/moor_color.ktx2",
  "/v2/struktur/moor_nrh_leer.ktx2",
  "/v2/figures3d/mira/model.tablet.glb",
  "/v2/figures3d/mira/albedo.ktx2",
  "/v2/figures3d/mira/normal.ktx2",
  "/v2/figures3d/mira/roughness.ktx2",
  "/v2/figures3d/manifest.json",
  "/v2/figures3d/anim-meta.json",
  "/v2/figures3d/tablet-maps.json",
];

interface Vorrat {
  status: number;
  statusText: string;
  headers: [string, string][];
  buf: ArrayBuffer;
}

let installiert = false;
let vorrat: Map<string, Promise<Vorrat>> | null = null;

function pfadVon(url: string): string {
  try {
    const u = new URL(url, typeof location !== "undefined" ? location.href : "http://local/");
    return u.pathname;
  } catch {
    return url.split("?")[0];
  }
}

export function starteTitelVorladen(): void {
  if (installiert || typeof window === "undefined" || typeof globalThis.fetch !== "function") return;
  installiert = true;
  const orig = globalThis.fetch.bind(globalThis);
  const cache = new Map<string, Promise<Vorrat>>();
  vorrat = cache;
  const vorab = (window as unknown as { __lfTitelVorrat?: Record<string, Promise<Vorrat | null>> }).__lfTitelVorrat;
  const laden = (url: string): Promise<Vorrat> => {
    const key = pfadVon(url);
    let p = cache.get(key);
    if (!p) {
      const alt = vorab?.[key];
      if (alt) {
        p = alt.then((v) => {
          if (v) return v;
          return orig(url).then(async (res) => {
            const buf = await res.arrayBuffer();
            const headers: [string, string][] = [];
            res.headers.forEach((x, k) => headers.push([k, x]));
            return { status: res.status, statusText: res.statusText, headers, buf };
          });
        });
      } else {
        p = orig(url).then(async (res) => {
          const buf = await res.arrayBuffer();
          const headers: [string, string][] = [];
          res.headers.forEach((v, k) => headers.push([k, v]));
          return { status: res.status, statusText: res.statusText, headers, buf };
        });
      }
      p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
      cache.set(key, p);
    }
    return p;
  };
  // Nur die Titel-URLs abfangen; alles andere laeuft unveraendert durch die
  // bestehende Fetch-Schlange.
  const wrapper = function lfFetchVorladen(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const key = pfadVon(url);
    if (!TITEL_URLS.includes(key)) return orig(input as RequestInfo, init);
    return laden(url).then((v) => new Response(v.buf, { status: v.status, statusText: v.statusText, headers: v.headers }));
  };
  globalThis.fetch = wrapper as typeof fetch;
  for (const u of TITEL_URLS) void laden(u).catch(() => {});
}

export function titelVorladenAktiv(): boolean {
  return vorrat !== null;
}
