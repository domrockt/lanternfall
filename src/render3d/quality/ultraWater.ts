/** Ultra: echte Planspiegelung im Teich — Spiegelszene (halbe Aufloesung)
 *  in eine RenderTarget, im Wasser-Material Fresnel-gewichtet gemischt. */
import * as THREE from "three";
import type { AppContext } from "../app/context";

interface WaterUniforms {
  tReflection: { value: THREE.Texture };
  uReflRes: { value: THREE.Vector2 };
  uReflTime: { value: number };
  uReflStrength: { value: number };
}

export function createUltraWater(ctx: AppContext) {
  const ponds: THREE.Mesh[] = [];
  const foundMats: THREE.MeshPhysicalMaterial[] = [];
  let waterY = 0;
  ctx.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.name === "ort-pond") {
      ponds.push(mesh);
      if (foundMats.length === 0) {
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        if (mat && (mat as THREE.Material).isMaterial) foundMats.push(mat);
      }
      mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) waterY = mesh.geometry.boundingBox.max.y;
    }
  });
  const waterMat: THREE.MeshPhysicalMaterial | null = foundMats[0] ?? null;

  const initSize = ctx.lowRes as { w?: number; h?: number } | undefined;
  const reflectionRT = new THREE.WebGLRenderTarget(
    Math.max(1, Math.round((initSize?.w ?? 1280) * 0.5)),
    Math.max(1, Math.round((initSize?.h ?? 720) * 0.5)),
    {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  const uniforms: WaterUniforms = {
    tReflection: { value: reflectionRT.texture },
    uReflRes: { value: new THREE.Vector2(initSize?.w ?? 1280, initSize?.h ?? 720) },
    uReflTime: { value: 0 },
    uReflStrength: { value: 0.72 },
  };
  const reflectionCam = new THREE.PerspectiveCamera();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(waterY - 0.01));
  const tmpDir = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  if (waterMat) {
    const mat = waterMat;
    // Teichgeometrie ist von oben gesehen rueckseitig gewickelt; Ultra rendert
    // die Wasserflaeche beidseitig (PC/Tablet bleiben unveraendert).
    mat.side = THREE.DoubleSide;
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
      prevCompile.call(mat, shader, renderer);
      shader.uniforms.tReflection = uniforms.tReflection;
      shader.uniforms.uReflRes = uniforms.uReflRes;
      shader.uniforms.uReflTime = uniforms.uReflTime;
      shader.uniforms.uReflStrength = uniforms.uReflStrength;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "void main() {",
          "uniform sampler2D tReflection;\nuniform vec2 uReflRes;\nuniform float uReflTime;\nuniform float uReflStrength;\nvoid main() {",
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          {
            float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
            float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);
            vec2 ruv = gl_FragCoord.xy / max(uReflRes, vec2(1.0));
            float w1 = sin(ruv.y * 95.0 + uReflTime * 1.25) * 0.0022;
            float w2 = cos(ruv.x * 70.0 - uReflTime * 0.95) * 0.0018;
            vec3 refl = texture2D(tReflection, clamp(ruv + vec2(w1, w2), vec2(0.001), vec2(0.999))).rgb;
            outgoingLight = mix(outgoingLight, refl * vec3(0.82, 0.88, 0.96), fres * uReflStrength);
          }
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => "ultra-pond-water";
    mat.needsUpdate = true;
  }

  function resize(width: number, height: number): void {
    uniforms.uReflRes.value.set(Math.max(1, width), Math.max(1, height));
    reflectionRT.setSize(Math.max(1, Math.round(width * 0.5)), Math.max(1, Math.round(height * 0.5)));
  }

  function renderReflection(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, time: number): void {
    if (!waterMat || ponds.length === 0) return;
    uniforms.uReflTime.value = time;
    camera.updateMatrixWorld();
    camera.getWorldDirection(tmpDir);
    tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    tmpPos.copy(camera.position);
    reflectionCam.position.set(tmpPos.x, 2 * waterY - tmpPos.y, tmpPos.z);
    reflectionCam.up.set(tmpUp.x, -tmpUp.y, tmpUp.z);
    reflectionCam.lookAt(tmpPos.x + tmpDir.x, (2 * waterY - tmpPos.y) - tmpDir.y, tmpPos.z + tmpDir.z);
    reflectionCam.near = camera.near;
    reflectionCam.far = camera.far;
    reflectionCam.projectionMatrix.copy(camera.projectionMatrix);
    reflectionCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    reflectionCam.updateMatrixWorld(true);

    const vis = ponds.map((m) => m.visible);
    for (const m of ponds) m.visible = false;
    const oldPlanes = renderer.clippingPlanes;
    renderer.clippingPlanes = [clipPlane];
    const oldTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(reflectionRT);
    renderer.clear();
    renderer.render(ctx.scene, reflectionCam);
    renderer.setRenderTarget(oldTarget);
    renderer.clippingPlanes = oldPlanes;
    for (let i = 0; i < ponds.length; i++) ponds[i].visible = vis[i];
  }

  return {
    resize,
    renderReflection,
    get pondCount() { return ponds.length; },
    get patched() { return Boolean(waterMat); },
    dispose(): void {
      reflectionRT.dispose();
    },
  };
}
