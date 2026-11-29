/**
 * Instanzierte Billboard-Gegner für den HD-2D-Spike (K3, Leitfaden §6.3).
 *
 * - Instanz-Puffer/InstancedMesh in ENEMY_SOA_CAPACITY (1024, Fix K2):
 *   mesh.count wird pro Frame aus der Quelle gesetzt (`billboardInstanceCount`)
 *   — Quellen mit wachsender Gegnerzahl (?sim=bind) werden vollständig
 *   gerendert, keine toten/geparkten Instanzen im Draw.
 * - Alle sichtbaren Gegner in EINEM InstancedMesh (1 Draw Call), Alpha-Test
 *   statt Blending, Tiefe schreibend → Gegner verdecken sich korrekt.
 * - Aufrecht, Füße exakt auf Geländehöhe; Billboard dreht nur um die Hochachse
 *   (Spike: Kamera rotiert nie → statische 180°-Drehung reicht).
 * - 8 Richtungen vorbereitet (Instanz-Attribut aFacing, horizontal gespiegelt);
 *   echte 8-Direction-Sheets kommen aus der Asset-Schmiede.
 * - Kein Shadow-Map-Schatten für Billboards: weiche Kontakt-Ellipse (§6.3).
 * - Beleuchtung im Shader: Toon 3 Stufen aus Mond-Basis + Laterne-Distanz.
 */
import * as THREE from "three";
import { SimView } from "./mockSim";
import { heightNearest } from "./worldfield";
import { ENEMY_SOA_CAPACITY } from "../sim/state";
import { ENEMY_LIST } from "../data";
import {
  ATLAS_COLS,
  ATLAS_DIRS,
  AtlasClassInput,
  BillboardAtlas,
  buildBillboardAtlas,
  EnemyBakeRecipe,
  makeEnemyAtlas,
  makeShadowTexture,
} from "./sprites";

/**
 * Sim-Typ → Klasse: Index = defIndex = ENEMY_LIST-Order (die echte Sim
 * spiegelt `defIndex = ENEMY_LIST.indexOf(def)` in soa.type — simSource.ts;
 * Mock-Sim nutzt die Typen 0..2 = bog_rat/wisp/mudling). null → Mock-Fallback.
 *
 * Gebundene Klassen (diese Lane, K2+K3): ALLE 30 von ENEMY_LIST —
 * - Proc-Anim-Rezepte (Runtime-Bake, K3): alle 14 `-prop`-Rezepte (wolf,
 *   slime, crow, bog_rat, toad, spider, centipede, mudling = quadrupede/
 *   Blobs; wisp, horror = schweber; bomber, treant = sonderformen; bat,
 *   reaper_bat = flieger-w2). Anim-Kinds procWalkQuadruped/procFlyFlap/
 *   procSquashStretch (Alt-Spec) + procHover/procWalkStubby/procSwayStep
 *   (Group-Spec) — Semantik 1:1 aus den validierten m11-proc-anim-Probes.
 * - Humanoid-Sheets (Schmiede-8×8-Kontaktbögen → 512²-Blöcke): alle 16.
 * Fehlschlagender Einzel-Sheet → Mock-Fallback (Vertrag: kein Crash).
 */
/** Sim-Typ → Klasse (Export für K4-Test: deterministische Zuordnung SSOT). */
export const SHEET_CLASSES: { classId: string; heightM: number }[] = [
  // K2: Familien-Vertreter
  { classId: "ghoul", heightM: 1.1 },
  { classId: "cultist", heightM: 1.1 },
  { classId: "knight", heightM: 1.25 },
  { classId: "imp", heightM: 0.85 },
  // K3: restliche Humanoid-16-Klassen (gleicher Ableitungspfad)
  { classId: "skeleton", heightM: 1.1 },
  { classId: "bogzombie", heightM: 1.05 },
  { classId: "witchling", heightM: 0.9 },
  { classId: "scarecrow", heightM: 1.3 },
  { classId: "banshee", heightM: 1.2 },
  { classId: "golem", heightM: 1.6 },
  { classId: "harpy", heightM: 1.1 },
  { classId: "lich", heightM: 1.4 },
  { classId: "wraith", heightM: 1.2 },
  { classId: "gargoyle", heightM: 1.3 },
  { classId: "abom", heightM: 1.5 },
  { classId: "voidcaller", heightM: 1.35 },
];
const RECIPE_CLASS_IDS = [
  "wolf", "slime", "crow", // K3-Vorgänger (Atlas-Lane)
  "bog_rat", "toad", "spider", "centipede", "mudling", // quadrupede + Blobs
  "wisp", "horror", // schweber
  "bomber", "treant", // sonderformen
  "bat", "reaper_bat", // flieger-w2
];

/** Typ → Klasse (Index = defIndex): Export für K4-Test (Zuordnungs-SSOT). */
export const TYPE_CLASS_IDS: (string | null)[] = ENEMY_LIST.map((e) =>
  SHEET_CLASSES.some((s) => s.classId === e.id) || RECIPE_CLASS_IDS.includes(e.id)
    ? e.id
    : null,
);

/** Weltgröße der Mock-Billboards (Meter, Fallback wenn kein echter Atlas). */
const MOCK_TYPE_HEIGHT = [0.75, 1.1, 1.7]; // Ratte / Irrlicht / Moorleiche
const TYPE_ASPECT = 1.0; // Sprite-Zelle quadratisch

/**
 * Instanz-Kapazität der Billboard-Puffer (Fix K2, Reviewer-FAIL K1 aus
 * m11-render3d-sim-bind): Puffer/InstancedMesh werden NICHT mehr auf
 * `sim.count` zum Konstruktionszeitpunkt eingefroren, sondern in der vollen
 * SoA-Kapazität gebaut — Quellen mit wachsender Gegnerzahl (?sim=bind) können
 * dann pro Frame `mesh.count` hochsetzen.
 */
export const BILLBOARD_INSTANCE_CAPACITY = ENEMY_SOA_CAPACITY;

/**
 * Rein: Instanz-Zahl für den aktuellen Frame (Test K2). `enemyCount()` (lebende
 * Slots) gewinnt über `sim.count`; ohne enemyCount zählt `sim.count` (Mock-
 * Vertrag: count = lebende Gegner). Geclippt auf die Puffer-Kapazität.
 *
 * Voraussetzung an die Quelle: enemyCount() zählt KOMPAKTE lebende Slots
 * 0..n-1 (Schatten/Lücken werden sonst nicht gerendert — Hinweis an
 * sim-bind in der Lane-Doku K5).
 */
export function billboardInstanceCount(
  sim: { count: number; enemyCount?: () => number },
  capacity: number = BILLBOARD_INSTANCE_CAPACITY,
): number {
  return Math.min(sim.enemyCount?.() ?? sim.count, capacity);
}

/**
 * Echte Klassen je Sim-Typ (Index = defIndex, ENEMY_LIST-Order). Rezept-
 * Klassen sind ab Construction real; Humanoid-Sheets kommen asynchron
 * (fetch /v2/enemies/<id>/atlas.png) und binden beim Rebuild — bis dahin
 * Mock-Fallback. Typen ohne Klasse → Mock-Fallback.
 */
const REAL_CLASSES: AtlasClassInput[] = [
  recipeOf(wolfRaw),
  recipeOf(slimeRaw),
  recipeOf(crowRaw),
  recipeOf(bogRatRaw),
  recipeOf(toadRaw),
  recipeOf(spiderRaw),
  recipeOf(centipedeRaw),
  recipeOf(mudlingRaw),
  recipeOf(wispRaw),
  recipeOf(horrorRaw),
  recipeOf(bomberRaw),
  recipeOf(treantRaw),
  recipeOf(batRaw),
  recipeOf(reaperBatRaw),
];

// Rezept-Rohimporte (Vite ?raw): die JSON-Dateien liegen bewusst außerhalb
// src/ (Schmiede-Quelle, assets/recipes/enemies/) — resolveJsonModule ist
// nicht an, daher ?raw + JSON.parse zur Laufzeit (Bake braucht eh nur Werte).
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import wolfRaw from "../../assets/recipes/enemies/wolf-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import slimeRaw from "../../assets/recipes/enemies/slime-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import crowRaw from "../../assets/recipes/enemies/crow-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import bogRatRaw from "../../assets/recipes/enemies/bog-rat-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import toadRaw from "../../assets/recipes/enemies/toad-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import spiderRaw from "../../assets/recipes/enemies/spider-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import centipedeRaw from "../../assets/recipes/enemies/centipede-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import mudlingRaw from "../../assets/recipes/enemies/mudling-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import wispRaw from "../../assets/recipes/enemies/wisp-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import horrorRaw from "../../assets/recipes/enemies/horror-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import bomberRaw from "../../assets/recipes/enemies/bomber-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import treantRaw from "../../assets/recipes/enemies/treant-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import batRaw from "../../assets/recipes/enemies/bat-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import reaperBatRaw from "../../assets/recipes/enemies/reaper-bat-prop.json?raw";

/** Rezept-JSON → Bake-Eingabe (Restfelder der Animation nutzt buildBakedClass). */
function recipeOf(raw: string): AtlasClassInput {
  const r = JSON.parse(raw) as EnemyBakeRecipe;
  return { classId: r.id, recipe: r, heightM: r.heightM };
}

/**
 * Kombinierten Atlas bauen; schlägt der Bake fehl (z. B. kein WebGL2 im
 * Kontext), fällt ALLES auf den Mock-Atlas zurück — Status-Flag `baked:false`,
 * kein Crash (Vertrag K2).
 */
function buildAtlasOrMock(classes: AtlasClassInput[]): BillboardAtlas {
  try {
    return buildBillboardAtlas(classes, TYPE_CLASS_IDS);
  } catch (e) {
    console.warn("[billboards] Atlas-Bake fehlgeschlagen, Mock-Fallback:", e);
    return {
      texture: makeEnemyAtlas(),
      status: { real: [], fallback: TYPE_CLASS_IDS.map((_, t) => `type${t}`), blocks: 1, baked: false },
      blockForType: (type) => Math.min(type, 3),
      worldHeightForType: (type) => MOCK_TYPE_HEIGHT[type] ?? 1,
      isRealType: () => false,
    };
  }
}

/** Lädt ein Humanoid-Sheet (512²-Block) asynchron; Fehler → null (Fallback). */
async function loadSheetCanvas(classId: string): Promise<HTMLCanvasElement | null> {
  try {
    const img = new Image();
    img.src = `/v2/enemies/${classId}/atlas.png`;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 512;
    cv.getContext("2d")!.drawImage(img, 0, 0);
    return cv;
  } catch (e) {
    console.warn(`[billboards] Sheet /v2/enemies/${classId}/atlas.png nicht ladbar, Mock-Fallback:`, e);
    return null;
  }
}

const BILLBOARD_VERT = /* glsl */ `
attribute vec3 aData; // block, frame, facing
varying vec2 vUv;
varying vec3 vData;
void main() {
  vUv = uv;
  vData = aData;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

const BILLBOARD_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uBlocks; // Blöcke pro Atlas-Kante (1 = nur Mock, 2 = 1024² …)
uniform vec3 uLantern; // Welt-Position der Laterne
uniform float uTime;
varying vec2 vUv;
varying vec3 vData; // block, frame, facing

void main() {
  float block = vData.x;
  float frame = vData.y;
  float facing = vData.z;

  // Kombinierter Atlas: Klassen-Block 512² (4 Frames × 4 Richtungen), Zellen
  // 128². Reihe im Block = facing mod 4 (0 vorne, 1 Seite, 2 hinten, 3 Seite
  // gespiegelt); facing >= 4 flippt horizontal wie im Mock-Atlas. Das
  // Richtungs-Mapping ist Näherung bis m11-render3d-sim-bind die Facings
  // final definiert.
  float dir = mod(facing, ${ATLAS_DIRS}.0);
  vec2 blockXY = vec2(mod(block, uBlocks), floor(block / uBlocks));
  vec2 cellPx = blockXY * ${ATLAS_COLS}.0 + vec2(frame, dir);
  float edge = uBlocks * ${ATLAS_COLS}.0;
  float mx = facing >= 4.0 ? (1.0 - vUv.x) : vUv.x;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, cellPx / edge + vec2(mx, 1.0 - vUv.y) / edge);
  if (c.a < 0.5) discard; // Alpha-Test, kein Blending

  // Toon-Licht 3 Stufen: Mond-Basis + Laterne nach Distanz (Fake-Normale: Front).
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.55 + lantern; // 0.55 = Mond-Basis (0.45: Stufe 1/3 kollabiert Navy zu Schwarz, art-director FAIL 3/5)
  light = floor(light * 3.0 + 0.5) / 3.0; // 3 Stufen
  // warm nahe Laterne, kühl in der Ferne
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, 1.0); // Palette → linear (Post macht 1/2.2)
}
`;

export class BillboardLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly shadows: THREE.InstancedMesh;
  /** Atlas-Status: welche Typen echte Frames zeigen, welche auf Mock fallen.
   * Wird beim Sheet-Rebuild (async) getauscht — Hook liest live. */
  atlasStatus: BillboardAtlas["status"];
  private atlas: BillboardAtlas;
  private sheetsReady = false;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  /** Debug/Probe: Block/Facing aller Instanzen erzwingen (Beleg-Shots je Typ). */
  private blockOverride: number | null = null;
  private facingOverride: number | null = null;
  private readonly yRot = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0), Math.PI,
  );

  constructor(sim: SimView, scene: THREE.Scene) {
    this.atlas = buildAtlasOrMock(REAL_CLASSES);
    this.atlasStatus = this.atlas.status;
    // Debug-/Probe-Hook (m11-render3d-billboard-probe.mjs liest den Status)
    this.publishAtlasHook();

    // Humanoid-Sheets asynchron binden (K2): fetch + decode → Rebuild des
    // kombinierten Atlas mit denselben Sampler-/Block-Verträgen. Bis dahin
    // laufen die Sheet-Klassen auf Mock-Fallback.
    void this.bindSheets();

    const geo = new THREE.PlaneGeometry(TYPE_ASPECT, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen (§6.3)
    this.data = new THREE.InstancedBufferAttribute(
      new Float32Array(BILLBOARD_INSTANCE_CAPACITY * 3), 3,
    );
    geo.setAttribute("aData", this.data);

    const material = new THREE.ShaderMaterial({
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      uniforms: {
        uAtlas: { value: this.atlas.texture },
        uBlocks: { value: this.atlas.status.blocks },
        uLantern: { value: new THREE.Vector3() },
        uTime: { value: 0 },
      },
    });
    // vWorld-Varying für Laterne: über onBeforeCompile nachrüsten
    material.vertexShader = `
      varying vec3 vWorld;
      ${material.vertexShader.replace("gl_Position = projectionMatrix * modelViewMatrix * world;",
        "vWorld = (modelMatrix * world).xyz;\n  gl_Position = projectionMatrix * modelViewMatrix * world;")}
    `;
    material.fragmentShader = `varying vec3 vWorld;\n${material.fragmentShader}`;

    this.mesh = new THREE.InstancedMesh(geo, material, BILLBOARD_INSTANCE_CAPACITY);
    this.mesh.count = 0; // bis zum ersten update() nichts rendern (kein Geister-Render)
    this.mesh.frustumCulled = false; // Gegner können jederzeit sichtbar werden (v1-Lektion)
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // Kontakt-Ellipsen
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      depthWrite: false,
    });
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, BILLBOARD_INSTANCE_CAPACITY);
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);

    // Instanz-Zähler für Probe/Verify (K4: mesh.count wächst mit enemyCount)
    (window as unknown as Record<string, unknown>).__lf3dBillboards = {
      mesh: this.mesh,
      shadows: this.shadows,
    };

    // Debug-Hook K1 (Block-0-Bug): Renderer erfassen, sobald der Billboard-Mesh
    // gezeichnet wird — damit kann die Probe den AtlasTexture-Inhalt IM
    // APP-KONTEXT dumpen (GPU-Truth) statt nur das CPU-Canvas.
    let capturedRenderer: THREE.WebGLRenderer | null = null;
    let capturedScene: THREE.Scene | null = null;
    let capturedCamera: THREE.Camera | null = null;
    this.mesh.onBeforeRender = (r, s, c) => {
      capturedRenderer = r as THREE.WebGLRenderer;
      capturedScene = s as THREE.Scene;
      capturedCamera = c as THREE.Camera;
    };
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlasDebug = {
      renderer: () => capturedRenderer,
      scene: () => capturedScene,
      camera: () => capturedCamera,
      THREE, // Probe braucht three im Page-Kontext (RT-Dump)
      setBlockOverride: (v: number | null) => {
        this.blockOverride = v;
      },
      setFacingOverride: (v: number | null) => {
        this.facingOverride = v;
      },
    };
  }

  /** Status-Hook für Probe/Verify (live-Sicht auf den aktuellen Atlas). */
  private publishAtlasHook(): void {
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlas = {
      ...this.atlasStatus,
      sheetsReady: this.sheetsReady,
      blocksPerType: TYPE_CLASS_IDS.map((_, t) => this.atlas.blockForType(t)),
      texture: this.atlas.texture, // Probe-A/B Sampler + GPU-Dump (K1/K2)
      canvas: (this.atlas.texture as { image?: HTMLCanvasElement }).image ?? null,
    };
  }

  /**
   * Humanoid-Sheets laden und den kombinierten Atlas NEU bauen (K2): gleiche
   * Block-/Sampler-Verträge, Sheet-Klassen bekommen echte Blöcke; der alte
   * Atlas wird disposed. Fehlschlag einzelner Sheets → diese Klassen bleiben
   * im Mock-Fallback (kein Crash, Status ehrlich).
   */
  private async bindSheets(): Promise<void> {
    const entries: AtlasClassInput[] = [];
    for (const s of SHEET_CLASSES) {
      const canvas = await loadSheetCanvas(s.classId);
      if (canvas) entries.push({ classId: s.classId, sheet: canvas, heightM: s.heightM });
    }
    if (entries.length === 0) return; // alles Fallback — Atlas bleibt wie er ist
    const old = this.atlas;
    this.atlas = buildAtlasOrMock([...REAL_CLASSES, ...entries]);
    this.atlasStatus = this.atlas.status;
    this.sheetsReady = true;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    old.texture.dispose();
    mat.uniforms.uAtlas.value = this.atlas.texture;
    mat.uniforms.uBlocks.value = this.atlas.status.blocks;
    this.publishAtlasHook();
  }

  /** Pro Frame: Positionen/Frames aus der SimView in Instanz-Attribute schreiben. */
  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    const mat = this.mesh.material as THREE.ShaderMaterial;
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;

    // Fix K2 (Reviewer-FAIL K1, m11-render3d-sim-bind): Instanz-Zahl pro Frame
    // aus der Quelle — wachsende Gegnerzahl erhöht mesh.count (Konstruktion ist
    // in voller Kapazität gebaut, siehe BILLBOARD_INSTANCE_CAPACITY).
    const n = billboardInstanceCount(sim);
    this.mesh.count = n;
    this.shadows.count = n;

    const d = this.data.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const type = sim.type[i];
      const h = this.atlas.worldHeightForType(type);
      const gy = heightNearest(sim.x[i], sim.z[i]);
      // Schweben nur für Mock-Fallback-Typ 1 (Irrlicht); echte Klassen haben
      // ihre Schwebe-Höhe in den gebackenen Frames.
      const lift = !this.atlas.isRealType(type) && type === 1 ? 0.25 + Math.sin(time * 3 + i) * 0.1 : 0;
      this.pos.set(sim.x[i], gy + lift, sim.z[i]);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.yRot, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);

      d[i * 3] = this.blockOverride ?? this.atlas.blockForType(type);
      d[i * 3 + 1] = sim.frame[i];
      d[i * 3 + 2] = this.facingOverride ?? sim.facing[i];

      // Kontakt-Ellipse: breiter als hoch, knapp über dem Boden
      this.pos.set(sim.x[i], gy + 0.03, sim.z[i]);
      this.scale.set(h * 1.1, 1, h * 0.55);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.shadows.setMatrixAt(i, this.mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}
