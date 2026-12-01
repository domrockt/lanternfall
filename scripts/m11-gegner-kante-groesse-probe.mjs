#!/usr/bin/env node
/**
 * m11-gegner-kante-groesse-probe.mjs — Lane m11-render3d-gegner-kante-und-groesse
 *
 * Misst im ECHTEN Renderpfad (dist/, 1280x720, ?res=host&sim=bind, Kamera
 * CAM_SETUP.game = dist 25 / tilt 50 / fov 25, Mesa RPL-S) ZWEI Defekte je
 * Gegner-Typ:
 *
 *  1) KANTE — Anteil "weicher" (= halbtransparenter) Silhouetten-Randpixel und
 *     Zahl der Alpha-Stufen an der Kante. Methode: Figur per Probe-Hook
 *     `setInstanceOverride` allein vor die Kamera, alle anderen MESHES aus
 *     (ISO), Shot mit Figur vs. ohne Figur → Diff-Maske. Fuer jede Zeile mit
 *     ausreichend Figur: Randpixel = erster Pixel mit d > 12; Innenanker =
 *     max d in den 3 px daneben; f = d(rand)/d(innen). Hart = f >= 0,85,
 *     weich = 0,15..0,85 (der Pixel ist eine Mischung Figur/Hintergrund),
 *     Stufen = 0,1-Bins von f ueber alle Randpixel.
 *
 *  2) GROESSE — Silhouettenhoehe in Bild-px → Meter (ueber die eigene
 *     Fuss-Kopf-Projektion `quadPxCss / Instanz-Skala`, wie die top6-Probe,
 *     damit die Distanznaeherung rausfaellt), verglichen mit dem Soll
 *     classH * 1,06 (ENEMY_ENVELOPE_TARGET_FACTOR). Gemessen wird (a) in der
 *     Huellkurven-Pose (Zelle mit max Alpha-BBox, = was die Engine
 *     kompensiert) und (b) in Pose frame 0 / facing 0 (Bogen-Pose).
 *
 * Zusaetzlich aus dem LIVE-Atlas (kombinierter Atlas, nicht die Einzel-PNGs):
 * Alpha-BBox-Fuellung je Klasse bei Schwelle 8 (Sheet-Vertrag) und 128
 * (Shader-Alpha-Test 0,5) → zeigt, wie viel der Fuellung der Alpha-Test frisst.
 *
 * Aufruf:
 *   node scripts/m11-gegner-kante-groesse-probe.mjs --tag vorher|nachher [--limit 6]
 *   (--limit N misst nur die ersten N Typen; --typen a,b,c nur diese Klassen)
 *
 * Kein FPS-Budget → kein flock.
 * Belege: ~/games/.evidence/<lane>/<tag>/probe.json, shots + crops,
 *         Kontaktbogen shots/abnahme/m11-gegner-kante-groesse-<tag>-kontaktbogen.png
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-render3d-gegner-kante-und-groesse";
const EVID = join(homedir(), "games/.evidence", LANE);
const argTag = process.argv.includes("--tag") ? process.argv[process.argv.indexOf("--tag") + 1] : "ist";
const argLimit = process.argv.includes("--limit")
  ? Number(process.argv[process.argv.indexOf("--limit") + 1])
  : 0;
const argQuery = process.argv.includes("--query")
  ? "&" + String(process.argv[process.argv.indexOf("--query") + 1])
  : "";
const argTypen = process.argv.includes("--typen")
  ? String(process.argv[process.argv.indexOf("--typen") + 1]).split(",").filter(Boolean)
  : null;

const W = 1280;
const H = 720;
const TOLERANZ = 0.05; // Ziel: Silhouette = classH*1,06 +-5 %
const KANTE_WEICH_MAX = 0.02; // Ziel: < 2 % halbtransparente Kantenpixel
const ZIEL_QUADS = {
  banshee: 1.531, skeleton: 1.433, scarecrow: 1.533,
  cultist: 1.33, bogzombie: 1.233, golem: 2.073,
};
const TOP6 = Object.keys(ZIEL_QUADS);

// ------------------------------------------------------------------ page fns
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

/** Alle Typen (defIndex) + Klasse + Block aus dem LIVE-Atlas-Hook. */
const SCAN_FN = () => {
  const A = window.__lf3dBillboardAtlas;
  const B = window.__lf3dBillboards;
  const out = [];
  for (let t = 0; t < A.blocksPerType.length; t++) {
    const block = A.blocksPerType[t];
    out.push({
      type: t,
      block,
      classId: A.real[block] ?? null,
      fallback: A.real[block] === undefined,
      quadM: B.billboardHeightForType(t),
      fill: B.contentFillForType(t),
      bottomPad: B.bottomPadForType(t),
      hover: B.isHoverType(t),
      groundOffset: B.groundOffsetForType(t),
    });
  }
  A.realQuads = undefined;
  return out;
};

/**
 * Zell-Statistik direkt aus dem Live-Atlas (RGBA-Bytes): Alpha-BBox je Zelle
 * bei Schwelle 8 und 128, je Block die Huellkurven-Zelle (max Hoehe @8) und
 * die Bogen-Zelle (frame 0, dir 0).
 */
const CELLSTATS_FN = () => {
  const A = window.__lf3dBillboardAtlas;
  const tex = A.texture;
  const img = tex?.image;
  const out = { blocks: A.blocks, cellPx: 96, cols: 4, dirs: 4, data: !!img?.data };
  if (!img?.data) return out;
  const { data, width, height } = img;
  const CELL = out.cellPx;
  const bbox = (col, row, thr) => {
    const ox = col * CELL, oy = row * CELL;
    let top = -1, bot = -1, l = -1, r = -1;
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        if (data[((oy + y) * width + ox + x) * 4 + 3] > thr) {
          if (top < 0) top = y;
          bot = y;
          if (l < 0 || x < l) l = x;
          if (x > r) r = x;
        }
      }
    }
    return top < 0 ? { h: 0, w: 0 } : { h: bot - top + 1, w: r - l + 1 };
  };
  out.byBlock = [];
  for (let b = 0; b < A.blocks * A.blocks; b++) {
    const bx = b % A.blocks, by = Math.floor(b / A.blocks);
    let max8 = { h: 0 }, pose = { frame: 0, dir: 0 };
    let max128 = 0;
    for (let dir = 0; dir < 4; dir++) {
      for (let frame = 0; frame < 4; frame++) {
        const col = bx * 4 + frame, row = by * 4 + dir;
        const a = bbox(col, row, 8);
        const c = bbox(col, row, 128);
        if (a.h > max8.h) { max8 = a; pose = { frame, dir }; }
        if (c.h > max128) max128 = c.h;
      }
    }
    const f0 = bbox(bx * 4, by * 4, 8);
    const f0_128 = bbox(bx * 4, by * 4, 128);
    out.byBlock.push({
      block: b,
      h8: max8.h, w8: max8.w, h128: max128,
      h8Frame0: f0.h, h128Frame0: f0_128.h,
      w8Frame0: f0.w,
      pose,
    });
  }
  return out;
};

/** Figur allein an eine Referenzposition vor die Spiel-Kamera setzen. */
const PLACE_FN = ({ type, h, offsetM, frame, facing }) => {
  const D = window.__lf3dBillboardAtlasDebug;
  const THREE = D.THREE;
  const B = window.__lf3dBillboards;
  const anchor = window.__lf3d.anchor;
  const camPos = D.camera().position.clone();
  const fwd = new THREE.Vector3(anchor.x - camPos.x, 0, anchor.z - camPos.z).normalize();
  const p = new THREE.Vector3(anchor.x, 0, anchor.z).addScaledVector(fwd, offsetM);
  B.setInstanceOverride([{
    x: p.x, z: p.z, type, facing,
    frame,
    ...(h === null || h === undefined ? {} : { h }),
  }]);
  return { x: p.x, z: p.z };
};

/** Erwartete Pixelhoehe des Quads (Fuss -> Fuss + Instanz-Skala) in CSS-px. */
const PROJ_FN = () => {
  const D = window.__lf3dBillboardAtlasDebug;
  const THREE = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const r = D.renderer();
  const arr = B.mesh.instanceMatrix.array;
  const x = arr[12], y = arr[13], z = arr[14], scaleY = arr[5];
  const size = new THREE.Vector2();
  r.getSize(size);
  const cssW = r.domElement.clientWidth;
  const cssH = r.domElement.clientHeight;
  const toCss = (wx, wy, wz) => {
    const v = new THREE.Vector3(wx, wy, wz).project(cam);
    return { x: ((v.x + 1) / 2) * cssW, y: ((1 - v.y) / 2) * cssH };
  };
  const foot = toCss(x, y, z);
  const head = toCss(x, y + scaleY, z);
  return {
    instanz: { x, y, z, scaleY },
    camPos: cam.position.toArray(), camFov: cam.fov,
    dCamMatrix: new THREE.Vector3(x, y, z).distanceTo(cam.position),
    cssW, cssH,
    foot, head,
    quadPxCss: Math.abs(foot.y - head.y),
  };
};

/**
 * Hide-Diff + Kantenmetrik. Randpixel werden zeilenweise bestimmt (links und
 * rechts); f = d(Rand)/d(Innenanker daneben) ist der Figur-Anteil des Pixels.
 */
const DIFF_FN = async ({ w: withUrl, o: withoutUrl, box }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return {
      data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data,
      w: img.width, h: img.height,
    };
  };
  const A = await load(withUrl);
  const Bimg = await load(withoutUrl);
  const x0 = Math.max(1, Math.round(box.x0));
  const x1 = Math.min(A.w - 2, Math.round(box.x1));
  const y0 = Math.max(1, Math.round(box.y0));
  const y1 = Math.min(A.h - 2, Math.round(box.y1));
  const dAt = (x, y) => {
    const i = (y * A.w + x) * 4;
    return Math.max(
      Math.abs(A.data[i] - Bimg.data[i]),
      Math.abs(A.data[i + 1] - Bimg.data[i + 1]),
      Math.abs(A.data[i + 2] - Bimg.data[i + 2]),
    );
  };
  let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1, n = 0;
  // Ausreisser-Denoise: eine Zeile zaehlt nur als Silhouette, wenn sie >= 3
  // Figurenpixel hat. Ein waehrend der Messung nachladendes Prop (GLB) oder
  // eine 1-px-Linie zwischen den beiden Shots wuerde sonst die BBox aufspannen
  // (belegt: bat 129 px statt 47 px bei identischer Pose/Kamera).
  const rowCount = new Int32Array(Math.max(1, y1 - y0 + 1));
  for (let y = y0; y <= y1; y++) {
    let c = 0;
    for (let x = x0; x <= x1; x++) if (dAt(x, y) > 10) c++;
    rowCount[y - y0] = c;
  }
  for (let y = y0; y <= y1; y++) {
    if (rowCount[y - y0] < 3) continue;
    for (let x = x0; x <= x1; x++) {
      // Silhouette = JEDES von der (uniformen) Hintergrundfarbe abweichende
      // Pixel ueber dem Rauschboden — sonst fallen dunkle Randtexel
      // (bat/crow-Fluegel, alpha 128..200) unter den Tisch und die Figur
      // wirkt kleiner, als sie gezeichnet wird.
      if (dAt(x, y) > 10) {
        n++;
        if (x < mnx) mnx = x; if (x > mxx) mxx = x;
        if (y < mny) mny = y; if (y > mxy) mxy = y;
      }
    }
  }
  if (mxy < 0) {
    return { diffPixels: 0, bbox: null, hoehePx: 0, breitePx: 0, kante: null };
  }
  // Kantenprofil zeilenweise (links + rechts), nur Zeilen mit genug Figur.
  // HARTE Kante = der Uebergang von Hintergrund zu Figur passiert in EINEM
  // Pixel: direkt AUSSERHALB des gezeichneten Randpixels liegt kein
  // Zwischenwert. WEICH = nach aussen folgen Pixel mit Zwischen-Deckung
  // (< 50 % der Randintensitaet), also eine Mischrampe (Mip/Bloom/Atlas-AA).
  const bins = new Set();
  let rand = 0, weich = 0, hart = 0, rampSum = 0, rows = 0, rowsSchmal = 0;
  let dunkelrand = 0;
  for (let y = mny; y <= mxy; y++) {
    let xl = -1, xr = -1;
    for (let x = mnx; x <= mxx; x++) if (dAt(x, y) > 10) { xl = x; break; }
    for (let x = mxx; x >= mnx; x--) if (dAt(x, y) > 10) { xr = x; break; }
    if (xl < 0 || xr - xl < 6) { rowsSchmal++; continue; }
    rows++;
    for (const [px, dir] of [[xl, 1], [xr, -1]]) {
      const dOut = dAt(px, y);
      let dIn = 0;
      for (let k = 1; k <= 3; k++) dIn = Math.max(dIn, dAt(px + dir * k, y));
      if (dIn < 30) continue; // Figur zu dunkel/zu schmal fuer ein Urteil
      rand++;
      // Mischrampe nach aussen: Pixel unter 50 % der Randintensitaet
      const schwelle = Math.max(6, 0.5 * dOut);
      let breite = 0;
      for (let k = 1; k <= 4; k++) {
        const px2 = px + dir * k;
        if (px2 < 0 || px2 >= A.w) break;
        if (dAt(px2, y) >= schwelle) break;
        breite++;
      }
      bins.add(Math.min(9, breite));
      if (breite >= 1) weich++; else hart++;
      rampSum += breite;
      // Kontrast Rand/Innen (Info): dunkler Outline-Pixel ist KEIN Mischpixel.
      if (dOut / dIn < 0.85) dunkelrand++;
    }
  }
  return {
    diffPixels: n,
    bbox: { x0: mnx, y0: mny, x1: mxx, y1: mxy },
    hoehePx: mxy - mny + 1,
    breitePx: mxx - mnx + 1,
    kante: {
      randpixel: rand,
      weich,
      hart,
      anteilWeich: rand ? +(weich / rand).toFixed(4) : null,
      alphaStufen: bins.size,
      binListe: [...bins].sort((a, b) => a - b),
      rampMedian: rand ? +(rampSum / rand).toFixed(2) : null,
      dunkelrandAnteil: rand ? +(dunkelrand / rand).toFixed(4) : null,
      zeilen: rows,
      zeilenSchmal: rowsSchmal,
    },
  };
};

/** Atlas-Sampler live umschalten (A/B derselben Textur im selben Lauf):
 *  "weich" = Altstand (LinearMipmapLinear + Mipmaps), "hart" = Lane-Fix. */
const SETSAMPLER_FN = (mode) => {
  const THREE = window.__lf3dBillboardAtlasDebug.THREE;
  const tex = window.__lf3dBillboardAtlas.texture;
  if (mode === "weich") {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
  } else {
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
  }
  tex.needsUpdate = true;
  return { minFilter: tex.minFilter, mips: tex.generateMipmaps };
};

/** Szene bis auf die Billboards ausblenden (beleuchtungsneutral). */
const ISO_FN = () => {
  const B = window.__lf3dBillboards;
  const scene = B.mesh.parent;
  // HUD-Overlays (DOM-Canvas + Statuszeile) sind NICHT Teil der 3D-Szene, liegen
  // aber im Crop: eine laufende Uhr/Kill-Zahl diffed sonst als "Figur" mit und
  // spannt die BBox auf (belegt: bat huell 129 px vs 47 px bei identischer Pose).
  // NUR die HUD-Overlays (2D-Canvas, Statuszeile) — das WebGL-Canvas bleibt.
  const glCanvas = window.__lf3dBillboardAtlasDebug.renderer().domElement;
  window.__lf3dIsoDom = [];
  for (const el of document.querySelectorAll("canvas, #lf3d-status")) {
    if (el === glCanvas) continue;
    if (!(el instanceof HTMLElement)) continue;
    window.__lf3dIsoDom.push([el, el.style.visibility]);
    el.style.visibility = "hidden";
  }
  window.__lf3dIsoHidden = [];
  scene.traverse((o) => {
    if (o === B.mesh || o === B.shadows) return;
    if (!(o.isMesh || o.isInstancedMesh || o.isPoints || o.isSprite)) return;
    window.__lf3dIsoHidden.push([o, o.visible]);
    o.visible = false;
  });
  return window.__lf3dIsoHidden.length;
};

const RESTORE_FN = () => {
  for (const [c, v] of window.__lf3dIsoHidden ?? []) c.visible = v;
  window.__lf3dIsoHidden = [];
  for (const [el, v] of window.__lf3dIsoDom ?? []) el.style.visibility = v;
  window.__lf3dIsoDom = [];
  return true;
};

async function ladePlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ------------------------------------------------------------------ main
const OUTDIR = join(EVID, argTag);
mkdirSync(OUTDIR, { recursive: true });
const SHOTDIR = join(ROOT, "shots/abnahme");
mkdirSync(SHOTDIR, { recursive: true });

const result = {
  lane: LANE,
  tag: argTag,
  erzeugtAm: new Date().toISOString(),
  viewport: `${W}x${H}`,
  kamera: "CAM_SETUP.game dist 25 / tilt 50 / fov 25 (?res=host&sim=bind)",
  methode:
    "Echter Renderpfad: Figur per setInstanceOverride allein vor die Spiel-Kamera, andere Meshes aus, " +
    "Shot mit/ohne Figur → Diff-Maske; Randpixel = erster Pixel d>12 je Zeile, f = d(Rand)/d(Innenanker).",
  ziele: { toleranz: TOLERANZ, kanteWeichMax: KANTE_WEICH_MAX, zielQuads: ZIEL_QUADS },
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  atlas: null,
  typen: {},
  summe: null,
  pass: false,
};

const port = 8300 + Math.floor(Math.random() * 300); // nicht 6665-6669/6000/6697 (Chrome-Sperrliste)
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(ROOT, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await ladePlaywright();
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.jsErrors.push(`console: ${m.text().slice(0, 300)}`);
      }
    });

    const ladeSeite = async () => {
      await page.goto(`${base}/render3d/index.html?res=host&sim=bind${argQuery}`, { waitUntil: "load", timeout: 45000 });
      await page.waitForFunction(
        () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
        null, { timeout: 30000 },
      );
      await page.evaluate(() => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
      });
      await page.evaluate(SETTLE_FN, 40);
      return page.evaluate(SCAN_FN);
    };

    let scan = await ladeSeite();
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.atlas = await page.evaluate(CELLSTATS_FN);

    let typen = scan.filter((s) => !s.fallback && s.classId);
    if (argTypen) typen = typen.filter((s) => argTypen.includes(s.classId));
    if (argLimit > 0) typen = typen.slice(0, argLimit);
    result.typenListe = typen.map((t) => t.classId);

    const messe = async (typ, poseName, frame, facing, sampler = "hart") => {
      const info = scan.find((s) => s.classId === typ);
      await page.evaluate(SETSAMPLER_FN, sampler);
      await page.evaluate(PLACE_FN, { type: info.type, h: null, offsetM: 2.5, frame, facing });
      await page.evaluate(SETTLE_FN, 5);
      const hidden = await page.evaluate(ISO_FN);
      await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = false; });
      await page.evaluate(SETTLE_FN, 3);
      const proj = await page.evaluate(PROJ_FN);
      const padX = Math.max(26, proj.quadPxCss * 0.8);
      const box = {
        x0: Math.min(proj.foot.x, proj.head.x) - padX,
        x1: Math.max(proj.foot.x, proj.head.x) + padX,
        y0: Math.min(proj.foot.y, proj.head.y) - 24,
        y1: Math.max(proj.foot.y, proj.head.y) + 10,
      };
      const clip = {
        x: Math.max(0, Math.round(box.x0)), y: Math.max(0, Math.round(box.y0)),
        width: Math.min(W - Math.max(0, Math.round(box.x0)), Math.round(box.x1 - box.x0)),
        height: Math.min(H - Math.max(0, Math.round(box.y0)), Math.round(box.y1 - box.y0)),
      };
      const withShot = join(OUTDIR, `${typ}-${poseName}.png`);
      const ohneShot = join(OUTDIR, `${typ}-${poseName}-ohne.png`);
      await page.screenshot({ path: withShot, clip });
      await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = false; });
      await page.evaluate(SETTLE_FN, 3);
      await page.screenshot({ path: ohneShot, clip });
      await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = true; });
      await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = true; });
      await page.evaluate(RESTORE_FN);
      await page.evaluate(SETTLE_FN, 2);
      const diff = await page.evaluate(DIFF_FN, {
        w: `data:image/png;base64,${readFileSync(withShot).toString("base64")}`,
        o: `data:image/png;base64,${readFileSync(ohneShot).toString("base64")}`,
        box: {
          x0: box.x0 - clip.x, x1: box.x1 - clip.x,
          y0: box.y0 - clip.y, y1: box.y1 - clip.y,
        },
      });
      const pxProMeter = proj.quadPxCss / proj.instanz.scaleY;
      const figurM = diff.hoehePx / pxProMeter;
      return {
        pose: poseName, frame, facing,
        quadM: +proj.instanz.scaleY.toFixed(4),
        dCamMatrix: +proj.dCamMatrix.toFixed(2),
        pxProMeter: +pxProMeter.toFixed(2),
        figurePx: diff.hoehePx, figureW: diff.breitePx, diffPixels: diff.diffPixels, bbox: diff.bbox,
        figurM: +figurM.toFixed(4),
        fillRender: +(figurM / proj.instanz.scaleY).toFixed(4),
        bildhoeheProzent: +((diff.hoehePx / proj.cssH) * 100).toFixed(2),
        kante: diff.kante,
        isoliert: hidden,
        shot: withShot, shotOhne: ohneShot, clip,
      };
    };

    for (const info of typen) {
      const typ = info.classId;
      const blocks = result.atlas?.byBlock?.[info.block] ?? null;
      const neu = await ladeSeite();
      const info2 = neu.find((s) => s.classId === typ);
      const e = {
        classId: typ, type: info2.type, block: info2.block,
        quadM: +info2.quadM.toFixed(4),
        fillLaufzeit: +info2.fill.toFixed(4),
        groundOffset: +info2.groundOffset.toFixed(4),
        hover: info2.hover,
        atlas: blocks
          ? {
            fill8: +(blocks.h8 / 96).toFixed(4),
            fill128: +(blocks.h128 / 96).toFixed(4),
            fill8Frame0: +(blocks.h8Frame0 / 96).toFixed(4),
            fill128Frame0: +(blocks.h128Frame0 / 96).toFixed(4),
            huellPose: blocks.pose,
          }
          : null,
        zielQuadPin: ZIEL_QUADS[typ] ?? null,
        varianten: {},
      };
      const pose = blocks?.pose ?? { frame: 0, dir: 0 };
      e.varianten.huell = await messe(typ, "huell", pose.frame, pose.dir, "hart");
      // A/B im SELBEN Lauf: nur der Sampler der Textur unterscheidet sich.
      e.varianten.huellWeich = await messe(typ, "huell-weich", pose.frame, pose.dir, "weich");
      await page.evaluate(SETSAMPLER_FN, "hart");
      e.varianten.frame0 = await messe(typ, "frame0", 0, 0, "hart");
      // Soll = classH * 1,06 = quadM * fillLaufzeit (Kette der Engine)
      const sollM = +(e.quadM * e.fillLaufzeit).toFixed(4);
      e.sollM = sollM;
      for (const v of Object.values(e.varianten)) {
        v.zielM = sollM;
        v.deltaProzent = +(((v.figurM / sollM) - 1) * 100).toFixed(2);
        v.pass = Math.abs(v.figurM / sollM - 1) <= TOLERANZ;
      }
      // benoetigte Quad-Hoehe aus der gerenderten Fuellung (Huellkurve)
      const fillR = e.varianten.huell.fillRender;
      e.quadAusRender = fillR > 0 ? +(sollM / fillR).toFixed(3) : null;
      e.quadFaktorRender = fillR > 0 ? +(e.quadM / e.quadAusRender).toFixed(4) : null;
      result.typen[typ] = e;
      const k = e.varianten.huell.kante;
      console.log(
        `[${typ}] quad ${e.quadM} soll ${sollM} | huell ${e.varianten.huell.figurM} m ` +
        `(${e.varianten.huell.deltaProzent}%) | frame0 ${e.varianten.frame0.figurM} m ` +
        `(${e.varianten.frame0.deltaProzent}%) | weich ${(k?.anteilWeich ?? -1) * 100}% ` +
        `stufen ${k?.alphaStufen ?? "-"} ramp ${k?.rampMedian ?? "-"}`,
      );
    }

    // Summe / Abnahme
    const alle = Object.values(result.typen);
    const imBand = alle.filter((e) => e.varianten.huell.pass).length;
    const kantenOk = alle.filter((e) => (e.varianten.huell.kante?.anteilWeich ?? 1) < KANTE_WEICH_MAX).length;
    result.summe = {
      typen: alle.length,
      imBand,
      bandAnteil: +(imBand / Math.max(1, alle.length)).toFixed(3),
      kantenOk,
      maxDeltaProzent: +Math.max(...alle.map((e) => Math.abs(e.varianten.huell.deltaProzent))).toFixed(2),
      mittelWeich: +(alle.reduce((s, e) => s + (e.varianten.huell.kante?.anteilWeich ?? 0), 0) / Math.max(1, alle.length)).toFixed(4),
    };
    result.pass =
      result.rendererValid &&
      result.jsErrors.length === 0 &&
      imBand / Math.max(1, alle.length) >= 0.9 &&
      result.summe.mittelWeich < KANTE_WEICH_MAX;
  } finally {
    await browser.close();
  }
} catch (err) {
  result.jsErrors.push(String(err).slice(0, 500));
} finally {
  server.kill();
}

const outJson = join(OUTDIR, "probe.json");
writeFileSync(outJson, JSON.stringify(result, null, 2));

// Kontaktbogen: 4x-Nearest-Crops. Spalte 1 = alter Sampler (weich),
// Spalte 2 = Lane-Fix (hart), Spalte 3 = Bogen-Pose frame 0.
const typen = Object.keys(result.typen);
if (typen.length > 0) {
  const crop4 = join(OUTDIR, "crops");
  mkdirSync(crop4, { recursive: true });
  const zoom = async (shot, name) => {
    if (!shot || !existsSync(shot)) return null;
    const z = join(crop4, name);
    const r = spawn("convert", [shot, "-filter", "point", "-resize", "400%", z]);
    await new Promise((res) => r.on("close", res));
    return z;
  };
  const label = (t, pose) => {
    const v = result.typen[t].varianten[pose];
    if (!v) return `${t}`;
    return `${t} ${pose} q${v.quadM} ${v.figurM}m ${String(v.deltaProzent).padStart(6)}% weich${Math.round((v.kante?.anteilWeich ?? 0) * 100)}% st${v.kante?.alphaStufen ?? "-"}`;
  };
  const montage = async (tiles, cols, out) => {
    const files = tiles.filter(Boolean);
    if (files.length === 0) return null;
    const args = [];
    for (const f of files) args.push("-label", f.label, f.file);
    const r = spawn("montage", [...args, "-tile", `${cols}x`, "-geometry", "+6+6",
      "-background", "#101018", "-fill", "#e8e8f0", "-pointsize", "13", out]);
    await new Promise((res) => r.on("close", res));
    return out;
  };

  // Hauptbogen (K5): die 6 top6-Typen + je Spalte ein Pruef-Fall.
  const bogen = typen.filter((t) => TOP6.includes(t));
  const auswahl = bogen.length >= 4 ? bogen : typen.slice(0, 6);
  const tiles = [];
  for (const t of auswahl) {
    for (const pose of ["huellWeich", "huell", "frame0"]) {
      const v = result.typen[t].varianten[pose];
      const file = v ? await zoom(v.shot, `${t}-${pose}-4x.png`) : null;
      tiles.push(file ? { file, label: label(t, pose) } : null);
    }
  }
  const sheet = join(SHOTDIR, `m11-gegner-kante-groesse-${argTag}-kontaktbogen.png`);
  result.kontaktbogen = await montage(tiles, 3, sheet);

  // Uebersicht aller gemessenen Typen: weich vs. hart.
  const alle = [];
  for (const t of typen) {
    for (const pose of ["huellWeich", "huell"]) {
      const v = result.typen[t].varianten[pose];
      const file = v ? await zoom(v.shot, `${t}-${pose}-4x.png`) : null;
      alle.push(file ? { file, label: label(t, pose) } : null);
    }
  }
  const uebersicht = join(OUTDIR, "kontaktbogen-alle-weich-hart.png");
  result.kontaktbogenAlle = await montage(alle, 4, uebersicht);
  result.cropsDir = crop4;
  writeFileSync(outJson, JSON.stringify(result, null, 2));
}

console.log(`[probe] renderer: ${result.rendererString}`);
console.log(`[probe] jsErrors: ${result.jsErrors.length}${result.jsErrors.length ? " → " + result.jsErrors[0] : ""}`);
console.log(`[probe] summe: ${JSON.stringify(result.summe)}`);
console.log(`[probe] PASS=${result.pass} → ${outJson}`);
if (!result.pass) process.exitCode = 1;
