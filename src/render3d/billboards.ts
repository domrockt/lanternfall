/**
 * Instanzierte Billboard-Gegner für den HD-2D-Spike (K3, Leitfaden §6.3).
 *
 * - 300 Gegner in EINEM InstancedMesh (1 Draw Call), Alpha-Test statt Blending,
 *   Tiefe schreibend → Gegner verdecken sich korrekt.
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
import { ATLAS_COLS, ATLAS_ROWS, CELL, makeEnemyAtlas, makeShadowTexture } from "./sprites";

/** Weltgröße der Billboards pro Typ (Meter, 32 Texel/m → 0.5 m = 16 px Sprite). */
const TYPE_HEIGHT = [0.75, 1.1, 1.7]; // Ratte / Irrlicht / Moorleiche
const TYPE_ASPECT = 1.0; // Sprite 32×32 → quadratisch

const BILLBOARD_VERT = /* glsl */ `
attribute vec3 aData; // type, frame, facing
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
uniform vec3 uLantern; // Welt-Position der Laterne
uniform float uTime;
varying vec2 vUv;
varying vec3 vData; // type, frame, facing

void main() {
  float type = vData.x;
  float frame = vData.y;
  float facing = vData.z;

  // Atlas-Zelle; 8 Richtungen: Hälften 4..7 horizontal gespiegelt (Mock bis
  // die Schmiede echte 8-Direction-Sheets liefert).
  vec2 cell = vec2(frame, type) / vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0);
  float mx = facing >= 4.0 ? (1.0 - vUv.x) : vUv.x;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, cell + vec2(mx / ${ATLAS_COLS}.0, (1.0 - vUv.y) / ${ATLAS_ROWS}.0));
  if (c.a < 0.5) discard; // Alpha-Test, kein Blending

  // Toon-Licht 3 Stufen: Mond-Basis + Laterne nach Distanz (Fake-Normale: Front).
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.45 + lantern; // 0.45 = Mond-Basis
  light = floor(light * 3.0 + 0.5) / 3.0; // 3 Stufen
  // warm nahe Laterne, kühl in der Ferne
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, 1.0); // Palette → linear (Post macht 1/2.2)
}
`;

export class BillboardLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly shadows: THREE.InstancedMesh;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly yRot = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0), Math.PI,
  );

  constructor(sim: SimView, scene: THREE.Scene) {
    const atlas = makeEnemyAtlas();

    const geo = new THREE.PlaneGeometry(TYPE_ASPECT, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen (§6.3)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(sim.count * 3), 3);
    geo.setAttribute("aData", this.data);

    const material = new THREE.ShaderMaterial({
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      uniforms: {
        uAtlas: { value: atlas },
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

    this.mesh = new THREE.InstancedMesh(geo, material, sim.count);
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
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, sim.count);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);
  }

  /** Pro Frame: Positionen/Frames aus der SimView in Instanz-Attribute schreiben. */
  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    const mat = this.mesh.material as THREE.ShaderMaterial;
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;

    const d = this.data.array as Float32Array;
    for (let i = 0; i < sim.count; i++) {
      const type = sim.type[i];
      const h = TYPE_HEIGHT[type];
      const gy = heightNearest(sim.x[i], sim.z[i]);
      // Irrlicht schwebt (Typ 1), andere stehen auf dem Boden
      const lift = type === 1 ? 0.25 + Math.sin(time * 3 + i) * 0.1 : 0;
      this.pos.set(sim.x[i], gy + lift, sim.z[i]);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.yRot, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);

      d[i * 3] = type;
      d[i * 3 + 1] = sim.frame[i];
      d[i * 3 + 2] = sim.facing[i];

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
