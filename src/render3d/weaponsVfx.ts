/**
 * Waffen-/Evo-FX-Plan für den HD-2D-Renderer (Lane m11-render3d-weapon-vfx-bind K2).
 *
 * PROBLEM (K1-Befund, docs/lanes/m11-render3d-weapon-vfx-bind.md): Der
 * SimEventRing trägt KEINE Waffen-Id (SimEvent = kind/tick/index/x/y/aux,
 * src/sim/events.ts) und die 3D-Bind-Quelle emittiert keine HIT-Events —
 * per-Event Waffen-Farbton kann aus dem Ring nicht kommen. Diese Datei
 * leitet den 3D-FX-Plan deshalb über die BESTEHENDEN Exporte der
 * 2D-Signaturdaten ab (SSOT, kein Daten-Klon):
 * - `WEAPON_SHOT_SIGNATURES` (src/gfx/gen-fx.ts): 6 Basis-Waffen, Kern-Paletten-
 *   index (`core`) + Sprite-Größe (w/h).
 * - `EVOLUTION_SIGNATURES` (src/gfx/gen-fx.ts): 6 Evo-Signaturen, Identitätston
 *   `palette[0]` (wie `lodSignatureView`), `hitLifetime`/`deathLifetime` und
 *   Signaturform (`shape`).
 * `gen-fx.ts` importiert Phaser nur als Typ (gen-fx.ts:8) — der Import hier ist
 * bundle-sicher und zieht keinen Phaser-Laufzeitcode.
 *
 * Plan → Ebene: `FxLayer.spawnWeaponFx(plan, x, z)` (fx.ts, K3) schreibt über
 * die BESTEHENDE QUAD-Instanz-API (writeQuad-Pfad, kein Umbau der Pipeline).
 * Die Signaturform bleibt hier planar beschrieben (Farbe/Größe/Dauer/Shape) —
 * der 3D-Glow ist ein additives Billboard wie fx-layer; die Form steuert nur
 * TTL-Rampe (Shot = blitzhaft, Signatur = lineares Verlöschen) und Probe/Test.
 *
 * NEAR-WHITE-KORRIDOR (wie fx-layer): Intensität ≤ 1.0, gedämpfte Basiswerte
 * (Shot 0.7 / Signatur 0.75). Kein Kern liegt auf A7/candleWhite/lanternWhite
 * als Sendertoneinstellung — der hellste Kanal im Quad ist core × intensity ≤
 * 0.75 · 1.0; der Shader dämpft zusätzlich über radialen Falloff + Flackern.
 *
 * KEINE Allokation im Hot Path: `weaponVfxPlan` liefert Zeiger auf
 * Konstruktor-Zeit-Objekte (Pläne werden einmal gebaut, nie im Frame).
 */
import { PAL } from "../palette";
import { WEAPONS } from "../data/weapons";
import { pxToM } from "../sim/units";
import {
  EVOLUTION_SIGNATURES,
  WEAPON_SHOT_SIGNATURES,
} from "../gfx/gen-fx";
import { GROUND_FX_SETS, type GroundFxSet } from "./groundFx";

/** Ereignis-Arten der Waffen-Ebene in den Quad-Slots (außerhalb SIM_EVENT-Bereich). */
export const WEAPON_FX_KIND = {
  /** Basis-Waffen-Schuss (blitzhaft, kurze TTL). */
  shot: 100,
  /** Evo-Signatur (langes Nachglühen, lineares Verlöschen). */
  signature: 101,
} as const;

/**
 * TTL der Basis-Waffen-Schüsse (s, Vertragswert — die 2D-Signaturdaten tragen
 * keine Projektil-Laufzeit; blitzhaft zwischen FX_TTL.hit 0.12 und Evo-Hits).
 */
export const WEAPON_VFX_TTL_SHOT = 0.14;

/**
 * Gedämpfte Intensitäten (Near-White-Hebel, nie > 1.0). K1-Befund dieser Lane
 * (docs/lanes/m11-render3d-weapon-fx-zielbild.md): die Glows sind im Nacht-Moor
 * zu blass (Peak-Kanal 228 bei Near-White 0 %) — angehoben auf den höchsten
 * Wert, den der Near-White-Korridor erlaubt: effektiver Max-Kanal
 * max(plan.r,g,b) × Intensität ≤ 0.76 (Pin render3d-weapon-vfx.test.ts).
 * Shots: lantern-Kern amber hat max 1.0 → ≈ 0.74. Signaturen:
 * phoenix/wrath (amber/lantern) max 1.0 → 0.76.
 */
export const WEAPON_VFX_INTENSITY = {
  shot: 0.74,
  signature: 0.76,
} as const;

/**
 * Höhen des Effekt-Zentrums über dem Boden (m) — wie fx-layer FX_HEIGHT:
 * Schüsse fliegen auf Brusthöhe, Evo-Signaturen stehen näher am Boden.
 */
export const WEAPON_VFX_HEIGHT = {
  shot: 0.9,
  signature: 0.7,
} as const;

/**
 * Schuss-Größe: Glow um die 2D-Sprite-Größe — 24 px Glow-Grundfläche +
 * Sprite-Maximum, via pxToM (32 Texel/m, bit-exakt). ember (7 px) → 31 px
 * ≈ 0.97 m, flail (11 px) → 35 px ≈ 1.09 m.
 */
export const WEAPON_VFX_SHOT_BASE_PX = 24;

/**
 * Gebackene Evo-Signatur-Zielgrößen in px (SSOT: Kommentare in
 * EVOLUTION_SIGNATURES / BAKED_SIGNATURES, gen-fx.ts — phoenix 128,
 * wrath_pendulum 96, eternal_winter 128, thorn_storm 128, soul_beacon 96;
 * thunder_seal 32×32 @ 3.2–4.6 ≈ 96 px effektive Zielgröße). Via pxToM
 * treu konvertiert (128 px = 4 m in der 32-Texel/m-Welt).
 */
export const WEAPON_VFX_EVO_SIZE_PX: Readonly<Record<string, number>> = {
  // K4-FAIL-Runde 1 (art-director): 4-m-Lichtwäschen fluteten Crop UND
  // Diorama ("Brei" in der Evo-Gruppe). Glow-Größe auf lesebare 2,4–3 m
  // reduziert — die 2D-Signatur-Sprites bleiben SSOT (128/96 px), hier steht
  // die GLOW-Kantenlänge, nicht die Sprite-Größe.
  phoenix: 96,
  wrath_pendulum: 80,
  eternal_winter: 96,
  // K3-Hebel (Lane m11-render3d-fx-zielbild-abnahme, AD-R2 30.11.): Evo-Glow
  // „zu klein für den Gegnering" — thorn_storm ×1.3 (96→125), soul_beacon
  // ×1.5 (56→84, bit-identisch zum AD-geprüften Nachher-Stand). Alte Wert-Pins
  // der Vor-AD-Runden folgen diesem Urteil (tests/render3d-weapon-fx-zielbild).
  thorn_storm: 125,
  thunder_seal: 80,
  soul_beacon: 84, // Geist-Wisch — K2 kleiner, AD-R2: Gegnering-Lesbarkeit ×1.5
};

/** Ein Waffen-FX-Plan (Konstruktor-Zeit-Objekt — nie im Frame neu gebaut). */
export interface WeaponVfxPlan {
  /** Waffen-/Evo-Id (Schlüssel der 2D-Signaturdaten). */
  readonly id: string;
  /** true = Evo-Signatur, false = Basis-Waffen-Schuss. */
  readonly evolution: boolean;
  /** Basis-Waffe der Ableitung (Evo: `baseWeapon`, sonst id). */
  readonly baseWeapon: string;
  /** Quad-Art in der FX-Ebene (WEAPON_FX_KIND). */
  readonly kind: number;
  /** Kern-Palettenindex — der Identitätston der Waffe (2D-SSOT). */
  readonly core: number;
  /** Optionaler Mischpartner (WEAPON_VFX_CORE_MIX, art-director-Trennbarkeit). */
  readonly mixCore?: number;
  /** Mischanteil (0..1) — 0 = reiner SSOT-Kern. */
  readonly mixT?: number;
  /** Kernfarbe normalisiert (aus PAL[core]). */
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** Lebensdauer (s) — Evo: `deathLifetime` (Nachglühen ist die Signatur). */
  readonly ttl: number;
  /** Kantenlänge des Glows (m). */
  readonly size: number;
  /** Basisintensität (0..1, gedämpft — Near-White-Korridor). */
  readonly intensity: number;
  /** Effekt-Zentrum über dem Boden (m). */
  readonly height: number;
  /** Signaturform (2D-`shape`; "shot" bei Basis-Waffen). */
  readonly shape: string;
  /** 3D-Form-Code (WEAPON_VFX_FORM) — steuert die Quad-Glow-Maske (fx.ts). */
  readonly form: number;
  /** Form-Variante (2D `palette[0] % 7` — trennt Evo mit gleicher Grundform). */
  readonly variant: number;
  /**
   * Form-Bausteine (Lane m11-render3d-fx-shapes K2): ≥ 2 Quads je Signatur —
   * der ERSTE ist der Haupt-Quad mit exakt den Plan-Werten (Pins). Konsumiert
   * von FxLayer.spawnWeaponFx hinter FX_MULTI_QUAD.
   */
  readonly quads: readonly WeaponVfxQuadSpec[];
  /**
   * Sprite-Bindung des HAUPT-Quads (Lane m11-render3d-fx-sprites-bind K3):
   * gebackenes Sprite/Frameset aus `public/v2/fx/`, gerendert statt der
   * prozeduralen Glow-Maske (fx.ts, Runtime-Atlas). `null` = prozedural
   * (Sim-Events, Sprite-freie Ids, Fallback bis Atlas bereit).
   */
  readonly sprite: WeaponVfxSpriteSet | null;
  /**
   * Boden-Decal-Bindung (K1 dieser Lane): gesetzt = der Effekt rendert als
   * flaches Decal in `groundFx.ts` (Ebene 2, Styleguide §5) statt als
   * additives Billboard. `null` = bisheriger Billboard-Pfad.
   */
  readonly ground: WeaponVfxGroundSpec | null;
}

/**
 * 3D-Form-Codes der Quad-Glow-Maske (Lane m11-render3d-evo-shape-form K2).
 * Die 2D-SignaturFORM (`EVOLUTION_SIGNATURES.shape`, gen-fx.ts) steuerte bisher
 * nur die TTL-Rampe — alle 6 Evo-Signaturen renderten denselben radialen
 * Billboard-Glow (Vorher-Befund K1: pairMinDist 0.0137, Gate 0.20). Diese
 * Codes wählen die form-abhängige Maske im Quad-Shader (fx.ts QUAD_FRAG):
 * radial = unveränderter Falloff (Schüsse + Sim-Events, Pin-Kompatibilität).
 */
export const WEAPON_VFX_FORM = {
  radial: 0,
  ring: 1,
  beam: 2,
  splitter: 3,
  cloudIce: 4,
  wisp: 5,
} as const;

/**
 * Rezept → 3D-Form (KEIN neuer Rezept-Pfad: liest nur `shape` + `palette[0]`
 * der BESTEHENDEN EVOLUTION_SIGNATURES). Das Mapping folgt der 2D-SSOT:
 * - "ring" → Zackenring (wrath_pendulum),
 * - "beam" → vertikaler Zickzack-Blitz (thunder_seal),
 * - "splitter" → Speichen-Splitter (phoenix + thorn_storm — die Variante
 *   `palette[0] % 7` trennt beide: Speichenzahl 4 + variant % 3, Rotation),
 * - "cloud" mit Hauptindex 9 → asymmetrische Eiswolke (eternal_winter, wie
 *   der 2D-Zweig palette[0] === 9 in signatureFrame),
 * - "cloud" sonst → aufsteigender Geist-Wisp (soul_beacon — der 2D-Kommentar
 *   "aufsteigender Wisp"; passt zur Höhen-Override 1.4 m aus K2/Zielbild-Lane).
 */
export function evoForm(shape: string, palette0: number): { form: number; variant: number } {
  const variant = palette0 % 7;
  switch (shape) {
    case "ring":
      return { form: WEAPON_VFX_FORM.ring, variant };
    case "beam":
      return { form: WEAPON_VFX_FORM.beam, variant };
    case "splitter":
      return { form: WEAPON_VFX_FORM.splitter, variant };
    case "cloud":
      return palette0 === 9
        ? { form: WEAPON_VFX_FORM.cloudIce, variant }
        : { form: WEAPON_VFX_FORM.wisp, variant };
    default:
      return { form: WEAPON_VFX_FORM.radial, variant };
  }
}

/**
 * Kern-Farbton-Mischung je Id (Element-Identitäts-Regel, Lane
 * m11-render3d-weapon-fx-zielbild K2 — Vorher-Befunde in der Lane-Doku):
 * einzelne 2D-Kerne sind im 3D-Glow nicht trennbar bzw. verlieren ihre
 * Element-Identität auf dem Standbild (K1: frost/flail/soul_beacon grau,
 * thunder_seal ohne Gelb). Mischungen (nur PAL-Indizes, Vertrag: `core`
 * bleibt der 2D-SSOT-Kern, die Mischung ist der art-director-Hebel):
 * - frost 5→11 t 0.4: EISBLAU (K1 t 0.5 ergab neutralgrau; 0.4 hält Blau-
 *   dominanz und die Pins r−storm.r > 0.1 / g−storm.g > 0.05).
 *   Kern-Chroma-Gegenmittel der Nachfolge-Lane m11-render3d-fx-shapes: NICHT
 *   die Mischung (der Mix-Vertrag ist exakt gepinnt, render3d-weapon-fx-
 *   zielbild K4), sondern der Glow-Chroma-Boost im Quad-Shader (fx.ts
 *   FX_GLOW_CHROMA) — er kompensiert die Post-Desaturierung gedimmter
 *   additiver Werte direkt an der Quelle; geboostetes Kern-Chroma frost
 *   0.049 → 0.108 (siehe tests/render3d-fx-shapes.test.ts).
 * - flail 11→20 t 0.35: warmes Ketten-Metall (Gold-Anklang zur Evo
 *   wrath_pendulum) — vorher boneLight-grau, nicht von frost trennbar.
 * - ember 17→26 t 0.3: tieferes Feuer (hotRed-Anteil) — K4-FAIL-Runde: ember
 *   und lantern lagen im selben Hue-Band; glow bleibt warm-orange, dunkler.
 * - thunder_seal 12→22 t 0.75: GELB-WEISS (Blitz, glow) — candleWhite allein
 *   renderte neutralweiss; K2-nachher: t 0.5 noch zu weiss.
 * - soul_beacon 11→9 t 0.75: kühles Cyan (Geist-Familie, g≈b deutlich über
 *   r — nahe den türkisen Irrlichter-Akzenten des ZIELBILDs) — vorher
 *   boneLight-grau. PAL hat kein echtes Teal und der Test pinnt die PAL-Mix-
 *   Formel, deshalb trägt soul_beacon seine Identität zusätzlich über FORM:
 *   kleinerer, höher schwebender Geist-Wisch — klar unterscheidbar von der
 *   großen bodennahen eternal_winter-Wolke (paleMist, dunkler).
 * storm bleibt absichtlich OHNE Mischung: der 2D-SSOT macht das Gewitter
 * kalt (gen-fx.ts-Kommentar) — die Blitz-Identität „gelb-weiß“ trägt
 * thunder_seal (Entscheidung in der Lane-Doku, K1).
 */
export const WEAPON_VFX_CORE_MIX: Readonly<Record<string, { with: number; t: number }>> = {
  frost: { with: 11, t: 0.4 },
  ember: { with: 26, t: 0.3 }, // K4-FAIL: tieferes Feuer (hotRed-Anteil) — trennt ember von lantern (beide warm)
  flail: { with: 20, t: 0.35 },
  thunder_seal: { with: 22, t: 0.75 },
  soul_beacon: { with: 9, t: 0.75 },
};

/**
 * Höhen-Overrides je Id (m über dem Boden; K2 Element-Identität: soul_beacon
 * schwebt als Geist-Wisch — alle anderen Evo-Signaturen bleiben bodennah).
 * Vertrag: nur Overrides, Basis bleibt WEAPON_VFX_HEIGHT.
 */
export const WEAPON_VFX_HEIGHT_OVERRIDE_M: Readonly<Record<string, number>> = {
  soul_beacon: 1.4,
};

/**
 * Kern-Tint je Id (Lane m11-render3d-fx-kern-sat K2): luma-erhaltende
 * Kern-Sättigung (+ optionale Hue-Rotation, K3) als NACHBESSERUNG der
 * glow-tonung-Lane (art-director-Stichprobe je Note 3): frost/ew
 * Kern-Sat +8–10 %, soul_beacon Hue ~156° → ~180° (AD-Lesung).
 *
 * PIN-Vertrag (fremde Tests, NOT MY FILES): `WEAPON_VFX_CORE_MIX`
 * (render3d-weapon-fx-zielbild Z. 65, `toEqual`), die Plan-Farbe
 * `plan.r/g/b` (render3d-weapon-vfx Z. 97, `toBeCloseTo(…, 12)`) und die
 * SLOT-Farbe (render3d-weapon-vfx Z. 148) sowie `FX_GLOW_CHROMA`
 * (render3d-fx-shapes Z. 173) bleiben UNBERÜHRT. Der Tint sitzt deshalb
 * NICHT auf der Plan-/Slot-Farbe, sondern wird beim Schreiben der
 * INSTANZ-Farbe angewandt (fx.ts `updateQuads` Pass 3, Formel
 * `coreTintTriple` unten) — post.ts bleibt ebenfalls unberührt (K2/K3-
 * Begründung der Vorgänger-Lane: eine post-seitige Anhebung würde ember
 * mit verletzen).
 *
 * Werte: sat 1.09/1.10 = +9 %/+10 % luma-erhaltende Kern-Sättigung (AD-
 * Empfehlung „+8–10 % im Luma-Band“, bezogen auf die Vorher-Kern-Sat der
 * Probe: frost 0.0803 → ~0.0875, eternal_winter 0.0780 → ~0.0858). Alle
 * anderen Ids (auch ember) fehlen hier absichtlich → Tint-Identität
 * (bitgleich, ember-Guard). Sim-Events nutzen den Default 1/0 ebenfalls.
 */
export const WEAPON_VFX_CORE_TINT: Readonly<Record<string, { sat: number; hueDeg?: number }>> = {
  // Werte aus dem Sweep-Lauf (kern-sat-probe-sweep.json, festes Iterations-
  // limit 4×sat je frost/ew, 3×hueDeg für soul — kein Hand-Tuning):
  // frost 1.10→0.0833 / 1.15→0.0911 → 1.13 zielt auf +9 % (Vorher 0.0803,
  // Zielkorridor +8–10 % = 0.0867–0.0883).
  frost: { sat: 1.13 },
  // eternal_winter: Kennzahl sättigt sich (1.10–1.25 alle 0.083–0.084);
  // sat 1.10 misst +8.2 % (0.0780 → 0.0844) — unterer Korridorrand, gewählt.
  eternal_winter: { sat: 1.1 },
  // K3: soul_beacon bekommt zusätzlich die Hue-Rotation (AD-Empfehlung
  // „Hue ~156° → ~180°“): Sweep hueVisualCrop 18°→190.5° / 24°→195.6° /
  // 30°→200.7° (vorher 160.4°) — 18° landet im Gate 180° ± 12°; die Sat-
  // Anhebung (1.08) macht die Hue überhaupt sichtbar.
  soul_beacon: { sat: 1.08, hueDeg: 18 },
};

/** Tint-Zugriff mit Identitäts-Default (Konstruktor-Zeit, kein Hot-Path). */
export function weaponVfxCoreTint(id: string): { sat: number; hueDeg: number } {
  const t = WEAPON_VFX_CORE_TINT[id];
  // EW-Flächen-Tint (Lane m11-render3d-ew-scherben-tint K1): kumulative
  // Komposition mit WEAPON_VFX_EW_AREA — nur eternal_winter hat einen
  // Eintrag, alle anderen Ids komponieren mit 1/0 → bitgleiches Ergebnis
  // (fx.ts konsumiert diese Funktion unverändert).
  const a = WEAPON_VFX_EW_AREA[id];
  return {
    sat: (t?.sat ?? 1) * (a?.sat ?? 1),
    hueDeg: (t?.hueDeg ?? 0) + (a?.hueDeg ?? 0),
  };
}

/**
 * Kern-Tint-Formel (TS-Spiegel, Test/Probe): optionale Hue-Rotation
 * (SVG feColorMatrix hueRotate — luma-erhaltend über die Standard-
 * Leuchtdichte-Matrix 0.213/0.715/0.072) und anschließend luma-erhaltende
 * Sättigung um die Rec.601-Luma-Achse (wie glowChroma). hueDeg 0 + sat 1
 * → IDENTISCHES Triple (Sim-Events/ember bitgleich). Gleiche Mathematik
 * wie die Probe (scripts/m11-fx-kern-sat-probe.mjs) misst.
 */
export function coreTintTriple(
  r: number, g: number, b: number, sat: number, hueDeg: number,
): [number, number, number] {
  let cr = r, cg = g, cb = b;
  if (hueDeg !== 0) {
    const a = (hueDeg * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    // SVG feColorMatrix hueRotate-Matrix (luma-Gewichte 0.213/0.715/0.072).
    const m00 = 0.213 + c * 0.787 - s * 0.213;
    const m01 = 0.715 - c * 0.715 - s * 0.715;
    const m02 = 0.072 - c * 0.072 + s * 0.928;
    const m10 = 0.213 - c * 0.213 + s * 0.143;
    const m11 = 0.715 + c * 0.285 + s * 0.14;
    const m12 = 0.072 - c * 0.072 - s * 0.283;
    const m20 = 0.213 - c * 0.213 - s * 0.787;
    const m21 = 0.715 - c * 0.715 + s * 0.715;
    const m22 = 0.072 + c * 0.928 + s * 0.072;
    cr = m00 * r + m01 * g + m02 * b;
    cg = m10 * r + m11 * g + m12 * b;
    cb = m20 * r + m21 * g + m22 * b;
  }
  if (sat === 1) return [cr, cg, cb];
  const luma = 0.299 * cr + 0.587 * cg + 0.114 * cb;
  return [
    luma + (cr - luma) * sat,
    luma + (cg - luma) * sat,
    luma + (cb - luma) * sat,
  ];
}

/**
 * Kuehl-Chroma-Push je Id (Lane m11-palette-kuehl-chroma K2): luma-erhaltende,
 * hue-erhaltende Anhebung des Kern-Chromas auf einen ZIELWERT — gegen den
 * Grau-Eindruck der kuehlen Signaturen (Vorgabe-Ziel „Element muss erkennbar sein“,
 * ZIELBILD; fx-shapes Restpunkt 1).
 *
 * PIN-Vertrag (fremde Tests, NOT MY FILES): `WEAPON_VFX_CORE_MIX`
 * (render3d-weapon-fx-zielbild, `toEqual`), `WEAPON_VFX_CORE_TINT`
 * (render3d-fx-kern-sat, `toEqual`), die Plan-/SLOT-Farbe
 * (render3d-weapon-vfx) und `FX_GLOW_CHROMA` (render3d-fx-shapes Z. 173)
 * bleiben UNBERÜHRT. Der Push sitzt deshalb wie der Kern-Tint NICHT auf der
 * Plan-/Slot-Farbe, sondern wird beim Schreiben der INSTANZ-Farbe angewandt
 * (fx.ts `writeQuad` Pass 3, NACH dem Kern-Tint) — post.ts bleibt unberührt
 * (ABGRENZUNG: Schatten-Band-Desaturierung ist Sache der post-Lanes).
 *
 * Nur die 2 kuehlen Signaturen mit Grau-Lesung stehen hier (Sweep-Ergebnis,
 * palette-kuehl-probe-sweep.json, festes Gitter 0.12/0.16/0.20/0.24/0.28 —
 * kein Hand-Tuning, Team-Regel; Auswahl begründet im Sweep-Abschnitt der
 * Lane-Doku, der automatische „kleinster-Wert“-Pick 0.12 wäre für ew ein
 * No-op gegenüber der K1-Baseline, weil der post-Chroma-Floor (post-dim-glow)
 * bereits anhebt):
 * - frost (Plan-Chroma 0.0494, Hue ~202°): 0.28 → gerendert ~0.199 (Sweep) /
 *   0.20 → 0.145. AD-Runde 1 (Note 3, „Glow waescht aus“) → hoechster
 *   Gitterwert gewählt: der Falloff/Bloom lebt von der QUCELLEN-Sättigung.
 * - eternal_winter (Plan-Chroma 0.0902, Hue ~196°): 0.28 → gerendert ~0.154
 *   (Sweep) / 0.24 → 0.145. Gleiche AD-Begründung; ew-Blaustich wird von post
 *   am stärksten gefressen, daher ebenfalls der höchste gemessene Wert.
 * soul_beacon FEHLT absichtlich: gerendertes Kern-Chroma 0.087–0.108 (>= Gate
 * 0.05 mit Rand) und AD-PASS 4 — Referenz, kein Eingriff nötig.
 * Hue-Band 165–210° wird durch den Push ERHALTEN (Richtung Luma-Pol längs der
 * bestehenden Chroma-Achse, keine Rotation) — belegt in
 * tests/render3d-palette-kuehl.test.ts. Alle anderen Ids (auch ember/warm)
 * fehlen hier → Identität (bitgleich, Warm-Guard).
 */
export const WEAPON_VFX_KUEHL_CHROMA: Readonly<Record<string, { chroma: number }>> = {
  frost: { chroma: 0.28 },
  // K2 (Lane m11-render3d-ew-scherben-tint): ew-Ziel-Chroma 0.28 → 0.54 —
  // PIN GEHOBEN (Test render3d-palette-kuehl + render3d-ew-scherben-tint,
  // alte Werte im Kommentar): die ew-Großflächen transportieren im Finalbild
  // deutlich weniger Chroma als der Kern (AD FAIL 3.5/5, post-Hebel
  // erschöpft). Verlauf: 0.36 (iter1, Tor ✓ aber AD-FAIL Lichtwäsche) →
  // 0.42 (iter2/3) → 0.48 (fix2 nach AD-Muss-Fix 0.55/0.6: Gegner/Platten
  // lesbar, hue 173–179 knapp unter Band, Kern-Chroma 0.22 Bestwert) →
  // 0.54 (fix3 = FINAL: Farbigkeit je Pixel ersetzt die Deckung, hue-Hebel
  // ohne Helligkeit — luma-erhaltend, kein Clamp, Beleg fix2/fix3-JSON).
  // frost unverändert, soul weiter ohne Eintrag.
  eternal_winter: { chroma: 0.54 },
};

/** Kuehl-Chroma-Zugriff mit Identitäts-Default 0 (Konstruktor-Zeit, kein Hot-Path). */
export function weaponVfxKuehlChroma(id: string): number {
  return WEAPON_VFX_KUEHL_CHROMA[id]?.chroma ?? 0;
}

/**
 * Sprite-Bindung je Signatur (Lane m11-render3d-fx-sprites-bind K3): die
 * gebackenen Effekt-Sprites aus `public/v2/fx/` (Lane m11-assets-waffen-fx-
 * sprites, art-director PASS 12/12 ø 4.1/5) ersetzen auf dem HAUPT-Quad die
 * prozedurale Glow-Maske. Namenskonvention `<waffe/evo>-<art>-f<N>.png`
 * (Key-Sprite = f0, Frames deterministisch aus dem Key-Sprite abgeleitet).
 *
 * Zuordnungstabelle: docs/lanes/m11-render3d-fx-sprites-bind.md K1 — 1:1 die
 * Sprite-Arten-Tabelle der Vorgänger-Lane. Satelliten-Quads (plan.quads > 0)
 * bleiben prozedural (fx-shapes-Pins), Sim-Events nutzen den Sprite-Pfad
 * NICHT (Ein-Quad-Vertrag fx-layer). TTL-Rampe bleibt UNVERÄNDERT.
 *
 * `frames` = Flipbook-Länge im Dateisystem; der Frame-Index im Shader ist
 * `floor(age01 × frames)` (deterministisch, fx.ts). Alle gebundenen Sprites
 * sind 512 px RGBA in `public/v2/fx/` — 59 Frames gesamt.
 */
export interface WeaponVfxSpriteSet {
  /** Datei-Basisname (ohne `-f<N>.png`) in `public/v2/fx/`. */
  readonly base: string;
  /** Flipbook-Frames (≥ 1, f0…f{frames-1}). */
  readonly frames: number;
}

/**
 * Boden-Decal-Bindung je Waffe (Lane m11-render3d-vfx-bind-frost-flegel K1):
 * Frostnova und Kettenflegel liegen laut Styleguide §5 auf Ebene 2 (Boden) —
 * `FxLayer.spawnWeaponFx` routet diese Ids deshalb auf `groundFx.ts` statt auf
 * den additiven Billboard. `kick` = 1 px Ruckeln je Schwung (Styleguide §2,
 * nur Flegel).
 */
export interface WeaponVfxGroundSpec {
  readonly set: GroundFxSet;
  readonly kick: boolean;
  /**
   * Additive Licht-Ebene (Styleguide §5 Ebene 3): eigenes Flipbook, das parallel
   * zum Decal in der additiven Quad-Gruppe läuft (`*-light-*`, Briefing K2).
   * Frost hat KEIN Licht (Rezept-Notiz: „KEIN additives Element, kein Licht").
   */
  readonly light?: GroundFxSet;
}

export const WEAPON_VFX_GROUND: Readonly<Record<string, WeaponVfxGroundSpec>> = {
  frost: { set: GROUND_FX_SETS["frost-nova"], kick: false },
  // K2: die Sichel ist +x-orientiert (Bogen −110…+100°) und liegt als
  // Bodensichel in Blickrichtung (Rotation kommt aus dem Mündungsversatz in
  // fx.ts.spawnGroundWeaponFx); Funkenband flameBright nur in F1 (Licht-Ebene).
  flail: { set: GROUND_FX_SETS["flail-swing"], kick: true, light: GROUND_FX_SETS["flail-swing-light"] },
};

/** Stufen-Radius (px) aus dem SSOT `src/data/weapons.ts`; 0 = keine Daten. */
function ssotRadiusPx(id: string, levelIndex: number): number {
  const def = (WEAPONS as Record<string, { levels?: readonly { radius?: number }[] } | undefined>)[id];
  const levels = def?.levels;
  if (!levels || levels.length === 0) return 0;
  const i = Math.max(0, Math.min(levels.length - 1, levelIndex));
  return levels[i]?.radius ?? 0;
}

/** Default-Radius einer Waffe = höchste Stufe (L8) aus dem SSOT. */
export function weaponVfxGroundDefaultRadiusPx(id: string): number {
  return ssotRadiusPx(id, 99);
}

/**
 * Stufen-Bild zum übergebenen Radius: findet die SSOT-Stufe mit genau diesem
 * Radius (Toleranz 0,5 px) und liest daraus `count ≥ 2` = L5-Rückschwung
 * (v1: `bothSides`). Ohne Radius (kein Aufrufer-Wert) gilt L8 — der Default-
 * Pfad des Entries ist der Bot-Build mit L8/Chest-Evos.
 */
export function weaponVfxGroundLookup(id: string, radiusPx: number): { radiusPx: number; backswing: boolean } {
  const def = (WEAPONS as Record<string, { levels?: readonly { radius?: number; count?: number }[] } | undefined>)[id];
  const levels = def?.levels ?? [];
  if (!(radiusPx > 0)) {
    const last = levels.length ? levels[levels.length - 1] : null;
    const r = last?.radius ?? 0;
    return { radiusPx: r, backswing: (last?.count ?? 1) >= 2 };
  }
  let best: { radius?: number; count?: number } | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const l of levels) {
    const r = l.radius ?? 0;
    if (!(r > 0)) continue;
    const d = Math.abs(r - radiusPx);
    if (d < bestD) { bestD = d; best = l; }
  }
  if (!best) return { radiusPx, backswing: false };
  return { radiusPx: best.radius ?? radiusPx, backswing: (best.count ?? 1) >= 2 };
}

export const WEAPON_VFX_SPRITES: Readonly<Record<string, WeaponVfxSpriteSet>> = {
  // Waffen ×6 (Haupt-Sprite je Schuss; einschlag-Arten bleiben ungebunden):
  ember: { base: "ember-projektil", frames: 4 },
  flail: { base: "flail-swing", frames: 4 },
  frost: { base: "frost-nova", frames: 7 },
  thorn: { base: "thorn-projektil", frames: 1 },
  storm: { base: "storm-blitz", frames: 4 },
  lantern: { base: "lantern-orb", frames: 1 },
  // Evolutionen ×6 (Haupt-Flipbook je Signatur):
  phoenix: { base: "phoenix-vogel", frames: 8 },
  wrath_pendulum: { base: "wrath-pendulum-ringschlag", frames: 6 },
  eternal_winter: { base: "eternal-winter-aura", frames: 8 },
  thorn_storm: { base: "thorn-storm-wirbel", frames: 8 },
  thunder_seal: { base: "thunder-seal-bodensiegel", frames: 4 },
  soul_beacon: { base: "soul-beacon-seele", frames: 6 },
};

/**
 * Zusatz-Sprite-Sets im FX-Atlas, die zu KEINER Waffen-Signatur gehören
 * (K2 dieser Lane: additives Funkenband des Kettenflegels). Getrennt von
 * `WEAPON_VFX_SPRITES`, damit der 12-Signaturen-Vertrag (Pläne, Tests) stabil
 * bleibt; die Tiles hängen hinten an der Waffen-/Evo-Tabelle.
 */
export const FX_EXTRA_SPRITE_SETS: readonly WeaponVfxSpriteSet[] = [
  { base: "flail-swing-light", frames: 4 },
];

/** Anzahl gebundener Flipbook-Frames gesamt (Atlas-Belegung, Test/Probe). */
export const WEAPON_VFX_SPRITE_FRAMES_TOTAL =
  Object.values(WEAPON_VFX_SPRITES).reduce((sum, s) => sum + s.frames, 0)
  + FX_EXTRA_SPRITE_SETS.reduce((sum, s) => sum + s.frames, 0);

/** Sprite-Set-Zugriff mit `null`-Default (Konstruktor-Zeit, kein Hot-Path). */
export function weaponVfxSpriteSet(id: string): WeaponVfxSpriteSet | null {
  return WEAPON_VFX_SPRITES[id] ?? null;
}

/**
 * Sprite-Modulator je Id (Lane m11-render3d-fx-sprites-bind K5-Fix, art-
 * director-Abnahme R1 FAIL 3.4/3.9 — Muss-Korrekturen storm/flail/
 * thunder_seal/soul_beacon): der Sprite-Pfad multipliziert sprite.rgb ×
 * Instanz-Farbe — die PLAN-Farbe ist als Modulator zu blass (storm candleWhite
 * → graue Rauchsäule statt Blitz, soul_beacon Weiß-Schmier). Dieser Modulator
 * wirkt NUR auf dem Sprite-Pfad (Instanz-Farbe der gebundenen Haupt-Quads in
 * fx.ts updateQuads); Plan-/SLOT-Farbe (Pins render3d-weapon-vfx Z. 148),
 * Satelliten-Quads (fx-shapes) und Sim-Events bleiben UNBERÜHRT.
 *
 * Reihenfolge der Anwendung (pure Funktion weaponVfxSpriteModColor, fx.ts
 * konsumiert): Plan-Instanz-Farbe (nach CORE_TINT/KUEHL) → optionaler Mix
 * Richtung PAL[mixWith] (luma-freundlich, gleiche Formel wie planColor) →
 * luma-erhaltende Sättigung sat (coreTintTriple, hueDeg 0) → × gain (additive
 * Stärke; < 1 dämpft den Haze/Weiß-Waschung, > 1 hebt den Kern).
 *
 * Werte R1 (begründet je AD-Befund, EINE Korrektur-Runde, kein Loop):
 * - storm (AD Note 2, Muss): mixWith 9 (paleMist) t 0.75 → kühler bläulicher
 *   Blitz statt Rauch (2D-SSOT „Gewitter kalt“; 12→9 bleibt in der SSOT-
 *   Palette [12,9,7]), sat 1.2, gain 1.15 (Kern anheben).
 * - flail (AD 3): sat 1.5 (wärmeres Stahlgrau aus dem gepinnten 11→20-Mix),
 *   gain 0.85 (additiver Haze runter).
 * - thunder_seal (AD 3.5): sat 1.35 (Gold-Sättigung + Riss-Kontrast),
 *   gain 0.9 (Zentrum dämpfen).
 * - soul_beacon (AD 3): sat 1.6 (Türkis-Kern stärken), gain 0.75 (Weiß-
 *   Waschung senken, Kontur lesbar).
 * Alle anderen Ids fehlen absichtlich → Identität (bitgleich, ember-Guard).
 */
export interface WeaponVfxSpriteMod {
  readonly mixWith?: number;
  readonly mixT?: number;
  readonly sat?: number;
  readonly gain?: number;
}

export const WEAPON_VFX_SPRITE_MOD: Readonly<Record<string, WeaponVfxSpriteMod>> = {
  // AD 01.12. 13:16Z (Karte #30739, Lane m11-render3d-fx-atlas-feinschliff):
  // Modulator-Neutralstand mixT 0.25 / gain 1.5 (Vorlane m11-render3d-weapon-
  // storm-farbe: Hebel dort GESÄTTIGT — Kern:Bone bleibt 1,21, b−r −11,77).
  // Diese Lane m11-render3d-weapon-storm-sprite behält die Werte als
  // geprüften Stand; der neue Hebel ist FORM + unlit (siehe WEAPON_VFX_
  // SPRITE_UNLIT unten), keine weitere Modulator-Drehung.
  storm: { mixWith: 9, mixT: 0.25, sat: 1.5, gain: 1.5 },
  // AD-K4 30.11. (flail 3.5): Konturen dunkler + entminten — sat 1.8->1.1,
  // gain 0.7->0.55 (khaki/knochig statt blass gelbgrün, Masse-Kontrast).
  flail: { sat: 1.1, gain: 0.55 },
  frost: { sat: 1.6, gain: 1.05 },
  thunder_seal: { sat: 1.6, gain: 0.7 },
  soul_beacon: { sat: 2.1, gain: 0.75 }, // AD-K4-Hinweis: „türkis satt" — letzter Schliff
  wrath_pendulum: { sat: 1.3, gain: 1.1 },
  thorn_storm: { sat: 1.3, gain: 1.1 },
  // v3-Kamera: Laternenschuss nicht weiss ausbrennen (kein Wolken-Blob).
  lantern: { sat: 1.25, gain: 0.35 },
};

/**
 * Sprite-Scale je Id (Lane m11-render3d-fx-zielbild-abnahme K3, AD-R2 30.11.):
 * Multiplikator auf plan.size — die AD-Urteile im m25-Gegnering (5/12 PASS,
 * 7 FAILs) fordern je FAIL konkrete Scale-Ziele („im Chaos versenkbar",
 * „zu klein für den Gegnering"). fx.ts bleibt UNBERÜHRT: es liest plan.size,
 * der Vertrag (Haupt-Quad trägt plan.size × sizeMul) ist unverändert.
 * Alle anderen Ids fehlen absichtlich → Scale 1 (bitgleich, ember/lantern/
 * phoenix-Kern-RGB-Bänder = Erhalt-Pflicht).
 *
 * Werte = AD-Hebeltabelle (Lane-Doku K3): frost ×1.2 (3.5 FAIL), storm ×1.3
 * (2.5), flail ×1.1 leicht (3.0). Evo-Größen (soul_beacon, thorn_storm) laufen
 * über die SSOT-Map WEAPON_VFX_EVO_SIZE_PX — dort ist der vorgesehene Hebel,
 * der Evo-Shape-Pin (plan↔Map) bleibt konsistent grün.
 */
export const WEAPON_VFX_SPRITE_SCALE: Readonly<Record<string, number>> = {
  frost: 1.2,
  storm: 1.1,
  flail: 2.2,
  // K7 (AD-R2): Direkt-Waffen-Schüsse waren nach der Parität wieder sichtbar,
  // aber lantern landete bei ~15 px und verschwand im warmen Lichtpool der
  // Laternen. AD-Vorgabe: alle Schüsse in EINER Größenklasse (~25-30 px @640).
  // v3-Kamera: der grosse additive Orb las als weisse ausgebrannnte Wolke
  // ueber Mira -> kleiner, warmer Kern.
  lantern: 0.9,
};

/**
 * Unlit-Sprite-Pfad je Id (Lane m11-render3d-weapon-storm-sprite K2): der
 * gebackene Sprite trägt seine Farbe selbst (kalt blau) und wird ADDITIV ohne
 * Plan-/Modulator-Einfärbung gezeichnet. Grund: `storm` hat den kühlen
 * SSOT-Kern PAL[7] (fog, dunkel) — die Modulator-Kette multipliziert den
 * Sprite-Kern mit einer ~0,6-Intensität, drückt Blitz UND Saum auf Knochen-
 * Luma und nimmt dem Kern das Blau. Der Unlit-Pfad nimmt die Sprite-RGB
 * unverändert (kein Mix/Sat aus der Planfarbe, KEIN neues Beleuchtungsmodell —
 * fx.ts zeichnet ohnehin AdditiveBlending) und hebt sie mit einem kalten
 * Kanal-Gain über den Knochen-Boden (PAL[7] → ~0,6 Absenkung kompensiert,
 * g/b über den Kern, r bleibt niedrig → Blitz bleibt cyan statt weiß).
 * Nur `storm` steht hier; alle anderen Ids behalten ihre Modulator-Kette
 * (ember/lantern/frost/… unverändert, Pin-Kompatibilität).
 */
export const WEAPON_VFX_SPRITE_UNLIT: Readonly<Record<string, readonly [number, number, number]>> = {
  // Kanal-Gain (r,g,b): kalt (b>g>r), Gain > 1 gegen die Intensitäts-/LOD-
  // Dämpfung. Der Sprite-Kern (170,235,255) clip't nur g/b, r bleibt ~0,6 →
  // gerenderter Kern ~(152,255,255) Luma ~233, b−r +103 (Probe-nachher).
  storm: [1.05, 1.25, 1.45],
};

/**
 * Sprite-Modulator-Farbe (pure, Konstruktor-Zeit/Spawn — kein Hot-Path-Alloc:
 * Rückgabe in ein vorgegebenes Ziel-Triple). `out` enthält die Modulator-Farbe
 * MIT gain multipliziert; Identität (kein Eintrag) = Eingabe bitgleich.
 * Unlit-Ids (WEAPON_VFX_SPRITE_UNLIT) liefern ihren festen Kanal-Gain —
 * der Sprite-RGB bleibt das kalte Blitzmaterial, nicht die Planfarbe.
 */
export function weaponVfxSpriteModColor(
  id: string, r: number, g: number, b: number, out: [number, number, number],
): number {
  const unlit = WEAPON_VFX_SPRITE_UNLIT[id];
  if (unlit) {
    out[0] = unlit[0]; out[1] = unlit[1]; out[2] = unlit[2];
    return Math.max(unlit[0], unlit[1], unlit[2]);
  }
  const mod = WEAPON_VFX_SPRITE_MOD[id];
  if (!mod) {
    out[0] = r; out[1] = g; out[2] = b;
    return 1;
  }
  let cr = r, cg = g, cb = b;
  if (mod.mixWith !== undefined && mod.mixT !== undefined) {
    const m = palTriple(mod.mixWith);
    cr += (m[0] - cr) * mod.mixT;
    cg += (m[1] - cg) * mod.mixT;
    cb += (m[2] - cb) * mod.mixT;
  }
  if (mod.sat && mod.sat !== 1) {
    [cr, cg, cb] = coreTintTriple(cr, cg, cb, mod.sat, 0);
  }
  const gain = mod.gain ?? 1;
  out[0] = cr * gain;
  out[1] = cg * gain;
  out[2] = cb * gain;
  return gain;
}

/**
 * EW-Flächen-Tint je Id (Lane m11-render3d-ew-scherben-tint K1) — EW-Flächen-
 * Eintrag ANALOG WEAPON_VFX_KUEHL_CHROMA: zusätzliche Instanz-Tint-Stufe für
 * die großen Scherben-/Flockenflächen der eternal_winter-Quads.
 *
 * Problem (AD 2 Runden FAIL 3.5/5, Karte #24060, Lane
 * m11-render3d-post-frost-ew-lesbarkeit): die ew-Großflächen liegen im
 * FINALBILD bei Luma ≈ 0.22, sat ≈ 0.066, hue ≈ 112 — praktisch identisch zum
 * umgebenden Moor-Terrain (0.18–0.20). Ein per-Pixel-post.ts-Term kann sie
 * nicht vom Terrain trennen (Band-Absenkung < 0.28 würde Terrain verfärben);
 * der post-Hebel ist erschöpft. Dieser Eintrag ist der fx-seitige Hebel:
 * „Albedo" der Scherben-Quads satter und Richtung Türkis (Ziel hue 180–200,
 * sat ≥ 0.10 im Finalbild).
 *
 * Semantik: sat MULTIPLIZIERT auf den CORE_TINT-Sat (kumulative luma-
 * erhaltende Sättigung), hueDeg ADDIERT auf den CORE_TINT-hueDeg (kumulative
 * Rotation) — Komposition in `weaponVfxCoreTint` unten, damit fx.ts
 * (fremder Claim) UNVERÄNDERT bleibt: fx.ts liest `weaponVfxCoreTint` je
 * Spawn und reicht sat/hueDeg an writeQuad weiter.
 *
 * GUARD: nur eternal_winter hat einen Eintrag — alle anderen Ids (frost,
 * soul_beacon, ember und alle warmen Signaturen) komponieren mit den
 * Identitäts-Defaults 1/0 → BITGLEICHER Output von weaponVfxCoreTint
 * (frost/soul-Pfad unberührt, Warm-Guard erhalten). pinned statt gelockert:
 * der EW-Eintrag in WEAPON_VFX_KUEHL_CHROMA (chroma 0.28) bleibt bestehen;
 * der Push landet danach weiterhin exakt auf Ziel-Chroma 0.28 (target >
 * chroma auch nach dem stärkeren Kern-Tint — No-Clamp-Pin bleibt wahr).
 *
 * Werte (Iteration 1 nach Sweep 1+2, kein Hand-Tuning — beide Sweeps mit
 * PICK-Regel, JSONs in (interner Beleg)):
 * - sat 1.5 (Sweep 1: sat-Achse bewegt hslSat nur ~+0.005 — der Kuehl-Push
 *   setzt die Instanz-Chroma sowieso auf das ZIEL; der eigentliche Albedo-
 *   Hebel ist das Ziel-Chroma in WEAPON_VFX_KUEHL_CHROMA, das K2 auf 0.36
 *   anhob — 0.28 wurde im Finalbild von den additiven Flächen nicht
 *   transportiert), hueDeg +24 (Sweep 2: NEGATIVE Rotation lief in Richtung
 *   Grün — die Region mischt sich mit dem grünlichen Terrain ~112°, die
 *   Quelle muss Richtung BLAU gedreht werden; +24 → Regions-hue 194.5° im
 *   AD-Band 180–200°) — kumuliert sat 1.1×1.5 = 1.65.
 * - Satelliten sizeMul 0.55 / intensityMul 0.6 (FINAL nach AD-K4-Urteil,
 *   Muss-Fix des art-directors: iter1 traf das Metrik-Tor, aber die großen
 *   Satelliten (sizeMul 1.0/0.9) übermalen Gegner/Boden/Teich im Crop
 *   („Lichtwäsche", AD 3.5/5 FAIL — Lesbarkeit unter VFX ist Teil der
 *   Latte). AD-Vorgabe: sizeMul ~0.5–0.6, intensityMul ~0.6. Die AD-Vorgabe
 *   „Ziel-Chroma 0.36 behalten" galt für den Fix-Schritt; der FINAL-Stand
 *   hebt das Ziel-Chroma auf 0.54 an (WEAPON_VFX_KUEHL_CHROMA unten) —
 *   luma-erhaltend, damit die Farb-LESBARKEIT die reduzierte Deckung
 *   ersetzt (fix1 mit 0.36 maß hue 156.6 = UNTER Band; fix2/fix3-Beleg).
 *   AD Runde 2: PASS 4/5.
 */
export const WEAPON_VFX_EW_AREA: Readonly<Record<string, { sat: number; hueDeg: number }>> = {
  eternal_winter: { sat: 1.5, hueDeg: 24 },
};

/** EW-Flächen-Tint-Zugriff mit Identitäts-Default (Konstruktor-Zeit). */
export function weaponVfxAreaTint(id: string): { sat: number; hueDeg: number } {
  const a = WEAPON_VFX_EW_AREA[id];
  return { sat: a?.sat ?? 1, hueDeg: a?.hueDeg ?? 0 };
}

/**
 * Kuehl-Chroma-Push-Formel (TS-Spiegel, Test/Probe): luma-erhaltende Skalierung
 * des Kanal-Abstands zum Rec.601-Luma auf ZIEL-Chroma (wie coreTintTriple,
 * aber Ziel-Chroma statt Faktor — die Werte sind absolut lesbar und der
 * No-Clamp-Fall ist exakt prüfbar: chroma(nach) === target). target <= chroma
 * oder chroma <= 0 → IDENTISCHES Triple (alle Ids außerhalb der Tabelle
 * bitgleich, auch wenn ein Eintrag fälschlich unter dem Ist-Chroma läge).
 * Kanäle werden an [0,1] geklemmt — bei den gepinnten Werten tritt der Klemm-
 * fall NICHT auf (No-Clamp-Pin im Test), die Klemme schützt nur anderes
 * Farbmaterial.
 */
export function kuehlChromaTriple(
  r: number, g: number, b: number, target: number,
): [number, number, number] {
  if (target <= 0) return [r, g, b];
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  if (chroma <= 0 || target <= chroma) return [r, g, b];
  const k = target / chroma;
  return [
    Math.min(1, Math.max(0, luma + (r - luma) * k)),
    Math.min(1, Math.max(0, luma + (g - luma) * k)),
    Math.min(1, Math.max(0, luma + (b - luma) * k)),
  ];
}

/**
 * Quad-Baustein einer Waffen-/Evo-Signatur (Lane m11-render3d-fx-shapes K2):
 * jede Signatur besteht aus MEHREREN Billboard-Quads (Mehr-Quad-Pfad,
 * fx.ts spawnWeaponFx hinter Feature-Flag FX_MULTI_QUAD). Konstruktor-Zeit-
 * Objekte — der Spawn-Schleife liest nur, schreibt in vorhandene Slots
 * (kein Alloc im Hot Path, Android-Regel).
 * - dx/dz/dHeight: Offset in Metern relativ zum Effekt-Zentrum (dx/dz auf
 *   dem Boden, dHeight über der Plan-Höhe; jeder Baustein bekommt seine
 *   eigene Boden-Höhe via heightNearest — Terrain folgt).
 * - sizeMul/intensityMul: Faktoren auf plan.size/plan.intensity. Der ERSTE
 *   Baustein ist der HAUPT-Quad (dx=dz=dHeight=0, sizeMul=intensityMul=1)
 *   und trägt exakt die gepinnten Plan-Werte (render3d-weapon-vfx-Pins).
 * - form/variant: WEAPON_VFX_FORM-Maske des Quad-Shaders (fx.ts).
 */
export interface WeaponVfxQuadSpec {
  readonly dx: number;
  readonly dz: number;
  readonly dHeight: number;
  readonly sizeMul: number;
  readonly form: number;
  readonly variant: number;
  readonly intensityMul: number;
}

/** Baustein mit Defaults (Haupt-Quad = identitätsstiftend, Satelliten klein). */
function quadSpec(
  form: number, variant: number,
  o: Partial<Omit<WeaponVfxQuadSpec, "form" | "variant">> = {},
): WeaponVfxQuadSpec {
  return {
    dx: o.dx ?? 0, dz: o.dz ?? 0, dHeight: o.dHeight ?? 0,
    sizeMul: o.sizeMul ?? 1, form, variant, intensityMul: o.intensityMul ?? 1,
  };
}

/**
 * Form-Bausteine je Basis-Waffen-Schuss (K2): der Schuss bleibt Haupt-Quad
 * (radial, bitgleich zu Vorher), die Satelliten geben JEDEM Schuss eine
 * erkennbare Silhouette — Glut-Funken (ember), Eiskristalle (frost),
 * Blitz-Zickzack (storm), Dornen (thorn), Laternen-Ring (lantern),
 * Ketten-Pendel (flail). Offsets deterministisch (kein RNG).
 */
const SHOT_QUAD_SPECS: Readonly<Record<string, readonly WeaponVfxQuadSpec[]>> = {
  ember: [
    quadSpec(WEAPON_VFX_FORM.radial, 0),
    quadSpec(WEAPON_VFX_FORM.splitter, 6, { dx: -0.22, dHeight: 0.16, sizeMul: 0.45, intensityMul: 0.6 }),
    quadSpec(WEAPON_VFX_FORM.splitter, 6, { dx: 0.24, dHeight: -0.06, sizeMul: 0.34, intensityMul: 0.45 }),
  ],
  frost: [
    quadSpec(WEAPON_VFX_FORM.radial, 0),
    quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: -0.22, dHeight: 0.18, sizeMul: 0.42, intensityMul: 0.55 }),
    quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: 0.22, dz: 0.12, dHeight: 0.1, sizeMul: 0.36, intensityMul: 0.5 }),
  ],
  storm: [
    quadSpec(WEAPON_VFX_FORM.beam, 0),
    quadSpec(WEAPON_VFX_FORM.radial, 0, { dx: -0.28, dHeight: 0.1, sizeMul: 0.5, intensityMul: 0.5 }),
    quadSpec(WEAPON_VFX_FORM.radial, 0, { dx: 0.28, dHeight: -0.08, sizeMul: 0.42, intensityMul: 0.45 }),
  ],
  thorn: [
    quadSpec(WEAPON_VFX_FORM.splitter, 2),
    quadSpec(WEAPON_VFX_FORM.radial, 0, { sizeMul: 0.55, intensityMul: 0.7 }),
  ],
  lantern: [
    quadSpec(WEAPON_VFX_FORM.radial, 0),
    quadSpec(WEAPON_VFX_FORM.ring, 2, { dHeight: 0.05, sizeMul: 0.55, intensityMul: 0.45 }),
  ],
  flail: [
    // Schwung-Silhouette (art-director R1 Muss): Flegelkopf-Ball am Ende
    // einer diagonalen Kette aus zwei Ring-Gliedern über dem Aufschlag.
    quadSpec(WEAPON_VFX_FORM.radial, 0),
    quadSpec(WEAPON_VFX_FORM.ring, 3, { dx: 0.25, dHeight: 0.35, sizeMul: 0.3, intensityMul: 0.55 }),
    quadSpec(WEAPON_VFX_FORM.ring, 3, { dx: 0.5, dHeight: 0.7, sizeMul: 0.3, intensityMul: 0.55 }),
    quadSpec(WEAPON_VFX_FORM.radial, 0, { dx: 0.75, dHeight: 1.0, sizeMul: 0.55, intensityMul: 0.8 }),
  ],
};

/**
 * Form-Bausteine je Evo-Signatur (K2): das HAUPT-Quad behält EXAKT die
 * gepinnte evoForm-Maske (render3d-evo-shape-Pins, art-director Note 4.0),
 * die Satelliten verstärken die Identität nach dem Briefing der Nachfolge-
 * Lane: phoenix Funken-Schweif, wrath_pendulum Pendel-Kopf + Kette,
 * eternal_winter Kristall-Ring am Boden (REF effekt-winter), thorn_storm
 * Satelliten-Dornen, thunder_seal Blitz-Kern + Echo, soul_beacon aufsteigende
 * Wispen (schwebend, Höhen-Override 1.4 m bleibt).
 */
function evoQuadSpecs(id: string): readonly WeaponVfxQuadSpec[] {
  const sig = EVOLUTION_SIGNATURES[id];
  if (!sig) return [];
  const { form, variant } = evoForm(sig.shape, sig.palette[0]);
  const main = quadSpec(form, variant);
  switch (id) {
    case "phoenix":
      // art-director R1 Muss: Vogel-Element im Burst — 2 Flügel-Wispen am
      // Burst-Rand (ausfliegende Feuerwirbel) + Trafolger-Splitter.
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.wisp, 6, { dx: -0.85, dz: 0.35, dHeight: 0.75, sizeMul: 0.28, intensityMul: 0.75 }),
        quadSpec(WEAPON_VFX_FORM.wisp, 6, { dx: 0.8, dz: -0.4, dHeight: 0.95, sizeMul: 0.24, intensityMul: 0.65 }),
        quadSpec(WEAPON_VFX_FORM.splitter, 6, { dx: 0.35, dz: -0.25, dHeight: 0.3, sizeMul: 0.26, intensityMul: 0.4 }),
      ];
    case "wrath_pendulum":
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.radial, 0, { dHeight: -0.55, sizeMul: 0.34, intensityMul: 0.6 }),
        quadSpec(WEAPON_VFX_FORM.ring, 0, { dHeight: 0.6, dz: 0.05, sizeMul: 0.26, intensityMul: 0.4 }),
      ];
    case "eternal_winter":
      // Kristall-Ring am Boden (Radius ~0.9 m, 3 Splitter-Kristalle).
      // K1 (Lane m11-render3d-ew-scherben-tint): Satelliten FLÄCHIGER —
      // K4-FINAL nach AD-Muss-Fix (AD 3.5/5 FAIL: die 1.0/0.9-Satelliten
      // übermalen Gegner/Boden — „Lichtwäsche"; Vorgabe ~0.5–0.6/~0.6,
      // Ziel-Chroma 0.36 behalten): sizeMul 0.55 / intensityMul 0.6.
      // Offsets Ring ~0.95 m, Reihenfolge/Anzahl unverändert (fx-shapes-
      // Pins: quads[0] Haupt-Identität, > 0).
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: 0.95, dHeight: -0.3, sizeMul: 0.55, intensityMul: 0.6 }),
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: -0.48, dz: 0.85, dHeight: -0.3, sizeMul: 0.55, intensityMul: 0.6 }),
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: -0.48, dz: -0.85, dHeight: -0.3, sizeMul: 0.55, intensityMul: 0.6 }),
      ];
    case "thorn_storm":
      // Wirbel + abgerissene Dorn-Splitter zwischen den Armen (art-director R1).
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: -0.5, dz: 0.3, dHeight: 0.2, sizeMul: 0.45, intensityMul: 0.5 }),
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: 0.5, dz: -0.3, dHeight: 0.35, sizeMul: 0.35, intensityMul: 0.4 }),
        quadSpec(WEAPON_VFX_FORM.splitter, 2, { dx: 0.15, dz: 0.55, dHeight: 0.5, sizeMul: 0.2, intensityMul: 0.45 }),
      ];
    case "thunder_seal":
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.radial, 0, { dHeight: 0.05, sizeMul: 0.4, intensityMul: 0.6 }),
        quadSpec(WEAPON_VFX_FORM.beam, variant, { dx: 0.18, sizeMul: 0.6, intensityMul: 0.4 }),
      ];
    case "soul_beacon":
      // art-director R1 Muss: Lesbarkeit — Kern-Wisp + 2 kleinere UMKEISende
      // Seelen-Wispen (Dichte/Helligkeit statt Intensitäts-Pin zu berühren).
      return [
        main,
        quadSpec(WEAPON_VFX_FORM.wisp, variant, { dHeight: 0.45, dz: -0.1, sizeMul: 0.5, intensityMul: 0.5 }),
        quadSpec(WEAPON_VFX_FORM.wisp, variant, { dx: -0.42, dHeight: 0.2, dz: 0.15, sizeMul: 0.42, intensityMul: 0.9 }),
        quadSpec(WEAPON_VFX_FORM.wisp, variant, { dx: 0.42, dHeight: -0.15, dz: -0.12, sizeMul: 0.36, intensityMul: 0.8 }),
      ];
    default:
      return [main];
  }
}

/** 0xRRGGBB → normalisiertes Triple (Modul-Init, kein Hot-Path). */
function palTriple(index: number): [number, number, number] {
  return [((PAL[index] >> 16) & 255) / 255, ((PAL[index] >> 8) & 255) / 255, (PAL[index] & 255) / 255];
}

/** Kernfarbe (optionale Mischung, sonst der reine SSOT-Kern). */
function planColor(core: number, id: string): [number, number, number] {
  const [r, g, b] = palTriple(core);
  const mix = WEAPON_VFX_CORE_MIX[id];
  if (!mix) return [r, g, b];
  const [mr, mg, mb] = palTriple(mix.with);
  return [r + (mr - r) * mix.t, g + (mg - g) * mix.t, b + (mb - b) * mix.t];
}

function buildShotPlan(id: string): WeaponVfxPlan {
  const sig = WEAPON_SHOT_SIGNATURES[id];
  if (!sig) throw new Error(`weaponsVfx: unbekannte Waffen-Id ${id}`);
  const [r, g, b] = planColor(sig.core, id);
  const mix = WEAPON_VFX_CORE_MIX[id];
  return {
    id,
    evolution: false,
    baseWeapon: id,
    kind: WEAPON_FX_KIND.shot,
    core: sig.core,
    mixCore: mix?.with,
    mixT: mix?.t,
    r,
    g,
    b,
    ttl: WEAPON_VFX_TTL_SHOT,
    // Sprite-Scale (Lane m11-render3d-fx-zielbild-abnahme K3, AD-R2): per-Id
    // Multiplikator, Identität (kein Eintrag) → ×1 bitgleich.
    size: pxToM(WEAPON_VFX_SHOT_BASE_PX + Math.max(sig.w, sig.h)) *
      (WEAPON_VFX_SPRITE_SCALE[id] ?? 1),
    intensity: WEAPON_VFX_INTENSITY.shot,
    height: WEAPON_VFX_HEIGHT.shot,
    shape: "shot",
    // Shots bleiben plan-seitig RADIAL (Pin render3d-evo-shape: „Basis-Waffen-
    // Schüsse bleiben radial"); die Form-Silhouette tragen die Bausteine des
    // Mehr-Quad-Pfads (quads[0] = Haupt-Quad, Form je Shot-Mapping).
    form: WEAPON_VFX_FORM.radial,
    variant: 0,
    quads: QUAD_SPECS[id] ?? [quadSpec(WEAPON_VFX_FORM.radial, 0)],
    // Sprite-Bindung (Lane m11-render3d-fx-sprites-bind K3): Haupt-Sprite des
    // Schusses (Zuordnungstabelle K1) — fx.ts rendert es auf quads[0].
    sprite: weaponVfxSpriteSet(id),
    // Boden-Decal (K1 dieser Lane): frost/flail liegen auf Ebene 2.
    ground: WEAPON_VFX_GROUND[id] ?? null,
  };
}

function buildSignaturePlan(id: string): WeaponVfxPlan {
  const sig = EVOLUTION_SIGNATURES[id];
  if (!sig) throw new Error(`weaponsVfx: unbekannte Evo-Id ${id}`);
  // K2 (Element-Identität): der Kern-Mix gilt für BEIDE Plan-Arten — die
  // Mischung ist der art-director-Hebel, `core` bleibt der 2D-SSOT-Kern.
  const [r, g, b] = planColor(sig.palette[0], id);
  const mix = WEAPON_VFX_CORE_MIX[id];
  const sizePx = WEAPON_VFX_EVO_SIZE_PX[id] ?? 96;
  // K2 (diese Lane): die SignaturFORM aus dem Rezept steuert jetzt die 3D-
  // Quad-Maske (form-abhängige Geometrie im fx.ts-Shader) — TTL/Balance
  // bleiben unverändert.
  const { form, variant } = evoForm(sig.shape, sig.palette[0]);
  return {
    id,
    evolution: true,
    baseWeapon: sig.baseWeapon,
    kind: WEAPON_FX_KIND.signature,
    core: sig.palette[0],
    mixCore: mix?.with,
    mixT: mix?.t,
    r,
    g,
    b,
    ttl: sig.deathLifetime,
    size: pxToM(sizePx),
    intensity: WEAPON_VFX_INTENSITY.signature,
    height: WEAPON_VFX_HEIGHT_OVERRIDE_M[id] ?? WEAPON_VFX_HEIGHT.signature,
    shape: sig.shape,
    form,
    variant,
    quads: evoQuadSpecs(id),
    // Sprite-Bindung (Lane m11-render3d-fx-sprites-bind K3): Haupt-Flipbook
    // der Evo-Signatur — fx.ts rendert es auf quads[0] (Satelliten prozedural).
    sprite: weaponVfxSpriteSet(id),
    // Evolutionen bleiben Billboards (nur Basis-frost/flail sind Boden-Decals).
    ground: null,
  };
}

/** Alle geplanten Ids: 6 Basis-Waffen + 6 Evolutionen (Reihenfolge stabil). */
export const WEAPON_VFX_IDS: readonly string[] = [
  ...Object.keys(WEAPON_SHOT_SIGNATURES),
  ...Object.keys(EVOLUTION_SIGNATURES),
];

/** Alle Form-Bausteine je Id (Konstruktor-Zeit, einmal gebaut). */
const QUAD_SPECS: Readonly<Record<string, readonly WeaponVfxQuadSpec[]>> = Object.fromEntries(
  WEAPON_VFX_IDS.map((id) => [
    id,
    EVOLUTION_SIGNATURES[id] ? evoQuadSpecs(id) : (SHOT_QUAD_SPECS[id] ?? [quadSpec(WEAPON_VFX_FORM.radial, 0)]),
  ]),
);

/** Form-Bausteine je Id (Probe/Test: 12/12 Signaturen haben ≥ 2 Quads). */
export function weaponVfxQuads(id: string): readonly WeaponVfxQuadSpec[] {
  return QUAD_SPECS[id] ?? [];
}

/** Alle Pläne (Konstruktor-Zeit, einmal gebaut). */
const PLANS: Readonly<Record<string, WeaponVfxPlan>> = Object.fromEntries(
  WEAPON_VFX_IDS.map((id) => [
    id,
    EVOLUTION_SIGNATURES[id] ? buildSignaturePlan(id) : buildShotPlan(id),
  ]),
);

/**
 * Reiner Plan-Zugriff: Waffen-/Evo-Id → 3D-FX-Plan (Farbe, Größe, Dauer,
 * Signaturform). `null` für unbekannte Ids — die Ebene erzeugt dann keinen
 * Effekt (keine harte Abhängigkeit an Daten-Erweiterungen).
 */
export function weaponVfxPlan(id: string): WeaponVfxPlan | null {
  return PLANS[id] ?? null;
}
