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
