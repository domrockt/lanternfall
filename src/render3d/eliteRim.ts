/**
 * Elite-Rim-/Glow-Markierung für den HD-2D-Renderer (Lane m11-render3d-elite-rim-3d).
 *
 * PROBLEM (Abnahme A10, art-director): im Chaos (Minute-25-Dichte) verschwimmen
 * einzelne Gegnertypen; Elites sind im 3D-Proto nicht als gefährlich markiert.
 * Der 2D-Pfad (m10-elite-rim, gemergt) markiert Elites mit Amber-Rim (PAL 20).
 * Diese Ebene überträgt das Muster auf den 3D-Proto: JEDE lebende Elite-Instanz
 * bekommt einen dezenten kamera-zugewandten Additive-Glow, dessen Mitte vom
 * Gegner-Billboard überdeckt wird (Billboards zeichnen mit renderOrder 2 und
 * schreiben Tiefe; diese Ebene liegt mit renderOrder 1.5 DARUNTER und schreibt
 * KEINE Tiefe) — sichtbar bleibt nur der Rand um die Silhouette: Rim-Look,
 * Silhouette bleibt lesbar.
 *
 * DATENQUELLE (K1-Befund): die SoA-Flags des S1-Kerns über `EnemyCoreArrays`
 * (src/sim/view.ts, typstark an `EnemySoA` gebunden) — `isEliteSlot` liest
 * `flags[i] & (alive | elite)`. BEWUSST NICHT der SimEventRing: der wird von
 * der FxLayer drainiert (Drain-Vertrag leert den Ring); ein zweiter Consumer
 * am selben Ring wäre eine Rennbedingung.
 *
 * FARBTON/TTL-VERTRAG (K5 getestet):
 * - Farbe = `PAL[PAL.amber]` (0xffb84d, PAL 20) — EXAKT die 2D-Elite-Akzent-
 *   farbe, keine neue Farbe (Palettenregel).
 * - Fade-In `ELITE_RIM_FADE_IN_S` (0.12 s) beim Spawn, konstant solange die
 *   Elite lebt, Fade-Out über `ELITE_RIM_TTL_S` (0.30 s) nach Elite-Tod
 *   (TTL-Vertrag: danach ist der Slot FREI — keine Leichen-Instanzen, K4).
 * - Alpha je Slot = `eliteRimFadeIn(age) · eliteRimFadeOut(remaining)` — reine
 *   Funktionen, deterministisch (fixer Seed + feste dt-Folge → bitgleiche
 *   Markierung, K4).
 *
 * KEINE ALLOKATION IM HOT PATH (Android-Regel): alle Slot-Arrays und
 * Instanz-Attribute sind im Konstruktor vorallokiert (Muster src/sim/events.ts
 * und src/render3d/fx.ts); `update` liest/schreibt nur. Bei 0 markierten
 * Elites ist die Instanz-Zahl 0 → kein Draw-Call.
 *
 * ANSCHLUSS (Folge-Karte, NICHT Teil dieser Lane): main.ts instanziiert nach
 * dem BillboardLayer `new EliteRimLayer(scene, source.simView.enemies)` und
 * ruft `rim.update(dt, camera)` im Frame. Diese Lane fasst main.ts NICHT an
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
import { heightNearest } from "./worldfield";

/** Elite-Akzentfarbe = PAL 20 amber (SSOT Palette, identisch zum 2D-Pfad m10-elite-rim). */
export const ELITE_RIM_COLOR = PAL[C.amber];

/** Instanz-Kapazität (ein Slot je SoA-Slot — Pool-Deckel, wie BillboardLayer). */
export const ELITE_RIM_CAPACITY = ENEMY_SOA_CAPACITY;

/** Fade-In beim Elite-Spawn (s) — kurz, aber ohne Aufblenden (Near-White-Hebel). */
export const ELITE_RIM_FADE_IN_S = 0.12;
/** Fade-Out nach Elite-Tod (s) — TTL-Vertrag, danach Slot frei (keine Leichen). */
export const ELITE_RIM_TTL_S = 0.3;

/**
 * Glow-Quad-Größe relativ zur Gegner-Welthöhe (1 = exakt Sprite-Quadrat).
 * 1.6 → der Rand um die Silhouette ist sichtbar, die Mitte überdeckt das Sprite.
 */
export const ELITE_RIM_SIZE_GAIN = 1.6;
/** Glow-Mittelpunkt relativ zur Gegner-Welthöhe über dem Boden. */
export const ELITE_RIM_LIFT = 0.5;
/** Basisintensität des Glows (Near-White-Hebel, Korridor K3: dezent). */
export const ELITE_RIM_INTENSITY = 0.55;

/**
 * Welt-Höhe je Render-Typ (Index = Render-`type`, Atlas-Reihe 0/1/2 — gleiche
 * Fallback-Reihenfolge wie `MOCK_TYPE_HEIGHT` in billboards.ts). Der Aufrufer
 * kann `heightForType` übersteuern (Bind-Pfad: defIndex → Atlas-Reihe), der
 * DEFAULT deckt die Render-Sicht-Typen 0..2 ab.
 */
export const ELITE_RIM_TYPE_HEIGHT = [0.75, 1.1, 1.7] as const;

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

/* --- Shader: ein kamera-zugewandter Additive-Glow je Elite (1 Draw-Call) --- */

const RIM_VERT = /* glsl */ `
attribute vec4 iPos;   // x, Fuss-Y, z, Kantenlaenge (m)
attribute float iFade; // Alpha (Farbton/TTL-Vertrag)
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uLift;    // (0, lift·size, 0) — Mittelpunkt-Offset je Instanz
varying vec2 vP;
varying float vFade;
void main() {
  vP = vec2(position.x, position.y) * 2.0; // -1..1 über das Quad
  vFade = iFade;
  vec3 p = iPos.xyz + uLift * iPos.w + uCamRight * position.x * iPos.w + uCamUp * position.y * iPos.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIM_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;   // Elite-Akzentfarbe (PAL 20 amber, normalisiert)
uniform float uIntensity;
varying vec2 vP;
varying float vFade;
void main() {
  float d = length(vP);            // 0 Mitte .. 1 Kante
  // RING-FALLOFF (K3-Korrektur aus Probe-Lauf 1): das Billboard ist opak und
  // zeichnet VOR dem transparenten Rim — die Glow-Mitte läge AUF dem Sprite
  // und würde die Silhouette überstrahlen (Probe: Elite-Zentrum Luma 3→236).
  // Deshalb: Band an der Kante (dort liegt die Silhouette), Mitte ≈ 0 →
  // sichtbar bleibt der Rand um die Silhouette = Rim-Look.
  float band = smoothstep(0.40, 0.68, d) * (1.0 - smoothstep(0.88, 0.99, d));
  vec3 c = uColor * (band * vFade * uIntensity);
  gl_FragColor = vec4(c, 1.0);     // AdditiveBlending: Beitrag = c
}
`;

/** 0xRRGGBB → normalisiertes Triple (Modul-Init, kein Hot-Path; Muster fx.ts). */
function palTriple(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export interface EliteRimLayerOptions {
  /**
   * Welt-Höhe (m) je Render-`type`-Index. DEFAULT: `ELITE_RIM_TYPE_HEIGHT`
   * (Atlas-Reihe 0/1/2). Bind-Pfad: der Aufrufer mappt defIndex → Atlas-Reihe.
   */
  heightForType?: (type: number) => number;
}

/**
 * Elite-Rim-Ebene: liest die SoA-Flags (nur LESEN) und hält je lebender Elite
 * einen Glow-Instanz-Slot. Siehe Datei-Kopf für Vertrag.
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

  private readonly core: EnemyCoreArrays;
  private readonly heightForType: (type: number) => number;

  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mesh: THREE.Mesh;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly fadeAttr: THREE.InstancedBufferAttribute;
  private readonly uniforms: Record<string, THREE.IUniform>;

  // Hot-Path-Temporaries (Konstruktor, kein Frame-Alloc)
  private readonly camRight = new THREE.Vector3(1, 0, 0);
  private readonly camUp = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, core: EnemyCoreArrays, options: EliteRimLayerOptions = {}) {
    this.core = core;
    this.heightForType = options.heightForType ?? ((t: number) =>
      ELITE_RIM_TYPE_HEIGHT[Math.min(Math.max(t, 0), ELITE_RIM_TYPE_HEIGHT.length - 1)]);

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
    this.geo.instanceCount = 0;
    // index/position/uv sind dieselben Attribute wie in `base` — base.dispose()
    // löscht deren GL-Buffer, three legt sie lazy neu an (Muster fx.ts/details.ts).
    base.dispose();

    const color = palTriple(ELITE_RIM_COLOR);
    this.uniforms = {
      uCamRight: { value: this.camRight },
      uCamUp: { value: this.camUp },
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) },
      uIntensity: { value: ELITE_RIM_INTENSITY },
      uLift: { value: new THREE.Vector3(0, ELITE_RIM_LIFT, 0) },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: RIM_VERT,
      fragmentShader: RIM_FRAG,
      uniforms: this.uniforms,
      // OPAKE Liste (transparent:false): three rendert die opake Liste NACH
      // renderOrder — das Rim (1.5) liegt damit VOR den alpha-getesteten
      // Billboards (renderOrder 2, Tiefe schreibend), die die Glow-Mitte
      // überdecken → sichtbar bleibt nur der Rand um die Silhouette (echter
      // Rim). Probe-Lauf 2 (transparent:true) zeichnete das Rim ÜBER das
      // Sprite (transparente Liste kommt zuletzt) und überstrahlte die Mitte.
      // AdditiveBlending + depthWrite:false funktionieren auch in der
      // opaken Liste (Blending ist reiner GL-State).
      transparent: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false, // Rim schreibt KEINE Tiefe
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    // UNTER den Billboards (renderOrder 2, Tiefe schreibend), ÜBER den
    // Kontakt-Schatten (renderOrder 1): Sprite überdeckt die Glow-Mitte.
    this.mesh.renderOrder = 1.5;
    this.group.add(this.mesh);
    scene.add(this.group);
  }

  /**
   * Ein Frame: Slot-Zustände aus den SoA-Flags ableiten, Alter/TTL fortschreiben
   * und Instanz-Attribute kompakt schreiben (Slot-Ordnung = SoA-Ordnung →
   * deterministisch). Allokationsfrei. `camera` optional (null → statische
   * Einheits-Achsen — Test-Pfad ohne WebGL).
   */
  update(dt: number, camera?: THREE.Camera): void {
    const core = this.core;
    const cap = ELITE_RIM_CAPACITY;
    const count = core.count < cap ? core.count : cap;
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
    const camRight = this.camRight;
    const camUp = this.camUp;
    if (camera) {
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    } else {
      camRight.set(1, 0, 0);
      camUp.set(0, 1, 0);
    }
    const pos = this.pos.array as Float32Array;
    const fadeArr = this.fadeAttr.array as Float32Array;
    let k = 0;
    for (let i = 0; i < count; i++) {
      const s = state[i];
      if (s !== SLOT_ACTIVE && s !== SLOT_FADING) continue;
      const wx = pxToM(x[i]);
      const wz = pxToM(y[i]);
      const h = this.heightForType(type[i]);
      const gy = heightNearest(wx, wz);
      const size = h * ELITE_RIM_SIZE_GAIN;
      const o = k * 4;
      pos[o] = wx;
      pos[o + 1] = gy;
      pos[o + 2] = wz;
      pos[o + 3] = size;
      fadeArr[k] = fade[i];
      k++;
    }
    this.geo.instanceCount = k;
    this.pos.needsUpdate = true;
    this.fadeAttr.needsUpdate = true;
    this.metrics.active = active;
    this.metrics.fading = fading;
    this.metrics.instances = k;
  }
}
