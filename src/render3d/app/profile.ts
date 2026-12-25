/** PC/Tablet-Schalter an EINER Stelle: Profil, Aufloesungsfaktoren und HUD-Layout. */
import * as THREE from "three";

export interface Profile {
  readonly tablet: boolean;
  readonly probe: boolean;
  readonly dbg: string | null;
  readonly resFactor: number;
  readonly usePost: boolean;
  readonly prewarmOn: boolean;
  readonly dynResDefault: boolean;
  readonly quality: "pc" | "tablet" | "ultra";
  readonly ultra: boolean;
}

/** Liest ?quality=tablet|ultra an genau dieser Stelle — Module fragen nur ctx.profile.tablet/ultra. */
export function createProfile(q: URLSearchParams): Profile {
  const requested = q.get("quality");
  let quality: "pc" | "tablet" | "ultra" =
    requested === "tablet" ? "tablet" : requested === "ultra" ? "ultra" : "pc";
  // Windows-Fassung: Ultra ist Standard, Umschalter (Titelleiste) legt "pc" im Benutzerordner ab.
  if (quality === "ultra" && typeof window !== "undefined") {
    try {
      if (window.localStorage?.getItem("lanternfall-windows-quality") === "pc") quality = "pc";
    } catch { /* Privacy/Sandbox: Standard bleibt ultra */ }
  }
  const tablet = quality === "tablet";
  return {
    tablet,
    ultra: quality === "ultra",
    probe: q.get("probe") === "1",
    dbg: q.get("dbg"),
    resFactor: resFactorFromQuery(q.get("res")),
    usePost: q.get("post") !== "0",
    prewarmOn: q.get("prewarm") !== "0",
    dynResDefault: q.get("dynres") !== "0",
    quality,
  };
}

export const MAX_SURFACE_W = 2560;
export const MAX_SURFACE_H = 1600;
export const RES_FACTOR_MIN = 0.5;
export const RES_FACTOR_MAX = 1;
/** Untergrenze der Zeichenflaeche (K120: Tablet 0.5 = 1280x800; ?res 0.5..1). */
export const SURFACE_FACTOR_MIN = 0.5;

/** HUD-Kern-Messlatte (K0): die HP-Box der hud-core-Zone ist 9 Content-px hoch. */
export const HUD_HP_BOX_CONTENT_PX = 9;
/** Lesbarkeitsgrenze (Briefing/Karte #34018): HUD-Kern >= 8 CSS-px. */
export const HUD_MIN_HP_CSS_PX = 8;

/** `?res=` als Faktor 0.5..1 (Default 1). Unbekannt -> Warnung + 1. */
export function resFactorFromQuery(value: string | null): number {
  if (value === null || value === "") return 1;
  const n = Number(value);
  if (Number.isFinite(n) && n >= RES_FACTOR_MIN && n <= RES_FACTOR_MAX) return n;
  console.warn(`?res=${value} ungueltig — erlaubt: Faktor ${RES_FACTOR_MIN}..${RES_FACTOR_MAX}; verwende 1`);
  return 1;
}

/** Zeichenflaeche: Fenster-CSS x DPR x Faktor, auf 2560x1600 begrenzt (Seitenverhaeltnis bleibt). */
export function surfaceSizeFor(
  cssW: number, cssH: number, dpr: number, factor = 1,
): { w: number; h: number } {
  const wCss = Math.max(1, Number.isFinite(cssW) ? cssW : 1);
  const hCss = Math.max(1, Number.isFinite(cssH) ? cssH : 1);
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const f = Math.max(SURFACE_FACTOR_MIN, Math.min(RES_FACTOR_MAX, Number.isFinite(factor) ? factor : 1));
  let w = Math.max(1, Math.round(wCss * d * f));
  let h = Math.max(1, Math.round(hCss * d * f));
  const cap = Math.min(1, MAX_SURFACE_W / w, MAX_SURFACE_H / h);
  w = Math.max(1, Math.round(w * cap));
  h = Math.max(1, Math.round(h * cap));
  return { w, h };
}

/** HUD-Layout unabhaengig von der Szenenaufloesung: Canvas in Anzeige-Geraete-
 *  pixeln (max 2560x1600), Inhalt auf 1280x720-Referenzproportion (CSS-Hoehe/720)
 *  und Zeichenskala = Backing/Inhalt (scharf statt Nearest-ganzzahlig). */
export function hudCssLayout(
  cssW: number, cssH: number, dpr: number,
): { backingW: number; backingH: number; contentW: number; contentH: number; drawScale: number; cssScale: number } {
  const wCss = Math.max(1, Number.isFinite(cssW) ? cssW : 1);
  const hCss = Math.max(1, Number.isFinite(cssH) ? cssH : 1);
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  let bw = Math.max(1, Math.round(wCss * d));
  let bh = Math.max(1, Math.round(hCss * d));
  const cap = Math.min(1, MAX_SURFACE_W / bw, MAX_SURFACE_H / bh);
  bw = Math.max(1, Math.round(bw * cap));
  bh = Math.max(1, Math.round(bh * cap));
  const ui = Math.max(1, Math.min(wCss / 1280, hCss / 720));
  const contentW = Math.max(320, Math.round(wCss / ui));
  const contentH = Math.max(180, Math.round(hCss / ui));
  return {
    backingW: bw,
    backingH: bh,
    contentW,
    contentH,
    drawScale: bw / contentW,
    cssScale: wCss / bw,
  };
}


