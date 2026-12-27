/**
 * K489-Messschalter: `?k489=alt` waehlt die unveraenderten Shader-Pfade fuer
 * das A/B/A/B am Redmi (gleiche APK, gleicher Start, nur Shader-Variante).
 * Ohne Schalter (Standard/Produkt) laufen die neuen, geprueften Pfade.
 */
export function k489Alt(): boolean {
  if (typeof location === "undefined") return false;
  return new URLSearchParams(location.search).get("k489") === "alt";
}

/**
 * K543-Messschalter am Redmi: `?k543=alt` stellt Nebel (mediump wie K488)
 * und Schattenmaske (mediump + linear wie K496) zurueck; `?k543=fog` nur den
 * Nebel, `?k543=schatten` nur die Schattenmaske. Ohne Schalter (Produkt)
 * laufen highp + NearestFilter.
 */
function k543Wert(): string {
  if (typeof location === "undefined") return "";
  return new URLSearchParams(location.search).get("k543") || "";
}
export function k543FogAlt(): boolean {
  const v = k543Wert();
  return v === "alt" || v === "fog";
}
export function k543SchattenAlt(): boolean {
  const v = k543Wert();
  return v === "alt" || v === "schatten";
}
