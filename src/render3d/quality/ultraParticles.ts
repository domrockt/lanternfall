/** Ultra: mehr Partikel — schwebende Staub-/Glutsporen um Laterne und Kamera.
 *  Ein Points-Draw-Call, additive weiche Punkte, im Laternenkreis warm. */
import * as THREE from "three";
import type { AppContext } from "../app/context";

const COUNT = 320;

function makeDotTexture(): THREE.DataTexture {
  const S = 32;
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.4);
      const i = (y * S + x) * 4;
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function hash(n: number, s: number): number {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createUltraParticles(ctx: AppContext) {
  const base = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT * 3);
  const size = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    base[i * 3] = (hash(i, 3) - 0.5) * 30;
    base[i * 3 + 1] = 0.25 + hash(i, 7) * 4.2;
    base[i * 3 + 2] = (hash(i, 11) - 0.5) * 30;
    seed[i * 3] = hash(i, 17) * 6.283;
    seed[i * 3 + 1] = hash(i, 19) * 6.283;
    seed[i * 3 + 2] = 0.4 + hash(i, 23) * 0.8;
    size[i] = 0.05 + hash(i, 29) * 0.075;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(base, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  const uniforms = {
    uTime: { value: 0 },
    uPlayer: { value: new THREE.Vector3() },
    uLantern: { value: new THREE.Vector3() },
    uMap: { value: makeDotTexture() },
    uPixelRatio: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform vec3 uPlayer;
      uniform vec3 uLantern;
      uniform float uPixelRatio;
      varying float vWarm;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.23 * aSeed.z + aSeed.x) * 0.9;
        p.z += cos(uTime * 0.19 * aSeed.z + aSeed.y) * 0.9;
        p.y += sin(uTime * 0.31 * aSeed.z + aSeed.x * 1.7) * 0.35;
        // 30-m-Fenster um den Spieler (modularer Wrap)
        vec3 rel = p - uPlayer;
        rel.xz = mod(rel.xz + 15.0, 30.0) - 15.0;
        vec3 wp = vec3(uPlayer.x + rel.x, p.y, uPlayer.z + rel.z);
        float dl = length(wp - uLantern);
        vWarm = clamp(1.0 - dl / 7.0, 0.0, 1.0);
        vAlpha = 0.28 + 0.55 * vWarm;
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uPixelRatio * 900.0 / max(1.0, -mv.z), 1.0, 16.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vWarm;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        vec3 cool = vec3(0.52, 0.66, 0.82);
        vec3 warm = vec3(1.0, 0.72, 0.42);
        vec3 col = mix(cool, warm, vWarm);
        gl_FragColor = vec4(col * t.a * vAlpha, t.a * vAlpha);
      }
    `,
  });
  const points = new THREE.Points(geo, material);
  points.name = "ultra-particles";
  points.frustumCulled = false;
  points.renderOrder = 7;
  ctx.scene.add(points);

  return {
    points,
    update(tSec: number, playerX: number, playerZ: number, lantern: THREE.Vector3): void {
      uniforms.uTime.value = tSec;
      uniforms.uPlayer.value.set(playerX, 0, playerZ);
      uniforms.uLantern.value.copy(lantern);
      const size = ctx.lowRes as { w: number; h: number };
      uniforms.uPixelRatio.value = Math.max(1, (size?.h ?? 720) / 900);
    },
    dispose(): void {
      ctx.scene.remove(points);
      geo.dispose();
      material.dispose();
      (uniforms.uMap.value as THREE.Texture).dispose();
    },
  };
}
