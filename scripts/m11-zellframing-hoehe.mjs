#!/usr/bin/env node
// m11-assets-zellframing-hoehe-top6
// Hebt die Zell-Framing-Nebenwirkung (Figuren seit dem Neu-Crop 10-13 % zu klein) fuer die 6
// bereits gemergten Typen auf: contentH je Atlas messen -> worldHeightM kompensieren.
// Nur `worldHeightM` in sheet.json wird geschrieben, alles andere bleibt byte-gleich.
//
//   node scripts/m11-zellframing-hoehe.mjs --probe    (Tabelle + JSON-Beleg, schreibt nichts)
//   node scripts/m11-zellframing-hoehe.mjs --apply    (setzt worldHeightM, schreibt die 6 sheet.json)
//
// Kein Shader-, kein Billboard-Code, keine Atlas-Pixel.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPEN = ["banshee", "skeleton", "scarecrow", "cultist", "bogzombie", "golem"];
const ALPHA_SCHWELLE = 8; // alpha >= 8 zaehlt als Inhalt
const ZELLE_VOLL = 92; // ab contentH >= 92 ist der Typ unveraendert zu lassen
const EVIDENZ_DIR = join(
  process.env.HOME ?? "/home/ai",
  "games/.evidence/m11-assets-zellframing-hoehe-top6",
);

// ---------------------------------------------------------------- PNG (RGBA8, non-interlaced)
function decodePngAlpha(pfad) {
  const buf = readFileSync(pfad);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${pfad}: kein PNG`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 4) || interlace !== 0) {
    throw new Error(`${pfad}: nur 8-bit RGBA/Grau ohne Interlace unterstuetzt`);
  }
  const bpp = colorType === 6 ? 4 : 2;
  const roh = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(width * height);
  let vor = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = roh[y * (stride + 1)];
    const zeile = Buffer.from(roh.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? zeile[x - bpp] : 0;
      const b = vor[x];
      const c = x >= bpp ? vor[x - bpp] : 0;
      let v = zeile[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      zeile[x] = v & 0xff;
    }
    for (let x = 0; x < width; x++) out[y * width + x] = zeile[x * bpp + bpp - 1];
    vor = zeile;
  }
  return { width, height, alpha: out };
}

// ---------------------------------------------------------------- Zellmessung
function bboxZelle(img, cx, cy, cellPx) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let pixel = 0;
  for (let y = 0; y < cellPx; y++) {
    const gy = cy * cellPx + y;
    if (gy >= img.height) break;
    for (let x = 0; x < cellPx; x++) {
      const gx = cx * cellPx + x;
      if (gx >= img.width) break;
      if (img.alpha[gy * img.width + gx] >= ALPHA_SCHWELLE) {
        pixel++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY < 0) return null;
  return { contentW: maxX - minX + 1, contentH: maxY - minY + 1, pixel };
}

function median(werte) {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function messeTyp(typ) {
  const dir = join(ROOT, "public/v2/enemies", typ);
  const sheet = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  const img = decodePngAlpha(join(dir, "atlas.png"));
  const zellen = [];
  for (let cy = 0; cy < sheet.rows; cy++) {
    for (let cx = 0; cx < sheet.cols; cx++) {
      const b = bboxZelle(img, cx, cy, sheet.cellPx);
      if (b) zellen.push({ cx, cy, ...b });
    }
  }
  const contentH = median(zellen.map((z) => z.contentH));
  const contentW = median(zellen.map((z) => z.contentW));
  const alt = sheet.worldHeightM;
  const faktor = contentH === null ? null : sheet.cellPx / contentH;
  const neu = faktor === null || contentH >= ZELLE_VOLL ? alt : runde3(alt * faktor);
  return {
    typ,
    cellPx: sheet.cellPx,
    cols: sheet.cols,
    rows: sheet.rows,
    atlasPx: `${img.width}x${img.height}`,
    zellenMitInhalt: zellen.length,
    contentH,
    contentHSpanne: zellen.length
      ? [Math.min(...zellen.map((z) => z.contentH)), Math.max(...zellen.map((z) => z.contentH))]
      : null,
    contentW,
    faktor: faktor === null ? null : Math.round(faktor * 10000) / 10000,
    worldHeightMAlt: alt,
    worldHeightMNeu: neu,
    // sichtbare Figurhoehe = worldHeightM * contentH/cellPx (Billboard haengt an der vollen Zelle)
    figurHoeheIstM: runde3(alt * (contentH / sheet.cellPx)),
    figurHoeheSollM: runde3(alt),
    unveraendert: neu === alt,
  };
}

function runde3(v) {
  return Number(v.toFixed(3));
}

// ---------------------------------------------------------------- Apply
function applyTyp(erg) {
  const pfad = join(ROOT, "public/v2/enemies", erg.typ, "sheet.json");
  const altText = readFileSync(pfad, "utf8");
  const re = /("worldHeightM"\s*:\s*)(-?\d+(?:\.\d+)?)/;
  if (!re.test(altText)) throw new Error(`${pfad}: worldHeightM nicht gefunden`);
  const neuText = altText.replace(re, (_m, pre) => pre + String(erg.worldHeightMNeu));
  if (neuText === altText) return { typ: erg.typ, geschrieben: false };
  writeFileSync(pfad, neuText);
  return { typ: erg.typ, geschrieben: true };
}

// ---------------------------------------------------------------- CLI
// Als Modul importierbar (der Test nutzt messeTyp); die CLI laeuft nur bei direktem Aufruf.
export function cli(argv = process.argv.slice(2)) {
  const arg = argv[0] ?? "--probe";
  const ergebnisse = TYPEN.map(messeTyp);
  const beleg = {
    lane: "m11-assets-zellframing-hoehe-top6",
    modus: arg,
    erzeugtAm: new Date().toISOString(),
    alphaSchwelle: ALPHA_SCHWELLE,
    zelleVollSchwelle: ZELLE_VOLL,
    ergebnisse,
  };
  mkdirSync(EVIDENZ_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENZ_DIR, `${arg === "--apply" ? "after" : "probe"}.json`),
    JSON.stringify(beleg, null, 2),
  );

  const kopf = ["Typ", "contentH", "Spanne", "Faktor", "alt m", "neu m", "Figur ist", "Figur soll"];
  const zeilen = ergebnisse.map((e) => [
    e.typ,
    String(e.contentH),
    e.contentHSpanne ? `${e.contentHSpanne[0]}-${e.contentHSpanne[1]}` : "-",
    String(e.faktor),
    String(e.worldHeightMAlt),
    String(e.worldHeightMNeu),
    String(e.figurHoeheIstM),
    String(e.figurHoeheSollM),
  ]);
  const breiten = kopf.map((h, i) => Math.max(h.length, ...zeilen.map((z) => z[i].length)));
  const fmt = (z) => z.map((v, i) => v.padEnd(breiten[i])).join("  ");
  console.log(fmt(kopf));
  console.log(breiten.map((b) => "-".repeat(b)).join("  "));
  for (const z of zeilen) console.log(fmt(z));

  if (arg === "--apply") {
    for (const e of ergebnisse) {
      const r = applyTyp(e);
      console.log(
        `${r.typ}: ${r.geschrieben ? "worldHeightM geschrieben" : "unveraendert (contentH zu gross)"}`,
      );
    }
  } else if (arg !== "--probe") {
    console.error(`unbekanntes Argument ${arg} (--probe | --apply)`);
    process.exitCode = 1;
  }
  return beleg;
}


// =========================================================== K4 In-Game-Beleg
// `--ingame` misst die gerenderte Silhouette im ECHTEN Renderpfad (Live-Atlas,
// Produktions-Shader, 1280x720): Figur per Probe-Hook `setInstanceOverride`
// einzeln vor die Spiel-Kamera setzen, Screenshot mit/ohne Billboard-Mesh
// diffen (nur die Figur aendert sich) → Alpha-BBox in Pixeln; Soll-Pixelhoehe
// aus der echten Kamera-Projektion (Fuss → Fuss + Instanz-Skala).
// Vorher = Quad auf Soll-Welthoehe, Nachher = Quad aus der gemessenen Fuellung
// — beides im SELBEN Lauf. Zusaetzlich Szene-Shots mit allen 6 Typen.
const require = createRequire(import.meta.url);
const HOOK_FN_TEXT = "window.__lf3d && window.__lf3dBillboards && window.__lf3dBillboardAtlasDebug";

const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

/** Figur einzeln an eine Referenzposition vor der Spiel-Kamera setzen. */
const PLACE_FN = ({ type, h, offsetM }) => {
  const D = window.__lf3dBillboardAtlasDebug;
  const THREE = D.THREE;
  const B = window.__lf3dBillboards;
  const anchor = window.__lf3d.anchor;
  const camPos = D.camera().position.clone();
  const fwd = new THREE.Vector3(anchor.x - camPos.x, 0, anchor.z - camPos.z).normalize();
  const p = new THREE.Vector3(anchor.x, 0, anchor.z).addScaledVector(fwd, offsetM);
  B.setInstanceOverride([{ x: p.x, z: p.z, type, facing: 0, frame: 0, h }]);
  return { x: p.x, z: p.z, camPos: camPos.toArray() };
};

/** Erwartete Pixelhoehe der Figur (Fuss → Fuss + Instanz-Skala) in CSS-px. */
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
  const camD = cam.position;
  return {
    instanz: { x, y, z, scaleY },
    dCamMatrix: new THREE.Vector3(x, y, z).distanceTo(camD),
    dCamBoden: new THREE.Vector3(x, 0, z).distanceTo(camD),
    camPos: cam.position.toArray(),
    camFov: cam.fov,
    dCamM: new THREE.Vector3(x, y, z).distanceTo(cam.position),
    cssW, cssH, bufW: size.x, bufH: size.y,
    foot, head,
    quadPxCss: Math.abs(foot.y - head.y),
  };
};

/** Hide-Diff: Differenzmaske zweier Screenshots im Crop um die Figur. */
const DIFF_FN = async ({ w: withUrl, o: withoutUrl, box }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const A = await load(withUrl);
  const Bimg = await load(withoutUrl);
  const x0 = Math.max(0, Math.round(box.x0));
  const x1 = Math.min(A.w - 1, Math.round(box.x1));
  const y0 = Math.max(0, Math.round(box.y0));
  const y1 = Math.min(A.h - 1, Math.round(box.y1));
  let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1, n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * A.w + x) * 4;
      const d = Math.max(
        Math.abs(A.data[i] - Bimg.data[i]),
        Math.abs(A.data[i + 1] - Bimg.data[i + 1]),
        Math.abs(A.data[i + 2] - Bimg.data[i + 2]),
      );
      if (d > 18) {
        n++;
        if (x < mnx) mnx = x; if (x > mxx) mxx = x;
        if (y < mny) mny = y; if (y > mxy) mxy = y;
      }
    }
  }
  return {
    diffPixels: n,
    bbox: mxy < 0 ? null : { x0: mnx, y0: mny, x1: mxx, y1: mxy },
    hoehePx: mxy < 0 ? 0 : mxy - mny + 1,
    breitePx: mxx < 0 ? 0 : mxx - mnx + 1,
  };
};

/** Szene bis auf die Billboards ausblenden (figurisolierter, animfreier Belegframe). */
const ISO_FN = () => {
  const B = window.__lf3dBillboards;
  const scene = B.mesh.parent;
  // Nur MESHES ausblenden — Lichter/Fog bleiben (sonst aendert sich die
  // gesamte Ausleuchtung und der Hide-Diff misst das Licht statt der Figur).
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
  const B = window.__lf3dBillboards;
  const scene = B.mesh.parent;
  for (const [c, v] of window.__lf3dIsoHidden ?? []) c.visible = v;
  window.__lf3dIsoHidden = [];
  return true;
};

/** Szene: die 6 Typen in einer Reihe vor der Spiel-Kamera (Probe-Hook). */
const SCENE_FN = ({ types, hs, spacing }) => {
  const D = window.__lf3dBillboardAtlasDebug;
  const THREE = D.THREE;
  const B = window.__lf3dBillboards;
  const anchor = window.__lf3d.anchor;
  const camPos = D.camera().position.clone();
  const fwd = new THREE.Vector3(anchor.x - camPos.x, 0, anchor.z - camPos.z).normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const base = new THREE.Vector3(anchor.x, 0, anchor.z).addScaledVector(fwd, 3.0);
  const half = (types.length - 1) / 2;
  const list = types.map((t, i) => ({
    x: base.x + right.x * (i - half) * spacing,
    z: base.z + right.z * (i - half) * spacing,
    type: t, facing: 0, frame: 0, h: hs[i],
  }));
  B.setInstanceOverride(list);
  return { list, camPos: camPos.toArray(), camFov: D.camera().fov };
};

/** Typ-Index (defIndex) je Klasse aus dem Live-Atlas (blocksPerType). */
const SCAN_FN = (typen) => {
  const A = window.__lf3dBillboardAtlas;
  const out = {};
  for (const typ of typen) {
    const block = A.real.indexOf(typ);
    out[typ] = { block, type: block < 0 ? -1 : A.blocksPerType.findIndex((b) => b === block) };
  }
  return out;
};

async function ladePlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

export async function ingame() {
  const OUT = join(EVIDENZ_DIR, "ingame.json");
  const PREFIX = join(EVIDENZ_DIR, "ingame");
  const DIST = join(ROOT, "dist");
  const W = 1280;
  const H = 720;
  const TOLERANZ = 0.05;
  const result = {
    lane: "m11-assets-zellframing-hoehe-top6",
    modus: "--ingame",
    erzeugtAm: new Date().toISOString(),
    viewport: `${W}x${H}`,
    methode: "Echter Renderpfad (Live-Atlas, Produktions-Shader), Figur per setInstanceOverride einzeln vor die Spiel-Kamera, Hide-Diff (Mesh an/aus) → Alpha-BBox in CSS-px; Soll-px aus Kamera-Projektion Fuss→Kopf.",
    rendererString: null,
    rendererValid: false,
    jsErrors: [],
    typen: {},
    scene: {},
    pass: false,
  };

  mkdirSync(EVIDENZ_DIR, { recursive: true });
  const port = 6300 + Math.floor(Math.random() * 400);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
    stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;

  try {
    const { chromium } = await ladePlaywright();
    const browser = await chromium.launch({
      args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    try {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
          result.jsErrors.push(`console: ${m.text()}`);
        }
      });
      await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction(
        () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
        null, { timeout: 25000 },
      );
      result.rendererString = await page.evaluate("window.__lf3d.rendererString");
      result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

      await page.evaluate(() => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
      });
      await page.evaluate(SETTLE_FN, 45);

      result.typenScan = await page.evaluate(SCAN_FN, TYPEN);

      /** Eine Variante messen: platzieren, mit/ohne Mesh screenshotten, diffen. */
      const cropUmFigur = (proj) => {
        const padX = Math.max(26, proj.quadPxCss * 0.8);
        const x0 = Math.min(proj.foot.x, proj.head.x) - padX;
        const x1 = Math.max(proj.foot.x, proj.head.x) + padX;
        const y0 = Math.min(proj.foot.y, proj.head.y) - 22;
        const y1 = Math.max(proj.foot.y, proj.head.y) + 8;
        return { x0, y0, x1, y1 };
      };

      const messeVariante = async (typ, typeIndex, h, name) => {
        await page.evaluate(PLACE_FN, { type: typeIndex, h, offsetM: 2.5 });
        await page.evaluate(SETTLE_FN, 5);
        const ausgeblendet = await page.evaluate(ISO_FN);
        // Bodenschatten in BEIDEN Shots aus: er haengt als Kind am Mesh und
        // wuerde beim Ausblenden mitverschwinden → BBox zu gross.
        await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = false; });
        await page.evaluate(SETTLE_FN, 3);
        const proj = await page.evaluate(PROJ_FN);
        const withShot = `${PREFIX}-${typ}-${name}.png`;
        await page.screenshot({ path: withShot });
        await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = false; });
        await page.evaluate(SETTLE_FN, 3);
        const withoutShot = `${PREFIX}-${typ}-${name}-ohne.png`;
        await page.screenshot({ path: withoutShot });
        await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = true; });
        await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = true; });
        await page.evaluate(RESTORE_FN);
        await page.evaluate(SETTLE_FN, 2);
        const diff = await page.evaluate(DIFF_FN, {
          w: `data:image/png;base64,${readFileSync(withShot).toString("base64")}`,
          o: `data:image/png;base64,${readFileSync(withoutShot).toString("base64")}`,
          // Crop um die projizierte Figur: die DOM-HUD (Timer/Kills) und der
          // Boss-Banner aendern sich zwischen den Shots und wuerden die BBox
          // sonst aufspannen.
          box: cropUmFigur(proj),
        });
        // Perspektivische Kamera: px pro Meter = (cssH/2) / (tan(fov/2) * dist)
        const pxProMeterBoden = proj.quadPxCss / proj.instanz.scaleY; // exakt: eigene Fuss-Kopf-Projektion
        const pxProMeterMatrix = (proj.cssH / 2) / (Math.tan((proj.camFov * Math.PI) / 360) * proj.dCamMatrix);
        const figurM = diff.hoehePx / pxProMeterBoden;
        return {
          quadM: h,
          figurIsoliert: ausgeblendet,
          dCamBoden: Number(proj.dCamBoden.toFixed(2)),
          dCamMatrix: Number(proj.dCamMatrix.toFixed(2)),
          instanzSkalaY: Number(proj.instanz.scaleY.toFixed(4)),
          pxProMeter: Number(pxProMeterBoden.toFixed(2)),
          pxProMeterMatrix: Number(pxProMeterMatrix.toFixed(2)),
          figurePx: diff.hoehePx,
          figureW: diff.breitePx,
          diffPixels: diff.diffPixels,
          bbox: diff.bbox,
          figurM: Number(figurM.toFixed(4)),
          figurAnteilQuad: Number((figurM / h).toFixed(4)),
          bildhoeheProzent: Number(((diff.hoehePx / proj.cssH) * 100).toFixed(2)),
          shot: withShot,
          shotOhne: withoutShot,
        };
      };

      const ladeSeite = async () => {
        await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load", timeout: 30000 });
        await page.waitForFunction(
          () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
          null, { timeout: 25000 },
        );
        await page.evaluate(() => {
          window.__lf3d.sight.setCamera("game");
          window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
        });
        await page.evaluate(SETTLE_FN, 45);
        return page.evaluate(SCAN_FN, TYPEN);
      };

      for (const typ of TYPEN) {
        // Frischer Seitenzustand je Typ: der Override-/Isolations-Hook ist ein
        // Debug-Pfad; ein Reload haelt die Messungen unabhaengig.
        const scanFrisch = await ladeSeite();
        const info = scanFrisch[typ];
        if (!info || info.block < 0 || info.type < 0) {
          result.typen[typ] = { error: `Klasse nicht im Live-Atlas (block ${info?.block}, type ${info?.type})` };
          continue;
        }
        const m = messeTyp(typ);
        const soll = m.worldHeightMAlt; // Daten-Soll-Welthoehe (sheet.json == HEIGHT_BY_CLASS)
        const eintrag = {
          block: info.block,
          typeIndex: info.type,
          contentHSheet: m.contentH,
          contentFillSheet: Number((m.contentH / m.cellPx).toFixed(4)),
          sollM: soll,
          quadSheetFormel: runde3(soll * (m.cellPx / m.contentH)),
          varianten: {},
        };
        eintrag.varianten.vorher = await messeVariante(typ, info.type, soll, "vorher");
        const fillRender = eintrag.varianten.vorher.figurM / soll;
        eintrag.contentFillRender = Number(fillRender.toFixed(4));
        eintrag.quadKalibriert = runde3(soll / fillRender);
        eintrag.varianten.nachherSheet = await messeVariante(typ, info.type, eintrag.quadSheetFormel, "nachher-sheet");
        eintrag.varianten.nachher = await messeVariante(typ, info.type, eintrag.quadKalibriert, "nachher");
        // Zweiter Kalibrierschritt (Perspektive/AA sind nicht exakt linear).
        eintrag.quadFein = runde3(eintrag.quadKalibriert * (soll / eintrag.varianten.nachher.figurM));
        eintrag.varianten.fein = await messeVariante(typ, info.type, eintrag.quadFein, "fein");
        const v = eintrag.varianten;
        eintrag.deltaProzent = Number((((v.fein.figurM / soll) - 1) * 100).toFixed(2));
        eintrag.deltaKalibriertProzent = Number((((v.nachher.figurM / soll) - 1) * 100).toFixed(2));
        eintrag.deltaSheetProzent = Number((((v.nachherSheet.figurM / soll) - 1) * 100).toFixed(2));
        eintrag.vorherZuKleinProzent = Number((((v.vorher.figurM / soll) - 1) * 100).toFixed(2));
        eintrag.pass =
          Math.abs(v.fein.figurM / soll - 1) <= TOLERANZ &&
          v.vorher.figurM < soll * (1 - TOLERANZ);
        result.typen[typ] = eintrag;
      }

      // Szene-Shots (6 Typen in einer Reihe) — Vorher/Nachher im selben Lauf.
      for (const name of ["vorher", "nachher"]) {
        const types = TYPEN.map((t) => result.typen[t].typeIndex);
        const hs = TYPEN.map((t) => result.typen[t].varianten[name === "nachher" ? "fein" : name].quadM);
        const scene = await page.evaluate(SCENE_FN, { types, hs, spacing: 2.1 });
        await page.evaluate(SETTLE_FN, 6);
        const shot = `${PREFIX}-szene-${name}.png`;
        await page.screenshot({ path: shot });
        result.scene[name] = { shot, ...scene, typen: TYPEN, hoehen: hs };
      }
      await page.evaluate(() => window.__lf3dBillboards.setInstanceOverride(null));
      await page.evaluate(SETTLE_FN, 3);
      const clean = `${PREFIX}-szene-sim.png`;
      await page.screenshot({ path: clean });
      result.scene.simPfad = clean;

      result.pass =
        result.rendererValid &&
        result.jsErrors.length === 0 &&
        TYPEN.every((t) => result.typen[t]?.pass === true);
    } finally {
      await browser.close();
    }
  } catch (err) {
    result.jsErrors.push(String(err));
    result.pass = false;
  } finally {
    server.kill();
  }

  writeFileSync(OUT, JSON.stringify(result, null, 2));
  const kopf = ["Typ", "contentH", "Soll m", "Quad m", "figur vorher", "figur nachher", "delta %", "delta Sheet %"];
  const zeilen = TYPEN.map((t) => {
    const e = result.typen[t] ?? {};
    const v = e.varianten ?? {};
    return [
      t,
      String(e.contentHSheet ?? "-"),
      String(e.sollM ?? "-"),
      String(e.quadFein ?? "-"),
      String(v.vorher?.figurM ?? "-"),
      String(v.nachher?.figurM ?? "-"),
      String(e.deltaProzent ?? "-"),
      String(e.deltaSheetProzent ?? "-"),
    ];
  });
  const breiten = kopf.map((h, i) => Math.max(h.length, ...zeilen.map((z) => z[i].length)));
  const fmt = (z) => z.map((v, i) => v.padEnd(breiten[i])).join("  ");
  console.log(`[ingame] renderer: ${result.rendererString}`);
  console.log(fmt(kopf));
  console.log(breiten.map((b) => "-".repeat(b)).join("  "));
  for (const z of zeilen) console.log(fmt(z));
  console.log(`[ingame] jsErrors: ${result.jsErrors.length}`);
  console.log(`[ingame] PASS=${result.pass} → ${OUT}`);
  if (!result.pass) process.exitCode = 1;
}

// Einstieg (erst nach allen Deklarationen — Top-Level-TDZ).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if ((process.argv[2] ?? "") === "--ingame") {
    await ingame();
  } else {
    cli();
  }
}
