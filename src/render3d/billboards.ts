/**
 * Instanzierte Billboard-Gegner für den HD-2D-Spike (Leitfaden §6.3).
 *
 * - EIN DRAW JE KLASSE (InstancedBufferGeometry, Muster details.ts): Block-
   Auswahl über Uniform uBlock, Frames/Facings je Instanz-Attribut.
   (Ein einzelner Draw mit gemischten Blöcken im Instanz-Attribut lieferte in
   der Praxis nur Block 0 — Beleg Debug-Reihe K5, iso-Test contra App.)
 * - Alpha-Test statt Blending, Tiefe schreibend → Gegner verdecken sich korrekt.
 * - Aufrecht, Füße exakt auf Geländehöhe; Billboard statisch 180° gedreht
 *   (Spike: Kamera rotiert nie).
 * - Kein Shadow-Map-Schatten: weiche Kontakt-Ellipse (§6.3), ein InstancedMesh.
 * - Beleuchtung im Shader: Toon 3 Stufen aus Mond-Basis + Laterne-Distanz.
 */
import * as THREE from "three";
import { SimView } from "./mockSim";
import { heightNearest } from "./worldfield";
import {
  ATLAS_COLS,
  ATLAS_DIRS,
  BillboardAtlas,
  buildBillboardAtlas,
  EnemyBakeRecipe,
  makeEnemyAtlas,
  makeShadowTexture,
} from "./sprites";

/**
 * Sim-Typ → Klasse (Index = type im SimView): Rezepte aus
 * assets/recipes/enemies/<id>-prop.json. null → Mock-Fallback-Block.
 * K3-Stand: wolf/slime/crow; weitere Klassen folgen, wenn deren Anim-Kinds
 * (sonder/schweber) gebacken werden. Humanoide bewusst NICHT (belegte Rezepte).
 */
const TYPE_CLASS_IDS: (string | null)[] = ["wolf", null, null]; // DEBUG

/** Weltgröße der Mock-Billboards (Meter, Fallback wenn kein echter Atlas). */
const MOCK_TYPE_HEIGHT = [0.75, 1.1, 1.7]; // Ratte / Irrlicht / Moorleiche
const TYPE_ASPECT = 1.0; // Sprite-Zelle quadratisch

const REAL_CLASSES: { classId: string; recipe: EnemyBakeRecipe }[] = [
  recipeOf(wolfRaw),
  recipeOf(slimeRaw),
  recipeOf(crowRaw),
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

/** Rezept-JSON → Bake-Subset (Restfelder der Animation nutzt buildBakedClass). */
function recipeOf(raw: string): { classId: string; recipe: EnemyBakeRecipe } {
  const r = JSON.parse(raw) as EnemyBakeRecipe;
  return { classId: r.id, recipe: r };
}

/**
 * Kombinierten Atlas bauen; schlägt der Bake fehl (z. B. kein WebGL2 im
 * Kontext), fällt ALLES auf den Mock-Atlas zurück — Status-Flag `baked:false`,
 * kein Crash (Vertrag K2).
 */
function buildAtlasOrMock(classes: { classId: string; recipe: EnemyBakeRecipe }[]): BillboardAtlas {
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

const BILLBOARD_VERT = /* glsl */ `
attribute vec2 aData; // frame, facing
attribute vec4 aPos; // xyz = Weltposition (Fußpunkt), w = Skalierung (Welt-Meter)
varying vec2 vUv;
varying vec2 vData;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vData = aData;
  // Billboard 180° um die Hochachse gedreht (Spike: Kamera rotiert nie) +
  // uniforme Skalierung, Ursprung am Fußpunkt (§6.3).
  vec3 local = vec3(-position.x, position.y, -position.z) * aPos.w;
  vec4 world = vec4(aPos.xyz + local, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

const BILLBOARD_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uBlocks; // Blöcke pro Atlas-Kante (1 = nur Mock, 2 = 1024² …)
uniform float uBlock;  // Atlas-Block dieser Klasse (ein Draw je Klasse)
uniform vec3 uLantern; // Welt-Position der Laterne
uniform float uTime;
varying vec2 vUv;
varying vec2 vData; // frame, facing
varying vec3 vWorld;

void main() {
  float frame = vData.x;
  float facing = vData.y;

  // Kombinierter Atlas: Klassen-Block 512² (4 Frames × 4 Richtungen), Zellen
  // 128². Reihe im Block = facing mod 4 (0 vorne, 1 Seite, 2 hinten, 3 Seite
  // gespiegelt); facing >= 4 flippt horizontal wie im Mock-Atlas. Das
  // Richtungs-Mapping ist Näherung bis m11-render3d-sim-bind die Facings
  // final definiert.
  float dir = mod(facing, ${ATLAS_DIRS}.0);
  vec2 blockXY = vec2(mod(uBlock, uBlocks), floor(uBlock / uBlocks));
  vec2 cellPx = blockXY * ${ATLAS_COLS}.0 + vec2(frame, dir);
  float edge = uBlocks * ${ATLAS_COLS}.0;
  float mx = facing >= 4.0 ? (1.0 - vUv.x) : vUv.x;
  // flipY=false → Atlas-Reihe 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, cellPx / edge + vec2(mx, 1.0 - vUv.y) / edge);
  if (c.a < 0.5) discard; // Alpha-Test, kein Blending

  // Toon-Licht 3 Stufen: Mond-Basis + Laterne nach Distanz (Fake-Normale: Front).
  // Mond-Basis 0.55 (statt 0.45): Stufe 1/3 macht die Navy-Töne des Atlas
  // schwarz (art-director FAIL 3/5) — 2/3 hält Figur + Lichtkante lesbar.
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.55 + lantern; // Mond-Basis
  light = floor(light * 3.0 + 0.5) / 3.0; // 3 Stufen
  // warm nahe Laterne, kühl in der Ferne
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, 1.0); // Palette → linear (Post macht 1/2.2)
}
`;

/** Eine Draw-Gruppe: alle Instanzen eines Sim-Typs (gleicher Atlas-Block). */
interface BillboardGroup {
  type: number;
  geo: THREE.InstancedBufferGeometry;
  material: THREE.ShaderMaterial;
  data: THREE.InstancedBufferAttribute; // (frame, facing) je Instanz
  posData: THREE.InstancedBufferAttribute; // (x, y, z, scale) je Instanz
  used: number;
}

export class BillboardLayer {
  readonly meshes: THREE.Mesh[];
  readonly shadows: THREE.InstancedMesh;
  /** Atlas-Status: welche Typen echte Frames zeigen, welche auf Mock fallen. */
  readonly atlasStatus: BillboardAtlas["status"];
  private readonly atlas: BillboardAtlas;
  private readonly groups: BillboardGroup[] = [];
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  constructor(sim: SimView, scene: THREE.Scene) {
    this.atlas = buildAtlasOrMock(REAL_CLASSES);
    this.atlasStatus = this.atlas.status;
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlasCanvas = // kombinierter Atlas als Canvas/DataTexture-Quelle (Beleg-Dump)
      (this.atlas.texture as { image?: HTMLCanvasElement }).image ?? null;
    (window as unknown as Record<string, unknown>).__lf3dBillboardTex = this.atlas.texture;

    // Basis-Quad einmal bauen, je Klasse eine InstancedBufferGeometry (Muster
    // details.ts). Ein Draw je Klasse → Block über Uniform statt Instanz-
    // Attribut (gemischte Block-Attribute waren im Draw nicht zuverlässig).
    const base = new THREE.PlaneGeometry(TYPE_ASPECT, 1);
    base.translate(0, 0.5, 0); // Ursprung an den Füßen (§6.3)
    this.meshes = [];
    for (let t = 0; t < TYPE_CLASS_IDS.length; t++) {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      geo.setAttribute("position", base.getAttribute("position"));
      geo.setAttribute("uv", base.getAttribute("uv"));
      const data = new THREE.InstancedBufferAttribute(new Float32Array(sim.count * 2), 2);
      const posData = new THREE.InstancedBufferAttribute(new Float32Array(sim.count * 4), 4);
      geo.setAttribute("aData", data);
      geo.setAttribute("aPos", posData);
      geo.instanceCount = 0;
      const material = new THREE.ShaderMaterial({
        // LF_CLASS je Gruppe: gleiche Shader-Quelle+defines teilen in three
        // einen WebGLProgram — der geteilte Uniform-Zustand kippte uBlock
        // aller Gruppen auf Block 0 (nur Wölfe sichtbar, K5-Debug-Reihe).
        defines: { LF_CLASS: t },
        vertexShader: BILLBOARD_VERT,
        fragmentShader: BILLBOARD_FRAG,
        uniforms: {
          uAtlas: { value: this.atlas.texture },
          uBlocks: { value: this.atlas.status.blocks },
          uBlock: { value: this.atlas.blockForType(t) },
          uLantern: { value: new THREE.Vector3() },
          uTime: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false; // Gegner können jederzeit sichtbar werden (v1-Lektion)
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.meshes.push(mesh);
      this.groups.push({ type: t, geo, material, data, posData, used: 0 });
    }

    // Kontakt-Ellipsen (ein InstancedMesh für alle Typen — instanceMatrix ist
    // zuverlässig, nur Custom-Attribute brauchten den Gruppen-Split).
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      depthWrite: false,
    });
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, sim.count);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);

    // Debug-/Probe-Hook (m11-render3d-billboard-probe.mjs liest Status + Daten)
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlas = {
      ...this.atlasStatus,
      blocksPerType: TYPE_CLASS_IDS.map((_, t) => this.atlas.blockForType(t)),
      getData: () => this.groups.flatMap((g) => Array.from(g.data.array.slice(0, 6))),
      counts: () => this.groups.map((g) => g.used),
      meshes: this.meshes,
      uBlocks: this.atlas.status.blocks,
    };
  }

  /** Pro Frame: Positionen/Frames aus der SimView in Instanz-Attribute schreiben. */
  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    for (const g of this.groups) {
      (g.material.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
      g.material.uniforms.uTime.value = time;
      g.used = 0;
    }

    for (let i = 0; i < sim.count; i++) {
      const type = sim.type[i];
      const g = this.groups[type] ?? this.groups[0]; // Typ außerhalb → Fallback-Gruppe
      const h = this.atlas.worldHeightForType(type);
      const gy = heightNearest(sim.x[i], sim.z[i]);
      // Schweben nur für Mock-Fallback-Typ 1 (Irrlicht); echte Klassen haben
      // ihre Schwebe-Höhe in den gebackenen Frames.
      const lift = !this.atlas.isRealType(type) && type === 1 ? 0.25 + Math.sin(time * 3 + i) * 0.1 : 0;

      const n = g.used;
      const p = g.posData.array as Float32Array;
      p[n * 4] = sim.x[i];
      p[n * 4 + 1] = gy + lift;
      p[n * 4 + 2] = sim.z[i];
      p[n * 4 + 3] = h;
      const d = g.data.array as Float32Array;
      d[n * 2] = sim.frame[i];
      d[n * 2 + 1] = sim.facing[i];
      g.used = n + 1;

      // Kontakt-Ellipse: breiter als hoch, knapp über dem Boden
      this.pos.set(sim.x[i], gy + 0.03, sim.z[i]);
      this.scale.set(h * 1.1, 1, h * 0.55);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.shadows.setMatrixAt(i, this.mat4);
    }
    for (const g of this.groups) {
      g.posData.needsUpdate = true;
      g.data.needsUpdate = true;
      g.geo.instanceCount = g.used;
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}
