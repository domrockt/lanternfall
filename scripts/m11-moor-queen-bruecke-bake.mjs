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
const SQUASH = 0.02; // AD-Bake-6: 0,12 erzeugte 29 % Groessen-Pumpen (BBox 99..128 px)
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

  // Sockel-Abschnitt (AD-Bake-6): der Moos-Sockel wird per Clipping-Ebene HART
  // entfernt statt nur aus dem Bild geschoben — sonst schiebt er sich beim Hop ins
  // Bild. Kamera deckt Körper + vollen Hub; keine Skalierung -> konstante BBox.
  const bodyH = H * (1 - BASE_BAND);
  const fit = Math.max((bodyH + HOP) / BODY_FILL, Math.max(size2.x, size2.z) / FIT);
  // Schnitt 3 % UEBER der Sockelunterkante: der Moos-Teller der GLB reicht hoeher
  // als BASE_BAND, ein Schnitt genau auf BASE_BAND laesst beim Hop einen gruenen
  // Saum ins Bild wandern (Beleg row-d0-v20.png, Frames 3-6).
  const cutY = H * (BASE_BAND + 0.03);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(cutY + 0.005));
  renderer.localClippingEnabled = true;
  root.traverse((o) => { if (o.isMesh) { o.material.clippingPlanes = [clipPlane]; } });
  const camBottom = cutY - 0.02 * H;
  const CUT_ROW = Math.floor(CELL - ((cutY - camBottom) / fit) * CELL);
  const camY = camBottom + fit / 2;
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
      clipPlane.constant = -(cutY + lift + 0.005); // Sockel-Schnitt wandert mit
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

  // Geometrie-Gate (AD-Bake-6): Hop ist Translation, kein Scale. BBox-Hoehe je
  // Richtung konstant (Spread <= 6 px) und Kopf nie angeschnitten (y0 >= 4 px).
  const boxByDir=[];
  for(let d=0; d<DIRS; d++){
    const hs=[], ys=[];
    for(let f=0; f<FRAMES; f++){
      const b=bboxes[f*DIRS+d].bbox; hs.push(b?b[3]:0); ys.push(b?b[1]:0);
    }
    boxByDir.push({dir:d, heights:hs, minH:Math.min(...hs), maxH:Math.max(...hs),
                   spread:Math.max(...hs)-Math.min(...hs), minY:Math.min(...ys)});
  }
  const boxGateOk = boxByDir.every(r => r.spread <= 6 && r.minY >= 4);

  // ---------- Paletten-Snap + Formgebung (AD-Bake-6/7) ----------
  // Schritt 1: Snap auf die Familien-Filter (wie der Shader-Contract).
  // Schritt 2: 3×3-Mehrheitsfilter auf den Palette-INDIZES — entfernt Einzelpixel
  //            (AD: "Einzelpixel in Slate/Ink auf Robe/Saum").
  // Schritt 3: Körper über eine feste 4-Stufen-Luminanz-Rampe schattieren
  //            (mossNight→mossDark→marsh→moonlight), damit in-game Form entsteht
  //            statt einer Flachfläche (AD-Hebel 2: Körper-Luma 31/255 war Grundniveau).
  // Schritt 4: 1-px-Ink-Kontur innen an der Silhouette (AD: Trennink zum Grund).
  const aimg=actx.getImageData(0,0,albedo.width,albedo.height);
  const A=aimg.data;
  const W=albedo.width, totalPx=W*albedo.height;
  const emissive=document.createElement("canvas");
  emissive.width=albedo.width; emissive.height=albedo.height;
  const ectx=emissive.getContext("2d");
  const eimg=ectx.createImageData(albedo.width,albedo.height);
  const E=eimg.data;

  const IDX=new Int16Array(totalPx).fill(-1);
  const LUMA=new Float32Array(totalPx);
  const CROWN=new Uint8Array(totalPx);
  const SOLID=new Uint8Array(totalPx);
  for(let i=0;i<totalPx;i++){
    const o=i*4;
    if(A[o+3]<=127){ IDX[i]=-1; continue; }
    const px=i%W, py=Math.floor(i/W)%CELL;
    // Die Schnittkante selbst mit 2 px abraeumen: beim Clipping entstehen offene
    // Innenflaechen (Sockel-Querschnitt), die sonst als gruene Matte unter den
    // Fuessen stehen bleiben (Beleg cell-v12).
    if(py >= CUT_ROW - 3){ A[o+3]=0; IDX[i]=-1; continue; }
    const lower=py>=CELL*0.88, crown=py<CELL*CROWN_ZONE;
    CROWN[i]=crown?1:0;
    SOLID[i]=1;
    const r=Math.min(255,A[o]*EXPOSURE), g=Math.min(255,A[o+1]*EXPOSURE), b=Math.min(255,A[o+2]*EXPOSURE);
    IDX[i]=snapToPalette(r,g,b,lower,crown);
    LUMA[i]=0.2126*r+0.7152*g+0.0722*b; // Modell-Shading (wie es der Renderer sieht)
  }

  // 3×3-Mehrheitsfilter (nur Körper, nicht Krone/Sockel): der häufigste Index aus
  // der 3×3-Nachbarschaft ersetzt Einzelpixel. Deterministisch, keine Allokation im Loop.
  const IDX2=Int16Array.from(IDX);
  const hist=new Int32Array(PAL.length);
  for(let i=0;i<totalPx;i++){
    if(IDX[i]<0 || CROWN[i]) continue;
    const x0=i%W, y0=Math.floor(i/W);
    hist.fill(0);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const X=x0+dx, Y=y0+dy;
      if(X<0||Y<0||X>=W||Y>=albedo.height) continue;
      const j=Y*W+X; if(IDX[j]>=0) hist[IDX[j]]++;
    }
    let best=IDX[i], bestN=hist[best];
    for(let k=0;k<PAL.length;k++) if(hist[k]>bestN){ bestN=hist[k]; best=k; }
    IDX2[i]=best;
  }

  // Schritt 3b: Zonen-Recolor. Die Forge-Textur ist ein UV-Noise-Atlas (Beleg
  // mq-tex-view.png) — sie liefert keine Binnenform. Darum wird nach Höhe im
  // Inhalts-BBox eingefärbt (Referenz bone_lord: Krone hell, Gesicht hell, Robe
  // dunkel, Füsse dunkel) und die texturierte Helligkeit nur noch als 2-Stufen-
  // Schattierung INNERHALB der Zone benutzt. Luma vorher 3×3 geglättet, sonst
  // sägt das Textur-Rauschen die Stufenkante auf (AD: Einzelpixel-Rauschen).
  const SL=new Float32Array(totalPx); // geglättete Luma
  for(let i=0;i<totalPx;i++){
    if(IDX2[i]<0) continue;
    const x0=i%W, y0=Math.floor(i/W);
    let sum=0, n=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const X=x0+dx, Y=y0+dy;
      if(X<0||Y<0||X>=W||Y>=albedo.height) continue;
      const j=Y*W+X; if(IDX[j]>=0){ sum+=LUMA[j]; n++; }
    }
    SL[i]=n?sum/n:0;
  }
  // Schwellen aus der Robe-Zone selbst (Form folgt dem Modell-Shading, keine
  // horizontale Bänderung). Zonen: rel 0,31..0,90.
  const lumaBody=[];
  for(let d=0; d<DIRS; d++)for(let f=0; f<FRAMES; f++){
    const b=bboxes[f*DIRS+d].bbox; if(!b) continue;
    const [bx,by,bw,bh]=b;
    for(let y=by; y<by+bh; y++){
      const rel=(y-by)/bh; if(rel<0.31||rel>=0.90) continue;
      for(let x=bx; x<bx+bw; x++){ const i=(d*CELL+y)*W+(f*CELL+x); if(SL[i]>0) lumaBody.push(SL[i]); }
    }
  }
  lumaBody.sort((a,b)=>a-b);
  const q=(f)=>lumaBody.length? lumaBody[Math.min(lumaBody.length-1, Math.floor(f*lumaBody.length))] : 0;
  // Robe-Verteilung 20/50/30 (AD-Bake-7: heller Ton muss Moos sein, kein Slate).
  const tLo=q(0.20), tHi=q(0.70);
  const bboxOf=(d,f)=>bboxes[f*DIRS+d].bbox; // push-Reihenfolge: for f { for d }
  for(let d=0; d<DIRS; d++)for(let f=0; f<FRAMES; f++){
    const b=bboxOf(d,f); if(!b) continue;
    const [bx,by,bw,bh]=b;
    for(let y=by; y<by+bh; y++)for(let x=bx; x<bx+bw; x++){
      const i=(d*CELL+y)*W+(f*CELL+x); // Atlas: Zeile=Richtung, Spalte=Frame
      if(IDX2[i]<0) continue;
      const rel=(y-by)/bh;      // 0 = Krone, 1 = Füsse
      const dark=SL[i]<tLo;
      let pi;
      // AD-Bake-7, Hebel 1: die Robe ist MOOS (29/30/31 im Verhaeltnis ~20:50:30),
      // Mondlicht (10/11) bleibt ausschliesslich dem Gesicht — der kalte Slate-
      // Streifen war vorher 36 % der Körperpixel und las sich als weisser Umhang.
      if(rel<0.075)      pi = 20;              // Kronenzacken: Glut-Gold (emissiv)
      else if(rel<0.105) pi = dark?18:19;      // Kronenband: dunkleres Gold
      else if(rel<0.235) pi = 11;              // Gesicht: einziger Mondlicht-Ton
      else if(rel<0.31)  pi = dark?2:3;        // Kragen/Hals
      else if(rel<0.90){                       // Robe: 3 Moos-Stufen (20/50/30)
        pi = SL[i]<tLo ? 29 : (SL[i]<tHi ? 30 : 31);
      }
      else               pi = SL[i]<tLo?28:29; // Füsse/Saum: dunkel
      IDX2[i]=pi;
    }
  }

  // 1-px-Trennink Krone/Gesicht (AD-Bake-8, Zonen-Block): die Zonengrenze
  // 0,105 -> 0,235 war ein reiner Farbwechsel (Gold 18/19 -> Mondlicht 11). In-game
  // (Boss-Shader pow(c,2.2)*light) verschmolzen Krone und Gesicht dadurch zu EINER
  // hellen Masse. Erste Gesichtszeile unter einer Kronenzeile = Ink (Index 1).
  for(let d=0; d<DIRS; d++)for(let f=0; f<FRAMES; f++){
    const b=bboxOf(d,f); if(!b) continue;
    const [bx,by,bw,bh]=b;
    const ySep=by+Math.round(0.105*bh);
    for(let x=bx; x<bx+bw; x++){
      const i=(d*CELL+ySep)*W+(f*CELL+x);
      if(IDX2[i]<0) continue;
      const j=i-W; // Zeile darueber (gleiche Zelle, ySep >= by >= 1)
      if(j>=0 && (IDX2[j]===18 || IDX2[j]===19 || IDX2[j]===20)) IDX2[i]=1;
    }
  }

  // Gesicht: 2 Augen (1x2 px Ink) + 1 px Lichtkante darueber -> Blickfang
  // (AD-Bake-7/8: "Gesicht ohne Augen = kein Fokus"; die 0,165-Reihe traf den
  // 3-px-Hals statt der breiten Kappe -> Augen sassen unsichtbar am Hals).
  let eyesSet=0;
  for(let d=0; d<DIRS; d++)for(let f=0; f<FRAMES; f++){
    const b=bboxOf(d,f); if(!b) continue;
    const [bx,by,bw,bh]=b;
    // Augenreihe: 13,5 % der Inhaltshoehe = Mitte der Kappenflaeche; X aus der
    // echten Gesichtsbreite in dieser Zeile (der Kopf ist schmaler als der Umhang).
    const ey=by+Math.round(0.135*bh);
    if(ey>=CELL) continue;
    let lx=CELL, rx=-1;
    for(let x=bx; x<bx+bw; x++){ const i=(d*CELL+ey)*W+(f*CELL+x); if(IDX2[i]>=0){ if(x<lx) lx=x; if(x>rx) rx=x; } }
    if(rx-lx < 4) continue;
    const span=rx-lx;

    for(const fx of [0.30, 0.68]){
      const ex=lx+Math.round(fx*span);
      for(let h=0;h<2;h++){
        const i=(d*CELL+ey+h)*W+(f*CELL+ex);
        if(i>=0 && i<totalPx && IDX2[i]>=0){ IDX2[i]=2; eyesSet++; }
      }
      const iUp=(d*CELL+(ey-1))*W+(f*CELL+ex);
      if(iUp>=0 && iUp<totalPx && IDX2[iUp]>=0) IDX2[iUp]=13;
    }
  }

  // Speckfilter (AD-Bake-7: "keine 1-px-Komponenten < 3 px, keine Sockel-Leiste"):
  // opake Pixel mit weniger als 2 opaken 8-Nachbarn fallen weg (2 Durchlaeufe).
  for(let pass=0; pass<2; pass++){
    const drop=[];
    for(let i=0;i<totalPx;i++){
      if(IDX2[i]<0) continue;
      const x=i%W, y=Math.floor(i/W);
      let n=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy) continue;
        const X=x+dx, Y=y+dy;
        if(X<0||Y<0||X>=W||Y>=albedo.height) continue;
        if(IDX2[Y*W+X]>=0) n++;
      }
      if(n<2) drop.push(i);
    }
    for(const i of drop) IDX2[i]=-1;
  }

  // 1-px-Ink-Kontur: nur Innenkante der Silhouette, jede Zelle separat.
  const edge=1; // Ink #0a0e16
  for(let i=0;i<totalPx;i++){
    if(IDX2[i]<0) continue;
    const x=i%W, y=Math.floor(i/W);
    const cx=x%CELL, cyMod=y%CELL;
    let border=false;
    if(cx===0||cx===CELL-1||cyMod===0||cyMod===CELL-1) border=true;
    else {
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const j=i+dy*W+dx;
        if(j>=0&&j<totalPx&&IDX[j]<0){
          // nur Kontur, wenn der Nachbar in DIESELBE Zelle gehört (keine Zellkanten)
          if(Math.floor((x+dx)/CELL)===Math.floor(x/CELL) && Math.floor((y+dy)/CELL)===Math.floor(y/CELL)){ border=true; break; }
        }
      }
    }
    if(border){
      // 1-px-Rimlight innen an der Rockkante (AD-Bake-7) — nur Robe-Zone, damit
      // Kopf/Kragen nicht aufgehellt werden.
      IDX2[i]=edge;
    }
  }

  // Zurückschreiben
  for(let i=0;i<totalPx;i++){
    const o=i*4;
    const pi=IDX2[i];
    if(pi<0){ A[o]=0;A[o+1]=0;A[o+2]=0;A[o+3]=0; E[o+3]=0; continue; }
    const p=PAL[pi];
    A[o]=p[0];A[o+1]=p[1];A[o+2]=p[2];A[o+3]=255;
    if(GLOW.has(pi)){ E[o]=p[0];E[o+1]=p[1];E[o+2]=p[2];E[o+3]=255; }
    else { E[o]=0;E[o+1]=0;E[o+2]=0;E[o+3]=0; }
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
  root.traverse(o=>{ if(o.isMesh){ o.material=new THREE.MeshNormalMaterial({clippingPlanes:[clipPlane]}); } });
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
      clipPlane.constant = -(cutY + lift + 0.005); // Sockel-Schnitt wandert mit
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
    bboxes, boxByDir, boxGateOk, frameDiffs, shadeSplit: [tLo,tHi], eyesSet, bodyPx: lumaBody.length, fit, size2: size2.toArray(),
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
    eyesSet: out.eyesSet,
    shadeSplit: out.shadeSplit,
    modelSizeM: out.size2,
    noise: null,
    bytes,
    contentBoxPx: { medH: med(heights), minH: Math.min(...heights), maxH: Math.max(...heights), medW: med(widths) },
    frameGateOk: out.frameDiffs.every((r) => r.min >= 400),
    boxGateOk: out.boxGateOk,
    boxByDir: out.boxByDir,
    bboxes: out.bboxes,
  };
  writeFileSync(join(EVIDENCE, "bake.json"), JSON.stringify(bake, null, 1));
  const minDiff = Math.min(...out.frameDiffs.map((r) => r.min));
  log(`Bake fertig: atlas.png 1024², normal/emissive 512², Inhalt medH ${bake.contentBoxPx.medH} px`);
  const boxSpread=Math.max(...out.boxByDir.map(r=>r.spread)), boxTop=Math.min(...out.boxByDir.map(r=>r.minY));
  log(`Geometrie-Gate: Spread ${boxSpread} px (<=6), Kopffreiheit ${boxTop} px (>=4) -> ${bake.boxGateOk?"OK":"FAIL"}`);
  log(`Frame-Gate: min Nachbar-Diff ${minDiff} px (>= 400 noetig) -> ${bake.frameGateOk ? "OK" : "FAIL"}`);
  log(`Beleg: ${join(EVIDENCE, "bake.json")}`);
  if (!bake.frameGateOk || !bake.boxGateOk) process.exitCode = 2;
} finally {
  await browser.close();
  server.close();
}
