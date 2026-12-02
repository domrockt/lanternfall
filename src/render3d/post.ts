/**
 * Post-Pipeline für den HD-2D-Spike (Leitfaden §5.3 / §10).
 *
 * Pipeline pro Frame:
 *   Szene → Low-Res-RT (Nearest)
 *   → Bright-Pass (1/4 Auflösung) → Blur H → Blur V   (Bloom, nur helle/Emissive-Pixel)
 *   → DoF-Pass (m11-render3d-dof): Szene → Blur H → Blur V in eigenes RT mit halber Höhe
 *     (FIX 3 aus m11-proto-device-r2: DoF-Target auf halbe Höhe spart Fill + Speicher)
 *   → Composite auf den Canvas: Szene + Bloom + Tiefenunschärfe
 *     + Bloom-Pool-Maske (m11-render3d-post-encode-poolstruktur K3: das Bloom-
 *     Additiv wird im Bodenlicht-Pool maskenbasiert gedämpft, außen bitgleich)
 *     + Chroma-Erhalt dim-additiver Glows (Band-Knee, m11-render3d-glow-tonung)
 *     + Nacht-Grade (Kontrast 1.15 um Pivot 0,5) + Vignette (0.22) + Körnung
 *     (animiert, nur Schatten) — K3 m11-render3d-post-grade, nur belegte Mängel
 *     (Grade-Washout Michelson 0,36→0,17; Vignette/Körnung fehlten), keine
 *     neuen Passes. Werte/Zielkorridor: docs/lanes/m11-render3d-post-grade.md.
 *   → Split-Toning im Composite (F9 POST-Teil, m11-render3d-post-zielbild K2):
 *     Schatten luminanz-neutral Richtung kühl (Mond-Blau), Lichter Richtung warm
 *     (Laterne/Glut) — KEINE globale Aufhellung (Tints dot-Luma = 1, uExposure
 *     unberührt), KEINE Grün-Sättigungsanhebung (Tints greifen nur über die
 *     Luminanz-Bänder, nicht über Kanäle). Pinned: tests/render3d-post-zielbild.test.ts.
 *   → Exposure-Uniform uExposure nach dem Grade-Pfad (m11-render3d-night-exposure):
 *     Nachtszene (game/nah) seitlich senken, fern-Korridor gehalten — luminanz-
 *     gegatet, Neutralwert 1.0, keine neuen Passes. Tageszeit (m11-render3d-dawn-
 *     cycle): uExposure/uTint je Frame aus der Kurve Nacht → Dawn an der Sim-Uhr
 *     (src/render3d/daynight.ts), Nacht bitgleich zum Stand dieser Lane.
 *   → uTime (m11-render3d-post-tsec): die animierte Körnung hängt an der SIM-Zeit
 *     statt der Wanduhr — post.render(scene, camera, tSec?) oder, ohne Argument,
 *     der main-Lane-Messwert `__lf3d.post.tSec` (K3 #18843, NUR gelesen); fehlt
 *     beides → bisherige Wanduhr (kein Verhalten-Change ohne Sim-Zeit).
 * Ganzzahlige Hochskalierung passiert per CSS (image-rendering: pixelated, main.ts).
 *
 * DoF (Leitfaden §10, Stufe „hoch"): HD-2D-Tilt-Shift — oberer und unterer Bildrand
 * weich, Fokus auf der Bildmitte (Spieler), Kern scharf (Diorama-Look, Octopath-artig).
 * Stärke bewusst klein; UI/HUD ist DOM-Overlay und läuft NICHT durch den Post-Pass.
 * Schalter: Query-Param `?dof=0` (Vorher/Nachher) — Default an. Code-Konstante:
 * DOF_DEFAULT_ON; zur Laufzeit setDofEnabled() (Qualitätsstufen §10).
 *
 * Hinweis Spike: der Bright-Pist-Threshold approximiert die Emissive-Maske
 * (Laternenweiß, Glut, Magie). Echte Emissive-Channel kommen mit den
 * Billboard-Shadern in der Anbindungs-Karte.
 */
import * as THREE from "three";

const BLOOM_SCALE = 0.25; // Bloom auf 1/4 Auflösung — §10
const DOF_HEIGHT_SCALE = 0.5; // DoF-RT auf halbe Höhe — FIX 3 m11-proto-device-r2
const DOF_STRENGTH = 0.8; // Weichzeichnung am Rand (0..1) — klein und lesbar
const DOF_BLUR_H = 3.0; // Kernel-Skalierung Blur H (in Szene-Texeln)
const DOF_BLUR_V = 4.0; // Kernel-Skalierung Blur V (in DoF-RT-Texeln)
const DOF_DEFAULT_ON = true; // Code-Schalter; ?dof=0 überschreibt (Vorher/Nachher)

// Kontur-Wiederanreicherung (Lane m11-render3d-post-dof-rand-kontur, K2
// Anlauf 2 = Option 3): der DOF-Blur läuft auf einem RT halber Höhe
// (DOF_BLUR_V = 4 RT-Texel = ±8 Screen-px) und mittelt den 2-px-Rim der
// Nachtsilhouetten (billboards.ts) im Randband aus — Gate rand ≥ 0.8 × mitte
// FAIL an 2/3 Ständen (K1). Im Composite wird der High-Pass (scene − dof) im
// Band zielgerichtet auf color addiert: die HELL Seite der Kanten (Lichtkante/
// Rim, genau was die Silhouetten-Kontur ausmacht) wird im Band
// zurückgeschärft, die dunkle Seite bleibt weich — der Tilt-Shift-Look bleibt
// strukturell erhalten. Anlauf 1 (multiplikativer Fade 0.46 → Kante) war
// gemessen FAIL: kein Rand-Gegner liegt jenseits von 0.46 (K1-Verteilung).
//
// Gain 0.6 EINMAL analytisch hergeleitet (kein Werteloop): aus K1 folgt
// dSep(c) ≈ dSep(0) · (1 − 0.425·c) mit effektivem Blur-Koeffizienten
// c = uDof · band. Ohne Fix c = 0.8 → Ratio 0.66 (K1-Ist). Mit Gain g wirkt
// c' = uDof · (1 − g) = 0.32 → prognostiziert Ratio ≈ 0.86 (Margin > Lauf-
// Rauschen ±0.04). Max(scene−dof, 0) · g ≤ scene−dof für g ≤ 1 → color bleibt
// auf der hellen Seite ≤ scharfem scene-Wert: KEIN Wert über dem scharfen
// Bild, kein Neon/Halo (AD-Kriterium b).
export const DOF_KONTUR_GAIN = 0.6;

// Nacht-Stimmung im Composite (K3 m11-render3d-post-grade, nur belegte Mängel —
// Befundtabelle docs/lanes/m11-render3d-post-grade.md, Zielkorridor VOR der
// Messung festgelegt). Keine neuen Passes: alles im Composite-Shader.
const GRADE_CONTRAST = 1.25; // Kontrast um Pivot 0,5 (Vorher-Washout: Michelson 0,36→0,17; 1. Iteration 1.15: lumaMean 112,9 knapp über Korridor ≤ 110 → 1 korrigierende Iteration, dann verbindlich)
const VIGNETTE_STRENGTH = 0.22; // Abdunklung Ecken (0=aus), Mitte unberührt
const GRAIN_AMPLITUDE = 0.012; // ≈ ±1,5/255, luminanz-gewichtet (nur Schatten)

// Split-Toning (F9 POST-Teil, Zielbild-Umsetzung: „Schatten blau, Lichter warm“;
// Lane m11-render3d-post-zielbild K2). Multiplikative Tints im Composite — KEIN
// Aufhellungspfad: beide Tints sind luminanz-neutral (dot mit 0.299/0.587/0.114
// = 1, Normierung unten), uExposure/uGrade bleiben unberührt, Gesamt-Luma-Delta
// ≈ 0 (gepinnt in tests/render3d-post-zielbild.test.ts; Korridor Luma 50–75 der
// Ziel-Szene darf durch Post weder auf- noch abdunkeln). Schatten Richtung
// Mond-Blau, Lichter Richtung Laterne/Glut-Warm — Tint-Basen visuell zur
// Beleuchtung gewählt (lights.ts: Mond PAL[9] kühl, Laterne amber), dann
// luminanz-normiert. Kein neuer Pass; Werte EINMAL festgelegt (kein Suchlauf),
// Probe scripts/m11-post-zielbild-probe.mjs before/after (Beleg in
// ~/games/.evidence/m11-render3d-post-zielbild/).
const SPLIT_SHADOW_TINT_BASE: [number, number, number] = [0.88, 1.0, 1.14]; // kühl (B > R)
const SPLIT_WARM_TINT_BASE: [number, number, number] = [1.14, 1.02, 0.86]; // warm (R > B)
const SPLIT_SHADOW_STRENGTH = 0.6; // 0..1 — Tiefe der Kühlverschiebung in Schatten
const SPLIT_WARM_STRENGTH = 0.5; // 0..1 — Tiefe der Wärmeverchiebung in Lichtern

// Chroma-Erhalt dim-additiver Glows (Lane m11-render3d-glow-tonung K2).
//
// Befund (Isolations-Matrix, Probe scripts/m11-glow-tonung-probe.mjs, JSON
// glow-tonung-probe-vorher.json in ~/games/.evidence/m11-render3d-glow-tonung/):
// der Einfach-Encode pow(color, 1/2.2) staucht die Kanaldifferenzen dim-
// additiver Beiträge (für a >> Basis gilt (b+a)^γ ≈ a^γ — Kanal-Verhältnisse
// werden komprimiert); Kern-Chroma ohne Encode 3–5× höher (frost 0.141 vs
// 0.031 Ist). Split-Toning-Differential und Nacht-Grade komprimieren weitere
// ~30–50 %. Die fx-Seite überkompensiert das aktuell (FX_GLOW_CHROMA, Kern-
// Chroma 0.108–0.16 beim Quad) — der Erhalt hier macht die Post-Seite selbst
// chroma-neutraler, damit dim-additive Glows nicht Richtung Neutralton fallen,
// wenn die fx-Seite ihr Gleichgewicht ändert (PAL-Chroma-Deckel, Folge-Lanes).
//
// Form: BAND-Knee um die Kern-Luma der schwachen Glows (gemessen: frost 0.451,
// eternal_winter 0.503, soul_beacon 0.614) — KEIN monotone Knee, denn ember
// (starker Glow, Kontrolle) sitzt mit Kern-Luma 0.399 (p90 0.426) DUNKLER als
// frost und dürfte nicht mit angehoben werden (×1.2 Chroma → Abstand 0.089
// zum Plan-Ton). Untere Kante 0.42 schützt ember, obere Kante 0.72 hält
// Highlights/Near-White-Cap unberührt und lässt phoenix (0.634) ausklingen.
// Stärke 0.45 (aus dem Vorher-JSON rechnerisch hergeleitet, kein Werteloop).
// PROGNOSE zur Implementierungszeit; GEMESSEN nach dem Fix (K3, Doku
// m11-render3d-glow-tonung.md): ew-Abstand 0.0232 → 0.0009 (exakt Plan-Chroma),
// frost 0.0051 → 0.0252, soul_beacon 0.0113 → 0.0130 — alle ≤ 0.05 Gate; die
// Kern-Top-25 %-Selektion verschiebt sich durch die Band-Anhebung, weshalb die
// Kern-Metrik (frost/sb/ember) von der reinen Pixel-chroma-Prognose abweicht.
// LUMA-erhaltend (Rotation um die Luma-Achse) → lumaMean(game)-Tor
// (≤ 110) und Michelson unberührt. Probe vor/nach als Beleg.
export const GLOW_CHROMA_RESTORE = 0.45;
export const GLOW_CHROMA_BAND = { lo: 0.42, peakLo: 0.5, peakHi: 0.55, hi: 0.72 } as const;

// Chroma-Floor dim-additiver Glows (Lane m11-render3d-post-dim-glow K2).
//
// Befund (K1-Vorher, Probe scripts/m11-render3d-post-dim-glow-probe.mjs, JSON
// m11-post-dim-glow-probe-vorher.json in ~/games/.evidence/m11-render3d-post-dim-glow/,
// Renderer Mesa Intel iGPU): der Band-Knee oben trägt frost (Kern-Chroma 0.0505,
// Plan 0.0357) und eternal_winter (0.0588, Plan 0.0489), aber soul_beacon fällt
// weiter auf die Grauachse (0.0179, Plan 0.0279) — sein Kern sitzt mit der
// höchsten Luma der drei im Ausklang des Band-Knees UND im Warm-Hebel des
// Split-Tonings; der warme multiplikative Tint (r↑, b↓) komprimiert genau die
// Cyan-Chroma, die der Knee vorher angehoben hat (Isolations-Matrix der
// Vorgänger-Lane: Split-Differential second-größter Kompressor nach dem Encode).
//
// Form: LIFT-TO-FLOOR statt multiplikativer Boost — Pixel im Glow-Band
// (dasselbe GLOW_CHROMA_BAND) mit Chroma unter der Floor-Schwelle werden um die
// Luma-Achse AN der eigenen Hue-Richtung auf die Schwelle angehoben (luma-
// erhaltend). Selbstbegrenzend: alles, was bereits farbiger als die Schwelle
// ist, bleibt BITGLEICH — starke Glows (Kern-Chroma ember 0.59, lantern 0.37,
// phoenix 0.32), der warme Laternen-Pool (≈ 0.8) und frost/eternal_winter
// (Endbild-Kern-Chroma ≈ 0.09–0.10 ≥ Schwelle) werden nie berührt; neutrales
// Grau (Chroma 0) bleibt exakt grau (keine Richtung, kein künstlicher Stich).
// Schwelle 0.18 (korrigierende Iteration 1 nach art-director FAIL Note 3.2 auf
// TARGET 0.10: Kerne lasen sich noch als Schiefergrau — gefordert Kern-Chroma
// ≥ 0.08 am hellsten-25-%-Diff-Kern und eisblau/türkis ohne Beschriftung; die
// geforderte Sättigung liegt ÜBER dem Plan-Chroma der Pläne (PAL-Chroma-Deckel,
// fx-Seite, fremde Lane) — der Floor nähert post-seitig so weit an, wie es die
// Stimmung zulässt; Szene: nur Band-Pixel unter 0.18 werden angehoben, der
// warme Laternen-Pool (Chroma ≈ 0.8) bleibt unberührt, kühl-mittlere Töne
// bewegen sich RICHTUNG ZIELBILD (gesättigte türkise Akzente)).
// Cap 3.5 begrenzt den Lift für rauschnahe Graupixel (Körnung ±1.5/255).
// PROGNOSE K4-Iteration 1: soul_beacon 0.0432 → ≈ 0.08-0.10, frost ≈ 0.09-0.11,
// ew ≈ 0.10-0.12 — GEMESSEN (Probe --tag nachher2, Doku dieser Lane).
export const GLOW_CHROMA_FLOOR_TARGET = 0.18;
export const GLOW_CHROMA_FLOOR_KMAX = 3.5;

// Kuehl-Lese-Floor (K2 dieser Lane, m11-render3d-post-frost-ew-lesbarkeit).
//
// Befund (K1-Vorher, Probe scripts/m11-post-frost-ew-probe.mjs, JSON
// m11-post-frost-ew-vorher.json in ~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/,
// Renderer Mesa Intel(R) Graphics (RPL-S)): die kuehlen Signaturen kommen mit
// Instanz-Chroma 0.28 in die Post-Kette und rendern nur frost 0.1996 / ew 0.1598
// (soul 0.1104, Referenz) — die AD-Lesung beider Vorgaenger-Lanes bleibt FAIL
// (frost 3.5 / ew 3): der sichtbare Glow bzw. die grossen Scherbenflaechen lesen
// sich grau-weiss. Ursachen-Kette: (a) die kuehlen Kerne sitzen nach den spaeteren
// Merges (hybrid-Encode, Nacht-Exposure 0.85, Grade 1.25) am Floor-Stellen bei
// Luma ≈ 0.41 (final 0.33 nach Grade/Exposure zurueckgerechnet) — UNTERHALB der
// unteren Kante 0.42 des gepinnten GLOW_CHROMA_BAND (toEquals in
// tests/render3d-glow-tonung.test.ts, NICHT angetastet): Band-Knee und Chroma-Floor
// der Vorgaenger-Lanes greifen die heutigen Kern-/Falloff-Pixel kaum noch.
// (b) Split-Warm-Tint (helles Band) und Encode komprimieren genau die Cyan-Chroma
// der grossen additiven Flaeche (Isolations-Matrix m11-palette-kuehl-chroma K4).
//
// Form: ZWEITER Lift-to-Floor (gleiche bewaehrte Mechanik wie GLOW_CHROMA_FLOOR,
// eigenes Band, NEUE Konstanten — keine gepinnten Werte veraendert):
// luma-erhaltend an der eigenen Hue-Richtung, selbstbegrenzend (alles Farbigere
// bleibt bitgleich, exaktes Grau bleibt grau). Zusätzlich ein KUEHL-Gate
// (b > r, smooth): nur blue-dominante Pixel werden angehoben — warme Verbraucher
// (ember Kern-Chroma 0.59, warmer Laternen-Pool ≈ 0.8, litWarm-Rechtecke) bleiben
// unberuehrt, auch wo sie im Bandlaegen liegen. Band 0.28–0.68: untere Kante haelt
// das tiefe Schatten-Band (Moor-Luma-Korridor 50–75/255 ≈ 0.20–0.29) aussen
// (crushBShare-Erhalt), obere Kante haelt Near-White/Highlights (Luma ≥ ~0.65)
// aussen.
// AD-Re-Abnahme Runde 1 (Karte #24060, Protokoll in der Lane-Doku): frost 4/5
// PASS (knapp), soul_beacon 4.5/5 PASS (verbessert), eternal_winter 3.5/5 FAIL —
// die GROSSEN Scherben-/Flockenflaechen (grau-gruenlich, Hue ~103°, sat 0.063)
// entkommen dem b>r-Gate: ihre Richtung ist nicht blue-dominant, und ein Lift
// an der EIGENEN Richtung wuerde sie Gruener machen, nicht eisblauer.
//
// Fix (Hebel-Iteration 2, gleicher Term, Richtung korrigiert): Lift-to-Floor mit
// RICHTUNGSNEIGUNG — je geringer die Eigen-Chroma (klNeed = 1 − chroma/T), desto
// mehr mischt die luma-neutrale Mond-Cyan-Richtung (−0.43, 0.135, 0.43,
// dot(Rec.601) ≈ 0) statt der eigenen. Warm-Gate jetzt r > b (ember, Laternen-
// Pool, litWarm bleiben bitgleich), grau-gruenliche Flaeche (chroma < T) wird
// Richtung Eisblau gehoben (AD-Ziel sat ≥ ~0.10 bei Hue 180–200), exakte Neutrale
// (chroma < 0.02) und alles Farbigere als T bleiben bitgleich. Terrain (Luma
// 0.18–0.20) bleibt unter der Band-Unterkante 0.28 aussen. Beleg-Override
// ?kuehlfloor=off|<wert> (Muster ?encode=pow) fuer Vorher/Nachher-Belege.

export const KUEHL_LESE_FLOOR_TARGET = 0.16;
export const KUEHL_LESE_BAND = { lo: 0.28, peakLo: 0.36, peakHi: 0.52, hi: 0.68 } as const;
/** Luma-neutrale kühle Zielrichtung (dot(Rec.601) ≈ 0, Richtung Mond-Cyan wie
 *  SPLIT_SHADOW). Interpolation eigener Richtung → kühle Richtung je nach
 *  Eigen-Chroma (siehe Kommentar oben). */
const KUEHL_LESE_COOL_DIR: [number, number, number] = [-0.43, 0.135, 0.43];

/** Beleg-Override `?kuehlfloor=off|<wert>` (Muster `?encode=pow`): Floor-Schwelle
 * für Vorher/Nachher- und Sweep-Belege. `off` und `0` und ungültige Werte: siehe
 * unten — `off`/`0` schalten den Term bitgleich ab, alles < 0 oder NaN fällt auf
 * den Default zurück. */
const KUEHL_LESE_EFFECTIVE = (() => {
  try {
    const raw = new URLSearchParams(location.search).get("kuehlfloor");
    if (raw === "off" || raw === "0") return 0;
    const n = Number(raw);
    if (raw !== null && !Number.isNaN(n) && n > 0) return n;
  } catch { /* kein location (Vitest/Node) */ }
  return KUEHL_LESE_FLOOR_TARGET;
})();

/** TS-Spiegel des Kuehl-Lese-Floors (K2 dieser Lane, AD-Fix Iteration 2): Pixel
 * im Band 0.28–0.68 mit Chroma unter der Schwelle und NICHT warm (r > b) werden
 * luma-erhaltend gehoben; die Richtung mischt mit sinkender Eigen-Chroma von der
 * eigenen Hue zur luma-neutralen Mond-Cyan-Richtung — grau-gruenliche Flächen
 * (eternal_winter-Scherben) werden Richtung Eisblau gehoben, exakte Neutrale
 * bleiben grau, alles Farbigere als die Schwelle bleibt bitgleich. Gepinnt in
 * tests/render3d-post-frost-ew.test.ts. */
export function kuehlLeseFloor(color: [number, number, number]): [number, number, number] {
  const chroma = Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]);
  if (chroma === 0) return [color[0], color[1], color[2]]; // exakt grau: keine Richtung → unverändert
  const l = lumaOf(color);
  const t = Math.min(1, Math.max(0, (l - KUEHL_LESE_BAND.lo) / (KUEHL_LESE_BAND.peakLo - KUEHL_LESE_BAND.lo)));
  const knee = t * t * (3 - 2 * t) * (1 - (() => {
    const u = Math.min(1, Math.max(0, (l - KUEHL_LESE_BAND.peakHi) / (KUEHL_LESE_BAND.hi - KUEHL_LESE_BAND.peakHi)));
    return u * u * (3 - 2 * u);
  })());
  const cool = 1 - smoothstep01(0, 0.06, color[0] - color[2]); // warm (r > b) unberührt
  const grey = smoothstep01(0.02, 0.06, chroma); // rauschnahe Neutrale bleiben grau
  const need = Math.min(Math.max(1 - chroma / KUEHL_LESE_EFFECTIVE, 0), 1); // je grauer, desto kühler
  const w = knee * cool * grey * need;
  const own: [number, number, number] = [color[0] - l, color[1] - l, color[2] - l];
  const cv: [number, number, number] = [
    KUEHL_LESE_COOL_DIR[0] * KUEHL_LESE_EFFECTIVE,
    KUEHL_LESE_COOL_DIR[1] * KUEHL_LESE_EFFECTIVE,
    KUEHL_LESE_COOL_DIR[2] * KUEHL_LESE_EFFECTIVE,
  ];
  return [
    l + own[0] * (1 - w) + cv[0] * w,
    l + own[1] * (1 - w) + cv[1] * w,
    l + own[2] * (1 - w) + cv[2] * w,
  ];
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Band-Knee 0..1: 1 im Kern-Band der dim-additiven Glows, 0 außerhalb. */
export function glowChromaKnee(luma: number): number {
  return (
    smoothstep01(GLOW_CHROMA_BAND.lo, GLOW_CHROMA_BAND.peakLo, luma) *
    (1 - smoothstep01(GLOW_CHROMA_BAND.peakHi, GLOW_CHROMA_BAND.hi, luma))
  );
}

/** TS-Spiegel des Shader-Pfads (Muster FX_GLOW_CHROMA): luma-erhaltende
 * Chroma-Anhebung im Band — gepinnt in tests/render3d-glow-tonung.test.ts. */
export function glowChromaRestore(color: [number, number, number]): [number, number, number] {
  const l = 0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2];
  const k = 1 + GLOW_CHROMA_RESTORE * glowChromaKnee(l);
  return [l + (color[0] - l) * k, l + (color[1] - l) * k, l + (color[2] - l) * k];
}

/** TS-Spiegel des Chroma-Floor (m11-render3d-post-dim-glow K2): Pixel im
 * Glow-Band unter der Floor-Schwelle werden luma-erhaltend an der eigenen
 * Hue-Richtung auf die Schwelle angehoben — selbstbegrenzend (Lift-to-Floor):
 * alles Farbigere bleibt bitgleich, neutrales Grau bleibt exakt grau. Gepinnt
 * in tests/render3d-post-dim-glow.test.ts. */
export function glowChromaFloor(color: [number, number, number]): [number, number, number] {
  const chroma = Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]);
  if (chroma === 0) return [color[0], color[1], color[2]]; // exakt grau: keine Richtung → unverändert
  const l = lumaOf(color);
  const target = GLOW_CHROMA_FLOOR_TARGET * glowChromaKnee(l);
  const k = Math.max(Math.min(target / Math.max(chroma, 1e-4), GLOW_CHROMA_FLOOR_KMAX), 1);
  if (k === 1) return [color[0], color[1], color[2]]; // bereits farbig genug: bitgleich
  return [l + (color[0] - l) * k, l + (color[1] - l) * k, l + (color[2] - l) * k];
}

function lumaOf(c: [number, number, number]): number {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}
/** Luminanz-neutrale Tint-Normierung: gleiche Helligkeit, nur Farbverschiebung. */
function lumaNeutral(c: [number, number, number]): [number, number, number] {
  const l = lumaOf(c);
  return [c[0] / l, c[1] / l, c[2] / l];
}

export const SPLIT_SHADOW_TINT = lumaNeutral(SPLIT_SHADOW_TINT_BASE);
export const SPLIT_WARM_TINT = lumaNeutral(SPLIT_WARM_TINT_BASE);

// Exposure (m11-render3d-night-exposure K2/K3): game/nah sind für Moor-Nacht zu hell
// (Baseline lumaMean(game) 111,69 > 110). Neutralwert der Uniform = 1.0; die
// Pipeline setzt NIGHT_EXPOSURE. Korridor VOR der Messung festgelegt (einmalig,
// kein Suchlauf): game ≤ 110, fern ≥ 55, Near-White ≤ 4,16 %, Michelson nicht
// verschlechtern (Baseline 0,2187). EINE Uniform, nach dem Grade-Pfad;
// GRADE_CONTRAST unberührt (Untergrenze Lesbarkeit, art-director).
//
// Wert-Historie (kein Suchlauf, jede Stufe verbindlich):
//   0.98 — Iteration 1 (K2): traf alle Metrik-Korridore (game 109,47), aber
//          art-director Runde 1: FAIL 2/5 — AbsDiff p99 = 4, perceptuell NICHT
//          wahrnehmbar, Nah-Shot wirkt weiter wie Tagwiese. Direktor-Nachbesserung:
//          „Gate-Kurve deutlich stärker im game-Luminanzbereich ansetzen“.
//   0.85 — korrigierende Iteration (K3, verbindlich): −15 % auf den belichteten
//          Nahbereich, klar über der Wahrnehmungsschwelle; game ≈ 111,69 × 0,85 ≈ 95
//          (37 % Helligkeit, Nachtbereich). Michelson bleibt erhalten (uniforme
//          Skalierung von p02/p98); fern bleibt unberührt (Gate).
//
// Luminanz-Gate 0.28/0.33 (aus der Baseline hergeleitet, night-before.json): fern
// p98 = 0,274 liegt unter dem Gate (unberührt), game p02 = 0,340 darüber (voll
// wirksam). Eine GLOBALE Multiplikation kann beide Korridore nicht erfüllen —
// Fenster leer (game braucht k ≤ 0,985, fern braucht k ≥ 0,991). Das Gate trennt
// die beiden Luminanzbänder sauber; Laternen-Glut (nahe 1,0) wird mit dem Nahbereich
// um −15 % abgedunkelt, liest sich aber weiterhin (Bloom-Auslauf, art-director R1).
//
// Tageszeit-Bindung (m11-render3d-dawn-cycle K3): NIGHT_EXPOSURE ist die SSOT der
// Nacht-Exposition und liegt jetzt in src/render3d/daynight.ts (gleicher Wert
// 0,85 — Nacht bleibt bitgleich zur main-Baseline). Je Frame setzt render() die
// Uniform aus der Kurve: Nacht 0,85 → Dawn 1,20 + warme Leuchtfarbe (uTint,
// nachts neutral 1,1,1 → arithmetisch identisch zum main-Stand). Sim-Uhr:
// bestehender Export `__lf3d.simSource.animTime()` (main.ts UNBERÜHRT), Override
// `?daynight=<simSeconds>` für Probe-Belege (Muster `?dof=0`).
import { clampSimSeconds, dayNightInto, NIGHT_EXPOSURE, type DayNightSample } from "./daynight";
import { createPaletteLutTexture, LUT_DITHER, resolveLutEnabled } from "./paletteLut";

const EXPOSURE_GATE_LO = 0.28; // < game-p02 0,340, > fern-p98 0,274 (Baseline)
const EXPOSURE_GATE_HI = 0.33;

// Grade-Knee (diese Lane, Fix-Urteil der Lane m11-render3d-bodenlicht-pool,
// Falsifikation 2026-11-29): die Grade-Stufe klemmt hart — oben ab
// sRGB 0,9 (Grade-Ausgang 1,0; im Final-Render sitzt der R-Kanal des
// Lantern-Kerns bei p50 = p95 = 217 = 1,0 × NIGHT_EXPOSURE 0,85 × 255,
// clampRShare 88,9 % der inside-Pixel). MINIMALER Hebel: der Overrange des
// Grade-Ausgangs wird weich komprimiert statt hart geklemmt — monotone, C0-
// stetige Schulterkurve; außerhalb der Knie-Region ([KNEE_HI, GRADE_XMAX])
// ist der Pfad bytegleich zum Stand ohne Knee (Erhalt-Pflicht: post-grade/
// night-exposure/glow-tonung/post-dim-glow). Parameter EINMAL festgelegt
// (kein Suchlauf): KNEE_HI = 0,95 hält die Schulter schmal (nur der
// geklemmte Kernbereich wird angehoben, Korrektur ≤ 0,025 sRGB an der
// Stichstelle), KNEE_LO = 0,06 hält den Toe fern der unlit-Rechtecke
// (deren B-Ausgang 0,125 → bytegleich) und hebt geklemmte B-Pixel um
// ≤ 0,028 sRGB — genug, um den B≤2-Anteil zu senken, ohne Grauschleier
// (die Richtung R≫G≫B bleibt, nur die flache 0 bekommt Bodenspanne).
export const GRADE_KNEE_HI = 0.95; // Schulter-Beginn (Grade-Ausgang, sRGB)
export const GRADE_KNEE_LO = 0.06; // Toe-Ende (Grade-Ausgang, sRGB)
// Grade-Ausgangsbereich für Eingang [0,1]: (v - 0.5) * GRADE_CONTRAST + 0.5
export const GRADE_XMIN = (0.0 - 0.5) * GRADE_CONTRAST + 0.5; // -0.125
export const GRADE_XMAX = (1.0 - 0.5) * GRADE_CONTRAST + 0.5; // 1.125

/** TS-Spiegel des Grade-Knees (Shader-Pfad unten, gepinnt in
 * tests/render3d-boden-post-lichtkreis.test.ts): monotone, C0-stetige
 * Kompression der Grade-Overranges statt harter Klemme.
 *   x > KNEE_HI: Schulter [KNEE_HI, GRADE_XMAX] → [KNEE_HI, 1] (quadr. ease-out)
 *   x < KNEE_LO: Toe [GRADE_XMIN, KNEE_LO] → [0, KNEE_LO]      (quadr. ease-in)
 *   sonst: identisch (bytegleich zum Stand ohne Knee). */
export function gradeKnee(x: number): number {
  if (x > GRADE_KNEE_HI) {
    const t = Math.min(1, Math.max(0, (x - GRADE_KNEE_HI) / (GRADE_XMAX - GRADE_KNEE_HI)));
    return GRADE_KNEE_HI + (1 - GRADE_KNEE_HI) * (1 - (1 - t) * (1 - t));
  }
  if (x < GRADE_KNEE_LO) {
    const s = Math.min(1, Math.max(0, (x - GRADE_XMIN) / (GRADE_KNEE_LO - GRADE_XMIN)));
    return GRADE_KNEE_LO * s * s;
  }
  return x;
}

// ---------------------------------------------------------------------------
// Pilz-SSOT-Quell-Erhalt (Lane m11-render3d-pilz-glow-quelle K2)
// ---------------------------------------------------------------------------
// Befund (K1, Belege ~/games/.evidence/m11-render3d-pilz-glow-quelle/): die
// Emissive-QUELLE der Leuchtpilze (SSOT FX_LIGHT_V2.mushroomMirror, intensity 0.9) liest sich im
// Glow NICHT als Quelle — die Post-Kette dämpft und entsättigt genau die hellen
// gesättigten Quell-Pixel: Exposure-Gate (Nacht 0,85) drückt die Quelle in die
// Luma des umliegenden Glows, das warme Split-Toning schiebt R hoch (79→115)
// und kollabiert das türkis-Chroma (≈0,64 nach Encode → ≈0,18 im Final). Der
// bestehende GLOW_CHROMA_FLOOR (Target 0,18) hält Quelle und Glow auf dem
// GLEICHEN Chroma-Niveau — der AD liest „Licht hängt in der Luft" (FAIL 2/5,
// Karte #24528).
//
// KLEINSTER Hebel (diese Lane): die Quelle wird aus DEN BEIDEN Desaturierungs-/
// Abdunklungstermen AUSGENOMMEN — multiplikatives Gate (0..1) auf dem Final-
// farb-Pixel, bandbegrenzt:
//   - Hue-Band 164–200° (gepinnte türkis-Familie der Pilz-Lanes, Probe-Pin
//     hueDeg 165–200; frost/ew-Kuehl-Ziele liegen ≥ 200° und bleiben draußen),
//   - Chroma ≥ 0,15 (Grau/Near-White/gedimmte Glows bleiben bitgleich — der
//     Glow selbst liegt bei Chroma ≈ 0,18 NUR nach dem Floor; vor der Exposure
//     liegt er DARUNTER und wird nicht begünstigt),
//   - Luma ≥ 0,55 (nur die hellen Quell-Kerne; dim-additive Glows und Terrain
//     bleiben in beiden Termen unverändert).
// Luma-erhaltend heißt der Hebel trotzdem nicht: die Quelle wird HELLER (sie
// behält ihre Encode-Helligkeit statt −15 % Exposure) — genau die AD-Forderung
// „Hüter müssen die hellsten Pixel ihrer Lichter sein". Gesamt-Glow wird NICHT
// angehoben (M3 near-white ≤ 2,5 % als Erhalt-Korridor, Vorher 1,89 %).
// Erhalt: night-exposure/post-zielbild/glow-tonung/kuehl-Chroma-Korridore —
// außerhalb des Gates bytegleich (Multiplikator ×(1−gate), gate=0 dort).
export const PILZ_SOURCE_HUE = { lo: 164, peakLo: 172, peakHi: 192, hi: 200 } as const;
export const PILZ_SOURCE_CHROMA_MIN = 0.15;
export const PILZ_SOURCE_CHROMA_PEAK = 0.22;
export const PILZ_SOURCE_LUMA_LO = 0.55;
export const PILZ_SOURCE_LUMA_PEAK = 0.7;

/** Rein: Hue (0..360°) aus sRGB 0..1 — Spiegel der GLSL-Berechnung unten. */
export function hueOfRGB(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0) return 0;
  if (mx === r) return (((g - b) / d) * 60 + 360) % 360;
  if (mx === g) return ((b - r) / d) * 60 + 120;
  return ((r - g) / d) * 60 + 240;
}

function ss(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Rein: Quell-Erhalt-Gate 0..1 — 1 = hell gesättigtes Pilz-SSOT-Türkis
 * (Emissive-Quelle), 0 = alles andere (bitgleich). TS-Spiegel des GLSL-Pfads
 * unten (gepinnt in tests/render3d-pilz-glow-quelle.test.ts). */
export function pilzSourceGate(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const chroma = mx - mn;
  if (chroma <= 0) return 0;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const hue = hueOfRGB(r, g, b);
  const hueK = ss(PILZ_SOURCE_HUE.lo, PILZ_SOURCE_HUE.peakLo, hue)
    * (1 - ss(PILZ_SOURCE_HUE.peakHi, PILZ_SOURCE_HUE.hi, hue));
  const chromaK = ss(PILZ_SOURCE_CHROMA_MIN, PILZ_SOURCE_CHROMA_PEAK, chroma);
  const lumaK = ss(PILZ_SOURCE_LUMA_LO, PILZ_SOURCE_LUMA_PEAK, luma);
  return hueK * chromaK * lumaK;
}

/**
 * uTime-Quelle für die animierte Körnung (m11-render3d-post-tsec K1):
 * Quell-Rangfolge je Stufe: explizites tSec-Argument > main-Lane-Messwert
 * (hostTSec, K2) > Wanduhr. Ein Stufenwert zählt nur, wenn er eine endliche
 * Zahl ist — 0 bleibt 0 (`??`-Semantik), NaN/∞ überspringen die Stufe (ein
 * NaN-Argument bei gültigem Messwert liefert also den Messwert, nicht die
 * Wanduhr). Ohne irgendeinen Sim-Zeit-Wert gilt die bisherige Wanduhr, damit
 * der Aufruf `post.render(scene, camera)` bitgleich zum Stand ohne tSec
 * bleibt (kein Verhalten-Change ohne Argument). Rein testbar (K3).
 */
export function resolvePostTimeSeconds(
  tSec: number | undefined,
  hostTSec: number | undefined,
  wallClock: () => number = () => performance.now() / 1000,
): number {
  if (tSec !== undefined && Number.isFinite(tSec)) return tSec;
  if (hostTSec !== undefined && Number.isFinite(hostTSec)) return hostTSec;
  return wallClock();
}

/**
 * Haupt-Lane-Messwert lesen (m11-render3d-post-tsec K2): main.ts (Lane
 * m11-render3d-main-bossmirror-live, K3 #18843) exponiert die Sim-Sekunden am
 * post.render-Aufruf je Frame als `__lf3d.post.tSec` (als Funktion `() =>
 * postTSec`; eine schlichte Zahl wird ebenfalls akzeptiert). Diese Lane liest
 * den Messwert NUR — main.ts bleibt unberührt. Fehlt der Messwert (alter
 * Stand, Tests, kein window) → undefined = Wanduhr-Fallback.
 */
export function readPostTSecFromHost(host?: unknown): number | undefined {
  let lf3d: unknown = host;
  if (lf3d === undefined) {
    try {
      lf3d = (window as unknown as { __lf3d?: unknown }).__lf3d;
    } catch {
      return undefined; // kein window (Tests/Node) → Fallback
    }
  }
  const post = (lf3d as { post?: { tSec?: unknown } } | undefined)?.post;
  const v = typeof post?.tSec === "function" ? (post.tSec as () => unknown)() : post?.tSec;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/**
 * Beleg-Hook (Muster __lf3dHero/__lf3dDetails): uTime-Feed des letzten
 * Composite-Frames — Probe scripts/m11-post-tsec-probe.mjs vergleicht
 * `__lf3d.post.tSec` gegen das tatsächlich an uTime übergebene Wert. Nur
 * Feldzugriffe je Frame, keine Allokation. Wird im Konstruktor als
 * `window.__lf3dPost` exponiert (dieselbe Objektidentität).
 */
export const postTimeHook = {
  lastTSecArg: null as number | null, // explizites Argument (null = keins)
  lastHostTSec: null as number | null, // aus __lf3d.post.tSec gelesen
  lastUTime: 0, // an das Uniform übergebener Wert
  /** Reward-Band (K2) des letzten Composite-Frames — Beleg-Felder der Probe. */
  rewardOn: 0,
  rewardRadius: 0,
  rewardCenterX: 0.5,
  rewardCenterY: 0.5,
  /** Truhen-Closeup-Belichtungsband (K2 dieser Lane) — Beleg-Felder. */
  chestExpoOn: 0,
  chestExpoRadius: 0,
  chestExpoCenterX: 0.5,
  chestExpoCenterY: 0.5,
  chestExpoKeep: 0,
  /** Laufzeit-Schalter (A/B im selben Build; ?rewardband=0 setzt den Default). */
  setRewardBandEnabled: null as ((on: boolean) => void) | null,
  /** Laufzeit-Schalter des Closeup-Bands (A/B im selben Build). */
  setChestExpoEnabled: null as ((on: boolean) => void) | null,
  /** Werte-Suchlauf der Probe (fester Kandidatensatz, K2). */
  setChestExpoTuning: null as ((gain: number, bloomCut: number) => void) | null,
  /** Paletten-LUT (Hebel 3): Zustand des letzten Frames (1 = an) + A/B-Schalter
   *  für eine Aufnahme im SELBEN Frame (gleiche Sim-Zeit). */
  lutOn: 0,
  setLutEnabled: null as ((on: boolean) => void) | null,
};

/** Probe-Override `?daynight=<simSeconds>` — friert die Kurve für Belege (null = live). */
function readDayNightOverride(): number | null {
  try {
    const raw = new URLSearchParams(location.search).get("daynight");
    if (raw === null) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? clampSimSeconds(v) : null;
  } catch {
    return null;
  }
}

const DAYNIGHT_OVERRIDE = readDayNightOverride();

/**
 * Sim-Sekunden für die Tageszeit-Kurve: bestehender Beleg-Export
 * `__lf3d.simSource.animTime()` (tick-gebunden, deterministisch bei fixem Seed).
 * Fehlt der Hook (Tests, Host ohne __lf3d) → 0 = Nacht = exakt der main-Stand;
 * eine fehlgeschlagene Bindung kann die Nachtkorridore nie verletzen.
 */
function resolveDayNightSeconds(): number {
  if (DAYNIGHT_OVERRIDE !== null) return DAYNIGHT_OVERRIDE;
  try {
    const t = (window as unknown as {
      __lf3d?: { simSource?: { animTime?: () => number } };
    }).__lf3d?.simSource?.animTime?.();
    if (typeof t === "number" && Number.isFinite(t)) return t;
  } catch {
    /* kein Host-Hook → Nacht */
  }
  return 0;
}

/** Query-Param `?dof=0` deaktiviert den DoF-Pass (Vorher/Nachher-Belege, K2). */
function resolveDofEnabled(): boolean {
  try {
    return new URLSearchParams(location.search).get("dof") !== "0";
  } catch {
    return DOF_DEFAULT_ON;
  }
}

// ---------------------------------------------------------------------------
// Reward-Band (Lane m11-render3d-chest-live-optik K2)
// ---------------------------------------------------------------------------
// Befund (K1, Belege ~/games/.evidence/m11-render3d-chest-live-optik/vorher/,
// Probe scripts/m11-chest-live-optik-probe.mjs, Renderer Mesa Intel RPL-S):
// die Truhe im Live-Frame ist AUSGEBLICHEN, obwohl die Szene korrekt ist —
//  - Truhen-Kern und Deckelfläche sitzen auf 216,9 = 255 × NIGHT_EXPOSURE 0,85
//    (p95 = p99 = 216,9 im Kern-ROI: alles oberhalb des Deckels ist EINE
//    geklemmte Fläche, daher AD „weich/flächig", Frame B 3/5 FAIL),
//  - Luma-Max im Live-Frame 238, Anteil > 250 = 0,00 % (post=0: 255 / geregelt),
//  - der Fehler ist NICHT truhen-eigen: `?post=0` gleicht die Truhe an die
//    Referenz an (gameplay-dev Karte #26721), `bloom=0`/`dof=0` ändern nichts.
// Ein GLOBALES Mittelband ist ausgeschlossen (engine-dev #30061: globales
// Mittelband 0,52 senkt std 69,3 → 53,0, Grenze 8) — deshalb dieser Hebel:
//
// EIN reward-/szenengebundenes Band im Composite-Pass. Es ist nur aktiv,
// solange eine Truhe der Bühne (scene-Objekt "chest", InstancedMesh) im
// REWARD-FENSTER steht — d.h. Zelle offen (aData.x = 1) oder Öffnungs-Glow
// (aData.y > 0). Eine geschlossene Truhe, ein despawnter Slot, ein fremder
// Frame (Boss/Standard) hat keine aktive Instanz ⇒ Maske 0 ⇒ der Pfad ist
// bytegleich (kein Pixel ausserhalb des Fensters ändert sich).
//
// Im Band (px-runder Kreis um die projizierte Truhe, Radius = 1,15 × halbe
// projizierte Truhenhöhe):
//  1. Kontrast um Pivot 0,5 (Faktor 1,6, luma-erhaltend skaliert): der
//     Exposure-Deckel 0,85 wird zu 1,06 → clamp 1,0 = WEISSPUNKT 255, der
//     Gradient darunter (Deckel 0,85 / Fase 0,7 / Korpus 0,5) wird wieder
//     lesbar — genau die Struktur, die die Klemme gelöscht hat.
//  2. Highlight-Kopfraum oberhalb 0,62..0,86 Luma Richtung 1,0 (0,95): der
//     Glow-Kern bleibt der hellste Punkt der Truhe („Kern 250-255").
// Beides NUR im Band; Exposure/Grade/Weißpunkt der Gesamtkette unberührt
// (Erhalt: night-exposure/post-grade/post-zielbild/post-dim-glow-Gates).
// Werte EINMAL hergeleitet (kein Werteloop): 1,6 = 0,85 → 1,06 deckt den
// Weisspunkt mit 6 % Reserve; 0,62/0,86 ist das gemessene Kern-Band
// (Kern-p95 216,9 / Deckelfläche ~0,6-0,7 im K1-Bild).
export const REWARD_BAND = {
  /** UV-Radius = radiusScale × halbe projizierte Truhenhöhe. */
  radiusScale: 1.15,  /** Weicher Rand: äusserer Anteil des Radius, in dem die Maske ausläuft. */
  softEdge: 0.35,
  /** Kontrast-Pivot (Grade-Mitte) und -Faktor im Band. */
  pivot: 0.5,
  contrast: 1.6,
  /** Highlight-Kopfraum: ab hiLo Richtung Weisspunkt, voll ab hiHi.
   *  AD-Runde 1: NICHT als breiter Weiss-Schleier (0,95 über 0,62..0,86) —
   *  der geklemmte Deckel liegt bei 0,85, dort traf der Schleier die ganze
   *  Truhenfläche und machte sie milchig-pink (= genau der AD-FAIL „weich/
   *  flächig", nur heller). Der Kontrast-Gain allein liefert den Weisspunkt
   *  (0,85 × 1,6-Pivot → 1,0); Kopfraum nur noch als schmaler Rim-Kick ganz
   *  oben, damit die hellste Kante der Truhe nicht flach wirkt. */
  hiLo: 0.86,
  hiHi: 0.97,
  /** AD-Runde 1: der Kopfraum ist ENTFERNT (0). Bei 0,18 zog er eine harte
   *  1–2 px weisse Kante auf die Deckel-Oberkante (Frame B 251 auf 2 px) —
   *  ein Kanten-Artefakt, kein Rim. Der Kontrast-Gain allein traegt den
   *  Weisspunkt (0,85 x 1,6-Pivot -> 1,0). */
  headroom: 0.0,
  /** Radius-Klemmen (UV, y-Achse) — Truhe zu weit weg/ausserhalb = kein Band. */
  minRadiusUv: 0.012,
  maxRadiusUv: 0.45,
  /** Kanal-Gain-Deckel und Luma-Epsilon (TS-Spiegel UND GLSL aus dieser Quelle,
   *  Reviewer minor 4: vorher zweimal als Magic Number). */
  gainMax: 3,
  lumaEps: 0.0001,
  /** Screen-Marge: Truhe bis 25 % ausserhalb des Bildes wirkt noch (Glow-Rand). */
  screenMargin: 0.25,
} as const;

// ---------------------------------------------------------------------------
// Weisspunkt-Schulter (Lane m11-render3d-post-truhen-kern-rest K1)
// ---------------------------------------------------------------------------
// Befund K0 (Belege ~/games/.evidence/m11-render3d-post-truhen-kern-rest/,
// Probe scripts/m11-post-truhen-kern-probe.mjs, Renderer Mesa Intel RPL-S):
// der Truhen-Kern liegt live auf dem Exposure-Deckel (255 × 0,85 = 216,9; im
// selben Frame gemessen 214,5), die Referenz ohne Post zeigt denselben Pixel
// bei 224,6-255. `?bloom=0`, `?lut=1` und `?encode=pow` ändern den Kern-Max
// nicht; `?daynight=1799` (Exposure 1,20) hebt ihn an ⇒ die kappende Stufe ist
// die Exposure-Multiplikation (post.ts:1213-1215), nicht Bloom/DoF/Encode.
//
// Hebel: EINZIG die Kanal-Verstaerkung im obersten Luma-Band (Schulter). Das
// Gate startet bei lo (Truhen-Deckel/Flaeche liegt bei 0,6-0,78 und bleibt
// damit bitgleich, Gate = 0) und ist ab hi voll; die Verstaerkung nimmt die
// Exposure-Kompression dort zurueck (1 / 0,85 = 1,176 plus Reserve fuer warme
// Kerne, deren Luma unter dem Kanal-Max liegt) und klemmt kanalweise auf
// 1,0 = Weisspunkt. Mitten/Schatten: Term = 0 ⇒ bitgleich. Kein neues
// Render-Target, keine Bloom-/DoF-/Grade-Aenderung.
//
// Werte EINMAL hergeleitet (kein Werteloop, K0-Zahlen): Kern live 0,841 Luma
// (214,5) → Gate lo 0,78 / hi 0,84 ist bei 0,841 voll (w ≈ 1) ⇒ ×1,25 ⇒ 1,0
// (Weisspunkt); 0,80 (204) → w ≈ 0,26 ⇒ ×1,07 (bleibt); 0,72 (184,
// Truhen-Korpus) → Gate 0 ⇒ unveraendert. Die fruehere Reward-Band-Loesung hob
// mit Pivot-Gain die GANZE Truhenflaeche (AD-R1: „weich/flaechig"); diese
// Schulter trifft nur das oberste Band.
export const HIGHLIGHT_WHITE = {
  /** Gate-Start (Luma, post-Split-Toning): darunter bitgleich. */
  lo: 0.78,
  /** Gate voll (Luma): ab dem gemessenen Kern-Band (0,84) volle Wirkung. */
  hi: 0.84,
  /** Kanal-Verstaerkung im vollen Gate (1 / NIGHT_EXPOSURE 0,85 = 1,176 plus
   *  Reserve fuer warme Kerne, deren Luma unter dem Kanal-Max liegt). */
  gain: 1.25,
} as const;

/**
 * TS-Spiegel der Weisspunkt-Schulter (GLSL-Block unten, gepinnt in
 * tests/render3d-post-truhen-kern.test.ts). Kanal-Verstaerkung nur im obersten
 * Luma-Band, kanalweise auf 1,0 geklemmt. Unterhalb `lo` ist das Ergebnis
 * bitgleich zur Eingabe (Gate = 0).
 */
export function highlightWhite(
  rgb: readonly [number, number, number],
): [number, number, number] {
  const l = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  const t = Math.min(1, Math.max(0, (l - HIGHLIGHT_WHITE.lo) / (HIGHLIGHT_WHITE.hi - HIGHLIGHT_WHITE.lo)));
  const w = t * t * (3 - 2 * t);
  if (w <= 0) return [rgb[0], rgb[1], rgb[2]];
  const g = 1 + (HIGHLIGHT_WHITE.gain - 1) * w;
  return [
    Math.min(1, rgb[0] * g),
    Math.min(1, rgb[1] * g),
    Math.min(1, rgb[2] * g),
  ];
}

/**
 * Maske des Reward-Bands an einem UV-Abstand (0..1, px-runder Abstand in
 * y-UV-Einheiten). `on` = 0 → exakt 0 (bitgleich); ausserhalb des Radius 0;
 * innerhalb des weichen Randes smoothstep-Auslauf. Rein testbar (K3).
 */
export function rewardBandMask(distUv: number, radiusUv: number, on: number): number {
  if (!(on > 0) || !(radiusUv > 0)) return 0;
  const inner = radiusUv * (1 - REWARD_BAND.softEdge);
  if (distUv <= inner) return on;
  if (distUv >= radiusUv) return 0;
  const t = (distUv - inner) / (radiusUv - inner);
  return on * (1 - t * t * (3 - 2 * t));
}

/**
 * Farbe im Band (TS-Spiegel des GLSL-Blocks, gepinnt in
 * tests/render3d-chest-live-optik.test.ts): Kontrast um den Pivot, luma-
 * erhaltend als Kanal-Gain (Hue bleibt), dann Highlight-Kopfraum Richtung
 * Weiß. `mask` = 0 liefert die Eingabe UNVERÄNDERT zurück (Bitgleichheit
 * ausserhalb des Reward-Fensters ist damit eine Eigenschaft der Funktion).
 */
export function rewardBandColor(
  rgb: readonly [number, number, number],
  mask: number,
): [number, number, number] {
  if (!(mask > 0)) return [rgb[0], rgb[1], rgb[2]];
  const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  const target = (luma - REWARD_BAND.pivot) * REWARD_BAND.contrast + REWARD_BAND.pivot;
  const gain = Math.min(REWARD_BAND.gainMax, Math.max(0, target / Math.max(luma, REWARD_BAND.lumaEps)));
  const hi = ss(REWARD_BAND.hiLo, REWARD_BAND.hiHi, luma) * REWARD_BAND.headroom;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    let c = Math.min(1, Math.max(0, rgb[i] * gain));
    c += (1 - c) * hi;
    out[i] = rgb[i] + (c - rgb[i]) * Math.min(1, mask);
  }
  return out;
}

/**
 * Reward-Instanz der Truhen-Bühne finden (rein, testbar): aktive Instanz mit
 * der stärksten Glut im Reward-Fenster. `matrix` = InstancedMesh-Instanzmatrizen
 * (16 floats je Slot, Skala 0 = geparkt → nie aktiv), `data` = aData-Attribut
 * (x = Zelle 0/1, y = Öffnungs-Glow). Rückgabe null = kein Reward-Fenster.
 */
export function rewardWindowInstance(
  count: number,
  matrix: ArrayLike<number>,
  data: ArrayLike<number> | null,
): { index: number; glow: number } | null {
  // Ohne aData gibt es keine Zell-/Glow-Info: dann NIE ein Band (fail-closed).
  // Sonst waere jede stehende Truhe Reward-Fenster = Dauerband (Reviewer minor 3).
  if (!data) return null;
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < count; i++) {
    const o = i * 16;
    // Geparkte Slots haben Skala 0 (alle Achsen). NICHT auf arr[o] > 0 prüfen:
    // die Bühne dreht jede Instanz um 180° um Y (chest.ts yRot), dadurch ist
    // die X-Achse negativ — das |…|-Maß der drei Skalenachsen ist robust.
    const scale =
      Math.abs(matrix[o]) + Math.abs(matrix[o + 5]) + Math.abs(matrix[o + 10]);
    if (!(scale > 0)) continue;
    const cell = data[i * 2];
    const glow = data[i * 2 + 1];
    // Reward-Fenster = offene Truhe (Zelle 1) ODER laufender Öffnungs-Glow;
    // die geschlossene Truhe davor bleibt bitgleich (kein Dauer-Band).
    if (!(cell > 0.5 || glow > 0.001)) continue;
    const score = glow + (cell > 0.5 ? 0.001 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx < 0 ? null : { index: bestIdx, glow: Math.max(0, bestScore) };
}

/**
 * Band-Platzierung aus projizierten NDC-Ecken (rein, testbar; Reviewer major 2:
 * die Platzierungsmathematik hing vorher ungetestet im Renderpfad).
 * `ndc` = pointCount × [x, y, z] in NDC, `aspect` = Höhe/Breite.
 * Liefert on = 0, wenn eine Ecke nicht im Clip-Volumen liegt (hinter der
 * Kamera) oder die Truhe weiter als `screenMargin` ausserhalb des Bildes steht;
 * Radius = max. Halbausdehnung (y-UV) × radiusScale, geklemmt.
 */
export function rewardBandView(
  ndc: ArrayLike<number>,
  pointCount: number,
  aspect: number,
  out: { on: number; cx: number; cy: number; radius: number } = { on: 0, cx: 0.5, cy: 0.5, radius: 0 },
): { on: number; cx: number; cy: number; radius: number } {
  const off = out;
  off.on = 0;
  off.cx = 0.5;
  off.cy = 0.5;
  off.radius = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pointCount; i++) {
    const z = ndc[i * 3 + 2];
    // z ausserhalb [-1, 1] = hinter der Kamera / ausserhalb des Clip-Volumens.
    if (!(z >= -1) || !(z <= 1)) return off;
    const ux = (ndc[i * 3] + 1) * 0.5;
    const uy = (1 - ndc[i * 3 + 1]) * 0.5;
    if (ux < minX) minX = ux;
    if (ux > maxX) maxX = ux;
    if (uy < minY) minY = uy;
    if (uy > maxY) maxY = uy;
  }
  if (!(maxX >= minX) || !(maxY >= minY)) return off;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const halfY = (maxY - minY) * 0.5;
  const halfX = (maxX - minX) * 0.5 * aspect;
  const radius = Math.min(
    REWARD_BAND.maxRadiusUv,
    Math.max(REWARD_BAND.minRadiusUv, Math.max(halfX, halfY) * REWARD_BAND.radiusScale),
  );
  const m = REWARD_BAND.screenMargin;
  const on = cx > -m && cx < 1 + m && cy > -m && cy < 1 + m ? 1 : 0;
  out.on = on;
  out.cx = cx;
  out.cy = cy;
  out.radius = on ? radius : 0;
  return out;
}

/**
 * Das Reward-Band ist OPT-IN (`?rewardband=1`), Default AUS.
 * Grund (AD-Abnahme dieser Lane, Belege
 * ~/games/.evidence/m11-render3d-chest-live-optik/ad/): der gemessene Hebel
 * hebt zwar den Weißpunkt des Truhen-Kerns (238,3 -> 253/254), verstärkt aber
 * die ohnehin schon helle Reward-Glow-Wolke des Öffnungs-Bursts zum weißen
 * Blob und nimmt dem Deckel die Sättigung (AD 2/5: "aufgeklebter blasser
 * Fleck"). Der Hebel bleibt als getestetes Werkzeug für einen Folge-Job
 * (Glow-/Bloom-Seite), aber die Spieloptik darf dadurch nicht schlechter
 * werden — deshalb Default aus.
 */
function resolveRewardBandEnabled(): boolean {
  try {
    return new URLSearchParams(location.search).get("rewardband") === "1";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Truhen-Closeup-Belichtungsband (Lane m11-render3d-chest-closeup-exposure K2)
// ---------------------------------------------------------------------------
// Befund (#31018, K1 dieser Lane, ~/games/.evidence/
// m11-render3d-chest-closeup-exposure/vorher/): im GEPOSTETEN Truhen-Closeup
// liegt der Kontakt-Kern unter der Truhe bei p50 199 (1280) / 213 (640) —
// letzteres ist der Exposure-Deckel 216 (= 255 × NIGHT_EXPOSURE 0,85) — und
// der Holz-Korpus ist eine cremige Fläche (p50 149/147 Luma, Sättigung
// 0,34/0,335). Der additive ADD-Bloom des Öffnungs-Bursts wäscht die Truhe,
// der Schatten wird von derselben Addition auf den Deckel gehoben. Ursache
// ist der Post-Composite (nicht chest.ts, dort ist die Geometrie abgenommen).
//
// Hebel: EIN szenen-/reward-gebundenes BAND um die Truhe. KEIN globales
// Mittelband — die Vor-Entscheidung `m11-render3d-post-chest-headroom` hat
// gemessen, dass ein globales Band lumaStd 69,3 → 53,0 kostet (abgelehnt).
// Das Band ist nur aktiv, wenn ALLE Bedingungen gelten:
//   1. Truhe im Reward-Fenster (offene Zelle oder Öffnungs-Glow — dieselbe
//      Bindung wie REWARD_BAND über `rewardWindowInstance`),
//   2. die Truhe PROJIZIERT im Closeup-Fenster (Höhe ≥ closeupMinHeightUv),
//   3. der Schalter ist an (`?chestexpo=0` ist der A/B-Beleg, Default an).
// Im Band wird das Bloom-Additiv zurückgenommen (`bloomCut`) und die lineare
// Belichtung gesenkt (`gain`): der Deckel-Wash WAR der Bloom, der Schatten kam
// von derselben Addition. Ausserhalb des Bands ist die Maske exakt 0 ⇒
// Composite bytegleich (Normalszene und Spiel-Frame bleiben unberührt).
//
// Werte EINMAL hergeleitet (kein Werteloop): gemessen ergibt der gebackene
// Stand (0,82 Gain + 0,75 Bloom-Cut) im K1/K4-A/B Holz −19 Luma (149→130),
// Deckel-Hotspot −22 (AD-Messung 191→169) und Kontaktschatten-Mittel −40
// (170→130) — der Bloom-Cut trägt den Schatten, der Gain das Holz; 25 % des
// Bloom-Additivs bleiben als Glanz (die Truhe bleibt beleuchtet).
export const CHEST_EXPO = {
  /** Band aktiv erst ab dieser projizierten Truhenhöhe (UV der Bildhöhe).
   *  K1: Closeup ≈ 0,39-0,41 · Spiel-Kamera ≈ 0,05 (Truhe ~40 px / 720). */
  closeupMinHeightUv: 0.18,
  /** Weicher Rand (Anteil des Radius). */
  softEdge: 0.35,
  /** Anteil des Bloom-Additivs, der im Band entfernt wird (0..1). */
  bloomCut: 0.75,
  /** Linearer Belichtungs-Gain im Band (1 = unverändert). */
  gain: 0.82,
  // Mitte/Radius des Bands kommen aus der projizierten Truhen-BBox über
  // `rewardBandView` (dieselbe Platzierung wie REWARD_BAND: radiusScale 1,15,
  // Klemmen 0,012–0,45 UV, Screen-Marge 0,25) — keine zweite Geometrie-Quelle.
} as const;

/** Closeup-Fenster (rein, testbar): 1 = die Truhe ist groß genug (Closeup). */
export function chestExpoWindow(heightUv: number): number {
  return heightUv >= CHEST_EXPO.closeupMinHeightUv ? 1 : 0;
}

/** Band-Maske (rein): Reward-Fenster UND Closeup-Fenster UND Schalter. */
export function chestExpoBand(rewardOn: number, heightUv: number, enabled = true): number {
  return enabled && rewardOn > 0 && chestExpoWindow(heightUv) > 0 ? 1 : 0;
}

/** `?chestexpo=0` = Band aus (A/B-Beleg im selben Build); Default an. */
function resolveChestExpoEnabled(): boolean {
  try {
    return new URLSearchParams(location.search).get("chestexpo") !== "0";
  } catch {
    return true;
  }
}

/** Query-Param `?bloom=0|1` — Beleg-Override (Muster `?dof=0`): Bloom-Pass für
 * Vorher/Nachher-Belege. null = Normalbetrieb (an). */
function resolveBloomOverride(): boolean | null {
  try {
    const raw = new URLSearchParams(location.search).get("bloom");
    if (raw === null) return null;
    return raw !== "0";
  } catch {
    return null;
  }
}

/** Echter sRGB-Encode für HELLE Linearwerte (K2 dieser Lane, dokumentierter
 * Rest-Hebel der boden-post-Lane: Einfach-Encode-Kompressor ~0,5 bei Luma
 * 0,85 — das Encode-Derivat halbiert die Linear-Struktur heller Bodentexeln).
 *
 * HYBRID statt global: unter ENCODE_SRGB_LO bleibt der Einfach-Encode pow
 * 1/2.2 aktiv (bitgleich zum Vorher-Stand), ab der Schwelle greift die echte
 * sRGB-Piecewise-Kurve (IEC 61966-2-1). Begründung (kuehl-Falsifikation a2,
 * tests/render3d-post-kuehl-bodenlicht.test.ts): GLOBALER sRGB-Encode hebt
 * nicht, sondern senkt die toe-Nahen Dunkelwerte (12.92-Segment unter
 * pow-Kurve) — crushBShare 15,8 → 55,3 % = ERHALT-Bruch der Grade-Knee-Bänder.
 * Der helle Zweig ab 0,5 Linear (Lantern-Pool-Kern 0,85–1,15) ändert
 * Dunkelwerte nie — unlit-Rechtecke und B-Kanal bleiben bytegleich.
 * Vorher-Override `?encode=pow` (Muster `?dof=0`) restauriert den alten
 * Einfach-Encode komplett (A/B-Beleg der Probe). */
export const ENCODE_SRGB_LO = 0.5;

/** Query-Param `?bloommask=0|1` — Beleg-Override (Muster `?dof=0`): Bloom-Pool-
 * Maske an/aus für den Pixel-Diff-Nachweis (außerhalb des Pools bitgleich). */
function resolveBloomPoolMaskOverride(): boolean {
  try {
    const raw = new URLSearchParams(location.search).get("bloommask");
    return raw !== "0";
  } catch {
    return true;
  }
}

/** Query-Param `?encode=pow` — Vorher-Override (Muster `?dof=0`): alter
 * Einfach-Encode pow 1/2.2 auf dem GANZEN Bereich (Vorher-Baseline der Probe). */
const ENCODE_POW = (() => {
  try {
    return new URLSearchParams(location.search).get("encode") === "pow";
  } catch {
    return false;
  }
})();

/** Encode-GLSL je Beleg-Override (siehe ENCODE_POW): hybrid = pow unter
 * ENCODE_SRGB_LO, echte sRGB-Piecewise darüber (C0 am Übergang, Sprung
 * < 0,001 sRGB). */
const ENCODE_GLSL = ENCODE_POW
  ? /* glsl */ `
  color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));`
  : /* glsl */ `
  vec3 enc = max(color, vec3(0.0));
  vec3 powEnc = pow(enc, vec3(1.0 / 2.2));
  vec3 srgbEnc = mix(enc * 12.92, vec3(1.055) * pow(enc, vec3(1.0 / 2.4)) - vec3(0.055), step(vec3(0.0031308), enc));
  color = mix(powEnc, srgbEnc, step(vec3(${ENCODE_SRGB_LO.toFixed(4)}), enc));`;

/** TS-Spiegel des Encodes (gepinnt in tests/render3d-post-encode.test.ts):
 * encodeChannel implementiert exakt den GLSL-Pfad (hybrid, siehe oben). */
export function encodeChannel(x: number): number {
  const c = Math.max(x, 0);
  const powEnc = Math.pow(c, 1 / 2.2);
  if (ENCODE_POW) return powEnc;
  const srgbEnc = c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return c < ENCODE_SRGB_LO ? powEnc : srgbEnc;
}

/** Kompressor-Faktor (Encode-Derivat, zentraler Differenzquotient) an der
 * Luma-Stufe x — Kennzahl der Lane: wie viel Linear-Struktur den Encode
 * überlebt (1 = neutral, 0,5 = halbiert). Probe schreibt die Tabelle je
 * Luma-Stufe ins JSON, Test pinnt die Banden. */
export function encodeKompressor(x: number, h = 0.01): { pow: number; srgb: number } {
  const powF = (Math.pow(x + h, 1 / 2.2) - Math.pow(Math.max(x - h, 0), 1 / 2.2)) / (2 * h);
  const sl = Math.max(x - h, 1e-6);
  const sh = x + h;
  const srgb = (y: number) => (y < 0.0031308 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055);
  return { pow: powF, srgb: (srgb(sh) - srgb(sl)) / (sh - sl) };
}

/** Bloom-Pool-Maske (K3 dieser Lane, dokumentierter Rest-Hebel 2: „weiche
 * Bloom-Wasche über dem Lantern-Pool" — AD-Befund „angemalt/neon").
 *
 * Form: das Bloom-Additiv im Composite wird innerhalb des Bodenlicht-Pools
 * maskenbasiert gedämpft (multiplikativ auf den Bloom-Term ONLY — Szene/DoF/
 * Grade unberührt), Radius an den Bodenlicht-Pool gekoppelt: der frozen
 * Anker der bodenlicht-pool-Probe misst den Pool mit 85 px Radius
 * (LANTERN_GROUND_RADIUS_M 2,45 m in der game-Kamera) = 85/720 UV-y. Fade
 * [0,75·R, 1,15·R] — außerhalb von R_OUT ist die Maske exakt 0 (bloomAdd
 * unberührt = BITGLEICH, Pixel-Diff-Nachweis der Probe). Wert EINMAL
 * festgelegt (kein Suchlauf): KEEP 0,4 heißt −60 % Bloom-Gewicht im
 * Pool-Kern. Runtime-Schalter setBloomPoolMaskEnabled() / ?bloommask=0
 * (Muster ?dof=0) für Vorher/Nachher-Belege. */
export const BLOOM_POOL_KEEP = 0.4;
export const BLOOM_POOL_R = 85 / 720; // Bodenlicht-Pool ≈ 2,45 m (frozen Anker 85 px)
export const BLOOM_POOL_R_IN = BLOOM_POOL_R * 0.75; // voller Effekt ab hier
export const BLOOM_POOL_R_OUT = BLOOM_POOL_R * 1.15; // bitgleich außerhalb

/** TS-Spiegel der Maske (gepinnt in tests/render3d-post-encode.test.ts):
 * 1 im Pool-Kern (voll effectiv), smoothstep-Fade, 0 außerhalb R_OUT —
 * C0-stetig an beiden Enden. on=false → 0 (Schalter aus = bitgleich). */
export function bloomPoolMask(distY: number, on = true): number {
  if (!on) return 0;
  const t = Math.min(1, Math.max(0, (distY - BLOOM_POOL_R_IN) / (BLOOM_POOL_R_OUT - BLOOM_POOL_R_IN)));
  return 1 - (t * t * (3 - 2 * t));
}

/** Toon-Band-Kanten (Resthebel der Vorgänger-Lane m11-look-toon-lichtbaender,
 * AD-R2: „die Kantenweichheit von 20–40 px stammt NICHT aus dem Band-Shader
 * (der quantisiert hart), sondern aus der Post-Kette (Bloom + DoF)").
 *
 * DoF ist im Fokus-Band um die Bildmitte exakt 0 (Pool liegt dort) — der
 * Weichzeichner der Bandkanten ist der BLOOM: Bright-Pass auf 1/4 Auflösung
 * + zwei 5-Tap-Gauss-Pässe ≈ 13–26 px bei 1280. Diese zweite Maske dämpft
 * NUR das Bloom-Additiv im Laternen-Radius (BAND_EDGE_R = 5,4 m ≡ 187 px/720,
 * deckungsgleich mit TOON_POOL_RADIUS_M in materials.ts). Szene, DoF, Grade,
 * LUT bleiben unberührt; außerhalb R ist die Maske 0 und `uBloomMaskOn = 0`
 * (`?bloommask=0`) schaltet sie mit der bestehenden Pool-Maske ab → A/B im
 * selben Build, außerhalb des Pools bitgleich.
 *
 * KEEP einmal festgelegt (kein Suchlauf): ein Rest Glanz bleibt, die
 * Stufenkante selbst kommt aus dem Szene-RT und wird nicht mehr überstrahlt.
 * Runde 1 (0,45) nahm nur den sichtbaren Glanzrand, die Kanten blieben weich
 * (A/B-Crop 2x) → Runde 2 stellt 0,20: der Bloom trägt an den Bandkanten nur
 * noch 1/5 bei. Bewertet an A/B-Crops + warm_pct-Gate, nicht per Augenmaß-Loop. */
export const BAND_EDGE_R = 187 / 720;
export const BAND_EDGE_KEEP = 0.2;
export const BAND_EDGE_R_IN = BAND_EDGE_R * 0.92;

/** TS-Spiegel der Band-Maske: 1 im Laternen-Radius, Fade 0,92·R…R, 0 außen.
 * on=false → 0 (bitgleich zum Stand ohne den Hebel). */
export function bandEdgeMask(distY: number, on = true): number {
  if (!on) return 0;
  const t = Math.min(1, Math.max(0, (distY - BAND_EDGE_R_IN) / (BAND_EDGE_R - BAND_EDGE_R_IN)));
  return 1 - (t * t * (3 - 2 * t));
}

/** Pool-Farbe: Laterne statt Feuer (AD-R2-Befund der Vorgänger-Lane: „Farbe:
 * Pool liest ‚Feuer' statt ‚Laterne'"). Die Laternenfarbe selbst ist im
 * Briefing fixiert (2,5/1,55/0,55 → materials.ts TOON_LANTERN_COLOR, Test-Pin)
 * und der Warm-Tint des Bodens sitzt im fremd beanspruchten worldfield.ts —
 * der verfügbare Hebel ist der Composite: im Laternen-Radius wird die Sättigung
 * der WARMEN Pixel (r > b) luma-erhaltend um DESAT zurückgenommen. Zielwert ist
 * die gemessene Sättigung des Zielbilds (Lookdev Stufe 2: 56 %).
 *
 * Radius EIGENE Maske (AD-R3-Befund, belegt): die erste Runde hing an
 * `bandEdgeMask` (R = 187 px), die Sättigungsmessung läuft aber bis r < 260 px —
 * die äußere Warmzone (≈ 48 % der Poolfläche) blieb unentsättigt, gemessen
 * 66 % statt der erwarteten ~57 % (Rechnung 0,5·79·0,73 + 0,5·79 ≈ 68).
 * POOL_CHROMA_R = 260/720 (≈ 7,5 m Bildradius) mit Fade 0,85…1,0 deckt die
 * gemessene Warmzone. DESAT 0,38: die HSV-Sättigung reagiert sublinear
 * (gemessen: 0,27 senkt den Kern 83,9 → 69,5 % = −14,4 pp); für die Ziel-Differenz
 * −21 pp gegen das Zielbild (80 → 56 %) folgt 0,27·21/14,4 ≈ 0,39; gewählt 0,35,
 * weil 0,38 in Pose p1 das vorbestehende warm_pct-Gate 4–12 auf 3,5 drückt.
 * aus dieser Messung abgeleitet, kein Suchlauf. */
export const POOL_CHROMA_DESAT = 0.35;
export const POOL_CHROMA_R = 260 / 720;
export const POOL_CHROMA_R_IN = POOL_CHROMA_R * 0.85;

/** TS-Spiegel der Farb-Maske: 1 im Warm-Pool, Fade 0,85·R…R, 0 außen. */
export function poolChromaMask(distY: number, on = true): number {
  if (!on) return 0;
  const t = Math.min(1, Math.max(0, (distY - POOL_CHROMA_R_IN) / (POOL_CHROMA_R - POOL_CHROMA_R_IN)));
  return 1 - (t * t * (3 - 2 * t));
}

/** TS-Spiegel: Farb-Anteil, der auf den Luma-Grauwert gezogen wird. */
export function poolChromaMix(distY: number, warm = 1, on = true): number {
  return POOL_CHROMA_DESAT * warm * poolChromaMask(distY, on);
}

/** Warm-Saum-Carve-out (Lane m11-render3d-post-warmsaum-carveout K1): der
 * Pool-Desat nimmt auch der additiven Rim-Chroma am Gegner-Billboard die
 * Waerme (K0-Beleg: er haelt nur 66,8 % der Rim-r-b gegen `?bloommask=0`,
 * Deckungsgleich mit 1 − POOL_CHROMA_DESAT = 0,65; Luma bleibt, weil der Mix
 * luma-erhaltend ist).
 *
 * Warum NICHT eine reine Warm-Chroma-Schwelle (Briefing-Vorschlag): im
 * gemessenen Bild ueberlappt der Boden-Pool mit dem Rim — pre-desat r−b
 * (sRGB) Boden p50 0,211 / p90 0,314 gegen Rim p50 0,259 / p10 0,163. Eine
 * Schwelle, die den Rim rettet, entwaehrt > 40 % der Bodenpixel dem Desat
 * (Trockenlauf an den K0-Frames, simcarve.mjs: +46 % Boden-r-b). Deshalb
 * nutzt der Carve das einzige Merkmal, das Rim und Boden trennt: der Rim ist
 * eine duenne warme Kante VOR dunklem Koerper, der Boden ist flaechig warm.
 *
 * Maske = Luma-Differenz zum dunkelsten Nachbarn (±2 Texel, lineare Szene):
 * Rim-Median 0,032 / p10 0,017, Boden-Median 0,0015 / p90 0,028 (nur
 * randnahe Gras-/Prop-Kanten). smoothstep 0,008…0,020 ⇒ 85 % der Rim-Pixel
 * behalten die volle Chroma, ~7 % des Boden-r-b bleiben un-desaturiert
 * (Luma-Aenderung exakt 0, Mix ist luma-erhaltend). Werte EINMAL aus dem
 * K0-Frame gewaehlt, kein Suchlauf; 4 zusaetzliche Taps NUR im warmen Pool,
 * kein neuer Pass. */
export const POOL_RIM_CARVE_LO = 0.006;
export const POOL_RIM_CARVE_HI = 0.016;

/** TS-Spiegel: 1 = Rim-Kante (Desat aussetzen), 0 = Flaeche (Desat wie bisher).
 * `centerLuma`/`neighborMinLuma` sind lineare Lumas der Szene (vor Encode). */
export function poolRimCarve(centerLuma: number, neighborMinLuma: number): number {
  const t = Math.min(1, Math.max(0, (centerLuma - neighborMinLuma - POOL_RIM_CARVE_LO) / (POOL_RIM_CARVE_HI - POOL_RIM_CARVE_LO)));
  return t * t * (3 - 2 * t);
}

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(c.rgb * max(l - uThreshold, 0.0), 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uDir; // Texel-Schritt in UV
varying vec2 vUv;
void main() {
  vec3 acc = texture2D(tSrc, vUv).rgb * 0.227;
  acc += texture2D(tSrc, vUv + uDir * 1.3846).rgb * 0.316;
  acc += texture2D(tSrc, vUv - uDir * 1.3846).rgb * 0.316;
  acc += texture2D(tSrc, vUv + uDir * 3.2308).rgb * 0.070;
  acc += texture2D(tSrc, vUv - uDir * 3.2308).rgb * 0.070;
  gl_FragColor = vec4(acc, 1.0);
}
`;

// COMPOSITE_FRAG exportiert — Tests pinnen die Kontur-Wiederanreicherung
// (Lane m11-render3d-post-dof-rand-kontur) an den echten Shader-Text.
export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tDof;     // weichgezeichnete Kopie der Szene (halbe Höhe)
uniform vec2 uTexel;        // 1 / Low-Res-Auflösung
uniform float uBloom;
uniform float uDof;         // DoF-Stärke (0 = aus, Vorher/Nachher)
uniform float uFocus;       // vertikaler Fokus (UV, Bildmitte = Spieler)
uniform float uGrade;       // Nacht-Grade: Kontrast um die Mitte (K3 m11-render3d-post-grade)
uniform float uExposure;    // Nachtszene-Exposure (m11-render3d-night-exposure), Neutral 1.0
uniform vec3 uTint;         // Leuchtfarbe der Tageszeit (m11-render3d-dawn-cycle), Neutral (1,1,1)
uniform float uVignette;    // Vignette-Stärke (0..1, Ecken maximal)
uniform float uGrain;       // Körnungs-Amplitude (0..1, nur Schatten)
uniform float uTime;        // Sekunden — animierte Körnung
uniform vec3 uSplitShadow;  // Split-Toning: Tint Schatten (kühl, luma-neutral, F9)
uniform vec3 uSplitWarm;    // Split-Toning: Tint Lichter (warm, luma-neutral, F9)
uniform vec2 uSplit;        // Split-Toning: x = Schatten-Stärke, y = Lichter-Stärke (0..1)
uniform vec2 uPoolCenter;   // Bloom-Pool-Maske: Screen-UV des Bodenlicht-Pools (Spieler/Laterne)
uniform float uBloomPoolKeep; // Bloom-Pool-Maske: Restgewicht im Pool-Kern (0..1)
uniform float uBloomMaskOn;   // Bloom-Pool-Maske: Schalter (1 = an, 0 = bitgleich aus)
uniform vec2 uRewardCenter;   // Reward-Band: Screen-UV der Truhen-Mitte
uniform float uRewardRadius;  // Reward-Band: UV-Radius (y-Achse), 0 = aus
uniform float uRewardOn;      // Reward-Band: 1 = Truhe im Reward-Fenster, sonst 0
uniform vec2 uChestExpoCenter;  // Closeup-Band: Screen-UV der Truhen-Mitte
uniform float uChestExpoRadius; // Closeup-Band: UV-Radius (y-Achse), 0 = aus
uniform float uChestExpoOn;     // Closeup-Band: 1 = Truhe im Closeup-Reward-Fenster
uniform float uChestExpoGain;   // Closeup-Band: linearer Belichtungs-Gain (CHEST_EXPO.gain)
uniform float uChestExpoBloomCut; // Closeup-Band: entfernter Bloom-Anteil (CHEST_EXPO.bloomCut)
uniform sampler2D tLut;        // 32³-Paletten-LUT (1024×32 RGBA, Nearest) — Hebel 3
uniform float uLutOn;          // 1 = Dither + Paletten-LUT als LETZTER Schritt, 0 = bitgleich aus
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Ordered Dither, Bayer 4×4 (Technik wie lookdev.js:361-363: konstantes
// Array + konstant gebundene Schleife — GLSL-ES-1.0-sicher, keine dynamische
// Array-Indizierung).
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16];
  m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
  m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for (int k = 0; k < 16; k++) if (k == i) return (m[k] + 0.5) / 16.0;
  return 0.5;
}

// 32³-Zelle → Palettenfarbe (lookdev.js:364-365). Die LUT wurde in JS in
// OKLab gebaut (Helligkeit 1.0, Chroma 2.2) — hier nur die Abfrage.
vec3 lutSnap(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  float r = floor(c.r * 31.0 + 0.5), g = floor(c.g * 31.0 + 0.5), b = floor(c.b * 31.0 + 0.5);
  return texture2D(tLut, vec2((b * 32.0 + r + 0.5) / 1024.0, (g + 0.5) / 32.0)).rgb;
}

void main() {
  vec3 scene = texture2D(tScene, vUv).rgb;

  // Tiefenunschärfe (HD-2D-Tilt-Shift, Stufe hoch): Blur-RT nur am oberen/unteren
  // Bildrand einmischen, Fokus-Band um uFocus bleibt scharf (Diorama-Look).
  // Enthält mains "K3 Hebel 3" (kräftiger: Stärke 0.8, Band 0.24 >= 0.26).
  vec3 dof = texture2D(tDof, vUv).rgb;
  float band = smoothstep(0.24, 0.46, abs(vUv.y - uFocus));
  vec3 color = mix(scene, dof, band * uDof);
  // Kontur-Wiederanreicherung (Lane m11-render3d-post-dof-rand-kontur,
  // Option 3): High-Pass (scene − dof), HELL Seite only, im Band auf color —
  // siehe Konstanten-Kommentar oben. Feldmitte (band = 0) bytegleich (Term 0).
  color += max(scene - dof, vec3(0.0)) * band * uDof * ${DOF_KONTUR_GAIN.toFixed(2)};

  // Bloom nur aus hellen/emissiven Flächen. K3 dieser Lane: innerhalb des
  // Bodenlicht-Pools wird NUR das Bloom-Additiv maskenbasiert gedämpft
  // (BLOOM_POOL-Kommentar) — die weiche Wasche glättet die Bodentextur im
  // Kern. Außerhalb BLOOM_POOL_R_OUT ist die Maske exakt 0 → bloomAdd
  // unberührt (bitgleich, Pixel-Diff-Nachweis Probe --maskdiff). Der
  // Seitenverhältnis-Faktor macht den Kreis aus UV-Einheiten px-kreisrund.
  vec3 bloomAdd = texture2D(tBloom, vUv).rgb * uBloom;
  float poolD = length((vUv - uPoolCenter) * vec2(uTexel.y / uTexel.x, 1.0));
  float poolMask = (1.0 - smoothstep(${BLOOM_POOL_R_IN.toFixed(5)}, ${BLOOM_POOL_R_OUT.toFixed(5)}, poolD)) * uBloomMaskOn;
  bloomAdd *= mix(vec3(1.0), vec3(uBloomPoolKeep), poolMask);
  // Toon-Band-Kanten (Resthebel, Konstanten-Kommentar bei BAND_EDGE_R): der
  // Bloom-Schleier überstrahlt die harten Stufenkanten des Boden-Shaders. Die
  // Maske dämpft NUR bloomAdd im Laternen-Radius — die Szene behält die
  // quantisierten Stufen 0/0,32/0,62/1,0 unverändert, nur ihre Kante wird
  // nicht mehr weichgezeichnet. uBloomMaskOn = 0 ⇒ kein Term (bitgleich).
  float bandMask = (1.0 - smoothstep(${BAND_EDGE_R_IN.toFixed(5)}, ${BAND_EDGE_R.toFixed(5)}, poolD)) * uBloomMaskOn;
  bloomAdd *= mix(vec3(1.0), vec3(${BAND_EDGE_KEEP.toFixed(2)}), bandMask);
  color += bloomAdd;

  // Truhen-Closeup-Belichtungsband (K2 dieser Lane, Kommentar bei CHEST_EXPO):
  // NUR im Reward-Fenster UND Closeup (uChestExpoOn). Das Bloom-Additiv wird
  // zurückgenommen — der Deckel-Wash IST der additive Burst-Glow — und die
  // lineare Belichtung gesenkt: der Exposure-Deckel 0,85 (216) hatte
  // Kontaktschatten und Holz auf EINE Fläche gedrückt. cbMask = 0 ⇒ color und
  // bloomAdd unverändert (Normalszene/Spiel-Frame bytegleich).
  float cbD = length((vUv - uChestExpoCenter) * vec2(uTexel.y / uTexel.x, 1.0));
  float cbInner = uChestExpoRadius * ${(1 - CHEST_EXPO.softEdge).toFixed(2)};
  float cbMask = (1.0 - smoothstep(cbInner, uChestExpoRadius, cbD)) * uChestExpoOn;
  if (cbMask > 0.0) {
    color -= bloomAdd * (cbMask * uChestExpoBloomCut);
    color *= mix(vec3(1.0), vec3(uChestExpoGain), cbMask);
  }

  // linear → sRGB (Szene wurde linear in die RT gerendert). K2 dieser Lane:
  // HYBRID-Encode — echter sRGB-Piecewise für helle Linearwerte (≥
  // ENCODE_SRGB_LO, Kompressor-Hebel der boden-post-Lane), Einfach-Encode
  // pow 1/2.2 darunter (unlit/B-Kanal bytegleich). Vorher-Override
  // ?encode=pow (ENCODE_GLSL oben, Kommentar dort).
${ENCODE_GLSL}

  // Chroma-Erhalt dim-additiver Glows (Lane m11-render3d-glow-tonung K2,
  // Konstanten-/Befund-Kommentar oben): Band-Knee um die Kern-Luma der
  // schwachen Glows, luma-erhaltende Chroma-Anhebung — gleicht die vom
  // Einfach-Encode/Grade/Split verursachte Neutralton-Kompression aus, ohne
  // starke dunkle Glows (ember) oder Highlights/Near-White zu berühren.
  float gcLuma = dot(color, vec3(0.299, 0.587, 0.114));
  float gcKnee = smoothstep(${GLOW_CHROMA_BAND.lo.toFixed(2)}, ${GLOW_CHROMA_BAND.peakLo.toFixed(2)}, gcLuma)
    * (1.0 - smoothstep(${GLOW_CHROMA_BAND.peakHi.toFixed(2)}, ${GLOW_CHROMA_BAND.hi.toFixed(2)}, gcLuma));
  color = vec3(gcLuma) + (color - vec3(gcLuma)) * (1.0 + ${GLOW_CHROMA_RESTORE.toFixed(2)} * gcKnee);

  // Nacht-Grade (K3 m11-render3d-post-grade, Severity "hoch" Washout): sanfter
  // Kontrast um die Bildmitte gibt die durch den Encode angehobenen Schatten
  // anteilig zurück (game: Michelson 0,36→0,17 Vorher; Zielkorridor in der
  // Lane-Doku festgelegt VOR der Messung). Kein neuer Pass.
  vec3 graded = (color - vec3(0.5)) * uGrade + vec3(0.5);
  // Grade-Knee (diese Lane, Kommentar bei GRADE_KNEE_HI): die harten Klemmen
  // der Grade-Stufe (oben ab sRGB 0,9 → R p50=p95=217 im Lantern-Kern,
  // unten ab sRGB 0,1 → B p50=1, Chroma-Crush) löschen die Bodentextur-
  // Struktur im Lichtkreis. Overrange wird weich komprimiert statt geklemmt —
  // außerhalb der Knie-Regionen bytegleich zum Stand ohne Knee.
  vec3 kt = clamp((graded - vec3(${GRADE_KNEE_HI.toFixed(2)})) / vec3(${(GRADE_XMAX - GRADE_KNEE_HI).toFixed(4)}), 0.0, 1.0);
  vec3 hiOut = vec3(${GRADE_KNEE_HI.toFixed(2)}) + (vec3(1.0) - vec3(${GRADE_KNEE_HI.toFixed(2)})) * (1.0 - (1.0 - kt) * (1.0 - kt));
  vec3 ks = clamp((graded - vec3(${GRADE_XMIN.toFixed(4)})) / vec3(${(GRADE_KNEE_LO - GRADE_XMIN).toFixed(4)}), 0.0, 1.0);
  vec3 loOut = vec3(${GRADE_KNEE_LO.toFixed(2)}) * ks * ks;
  color = mix(loOut, graded, step(vec3(${GRADE_KNEE_LO.toFixed(2)}), graded));
  color = mix(color, hiOut, step(vec3(${GRADE_KNEE_HI.toFixed(2)}), graded));

  // Exposure (m11-render3d-night-exposure, nach dem Grade-Pfad): belichtete
  // Nahe abdunkeln, dunkle Moordistanz unberührt (Luminanz-Gate, Konstanten-
  // Kommentar oben). Eine Uniform, keine neuen Passes; Neutralwert 1.0.
  // K2 (m11-render3d-pilz-glow-quelle): hell gesättigtes Pilz-SSOT-Türkis
  // (Emissive-Quelle) wird aus der Abdunklung AUSGENOMMEN — sonst kollabiert
  // die Quelle in die Luma ihres eigenen Glows (K1-Befund, FAIL 2/5 #24528).
  float lfPzMx = max(max(color.r, color.g), color.b);
  float lfPzMn = min(min(color.r, color.g), color.b);
  float lfPzC = lfPzMx - lfPzMn;
  float lfPzHue = 0.0;
  if (lfPzC > 0.0) {
    if (lfPzMx == color.r) lfPzHue = mod((color.g - color.b) / lfPzC * 60.0, 360.0);
    else if (lfPzMx == color.g) lfPzHue = (color.b - color.r) / lfPzC * 60.0 + 120.0;
    else lfPzHue = (color.r - color.g) / lfPzC * 60.0 + 240.0;
  }
  float lfPzGate =
    smoothstep(${PILZ_SOURCE_HUE.lo.toFixed(1)}, ${PILZ_SOURCE_HUE.peakLo.toFixed(1)}, lfPzHue)
    * (1.0 - smoothstep(${PILZ_SOURCE_HUE.peakHi.toFixed(1)}, ${PILZ_SOURCE_HUE.hi.toFixed(1)}, lfPzHue))
    * smoothstep(${PILZ_SOURCE_CHROMA_MIN.toFixed(2)}, ${PILZ_SOURCE_CHROMA_PEAK.toFixed(2)}, lfPzC)
    * smoothstep(${PILZ_SOURCE_LUMA_LO.toFixed(2)}, ${PILZ_SOURCE_LUMA_PEAK.toFixed(2)},
      dot(color, vec3(0.299, 0.587, 0.114)));
  float expGate = smoothstep(${EXPOSURE_GATE_LO.toFixed(2)}, ${EXPOSURE_GATE_HI.toFixed(2)},
    dot(color, vec3(0.299, 0.587, 0.114)));
  color *= mix(vec3(1.0), vec3(uExposure), expGate * (1.0 - lfPzGate));

  // Leuchtfarbe (m11-render3d-dawn-cycle, im SELBEN Luminanz-Gate wie die
  // Exposure — keine neuen Passes): Dawn-Wärme (amber) nur auf dem belichteten
  // Band; nachts uTint = (1,1,1) → Multiplikation mit 1,0 bit-exakt identisch
  // zum main-Stand (Korridore night-exposure unberührt).
  // K2 (m11-render3d-pilz-glow-quelle): bewusst NICHT gegated — der Quell-Erhalt
  // ist Nacht-Scope (K1-Befund); morgens (uTint ≠ 1) wird die Quelle weiterhin
  // amber-getönt (Erhalt dawn-cycle-Korridor).
  color *= mix(vec3(1.0), uTint, expGate);

  // Vignette (K3, Severity "mittel" fehlte): Moor-Nacht-Abdunklung zum Bildrand,
  // Mitte (Spieler/Gegner) unberührt.
  float vig = 1.0 - uVignette * smoothstep(0.3, 0.7, distance(vUv, vec2(0.5)));
  color *= vig;

  // Split-Toning (F9, Lane m11-render3d-post-zielbild K2): Schatten Richtung
  // kühles Blau (Mond), Lichter Richtung warm (Laterne/Glut). Multiplikativ,
  // Tints luminanz-neutral → kein Aufhellungs-/Abdunklungspfad (Gesamt-Luma
  // bleibt, Korridor 50–75 unberührt). Vor der Körnung, damit das Dither unberührt bleibt.
  float stLuma = dot(color, vec3(0.299, 0.587, 0.114));
  float stShadowK = (1.0 - smoothstep(0.06, 0.40, stLuma)) * uSplit.x;
  // K2 (m11-render3d-pilz-glow-quelle): die Quelle bleibt vom warmen Lichter-
  // Tint ausgenommen (lfPzGate oben — das Final-Türkis wird sonst an der
  // eigenen Hue-Position entsättigt, K1-Befund r 79→115). Dimme Glows/Rest
  // bleiben bitgleich (Multiplikator ×(1−gate), gate=0 dort).
  float stWarmK = smoothstep(0.50, 0.78, stLuma) * uSplit.y * (1.0 - lfPzGate);
  color *= mix(vec3(1.0), uSplitShadow, stShadowK);
  color *= mix(vec3(1.0), uSplitWarm, stWarmK);

  // Weisspunkt-Schulter (K1 dieser Lane, Konstanten-Kommentar bei
  // HIGHLIGHT_WHITE): die Exposure-Stufe komprimiert ALLE Lichter auf
  // 255 × uExposure; im obersten Luma-Band wird die Kompression zurueckgenommen
  // (Kanal-Gain, kanalweise 1,0 geklemmt = Weisspunkt). Unterhalb lo ist das
  // Gate 0 ⇒ Mitten/Schatten bitgleich; Decke/Flaeche der Truhe (0,6-0,78)
  // unveraendert, nur der emissive Kern erreicht 255.
  float wpL = dot(color, vec3(0.299, 0.587, 0.114));
  float wpW = smoothstep(${HIGHLIGHT_WHITE.lo.toFixed(2)}, ${HIGHLIGHT_WHITE.hi.toFixed(2)}, wpL);
  color = mix(color, min(color * ${HIGHLIGHT_WHITE.gain.toFixed(2)}, vec3(1.0)), wpW);

  // Chroma-Floor dim-additiver Glows (Lane m11-render3d-post-dim-glow K2,
  // Konstanten-/Befund-Kommentar oben): nach ALLEN Desaturierungstermen
  // (Encode/Grade/Exposure/Split) heben wir dim-additive Kern-/Falloff-Pixel
  // im Glow-Band luma-erhaltend an der eigenen Hue-Richtung auf die Floor-
  // Schwelle an — Lift-to-Floor, selbstbegrenzend: Farbiges (stärke Glows,
  // Laternen-Pool) bleibt bitgleich, Grau bleibt exakt grau. Vor der Körnung,
  // damit das Dither unberührt bleibt.
  float flLuma = dot(color, vec3(0.299, 0.587, 0.114));
  float flChroma = max(max(color.r, color.g), color.b) - min(min(color.r, color.g), color.b);
  float flKnee = smoothstep(${GLOW_CHROMA_BAND.lo.toFixed(2)}, ${GLOW_CHROMA_BAND.peakLo.toFixed(2)}, flLuma)
    * (1.0 - smoothstep(${GLOW_CHROMA_BAND.peakHi.toFixed(2)}, ${GLOW_CHROMA_BAND.hi.toFixed(2)}, flLuma));
  float flK = min(${GLOW_CHROMA_FLOOR_TARGET.toFixed(2)} * flKnee / max(flChroma, 0.0001), ${GLOW_CHROMA_FLOOR_KMAX.toFixed(1)});
  color = vec3(flLuma) + (color - vec3(flLuma)) * max(flK, 1.0);

  // Kuehl-Lese-Floor (K2 m11-render3d-post-frost-ew-lesbarkeit, Konstanten-/
  // Befund-Kommentar oben): Lift-to-Floor im Band 0.28–0.68 mit Richtungsneigung
  // — die kuehlen Kerne sitzen nach den spaeteren Merges UNTER dem gepinnten
  // GLOW_CHROMA_BAND; grau-gruenliche grosse Flaeche (eternal_winter-Scherben,
  // AD Runde 1: FAIL 3.5) wird Richtung Mond-Cyan gehoben statt an der eigenen
  // (gruenlichen) Richtung. Warm-Gate r > b — ember/Laternen-Pool/litWarm
  // bitgleich; exakte Neutrale bleiben grau; alles Farbigere als T bleibt
  // bitgleich (klNeed = 0). Vor der Körnung, damit das Dither unberührt bleibt.
  float klLuma = dot(color, vec3(0.299, 0.587, 0.114));
  float klKnee = smoothstep(${KUEHL_LESE_BAND.lo.toFixed(2)}, ${KUEHL_LESE_BAND.peakLo.toFixed(2)}, klLuma)
    * (1.0 - smoothstep(${KUEHL_LESE_BAND.peakHi.toFixed(2)}, ${KUEHL_LESE_BAND.hi.toFixed(2)}, klLuma));
  float klChroma = max(max(color.r, color.g), color.b) - min(min(color.r, color.g), color.b);
  float klCool = 1.0 - smoothstep(0.0, 0.06, color.r - color.b);
  float klGrey = smoothstep(0.02, 0.06, klChroma);
  float klNeed = clamp(1.0 - klChroma / ${KUEHL_LESE_EFFECTIVE.toFixed(4)}, 0.0, 1.0);
  vec3 klOwn = color - vec3(klLuma);
  color = vec3(klLuma) + mix(klOwn, vec3(${KUEHL_LESE_COOL_DIR[0].toFixed(3)}, ${KUEHL_LESE_COOL_DIR[1].toFixed(3)}, ${KUEHL_LESE_COOL_DIR[2].toFixed(3)}) * ${KUEHL_LESE_EFFECTIVE.toFixed(4)}, klKnee * klCool * klGrey * klNeed);

  // Reward-Band (Lane m11-render3d-chest-live-optik K2, Kommentar bei
  // REWARD_BAND): NUR im Reward-Fenster (Truhe offen/Öffnungs-Glow) und nur
  // im px-runden Band um die projizierte Truhe. uRewardOn/uRewardRadius = 0
  // ⇒ rbMask = 0 ⇒ color bleibt unverändert (bitgleich, feldweise geprüft).
  float rbD = length((vUv - uRewardCenter) * vec2(uTexel.y / uTexel.x, 1.0));
  float rbInner = uRewardRadius * ${(1 - REWARD_BAND.softEdge).toFixed(2)};
  float rbMask = (1.0 - smoothstep(rbInner, uRewardRadius, rbD)) * uRewardOn;
  if (rbMask > 0.0) {
    float rbL = dot(color, vec3(0.299, 0.587, 0.114));
    // Kontrast um den Pivot, luma-erhaltend als Kanal-Gain (Hue bleibt). Der
    // Exposure-Deckel 0,85 wird zu >1 (Weißpunkt) und der Gradient darunter
    // wieder lesbar — die Klemme hatte ihn auf eine Fläche gedrückt.
    float rbTarget = (rbL - ${REWARD_BAND.pivot.toFixed(2)}) * ${REWARD_BAND.contrast.toFixed(2)}
      + ${REWARD_BAND.pivot.toFixed(2)};
    float rbGain = clamp(rbTarget / max(rbL, ${REWARD_BAND.lumaEps.toFixed(4)}), 0.0, ${REWARD_BAND.gainMax.toFixed(1)});
    vec3 rbCol = clamp(color * rbGain, 0.0, 1.0);
    // Highlight-Kopfraum: Kern/Rim der Truhe dürfen den Weißpunkt erreichen.
    float rbHi = smoothstep(${REWARD_BAND.hiLo.toFixed(2)}, ${REWARD_BAND.hiHi.toFixed(2)}, rbL)
      * ${REWARD_BAND.headroom.toFixed(2)};
    rbCol += (vec3(1.0) - rbCol) * rbHi;
    color = mix(color, rbCol, rbMask);
  }

  // Körnung (K3, Severity "niedrig" fehlte): Dither gegen Banding in dunklen
  // Moor-Verläufen — luminanz-gewichtet (nur Schatten), animiert, 0 Allokationen.
  // Davor Pool-Farbe (Kommentar bei POOL_CHROMA_DESAT): nach ALLEN Chroma-
  // Hebeln (Glow-Floor/Kühl-Lese-Floor) und vor Körnung/LUT wird die Sättigung
  // der warmen Pixel im Warm-Pool-Radius (POOL_CHROMA_R, eigene Maske — NICHT
  // der Band-Radius, AD-R3) luma-erhaltend zurückgenommen — „Feuer" (68–80 %)
  // → Zielbild-Sättigung (56 %). uBloomMaskOn = 0 ⇒ kein Term.
  float pcMask = (1.0 - smoothstep(${POOL_CHROMA_R_IN.toFixed(5)}, ${POOL_CHROMA_R.toFixed(5)}, poolD)) * uBloomMaskOn;
  float pcWarm = smoothstep(0.02, 0.10, color.r - color.b) * pcMask;
  float pcLuma = dot(color, vec3(0.299, 0.587, 0.114));
  // Warm-Saum-Carve-out (K1, Kommentar bei POOL_RIM_CARVE_LO): duenne warme
  // Kante vor dunklem Koerper (Gegner-Rim) behaelt ihre Chroma; flaechig
  // warmer Boden sowie kalte Pixel laufen unveraendert durch den Desat.
  // Nur im warmen Pool 4 Nachbar-Taps (lineare Szene, ±2 Texel).
  if (pcWarm > 0.0) {
    vec3 pcNL = texture2D(tScene, vUv + vec2( 2.0 * uTexel.x, 0.0)).rgb;
    vec3 pcNR = texture2D(tScene, vUv + vec2(-2.0 * uTexel.x, 0.0)).rgb;
    vec3 pcNU = texture2D(tScene, vUv + vec2(0.0,  2.0 * uTexel.y)).rgb;
    vec3 pcND = texture2D(tScene, vUv + vec2(0.0, -2.0 * uTexel.y)).rgb;
    float pcNMin = min(
      min(dot(pcNL, vec3(0.299, 0.587, 0.114)), dot(pcNR, vec3(0.299, 0.587, 0.114))),
      min(dot(pcNU, vec3(0.299, 0.587, 0.114)), dot(pcND, vec3(0.299, 0.587, 0.114))));
    float pcRim = smoothstep(${POOL_RIM_CARVE_LO.toFixed(3)}, ${POOL_RIM_CARVE_HI.toFixed(3)},
      dot(scene, vec3(0.299, 0.587, 0.114)) - pcNMin);
    pcWarm *= 1.0 - pcRim;
  }
  color = mix(color, vec3(pcLuma), ${POOL_CHROMA_DESAT.toFixed(2)} * pcWarm);
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  float g = (hash12(vUv * vec2(640.0, 360.0) + fract(uTime * 0.731) * 61.7) - 0.5) * uGrain;
  color += g * (1.0 - luma);

  // Paletten-LUT (Hebel 3, Lane m11-look-paletten-lut): LETZTER Schritt nach
  // Grade, Bloom, Vignette, Split-Toning und Körnung — damit schließt die
  // Palette Licht, Nebel, Glow und Asset-Farben (Vorbild lookdev.js:382).
  // Ordered Dither (Bayer 4×4, Stärke LUT_DITHER) bricht die harten
  // Quantisierungsgrenzen vor dem Snap. Raster = Low-Res-Puffer (1 uTexel),
  // nicht CSS-Pixel. uLutOn = 0 (?lut=0) ⇒ kein Term, Bild bitgleich vorher.
  if (uLutOn > 0.5) {
    vec2 lutP = floor(vUv / uTexel);
    vec3 dithered = color + (bayer4(lutP) - 0.5) * ${LUT_DITHER.toFixed(2)};
    color = lutSnap(dithered);
  }

  gl_FragColor = vec4(color, 1.0);
}
`;

/** Fullscreen-Quad ohne Abhängigkeit zu three/examples (Bundle, Mobile). */
class FullscreenQuad {
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.Camera();

  constructor(material: THREE.Material) {
    this.mesh.material = material;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export class PostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private sceneRT: THREE.WebGLRenderTarget;
  private bloomA: THREE.WebGLRenderTarget;
  private bloomB: THREE.WebGLRenderTarget;
  private dofA: THREE.WebGLRenderTarget;
  private dofB: THREE.WebGLRenderTarget;
  private brightQuad: FullscreenQuad;
  private blurQuad: FullscreenQuad;
  private compositeQuad: FullscreenQuad;
  private bloomEnabled = resolveBloomOverride() ?? true;
  /** Bloom-Pool-Maske (K3 dieser Lane): ?bloommask=0 = aus (bitgleich, Vorher-Beleg). */
  private bloomPoolMaskEnabled = resolveBloomPoolMaskOverride();
  private dofEnabled: boolean;
  private width: number;
  private height: number;
  /** Tageszeit-Sample (Render-Pfad, allokationsfrei über out — m11-render3d-dawn-cycle). */
  private readonly dayNight: DayNightSample = { exposure: NIGHT_EXPOSURE, tintR: 1, tintG: 1, tintB: 1, dawnK: 0 };
  /** Reward-Band (K2): Beleg-Override ?rewardband=0 (A/B im selben Build). */
  private rewardBandEnabled = resolveRewardBandEnabled();
  /** Truhen-Closeup-Belichtungsband (K2 dieser Lane): Default an, ?chestexpo=0 = A/B. */
  private chestExpoEnabled = resolveChestExpoEnabled();
  /** Paletten-LUT/Dither als letzter Composite-Schritt: Default an, ?lut=0 = A/B. */
  private readonly lutEnabled = resolveLutEnabled();
  /** Laufzeit-Zustand der Paletten-LUT (Init = `?lut=`-Default, A/B über Hook). */
  private lutRuntimeOn: boolean = this.lutEnabled;
  /** Gecachtes Bühnen-Objekt der Truhe (scene-Objekt "chest", InstancedMesh). */
  private chestMesh: THREE.Object3D | null = null;
  /** Lookup-Drossel: getObjectByName nur alle N Frames, solange nichts da ist. */
  private chestLookupCooldown = 0;
  private readonly rbCenter = new THREE.Vector3();
  private readonly rbLocal = new THREE.Vector3();
  /** Instanzmatrix x matrixWorld der Reward-Instanz (Masken-BBox, 0 Allok.). */
  private readonly rbMat = new THREE.Matrix4();
  /** 8 BBox-Ecken in NDC + Ergebnis-Puffer (0 Allokationen je Frame). */
  private readonly rbNdc = new Float32Array(24);
  private readonly rbView = { on: 0, cx: 0.5, cy: 0.5, radius: 0 };

  /**
   * K2 (m11-render3d-scenert-halffloat): HalfFloat nur, wenn die Runtime
   * Render-to-HalfFloat anbietet (EXT_color_buffer_float). three 0.187 ist
   * WebGL2-only — der alte WebGL1-Fallback-Fall existiert nicht mehr; ohne
   * Extension gilt der alte Ist-Stand (UnsignedByte). Tolerant gegen
   * Test-Stubs ohne getContext (-> Fallback, keine jsErrors).
   */
  static resolveSceneRtType(renderer: THREE.WebGLRenderer): THREE.TextureDataType {
    // Enger Guard zuerst (Test-Stubs ohne getContext), try/catch nur für
    // echte WebGL-Fehler im getContext/getExtension-Aufruf:
    if (typeof (renderer as Partial<THREE.WebGLRenderer>).getContext !== "function") {
      return THREE.UnsignedByteType;
    }
    try {
      return renderer.getContext().getExtension("EXT_color_buffer_float")
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType;
    } catch {
      return THREE.UnsignedByteType;
    }
  }

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.dofEnabled = resolveDofEnabled();
    // Beleg-Hook exponieren (m11-render3d-post-tsec K2, Muster __lf3dHero):
    // dieselbe Objektidentität wie postTimeHook → Live-Feldzugriffe der Probe.
    // K2 dieser Lane: zusätzlich der Reward-Band-Schalter (A/B im selben Build).
    postTimeHook.setRewardBandEnabled = (on: boolean) => this.setRewardBandEnabled(on);
    postTimeHook.setChestExpoEnabled = (on: boolean) => this.setChestExpoEnabled(on);
    postTimeHook.setChestExpoTuning = (g: number, b: number) => this.setChestExpoTuning(g, b);
    postTimeHook.setLutEnabled = (on: boolean) => this.setLutEnabled(on);
    postTimeHook.chestExpoKeep = CHEST_EXPO.bloomCut;
    postTimeHook.lutOn = this.lutRuntimeOn ? 1 : 0;
    try {
      (window as unknown as Record<string, unknown>).__lf3dPost = postTimeHook;
    } catch {
      /* kein window (Tests/Node) */
    }

    const opts: THREE.RenderTargetOptions = {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      generateMipmaps: false,
    };
    // K2 (m11-render3d-scenert-halffloat): SceneRT in HalfFloat — die
    // Struktur-Kompression heller Linearwerte (Kompressor ~0,5 bei Luma 0,85)
    // sitzt im 8-bit-Zwischenstand der Szene-RT, nicht im Post-Tuning
    // (Falsifikation m11-render3d-post-encode-poolstruktur). Bloom-/DoF-RTs
    // bleiben bewusst UnsignedByte (Erhalt: BLOOM_SCALE-Blur-Pfad unverändert).
    // Render-to-HalfFloat braucht EXT_color_buffer_float (WebGL2 — three 0.187
    // kennt kein WebGL1 mehr); ohne Extension bewusster Fallback auf den
    // alten Ist-Stand. Kein Allokations-Pfad im Frame (nur Konstruktor/Resize).
    this.sceneRT = new THREE.WebGLRenderTarget(width, height, { ...opts, type: PostPipeline.resolveSceneRtType(renderer) });
    const bw = Math.max(1, Math.round(width * BLOOM_SCALE));
    const bh = Math.max(1, Math.round(height * BLOOM_SCALE));
    const bloomOpts: THREE.RenderTargetOptions = { ...opts, depthBuffer: false };
    this.bloomA = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    this.bloomB = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    // DoF-RT: halbe Höhe (FIX 3 m11-proto-device-r2), LINEAR — Blur-Ausgabe ist
    // glatt; Nearest würde beim Hochmischen ein 2-px-Blockmuster zeigen.
    const dw = Math.max(1, Math.round(width));
    const dh = Math.max(1, Math.round(height * DOF_HEIGHT_SCALE));
    const dofOpts: THREE.RenderTargetOptions = { ...opts, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.dofA = new THREE.WebGLRenderTarget(dw, dh, dofOpts);
    this.dofB = new THREE.WebGLRenderTarget(dw, dh, dofOpts);

    this.brightQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: {
        tSrc: { value: null },
        uThreshold: { value: 0.72 },
      },
      depthTest: false,
      depthWrite: false,
    }));
    this.blurQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tSrc: { value: null },
        uDir: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    }));
    this.compositeQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tDof: { value: null },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uBloom: { value: 0.9 },
        uDof: { value: this.dofEnabled ? DOF_STRENGTH : 0.0 },
        uFocus: { value: 0.5 }, // Spieler sitzt im Kamera-Follow nahe der Bildmitte
        uGrade: { value: GRADE_CONTRAST },
        uExposure: { value: NIGHT_EXPOSURE },
        uTint: { value: new THREE.Vector3(1, 1, 1) }, // Neutral = Nacht = main-Stand
        uVignette: { value: VIGNETTE_STRENGTH },
        uGrain: { value: GRAIN_AMPLITUDE },
        uTime: { value: 0 },
        uSplitShadow: { value: new THREE.Vector3(...SPLIT_SHADOW_TINT) },
        uSplitWarm: { value: new THREE.Vector3(...SPLIT_WARM_TINT) },
        uSplit: { value: new THREE.Vector2(SPLIT_SHADOW_STRENGTH, SPLIT_WARM_STRENGTH) },
        // Bloom-Pool-Maske (K3 dieser Lane): Laterne/Spieler im Kamera-Follow
        // sitzt nahe der Bildmitte (frozen Anker 639/378 px game-cam ≈ 0,50/
        // 0,53 UV — Default 0,5/0,5, Approximation dokumentiert).
        uPoolCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uBloomPoolKeep: { value: BLOOM_POOL_KEEP },
        uBloomMaskOn: { value: this.bloomPoolMaskEnabled ? 1.0 : 0.0 },
        // Reward-Band (K2): Default = aus (Maske 0 = bitgleich); je Frame aus
        // der Truhen-Bühne der Szene gesetzt (updateRewardBand).
        uRewardCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uRewardRadius: { value: 0.0 },
        uRewardOn: { value: 0.0 },
        // Truhen-Closeup-Belichtungsband (K2 dieser Lane): Default aus
        // (Maske 0 = bitgleich); je Frame aus der Truhen-Bühne gesetzt.
        uChestExpoCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uChestExpoRadius: { value: 0.0 },
        uChestExpoOn: { value: 0.0 },
        uChestExpoGain: { value: CHEST_EXPO.gain },
        uChestExpoBloomCut: { value: CHEST_EXPO.bloomCut },
        // Paletten-LUT (Hebel 3, Lane m11-look-paletten-lut): EINMAL beim Start
        // in JS gebaut (OKLab, Chroma 2.2, Blut-Band-Margin), danach nur noch
        // ein Sampler-Zugriff im Composite — kein zusätzlicher Pass.
        tLut: { value: createPaletteLutTexture() },
        uLutOn: { value: this.lutEnabled ? 1.0 : 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    }));
  }

  /**
   * Paletten-LUT an/aus (Hebel 3): Laufzeit-Schalter für den A/B-Beleg im
   * SELBEN Frame (Probe toggelt zwischen zwei Aufnahmen derselben Sim-Zeit,
   * anders als `?lut=0` beim Laden). Ohne Wirkung auf Spielverhalten.
   */
  setLutEnabled(on: boolean): void {
    this.lutRuntimeOn = on;
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uLutOn.value = on ? 1.0 : 0.0;
    postTimeHook.lutOn = on ? 1 : 0;
  }

  get isLutEnabled(): boolean {
    return this.lutRuntimeOn;
  }

  /** Bloom an/aus („aus, wenn teuer“ — K4 entscheidet anhand renderer.info/Frame-Zeit). */
  setBloomEnabled(on: boolean): void {
    this.bloomEnabled = on;
  }

  /** Reward-Band an/aus (K2): Laufzeit-Schalter für den A/B-Beleg im selben
   * Build (Probe toggelt zwischen zwei Aufnahmen derselben Seite). */
  setRewardBandEnabled(on: boolean): void {
    this.rewardBandEnabled = on;
    if (!on) {
      // Sofort wirksam fuer Shader UND Beleg-Hook (sonst liest die Probe nach
      // dem Toggle den Wert des letzten Frames, Reviewer minor 5).
      (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uRewardOn.value = 0.0;
      postTimeHook.rewardOn = 0;
      postTimeHook.rewardRadius = 0;
      postTimeHook.rewardCenterX = 0.5;
      postTimeHook.rewardCenterY = 0.5;
    }
  }

  get isRewardBandEnabled(): boolean {
    return this.rewardBandEnabled;
  }

  /** Truhen-Closeup-Belichtungsband an/aus (K2 dieser Lane): A/B-Schalter
   *  (`?chestexpo=0` setzt den Default, Laufzeit über __lf3dPost). Aus =
   *  Maske sofort 0 (bytegleich zum Bestand). */
  setChestExpoEnabled(on: boolean): void {
    this.chestExpoEnabled = on;
    if (!on) {
      (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uChestExpoOn.value = 0.0;
      postTimeHook.chestExpoOn = 0;
      postTimeHook.chestExpoRadius = 0;
      postTimeHook.chestExpoCenterX = 0.5;
      postTimeHook.chestExpoCenterY = 0.5;
    }
  }

  get isChestExpoEnabled(): boolean {
    return this.chestExpoEnabled;
  }

  /** Belichtungs-Tuning des Closeup-Bands (K2): NUR für den Werte-Suchlauf der
   *  Probe (fester Kandidatensatz, danach als Default in CHEST_EXPO gebacken).
   *  Laufzeit-Werte, keine Spiel-Verhaltensänderung. */
  setChestExpoTuning(gain: number, bloomCut: number): void {
    const u = (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms;
    if (Number.isFinite(gain)) u.uChestExpoGain.value = Math.min(1, Math.max(0.2, gain));
    if (Number.isFinite(bloomCut)) u.uChestExpoBloomCut.value = Math.min(1, Math.max(0, bloomCut));
  }

  /**
   * Truhen-Bühne der Szene (scene-Objekt "chest", InstancedMesh) — gecacht,
   * damit der Render-Pfad keine Traversierung je Frame kostet; solange nichts
   * gefunden ist, ein Lookup alle 30 Frames (Bühne wird beim Boot angelegt).
   */
  private findChestMesh(scene: THREE.Scene): THREE.InstancedMesh | null {
    const cached = this.chestMesh;
    if (cached && cached.parent) return cached as THREE.InstancedMesh;
    if (this.chestLookupCooldown > 0) {
      this.chestLookupCooldown--;
      return null;
    }
    const found = scene.getObjectByName("chest");
    this.chestLookupCooldown = 30;
    this.chestMesh = found ?? null;
    return (found as THREE.InstancedMesh | undefined) ?? null;
  }

  /**
   * Reward-Band-Uniforms je Frame aus der Szene (K2, allokationsfrei): Truhe
   * im Reward-Fenster → Mitte/Radius aus der Instanzmatrix, sonst on = 0
   * (bitgleich). Kein Host-Hook, keine Fremddatei — die Bühne IST Teil der
   * Szene, die dieser Pass ohnehin rendert.
   */
  private updateRewardBand(scene: THREE.Scene, camera: THREE.Camera): void {
    const uniforms = (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms;
    let on = 0;
    let cx = 0.5;
    let cy = 0.5;
    let radius = 0;
    // Die Truhen-Bühne wird auch für das Closeup-Band gebraucht (auch wenn
    // das Reward-Band aus ist) — ein Lookup, zwei Verbraucher.
    const mesh = this.rewardBandEnabled || this.chestExpoEnabled
      ? this.findChestMesh(scene)
      : null;
    // Closeup-Band (K2 dieser Lane): gleiche Bindung/Platzierung wie das
    // Reward-Band, zusätzlich die projizierte Truhenhöhe als Closeup-Gate.
    let expoOn = 0;
    let expoCx = 0.5;
    let expoCy = 0.5;
    let expoRadius = 0;
    if (mesh && mesh.isInstancedMesh) {
      const dataAttr = mesh.geometry.getAttribute("aData") as
        | THREE.InstancedBufferAttribute
        | undefined;
      const found = rewardWindowInstance(
        mesh.count,
        mesh.instanceMatrix.array as Float32Array,
        dataAttr ? (dataAttr.array as Float32Array) : null,
      );
      if (found) {
        const arr = mesh.instanceMatrix.array as Float32Array;
        const o = found.index * 16;
        // AD-Runde 1: "das Band ist ein 19-px-Kreis auf einem 68-px-Truhen-
        // Deckel" — die halbe Instanzhoehe (arr[5]*0,5) ist NICHT die Truhen-
        // Hoehe (chest.ts skaliert die Geometrie im Mesh, die Instanzmatrix
        // traegt nur den Buehnen-Platz). Maske deshalb aus der projizierten
        // BOUNDING-BOX der Truhen-Geometrie: 8 Ecken -> Instanzmatrix ->
        // Welt -> Clip; Mitte = Box-Mitte, Radius = max. Halbausdehnung
        // (y-UV) x radiusScale. Damit liegt die ganze Truhe im Fenster.
        const geo = mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox;
        if (bb) {
          this.rbMat.fromArray(arr, o).multiply(mesh.matrixWorld);
          let ndcMinY = Infinity;
          let ndcMaxY = -Infinity;
          for (let c = 0; c < 8; c++) {
            this.rbLocal.set(
              c & 1 ? bb.max.x : bb.min.x,
              c & 2 ? bb.max.y : bb.min.y,
              c & 4 ? bb.max.z : bb.min.z,
            );
            this.rbCenter.copy(this.rbLocal).applyMatrix4(this.rbMat).project(camera);
            this.rbNdc[c * 3] = this.rbCenter.x;
            this.rbNdc[c * 3 + 1] = this.rbCenter.y;
            this.rbNdc[c * 3 + 2] = this.rbCenter.z;
            if (this.rbCenter.y < ndcMinY) ndcMinY = this.rbCenter.y;
            if (this.rbCenter.y > ndcMaxY) ndcMaxY = this.rbCenter.y;
          }
          const view = rewardBandView(this.rbNdc, 8, this.height / this.width, this.rbView);
          if (view.on === 1) {
            on = 1;
            cx = view.cx;
            cy = view.cy;
            radius = view.radius;
            // Projizierte Höhe in UV (NDC −1..1 → 0..1) gegen das Closeup-Gate.
            const heightUv = (ndcMaxY - ndcMinY) * 0.5;
            if (chestExpoBand(1, heightUv, this.chestExpoEnabled) > 0) {
              expoOn = 1;
              expoCx = view.cx;
              expoCy = view.cy;
              expoRadius = radius;
            }
          }
        }
      }
    }
    uniforms.uRewardOn.value = on;
    (uniforms.uRewardCenter.value as THREE.Vector2).set(cx, cy);
    uniforms.uRewardRadius.value = radius;
    postTimeHook.rewardOn = on;
    postTimeHook.rewardRadius = radius;
    postTimeHook.rewardCenterX = cx;
    postTimeHook.rewardCenterY = cy;
    uniforms.uChestExpoOn.value = expoOn;
    (uniforms.uChestExpoCenter.value as THREE.Vector2).set(expoCx, expoCy);
    uniforms.uChestExpoRadius.value = expoRadius;
    postTimeHook.chestExpoOn = expoOn;
    postTimeHook.chestExpoRadius = expoRadius;
    postTimeHook.chestExpoCenterX = expoCx;
    postTimeHook.chestExpoCenterY = expoCy;
  }

  /** Bloom-Pool-Maske an/aus (K3 dieser Lane; Qualitätsstufen-Muster setDofEnabled;
   * Vorher/Nachher-Beleg über ?bloommask=0). */
  setBloomPoolMaskEnabled(on: boolean): void {
    this.bloomPoolMaskEnabled = on;
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uBloomMaskOn.value = on ? 1.0 : 0.0;
  }

  get isBloomPoolMaskEnabled(): boolean {
    return this.bloomPoolMaskEnabled;
  }

  /** DoF an/aus (§10 Qualitätsstufen; Vorher/Nachher über ?dof=0). */
  setDofEnabled(on: boolean): void {
    this.dofEnabled = on;
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uDof.value = on ? DOF_STRENGTH : 0.0;
  }

  get isDofEnabled(): boolean {
    return this.dofEnabled;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.sceneRT.setSize(width, height);
    const bw = Math.max(1, Math.round(width * BLOOM_SCALE));
    const bh = Math.max(1, Math.round(height * BLOOM_SCALE));
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    this.dofA.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height * DOF_HEIGHT_SCALE)));
    this.dofB.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height * DOF_HEIGHT_SCALE)));
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, tSec?: number): void {
    const r = this.renderer;

    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    if (this.bloomEnabled) {
      // Bright-Pass → bloomA
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      bm.uniforms.tSrc.value = this.sceneRT.texture;
      r.setRenderTarget(this.bloomA);
      this.brightQuad.render(r);

      // Blur H → bloomB, Blur V → bloomA
      const blm = this.blurQuad.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.bloomA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(1 / this.bloomA.width, 0);
      r.setRenderTarget(this.bloomB);
      this.blurQuad.render(r);

      blm.uniforms.tSrc.value = this.bloomB.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.bloomA.height);
      r.setRenderTarget(this.bloomA);
      this.blurQuad.render(r);
    }

    if (this.dofEnabled) {
      // DoF: Blur H (Szene → dofA, Downsample auf halbe Höhe) → Blur V (dofA → dofB).
      // Derselbe 5-Tap-Gauss wie Bloom, Kernel weiter gezogen (DOF_BLUR_H/V).
      const blm = this.blurQuad.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.sceneRT.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(DOF_BLUR_H / this.width, 0);
      r.setRenderTarget(this.dofA);
      this.blurQuad.render(r);

      blm.uniforms.tSrc.value = this.dofA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, DOF_BLUR_V / this.dofA.height);
      r.setRenderTarget(this.dofB);
      this.blurQuad.render(r);
    }

    // Composite → Canvas (Low-Res; Hochskalierung per CSS nearest)
    const cm = this.compositeQuad.mesh.material as THREE.ShaderMaterial;
    // Reward-Band (K2): Uniforms aus der Truhen-Bühne der Szene (on = 0 ⇒
    // Maske 0 ⇒ Composite bitgleich zum Stand ohne Band).
    this.updateRewardBand(scene, camera);
    cm.uniforms.tScene.value = this.sceneRT.texture;
    cm.uniforms.tBloom.value = this.bloomEnabled ? this.bloomA.texture : this.sceneRT.texture;
    cm.uniforms.uBloom.value = this.bloomEnabled ? 0.9 : 0.0;
    cm.uniforms.tDof.value = this.dofEnabled ? this.dofB.texture : this.sceneRT.texture;
    cm.uniforms.uDof.value = this.dofEnabled ? DOF_STRENGTH : 0.0;
    // Tageszeit aus der Sim-Uhr (m11-render3d-dawn-cycle K3): Nacht bitgleich
    // 0,85/neutral, Dawn bis 1,20 + amber. Eine Kurvenauswertung je Frame,
    // allokationsfrei (dayNightInto schreibt in this.dayNight).
    const dn = dayNightInto(resolveDayNightSeconds(), this.dayNight);
    cm.uniforms.uExposure.value = dn.exposure;
    (cm.uniforms.uTint.value as THREE.Vector3).set(dn.tintR, dn.tintG, dn.tintB);
    // uTime (m11-render3d-post-tsec K1/K2): explizites tSec-Argument > main-
    // Lane-Messwert __lf3d.post.tSec (nur gelesen) > bisherige Wanduhr.
    // tSec = 0 bleibt 0 (`??`-Semantik im Resolver). Kein Verhalten-Change,
    // solange weder Argument noch Messwert vorliegen.
    const hostTSec = readPostTSecFromHost();
    cm.uniforms.uTime.value = resolvePostTimeSeconds(tSec, hostTSec);
    postTimeHook.lastTSecArg = tSec !== undefined && Number.isFinite(tSec) ? tSec : null;
    postTimeHook.lastHostTSec = hostTSec ?? null;
    postTimeHook.lastUTime = cm.uniforms.uTime.value as number;
    r.setRenderTarget(null);
    this.compositeQuad.render(r);
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.bloomA.dispose();
    this.bloomB.dispose();
    this.dofA.dispose();
    this.dofB.dispose();
    this.brightQuad.dispose();
    this.blurQuad.dispose();
    this.compositeQuad.dispose();
  }
}
