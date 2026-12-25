/** Ultra-Qualitaetsstufe (Windows-Standard): Feature-Schalter fuer Einzelvergleiche.
 *  ?quality=ultra&ultra=all (Default) | ?ultra=-ao,fog (einzelne aus) | ?ultra=ao,fog (nur diese).
 */
export type UltraFeature =
  | "aa"
  | "tex"
  | "shadows"
  | "ao"
  | "fog"
  | "water"
  | "grass"
  | "particles"
  | "relief";

export const ULTRA_FEATURES: readonly UltraFeature[] = [
  "aa", "tex", "shadows", "ao", "fog", "water", "grass", "particles", "relief",
];

const FEATURE_SET = new Set<string>(ULTRA_FEATURES);

/** Reiner Parser (testbar): liefert die aktiven Ultra-Features aus dem Query-Wert. */
export function parseUltraFeatures(raw: string | null | undefined): Set<UltraFeature> {
  const all = () => new Set<UltraFeature>(ULTRA_FEATURES);
  if (raw === null || raw === undefined) return all();
  const text = String(raw).trim().toLowerCase();
  if (text === "" || text === "1" || text === "all" || text === "on") return all();
  if (text === "0" || text === "off" || text === "none") return new Set<UltraFeature>();
  const tokens = text.split(/[,+ ]+/).map((t) => t.trim()).filter(Boolean);
  const hasPositive = tokens.some((t) => !t.startsWith("-"));
  const out = new Set<UltraFeature>(hasPositive ? [] : ULTRA_FEATURES);
  for (const token of tokens) {
    const off = token.startsWith("-");
    const name = off ? token.slice(1) : token;
    if (name === "all") {
      if (off) out.clear();
      else for (const f of ULTRA_FEATURES) out.add(f);
      continue;
    }
    if (!FEATURE_SET.has(name)) continue;
    if (off) out.delete(name as UltraFeature);
    else out.add(name as UltraFeature);
  }
  return out;
}

export function ultraFeatureOn(q: URLSearchParams, feature: UltraFeature): boolean {
  return parseUltraFeatures(q.get("ultra")).has(feature);
}
