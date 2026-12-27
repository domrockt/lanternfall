/**
 * DEKO-Vorfuehrszene (?deko=1): alle Friedhofs-Stuecke aus public/v2/deko im
 * Mondlicht + warmer Laterne, gerendert mit dem echten three.js-Spielrenderer
 * (PostPipeline, ACES, Bloom, Nebel). ?deko=1&stueck=<name> zeigt ein Stueck
 * einzeln aus der Spielkamera-Perspektive (dist 17, tilt 50, fov 45).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PostPipeline } from "./post";
import { GAME_CAM_SPEC } from "./cameraSpec";
import { LichtVorrat } from "./licht/vorrat";

interface DekoLevels { nah: string; mittel?: string; fern?: string; }
interface DekoEntry {
  name: string;
  masse: { hoehe: number; breite: number; tiefe: number };
  stufen: DekoLevels;
  kollision?: { form: string; radius?: number; breite?: number; tiefe?: number };
  zustaende?: Record<string, { datei: string; hinweis?: string }>;
  vorderseite?: string;
  hinweise?: string;
  groundY?: number;
  loch?: { breite: number; tiefe: number };
  datei?: string;
}
interface DekoManifest { version: number; stuecke: Record<string, DekoEntry>; }

const BASE = new URL("/v2/deko/", location.origin).href;
const CAM_DIST = GAME_CAM_SPEC.dist;
const CAM_TILT = (GAME_CAM_SPEC.tiltDeg * Math.PI) / 180;
const CAM_FOV = GAME_CAM_SPEC.fov;

function makeMoonTex(): THREE.DataTexture {
  const S = 192;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - c) / c, dy = (y - c) / c;
    const r = Math.hypot(dx, dy);
    const disc = 1 - Math.min(1, Math.max(0, (r - 0.32) / 0.07));
    const discK = disc * disc * (3 - 2 * disc);
    const halo = r < 1 ? Math.pow(1 - r, 2.2) : 0;
    const crater = discK > 0
      ? 0.78 + 0.16 * Math.sin(dx * 11 + 1.2) * Math.cos(dy * 9 - 0.4) + 0.08 * Math.sin(dx * 23 - dy * 17)
      : 0;
    const a = Math.min(1, discK * crater * 0.8 + halo * 0.45);
    const lum = discK > 0.05 ? 210 + 35 * crater : 130 + 55 * halo;
    const o = (y * S + x) * 4;
    d[o] = Math.round(lum * 0.80); d[o + 1] = Math.round(lum * 0.89); d[o + 2] = Math.round(Math.min(255, lum * 1.05));
    d[o + 3] = Math.round(a * 255);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

function makeGlowTex(r = 255, g = 170, b = 95): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const rr = Math.hypot(x - c, y - c) / c;
    const a = rr >= 1 ? 0 : Math.pow(1 - rr, 2.4);
    const o = (y * S + x) * 4;
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = Math.round(a * 255);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(140, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(vec3(0.018,0.028,0.040), vec3(0.004,0.007,0.014), pow(h, 0.55));
        vec2 uv = vDir.xz / max(0.15, vDir.y + 0.35) * 1.8;
        float cl = fbm(uv * 1.4 + vec2(3.1, 1.7));
        float cloud = smoothstep(0.36, 0.74, cl);
        col = mix(col, vec3(0.045,0.060,0.080), cloud * (0.35 + 0.45 * (1.0 - h)));
        float glow = exp(-pow((h - 0.14) * 5.5, 2.0));
        col += vec3(0.012,0.020,0.030) * glow;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = "skydome";
  return m;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = url;
  });
}

async function makeGroundTexture(): Promise<THREE.CanvasTexture> {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2a261e";
  g.fillRect(0, 0, S, S);
  try {
    const [mud, moss] = await Promise.all([
      loadImage("/v2/textures/ground/mud/color.jpg"),
      loadImage("/v2/textures/ground/moss/color.jpg"),
    ]);
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      g.drawImage(mud, tx * S / 4, ty * S / 4, S / 4, S / 4);
    }
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    // moss patches blended in from a second tiled sample
    const mc = document.createElement("canvas");
    mc.width = mc.height = S;
    const mg = mc.getContext("2d")!;
    for (let ty = 0; ty < 5; ty++) for (let tx = 0; tx < 5; tx++) {
      mg.drawImage(moss, tx * S / 5, ty * S / 5, S / 5, S / 5);
    }
    const md = mg.getImageData(0, 0, S, S).data;
    const hash = (ix: number, iy: number): number => {
      let h = (ix * 374761393 + iy * 668265263) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const vnoise = (px: number, py: number): number => {
      const ix = Math.floor(px), iy = Math.floor(py);
      const fx = px - ix, fy = py - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy), c2 = hash(ix, iy + 1), d2 = hash(ix + 1, iy + 1);
      return a + (b - a) * ux + (c2 - a) * uy + (a - b - c2 + d2) * ux * uy;
    };
    const fbm = (px: number, py: number): number => {
      let s = 0, amp = 0.5, f = 1;
      for (let o = 0; o < 4; o++) { s += amp * vnoise(px * f, py * f); f *= 2.07; amp *= 0.5; }
      return s;
    };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = (fbm(x / 190, y / 190) - 0.42) * 2.6 + (fbm(x / 37 + 7, y / 37 + 3) - 0.5) * 0.5;
      const k = Math.max(0, Math.min(1, n));
      const o = (y * S + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        d[o + ch] = Math.round((d[o + ch] * (1 - k * 0.85) + md[o + ch] * k * 0.85) * 0.82);
      }
    }
    g.putImageData(img, 0, 0);
  } catch (e) { /* fallback colour */ }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function loadTex(url: string, srgb: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      resolve(t);
    }, undefined, reject);
  });
}

function buildGround(holes: Array<{ x: number; z: number; w: number; d: number }>, normalMap: THREE.Texture | null, groundTex: THREE.Texture): THREE.Mesh {
  const shape = new THREE.Shape();
  const R = 120;
  shape.moveTo(-R, -R); shape.lineTo(R, -R); shape.lineTo(R, R); shape.lineTo(-R, R); shape.closePath();
  for (const h of holes) {
    const p = new THREE.Path();
    p.moveTo(h.x - h.w / 2, h.z - h.d / 2);
    p.lineTo(h.x - h.w / 2, h.z + h.d / 2);
    p.lineTo(h.x + h.w / 2, h.z + h.d / 2);
    p.lineTo(h.x + h.w / 2, h.z - h.d / 2);
    p.closePath();
    shape.holes.push(p);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  // ShapeGeometry liegt in XY; auf XZ legen (y=0), UV aus Weltkoordinaten
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getY(i);
    pos.setXYZ(i, x, 0, z);
    uv[i * 2] = x / 6.5;
    uv[i * 2 + 1] = z / 6.5;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: groundTex,
    normalMap: normalMap || undefined,
    normalScale: normalMap ? new THREE.Vector2(0.7, 0.7) : undefined,
    roughness: 0.93, metalness: 0.0, color: 0xffffff, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "ground";
  return mesh;
}

const SHOWCASE_LAYOUT: Array<{ key: string; state?: string; x: number; z: number; rot?: number; y?: number; scale?: number }> = [
  { key: "gruft", x: -6.2, z: 3.2, rot: 0.18 },
  { key: "mausoleum", x: 6.4, z: 3.6, rot: -0.2 },
  { key: "eisentor", x: 0.0, z: 5.3, rot: 0 },
  { key: "sensenmann-denkmal", x: -0.1, z: 1.15, rot: 0 },
  { key: "weinender-engel", state: "pose1", x: -2.7, z: 0.75, rot: 0.35 },
  { key: "weinender-engel", state: "pose2", x: 2.7, z: 0.75, rot: -0.35 },
  { key: "weinender-engel", state: "pose3", x: -7.3, z: -0.5, rot: 0.45 },
  { key: "kopflose-heilige", x: 4.1, z: -0.5, rot: -0.25 },
  { key: "kniende-trauernde", x: -3.7, z: -0.9, rot: 0.25 },
  { key: "sarkophag", state: "zu", x: 5.9, z: -2.2, rot: 0.75 },
  { key: "sarkophag", state: "offen", x: 7.9, z: -1.1, rot: 0.45 },
  { key: "familiengrab", x: -8.0, z: -3.4, rot: 0.15 },
  { key: "grabglocke", x: -1.9, z: -2.3, rot: 0.1 },
  { key: "kindergrab", x: 0.7, z: -1.35, rot: -0.2 },
  { key: "beinhaus-nische", x: -9.7, z: 1.6, rot: 0.35 },
  { key: "wasserspeier", state: "a", x: 5.5, z: 0.9, rot: -0.45 },
  { key: "wasserspeier", state: "b", x: -5.4, z: 1.0, rot: 0.45 },
  { key: "grab-aufgebrochen", state: "a", x: -2.2, z: -4.2, rot: 0.05 },
  { key: "grab-aufgebrochen", state: "b", x: 2.1, z: -4.4, rot: -0.1 },
  { key: "grab-aufgebrochen", state: "c", x: 5.1, z: -4.6, rot: 0.15 },
  { key: "eisenspitzen", x: -9.7, z: 1.6, rot: 0.35, y: 2.0 },
  { key: "kerze", state: "an", x: -1.25, z: -3.95, rot: 0 },
  { key: "kerze", state: "aus", x: 0.95, z: -4.35, rot: 0.4 },
  { key: "kranz", x: -3.0, z: -1.8, rot: 0.2 },
  { key: "kette", x: 2.2, z: 1.6, rot: 0.6 },
  { key: "schaufel", x: 3.6, z: -3.2, rot: 1.1 },
  { key: "laterne-rest", x: -5.2, z: -0.9, rot: 0.5 },
  { key: "kraehe", x: 0.55, z: -3.55, rot: -0.5 },
  { key: "vase", x: -2.4, z: 2.0, rot: 0.2 },
  { key: "schaedel", x: 0.0, z: -4.2, rot: 0.6 },
  { key: "spinnweben", x: 1.75, z: 3.75, rot: 0.04, y: 1.05, scale: 5.5 },
];

function glbUrl(entry: DekoEntry, state?: string): string {
  if (state && entry.zustaende && entry.zustaende[state]) return BASE + entry.zustaende[state].datei;
  return BASE + (entry.stufen?.nah || entry.datei || "");
}

async function loadGlb(loader: GLTFLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => loader.load(url, (g) => resolve(g.scene), undefined, reject));
}

function prepObject(root: THREE.Object3D, webGlow = false): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const sm = mat as THREE.MeshStandardMaterial;
      if (sm.map) sm.map.anisotropy = 4;
      if (sm.normalMap) sm.normalMap.anisotropy = 4;
      sm.envMapIntensity = 0.9;
      if (sm.transparent || sm.alphaTest > 0) {
        m.castShadow = false;
        m.receiveShadow = false;
        // Halbtransparentes Fadenwerk (Spinnweben) in der Vorfuehrszene kuehl
        // und hell genug halten, damit es nicht im warmen Laternenlicht verschwindet.
        if (webGlow && sm.map) {
          sm.emissive = new THREE.Color(0xa8b4c0);
          sm.emissiveMap = sm.map;
          sm.emissiveIntensity = 0.72;
        }
      }
    }
  });
}

export async function startDekoScene(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const stueck = q.get("stueck");
  const stateParam = q.get("zustand") || undefined;
  const drehParam = Number(q.get("dreh") || 0);
  const wq = Number(q.get("w"));
  const hq = Number(q.get("h"));
  const W = Number.isFinite(wq) && wq > 0 ? Math.floor(wq) : window.innerWidth;
  const H = Number.isFinite(hq) && hq > 0 ? Math.floor(hq) : window.innerHeight;
  // K151-Beleg: optional Tablet-Profil (niedrigere interne Aufloesung + Tablet-Post)
  const tablet = q.get("quality") === "tablet";
  const resRaw = Number(q.get("res"));
  const res = Number.isFinite(resRaw) && resRaw > 0 ? Math.min(1, resRaw) : (tablet ? 0.5 : 1);
  const RW = Math.max(1, Math.round(W * res));
  const RH = Math.max(1, Math.round(H * res));
  const loadEl = document.getElementById("lf-loading");
  if (loadEl) loadEl.style.display = "none";
  document.body.style.margin = "0";
  document.body.style.background = "#06070c";
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(RW, RH, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a121c, 0.027);
  scene.add(makeSkyDome());
  const camera = new THREE.PerspectiveCamera(CAM_FOV, RW / RH, 0.05, 300);
  scene.add(camera);

  // Mond + Himmelsscheibe an der Kamera (wie cameraRig im Spiel)
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeMoonTex(), transparent: true, opacity: 0.72, depthTest: false, depthWrite: false, fog: false,
  }));
  moonSprite.position.set(-0.78, 0.50, -3.2);
  moonSprite.scale.set(0.44, 0.44, 1);
  moonSprite.renderOrder = 20;
  camera.add(moonSprite);

  // Licht wie im Spiel (LIGHT_RIG: Mond kalt, Laterne warm, Hemisphere)
  const hemi = new THREE.HemisphereLight(0x4a7aa6, 0x1c1714, 0.85);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x9cc0ff, 4.8);
  moon.position.set(0.55 * 30, 0.78 * 30, 0.45 * 30);
  moon.target.position.set(0, 0, 2);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -16; moon.shadow.camera.right = 16;
  moon.shadow.camera.top = 16; moon.shadow.camera.bottom = -16;
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 90;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.025;
  scene.add(moon); scene.add(moon.target);
  const fill = new THREE.DirectionalLight(0x8fb0d8, 1.15);
  fill.position.set(-10, 12, -18);
  scene.add(fill);

  const glowTex = makeGlowTex();
  const vorrat = new LichtVorrat(scene, 4);
  const lanternLights: Array<{ pos: THREE.Vector3; base: number; dist: number; ph: number }> = [];
  function addLantern(x: number, y: number, z: number, intensity = 48, dist = 15): void {
    lanternLights.push({ pos: new THREE.Vector3(x, y, z), base: intensity, dist, ph: lanternLights.length * 1.7 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
    sp.position.set(x, y, z);
    sp.scale.set(1.0, 1.0, 1);
    scene.add(sp);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
    core.position.set(x, y, z);
    scene.add(core);
  }

  const normalMap = await loadTex("/v2/textures/ground/mud/normal.jpg", false).catch(() => null);
  if (normalMap) normalMap.repeat.set(18, 18);
  const groundTex = await makeGroundTexture();

  const manifest: DekoManifest = await fetch(new URL("/v2/deko/deko.json", location.origin).href).then((r) => r.json());
  const loader = new GLTFLoader();

  if (stueck) {
    const entry = manifest.stuecke[stueck];
    if (!entry) { console.error("DEKO: unbekanntes Stueck", stueck); return; }
    const state = stateParam && entry.zustaende && entry.zustaende[stateParam] ? stateParam : undefined;
    const lodParam = q.get("lod");
    const lodKey = lodParam === "mittel" || lodParam === "fern" ? lodParam : "nah";
    const url = !state && lodKey !== "nah" && entry.stufen?.[lodKey]
      ? BASE + entry.stufen[lodKey] : glbUrl(entry, state);
    const obj = await loadGlb(loader, url);
    prepObject(obj);
    // Vorderseite (+Z) zur Kamera (Kamera steht bei -Z und blickt nach +Z)
    obj.rotation.y = Math.PI;
    scene.add(obj);
    const { hoehe: h, breite: bw, tiefe: d } = entry.masse;
    const gy = entry.groundY || 0;
    if (gy > 0) obj.position.y = -gy;
    const holes = gy > 0 ? [{ x: 0, z: 0, w: (entry.loch?.breite ?? bw * 0.58) - 0.02, d: (entry.loch?.tiefe ?? d * 0.70) - 0.02 }] : [];
    scene.add(buildGround(holes, normalMap, groundTex));
    // Einzelbild (K107): ganze Silhouette inkl. Sockel/Stufen/Aussentreppe ins Bild ruecken.
    const box = new THREE.Box3().setFromObject(obj);
    const target = box.getCenter(new THREE.Vector3());
    const tilt = CAM_TILT;
    const dir = new THREE.Vector3(0, Math.sin(tilt), -Math.cos(tilt));
    const distParam = Number(q.get("dist"));
    const fixedDist = Number.isFinite(distParam) && distParam > 0;
    let dist = fixedDist ? distParam : Math.max(0.55, Math.max(h, bw * 0.85, d * 0.85) * 1.42 + 0.14);
    const place = (dd: number): void => {
      camera.position.copy(target).addScaledVector(dir, dd);
      camera.lookAt(target);
      camera.fov = CAM_FOV;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    };
    if (!fixedDist) {
      const corners: THREE.Vector3[] = [];
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
      for (let iter = 0; iter < 6; iter++) {
        place(dist);
        let maxN = 0;
        for (const c of corners) {
          const v = c.clone().project(camera);
          maxN = Math.max(maxN, Math.abs(v.x), Math.abs(v.y));
        }
        const want = 0.86;
        if (Math.abs(maxN - want) < 0.01 || maxN < 1e-4) break;
        dist = Math.max(0.55, dist * (maxN / want));
      }
    }
    place(dist);
    // Laterne schraeg vor dem Stueck, Mond von links oben (Skala folgt der Stueckgroesse).
    // ?licht=neutral: kuehles Studio-Licht statt warmer Laterne (Bein/Spinnweben nicht orange/rosa).
    if (q.get("licht") === "neutral") {
      const key = new THREE.DirectionalLight(0xf6f3ec, 1.5);
      key.position.set(-Math.max(1.5, bw * 1.6), Math.max(2.4, h * 1.9), -Math.max(2.4, d * 2.2));
      key.target.position.set(0, h * 0.5, 0);
      scene.add(key); scene.add(key.target);
      const fillN = new THREE.DirectionalLight(0xd6dfe8, 0.45);
      fillN.position.set(Math.max(2.0, bw * 1.5), Math.max(1.6, h * 1.2), -Math.max(1.2, d * 1.2));
      fillN.target.position.set(0, h * 0.45, 0);
      scene.add(fillN); scene.add(fillN.target);
      hemi.intensity = 0.32;
      moon.intensity = 0.85;
      fill.intensity = 0.36;
    } else {
      const lz = -Math.max(0.35, d * 0.75 + 0.22) - Math.max(0.18, h * 0.22);
      const lint = Math.min(20, 1.2 + dist * 1.8);
      addLantern(-Math.max(0.22, bw * 0.62), Math.min(1.7, Math.max(0.14, h * 0.42)), lz, lint, Math.max(3.5, dist * 2.0));
    }
    moon.target.position.set(0, 0, 0);
    const mb = Math.max(4.5, Math.max(h, bw, d) * 1.5);
    moon.shadow.camera.left = -mb;
    moon.shadow.camera.right = mb;
    moon.shadow.camera.top = mb;
    moon.shadow.camera.bottom = -mb;
    moon.shadow.camera.updateProjectionMatrix();
  } else {
    // Vorfuehrszene: alle Stuecke im Mondlicht
    const placed: Array<{ x: number; z: number; w: number; d: number }> = [];
    for (const item of SHOWCASE_LAYOUT) {
      const entry = manifest.stuecke[item.key];
      if (!entry) continue;
      let state = item.state;
      if (state && (!entry.zustaende || !entry.zustaende[state])) {
        if (entry.zustaende && Object.keys(entry.zustaende).length) state = Object.keys(entry.zustaende)[0];
        else state = undefined;
      }
      const url = glbUrl(entry, state);
      try {
        const obj = await loadGlb(loader, url);
        prepObject(obj, item.key === "spinnweben");
        obj.rotation.y = Math.PI + (item.rot || 0);
        const gy = entry.groundY || 0;
        obj.position.set(item.x, (item.y || 0) - gy, item.z);
        if (item.scale) obj.scale.setScalar(item.scale);
        scene.add(obj);
        if (gy > 0) placed.push({ x: item.x, z: item.z, w: (entry.loch?.breite ?? entry.masse.breite * 0.58) - 0.02, d: (entry.loch?.tiefe ?? entry.masse.tiefe * 0.70) - 0.02 });
      } catch (e) { console.warn("DEKO: fehlt", item.key, state, e); }
    }
    scene.add(buildGround(placed, normalMap, groundTex));
    // Hintergrund-Deko aus der Umgebungs-Spur (nur Kulisse der Vorfuehrszene, nicht Teil von deko.json)
    const backdrop: Array<[string, number, number, number, number]> = [
      ["/v2/props-v3/baum-a.glb", -11.5, 0, 10.5, 0.4],
      ["/v2/props-v3/baum-b.glb", 11.0, 0, 10.0, -0.7],
    ];
    for (const [url, bx, by, bz, ry] of backdrop) {
      try {
        const o = await loadGlb(loader, url);
        prepObject(o);
        o.position.set(bx, by, bz);
        o.rotation.y = ry;
        scene.add(o);
      } catch (e) { /* Kulisse optional */ }
    }
    // warme Laterne am Platzrand (Spielposition vor dem Helden)
    addLantern(-0.5, 1.15, -2.1, 58, 18);
    addLantern(5.0, 1.0, 2.4, 14, 9);
    // Spielkamera: dist 17, tilt 50, fov 45
    const ty = 1.25;
    camera.position.set(0, ty + Math.sin(CAM_TILT) * CAM_DIST, 0.6 - Math.cos(CAM_TILT) * CAM_DIST);
    camera.lookAt(0, ty, 0.6);
    camera.fov = CAM_FOV;
    camera.updateProjectionMatrix();
    moon.target.position.set(0, 0, 1.0);
  }

  const post = new PostPipeline(renderer, RW, RH, tablet ? 2 : 4, tablet);
  post.setDofEnabled(!stueck);
  // Tastatur: A/D schwenken (Vorfuehrszene) bzw. drehen (Einzelstueck), W/S Zoom
  const keys = new Set<string>();
  window.addEventListener("keydown", (e) => keys.add(e.code));
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  let yaw = Number.isFinite(drehParam) ? drehParam : 0;
  let zoom = 1;
  const showcaseTarget = new THREE.Vector3(0, 1.25, 0.6);
  let pieceObj: THREE.Object3D | null = null;
  if (stueck) {
    pieceObj = scene.children.find((o) => o.type === "Group" && o !== camera) as THREE.Object3D | undefined || null;
  }
  let frames = 0;
  const t0 = performance.now();
  let lastT = t0;
  const loop = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const t = (now - t0) / 1000;
    for (let i = 0; i < lanternLights.length; i++) {
      const L = lanternLights[i];
      vorrat.melde({
        id: `deko-laterne-${i}`,
        pos: L.pos,
        farbe: 0xff9a4a,
        staerke: L.base * (1 + 0.07 * Math.sin(t * 7.3 + L.ph) + 0.04 * Math.sin(t * 13.1 + L.ph * 2.1)),
        reichweite: L.dist,
        vorrang: 1.0,
      });
    }
    vorrat.update(dt, camera);
    const turn = (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0);
    const move = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
    if (stueck) {
      yaw += turn * 0.02;
      if (pieceObj) pieceObj.rotation.y = Math.PI + yaw;
    } else {
      yaw += turn * 0.012;
      zoom = Math.min(1.25, Math.max(0.72, zoom - move * 0.008));
      const dist = CAM_DIST * zoom;
      camera.position.set(showcaseTarget.x + Math.sin(yaw) * Math.cos(CAM_TILT) * dist,
                          showcaseTarget.y + Math.sin(CAM_TILT) * dist,
                          showcaseTarget.z - Math.cos(yaw) * Math.cos(CAM_TILT) * dist);
      camera.lookAt(showcaseTarget);
    }
    post.render(scene, camera, t);
    frames++;
    (window as unknown as Record<string, unknown>).__deko = { frames, ready: true, stueck: stueck || "alle" };
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
