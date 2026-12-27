/**
 * KARTE K538: sichtbares Locken der sechs Friedhofsorte (eigenes Modul).
 *
 * Kleine, passende Lichter/Bewegungen im Nebel an den aktiven Orten — keine
 * Pfeile, keine Leuchtsaeulen, keine Kreise. Nach Benutzung erlischt das
 * Locken. Der Fluesterer am grossen Baum zeigt 30 s kleine Lichter ueber
 * allen Sammelstuecken. Alles in EINEM InstancedMesh (1 Draw Call, Tablet-
 * freundlich, keine neuen Lichtquellen).
 */
import * as THREE from "three";
import type { AppContext } from "../app/context";
import { ORTE, type OrtId } from "../../logic/orte";
import { localToWorld } from "./ortGeometry";
import { heightNearest } from "../worldfield";
import { pxToM } from "../../sim/units";

const CAPACITY = 256;
const PARK = -1000;

const CUE_FARBE: Record<string, [number, number, number]> = {
  glocke: [1.0, 0.72, 0.34],
  gruft: [0.42, 0.86, 0.78],
  kerzen: [1.0, 0.58, 0.22],
  wasser: [0.52, 0.78, 1.0],
  fluesterer: [0.76, 0.64, 1.0],
  tor: [0.66, 0.82, 0.98],
};

const VERT = `
attribute vec3 aColor;
attribute float aPhase;
varying vec2 vUv;
varying vec3 vColor;
varying float vPhase;
void main() {
  vUv = uv;
  vColor = aColor;
  vPhase = aPhase;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAG = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying float vPhase;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float halo = smoothstep(1.0, 0.0, r);
  float core = smoothstep(0.5, 0.0, r);
  float flick = 0.82 + 0.18 * sin(uTime * 2.7 + vPhase * 6.2831);
  float a = (halo * halo * 0.6 + core * 0.72) * flick;
  gl_FragColor = vec4(vColor * (0.7 + core * 0.8), a);
}
`;

export function createOrteLocken(ctx: AppContext) {
  const scene = ctx.scene;
  const ort = ctx.ortDef ?? null;
  const geo = new THREE.PlaneGeometry(1, 1);
  const colorAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  const phaseAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1);
  geo.setAttribute("aColor", colorAttr);
  geo.setAttribute("aPhase", phaseAttr);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, CAPACITY);
  mesh.name = "ort-locken";
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.count = 0;
  scene.add(mesh);

  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const colors = colorAttr.array as Float32Array;
  const phases = phaseAttr.array as Float32Array;

  function place(
    n: number, wx: number, wz: number, y: number, size: number,
    col: readonly [number, number, number], phase: number,
  ): number {
    if (n >= CAPACITY) return n;
    pos.set(wx, y, wz);
    scale.set(size, size, size);
    mat4.compose(pos, quat, scale);
    mesh.setMatrixAt(n, mat4);
    colors[n * 3] = col[0];
    colors[n * 3 + 1] = col[1];
    colors[n * 3 + 2] = col[2];
    phases[n] = phase;
    return n + 1;
  }

  let torBossAngefordert = false;

  function update(tSec: number): void {
    mat.uniforms.uTime.value = tSec;
    if (!ort) { mesh.count = 0; return; }
    quat.copy(ctx.camera.quaternion);
    const src = ctx.bindSource as {
      orte?: {
        aktiv: readonly OrtId[];
        lastElapsed: number;
        lockt(id: OrtId, elapsed?: number): boolean;
        kerzeAn(i: number): boolean;
        revealAktiv(elapsed?: number): boolean;
      } | null;
    } | null;
    const orte = src?.orte ?? null;
    let n = 0;
    if (orte) {
      const elapsed = orte.lastElapsed;
      // Tor: Endkampf kann ab 8:00 gewaehlt werden -> Boss 45 s vorher laden.
      if (!torBossAngefordert && elapsed >= 480 - 45 && orte.aktiv.includes("tor")) {
        torBossAngefordert = true;
        try {
          void ctx.figures?.figureBoss3d?.sicher?.("hollow_king")?.catch?.(() => {});
        } catch { /* ohne Figurenschicht (Node-Test) */ }
      }
      for (let ai = 0; ai < orte.aktiv.length; ai++) {
        const id = orte.aktiv[ai];
        if (!orte.lockt(id, elapsed)) continue;
        const def = ORTE[id];
        const col = CUE_FARBE[def.cue] ?? [1, 0.8, 0.5];
        if (id === "mausoleum") {
          for (let k = 0; k < def.kerzen.length; k++) {
            if (orte.kerzeAn(k)) continue;
            const p = def.kerzen[k];
            const w = localToWorld(ort, p.x, p.z);
            const bob = Math.sin(tSec * 2.3 + k * 1.7) * 0.06;
            n = place(n, w.x, w.z, heightNearest(w.x, w.z) + 0.42 + bob, 0.44, col, k * 0.23 + 0.1);
          }
          continue;
        }
        const w = localToWorld(ort, def.x, def.z);
        const gy = heightNearest(w.x, w.z);
        let y = gy + 1.4;
        let dx = 0, dz = 0;
        let size = 0.5;
        if (id === "kapelle") {
          y = gy + 1.85 + Math.sin(tSec * 1.6) * 0.08;
          size = 0.8;
        } else if (id === "gruft") {
          y = gy + 1.35 + Math.sin(tSec * 1.9 + 1.0) * 0.1;
          dx = Math.sin(tSec * 0.55) * 0.35;
          dz = Math.cos(tSec * 0.43) * 0.25;
          size = 0.74;
        } else if (id === "teich") {
          y = gy + 0.55 + Math.sin(tSec * 1.3 + 0.5) * 0.06;
          size = 0.82;
        } else if (id === "eiche") {
          y = gy + 2.05 + Math.sin(tSec * 1.1) * 0.1;
          dx = Math.sin(tSec * 0.7) * 0.45;
          dz = Math.sin(tSec * 1.4) * 0.2;
          size = 0.7;
        } else if (id === "tor") {
          y = gy + 1.95 + Math.sin(tSec * 1.8 + 0.7) * 0.09;
          size = 0.82;
        }
        n = place(n, w.x + dx, w.z + dz, y, size, col, 0.37 + ai * 0.19);
      }
    }
    // Fluesterer: 30 s kleine Lichter ueber allen sichtbaren Sammelstuecken.
    if (orte && orte.revealAktiv(orte.lastElapsed)) {
      const pickups = (ctx.effects as { pickups?: {
        director?: { gems?: readonly { x: number; y: number; active?: boolean }[] };
        hearts?: readonly { x: number; y: number }[];
      } } | undefined)?.pickups;
      const gems = pickups?.director?.gems ?? [];
      const hearts = pickups?.hearts ?? [];
      const col: [number, number, number] = [1.0, 0.9, 0.62];
      for (let i = 0; i < gems.length; i++) {
        const g = gems[i];
        if (g.active === false) continue;
        const wx = pxToM(g.x), wz = pxToM(g.y);
        const bob = Math.sin(tSec * 3.1 + i * 0.7) * 0.07;
        n = place(n, wx, wz, heightNearest(wx, wz) + 1.15 + bob, 0.34, col, (i % 17) * 0.13);
      }
      for (let i = 0; i < hearts.length; i++) {
        const h = hearts[i];
        const wx = pxToM(h.x), wz = pxToM(h.y);
        const bob = Math.sin(tSec * 3.1 + i * 0.7) * 0.07;
        n = place(n, wx, wz, heightNearest(wx, wz) + 1.05 + bob, 0.4, [1.0, 0.55, 0.5], (i % 11) * 0.17);
      }
    }
    mesh.count = n;
    if (n > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      colorAttr.needsUpdate = true;
      phaseAttr.needsUpdate = true;
    }
  }

  function dispose(): void {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  }

  return { mesh, update, dispose, get count(): number { return mesh.count; } };
}
