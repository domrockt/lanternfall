/**
 * Post-Pipeline für den HD-2D-Spike (Leitfaden §5.3 / §10).
 *
 * Pipeline pro Frame:
 *   Szene → Low-Res-RT (640×360, Nearest)
 *   → Bright-Pass (1/4 Auflösung) → Blur H → Blur V   (Bloom, nur helle/Emissive-Pixel)
 *   → Composite auf den Canvas: Szene + Bloom + Tiefenunschärfe (Tilt-Shift, 1 Pass,
 *     halbe Bandauflösung wäre Mobile-Variante — hier 1 Pass in Low-Res)
 * Ganzzahlige Hochskalierung passiert per CSS (image-rendering: pixelated, main.ts).
 *
 * Hinweis Spike: der Bright-Pist-Threshold approximiert die Emissive-Maske
 * (Laternenweiß, Glut, Magie). Echte Emissive-Channel kommen mit den
 * Billboard-Shadern in der Anbindungs-Karte.
 */
import * as THREE from "three";

const BLOOM_SCALE = 0.25; // Bloom auf 1/4 Auflösung — §10

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(c.rgb * max(l - uThreshold, 0.0), 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uDir; // Texel-Schritt in UV
varying vec2 vUv;
void main() {
  vec3 acc = texture2D(tSrc, vUv).rgb * 0.227;
  acc += texture2D(tSrc, vUv + uDir * 1.3846).rgb * 0.316;
  acc += texture2D(tSrc, vUv - uDir * 1.3846).rgb * 0.316;
  acc += texture2D(tSrc, vUv + uDir * 3.2308).rgb * 0.070;
  acc += texture2D(tSrc, vUv - uDir * 3.2308).rgb * 0.070;
  gl_FragColor = vec4(acc, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uTexel;      // 1 / Low-Res-Auflösung
uniform float uBloom;
varying vec2 vUv;

void main() {
  vec3 scene = texture2D(tScene, vUv).rgb;

  // Tiefenunschärfe (HD-2D-Tilt-Shift): oberer/unterer Bildrand weich, Mitte scharf.
  // 1 Pass, 5 vertikale Taps — Mobile-Variante (§6.2).
  vec3 blur = texture2D(tScene, vUv).rgb * 0.30;
  blur += texture2D(tScene, vUv + vec2(0.0, uTexel.y * 1.5)).rgb * 0.24;
  blur += texture2D(tScene, vUv - vec2(0.0, uTexel.y * 1.5)).rgb * 0.24;
  blur += texture2D(tScene, vUv + vec2(0.0, uTexel.y * 3.0)).rgb * 0.11;
  blur += texture2D(tScene, vUv - vec2(0.0, uTexel.y * 3.0)).rgb * 0.11;
  float band = smoothstep(0.26, 0.46, abs(vUv.y - 0.5));
  vec3 color = mix(scene, blur, band * 0.8); // Tilt-Shift kräftiger (K3 Hebel 3)

  // Bloom nur aus hellen/emissiven Flächen
  color += texture2D(tBloom, vUv).rgb * uBloom;

  // linear → sRGB (Szene wurde linear in die RT gerendert)
  color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
  gl_FragColor = vec4(color, 1.0);
}
`;

/** Fullscreen-Quad ohne Abhängigkeit zu three/examples (Bundle, Mobile). */
class FullscreenQuad {
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.Camera();

  constructor(material: THREE.Material) {
    this.mesh.material = material;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export class PostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private sceneRT: THREE.WebGLRenderTarget;
  private bloomA: THREE.WebGLRenderTarget;
  private bloomB: THREE.WebGLRenderTarget;
  private brightQuad: FullscreenQuad;
  private blurQuad: FullscreenQuad;
  private compositeQuad: FullscreenQuad;
  private bloomEnabled = true;
  private width: number;
  private height: number;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;

    const opts: THREE.RenderTargetOptions = {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      generateMipmaps: false,
    };
    this.sceneRT = new THREE.WebGLRenderTarget(width, height, opts);
    const bw = Math.max(1, Math.round(width * BLOOM_SCALE));
    const bh = Math.max(1, Math.round(height * BLOOM_SCALE));
    const bloomOpts: THREE.RenderTargetOptions = { ...opts, depthBuffer: false };
    this.bloomA = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    this.bloomB = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);

    this.brightQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: {
        tSrc: { value: null },
        uThreshold: { value: 0.72 },
      },
      depthTest: false,
      depthWrite: false,
    }));
    this.blurQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tSrc: { value: null },
        uDir: { value: new THREE.Vector2() },
      },
      depthTest: false,
      depthWrite: false,
    }));
    this.compositeQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uBloom: { value: 0.9 },
      },
      depthTest: false,
      depthWrite: false,
    }));
  }

  /** Bloom an/aus („aus, wenn teuer“ — K4 entscheidet anhand renderer.info/Frame-Zeit). */
  setBloomEnabled(on: boolean): void {
    this.bloomEnabled = on;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.sceneRT.setSize(width, height);
    const bw = Math.max(1, Math.round(width * BLOOM_SCALE));
    const bh = Math.max(1, Math.round(height * BLOOM_SCALE));
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;

    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    if (this.bloomEnabled) {
      // Bright-Pass → bloomA
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      bm.uniforms.tSrc.value = this.sceneRT.texture;
      r.setRenderTarget(this.bloomA);
      this.brightQuad.render(r);

      // Blur H → bloomB, Blur V → bloomA
      const blm = this.blurQuad.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.bloomA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(1 / this.bloomA.width, 0);
      r.setRenderTarget(this.bloomB);
      this.blurQuad.render(r);

      blm.uniforms.tSrc.value = this.bloomB.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.bloomA.height);
      r.setRenderTarget(this.bloomA);
      this.blurQuad.render(r);
    }

    // Composite → Canvas (Low-Res; Hochskalierung per CSS nearest)
    const cm = this.compositeQuad.mesh.material as THREE.ShaderMaterial;
    cm.uniforms.tScene.value = this.sceneRT.texture;
    cm.uniforms.tBloom.value = this.bloomEnabled ? this.bloomA.texture : this.sceneRT.texture;
    cm.uniforms.uBloom.value = this.bloomEnabled ? 0.9 : 0.0;
    r.setRenderTarget(null);
    this.compositeQuad.render(r);
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.bloomA.dispose();
    this.bloomB.dispose();
    this.brightQuad.dispose();
    this.blurQuad.dispose();
    this.compositeQuad.dispose();
  }
}
