/** K353 KNACKIG: Schalter fuer Normalenkarten-Rueckkehr (Bitmaske ?knorm=).
 *  1 = Mira, 2 = Gegner unter 6 m, 4 = Steine. Default alle an; 0 = aus. */
export const KNORM_MIRA = 1;
export const KNORM_GEGNER = 2;
export const KNORM_STEINE = 4;
/** Standard: Mira + Gegner unter 6 m + Steine. K359 Einzel-A/B am Redmi
 *  (4:05, default 28,68/29,22 ms vs ?knorm=7 28,83/28,76 ms): Steine kosten
 *  <=1 ms (im Rauschen -0,16 ms), daher jetzt standardmaessig an. */
export const KNORM_DEFAULT = KNORM_MIRA | KNORM_GEGNER | KNORM_STEINE;

/** K353 Nachschaerfung (Bikubisch + Unsharp): Tablet 0,55, PC 0,30.
 *  Klemmung begrenzt hellen Saum auf hoechstens +6 % / dunklen auf -6 %. */
export const KNACKIG_TABLET_SHARPEN = 0.55;
export const KNACKIG_PC_SHARPEN = 0.30;
export const KNACKIG_CLAMP_LO = 0.94;
export const KNACKIG_CLAMP_HI = 1.06;
/** Koernung: halbiert (vorher 0,004) und in nativer Groesse gerechnet. */
export const KNACKIG_GRAIN = 0.002;

/** JS-Spiegel des Schaerfungs-Kerns (Tests): e=Mitte, n/m/o/u=4 Diagonalen. */
export function knackigSharpen(
  e: readonly number[],
  n: readonly number[],
  m: readonly number[],
  o: readonly number[],
  u: readonly number[],
  amount: number,
): number[] {
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const lo = Math.min(e[c], n[c], m[c], o[c], u[c]);
    const hi = Math.max(e[c], n[c], m[c], o[c], u[c]);
    const mi = (n[c] + m[c] + o[c] + u[c]) * 0.25;
    const v = e[c] + (e[c] - mi) * amount;
    out[c] = Math.max(lo * KNACKIG_CLAMP_LO, Math.min(hi * KNACKIG_CLAMP_HI, v));
  }
  return out;
}

/** JS-Spiegel der fwidth-Deckung (smoothstep(T, T+fwidth, alpha)). */
export function knackigCoverage(alpha: number, fwidth: number, threshold = 0.5): number {
  const w = Math.max(fwidth, 1e-4);
  const t = Math.max(0, Math.min(1, (alpha - threshold) / w));
  return t * t * (3 - 2 * t);
}

/** JS-Spiegel des Korns (halbiert, nativ): Gibt die Helligkeitsdifferenz
 *  zweier aufeinanderfolgender Bilder an einer Stelle zurueck. */
export function knackigGrainDelta(px: number, py: number, w: number, h: number, t1: number, t2: number): number {
  const hash = (x: number, y: number, t: number): number => {
    let a = (x / w + Math.sin(t * 61.7) * 0.37) * 0.1031;
    let b = (y / h + Math.sin(t * 61.7) * 0.21) * 0.1031;
    const p3x = ((a * (a + b)) % 1 + 1) % 1;
    const p3y = ((b * (a + b)) % 1 + 1) % 1;
    const p3z = ((a * b) % 1 + 1) % 1;
    const d = p3x * (p3y + 33.33) + p3z * (p3z + 33.33);
    return (((p3x + p3y) * p3z) % 1 + 1) % 1;
  };
  return (hash(px, py, t2) - hash(px, py, t1)) * KNACKIG_GRAIN;
}

export function knackigNormals(bit: number): boolean {
  if (typeof location === "undefined") return (KNORM_DEFAULT & bit) !== 0;
  const raw = new URLSearchParams(location.search).get("knorm");
  if (raw === null || raw === "") return (KNORM_DEFAULT & bit) !== 0;
  const n = Number(raw);
  return Number.isFinite(n) ? (Math.floor(n) & bit) !== 0 : (KNORM_DEFAULT & bit) !== 0;
}
