/**
 * Elite-Rim-/Glow-Markierung für den HD-2D-Renderer (Lane m11-render3d-elite-rim-3d).
 *
 * PROBLEM (Abnahme A10, art-director): im Chaos (Minute-25-Dichte) verschwimmen
 * einzelne Gegnertypen; Elites sind im 3D-Proto nicht als gefährlich markiert.
 * Der 2D-Pfad (m10-elite-rim, gemergt) markiert Elites mit Amber-Rim. Diese
 * Ebene überträgt das Muster auf den 3D-Proto:
 *
 * SILHOUETTEN-MODUS (primär, options.atlas gesetzt): je Elite wird DIESELBE
 * Atlas-Zelle (Block/Frame/Facing wie das Billboard) als flach orange
 * Silhouetten-Kopie gezeichnet — gleiche Plane-Ausrichtung wie billboards.ts
 * (statische 180°-Y-Drehung, Ursprung am Fuß), aber 1.05× skaliert. Die
 * alpha-getesteten Billboards (opake Liste, renderOrder 2) überdecken die
 * Kopie; sichtbar bleibt ein 1.05-Band, das PIXELGENAU an der Sprite-Kontur
 * hängt (2D-Muster „Vollumrandung der Silhouette“). Die Atlas-Zelle wird exakt
 * wie im Billboard-Shader gesampelt (flipY/mx-Flip, ATLAS_COLS/ATLAS_DIRS).
 *
 * BAND-MODUS (Fallback ohne Atlas): kamera-zugewandtes Quad mit hartem
 * Ringband (Screen-Pixel via fwidth) — haftet NICOT an der echten Kontur
 * (Atlas-Zellen sind teils nicht gefüllt, z. B. Irrlicht obere Hälfte) und
 * dient nur der Sichtbarkeit ohne Atlas-Anbindung.
 *
 * DATENQUELLE (K1-Befund): die SoA-Flags des S1-Kerns über `EnemyCoreArrays`
 * (src/sim/view.ts) — `isEliteSlot` liest `flags[i] & (alive | elite)`. BEWUSST
 * NICHT der SimEventRing: der wird von der FxLayer drainiert (Drain-Vertrag
 * leert den Ring); ein zweiter Consumer wäre eine Rennbedingung.
 *
 * FARBTON/TTL-VERTRAG (K5 getestet):
 * - Farbe = `PAL[C.flameBright]` (0xef9130, PAL 19, ORANGE) — art-director-
 *   Korrektur K3: Amber kollidiert farblich mit den gelben Sprite-Augen.
 * - Fade-In 0.12 s, konstant solange lebendig, Fade-Out-TTL 0.30 s nach
 *   Elite-Tod (keine Leichen-Instanzen, K4).
 * - 2-Stufen-Puls (0.78/1.0, langsam, KEIN Flackern) über dt-akkumulierte
 *   Zeit — deterministisch bei fester dt-Folge (keine Wanduhr, kein RNG).
 * - Intensitäts-Deckel 0.62 + Output-Clamp: der Kern bleibt Orange, akkumuliert
 *   nicht nach Gelb-Weiß (Near-White-Korridor K3).
 *
 * DICHTE-SKALIERUNG (Lane m11-render3d-elite-rim-chaos, K2): ab
 * ELITE_RIM_DENSITY_START linear bis ELITE_RIM_DENSITY_FULL — Band-Gain ×0.85
 * (wirksame Skalierung 0.9775: Kopie knapp innerhalb der BBox, Band → alphaMin-
 * Konturfringe; s. Konstanten-Kommentar) und Puls-Amplitude ×0.4
 * (kein Weiter-Flackern im Getümmel). Intensität wird bewusst NICHT skaliert
 * (K1-Sweep: Intensität ↑ verschlechtert die Zuordnung).
 * Rein über `eliteRimDensityScale(count)`, Out-Param → allokationsfrei; Layer-
 * Schalter `densityEnabled` (false = Legacy-Verhalten, Probe VOR-Phase).
 *
 * KEINE ALLOKATION IM HOT PATH (Android-Regel): alle Slot-Arrays und
 * Instanz-Attribute sind im Konstruktor vorallokiert; `update` liest/schreibt
 * nur. Bei 0 Elites ist die Instanz-Zahl 0 → kein Draw-Call.
 *
 * ANSCHLUSS (Folge-Karte, NICHT Teil dieser Lane): main.ts instanziiert nach
 * dem BillboardLayer `new EliteRimLayer(scene, source.simView.enemies,
 * { atlas: <Billboard-Atlas>, frame: source.view.frame, facing: source.view.facing })`
 * und ruft `rim.update(dt, camera)` im Frame. Diese Lane fasst main.ts NICHT an
 * (fremder Claim). Bekannte Lücke (K1, Bedarfsmeldung requests.md):
 * SimBindSource markiert Elite-Pakete heute NICHT (`elite: false` hart,
 * simSource.ts:335) — bis dahin meldet die Bind-Quelle 0 Elites; die Probe
 * arbeitet mit dokumentiertem SYNTHETISCHEM SoA (gleiche Flag-Semantik).
 *
 * IMPORT-GUARD: three nur hier; Sim-/Vertragsquellen (sim/**, palette) bleiben
 * renderer-frei.
 */
import * as THREE from "three";
import { C, PAL } from "../palette";
import { ENEMY_FLAGS, ENEMY_SOA_CAPACITY } from "../sim/state";
import type { EnemyCoreArrays } from "../sim/view";
import { pxToM } from "../sim/units";
import { ATLAS_COLS, ATLAS_DIRS } from "./sprites";
import { heightNearest } from "./worldfield";

/** Elite-Akzentfarbe = PAL 19 flameBright (Orange — art-director-Korrektur K3:
 * Amber kollidiert farblich mit den gelben Augen der Sprites; Orange trennt
 * die Gefahren-Markierung auf einen Blick. SSOT Palette.) */
export const ELITE_RIM_COLOR = PAL[C.flameBright];

/** Instanz-Kapazität (ein Slot je SoA-Slot — Pool-Deckel, wie BillboardLayer). */
export const ELITE_RIM_CAPACITY = ENEMY_SOA_CAPACITY;

/** Fade-In beim Elite-Spawn (s) — kurz, aber ohne Aufblenden (Near-White-Hebel). */
export const ELITE_RIM_FADE_IN_S = 0.12;
/** Fade-Out nach Elite-Tod (s) — TTL-Vertrag, danach Slot frei (keine Leichen). */
export const ELITE_RIM_TTL_S = 0.3;

/**
 * Silhouetten-Skalierung relativ zur Billboard-Welthöhe — 1.10 heißt: das
 * orange Band ragt ~5 % der Sprite-Höhe je Seite über die Kontur (≥ 2 Screen-px
 * auch bei sub-pixel Sprite-Texels; art-director-Korrektur Runde 2).
 */
export const ELITE_RIM_SIL_GAIN = 1.15;
/** Basisintensität (art-director: ADD 0.5-0.7 + Output-Clamp — der Kern bleibt
 * Orange, akkumuliert nicht nach Gelb-Weiß). */
export const ELITE_RIM_INTENSITY = 0.7;
/** Alpha-Mindestwert der Silhouetten-Kopie (art-director-Korrektur Runde 2:
 * sub-pixel Sprite-Texels → Alpha-Test 0.5 frisst die Kontur; 0.15 erhält sie). */
export const ELITE_RIM_ALPHA_MIN = 0.15;
/** 2-Stufen-Puls (art-director: langsam, 2 Stufen, KEIN Flackern). */
export const ELITE_RIM_PULSE_MIN = 0.85;
export const ELITE_RIM_PULSE_HZ = 0.9;

/* --- Dichte-Skalierung (Lane m11-render3d-elite-rim-chaos, K1-Sweep) ------ */

/**
 * Volle Chaos-Dichte ab dieser SoA-Gegnerzahl (K1-Szenario: 458 Gegner,
 * Minute-10-Bestand; Korridor 300-500). Unterhalb DENSITY_START keine Skalierung.
 */
export const ELITE_RIM_DENSITY_START = 120;
export const ELITE_RIM_DENSITY_FULL = 320;

/**
 * Band-Gain-Multiplikator im vollen Chaos (K1-Befund: 3 Verschmier-Paare
 * benachbarter Elites — der Hebel gegen Glow-Verschmieren ist die BANDBREITE,
 * nicht die Intensität: der K1-Sweep zeigte, dass höhere Intensität die
 * Zuordnung verschlechtert). WIRKSAME SEMANTIK (reviewer-Korrektur, exakt
 * beschreiben): wirksame Silhouetten-Skalierung = gain · mul = 1.15 · 0.85 =
 * 0.9775 — die Kopie liegt knapp INNERHALB der Sprite-BBox, das geometrische
 * Band verschwindet bei voller Dichte; die Sichtbarkeit entsteht über die
 * alphaMin-Lücke (Rim 0.15 vs. Billboard-Alpha-Test 0.5) an der Anti-Aliasing-
 * Kontur. Band-erhaltende Alternative (Folge-Entscheidung): Multiplikator auf
 * den Band-Überschuss, h · (1 + (gain − 1) · mul) = 1.1275 (Band 6.4 %).
 */
export const ELITE_RIM_DENSITY_GAIN_MUL = 0.85;

/**
 * Puls-AMPLITUDEN-Multiplikator im vollen Chaos: wirksam pulseMin =
 * 1 − (1 − params.pulseMin) · mul. 0.4 dämpft den 2-Stufen-Puls von 0.85 →
 * 0.94 — im Getümmel zählt Konstanz, kein Weiter-Flackern (art-director:
 * „KEIN Flackern“ gilt erst recht unter Dichte).
 */
export const ELITE_RIM_DENSITY_PULSE_AMP_MUL = 0.4;

/** Sweepbares Ergebnis (Out-Param — KEINE Allokation im Hot-Path). */
export interface EliteRimDensityScale {
  /** Multiplikator auf die Silhouetten-Skalierung (Bandbreite). */
  gainMul: number;
  /** Multiplikator auf die Puls-AMPLITUDE (1 = volles Pulsieren). */
  pulseAmpMul: number;
}

/**
 * Rein + deterministisch: Dichte-Skalierung je SoA-Gegnerzahl. Linear zwischen
 * DENSITY_START (mul 1) und DENSITY_FULL (Konstanten oben); darüber hinaus
 * geklemmt. Kein RNG, keine Wanduhr — gleiche Eingabe, gleiche Ausgabe.
 * Intensität wird BEWUSST nicht skaliert (K1-Sweep: Intensität ↑ verschlechtert
 * die Zuordnung — Near-White/Clip-Hebel).
 */
export function eliteRimDensityScale(
  enemyCount: number,
  out: EliteRimDensityScale = { gainMul: 1, pulseAmpMul: 1 },
): EliteRimDensityScale {
  if (enemyCount <= ELITE_RIM_DENSITY_START) {
    out.gainMul = 1;
    out.pulseAmpMul = 1;
    return out;
  }
  if (enemyCount >= ELITE_RIM_DENSITY_FULL) {
    out.gainMul = ELITE_RIM_DENSITY_GAIN_MUL;
    out.pulseAmpMul = ELITE_RIM_DENSITY_PULSE_AMP_MUL;
    return out;
  }
  const t = (enemyCount - ELITE_RIM_DENSITY_START) / (ELITE_RIM_DENSITY_FULL - ELITE_RIM_DENSITY_START);
  out.gainMul = 1 + (ELITE_RIM_DENSITY_GAIN_MUL - 1) * t;
  out.pulseAmpMul = 1 + (ELITE_RIM_DENSITY_PULSE_AMP_MUL - 1) * t;
  return out;
}

/** BAND-Fallback: Quad-Größe relativ zur Gegner-Welthöhe. */
export const ELITE_RIM_SIZE_GAIN = 1.6;
/** BAND-Fallback: Glow-Mittelpunkt relativ zur Gegner-Welthöhe über dem Boden. */
export const ELITE_RIM_LIFT = 0.5;
/** BAND-Fallback: Ring-Innenkante im Quad (d = 0 Mitte .. 1 Kante). */
export const ELITE_RIM_BAND_INNER = 0.6;
/** BAND-Fallback: Ringband-Breite in SCREEN-Pixeln (fwidth). */
export const ELITE_RIM_BAND_PX = 2.5;

/**
 * Welt-Höhe je Render-Typ (Index = Render-`type`, Atlas-Reihe 0/1/2 — gleiche
 * Fallback-Reihenfolge wie `MOCK_TYPE_HEIGHT` in billboards.ts). Der Aufrufer
 * kann `heightForType` übersteuern (Bind-Pfad: defIndex → Atlas-Reihe), der
 * DEFAULT deckt die Render-Sicht-Typen 0..2 ab.
 */
export const ELITE_RIM_TYPE_HEIGHT = [0.75, 1.1, 1.7] as const;

/** Atlas-Anbindung (aus dem BillboardLayer übernehmen — bestehende API). */
export interface EliteRimAtlas {
  /** Die kombinierte Atlas-Textur des BillboardLayer (gleiche flipY-Einstellung). */
  texture: THREE.Texture;
  /** Blöcke pro Atlas-Kante (status.blocks). */
  blocks: number;
  /** Sim-/Render-Typ → Atlas-Block (billboardAtlas.blockForType). */
  blockForType: (type: number) => number;
}

/**
 * Rein: ist Slot `i` eine LEBENDE Elite? (K1-Vertrag: alive UND elite im
 * selben Flag-Byte; tote/vererbte Flags zählen nicht.)
 */
export function isEliteSlot(flags: ArrayLike<number>, i: number): boolean {
  const f = flags[i];
  return (f & ENEMY_FLAGS.alive) !== 0 && (f & ENEMY_FLAGS.elite) !== 0;
}

/** Rein: Fade-In-Kurve (0..1, linear über `fadeS`, danach 1). */
export function eliteRimFadeIn(ageS: number, fadeS: number = ELITE_RIM_FADE_IN_S): number {
  if (ageS <= 0) return 0;
  if (ageS >= fadeS) return 1;
  return ageS / fadeS;
}

/** Rein: Fade-Out-Kurve (0..1, linear abfallend mit verbleibender TTL). */
export function eliteRimFadeOut(remainingS: number, ttlS: number = ELITE_RIM_TTL_S): number {
  if (remainingS <= 0) return 0;
  if (remainingS >= ttlS) return 1;
  return remainingS / ttlS;
}

/** Sweepbare Parameter (Supervisor-Sweep: automatische Suche mit hartem Limit). */
export interface EliteRimParams {
  /** Silhouetten-Skalierung (Band-Breite je Seite). */
  gain: number;
  /** ADD-Intensität (Near-White/Clip-Hebel). */
  intensity: number;
  /** Alpha-Mindestwert der Silhouetten-Kopie. */
  alphaMin: number;
  /** 2-Stufen-Puls-Unterstufe. */
  pulseMin: number;
}

/** Slot-Zustände (Uint8Array-Werte). */
const SLOT_FREE = 0;
const SLOT_ACTIVE = 1;
const SLOT_FADING = 2;

/** Telemetrie/Inspektion (Probe K3 + Tests K5). */
export interface EliteRimMetrics {
  /** Aktive (lebende) Elites im letzten `update`. */
  active: number;
  /** Slots im Fade-Out (Elite tot, TTL läuft). */
  fading: number;
  /** Geschriebene Instanzen im letzten `update` (= sichtbare Marks). */
  instances: number;
}

/* --- Silhouetten-Shader (primär): Atlas-Zelle flach orange, 1.05× --- */

const SIL_VERT = /* glsl */ `
attribute vec4 iPos;   // x, Fuss-Y, z, Groesse (m) — Groesse = Höhe · ELITE_RIM_SIL_GAIN
attribute vec3 iData;  // block, frame, facing (wie aData in billboards.ts)
attribute float iFade;
varying vec2 vUv;
varying vec3 vData;
varying float vFade;
void main() {
  vUv = uv;
  vData = iData;
  vFade = iFade;
  // Gleiche Billboard-Ausrichtung wie billboards.ts: statische 180°-Y-Drehung,
  // Ursprung am Fuß (Kamera rotiert nie im Spiel).
  vec3 p = iPos.xyz + vec3(-position.x, position.y, 0.0) * iPos.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const SIL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uAtlas;
uniform float uBlocks; // Blöcke pro Atlas-Kante
uniform vec3 uColor;   // Elite-Akzentfarbe (PAL 19 flameBright, LINEAR)
uniform float uIntensity;
uniform float uAlphaMin;
uniform float uPulseMin;
uniform float uTime;
varying vec2 vUv;
varying vec3 vData;
varying float vFade;
void main() {
  float block = vData.x;
  float frame = vData.y;
  float facing = vData.z;
  // Exakt die Billboard-Sampling-Logik (billboards.ts): Reihe = facing mod 4,
  // horizontaler Flip ab facing 4, flipY=false → v kippen.
  float dir = mod(facing, ${ATLAS_DIRS}.0);
  vec2 blockXY = vec2(mod(block, uBlocks), floor(block / uBlocks));
  vec2 cellPx = blockXY * ${ATLAS_COLS}.0 + vec2(frame, dir);
  float edge = uBlocks * ${ATLAS_COLS}.0;
  float mx = facing >= 4.0 ? (1.0 - vUv.x) : vUv.x;
  vec4 c = texture2D(uAtlas, cellPx / edge + vec2(mx, 1.0 - vUv.y) / edge);
  // Alpha-Mindestwert NUR für das Rim (0.15 statt Billboard-0.5): sub-pixel
  // Sprite-Texels haben pro Screen-Pixel teils <50 % Coverage — der Alpha-
  // Test würde die Kontur stückweise verwerfen (art-director-Diagnose R2a).
  if (c.a < uAlphaMin) discard;
  // Langsames 2-Stufen-Pulsieren (kein Flackern; uTime ist dt-akkumuliert →
  // deterministisch bei fester dt-Folge):
  float pulse = mix(uPulseMin, 1.0, step(0.5, fract(uTime * ${ELITE_RIM_PULSE_HZ.toFixed(2)})));
  // Alpha-Deckel + Clamp: Orange bleibt Orange, akkumuliert nicht nach Weiß.
  vec3 o = min(uColor * (vFade * uIntensity * pulse), vec3(1.0));
  gl_FragColor = vec4(o, 1.0);     // AdditiveBlending: Beitrag = o
}
`;

/* --- Band-Shader (Fallback ohne Atlas) --- */

const BAND_VERT = /* glsl */ `
attribute vec4 iPos;   // x, Fuss-Y, z, Kantenlaenge (m)
attribute float iFade;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uLift;
varying vec2 vP;
varying float vFade;
void main() {
  vP = vec2(position.x, position.y) * 2.0;
  vFade = iFade;
  vec3 p = iPos.xyz + uLift * iPos.w + uCamRight * position.x * iPos.w + uCamUp * position.y * iPos.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const BAND_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
varying vec2 vP;
varying float vFade;
void main() {
  float d = length(vP);
  // Hartes Ringband in SCREEN-Pixeln (fwidth): 1px-AA-Kanten, distanz- und
  // größenunabhängig. Hinweis: ohne Atlas-Anbindung haftet das Band NICHT an
  // der echten Sprite-Kontur (Zellen teils nicht gefüllt) — nur Fallback.
  float w = max(fwidth(d), 1e-5);
  float inner = ${ELITE_RIM_BAND_INNER.toFixed(2)};
  float outer = inner + ${ELITE_RIM_BAND_PX.toFixed(2)} * w;
  float band = smoothstep(inner - w, inner + w, d)
             * (1.0 - smoothstep(outer - w, outer + w, d));
  float pulse = mix(${ELITE_RIM_PULSE_MIN.toFixed(2)}, 1.0, step(0.5, fract(uTime * ${ELITE_RIM_PULSE_HZ.toFixed(2)})));
  vec3 c = min(uColor * (band * vFade * uIntensity * pulse), vec3(1.0));
  gl_FragColor = vec4(c, 1.0);
}
`;

/** 0xRRGGBB → LINEAR-Triple (Modul-Init, kein Hot-Path; Muster billboards.ts:
 * die Billboard-Shaders rechnen Palette mit pow 2.2 nach linear, der Post macht
 * 1/2.2 — ohne diese Wandlung erscheint die Rim-Farbe als dunkles Braun). */
function palTripleLinear(hex: number): [number, number, number] {
  const s = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  return [Math.pow(s, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
}

export interface EliteRimLayerOptions {
  /**
   * Welt-Höhe (m) je Render-`type`-Index. DEFAULT: `ELITE_RIM_TYPE_HEIGHT`
   * (Atlas-Reihe 0/1/2). Bind-Pfad: der Aufrufer mappt defIndex → Atlas-Reihe.
   */
  heightForType?: (type: number) => number;
  /**
   * Atlas-Anbindung für den SILHOUETTEN-Modus (primär): der Billboard-Atlas
   * des BillboardLayer. Ohne Atlas läuft der BAND-Fallback.
   */
  atlas?: EliteRimAtlas;
  /**
   * Frame/Facing je Slot (Render-Sicht, mirrorRenderView). DEFAULT: die
   * SoA-Felder — die sind im S1-Kern bewusst NICHT befüllt (ENEMY_FRAME_NONE),
   * daher sollte der Bind-Pfad die Render-Sicht übergeben.
   */
  frame?: ArrayLike<number>;
  facing?: ArrayLike<number>;
}

/**
 * Elite-Rim-Ebene: liest die SoA-Flags (nur LESEN) und hält je lebender Elite
 * eine Markierungs-Instanz. Siehe Datei-Kopf für Vertrag.
 */
export class EliteRimLayer {
  readonly group = new THREE.Group();
  readonly metrics: EliteRimMetrics = { active: 0, fading: 0, instances: 0 };

  /** Alpha je SoA-Slot aus dem letzten `update` (Inspektion Test K4/K5). */
  readonly fade: Float32Array;
  /** Slot-Zustand je SoA-Slot (0 frei / 1 aktiv / 2 Fade-Out — Test-Inspektion). */
  readonly state: Uint8Array;
  /** Alter der lebenden Markierung je Slot (s, Fade-In-Vertrag). */
  readonly age: Float32Array;
  /** Rest-TTL je Fade-Out-Slot (s, TTL-Vertrag). */
  readonly remaining: Float32Array;
  /** Alpha beim Todeseintritt (Fade-Out startet kontinuierlich von hier). */
  private readonly fadeBase: Float32Array;
  /** Puls-Zeit (dt-akkumuliert, deterministisch). */
  private time = 0;
  /** Dichte-Skalierung (Out-Param, Konstruktor — kein Frame-Alloc). */
  private readonly dens: EliteRimDensityScale = { gainMul: 1, pulseAmpMul: 1 };
  /**
   * Dichte-Kurve an/aus (Lane m11-render3d-elite-rim-chaos K2). AUS schaltet
   * auf das Legacy-Verhalten zurück (Probe VOR-Phase, K1-Baseline).
   */
  densityEnabled = true;

  /**
   * Sweepbare Parameter (Supervisor-Sweep): werden je `update` in die Uniforms
   * geschrieben — keine Shader-Recompile, Hot-Path allokationsfrei.
   */
  params: EliteRimParams = {
    gain: ELITE_RIM_SIL_GAIN,
    intensity: ELITE_RIM_INTENSITY,
    alphaMin: ELITE_RIM_ALPHA_MIN,
    pulseMin: ELITE_RIM_PULSE_MIN,
  };

  private readonly core: EnemyCoreArrays;
  private readonly heightForType: (type: number) => number;
  private readonly frame: ArrayLike<number>;
  private readonly facing: ArrayLike<number>;
  private readonly atlas: EliteRimAtlas | null;

  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mesh: THREE.Mesh;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly fadeAttr: THREE.InstancedBufferAttribute;
  private readonly data: THREE.InstancedBufferAttribute | null;
  readonly silMode: boolean;

  private readonly uniforms: Record<string, THREE.IUniform>;

  // Hot-Path-Temporaries (Konstruktor, kein Frame-Alloc)
  private readonly camRight = new THREE.Vector3(1, 0, 0);
  private readonly camUp = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, core: EnemyCoreArrays, options: EliteRimLayerOptions = {}) {
    this.core = core;
    this.heightForType = options.heightForType ?? ((t: number) =>
      ELITE_RIM_TYPE_HEIGHT[Math.min(Math.max(t, 0), ELITE_RIM_TYPE_HEIGHT.length - 1)]);
    this.frame = options.frame ?? core.frame;
    this.facing = options.facing ?? core.facing;
    this.atlas = options.atlas ?? null;

    const cap = ELITE_RIM_CAPACITY;
    this.state = new Uint8Array(cap);
    this.fade = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.remaining = new Float32Array(cap);
    this.fadeBase = new Float32Array(cap);

    this.geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo.index = base.index;
    this.geo.setAttribute("position", base.getAttribute("position"));
    this.geo.setAttribute("uv", base.getAttribute("uv"));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.fadeAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.geo.setAttribute("iPos", this.pos);
    this.geo.setAttribute("iFade", this.fadeAttr);

    const color = palTripleLinear(ELITE_RIM_COLOR);
    this.uniforms = {
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) },
      uIntensity: { value: ELITE_RIM_INTENSITY },
      uAlphaMin: { value: ELITE_RIM_ALPHA_MIN },
      uPulseMin: { value: ELITE_RIM_PULSE_MIN },
      uTime: { value: 0 },
    };

    if (options.atlas) {
      // SILHOUETTEN-Modus (primär): Atlas-Zelle flach orange, 1.05×, gleiche
      // Billboard-Ausrichtung → Band hängt pixelgenau an der Kontur.
      this.silMode = true;
      this.data = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      this.geo.setAttribute("iData", this.data);
      this.uniforms.uAtlas = { value: options.atlas.texture };
      this.uniforms.uBlocks = { value: options.atlas.blocks };
      const mat = new THREE.ShaderMaterial({
        vertexShader: SIL_VERT,
        fragmentShader: SIL_FRAG,
        uniforms: this.uniforms,
        // OPAKE Liste (transparent:false): das Rim (renderOrder 1.5) liegt VOR
        // den alpha-getesteten Billboards (renderOrder 2), die die Kopie
        // überdecken → sichtbar bleibt der Rand um die Kontur.
        // depthWrite TRUE (art-director-Diagnose R3): ohne Tiefen-Schreiben
        // übermalen NACHSTEHENDE Nachbar-Billboards das Band (sie kommen erst
        // später und haben gegen Terrain keine Hürde) → fragmentierte Streifen.
        // Mit Tiefe winnen Nachbarn dahinter den Depth-Test nicht mehr; das
        // EIGENE Sprite kommt trotzdem drüber (LEQUAL, koplanare Ebene).
        transparent: false,
        blending: THREE.AdditiveBlending,
        depthWrite: true,
        depthTest: true,
      });
      this.mesh = new THREE.Mesh(this.geo, mat);
    } else {
      // BAND-Fallback: kamera-zugewandtes Quad mit hartem Ringband.
      this.silMode = false;
      this.data = null;
      this.uniforms.uCamRight = { value: this.camRight };
      this.uniforms.uCamUp = { value: this.camUp };
      this.uniforms.uLift = { value: new THREE.Vector3(0, ELITE_RIM_LIFT, 0) };
      const mat = new THREE.ShaderMaterial({
        vertexShader: BAND_VERT,
        fragmentShader: BAND_FRAG,
        uniforms: this.uniforms,
        transparent: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      this.mesh = new THREE.Mesh(this.geo, mat);
    }

    this.geo.instanceCount = 0;
    // index/position/uv sind dieselben Attribute wie in `base` — base.dispose()
    // löscht deren GL-Buffer, three legt sie lazy neu an (Muster fx.ts/details.ts).
    base.dispose();
    this.mesh.frustumCulled = false;
    // UNTER den Billboards (renderOrder 2, Tiefe schreibend), ÜBER den
    // Kontakt-Schatten (renderOrder 1).
    this.mesh.renderOrder = 1.5;
    this.group.add(this.mesh);
    scene.add(this.group);
  }

  /**
   * Ein Frame: Slot-Zustände aus den SoA-Flags ableiten, Alter/TTL fortschreiben
   * und Instanz-Attribute kompakt schreiben (Slot-Ordnung = SoA-Ordnung →
   * deterministisch). Allokationsfrei. `camera` nur im BAND-Fallback nötig
   * (null → statische Einheits-Achsen — Test-Pfad ohne WebGL).
   */
  update(dt: number, camera?: THREE.Camera): void {
    const core = this.core;
    const cap = ELITE_RIM_CAPACITY;
    // Puls-Zeit dt-akkumuliert (deterministisch, keine Wanduhr)
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    // Sweepbare Parameter → Uniforms (kein Recompile)
    this.uniforms.uIntensity.value = this.params.intensity;
    this.uniforms.uAlphaMin.value = this.params.alphaMin;
    const count = core.count < cap ? core.count : cap;
    // Dichte-Kurve (K2, Lane m11-render3d-elite-rim-chaos): Band schmaler +
    // Puls-Amplitude gedämpft ab DENSITY_START; Intensität bewusst unskaliert
    // (K1-Sweep: Intensität ↑ verschlechtert die Zuordnung). Wirksam nur im
    // Silhouetten-Modus (Produktionspfad); der Band-Fallback bleibt unverändert.
    const dens = this.densityEnabled ? eliteRimDensityScale(count, this.dens) : null;
    this.uniforms.uPulseMin.value = dens
      ? 1 - (1 - this.params.pulseMin) * dens.pulseAmpMul
      : this.params.pulseMin;
    const flags = core.flags;
    const x = core.x;
    const y = core.y;
    const type = core.type;
    const state = this.state;
    const fade = this.fade;

    // 1) Slot-Zustände + Alter/TTL (feste dt-Folge → deterministisch)
    let active = 0;
    let fading = 0;
    for (let i = 0; i < count; i++) {
      const elite = isEliteSlot(flags, i);
      const s = state[i];
      if (elite) {
        if (s !== SLOT_ACTIVE) {
          state[i] = SLOT_ACTIVE; // (Re-)Spawn: frischer Fade-In
          this.age[i] = 0;
        } else {
          this.age[i] += dt;
        }
        fade[i] = eliteRimFadeIn(this.age[i]);
        active++;
      } else if (s === SLOT_ACTIVE) {
        // Elite tot: TTL läuft, Fade-Out startet kontinuierlich vom Ist-Alpha
        state[i] = SLOT_FADING;
        this.fadeBase[i] = fade[i];
        this.remaining[i] = ELITE_RIM_TTL_S;
        fading++;
      } else if (s === SLOT_FADING) {
        this.remaining[i] -= dt;
        fade[i] = this.fadeBase[i] * eliteRimFadeOut(this.remaining[i]);
        if (this.remaining[i] <= 0) {
          state[i] = SLOT_FREE; // TTL-Vertrag: Slot FREI — keine Leichen (K4)
          fade[i] = 0;
          this.age[i] = 0;
        } else {
          fading++;
        }
      }
    }

    // 2) Instanzen kompakt schreiben (Slots in SoA-Ordnung)
    if (!this.silMode) {
      const camRight = this.camRight;
      const camUp = this.camUp;
      if (camera) {
        camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      } else {
        camRight.set(1, 0, 0);
        camUp.set(0, 1, 0);
      }
    }
    const pos = this.pos.array as Float32Array;
    const fadeArr = this.fadeAttr.array as Float32Array;
    const data = this.data ? (this.data.array as Float32Array) : null;
    let k = 0;
    for (let i = 0; i < count; i++) {
      const s = state[i];
      if (s !== SLOT_ACTIVE && s !== SLOT_FADING) continue;
      const wx = pxToM(x[i]);
      const wz = pxToM(y[i]);
      const h = this.heightForType(type[i]);
      const gy = heightNearest(wx, wz);
      const gain = dens ? dens.gainMul : 1;
      const size = this.silMode ? h * this.params.gain * gain : h * ELITE_RIM_SIZE_GAIN;
      const o = k * 4;
      pos[o] = wx;
      pos[o + 1] = gy;
      pos[o + 2] = wz;
      pos[o + 3] = size;
      fadeArr[k] = fade[i];
      if (data) {
        const d = k * 3;
        // Clamp: S1-Kern führt frame/facing bewusst nicht (ENEMY_FRAME_NONE —
        // negativ); ohne Render-Sicht-Anbindung sanauber auf 0 klemmen.
        const fr = this.frame[i];
        const fc = this.facing[i];
        data[d] = this.atlas ? this.atlas.blockForType(type[i]) : 0;
        data[d + 1] = fr > 0 ? fr : 0;
        data[d + 2] = fc > 0 ? fc : 0;
      }
      k++;
    }
    this.geo.instanceCount = k;
    this.pos.needsUpdate = true;
    this.fadeAttr.needsUpdate = true;
    if (this.data) this.data.needsUpdate = true;
    this.metrics.active = active;
    this.metrics.fading = fading;
    this.metrics.instances = k;
  }
}

/* ========================================================================== */
/* Mond-Rim-Modul (Zielbild F7/F8, Lane m11-render3d-mond-rim-modul)          */
/*                                                                            */
/* Das Elite-Rim oben ist RICHTUNGSLOS (Vollumrandung der Silhouette). Das    */
/* Zielbild will ein RICHTUNGSBEZOGENES, KUHLES Rim: Requisiten und Figuren   */
/* bekommen am Lichtrand (Richtung MOND, oben links) eine blaue Tönung, die   */
/* Schattseite bleibt dunkel („Monster kommen aus der Dunkelheit“).           */
/*                                                                            */
/* Dieses Modul ist die Zell-/Atlas-UNABHÄNGIGE Grundform: Instanzen sind     */
/* Achsen-Boxen (Zentrum + volle Ausdehnung) — Box-Proxy für Requisiten,      */
/* schlanker Box-Proxy für Figuren. Die Bindung an props.ts/propsGltf.ts      */
/* bzw. Billboards (Atlas-Anbindung wie im Elite-Rim) folgt in Folge-Karten;  */
/* die Exporte hier sind deren Schnittstelle.                                 */
/*                                                                            */
/* MECHANIK (Silhouetten-Slab, bildpositionstreu): je Instanz wird ein        */
/* `gain`-fach expandierter Einheitswürfel gezeichnet, dessen Vertices auf    */
/* den Strahl Kamera→Vertex an die ZENTRUMSTIEFE zurückprojiziert werden      */
/* (P = E + (Q−E)·dc/|Q−E|): P behält den Bildpixel von Q und liegt in der    */
/* Ebene durch das Instanzzentrum ⊥ zum eigenen Blickstrahl (Fix R2: das      */
/* zentrale camFwd-Flattening scherte Off-Axis-Slabs um Dutzende Pixel weg).  */
/* Die opake, tiefe-schreibende Requisite verdeckt die Slab-Mitte, sichtbar   */
/* bleibt nur der Rand um die Silhouette. Der Offset `vOff` = P − Zentrum     */
/* zeigt zur SEHKANTEN-Kante (nicht gespiegelt wie bei BackSide-Würfeln):     */
/* der Richtungs-Test dot(normalize(vOff), MOON_DIR) trifft damit die         */
/* MONDSEITIGE Kante — oben bleibt oben, links bleibt links.                  */
/*                                                                            */
/* FARB-/ENCODING-VERTRAG (Muster Elite-Rim): Farbe wird per palTripleLinear  */
/* (pow 2.2) nach LINEAR gewandelt; der Post macht 1/2.2. Ohne Wandlung       */
/* erscheint die Tönung als dunkles Braun-Grau. AdditiveBlending + Clamp      */
/* vec3(1.0): kühle Kante statt weicher Auswaschung (kein Near-White).        */
/*                                                                            */
/* KEINE ALLOKATION IM HOT PATH: Instanz-Arrays im Konstruktor vorallokiert;  */
/* `update(camera)` schreibt nur Uniforms + needsUpdate. 0 Instanzen =        */
/* kein Draw-Call. Elite-Pfad bewusst UNVERÄNDERT (bitgleich — diese Sektion  */
/* ist eine reine Ergänzung am Datei-Ende, Bestands-Code wird nicht berührt). */
/* ========================================================================== */

/**
 * Mond-Akzentfarbe (Zielbild F7/F8: kühle Mondkanten, #a8bfff-Tönung).
 * PALETTEN-HINWEIS (SSOT): die PICO-8-Palette hat keinen 0xa8bfff-Treffer
 * (kühlste Töne: mist PAL-Index 8, paleMist PAL-Index 9). Das Modul nimmt die
 * Zielbild-Farbe als DEFAULT und erlaubt Override via Option `color` — die
 * Entscheidung Palette-vs-Zielbild-Farbe fällt bei der Bindungs-/Abnahme-
 * Karte (art-director). Kein Hot-Path.
 */
export const MOON_RIM_COLOR = 0xa8bfff;

/**
 * Mond-Richtung (Welt, normiert): = MOON_DIR aus lights.ts (flacher NW-Mond,
 * „oben links“ im Spiel-Kamera-Bild, Elevation ≈ 17.5°). Wird beim Modul-Init
 * über `moonRimNormalize` normiert; Bindungs-Karten lesen sie konsistent per
 * `moonRimDirOf(rig)`-Muster aus dem LightsRig oder übernehmen den Default.
 */
export const MOON_RIM_DIR_SOURCE: readonly [number, number, number] = [-0.8, 0.3, -0.52];

/** Basisintensität (ADD, linear) — bewusst unter dem Elite-Wert 0.7: die
 * Mondkante ist Stimmung, keine Gefahren-Markierung; Clamp verhindert
 * Near-White-Auswaschung (Ziel: kühle KANTE, nicht Glow). */
export const MOON_RIM_INTENSITY = 0.55;

/** Silhouetten-Expansion relativ zur Instanz-Ausdehnung (Slab-Rand je Seite
 * = (gain − 1)/2 der Ausdehnung; 1.06 → ~3 % Rand, mind. ~2 Screen-px in
 * Spiel-Nähe). Deutlich schmaler als der Elite-Band-Gain 1.15: kein Gefahren-
 * Blinken, nur Kante. */
export const MOON_RIM_GAIN = 1.06;

/** Richtungs-Ramp: Sättigungspunkt des Kanten-Gewichts. dot ≤ 0 → 0 (Schatt-
 * seite bleibt exakt dunkel), dot ≥ edge → 1. 0.55 ≈ weicher 100°-Übergang
 * um die Mondrichtung. */
export const MOON_RIM_EDGE = 0.55;

/** Lichtrand-Gewichtung „Mond von oben“: additiver Bonus auf die UP-Kom-
 * ponente des Kanten-Offsets (0 = aus). 0.25 betont Oberkanten (Dächer,
 * Schultern) zusätzlich zur horizontalen Mondrichtung. */
export const MOON_RIM_TOP_BIAS = 0.25;

/** Distanz-Gewichtung (optional): volle Intensität bis NEAR, linear auf 0 bis
 * FAR (Nahband-Effect — Mondkanten leben im Vordergrund, im Fernband würden
 * sie als Rauschen auf der Silhouetten-Masse sichtbar). */
export const MOON_RIM_DISTANCE_NEAR = 4;
export const MOON_RIM_DISTANCE_FAR = 46;

/**
 * Kanten-Falloff (m, Welt — Lane m11-render3d-mond-rim-bind K7/#21217):
 * das Kantengewicht fällt von der Slab-Grenze (Silhouetten-Radius der
 * Instanz-Box entlang der Offset-Richtung) um diese Distanz nach INNEN
 * linear auf 0 — der Slab leuchtet nur noch ALS KANTE, nicht als Fläche
 * (art-director Note-2-Befund: AABB-„Glasscheiben" an dünnen/ruunden
 * Requisiten). Kennzahl-Ziel (Abnahme-Karte #21217): Band 2–4 px + Falloff
 * ≤ 4 px @1x; 0.03 m ≈ 3,5 px @ 14 m (FOV 25°, 720 p).
 */
export const MOON_RIM_EDGE_BAND_M = 0.03;

/** Instanz-Kapazität des Moduls (Requisiten-Budget v2 liegt deutlich darunter;
 * Bindungs-Karten können über Option `capacity` erhöhen). */
export const MOON_RIM_CAPACITY = 256;

/** Rein: 3D-Vektor normieren (Modul-Init/Tests, kein Hot-Path). */
export function moonRimNormalize(
  v: readonly [number, number, number],
): [number, number, number] {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (l < 1e-9) return [0, 0, 1];
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Normierter Default-Mond (Modul-Init, einmalig). */
const MOON_RIM_DIR_DEFAULT = moonRimNormalize(MOON_RIM_DIR_SOURCE);

/**
 * Rein + deterministisch: Kanten-Gewicht w ∈ [0, 1] — SPALTBILD des Shader-
 * Terms (MOON_FRAG, exakt dieselbe Formel). `o*` = Kamera-flattened Offset vom
 * Instanzzentrum (m), `m*` = normierte Mondrichtung (Welt). dot ≤ 0 → 0
 * (Schattseite bleibt dunkel), linearer Ramp auf 1 bei dot ≥ `edge`; `topBias`
 * addiert die positive UP-Komponente („Mond von oben“). Kein RNG, keine
 * Wanduhr — gleiche Eingabe, gleiche Ausgabe.
 */
export function moonRimEdgeWeight(
  ox: number, oy: number, oz: number,
  mx: number, my: number, mz: number,
  edge: number = MOON_RIM_EDGE,
  topBias: number = MOON_RIM_TOP_BIAS,
): number {
  const len = Math.sqrt(ox * ox + oy * oy + oz * oz);
  if (len < 1e-5) return 0;
  const nx = ox / len, ny = oy / len, nz = oz / len;
  let d = nx * mx + ny * my + nz * mz;
  d += topBias * Math.max(0, ny);
  return d <= 0 ? 0 : Math.min(1, d / edge);
}

/**
 * Rein: Distanz-Gewichtung w ∈ [0, 1] — SPALTBILD des Shader-Terms. 1 bis
 * `nearM`, linear fallend auf 0 bei `farM`, außerhalb geklemmt. Degenerate
 * nearM ≥ farM → harte Stufe an nearM (kein NaN).
 */
export function moonRimDistanceFade(
  distM: number,
  nearM: number = MOON_RIM_DISTANCE_NEAR,
  farM: number = MOON_RIM_DISTANCE_FAR,
): number {
  if (farM - nearM < 1e-5) return distM <= nearM ? 1 : 0;
  const t = (farM - distM) / (farM - nearM);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/**
 * Rein + deterministisch: Kanten-Falloff-Gewicht b ∈ [0, 1] — SPALTBILD des
 * Shader-Terms (MOON_FRAG, K7). `o*` = Offset vom Instanzzentrum (m, Welt-
 * Ebene der Slab-Projektion), `h*` = HALBE Slab-Ausdehnung inkl. Gain (m).
 * Der stützende Radius der Achsen-Box entlang der Offset-Richtung ist
 * r(θ) = 1/√((nx/hx)² + (ny/hy)² + (nz/hz)²); b = 1 an der Slab-Grenze
 * (len ≥ r), linear auf 0 bei len ≤ r − bandM (innere Slab-Fläche → 0 —
 * „NUR Kante, kein Fill"). Degenerate Eingaben (Null-Offset, winzige
 * Halb-Ausdehnungen) liefern 0 bzw. volle Kante, kein NaN. Kein RNG, keine
 * Wanduhr.
 */
export function moonRimBandWeight(
  ox: number, oy: number, oz: number,
  hx: number, hy: number, hz: number,
  bandM: number = MOON_RIM_EDGE_BAND_M,
): number {
  const len = Math.sqrt(ox * ox + oy * oy + oz * oz);
  if (len < 1e-5) return 0;
  const kx = ox / (len * Math.max(hx, 1e-5));
  const ky = oy / (len * Math.max(hy, 1e-5));
  const kz = oz / (len * Math.max(hz, 1e-5));
  const denom = kx * kx + ky * ky + kz * kz;
  const r = denom < 1e-12 ? len : 1 / Math.sqrt(denom);
  if (bandM < 1e-6) return len >= r ? 1 : 0;
  return Math.max(0, Math.min(1, (len - (r - bandM)) / bandM));
}

/** Optionen von `createMoonRim` (alle optional — Defaults = Konstanten oben). */
export interface MoonRimOptions {
  /** Mondrichtung (Welt, beliebig lang — wird normiert). DEFAULT: lights.ts-MOON_DIR. */
  dir?: readonly [number, number, number];
  /** Rim-Farbe 0xRRGGBB. DEFAULT: MOON_RIM_COLOR (#a8bfff). */
  color?: number;
  /** ADD-Intensität (linear). DEFAULT: MOON_RIM_INTENSITY. */
  intensity?: number;
  /** Silhouetten-Expansion. DEFAULT: MOON_RIM_GAIN. */
  gain?: number;
  /** Ramp-Sättigung. DEFAULT: MOON_RIM_EDGE. */
  edge?: number;
  /** Lichtrand-Gewichtung oben (0 = aus). DEFAULT: MOON_RIM_TOP_BIAS. */
  topBias?: number;
  /**
   * Kanten-Falloff (m — „nur Kante, kein Fill", K7): Gewicht fällt von der
   * Slab-Grenze um diese Distanz nach innen auf 0. DEFAULT: MOON_RIM_EDGE_BAND_M.
   */
  band?: number;
  /** Distanz-Gewichtung: volle Intensität bis near, 0 ab far; null = aus. */
  distanceFade?: { near: number; far: number } | null;
  /** Instanz-Kapazität. DEFAULT: MOON_RIM_CAPACITY. */
  capacity?: number;
  /**
   * `false`: Slab-Mesh wird NICHT der Szene hinzugefügt — der Layer dient dann
   * nur als Instanz-Registry (box/boxSize/instanceCount, Fenster-Metrik des
   * Probes, Kapazitäts-Vertrag). Rendern tut der Sil-Layer (K7). DEFAULT: true.
   */
  visual?: boolean;
}

/** Sweepbar zur Laufzeit (kein Shader-Recompile — Uniforms). */
export interface MoonRimParams {
  intensity: number;
  gain: number;
  edge: number;
  topBias: number;
}

/** Telemetrie/Inspektion (Probe K3 + Tests K4). */
export interface MoonRimMetrics {
  /** Geschriebene Instanzen (sichtbare Slabs). */
  instances: number;
}

/* --- Slab-Shader ---------------------------------------------------------- */

const MOON_VERT = /* glsl */ `
attribute vec3 iBox;     // Zentrum (m, Welt)
attribute vec3 iBoxSize; // VOLLE Ausdehnung (m)
uniform float uGain;
varying vec3 vOff;       // Offset vom Zentrum am Slab (m, Welt)
varying vec3 vHalf;      // HALBE Slab-Ausdehnung inkl. Gain (m, K7-Kantenfalloff)
varying vec3 vWorld;
void main() {
  vec3 o = position * iBoxSize * uGain;
  vHalf = iBoxSize * 0.5 * uGain;
  // Bildpositionstreuer Slab: der expandierte Box-Vertex Q wird auf den Strahl
  // Kamera→Q an die ZENTRUMSTIEFE zurückprojiziert (P = E + (Q−E)·dc/|Q−E|).
  // P teilt sich den Bildpixel mit Q, liegt aber in der Ebene durch das
  // Instanzzentrum ⊥ zum EIGENEN Blickstrahl — kein globales camFwd-Shearing
  // mehr (Fix R2: für Off-Axis-Objekte scherte das zentrale Flattening die
  // Slab um Dutzende Pixel vom Objekt weg). Die Box (opak, Tiefe) verdeckt
  // die Slab-Mitte; sichtbar bleibt der Rand um die Silhouette.
  vec3 rq = (iBox + o) - cameraPosition;
  float dc = length(iBox - cameraPosition);
  float lq = max(length(rq), 1e-5);
  vec3 world = cameraPosition + rq * (dc / lq);
  vOff = world - iBox;
  vWorld = world;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;

const MOON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;     // LINEAR (pow 2.2 — Encoding-Vertrag s. Datei-Kopf)
uniform vec3 uMoonDir;   // normiert, Welt (Richtung ZUM Mond)
uniform float uIntensity;
uniform float uEdge;
uniform float uTopBias;
uniform vec3 uCamPos;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uBand;     // Kanten-Falloff (m, „nur Kante, kein Fill" — K7)
varying vec3 vOff;
varying vec3 vHalf;
varying vec3 vWorld;
void main() {
  float len = length(vOff);
  if (len < 1e-5) discard;
  vec3 n = vOff / len;
  // Spaltbild zu moonRimEdgeWeight(): Schattseite (dot ≤ 0) exakt 0 —
  // „Monster kommen aus der Dunkelheit", nur der Lichtrand tönt kühl.
  float d = dot(n, uMoonDir);
  d += uTopBias * max(0.0, n.y);
  float w = d <= 0.0 ? 0.0 : min(1.0, d / uEdge);
  // Kanten-Falloff (K7, Spaltbild zu moonRimBandWeight): Gewicht fällt von
  // der Slab-Grenze (stützender Radius entlang n) um uBand nach Innen auf 0 —
  // der Slab leuchtet nur als KANTE, nicht als AABB-Fläche (art-director
  // Note-2-Befund: „Glasscheiben" an dünnen/ruunden Requisiten).
  {
    vec3 k = n / max(vHalf, vec3(1e-5));
    float rB = inversesqrt(max(dot(k, k), 1e-12));
    w *= clamp((len - (rB - uBand)) / uBand, 0.0, 1.0);
  }
  // Spaltbild zu moonRimDistanceFade(): Nahband voll, Fernband 0.
  float dist = length(vWorld - uCamPos);
  float fade = uFadeFar - uFadeNear < 1e-5
    ? (dist <= uFadeNear ? 1.0 : 0.0)
    : clamp((uFadeFar - dist) / (uFadeFar - uFadeNear), 0.0, 1.0);
  vec3 o = min(uColor * (w * fade * uIntensity), vec3(1.0));
  if (o.r + o.g + o.b < 0.003) discard; // unsichtbar → kein Blending-Beitrag
  gl_FragColor = vec4(o, 1.0);          // AdditiveBlending: Beitrag = o
}
`;

/**
 * Mond-Rim-Ebene: instanzierte Silhouetten-Slabs (Achsen-Box-Proxy) mit
 * richtungsabhängigem, kühlem Kanten-Gewicht. Siehe Sektions-Kommentar oben.
 * Instanzen werden VOM AUFRUFER befüllt (`box`/`boxSize` schreiben, dann
 * `instanceCount` setzen und `update(camera)` je Frame rufen) — die Bindung an
 * props.ts/billboards.ts bleibt so vollständig in deren Hand (Claims).
 */
export class MoonRimLayer {
  readonly group = new THREE.Group();
  readonly metrics: MoonRimMetrics = { instances: 0 };

  /** Kapazität (Instanzen). */
  readonly capacity: number;
  /** Instanz-Daten direkt schreibbar: [cx,cy,cz] je Instanz (m, Welt). */
  readonly box: Float32Array;
  /** Instanz-Daten direkt schreibbar: [sx,sy,sz] je Instanz (m, VOLLE Ausdehnung). */
  readonly boxSize: Float32Array;

  /** Sweepbare Parameter (Uniforms, kein Recompile). */
  params: MoonRimParams;

  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mesh: THREE.Mesh;
  private readonly boxAttr: THREE.InstancedBufferAttribute;
  private readonly sizeAttr: THREE.InstancedBufferAttribute;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private count = 0;
  /**
   * Dirty-Flag (Lane m11-render3d-mond-rim-bind K4, Kontrolleur-Nit der
   * Modul-Lane): boxAttr/sizeAttr.needsUpdate nur noch bei tatsächlicher
   * Instanz-Änderung setzen — vorher wurde je Frame ~6 KB Upload gefahren,
   * auch ohne jede Änderung. writeInstance/instanceCount-Setter markieren;
   * DIREkte Roh-Schreibvorgänge in `rim.box`/`rim.boxSize` müssen
   * `markInstancesDirty()` rufen (Vertrag, im Bindungs-Test gepinnt).
   */
  private instancesDirty = true;

  // Hot-Path-Temporaries (Konstruktor, kein Frame-Alloc)
  private readonly camPos = new THREE.Vector3();

  constructor(scene: THREE.Object3D, options: MoonRimOptions = {}) {
    this.capacity = Math.max(1, options.capacity ?? MOON_RIM_CAPACITY);
    const cap = this.capacity;
    this.box = new Float32Array(cap * 3);
    this.boxSize = new Float32Array(cap * 3);

    const dir = moonRimNormalize(options.dir ?? MOON_RIM_DIR_SOURCE);
    const color = palTripleLinear(options.color ?? MOON_RIM_COLOR);
    const fade = options.distanceFade ?? { near: MOON_RIM_DISTANCE_NEAR, far: MOON_RIM_DISTANCE_FAR };
    this.params = {
      intensity: options.intensity ?? MOON_RIM_INTENSITY,
      gain: options.gain ?? MOON_RIM_GAIN,
      edge: options.edge ?? MOON_RIM_EDGE,
      topBias: options.topBias ?? MOON_RIM_TOP_BIAS,
    };

    this.uniforms = {
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) },
      uMoonDir: { value: new THREE.Vector3(dir[0], dir[1], dir[2]) },
      uIntensity: { value: this.params.intensity },
      uEdge: { value: this.params.edge },
      uTopBias: { value: this.params.topBias },
      uGain: { value: this.params.gain },
      uBand: { value: options.band ?? MOON_RIM_EDGE_BAND_M },
      uCamPos: { value: this.camPos },
      uFadeNear: { value: fade.near },
      uFadeFar: { value: fade.far },
    };

    this.geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.BoxGeometry(1, 1, 1);
    this.geo.index = base.index;
    this.geo.setAttribute("position", base.getAttribute("position"));
    this.boxAttr = new THREE.InstancedBufferAttribute(this.box, 3);
    this.sizeAttr = new THREE.InstancedBufferAttribute(this.boxSize, 3);
    this.geo.setAttribute("iBox", this.boxAttr);
    this.geo.setAttribute("iBoxSize", this.sizeAttr);
    this.geo.instanceCount = 0;
    // index/position sind dieselben Attribute wie in `base` — base.dispose()
    // löscht deren GL-Buffer, three legt sie lazy neu an (Muster fx.ts/details.ts
    // und EliteRimLayer oben).
    base.dispose();

    const mat = new THREE.ShaderMaterial({
      vertexShader: MOON_VERT,
      fragmentShader: MOON_FRAG,
      uniforms: this.uniforms,
      transparent: false, // Additiv: Beitrag = Fragment-Farbe (kein Alpha-Blend)
      blending: THREE.AdditiveBlending,
      depthWrite: false, // Slab schreibt keine Tiefe (liegt auf Zentrumstiefe)
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    // VOR den Requisiten/Billboards im Order-Sinn; die opaken Meshes (Tiefe
    // schreibend) verdecken die Slab-Mitte unabhängig von der Draw-Reihenfolge.
    this.mesh.renderOrder = 1.45;
    if (options.visual !== false) this.group.add(this.mesh);
    scene.add(this.group);
  }

  /** Aktive Instanz-Zahl (auf Kapazität geklemmt). */
  get instanceCount(): number {
    return this.count;
  }
  set instanceCount(n: number) {
    const next = Math.max(0, Math.min(n, this.capacity));
    if (next !== this.count) this.instancesDirty = true;
    this.count = next;
    this.geo.instanceCount = this.count;
  }

  /**
   * Nach direkten Roh-Schreibvorgängen in `rim.box`/`rim.boxSize` rufen —
   * erst dann lädt das nächste `update()` die Instanz-Buffer neu hoch.
   */
  markInstancesDirty(): void {
    this.instancesDirty = true;
  }

  /**
   * Bequemer Instanz-Writer (kein Hot-Path — Befüllung passiert je Bindung
   * einmal pro Frame-Update der Quelle): Zentrum + VOLLE Ausdehnung in Metern.
   */
  writeInstance(i: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    if (i < 0 || i >= this.capacity) return;
    const o = i * 3;
    this.box[o] = cx; this.box[o + 1] = cy; this.box[o + 2] = cz;
    this.boxSize[o] = sx; this.boxSize[o + 1] = sy; this.boxSize[o + 2] = sz;
    this.instancesDirty = true;
  }

  /**
   * Ein Frame: Uniforms aus den Parametern + Kamera schreiben (allokationsfrei).
   * Ohne Kamera (Test-Pfad): Kameraposition Ursprung.
   */
  update(camera?: THREE.Camera): void {
    const p = this.params;
    this.uniforms.uIntensity.value = p.intensity;
    this.uniforms.uEdge.value = p.edge;
    this.uniforms.uTopBias.value = p.topBias;
    this.uniforms.uGain.value = p.gain;
    if (camera) {
      // Kameraposition für die Distanz-Gewichtung (Slab-Projektion nutzt das
      // eingebaute cameraPosition-Uniform im Vertex-Shader).
      this.camPos.setFromMatrixPosition(camera.matrixWorld);
    } else {
      this.camPos.set(0, 0, 0);
    }
    // Dirty-Flag (K4): Instanz-Buffer (~6 KB) nur bei tatsächlicher Änderung
    // neu hochladen — Uniforms/Kamera bleiben je Frame.
    if (this.instancesDirty) {
      this.boxAttr.needsUpdate = true;
      this.sizeAttr.needsUpdate = true;
      this.instancesDirty = false;
    }
    this.metrics.instances = this.count;
  }
}

/**
 * Fabrik (API der Folge-Bindungen): `const rim = createMoonRim(scene, {...})`
 * — Instanzen befüllen (`writeInstance`/`box`/`boxSize`, `instanceCount`),
 * dann `rim.update(camera)` im Frame. Richtung fix einstellbar (Default
 * „oben links“ = lights.ts-MOON_DIR), kühle Tönung (Default #a8bfff),
 * Intensitäts-Regler (`params.intensity`), optionale Distanz-/Lichtrand-
 * Gewichtung (`distanceFade`/`topBias`).
 */
export function createMoonRim(scene: THREE.Object3D, options: MoonRimOptions = {}): MoonRimLayer {
  return new MoonRimLayer(scene, options);
}

/* ========================================================================== */
/* Mond-Rim SILHOUETTEN-Modus (K7/#21217, Inverted-Hull)                      */
/*                                                                            */
/* BEFUND (Probe-Läufe 4–6 + art-director Note 2): der Achsen-Box-Proxy       */
/* (auch als Y-Slab-Dekomposition) kann die Silhouette runder/dünner          */
/* Requisiten nicht umarmen — zwischen Boxkante und Silhouette bleibt eine    */
/* kühle FLÄCHE („blaue Glasscheiben“).                                       */
/*                                                                            */
/*Dieser Layer zeichnet stattdessen die ECHTEN Requisiten-Dreiecke (Muster    */
/* Elite-Rim Sil-Modus): dieselbe Geometrie, dieselbe instanceMatrix, im      */
/* Vertex-Shader um MOON_RIM_SIL_BAND_M entlang der Vertex-Normale verschoben,*/
/* BackSide gerendert. Die opake Requisit verdeckt den Hull-Innenraum;        */
/* sichtbar bleibt NUR die Bande an der echten Silhouette (klassischer        */
/* Toon-Outline-Inverted-Hull) — „nur Kante, kein Fill“ by construction.      */
/* Die Bande ist dadurch größen-/distanzunabhängig exakt uBandMeter breit.    */
/* Richtungs-Gewicht über die WELT-Normale des Fragments (nicht über den      */
/* Offset vom Zentrum): nur mondseitige Silhouetten-Kanten tönen kühl.        */
/* Kein Hot-Path-Alloc: Instanz-Matrix wird als Attribut-REFERENZ geteilt.    */
/* ========================================================================== */

/** Sil-Bande (m, K7-Kennzahl): Verschiebung entlang der Vertex-Normale —
 * 2–4 px harte Kante + Falloff ≤ 4 px @1x ≈ 0.035 m @ 14 m (FOV 25°, 720 p). */
export const MOON_RIM_SIL_BAND_M = 0.035;

/** Welt-räumlicher Tiefen-Bias (m, K7-Abnahme Runde 2/3): Hull wird um diese
 * Distanz nach hinten geschoben — vertiefte/gekippte Prop-Parts (Laterne:
 * Glas-Paneel, Lamellen, Fuß) verdecken Hull-Übergriffe, die Silhouetten-Kante
 * gegen den fernem Hintergrund bleibt. Muss GRÖSSER als der worst-case
 * along-view-Excursion des Hulls sein (Bande/cos θ an streifenden Flächen,
 * 0.035/cos ≈ bis 0.18 m — Runde 3: 0.06 m war zu klein, Laterne unverändert)
 * und KLEINER als typische Hintergrund-Abstände an der Silhouetten-Kante
 * (Boden hinter dem Fuß ≈ meterweit) → 0.5 m (Runde 3: 0.25 m ließ Rest-
 * Flecken am Sockel — Hull-Excursion an gekippten Sockelflächen ist größer). */
export const MOON_RIM_SIL_BIAS_M = 0.5;

/** NDC-Bias je w aus dem Welt-Raum-Bias (m) und Kamera-Bereich —
 * clip.z/w ∈ [-1,1] über [near,far] → Δz_clip = biasM·2/(far−near)·w. */
export function moonRimSilBiasNdc(biasM: number, near = 0.5, far = 300): number {
  const span = Math.max(far - near, 1e-6);
  return (2 * biasM) / span;
}

/** Sockel-Ausblendung (m, K7-Abnahme Runde 2/3 — art-director „Blobs am Fuß“):
 * Hull-Beitrag blendet von der eigenen Sockel-Grundlinie (Instanz-Translation-y,
 * terrainunabhängig) über diese Strecke auf 0 — abgelöste Hull-Flecken am
 * Bodenkontakt verschwinden, die Kante bleibt an den Seiten vollständig.
 * 0.12 m (Runde 3): die Rest-Flecken sind Hull-Bänder KNAPP ÜBER der Sockel-
 * linie (untere Kanten des Sockels), nicht darunter → Fade muss höher reichen.
 * Mond-Rim ist ein Top-Light-Effekt — Rim am Bodenkontakt darf ausklingen. */
export const MOON_RIM_SIL_GROUND_FADE_M = 0.12;

/* --- Nahband-Dämpfung (Lane m11-render3d-props-rim-fix, K2) ---------------- */
/**
 * BEFUND (Vorlane m11-render3d-props-rim-nahband, K1): der helle blass-cyane
 * Rim-Strich im Nahband besteht zu 100 % aus diesem Sil-Rim (Mesh-Albedo
 * 0 %). Der Bake-Pfad hat EIN gemergtes Sil-Mesh mit EINEM ShaderMaterial
 * (`propsGltf.ts` attachStatic) — eine Typ-Tabelle könnte nur über ein
 * gebackenes Vertex-Attribut adressieren und würde denselben Rezepttyp auch
 * im Fernband dämpfen (Fernband-Gate ±10 % wäre für Holz-Props verletzt).
 * Der Befund ist eine SCREEN-Distanz-Eigenschaft („Nahband"), keine
 * Rezept-Eigenschaft. Deshalb dämpft der Shader den Rim distanzbandweise:
 * voll im Nahband bis FULL, Rampe auf exakt 1.0 bis END — Fragmente jenseits
 * von END sind bitgleich zum Vorher-Stand (Der Shader rechnet mit der
 * FRAGMENT-Distanz; eine Instanz, deren Zentrum im Grenzband 24–29 m liegt,
 * kann an ihrer kamera-nahen Silhouette noch in die Rampe fallen — G3 misst
 * deshalb die Fernband-POSE, nicht nur den Instanz-Ursprung).
 *
 * Werte: 0.18 bei ≤24 m (der gemessene Strich liegt bei 6–24 m), Rampe
 * 24→27 m; Fragmente ≥27 m behalten Faktor 1.0 (Fernband-Gate).
 */
export const MOON_RIM_SIL_NEAR_GAIN = 0.18;
export const MOON_RIM_SIL_NEAR_FULL_M = 24;
export const MOON_RIM_SIL_NEAR_END_M = 27;

/**
 * Rein + deterministisch: Nahband-Faktor des Sil-Rims — SPALTBILD des
 * Shader-Terms `mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist))`.
 * `distM` = Kameraabstand des Fragments (m). Bis `fullM` gilt `gain`,
 * zwischen `fullM` und `endM` weich (smoothstep), ab `endM` exakt 1.0.
 */
export function moonRimSilNearGain(
  distM: number,
  gain: number = MOON_RIM_SIL_NEAR_GAIN,
  fullM: number = MOON_RIM_SIL_NEAR_FULL_M,
  endM: number = MOON_RIM_SIL_NEAR_END_M,
): number {
  const g = Math.min(Math.max(gain, 0), 1);
  if (!(endM > fullM)) return distM <= fullM ? g : 1;
  const t = Math.min(Math.max((distM - fullM) / (endM - fullM), 0), 1);
  const s = t * t * (3 - 2 * t);
  return g + (1 - g) * s;
}

const MOON_SIL_VERT = /* glsl */ `
uniform float uBand;
uniform float uDepthBias; // NDC-Tiefen-Bias je w (welt-räumlich: uBiasM·2/(far−near))
varying vec3 vNormalW;
varying vec3 vWorldW;
varying float vBaseY; // Sockel-Grundlinie der Instanz (Translation-y der Instanz-Matrix)
// Lane m11-render3d-propsgltf-instancing K2: STATISCHER Backe-Pfad (attachStatic)
// — alle Requisiten-Instanzen sind mit ihrer Instanz-Matrix in die Geometrie
// gebacken (modelMatrix = Identität), die Sockel-Grundlinie steckt je Vertex in
// aBaseY. Semantik identisch zum Instanced-Pfad (im[3].y je Instanz).
#ifdef USE_INSTANCING
  // Instanced-Pfad (attach): Instanz-Matrix trägt die komplette Transformation.
#else
  attribute float aBaseY;
#endif
void main() {
#ifdef USE_INSTANCING
  mat4 im = modelMatrix * instanceMatrix;
  float baseY = im[3].y;
#else
  mat4 im = modelMatrix;
  float baseY = aBaseY;
#endif
  // Welt-Position der Requisit-Instanz (modelMatrix ist Identität — die
  // Instanz-Matrix trägt die komplette Transformation), dann Verschiebung
  // entlang der WELT-Normale (uniforme Skalierung → normalize genügt).
  vec3 wp = (im * vec4(position, 1.0)).xyz;
  vec3 n = normalize(mat3(im) * normal);
  vNormalW = n;
  vWorldW = wp + n * uBand;
  vBaseY = baseY;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldW, 1.0);
  // K7-Abnahme Runde 2 (art-director Note 3): Hull-Nachbar-Parts schwingen an
  // vertieften Part-Grenzen (Laterne: Glas-Paneel, Lamellen, Fuß) VOR die
  // dortige Prop-Oberfläche — polygonOffset ist gegen ein geometrisches Delta
  // (~Bandbreite) zu schwach. Der Bias schiebt das GESAMTE Hull welt-räumlich
  // um uBiasM nach hinten: Prop-Pixel innerhalb uBiasM vor dem Hull verdecken
  // es (Gewünschte Occlusion), die echte Silhouetten-Kante liegt gegen den
  // FERNEN Hintergrund und bleibt unberührt.
  gl_Position.z += uDepthBias * gl_Position.w;
}
`;

const MOON_SIL_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;     // LINEAR (pow 2.2 — Encoding-Vertrag s. Datei-Kopf)
uniform vec3 uMoonDir;   // normiert, Welt (Richtung ZUM Mond)
uniform float uIntensity;
uniform float uEdge;
uniform float uTopBias;
uniform vec3 uCamPos;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uGroundFade; // Ausblend-Strecke über der Sockel-Grundlinie (m)
uniform float uNearGain;   // Nahband-Faktor (Lane props-rim-fix)
uniform float uNearFull;   // bis hier voll gedämpft (m)
uniform float uNearEnd;    // ab hier Faktor 1.0 (m)
varying vec3 vNormalW;
varying vec3 vWorldW;
varying float vBaseY;
void main() {
  // Spaltbild zu moonRimEdgeWeight(): Schattseite (dot ≤ 0) exakt 0.
  vec3 n = normalize(vNormalW);
  float d = dot(n, uMoonDir);
  d += uTopBias * max(0.0, n.y);
  float w = d <= 0.0 ? 0.0 : min(1.0, d / uEdge);
  // Spaltbild zu moonRimDistanceFade(): Nahband voll, Fernband 0.
  float dist = length(vWorldW - uCamPos);
  float fade = uFadeFar - uFadeNear < 1e-5
    ? (dist <= uFadeNear ? 1.0 : 0.0)
    : clamp((uFadeFar - dist) / (uFadeFar - uFadeNear), 0.0, 1.0);
  // K7-Abnahme Runde 2 (art-director: „Blobs am Fuß“): Hull-Fragmente UNTER
  // der eigenen Sockel-Grundlinie (Bodenkontakt, Terrain unabhängig via
  // Instanz-Matrix) blenden aus — dort ist die Kante physikalisch bedeutungs-
  // los und der Hull ragt als abgelöste Flecken unter den Sockel.
  fade *= clamp((vWorldW.y - vBaseY) / max(uGroundFade, 1e-5), 0.0, 1.0);
  // Lane m11-render3d-props-rim-fix K2: Nahband dämpfen, Fernband exakt 1.0
  // (Spaltbild zu moonRimSilNearGain()). Der helle Strich im Nahband war zu
  // 100 % dieser Rim; jenseits uNearEnd bleibt der Rim bitgleich.
  fade *= mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist));
  vec3 o = min(uColor * (w * fade * uIntensity), vec3(1.0));
  if (o.r + o.g + o.b < 0.003) discard; // unsichtbar → kein Blending-Beitrag
  gl_FragColor = vec4(o, 1.0);          // AdditiveBlending: Beitrag = o
}
`;

/** Parameter des Sil-Layers (sweepbar, kein Recompile). */
export interface MoonRimSilParams {
  intensity: number;
  edge: number;
  topBias: number;
}

/** Telemetrie (Probe/Tests). */
export interface MoonRimSilMetrics {
  /** Angehängte Requisiten-InstancedMeshes. */
  meshes: number;
  /** Summe der Instanzen (Rim folgt 1:1 den Requisiten-Instanzen). */
  instances: number;
}

/** Optionen von `createMoonRimSil` (Defaults = Modul-Konstanten). */
export interface MoonRimSilOptions {
  dir?: readonly [number, number, number];
  color?: number;
  intensity?: number;
  /** Bande (m, Verschiebung entlang der Normale). DEFAULT: MOON_RIM_SIL_BAND_M. */
  band?: number;
  edge?: number;
  topBias?: number;
  distanceFade?: { near: number; far: number } | null;
  /** Nahband-Faktor (Lane props-rim-fix). DEFAULT: MOON_RIM_SIL_NEAR_GAIN. */
  nearGain?: number;
  /** Bis zu diesem Kameraabstand voll gedämpft (m). DEFAULT: 24. */
  nearFullM?: number;
  /** Ab diesem Kameraabstand Faktor 1.0 (Fernband erhalten). DEFAULT: 27. */
  nearEndM?: number;
}

/**
 * Mond-Rim SILHOUETTEN-Ebene (K7): an `attach(mesh)` übergebene
 * Requisiten-InstancedMeshes bekommen einen Rim-Zwilling (GLEICHE Geometrie +
 * GLEICHE instanceMatrix-Attribut-Referenz — kein Doppel-Upload, kein
 * Hot-Path-Alloc), der als BackSide-Inverted-Hull die kühle Silhouetten-Kante
 * zeichnet. Siehe Sektions-Kommentar oben.
 */
export class MoonRimSilLayer {
  readonly group = new THREE.Group();
  readonly metrics: MoonRimSilMetrics = { meshes: 0, instances: 0 };

  /** Sweepbare Parameter (Uniforms, kein Recompile). */
  params: MoonRimSilParams;

  readonly material: THREE.ShaderMaterial;
  private readonly meshes: THREE.Mesh[] = [];

  // Hot-Path-Temporaries (Konstruktor, kein Frame-Alloc)
  private readonly camPos = new THREE.Vector3();

  constructor(scene: THREE.Object3D, options: MoonRimSilOptions = {}) {
    const dir = moonRimNormalize(options.dir ?? MOON_RIM_DIR_SOURCE);
    const color = palTripleLinear(options.color ?? MOON_RIM_COLOR);
    const fade = options.distanceFade ?? { near: MOON_RIM_DISTANCE_NEAR, far: MOON_RIM_DISTANCE_FAR };
    this.params = {
      intensity: options.intensity ?? MOON_RIM_INTENSITY,
      edge: options.edge ?? MOON_RIM_EDGE,
      topBias: options.topBias ?? MOON_RIM_TOP_BIAS,
    };
    const uniforms: Record<string, THREE.IUniform> = {
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) },
      uMoonDir: { value: new THREE.Vector3(dir[0], dir[1], dir[2]) },
      uIntensity: { value: this.params.intensity },
      uEdge: { value: this.params.edge },
      uTopBias: { value: this.params.topBias },
      uBand: { value: options.band ?? MOON_RIM_SIL_BAND_M },
      uCamPos: { value: this.camPos },
      uFadeNear: { value: fade.near },
      uFadeFar: { value: fade.far },
      // Welt-räumlicher Tiefen-Bias (K7-Abnahme Runde 2): NDC-Bias je w —
      // update(camera) setzt ihn aus dem echten near/far der Kamera.
      uDepthBias: { value: moonRimSilBiasNdc(MOON_RIM_SIL_BIAS_M) },
      // Sockel-Ausblendung (K7-Abnahme Runde 2: „Blobs am Fuß“).
      uGroundFade: { value: MOON_RIM_SIL_GROUND_FADE_M },
      // Nahband-Dämpfung (m11-render3d-props-rim-fix K2). Klemmung hier, weil
      // GLSL smoothstep bei edge0 >= edge1 UNDEFINIERT ist; das JS-Spaltbild
      // fängt denselben Fall als harte Stufe ab (reviewer S1).
      uNearGain: { value: Math.min(Math.max(options.nearGain ?? MOON_RIM_SIL_NEAR_GAIN, 0), 1) },
      uNearFull: { value: options.nearFullM ?? MOON_RIM_SIL_NEAR_FULL_M },
      uNearEnd: {
        value: Math.max(
          options.nearEndM ?? MOON_RIM_SIL_NEAR_END_M,
          (options.nearFullM ?? MOON_RIM_SIL_NEAR_FULL_M) + 1e-3,
        ),
      },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: MOON_SIL_VERT,
      fragmentShader: MOON_SIL_FRAG,
      uniforms,
      transparent: false, // Additiv: Beitrag = Fragment-Farbe (kein Alpha-Blend)
      blending: THREE.AdditiveBlending,
      depthWrite: false, // Bande schreibt keine Tiefe
      depthTest: true,
      side: THREE.BackSide, // Inverted-Hull: nur RÜCKSEITEN des expandierten Hulls
    });
    scene.add(this.group);
  }

  /**
   * Hängt einen Rim-Zwilling an ein Requisiten-InstancedMesh (Build-Zeit):
   * gleiche Geometrie, GLEICHE instanceMatrix-Referenz (Änderungen an den
   * Requisit-Instanzen wirken automatisch — Requisiten stehen fix, K1).
   */
  attach(mesh: THREE.InstancedMesh): void {
    const rim = new THREE.InstancedMesh(mesh.geometry, this.material, mesh.count);
    rim.instanceMatrix = mesh.instanceMatrix;
    rim.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie
    // NACH den Requisiten (renderOrder 0, Tiefe schreibend) — die opake
    // Fläche muss die Hull-Innenseiten verdecken (Depth-Test), bevor der
    // Rim zeichnet. VOR den Billboards (2).
    rim.renderOrder = 1.5;
    this.group.add(rim);
    this.meshes.push(rim);
    this.metrics.meshes = this.meshes.length;
    this.metrics.instances += mesh.count;
  }

  /**
   * STATISCHER Backe-Pfad (Lane m11-render3d-propsgltf-instancing K2): ALLE
   * Requisiten-Instanzen sind mit ihrer Instanz-Matrix in EINE Geometrie
   * gebacken (Position/Normal welt-räumlich, Sockel-Grundlinie je Vertex in
   * `aBaseY`) — EIN Draw statt einem je Requisit-Mesh. Rendering identisch zum
   * `attach`-Pfad (gleiche Uniforms, gleiche Verschiebung entlang der Welt-
   * normale, gleiche Sockel-Ausblendung über aBaseY = instanz-Translation y).
   * `attach` bleibt unverändert (Instanced-Pfad für Pilz/Fallback).
   */
  attachStatic(geometry: THREE.BufferGeometry, instances = 0): THREE.Mesh {
    const rim = new THREE.Mesh(geometry, this.material);
    rim.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie
    // NACH den Requisiten (renderOrder 1.5) — identisch zu attach().
    rim.renderOrder = 1.5;
    rim.name = "moonRimSilStatic";
    this.group.add(rim);
    this.meshes.push(rim);
    this.metrics.meshes = this.meshes.length;
    this.metrics.instances += instances;
    return rim;
  }

  /**
   * Ein Frame: Uniforms aus den Parametern + Kamera schreiben (allokationsfrei).
   * Ohne Kamera (Test-Pfad): Kameraposition Ursprung, Bias aus Default-Bereich
   * (0.5–300 m). Mit Kamera: Tiefen-Bias aus dem ECHTEN near/far.
   */
  update(camera?: THREE.Camera): void {
    const p = this.params;
    this.material.uniforms.uIntensity.value = p.intensity;
    this.material.uniforms.uEdge.value = p.edge;
    this.material.uniforms.uTopBias.value = p.topBias;
    if (camera) {
      this.camPos.setFromMatrixPosition(camera.matrixWorld);
      const near = (camera as THREE.PerspectiveCamera).near;
      const far = (camera as THREE.PerspectiveCamera).far;
      if (typeof near === "number" && typeof far === "number" && far > near) {
        this.material.uniforms.uDepthBias.value = moonRimSilBiasNdc(MOON_RIM_SIL_BIAS_M, near, far);
      }
    } else {
      this.camPos.set(0, 0, 0);
    }
  }
}

/** Fabrik (K7): `const rim = createMoonRimSil(scene, {...})`, dann
 * `rim.attach(propMesh)` je Requisiten-InstancedMesh und `rim.update(camera)`
 * im Frame (NACH dem Kamera-Update — Muster `updateMoonRim`). */
export function createMoonRimSil(scene: THREE.Object3D, options: MoonRimSilOptions = {}): MoonRimSilLayer {
  return new MoonRimSilLayer(scene, options);
}
