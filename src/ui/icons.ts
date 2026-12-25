/**
 * Symbole der 3D-Menues: 12 Waffen/Evolutionen, 6 Powerups, 4 Sammelstuecke.
 * Echte Renderings liegen unter src/ui/icons/<id>.png (Schmiede-Modus "bild",
 * gleiches Licht, freigestellt). Fehlt eine Datei, greift ein gezeichnetes
 * Ersatzsymbol im selben Goldton, damit Build und Tests nie brechen.
 */
// @ts-ignore — Vite-Makro (ohne vite/client-Typen, Muster der Test-Fixtures)
const RENDERED = import.meta.glob("./icons/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

export const WEAPON_ICON_IDS = [
  "ember", "flail", "frost", "thorn", "storm", "lantern",
  "phoenix", "wrath_pendulum", "eternal_winter", "thorn_storm", "thunder_seal", "soul_beacon",
] as const;
export const PASSIVE_ICON_IDS = ["boots", "tome", "heart", "charm", "whetstone", "hourglass"] as const;
export const PICKUP_ICON_IDS = ["gem_small", "gem_medium", "gem_large", "heal"] as const;
export const ALL_ICON_IDS = [...WEAPON_ICON_IDS, ...PASSIVE_ICON_IDS, ...PICKUP_ICON_IDS] as const;

const GOLD = "#ffd596";
const GOLD_DIM = "#c98f4a";
const DARK = "#1a120b";

function svgWrap(inner: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function flamePath(): string {
  return `<path d="M32 5c3 11 13 15 13 27 0 10-6 18-13 18s-13-8-13-18c0-7 4-11 7-15 1 6 3 8 6 9-2-9 0-15 0-21z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M32 30c3 5 6 7 6 12 0 5-3 7-6 7s-6-2-6-7c0-4 3-6 6-12z" fill="${GOLD}"/>`;
}

const FALLBACK: Record<string, string> = {
  ember: svgWrap(flamePath()),
  phoenix: svgWrap(`<path d="M12 50c8-26 26-40 42-42-4 10-10 15-17 20 8-2 14-2 18 0-7 5-13 9-19 12 5 1 9 3 12 6-12 2-25 4-36 4z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M25 47c6-10 14-17 22-22" stroke="${GOLD}" stroke-width="2.5" fill="none"/>`),
  flail: svgWrap(`<path d="M12 12l22 22" stroke="${GOLD}" stroke-width="4" stroke-linecap="round"/><circle cx="44" cy="44" r="12" fill="${DARK}" stroke="${GOLD}" stroke-width="3"/><path d="M38 34l-3-6M44 30v-6M50 34l5-5M54 44h6M50 52l4 5M38 52l-3 5M34 44h-6" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`),
  wrath_pendulum: svgWrap(`<path d="M32 6v22" stroke="${GOLD_DIM}" stroke-width="4"/><path d="M32 26c-14 6-20 20-10 30 8 7 20 2 22-8 2-8-4-16-12-22z" fill="${DARK}" stroke="${GOLD}" stroke-width="3"/><path d="M32 36c-6 4-8 10-4 15 4 3 9 1 10-4 1-4-2-8-6-11z" fill="${GOLD}"/>`),
  frost: svgWrap(`<path d="M32 6l6 14 12-6-6 14 14 4-14 6 6 14-12-8-6 14-6-14-12 8 6-14-14-6 14-4-6-14 12 6z" fill="${DARK}" stroke="${GOLD}" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 18v28M20 26l24 12M44 26L20 38" stroke="${GOLD}" stroke-width="2" opacity=".8"/>`),
  eternal_winter: svgWrap(`<path d="M12 40l8-20 12 8 12-8 8 20-10 14H22z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M22 42l10 6 10-6M32 48V32M26 32l6-5 6 5" stroke="${GOLD}" stroke-width="2.5" fill="none"/>`),
  thorn: svgWrap(`<path d="M10 52L54 10M20 50l-8 6M26 42l-9 2M34 34l-8 1M42 26l-8 1M50 18l-8 1M18 42l8-3M26 34l8-3M34 26l8-3M42 18l8-3" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`),
  thorn_storm: svgWrap(`<path d="M32 8c4 8 10 10 16 8-2 8 2 14 8 16-6 4-8 10-6 18-8-2-14 2-18 8-4-6-10-10-18-8 2-8 0-14-6-18 6-2 10-8 8-16 6 2 12 0 16-8z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M32 18v28M22 26l20 12M42 26L22 38" stroke="${GOLD}" stroke-width="2"/>`),
  storm: svgWrap(`<path d="M36 6L16 36h14l-4 22 22-32H34z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M32 24l-6 10h8l-4 10" stroke="${GOLD}" stroke-width="2" fill="none"/>`),
  thunder_seal: svgWrap(`<path d="M32 5l22 10v18c0 14-10 22-22 26C20 55 10 47 10 33V15z" fill="${DARK}" stroke="${GOLD}" stroke-width="3"/><path d="M35 18L22 36h9l-3 12 15-20h-9z" fill="${GOLD}"/>`),
  lantern: svgWrap(`<path d="M24 14h16M28 10h8M20 20h24l4 30H16z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M32 26c3 5 5 7 5 11 0 4-2 6-5 6s-5-2-5-6c0-4 2-6 5-11z" fill="${GOLD}"/>`),
  soul_beacon: svgWrap(`<path d="M22 26c0-8 4-12 10-12s10 4 10 12v18H22z" fill="${DARK}" stroke="${GOLD}" stroke-width="3"/><circle cx="27" cy="31" r="3" fill="${GOLD}"/><circle cx="37" cy="31" r="3" fill="${GOLD}"/><path d="M32 36v6M28 48h8M32 8c3 4 5 6 5 9 0 3-2 5-5 5s-5-2-5-5c0-3 2-5 5-9z" fill="${GOLD}"/>`),
  boots: svgWrap(`<path d="M20 10h14v22l14 8c4 2 6 5 6 9v5H20z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M20 46h34M24 22h10" stroke="${GOLD}" stroke-width="3"/>`),
  tome: svgWrap(`<path d="M10 14c8-3 15-3 22 2 7-5 14-5 22-2v36c-8-3-15-3-22 2-7-5-14-5-22-2z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M32 16v36M18 22c4-1 7-1 10 1M18 30c4-1 7-1 10 1M36 23c3-2 6-2 10-1M36 31c3-2 6-2 10-1" stroke="${GOLD}" stroke-width="2" fill="none"/>`),
  heart: svgWrap(`<path d="M32 54S8 40 8 23c0-8 6-13 12-13 5 0 9 3 12 8 3-5 7-8 12-8 6 0 12 5 12 13 0 17-24 31-24 31z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M20 22c0-4 3-6 6-6" stroke="${GOLD}" stroke-width="2" fill="none"/>`),
  charm: svgWrap(`<path d="M18 8c4 12 9 16 14 16s10-4 14-16" fill="none" stroke="${GOLD_DIM}" stroke-width="3"/><path d="M32 24l16 12-16 22-16-22z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M22 38h20" stroke="${GOLD}" stroke-width="2"/><path d="M32 24v34" stroke="${GOLD_DIM}" stroke-width="2"/>`),
  whetstone: svgWrap(`<path d="M8 38l30-20 18 8-30 22z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M20 40l22-14M28 46l18-12" stroke="${GOLD_DIM}" stroke-width="2"/>`),
  hourglass: svgWrap(`<path d="M18 8h28M18 56h28M22 8c0 12 10 16 10 24s-10 12-10 24M42 8c0 12-10 16-10 24s10 12 10 24" fill="none" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M25 50c2-5 5-7 7-9 2 2 5 4 7 9z" fill="${GOLD}"/>`),
  gem_small: svgWrap(`<path d="M32 8l16 18-16 30L16 26z" fill="${DARK}" stroke="#9fd8ff" stroke-width="3" stroke-linejoin="round"/><path d="M32 8v48M16 26h32" stroke="#bfe6ff" stroke-width="1.5" opacity=".8"/>`),
  gem_medium: svgWrap(`<path d="M32 6l18 20-18 32L14 26z" fill="${DARK}" stroke="#a8f0c8" stroke-width="3" stroke-linejoin="round"/><path d="M32 6v52M14 26h36" stroke="#d0ffe4" stroke-width="1.5" opacity=".8"/>`),
  gem_large: svgWrap(`<path d="M32 4l20 22-20 34L12 26z" fill="${DARK}" stroke="#ff9c8c" stroke-width="3" stroke-linejoin="round"/><path d="M32 4v56M12 26h40" stroke="#ffc4b8" stroke-width="1.5" opacity=".8"/>`),
  heal: svgWrap(`<path d="M10 36c8-12 20-16 30-8 8-6 14-2 14 8 0 8-8 14-22 14-12 0-22-4-22-14z" fill="${DARK}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><path d="M20 34c6-4 12-4 18 0M24 42h14" stroke="${GOLD}" stroke-width="2" fill="none"/>`),
};

function globKey(id: string): string {
  return `./icons/${id}.png`;
}

/** Bild-URL eines Symbols (Rendering, sonst Ersatzsymbol). */
export function iconUrl(id: string): string {
  const rendered = RENDERED[globKey(id)];
  if (rendered) return rendered;
  return FALLBACK[id] ?? FALLBACK.ember;
}

/** Hat dieses Symbol ein echtes Rendering? (Beleg/Tests) */
export function hasRenderedIcon(id: string): boolean {
  return Boolean(RENDERED[globKey(id)]);
}

export function renderedIconCount(): number {
  return Object.keys(RENDERED).length;
}

/** Fertiges <img>-Tag (alt-Text fuer Screenreader). */
export function iconImg(id: string, alt: string, cls = ""): string {
  const safeAlt = alt.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<img src="${iconUrl(id)}" alt="${safeAlt}"${cls ? ` class="${cls}"` : ""} draggable="false">`;
}
