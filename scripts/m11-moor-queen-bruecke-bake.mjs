#!/usr/bin/env node
/**
 * m11-assets-moor-queen-bruecke — Atlas-Bake der moor_queen aus der Forge-GLB
 * in die Boss-Atlas-Konvention (8 Richtungen × 8 Frames, Zelle 128 px, 1024²).
 *
 *   node scripts/m11-moor-queen-bruecke-bake.mjs
 *
 * Warum nicht `assetforge.py submit`? Der Schmiede-Worker läuft auf Doms PC und
 * ist seit 2026-12-01 ~14:59Z offline; der Job 20261202-070631-boss-moor-queen-b4cf
 * (Rezept im Repo, move=hop) steht seither in ~/games/.assetforge/queue/.
 * Vorhanden und art-director-abgenommen (AD 4,25/5, Lane
 * m11-assets-moorkoenig-prop-anim) ist die Forge-GLB 20261130-115630-moor-queen-85e3.
 * Dieser Bake rendert daraus die Boss-Atlas-Konvention — gleiche Zellgröße,
 * gleiche Bild-Konvention (Zeile = Richtung, Spalte = Frame) und Paletten-Snap
 * wie die PASS-Bosse (scripts/m11-boss-atlas-rerender-probe.mjs, bone_lord).
 *
 * Ergebnis:
 *   public/v2/bosses/moor_queen/atlas.png           1024² Albedo, 8×8×128
 *   public/v2/bosses/moor_queen/atlas_normal.png     512² Normal (view-space)
 *   public/v2/bosses/moor_queen/atlas_emissive.png   512² Emissive-Maske
 * Belege (Kontaktbogen + bake.json) → ~/games/.evidence/m11-assets-moor-queen-bruecke/
 *
 * Kein Griff in src/**. Keine FPS-Messung → kein flock.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, resolve } from "node:path";
import process from "node:process";

const WORKDIR = resolve(import.meta.dirname, "..");
const GLB = join(WORKDIR, "public/v2/enemies/moor-queen/model.glb");
const OUT_DIR = join(WORKDIR, "public/v2/bosses/moor_queen");
const EVIDENCE = join(homedir(), "games/.evidence/m11-assets-moor-queen-bruecke");
const RECIPE = JSON.parse(readFileSync(join(WORKDIR, "assets/recipes/bosses/moor_queen.json"), "utf8"));

const CELL = 128;
const DIRS = 8;
const FRAMES = 8;
const HEIGHT_M = 2.5; // WORLD_HEIGHT_M.moor_queen
const HOP_AMP = (RECIPE.hop_amp ?? 0.1) * HEIGHT_M; // 0,25 m
const SQUASH = RECIPE.squash ?? 0.12;
/** Füllgrad wie bone_lord/hollow_king: Inhalt ~0,90 der Zelle (gemessen: bone_lord
 *  Medianhöhe 111 px bei 128 px Zelle; 0,84 ergab nur 95 px, weil Hop/Squash die
 *  Figur zusätzlich staucht). */
const FIT_FRACTION = 0.9;
/** Sockel-Anteil der Modellhöhe, der aus dem Bild fällt (Moos-Sockel der GLB;
 *  AD-Bake-5: 15 % der Figurhöhe, 66 px breit in jeder Zelle). */
const BASE_BAND = 0.11;
/** Ziel-Füllgrad der KÖRPERHÖHE (ohne Sockel) in der Zelle. bone_lord 0,94. */
const BODY_FILL = 0.9;
/** Belichtungs-Gain vor dem Paletten-Snap. Der Boss-Shader rechnet
 *  pow(c.rgb, 2.2) * light (0,25-0,8) und gibt ohne Gamma-Encode aus — dunkles
 *  Moos stirbt dort. Die PASS-Bosse liegen als helle Palette-Farben im Sheet
 *  (bone_lord: bone/boneLight/hotRed); ohne Lift rendert die Moorkönigin fast
 *  schwarz (Beleg before-lift in der Lane-Doku). */
const EXPOSURE = 1.85;

const log = (m) => console.log(`[moor-queen-bake] ${m}`);

if (!existsSync(GLB)) {
  log(`FAIL: GLB fehlt: ${GLB}`);
  process.exit(1);
}

// --- statischer Server (node_modules + public) --------------------------------
const MIME = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".html": "text/html",
};
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let p = null;
  if (url.pathname.startsWith("/node_modules/")) p = join(WORKDIR, url.pathname);
  else if (url.pathname.startsWith("/pub/")) p = join(WORKDIR, "public", url.pathname.slice("/pub/".length));
  if (!p || !existsSync(p)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "content-type": MIME[extname(p)] ?? "application/octet-stream",
    "access-control-allow-origin": "*",
  });
  res.end(readFileSync(p));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const PORT = server.address().port;

const pageHtml = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">
{"imports":{
 "three":"http://127.0.0.1:${PORT}/node_modules/three/build/three.module.js",
 "three/addons/":"http://127.0.0.1:${PORT}/node_modules/three/examples/jsm/"
}}
</script>
<style>body{margin:0;background:transparent}</style></head><body>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CELL = ${CELL}, DIRS = ${DIRS}, FRAMES = ${FRAMES}, H = ${HEIGHT_M};
const HOP = ${HOP_AMP}, SQUASH = ${SQUASH}, FIT = ${FIT_FRACTION}, EXPOSURE = ${EXPOSURE}, BASE_BAND = ${BASE_BAND}, BODY_FILL = ${BODY_FILL};
// Palette (src/palette.ts, 32 Farben) — gleiche Snap-Stufe wie postprocessBoss.
const PAL = [
 [0x06,0x07,0x0c],[0x0a,0x0e,0x16],[0x10,0x17,0x24],[0x17,0x20,0x2e],
 [0x1e,0x2a,0x3a],[0x2a,0x35,0x47],[0x3a,0x4a,0x5c],[0x4e,0x5f,0x6e],
 [0x6b,0x7c,0x86],[0x8f,0xa0,0xa6],[0xb8,0xc4,0xc2],[0xd9,0xdd,0xcd],
 [0xf2,0xed,0xd8],[0xff,0xf8,0xe6],[0x2b,0x14,0x10],[0x4d,0x22,0x14],
 [0x7a,0x33,0x1a],[0xa8,0x4a,0x21],[0xcf,0x6b,0x26],[0xef,0x91,0x30],
 [0xff,0xb8,0x4d],[0xff,0xd7,0x7a],[0xff,0xee,0xb0],[0x3d,0x12,0x20],
 [0x7a,0x1f,0x2e],[0xb8,0x30,0x3f],[0xe4,0x57,0x4d],[0xff,0x8a,0x6b],
 [0x16,0x26,0x1e],[0x22,0x38,0x2a],[0x3d,0x5a,0x38],[0x6f,0x9b,0x58],
];
// Glut/Augen-Familie für die Emissive-Maske (PAL 18..22).
const GLOW = new Set([18,19,20,21,22]);
// Für die Moorkönigin erlaubte Palette-Familien: Nacht/Ink (0-3,6,7), Glut/Gold
// (14-22), Blut (23,25), Moos (28-31). Knochen-/Dunst-Töne (8-13), Stahl (4,5)
// und fleshWarm (27) sind AUS — sie erzeugten nach dem Belichtungs-Lift weiße
// und rote Sprenkel auf Körper und Moos-Sockel (Bake 1, siehe Lane-Doku).
const ALLOWED = new Set([0,1,2,3,6,7,14,15,16,17,18,19,20,21,22,23,24,25,26,28,29,30,31]);
// Körper OHNE Glut/Gold (18-22): die helle Brust-/Hautstelle der GLB fiel sonst in
// den Glut-Zweig und leuchtete im Shader als Emissive-Maske (Beleg: orange Brust in
// ~/games/.evidence/.../after4-visual-moor_queen-1280x720.png). Nur die Kopf-/
// Kronen-Zone darf Glut treffen (Krone + Bernsteinaugen), der Körper bleibt
// Moos/Nacht/Blut.
const ALLOWED_BODY = new Set([0,1,2,3,6,7,14,15,16,17,23,24,25,26,28,29,30,31]);
// Untere Zellhälfte: nur Moos + Nacht/Ink. Die Moos-Sockel-Textur der GLB hat
// braune Sprenkel, die sonst als Glut-Familie durchschlagen (Bake 1/2: rote
// Konfetti-Punkte auf dem Sockel = AD-Killer "no speckles").
const ALLOWED_LOWER = new Set([0,1,2,3,6,7,28,29,30,31]);
/** Kopf-/Kronen-Zone (Anteil der Zellhöhe von oben): hier ist Glut erlaubt. */
const CROWN_ZONE = 0.34;

function snapToPalette(r,g,b,lowerHalf,crownZone){
  // gewichtete Distanz (Grün stärker, Blau schwächer) — hält Moos im Moos-Zweig
  const set = lowerHalf ? ALLOWED_LOWER : crownZone ? ALLOWED : ALLOWED_BODY;
  let best=30, bd=1e18;
  for(let i=0;i<PAL.length;i++){
    if(!set.has(i)) continue;
    const dr=r-PAL[i][0], dg=g-PAL[i][1], db=b-PAL[i][2];
    const d=dr*dr*1.0+dg*dg*1.6+db*db*0.55;
    if(d<bd){bd=d;best=i;}
  }
  return best;
}

/**
 * Hop-Loop über FRAMES: lift = HOP/2 · (1 − cos 2πt) — 8 klar verschiedene Posen
 * (AD-Befund Bake 5: max(0,sin) ergab für Frame 4–7 exakt Frame 0 → halbe
 * Loop-Totzeit). Dazu ein Gier-Wackeln ±2,5°, damit auch benachbarte Richtungen
 * unterscheidbar bleiben (bone_lord: 2 600–4 000 px Diff je Nachbarframe).
 */
function hopLift(f) {
  return (HOP / 2) * (1 - Math.cos((2 * Math.PI * f) / FRAMES));
}
function hopYaw(f, d) {
  return 0.0436 * Math.sin((2 * Math.PI * f) / FRAMES + d * 0.7); // ±2,5°
}

window.__bake = async (glbUrl) => {
  const canvas = document.createElement("canvas");
  canvas.width = CELL; canvas.height = CELL;
  const renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:false, preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa4b0, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(2,5,3);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbfd7ff, 0.45);
  fill.position.set(-3,2,-2);
  scene.add(fill);

  const buf = await fetch(glbUrl).then(r=>r.arrayBuffer());
  const gltf = await new Promise((ok,err)=>new GLTFLoader().parse(buf,"",ok,err));
  const root = gltf.scene;
  // Matte Lesung: Lambert mit der gebackenen Forge-Textur (kein Toon/Specular,
  // bell_golem-Lektion: Weiß-Streaks). Textur-Rampe bleibt Modell-Farbe.
  root.traverse(o=>{
    if(o.isMesh){
      const m=o.material;
      o.material=new THREE.MeshLambertMaterial({map:m.map??null,color:m.map?0xffffff:(m.color??0xffffff)});
    }
  });

  const box=new THREE.Box3().setFromObject(root);
  const size=new THREE.Vector3(); box.getSize(size);
  const s=H/size.y;
  root.scale.multiplyScalar(s);
  const box2=new THREE.Box3().setFromObject(root);
  const size2=new THREE.Vector3(); box2.getSize(size2);
  root.position.x-=(box2.min.x+box2.max.x)/2;
  root.position.z-=(box2.min.z+box2.max.z)/2;
  root.position.y-=box2.min.y;
  scene.add(root);

  // Sockel-Abschnitt: die GLB bringt einen breiten Moos-Sockel mit. Der wird
  // UNTER den Frame gelegt (BASE_BAND der Modellhöhe) statt mitzuskalieren — sonst
  // wandert er als heller Fleck in jeder Zelle mit und drückt die Figur auf 67 %
  // Zellhöhe (AD-Befund Bake 5). Der Fit rechnet auf die Körperhöhe.
  const bodyH = H * (1 - BASE_BAND);
  const fit = Math.max(bodyH / BODY_FILL, Math.max(size2.x, size2.z) / FIT);
  const camY = H * BASE_BAND + fit / 2;
  const cam = new THREE.OrthographicCamera(-fit / 2, fit / 2, fit / 2, -fit / 2, 0.1, 100);
  cam.position.set(0, camY, 10);
  cam.lookAt(0, camY, 0);

  const albedo=document.createElement("canvas");
  albedo.width=DIRS*CELL; albedo.height=FRAMES*CELL;
  const actx=albedo.getContext("2d");

  const bboxes=[];
  for(let f=0; f<FRAMES; f++){
    // Lebendiger 8-Frame-Hop: Lift (1−cos)/2 + Sway/Tilt mit sin-Phase. Der Sway
    // bricht die Symmetrie des Hops (f1/f7, f2/f6 hätten sonst identische Posen).
    const ph=(2*Math.PI*f)/FRAMES;
    const lift=hopLift(f);
    const sway=0.02*H*Math.sin(ph);
    const tilt=0.035*Math.sin(ph);
    const grounded=1-lift/HOP;
    const sy=1-SQUASH*grounded;
    const sxz=1/Math.sqrt(sy);
    for(let d=0; d<DIRS; d++){
      root.rotation.set(tilt, (d*2*Math.PI)/DIRS + hopYaw(f,d), 0);
      root.position.set(sway, lift, 0);
      root.scale.set(s*sxz, s*sy, s*sxz);
      renderer.render(scene,cam);
      actx.drawImage(renderer.domElement,f*CELL,d*CELL);
      const img=actx.getImageData(f*CELL,d*CELL,CELL,CELL);
      let minX=CELL,minY=CELL,maxX=-1,maxY=-1;
      for(let y=0;y<CELL;y++)for(let x=0;x<CELL;x++){
        if(img.data[(y*CELL+x)*4+3]>127){
          if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y;
        }
      }
      bboxes.push({dir:d,frame:f,bbox:maxX<0?null:[minX,minY,maxX-minX+1,maxY-minY+1]});
    }
  }

  // Paletten-Snap (Alpha-Test bei 0.5, wie der Shader)
  const aimg=actx.getImageData(0,0,albedo.width,albedo.height);
  const A=aimg.data;
  const emissive=document.createElement("canvas");
  emissive.width=albedo.width; emissive.height=albedo.height;
  const ectx=emissive.getContext("2d");
  const eimg=ectx.createImageData(albedo.width,albedo.height);
  const E=eimg.data;
  for(let i=0;i<A.length;i+=4){
    const a=A[i+3]>127;
    if(!a){ A[i]=0;A[i+1]=0;A[i+2]=0;A[i+3]=0; E[i+3]=0; continue; }
    const py=Math.floor((i/4)/albedo.width)%CELL;
    // Sockelband (letzte ~12 % der Zelle) = nur Moos+Nacht (Sockel-Rauschen);
    // Körper/Mantel darüber wird normal gesnappt und eine Stufe heller gezogen.
    const lower=py>=CELL*0.88, crown=py<CELL*CROWN_ZONE;
    let pi=snapToPalette(Math.min(255,A[i]*EXPOSURE),Math.min(255,A[i+1]*EXPOSURE),Math.min(255,A[i+2]*EXPOSURE), lower, crown);
    // Körper-Rampe eine Stufe heller (AD-Bake-5: meanLuma 93 vs 131-170 der PASS-Bosse;
    // im Nacht-Shader stirbt mossNight/mossDark). Nur oberhalb der Zellmitte, nicht im
    // Sockelband und nicht in der Kronen-Zone.
    if(!lower && !crown && (pi===28 || pi===29)) pi+=2; // Moos 2 Stufen heller (Nacht-Shader pow 2.2)
    else if(!lower && !crown && pi===30) pi=31;
    const p=PAL[pi];
    A[i]=p[0];A[i+1]=p[1];A[i+2]=p[2];A[i+3]=255;
    if(GLOW.has(pi)){ E[i]=p[0];E[i+1]=p[1];E[i+2]=p[2];E[i+3]=255; }
    else { E[i]=0;E[i+1]=0;E[i+2]=0;E[i+3]=0; }
  }
  actx.putImageData(aimg,0,0);
  ectx.putImageData(eimg,0,0);

  // Gate (AD-Bake-5): benachbarte Frames müssen sich sichtbar unterscheiden —
  // sonst stockt der 8-Frame-Loop (f4-f7 waren identisch zu f0). Mindestens
  // 400 unterschiedliche Pixel je Nachbarpaar und Richtung.
  const frameDiffPx=[];
  for(let d=0; d<DIRS; d++){
    let minD=1e9;
    for(let f=0; f<FRAMES; f++){
      const g=(f+1)%FRAMES;
      let dd=0;
      for(let y=0;y<CELL;y++)for(let x=0;x<CELL;x++){
        const i1=((d*CELL+y)*albedo.width+(f*CELL+x))*4;
        const i2=((d*CELL+y)*albedo.width+(g*CELL+x))*4;
        if(A[i1]!==A[i2]||A[i1+1]!==A[i2+1]||A[i1+2]!==A[i2+2]||A[i1+3]!==A[i2+3]) dd++;
      }
      if(dd<minD) minD=dd;
    }
    frameDiffPx.push(minD);
  }

  // Frame-Identitäts-Gate (AD-Bake-5: Frames 4-7 == Frame 0): je Richtung müssen
  // alle 8 aufeinanderfolgenden Frames unterscheidbar sein. diff = Anzahl Pixel mit
  // RGBA-Differenz > 0 zwischen f und f+1 (zyklisch).
  const frameDiffs=[];
  for(let d=0; d<DIRS; d++){
    const row=[];
    for(let f=0; f<FRAMES; f++){
      const g=(f+1)%FRAMES;
      let n=0;
      for(let y=0;y<CELL;y++)for(let x=0;x<CELL;x++){
        const i1=((d*CELL+y)*albedo.width + f*CELL+x)*4;
        const i2=((d*CELL+y)*albedo.width + g*CELL+x)*4;
        if(A[i1]!==A[i2]||A[i1+1]!==A[i2+1]||A[i1+2]!==A[i2+2]||A[i1+3]!==A[i2+3]) n++;
      }
      row.push(n);
    }
    frameDiffs.push({dir:d,diffs:row,min:Math.min(...row)});
  }

  // Normal-Pass: view-space Normale (tangent-space-Ersatz für das Billboard),
  // danach 2×2-Box auf 512² (halbe Kantenlänge wie die PASS-Bosse).
  root.traverse(o=>{ if(o.isMesh){ o.material=new THREE.MeshNormalMaterial(); } });
  const ncan=document.createElement("canvas");
  ncan.width=DIRS*CELL; ncan.height=FRAMES*CELL;
  const nctx=ncan.getContext("2d");
  for(let f=0; f<FRAMES; f++){
    const ph=(2*Math.PI*f)/FRAMES;
    const lift=hopLift(f);
    const sway=0.02*H*Math.sin(ph);
    const tilt=0.035*Math.sin(ph);
    const grounded=1-lift/HOP;
    const sy=1-SQUASH*grounded;
    const sxz=1/Math.sqrt(sy);
    for(let d=0; d<DIRS; d++){
      root.rotation.set(tilt, (d*2*Math.PI)/DIRS + hopYaw(f,d), 0);
      root.position.set(sway, lift, 0);
      root.scale.set(s*sxz, s*sy, s*sxz);
      renderer.render(scene,cam);
      nctx.drawImage(renderer.domElement,f*CELL,d*CELL);
    }
  }
  const nSmall=document.createElement("canvas");
  nSmall.width=DIRS*CELL/2; nSmall.height=FRAMES*CELL/2;
  const nsctx=nSmall.getContext("2d");
  const bigN=nctx.getImageData(0,0,ncan.width,ncan.height).data;
  const smallN=nsctx.createImageData(nSmall.width,nSmall.height);
  for(let y=0;y<nSmall.height;y++)for(let x=0;x<nSmall.width;x++){
    let r=0,g=0,b=0,a=0;
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
      const si=(((y*2+dy)*ncan.width)+(x*2+dx))*4;
      r+=bigN[si];g+=bigN[si+1];b+=bigN[si+2];a+=bigN[si+3];
    }
    const di=(y*nSmall.width+x)*4;
    smallN.data[di]=r/4; smallN.data[di+1]=g/4; smallN.data[di+2]=b/4; smallN.data[di+3]=a/4;
  }
  nsctx.putImageData(smallN,0,0);

  // Emissive ebenfalls auf 512²
  const eSmall=document.createElement("canvas");
  eSmall.width=DIRS*CELL/2; eSmall.height=FRAMES*CELL/2;
  const esctx=eSmall.getContext("2d");
  esctx.imageSmoothingEnabled=false;
  esctx.drawImage(emissive,0,0,eSmall.width,eSmall.height);

  return {
    albedo: albedo.toDataURL("image/png"),
    normal: nSmall.toDataURL("image/png"),
    emissive: eSmall.toDataURL("image/png"),
    bboxes, frameDiffs, fit, size2: size2.toArray(),
  };
};
</script></body></html>`;

const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/usr/lib/node_modules/playwright");
}
const { chromium } = pw;
const browser = await chromium.launch({
  args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});
try {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(EVIDENCE, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") jsErrors.push(m.text());
  });
  await page.setContent(pageHtml, { waitUntil: "load" });
  await page.waitForFunction("window.__bake !== undefined", null, { timeout: 20000 });

  const info = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  });
  if (/swiftshader|llvmpipe|software|basic render/i.test(info)) {
    log(`FAIL: Software-Renderer (${info}) — Beleg ungültig.`);
    process.exit(1);
  }
  log(`Renderer: ${info}`);

  const out = await page.evaluate((u) => window.__bake(u), `http://127.0.0.1:${PORT}/pub/v2/enemies/moor-queen/model.glb`);
  if (jsErrors.length) throw new Error(`JS-Fehler: ${jsErrors.join(" | ")}`);

  const write = (name, dataUrl) => {
    const buf = Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64");
    writeFileSync(join(OUT_DIR, name), buf);
    return buf.length;
  };
  const bytes = {
    albedo: write("atlas.png", out.albedo),
    normal: write("atlas_normal.png", out.normal),
    emissive: write("atlas_emissive.png", out.emissive),
  };

  const heights = out.bboxes.map((b) => (b.bbox ? b.bbox[3] : 0));
  const widths = out.bboxes.map((b) => (b.bbox ? b.bbox[2] : 0));
  const med = (v) => {
    const s = [...v].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const bake = {
    script: "scripts/m11-moor-queen-bruecke-bake.mjs",
    at: new Date().toISOString(),
    renderer: info,
    rendererValid: true,
    jsErrors,
    glb: "public/v2/enemies/moor-queen/model.glb",
    glbBytes: statSync(GLB).size,
    sourceJob: "20261130-115630-moor-queen-85e3",
    pendingJob: "20261202-070631-boss-moor-queen-b4cf",
    layout: "Zeile = Richtung (d0 = zur Kamera), Spalte = Frame",
    cellPx: CELL,
    cols: DIRS,
    rows: FRAMES,
    framesPerDir: FRAMES,
    worldHeightM: HEIGHT_M,
    fitM: out.fit,
    bodyFill: BODY_FILL,
    baseBand: BASE_BAND,
    frameDiffs: out.frameDiffs,
    modelSizeM: out.size2,
    noise: null,
    bytes,
    contentBoxPx: { medH: med(heights), minH: Math.min(...heights), maxH: Math.max(...heights), medW: med(widths) },
    frameGateOk: out.frameDiffs.every((r) => r.min >= 400),
    bboxes: out.bboxes,
  };
  writeFileSync(join(EVIDENCE, "bake.json"), JSON.stringify(bake, null, 1));
  const minDiff = Math.min(...out.frameDiffs.map((r) => r.min));
  log(`Bake fertig: atlas.png 1024², normal/emissive 512², Inhalt medH ${bake.contentBoxPx.medH} px`);
  log(`Frame-Gate: min Nachbar-Diff ${minDiff} px (>= 400 noetig) -> ${bake.frameGateOk ? "OK" : "FAIL"}`);
  log(`Beleg: ${join(EVIDENCE, "bake.json")}`);
  if (!bake.frameGateOk) process.exitCode = 2;
} finally {
  await browser.close();
  server.close();
}
