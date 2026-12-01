/**
 * m11-propsgltf-extras-tint-probe.mjs — Lane m11-render3d-propsgltf-extras-tint
 * (K1 Vorher / K3 Nachher, gleiche Kamera + gleicher Seed).
 *
 * Gegenstand: die 2 Kleindeko-Extras (moor-totholzast, moor-wurzel) in Atlas-
 * Kachel 4 des GLB-Solid-Atlasses. Vorlauf-Lane (m11-render3d-props-holz-tint)
 * hat belegt: der PROP_ZIEL_TYP-Eintrag erreicht die sichtbaren Extras nicht
 * (0 magenta/cyan px im Isolations-Build). Diese Probe misst den sichtbaren
 * Pfad direkt und attributiert ihn je Mesh.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock (Mess-Sperre nur für FPS/Echtzeit).
 * Statischer dist-Server (Muster scripts/m11-props-holz-tint-probe.mjs).
 *
 * Aufruf:
 *   node scripts/m11-propsgltf-extras-tint-probe.mjs --label vorher \
 *     --out ~/games/.evidence/m11-render3d-propsgltf-extras-tint
 *
 * Messungen (fixierte Akzeptanzgrenze, VOR dem Fix in der Lane-Doku):
 *  1) extras-ROI je Extra (Holz-Maske r>g>b, g>=0.5r, r-b>=20):
 *     woodMeanHex, Luma (0.2126R+0.7152G+0.0722B), Chroma (max-min je Pixel).
 *     Akzeptanz: Luma nachher >= vorher + 10 UND Chroma nachher >= vorher + 2
 *     UND (r-b) nachher >= vorher + 8  (Aufhellung/Sättigung Richtung Bronze).
 *  2) Twig-Erhalt: Holzmasken-Pixel AUSSERHALB des Extras-ROI (Boden-Zweige)
 *     müssen bitgleich bleiben (ΔLuma <= 1, Δpx <= 2%).
 *  3) Mesh-Attribution: props.group-Kinder einzeln ausblenden → geänderte px
 *     der ROI. Belegt, WELCHER Pfad (Solid-Atlas vs. Sil-Rim) die Extras malt.
 *  4) Szene-Dump: je Mesh name/visible/vertexColors/color/map-Größe/bbox/tris.
 *  5) Kontaktbogen: dunkle Bogen-Pixel im Fußband (unteres 22 % der ROI-Spalte
 *     des Extras) + 4x-Nearest-Crop als AD-Beleg.
 *  6) Draw-Calls/Dreiecke gesamt + propsReady-Status, Renderer-String (Pflicht).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "vorher");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-propsgltf-extras-tint")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280;
const VH = 720;

/** Kleindeko-Extras (Grafik-Todo 1.16) → Probe-Shots. */
const EXTRA_SHOTS = [
  { typ: "totholzast", recipe: "moor-totholzast" },
  { typ: "wurzel", recipe: "moor-wurzel" },
];

/**
 * Metrik im Browser: Holz-Maske (Extra-Pixel) + Region-Werte + Bogen-Band.
 * Die Maske ist bewusst streng (r>g>b, g>=0.5r schließt Laternen-Glow aus,
 * r-b>=20 schließt grauen Boden/Moos aus) — identisch zum Vorlauf, damit die
 * Zahlen vergleichbar bleiben.
 */
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    const x0 = Math.floor(w * 0.25), x1 = Math.floor(w * 0.75);
    const y0 = Math.floor(h * 0.25), y1 = Math.floor(h * 0.85);
    const px = [];
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * w + x) * 4;
        px.push([data[i], data[i + 1], data[i + 2], x, y]);
      }
    }
    const n = px.length;
    const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
    const mean = [0, 1, 2].map((c) => Math.round(px.reduce((s, p) => s + p[c], 0) / n * 10) / 10);
    const chroma = px.reduce((s, p) => s + (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])), 0) / n;
    const wood = px.filter((p) => p[0] > p[1] && p[1] > p[2] && p[1] >= 0.5 * p[0] && p[0] - p[2] >= 20);
    const wmean = wood.length
      ? [0, 1, 2].map((c) => Math.round(wood.reduce((s, p) => s + p[c], 0) / wood.length * 10) / 10)
      : null;
    const luma = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    const wluma = wood.length
      ? Math.round(wood.reduce((s, p) => s + luma(p), 0) / wood.length * 10) / 10 : null;
    const wchroma = wood.length
      ? Math.round(wood.reduce((s, p) => s + (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])), 0) / wood.length * 10) / 10
      : null;
    // Bogen-Band: unterste 22 % der ROI-Hoehe — dort steht der Fuss des Extras
    // (Nah-Shot setzt die Kamera 2 m davor). Dunkle Pixel (luma < 60) = Bogen.
    const by0 = Math.floor(y1 - (y1 - y0) * 0.22), by1 = y1;
    let bandPx = 0, bandDark = 0, bandLuma = 0;
    for (let y = by0; y < by1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        const p = [data[i], data[i + 1], data[i + 2]];
        const l = luma(p);
        bandPx++; bandLuma += l;
        if (l < 60) bandDark++;
      }
    }
    return {
      region: [x0, y0, x1, y1], px: n,
      meanHex: hx(mean), chroma: Math.round(chroma * 10) / 10,
      woodPx: wood.length, woodMeanHex: wmean ? hx(wmean) : null,
      woodLuma: wluma, woodChroma: wchroma,
      woodRB: wmean ? Math.round((wmean[0] - wmean[2]) * 10) / 10 : null,
      band: { y0: by0, y1: by1, px: bandPx, dark: bandDark,
        darkRatio: Math.round(bandDark / bandPx * 1000) / 10,
        luma: Math.round(bandLuma / bandPx * 10) / 10 },
    };
  }
`;

/** Twig-Erhalt: Pixel AUSSERHALB der Extra-ROI (oberes Bilddrittel + Rand). */
const TWIG_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    const x0 = Math.floor(w * 0.25), x1 = Math.floor(w * 0.75);
    const y0 = Math.floor(h * 0.25), y1 = Math.floor(h * 0.85);
    let n = 0, sum = 0, wood = 0;
    for (let y = 0; y < h; y += 2) {
      if (y >= y0 && y < y1) continue;
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const p = [data[i], data[i + 1], data[i + 2]];
        n++;
        sum += 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
        if (p[0] > p[1] && p[1] > p[2] && p[1] >= 0.5 * p[0] && p[0] - p[2] >= 20) wood++;
      }
    }
    const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
    return { px: n, luma: Math.round(sum / n * 10) / 10, woodPx: wood };
  }
`;

const result = {
  script: "scripts/m11-propsgltf-extras-tint-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind",
  metrics: {},
  twig: {},
  attribution: {},
  sceneDump: [],
  drawCalls: null,
  propsStatus: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const port = 5750 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(OUT, "kontakt"), { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.parse(JSON.stringify(s)) : String(s);
    } catch (e) { return `propsReady-Fehler: ${e}`; }
  });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shot(prefix, file, dir = SHOTS) {
    const p = resolve(dir, file);
    await page.screenshot({ path: p });
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    const m = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
    const t = await page.evaluate(`(${TWIG_FN})(${JSON.stringify(dataUrl)})`);
    result.metrics[prefix] = { ...m, file };
    result.twig[prefix] = t;
    return { p, dataUrl, m };
  }

  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);

  // (0) Szene-Dump der Props-Gruppe: WER malt die Extras?
  result.sceneDump = await page.evaluate(() => {
    const g = window.__lf3dProps?.group;
    if (!g) return [{ error: "__lf3dProps.group fehlt" }];
    return g.children.map((m) => {
      const geo = m.geometry;
      if (!geo) return { name: m.name || m.type, kind: m.type, noGeo: true };
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const mat = m.material;
      return {
        name: m.name || m.type,
        visible: m.visible,
        castShadow: !!m.castShadow,
        tris: geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3,
        vertices: geo.attributes.position?.count ?? 0,
        hasColorAttr: !!geo.attributes.color,
        vertexColors: !!mat?.vertexColors,
        matColor: mat?.color ? `#${mat.color.getHexString()}` : null,
        hasMap: !!mat?.map,
        mapSize: mat?.map?.image ? `${mat.map.image.width}x${mat.map.image.height}` : null,
        bbox: bb ? [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z].map((v) => Math.round(v * 100) / 100) : null,
      };
    });
  });

  // (1) Kontext-Übersicht (Vergleichsanker zum Vorlauf).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await settle();
  await shot("uebersicht", `m11-propsgltf-extras-tint-${LABEL}-uebersicht.png`);

  // (2) Je Extra: closeup + Nah-Shot 2 m davor (fixes Framing beider Labels).
  for (const { typ, recipe } of EXTRA_SHOTS) {    await page.evaluate((name) => {
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setLookAt(name);
      window.__lf3d.sight.setHideHero(true);
    }, recipe);
    await settle();
    const { dataUrl } = await shot(`typ_${typ}`, `m11-propsgltf-extras-tint-${LABEL}-typ-${typ}.png`);

    // 4x-Nearest-Crop (AD-Beleg) — nicht Deliverable, nach ~/games/.evidence.
    const crop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
    const zoom = await page.evaluate(({ crop, src }) => new Promise((res) => {
      const img = new Image();
      img.src = src;
      img.decode().then(() => {
        const cv = document.createElement("canvas");
        cv.width = crop.width * 4; cv.height = crop.height * 4;
        const ctx = cv.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/png"));
      });
    }), { crop, src: dataUrl });
    writeFileSync(resolve(OUT, "kontakt", `extras-tint-${LABEL}-${typ}-zoom4x.png`),
      Buffer.from(zoom.replace(/^data:image\/png;base64,/, ""), "base64"));

    // Nah-Shot: Spieler 2 m vor der Instanz, Blick bleibt auf dem Extra.
    const spot = await page.evaluate((name) => {
      const t = window.__lf3d.sight.setLookAt(name);
      if (!t) return null;
      window.__lf3d.sight.setPose(t.x, t.z - 2);
      return t;
    }, recipe);
    if (spot) await shot(`nah_${typ}`, `m11-propsgltf-extras-tint-${LABEL}-nah-${typ}.png`, OUT);
  }

  // (2b) Schatten-Beleg → ans Ende (nach Draw-Call-Messung), weil setPose die
  // Isolation-/Attributions-Sektionen verfälschen würde (K4-Lauf 3: Maske
  // 304k px, weil dort die Kamera am Schatten-Exemplar stand).

  // (3) Mesh-Attribution: Kinder der Props-Gruppe einzeln ausblenden und die
  // geänderten Pixel der Nah-ROI zählen. Belegt den sichtbaren Extras-Pfad.
  {
    const name = EXTRA_SHOTS[0].recipe;
    await page.evaluate((n) => {
      window.__lf3d.sight.setCamera("closeup");
      const t = window.__lf3d.sight.setLookAt(n);
      window.__lf3d.sight.setHideHero(true);
      if (t) window.__lf3d.sight.setPose(t.x, t.z - 2);
    }, name);
    await settle();
    const ref = resolve(OUT, `m11-propsgltf-extras-tint-${LABEL}-attr-ref.png`);
    await page.screenshot({ path: ref });
    const refData = `data:image/png;base64,${readFileSync(ref).toString("base64")}`;
    const children = await page.evaluate(() =>
      window.__lf3dProps.group.children.map((m, i) => ({ i, name: m.name || m.type })));
    const diffFn = `async (a, b) => {
      const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const cv = document.createElement("canvas"); cv.width = ia.width; cv.height = ia.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(ia, 0, 0); const A = ctx.getImageData(0, 0, ia.width, ia.height).data;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(ib, 0, 0); const B = ctx.getImageData(0, 0, ib.width, ib.height).data;
      const x0 = Math.floor(ia.width * 0.25), x1 = Math.floor(ia.width * 0.75);
      const y0 = Math.floor(ia.height * 0.25), y1 = Math.floor(ia.height * 0.85);
      let changed = 0, region = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * ia.width + x) * 4;
        region++;
        if (Math.abs(A[i]-B[i]) + Math.abs(A[i+1]-B[i+1]) + Math.abs(A[i+2]-B[i+2]) > 12) changed++;
      }
      return { changed, region, ratio: Math.round(changed / region * 10000) / 100 };
    }`;
    for (const c of children) {
      await page.evaluate((i) => { window.__lf3dProps.group.children[i].visible = false; }, c.i);
      await settle(30);
      const p = resolve(OUT, `attr-${c.i}.png`);
      await page.screenshot({ path: p });
      const data = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
      const d = await page.evaluate(`(${diffFn})(${JSON.stringify(refData)}, ${JSON.stringify(data)})`);
      result.attribution[c.name] = d;
      await page.evaluate((i) => { window.__lf3dProps.group.children[i].visible = true; }, c.i);
    }
  }

  // (3b) Extras-Isolation: A/B- Maske (atlas4:solid sichtbar vs. versteckt) —
  // nur die echten Extras-Pixel. Mean/Luma/Chroma + Bogenband auf DIESER Maske,
  // plus Vertex-Color-/Tile-Diagnose (warum der Tint nicht ankommt).
  result.isolation = {};
  for (const { typ, recipe } of EXTRA_SHOTS) {
    await page.evaluate((n) => {
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setLookAt(n);
      window.__lf3d.sight.setHideHero(true);
    }, recipe);
    await settle();
    const on = resolve(OUT, `iso-${typ}-on.png`);
    await page.screenshot({ path: on });
    await page.evaluate(() => {
      const m = window.__lf3dProps.group.children.find((c) => c.name === "propbake:atlas4:solid");
      if (m) m.visible = false;
    });
    await settle(20);
    const off = resolve(OUT, `iso-${typ}-off.png`);
    await page.screenshot({ path: off });
    await page.evaluate(() => {
      const m = window.__lf3dProps.group.children.find((c) => c.name === "propbake:atlas4:solid");
      if (m) m.visible = true;
    });
    const isoFn = `async (onUrl, offUrl) => {
      const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
      const [ia, ib] = await Promise.all([load(onUrl), load(offUrl)]);
      const W = ia.width, H = ia.height;
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const ctx = cv.getContext("2d");
      ctx.drawImage(ia, 0, 0); const A = ctx.getImageData(0, 0, W, H).data;
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(ib, 0, 0); const B = ctx.getImageData(0, 0, W, H).data;
      const cols = []; let n = 0, minX = W, maxX = 0, minY = H, maxY = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const d = Math.abs(A[i]-B[i]) + Math.abs(A[i+1]-B[i+1]) + Math.abs(A[i+2]-B[i+2]);
        if (d > 12) { cols.push([A[i], A[i+1], A[i+2], d, x, y]); n++;
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
      if (!n) return { px: 0 };
      const mean = [0,1,2].map((c) => Math.round(cols.reduce((s, p) => s + p[c], 0) / n * 10) / 10);
      const luma = (p) => 0.2126*p[0] + 0.7152*p[1] + 0.0722*p[2];
      const meanL = Math.round(cols.reduce((s, p) => s + luma(p), 0) / n * 10) / 10;
      const chroma = Math.round(cols.reduce((s, p) => s + Math.max(p[0],p[1],p[2]) - Math.min(p[0],p[1],p[2]), 0) / n * 10) / 10;
      // Spread-frei (V8-Stack-Limit bei >65k Maskenpixeln, K4-Lauf 2 crashte).
      const minOf = (a, f) => a.reduce((m, p) => (p[f] < m ? p[f] : m), a[0][f]);
      const maxOf = (a, f) => a.reduce((m, p) => (p[f] > m ? p[f] : m), a[0][f]);
      // Bogenband: unterste 22 % der Masken-BBox.
      const bh = Math.max(3, Math.round((maxY - minY + 1) * 0.22));
      const band = cols.filter((p) => p[5] >= maxY - bh + 1);
      const bandL = band.length ? Math.round(band.reduce((s, p) => s + luma(p), 0) / band.length * 10) / 10 : null;
      const bandDark = band.filter((p) => luma(p) < 60).length;
      // Mittelband (35–65 % der BBox) als Koerper-Referenz fuer den Bogen.
      const my0 = minY + Math.round((maxY - minY) * 0.35), my1 = minY + Math.round((maxY - minY) * 0.65);
      const mid = cols.filter((p) => p[5] >= my0 && p[5] <= my1);
      const midL = mid.length ? Math.round(mid.reduce((s, p) => s + luma(p), 0) / mid.length * 10) / 10 : null;
      const midDark = mid.filter((p) => luma(p) < 60).length;
      // Zentralfenster (50 %×50 % um die Bildmitte) = Ziel-Instanz im closeup
      // (dist 7.5 m, fov 25 ⇒ ein 0,5-m-Extra ≈ 110 px hoch): Bogen messbar.
      const cx0 = Math.floor(W * 0.25), cx1 = Math.floor(W * 0.75);
      const cy0 = Math.floor(H * 0.25), cy1 = Math.floor(H * 0.75);
      const cen = cols.filter((p) => p[4] >= cx0 && p[4] <= cx1 && p[5] >= cy0 && p[5] <= cy1);
      let center = null;
      if (cen.length > 50) {
        // Spread-frei (V8-Stack-Limit bei >65k Maskenpixeln, K4-Lauf 2 crashte).
        const cMinY = minOf(cen, 5), cMaxY = maxOf(cen, 5);
        const cch = Math.max(3, cMaxY - cMinY + 1);
        const cbot = cen.filter((p) => p[5] >= cMaxY - Math.round(cch * 0.18) + 1);
        const cmid = cen.filter((p) => p[5] >= cMinY + Math.round(cch * 0.35) && p[5] <= cMinY + Math.round(cch * 0.65));
        const mL = (a) => a.length ? Math.round(a.reduce((s, p) => s + luma(p), 0) / a.length * 10) / 10 : null;
        center = { px: cen.length, luma: mL(cen),
          chroma: Math.round(cen.reduce((s, p) => s + Math.max(p[0],p[1],p[2]) - Math.min(p[0],p[1],p[2]), 0) / cen.length * 10) / 10,
          rMinusB: Math.round((cen.reduce((s, p) => s + p[0] - p[2], 0) / cen.length) * 10) / 10,
          heightPx: cch, midLuma: mL(cmid), bottomLuma: mL(cbot),
          bowRatio: mL(cmid) ? Math.round((mL(cbot) / mL(cmid)) * 100) / 100 : null,
          bbox: [minOf(cen, 4), cMinY, maxOf(cen, 4), cMaxY] };
      }
      // Groesste zusammenhaengende Masken-Insel = die Ziel-Instanz (ein Extra,
      // keine Beimischung von Boden/anderen Extras). BFS 8-Nachbarschaft.
      const idx = new Int32Array(W * H).fill(-1);
      for (let k = 0; k < cols.length; k++) idx[cols[k][5] * W + cols[k][4]] = k;
      const seen = new Uint8Array(W * H);
      let best = null;
      const stack = [];
      for (let k = 0; k < cols.length; k++) {
        const sx = cols[k][4], sy = cols[k][5], so = sy * W + sx;
        if (seen[so]) continue;
        const comp = []; stack.length = 0; stack.push(so); seen[so] = 1;
        while (stack.length) {
          const o = stack.pop(); const x = o % W, y = (o - x) / W;
          comp.push(idx[o]);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const no = ny * W + nx;
            if (seen[no] || idx[no] < 0) continue;
            seen[no] = 1; stack.push(no);
          }
        }
        if (!best || comp.length > best.length) best = comp;
      }
      let object = null;
      if (best && best.length > 200) {
        const op = best.map((i) => cols[i]);
        const oMinX = minOf(op, 4), oMaxX = maxOf(op, 4);
        const oMinY = minOf(op, 5), oMaxY = maxOf(op, 5);
        const oh = oMaxY - oMinY + 1;
        const obot = op.filter((p) => p[5] >= oMaxY - Math.max(2, Math.round(oh * 0.15)) + 1);
        const omid = op.filter((p) => p[5] >= oMinY + Math.round(oh * 0.4) && p[5] <= oMinY + Math.round(oh * 0.7));
        // AD-Messung (K4): unterste 4 Zeilen ÷ Mittelband — das 15-%-Band
        // verfehlt den Saum am liegenden Ast (gebackene Cream-Lichtkante).
        const olow4 = op.filter((p) => p[5] >= oMaxY - 3);
        const om = [0,1,2].map((c) => Math.round(op.reduce((s, p) => s + p[c], 0) / op.length * 10) / 10);
        const ml = (a) => a.length ? Math.round(a.reduce((s, p) => s + luma(p), 0) / a.length * 10) / 10 : null;
        // K4-AD: Schattierungsstufen messbar machen (p10/p90 der Objekt-Luma).
        const ls = op.map((p) => luma(p)).sort((a, b) => a - b);
        const pc = (q) => Math.round(ls[Math.min(ls.length - 1, Math.floor(q * (ls.length - 1)))] * 10) / 10;
        const hex2 = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
        object = { px: op.length, meanHex: hex2(om), luma: ml(op),
          p10: pc(0.10), p90: pc(0.90),
          chroma: Math.round(op.reduce((s, p) => s + Math.max(p[0],p[1],p[2]) - Math.min(p[0],p[1],p[2]), 0) / op.length * 10) / 10,
          rMinusB: Math.round((om[0] - om[2]) * 10) / 10,
          bbox: [oMinX, oMinY, oMaxX, oMaxY], heightPx: oh,
          midLuma: ml(omid), bottomLuma: ml(obot),
          bowRatio: ml(omid) ? Math.round((ml(obot) / ml(omid)) * 100) / 100 : null,
          bow4: ml(omid) ? Math.round((ml(olow4) / ml(omid)) * 100) / 100 : null };
        // 8x-Nearest-Crop des groessten Extras (AD-Beleg, sauberes Einzelobjekt).
        const pad = 6;
        const bx = Math.max(0, oMinX - pad), by = Math.max(0, oMinY - pad);
        const bw = Math.min(W - bx, oMaxX - oMinX + 1 + pad * 2);
        const bhp = Math.min(H - by, oMaxY - oMinY + 1 + pad * 2);
        const zc = document.createElement("canvas"); zc.width = bw * 8; zc.height = bhp * 8;
        const zctx = zc.getContext("2d"); zctx.imageSmoothingEnabled = false;
        zctx.drawImage(ia, bx, by, bw, bhp, 0, 0, zc.width, zc.height);
        object.cropPng = zc.toDataURL("image/png");
      }
      const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
      // Maske als PNG (rot eingefaerbt) fuer den AD-Beleg.
      const mc = document.createElement("canvas"); mc.width = W; mc.height = H;
      const mctx = mc.getContext("2d"); const md = mctx.createImageData(W, H);
      for (const p of cols) { const i = (p[5]*W + p[4])*4; md.data[i]=255; md.data[i+1]=0; md.data[i+2]=255; md.data[i+3]=255; }
      mctx.putImageData(md, 0, 0);
      return { px: n, meanHex: hx(mean), luma: meanL, chroma,
        rMinusB: Math.round((mean[0]-mean[2])*10)/10,
        bbox: [minX, minY, maxX, maxY],
        band: { px: band.length, luma: bandL, dark: bandDark,
          darkRatio: band.length ? Math.round(bandDark / band.length * 1000)/10 : null },
        mid: { px: mid.length, luma: midL,
          darkRatio: mid.length ? Math.round(midDark / mid.length * 1000)/10 : null },
        center, object,
        maskPng: mc.toDataURL("image/png") };
    }`;
    const onData = `data:image/png;base64,${readFileSync(on).toString("base64")}`;
    const offData = `data:image/png;base64,${readFileSync(off).toString("base64")}`;
    const iso = await page.evaluate(`(${isoFn})(${JSON.stringify(onData)}, ${JSON.stringify(offData)})`);
    if (iso.object && iso.object.cropPng) {
      writeFileSync(resolve(OUT, "kontakt", `extras-tint-${LABEL}-${typ}-objekt8x.png`),
        Buffer.from(iso.object.cropPng.replace(/^data:image\/png;base64,/, ""), "base64"));
      delete iso.object.cropPng;
    }
    if (iso.maskPng) {
      writeFileSync(resolve(OUT, "kontakt", `extras-tint-${LABEL}-${typ}-maske.png`),
        Buffer.from(iso.maskPng.replace(/^data:image\/png;base64,/, ""), "base64"));
      delete iso.maskPng;
    }
    result.isolation[typ] = iso;
  }

  // (3c) Diagnose: Vertex-Colors der Atlas-4-Geometrie + Tile-Bild-Mittel.
  result.diag = await page.evaluate(() => {
    const m = window.__lf3dProps.group.children.find((c) => c.name === "propbake:atlas4:solid");
    if (!m) return { error: "propbake:atlas4:solid fehlt" };
    const col = m.geometry.attributes.color;
    const uniq = new Map();
    for (let i = 0; i < col.count; i += 7) {
      const k = [col.getX(i), col.getY(i), col.getZ(i)].map((v) => v.toFixed(3)).join(",");
      uniq.set(k, (uniq.get(k) ?? 0) + 1);
    }
    let tile = null;
    const img = m.material?.map?.image;
    if (img && img.getContext) {
      const ctx = img.getContext("2d");
      const sums = [];
      for (const idx of [16, 17]) {
        const per = 2, atlas = Math.floor(idx / (per * per)), slot = idx % (per * per);
        const tilePx = 4096 / per;
        const x = (slot % per) * tilePx, y = Math.floor(slot / per) * tilePx;
        const d = ctx.getImageData(x + 8, y + 8, tilePx - 16, tilePx - 16).data;
        let r = 0, g = 0, b = 0, n = 0, alpha0 = 0;
        for (let i = 0; i < d.length; i += 4 * 37) { r += d[i]; g += d[i+1]; b += d[i+2]; n++; if (d[i+3] < 8) alpha0++; }
        sums.push({ tile: idx, atlas, meanR: Math.round(r/n), meanG: Math.round(g/n), meanB: Math.round(b/n), samples: n, transparent: alpha0 });
      }
      tile = sums;
    }
    return {
      colorCount: col.count,
      uniqueColors: [...uniq.entries()].slice(0, 12).map(([k, c]) => ({ linear: k, samples: c })),
      mapIsCanvas: !!(img && img.getContext),
      mapSize: img ? `${img.width}x${img.height}` : null,
      tileMeans: tile,
      material: { vertexColors: !!m.material.vertexColors, color: `#${m.material.color.getHexString()}`, toneMapped: m.material.toneMapped },
    };
  });

  // (4) Draw-Calls/Dreiecke gesamt (__lf3d.info = renderer.info, s. main.ts).
  result.drawCalls = await page.evaluate(() => {
    const r = window.__lf3d.info?.render;
    return r ? { calls: r.calls, triangles: r.triangles } : null;
  });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  // (4b) Schatten-Beleg (K4-AD: „die typ-Shots liegen im Laternenpool und
  // belegen 'lesbar im Schatten' nicht"): je Extra die Instanz mit dem größten
  // Abstand zu allen moor-laternenpfahl-Instanzen; Pose dorthin, ein Frame
  // warten (pose → sim.player), dann setLookAt → nächste Instanz = dieses
  // Exemplar. NACH der Draw-Call-Messung, damit die Pose die Isolation nicht
  // verschiebt (K4-Lauf 3: 304k-px-Maske).
  {
    const lanterns = result.propsStatus?.instances?.["moor-laternenpfahl"] ?? [];
    for (const { typ, recipe } of EXTRA_SHOTS) {
      const cand = result.propsStatus?.instances?.[recipe] ?? [];
      const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
      let best = null;
      for (const c of cand) {
        const d = lanterns.length ? Math.min(...lanterns.map((l) => dist2(c, l))) : 1e9;
        if (!best || d > best.d) best = { c, d };
      }
      if (!best) continue;
      await page.evaluate(({ x, z }) => {
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setHideHero(true);
        window.__lf3d.sight.setPose(x, z);
      }, { x: best.c.x, z: best.c.z });
      await settle(3);
      await page.evaluate((name) => { window.__lf3d.sight.setLookAt(name); }, recipe);
      await settle();
      await shot(`schatten_${typ}`, `m11-propsgltf-extras-tint-${LABEL}-schatten-${typ}.png`);
    }
  }

  result.statusText = await page.evaluate(() => document.getElementById("lf3d-status")?.textContent ?? null);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.propsStatus !== null
  && ["uebersicht", "typ_totholzast", "typ_wurzel", "nah_totholzast", "nah_wurzel"].every((k) => result.metrics[k]);

writeFileSync(join(OUT, `extras-tint-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  label: LABEL,
  rendererString: result.rendererString,
  drawCalls: result.drawCalls,
  metrics: Object.fromEntries(Object.entries(result.metrics).map(([k, v]) => [k, {
    woodPx: v.woodPx, woodMeanHex: v.woodMeanHex, woodLuma: v.woodLuma,
    woodChroma: v.woodChroma, woodRB: v.woodRB, band: v.band,
  }])),
  twig: result.twig,
  attribution: result.attribution,
  sceneDump: result.sceneDump,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
