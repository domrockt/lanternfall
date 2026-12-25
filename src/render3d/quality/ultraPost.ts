/** Ultra-Post: GTAO (three GTAOPass, denoised) + volumetrischer Nebel
 *  (Raymarch gegen die Szenentiefe, Mond- + Laternenlicht). */
import * as THREE from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import type { AppContext } from "../app/context";
import type { UltraPostHooks } from "../post";

const FOG_STEPS = 26;
const FOG_MAX_DIST = 72;

const FOG_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FOG_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform vec3 uLanternPos;
uniform vec3 uLanternCol;
uniform vec2 uResolution;
uniform float uDensity;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float fogNoise(vec3 p) {
  float a = sin(p.x * 0.37 + uTime * 0.13) * sin(p.z * 0.31 - uTime * 0.09 + p.y * 0.6);
  float b = sin(p.x * 0.91 - p.y * 0.7 + uTime * 0.07) * sin(p.z * 0.83 + 1.7);
  return 0.55 + 0.3 * a + 0.15 * b;
}

void main() {
  float depth = texture2D(tDepth, vUv).x;
  if (depth >= 0.9995) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 pFar = uInvProj * vec4(ndc, 1.0, 1.0);
  pFar /= pFar.w;
  vec3 rayView = normalize(pFar.xyz);
  vec3 rayWorld = normalize((uCamWorld * vec4(rayView, 0.0)).xyz);
  float viewZ = (uNear * uFar) / ((uFar - uNear) * depth - uFar);
  float rawDist = (-viewZ) / max(1e-4, -rayView.z);
  // Himmel/Mond-Quad liegt weit hinter der Nebelreichweite: kein Nebel, sonst
  // entsteht ein sichtbarer Kasten um das Mond-Rechteck.
  float fogK = 1.0 - smoothstep(${(FOG_MAX_DIST * 0.80).toFixed(1)}, ${FOG_MAX_DIST.toFixed(1)}, rawDist);
  if (fogK <= 0.001) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float dist = min(rawDist, ${FOG_MAX_DIST.toFixed(1)});

  float stepLen = dist / ${FOG_STEPS.toFixed(1)};
  float jitter = hash12(gl_FragCoord.xy + fract(uTime) * 13.0);
  vec3 scatter = vec3(0.0);
  float trans = 1.0;
  for (int i = 0; i < ${FOG_STEPS}; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = uCamPos + rayWorld * t;
    float h = max(0.0, p.y);
    float dens = uDensity * exp(-h * 0.95) * fogNoise(p);
    if (dens < 0.00001) continue;
    float od = dens * stepLen;
    // Mond: gerichtete Streuung (leicht vorwaerts)
    float cosM = dot(rayWorld, uMoonDir);
    float phaseM = 0.35 + 0.65 * pow(max(cosM, 0.0), 6.0);
    vec3 inM = uMoonCol * phaseM * 0.38;
    // Laterne: Punktlicht mit 1/(1+d^2)-Abfall
    vec3 toL = uLanternPos - p;
    float d2 = dot(toL, toL);
    float att = 1.0 / (1.0 + d2 * 0.30);
    float phaseL = 0.45 + 0.55 * pow(max(dot(rayWorld, normalize(toL)), 0.0), 4.0);
    vec3 inL = uLanternCol * att * phaseL * 2.6;
    vec3 inCol = inM + inL;
    scatter += trans * inCol * od;
    trans *= exp(-od * 0.55);
  }
  scatter *= fogK;
  trans = mix(1.0, trans, fogK);
  gl_FragColor = vec4(scatter, trans);
}
`;

export function createUltraPost(ctx: AppContext, opts: { ao: boolean; fog: boolean }) {
  const renderer = ctx.renderer;
  const scene = ctx.scene;
  const camera = ctx.camera;
  const size = ctx.lowRes as { w: number; h: number };
  let width = Math.max(1, size?.w ?? 1280);
  let height = Math.max(1, size?.h ?? 720);

  const needDepth = opts.ao || opts.fog;
  let gtao: GTAOPass | null = null;
  if (needDepth) {
    gtao = new GTAOPass(scene, camera, width, height);
    gtao.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.5,
      thickness: 1.0,
      distanceFallOff: 1.0,
      scale: 1.0,
      samples: 16,
    });
    gtao.updatePdMaterial({
      rings: 2,
      samples: 16,
      radius: 6,
      radiusExponent: 2,
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
    });
    (gtao as unknown as { output: number }).output = (GTAOPass as unknown as { OUTPUT: { Off: number } }).OUTPUT.Off;
    gtao.setSize(width, height);
  }

  // Volumetrischer Nebel: eigenes HalfFloat-Ziel (RGB Streuung, A Transmissionsrest).
  const fogRT = new THREE.WebGLRenderTarget(Math.max(1, width >> 1), Math.max(1, height >> 1), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  const fogUniforms = {
    tDepth: { value: null as THREE.Texture | null },
    uNear: { value: 0.5 },
    uFar: { value: 300 },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(0.4268, 0.065, 0.902).normalize() },
    uMoonCol: { value: new THREE.Vector3(0.50, 0.58, 0.70) },
    uLanternPos: { value: new THREE.Vector3() },
    uLanternCol: { value: new THREE.Vector3(1.0, 0.72, 0.49) },
    uResolution: { value: new THREE.Vector2(width >> 1, height >> 1) },
    uDensity: { value: 0.015 },
  };
  const fogMat = new THREE.ShaderMaterial({
    uniforms: fogUniforms,
    vertexShader: FOG_VERT,
    fragmentShader: FOG_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const fogMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fogMat);
  fogMesh.frustumCulled = false;
  const fogScene = new THREE.Scene();
  fogScene.add(fogMesh);
  const fogCam = new THREE.Camera();

  // AO vor dem Nebel-Pass in ein eigenes Ziel kopieren: der Nebel-Render
  // ueberschreibt sonst auf manchen Treibern Teile des Denoise-Ziels (dunkles
  // Rechteck auf dem Boden bei AO + Nebel).
  const aoCopyRT = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  const aoCopyMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null as THREE.Texture | null } },
    vertexShader: FOG_VERT,
    fragmentShader: `precision highp float; uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }`,
    depthTest: false,
    depthWrite: false,
  });
  const aoCopyMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), aoCopyMat);
  aoCopyMesh.frustumCulled = false;
  const aoCopyScene = new THREE.Scene();
  aoCopyScene.add(aoCopyMesh);
  const aoCopyCam = new THREE.Camera();

  let time = 0;
  let aoTexture: THREE.Texture | null = null;
  let fogTexture: THREE.Texture | null = null;
  const hooks: UltraPostHooks = {
    afterScene(r, cam, w, h) {
      // GTAO (Normals+Depth+AO+Denoise) zuerst — liefert auch die Tiefe fuer den Nebel.
      if (gtao) {
        (gtao as unknown as { render(...a: unknown[]): void }).render(r, null, null, 0, false);
        const depthTex = (gtao as unknown as { depthTexture?: THREE.Texture }).depthTexture ?? null;
        const pcam = cam as THREE.PerspectiveCamera;
        if (opts.ao) {
          const pd = (gtao as unknown as { pdRenderTarget?: THREE.WebGLRenderTarget }).pdRenderTarget;
          if (pd && opts.fog) {
            aoCopyMat.uniforms.tSrc.value = pd.texture;
            r.setRenderTarget(aoCopyRT);
            r.clear();
            r.render(aoCopyScene, aoCopyCam);
            aoTexture = aoCopyRT.texture;
          } else {
            aoTexture = pd ? pd.texture : null;
          }
        } else {
          aoTexture = null;
        }
        if (opts.fog && depthTex) {
          const lights = ctx.lighting.lights;
          const lantern = lights.lantern.position as THREE.Vector3;
          fogUniforms.tDepth.value = depthTex;
          fogUniforms.uNear.value = pcam.near;
          fogUniforms.uFar.value = pcam.far;
          fogUniforms.uInvProj.value.copy(cam.projectionMatrixInverse);
          fogUniforms.uCamWorld.value.copy(cam.matrixWorld);
          fogUniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
          fogUniforms.uTime.value = time;
          fogUniforms.uLanternPos.value.copy(lantern);
          const moon = lights.moon as THREE.DirectionalLight;
          const md = fogUniforms.uMoonDir.value as THREE.Vector3;
          md.copy(moon.position).sub(moon.target.position).normalize();
          r.setRenderTarget(fogRT);
          r.clear();
          r.render(fogScene, fogCam);
          fogTexture = fogRT.texture;
        } else {
          fogTexture = null;
        }
      }
      void w; void h;
    },
    get aoTexture() { return opts.ao ? aoTexture : null; },
    get aoStrength() { return opts.ao && aoTexture ? 0.85 : 0; },
    get fogTexture() { return opts.fog ? fogTexture : null; },
    get fogStrength() { return opts.fog && fogTexture ? 1.0 : 0; },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      gtao?.setSize(width, height);
      fogRT.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
      fogUniforms.uResolution.value.set(Math.max(1, width >> 1), Math.max(1, height >> 1));
      aoCopyRT.setSize(Math.max(1, width), Math.max(1, height));
    },
    dispose() {
      gtao?.dispose?.();
      fogRT.dispose();
      aoCopyRT.dispose();
      aoCopyMat.dispose();
      aoCopyMesh.geometry.dispose();
      fogMat.dispose();
      fogMesh.geometry.dispose();
    },
  };

  return {
    hooks,
    setTime(t: number) { time = t; },
    get stats() {
      return {
        ao: Boolean(opts.ao && aoTexture),
        fog: Boolean(opts.fog && fogTexture),
        width,
        height,
      };
    },
  };
}
