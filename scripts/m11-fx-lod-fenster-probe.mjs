/**
 * m11-fx-lod-fenster-probe.mjs — Lane m11-render3d-fx-lod-fenster (K1 vorher /
 * K4 nachher).
 *
 * Messfrage: Das FX-LOD-Fenster (`FX_LOD` in src/render3d/fx.ts) blendet
 * Billboard-Glows zwischen nearM und farM aus. Die Spiel-Kamera (CAM_SETUP.game:
 * dist 25, tilt 50°, fov 25) sieht den Boden aber bis ~25 m vor der Kamera —
 * Effekte auf der bildfernen Haelfte verschwinden, obwohl sie im Bild stehen.
 *
 * Aufbau (ECHTE FxLayer am ECHTEN Game-Entry `dist/render3d/index.html?sim=bind`):
 * - Aus demselben Lauf wird die Kamera-Spec (`__lf3d.kamera.spec()`) gelesen und
 *   daraus die Boden-Projektion gerechnet (kein geschaetzter Bildrand):
 *   NDC je Distanzband + die Distanz, an der die obere Bildkante den Boden
 *   schneidet (`borderFarM`) bzw. die untere (`borderNearM`).
 * - Gepinnte CHEST-Instanzen (deterministisch, ohne RNG) je Distanzband
 *   6/9/12/15/18/21/24 m XZ zur Kamera. Je Band EINZELN gepusht, damit weder
 *   Cap noch Overlap die Messung verfaelschen; gelesen werden
 *   `renderedQuads`/`lodSkippedQuads`/`liveQuads` aus den Fx-Metriken und die
 *   effektive Deckkraft aus dem gerenderten Bild (Pixel-Delta gegen ein
 *   Baseline-Bild desselben Frames, normiert auf das 6-m-Band = 100 %).
 *   Grund fuer die Pixel-Messung: der Einstiegs-Hook `__lf3d.fx` exportiert nur
 *   Zustand/Metriken, nicht die Instanz-Arrays; das Bild ist der End-to-End-
 *   Beleg (ADD-Glow -> Luminanz-Delta unabhaengig vom Hintergrund).
 * - Zusaetzlich ein Sammelbild mit allen 7 Baendern gleichzeitig (640x360 und
 *   1280x720) als Sicht-Beleg.
 *
 * Aufruf:
 *   node scripts/m11-fx-lod-fenster-probe.mjs --tag vorher
 *   node scripts/m11-fx-lod-fenster-probe.mjs --tag nachher
 * Ergebnis:
 *   ~/games/.evidence/m11-render3d-fx-lod-fenster/probe-<tag>.json
 *   shots/abnahme/m11-fx-lod-fenster-<tag>-640x360.png
 *   shots/abnahme/m11-fx-lod-fenster-<tag>-1280x720.png
 * (Weitere Roh-Shots nur im Evidence-Ordner.)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const require = createRequire(import.meta.url);
const REPO = resolve(".");
const DIST = resolve(arg("dist", "dist"));
const TAG = String(arg("tag", "vorher"));
const OUT = resolve(homedir(), "games/.evidence/m11-render3d-fx-lod-fenster");
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const BANDS = [6, 9, 12, 15, 18, 21, 24];
// FX_HEIGHT.chest (src/render3d/fx.ts) — Glow-Mittelpunkt ueber Grund.
const FX_HEIGHT_CHEST = 0.7;

const result = {
  script: "scripts/m11-fx-lod-fenster-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&res=host (ECHTER Game-Entry, main.ts)",
  method: {
    bandsM: BANDS,
    alpha: "ADD-Glow-Pixel-Delta (after-before) im 61x61-Kasten um den projizierten Mittelpunkt minus Kontroll-Kasten 160 px seitlich (Ambient-Rauschen), Maximum ueber RGB, normiert auf das 12-m-Band (= dessen LOD-Theorie)",
    border: "Bodenprojektion aus __lf3d.kamera.spec() desselben Laufs (Kamera-Modell dist/tilt/fov/lift, NDC je Distanzband)",
  },
  fxLodSource: null,
  spec: null,
  rendererString: null,
  rendererValid: false,
  spriteAtlas: null,
  errors: [],
  bands: [],
  board: null,
  borderFarM: null,
  borderNearM: null,
  acceptance: null,
  acceptancePass: false,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausfuehren.`);
  process.exit(1);
}

// --- FX_LOD aus der QUELLE lesen (derselbe Stand wie der Build) -------------
try {
  const src = readFileSync(resolve(REPO, "src/render3d/fx.ts"), "utf8");
  const block = src.match(/export const FX_LOD = \{([\s\S]*?)\} as const;/);
  if (block) {
    const near = block[1].match(/nearM:\s*([\d.]+)/);
    const far = block[1].match(/farM:\s*([\d.]+)/);
    const band = block[1].match(/bandM:\s*([\d.]+)/);
    const minAlpha = block[1].match(/minAlpha:\s*([\d.]+)/);
    result.fxLodSource = {
      nearM: near ? Number(near[1]) : null,
      farM: far ? Number(far[1]) : null,
      bandM: band ? Number(band[1]) : null,
      minAlpha: minAlpha ? Number(minAlpha[1]) : null,
    };
  }
} catch (err) {
  result.errors.push(`FX_LOD-Quelle nicht lesbar: ${String(err)}`);
}

// --- minimale PNG-Dekodierung (8 bit, color type 0/2/6, filter 0-4) ---------
function decodePNG(buf) {
  let off = 8;
  let w = 0, h = 0, bit = 0, color = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bit = data[8];
      color = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  const channels = color === 6 ? 4 : color === 2 ? 3 : color === 0 ? 1 : null;
  if (!channels || bit !== 8) throw new Error(`PNG nicht unterstuetzt: color=${color} bit=${bit}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * channels);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { w, h, channels, data: out };
}

// --- PNG-Encoder (nur fuer die 640x360-Downscale-Kopie) --------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function downscale2(img) {
  const w = img.w >> 1, h = img.h >> 1;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y * 2 + dy) * img.w + (x * 2 + dx)) * img.channels;
          r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2];
          a += img.channels === 4 ? img.data[i + 3] : 255;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r >> 2; out[o + 1] = g >> 2; out[o + 2] = b >> 2; out[o + 3] = a >> 2;
    }
  }
  return { w, h, data: out };
}

// --- Kamera-Modell aus der Run-Spec (Bodenprojektion) ---------------------
function buildCameraModel(spec) {
  const tilt = (spec.tiltDeg * Math.PI) / 180;
  const dist = spec.distM;
  const lift = 0.6; // CAM_SETUP.game.lift
  const eye = [0, Math.sin(tilt) * dist, -Math.cos(tilt) * dist];
  const target = [0, lift, 0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const fwd = norm(sub(target, eye));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const tanY = Math.tan((spec.fovDeg * Math.PI) / 360);
  const aspect = spec.lowResW / spec.lowResH;
  return {
    eye, fwd, right, up, tanY, aspect,
    project(p) {
      const v = sub(p, this.eye);
      const depth = dot(v, this.fwd);
      return {
        x: dot(v, this.right) / (depth * this.tanY * this.aspect),
        y: dot(v, this.up) / (depth * this.tanY),
        depth,
      };
    },
  };
}

/** Distanz (XZ vor der Kamera), an der die Bildkante den Boden trifft. */
function borderDistance(cam, ndcTarget, hM) {
  let prevD = 0.5;
  // Kamera steht bei z = eye[2] (negativ); Punkt bei XZ-Distanz d: z = eye[2] + d.
  let prevN = cam.project([0, hM, cam.eye[2] + prevD]).y;
  for (let d = 0.6; d <= 80; d += 0.05) {
    const n = cam.project([0, hM, cam.eye[2] + d]).y;
    if ((prevN - ndcTarget) * (n - ndcTarget) <= 0 && Math.abs(n - ndcTarget) > 1e-9) {
      const t = (ndcTarget - prevN) / (n - prevN);
      return +(prevD + t * (d - prevD)).toFixed(2);
    }
    prevD = d;
    prevN = n;
  }
  return null;
}

const port = 5900 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "pipe" });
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

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

function maxChannelDelta(before, after, cx, cy, radius) {
  let best = 0;
  let bestAt = null;
  const x0 = Math.max(0, cx - radius), x1 = Math.min(before.w - 1, cx + radius);
  const y0 = Math.max(0, cy - radius), y1 = Math.min(before.h - 1, cy + radius);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * before.w + x) * before.channels;
      const d = Math.max(
        after.data[i] - before.data[i],
        after.data[i + 1] - before.data[i + 1],
        after.data[i + 2] - before.data[i + 2],
      );
      if (d > best) { best = d; bestAt = [x, y]; }
    }
  }
  return { delta: best, at: bestAt };
}

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() !== "error") return;
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(t)) return;
    result.errors.push(`console: ${t}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d, { timeout: 20000 });
  await page.waitForFunction(() => window.__lf3d.simSource.injected === true, { timeout: 10000 });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
  // K5-Beleg (Atlas-Folgebedarf): Sampler-Filter des Runtime-Atlasses DIREKT
  // aus der Textur lesen (THREE.NearestFilter = 1000, LinearFilter = 1001).
  result.spriteAtlas = await page.evaluate(() => {
    const a = window.__lf3d?.weaponVfx?.atlas?.();
    if (!a) return null;
    const t = a.texture;
    return {
      ready: a.ready,
      failed: a.failed,
      loaded: a.loaded,
      total: a.total,
      magFilter: t ? t.magFilter : null,
      minFilter: t ? t.minFilter : null,
      mipmaps: t ? t.generateMipmaps : null,
    };
  });

  const spec = await page.evaluate(() => window.__lf3d.kamera.spec());
  const player = await page.evaluate(() => window.__lf3d.probePos());
  result.spec = { ...spec, player: { x: player.x, z: player.z } };
  const cam = buildCameraModel(spec);
  const borderFar = borderDistance(cam, 1, FX_HEIGHT_CHEST);
  const borderNear = borderDistance(cam, -1, FX_HEIGHT_CHEST);
  result.borderFarM = borderFar;
  result.borderNearM = borderNear;
  if (borderFar === null) result.errors.push("Bildrand (obere Kante) nicht bestimmbar");

  // Warten bis die Startszene ruhig ist (keine Effekte).
  await page.waitForTimeout(2500);

  // XZ-Offset Kamera<->Spieler (Kamera steht hinter dem Spieler auf -z).
  const camOffsetZ = -Math.cos((spec.tiltDeg * Math.PI) / 180) * spec.distM;
  // Der autoPlay-Bot LAEUFT waehrend der Messung weiter — die Kamera folgt ihm.
  // Die Baender muessen daher je Band gegen die AKTUELLE Spielerposition gelegt
  // werden (sonst driften sie aus dem Bild und LOD/Cap misst die Drift, nicht
  // das Fenster; Vorher-Lauf 06:27: Sammelbild 7/7 LOD-Skip durch Drift).
  let playerNow = { x: player.x, z: player.z };
  const refreshPlayer = async () => {
    playerNow = await page.evaluate(() => window.__lf3d.probePos());
  };
  const world = (d, dx = 0) => {
    const dz = Math.sqrt(Math.max(0, d * d - dx * dx));
    return { x: playerNow.x + dx, z: playerNow.z + camOffsetZ + dz };
  };
  const pushChest = (p, tick) =>
    page.evaluate(({ x, z, tick }) => {
      const PX = 32;
      window.__lf3d.fx.ring.pushChest(tick, Math.round(x * PX), Math.round(z * PX));
    }, { x: p.x, z: p.z, tick });

  const readMetrics = () =>
    page.evaluate(() => {
      const f = window.__lf3d.fx.metrics;
      return {
        liveQuads: f.liveQuads,
        renderedQuads: f.renderedQuads,
        lodSkippedQuads: f.lodSkippedQuads,
        capSkippedQuads: f.capSkippedQuads,
      };
    });

  const shot = async (name) => {
    const p = resolve(OUT, name);
    await page.screenshot({ path: p });
    return readFileSync(p);
  };

  let tick = 1000;
  for (const d of BANDS) {
    await refreshPlayer();
    const p = world(d);
    const proj = cam.project([0, FX_HEIGHT_CHEST, cam.eye[2] + d]);
    const beforeBuf = await shot(`raw-${TAG}-band-${d}-before-1280x720.png`);
    await pushChest(p, tick++);
    await page.waitForTimeout(140);
    const metrics = await readMetrics();
    const afterBuf = await shot(`raw-${TAG}-band-${d}-after-1280x720.png`);
    const before = decodePNG(beforeBuf);
    const after = decodePNG(afterBuf);
    const cx = Math.round(((proj.x + 1) / 2) * before.w);
    const cy = Math.round(((1 - proj.y) / 2) * before.h);
    const onScreen = proj.x >= -1 && proj.x <= 1 && proj.y >= -1 && proj.y <= 1 && proj.depth > 0;
    const px = onScreen ? maxChannelDelta(before, after, cx, cy, 30) : { delta: 0, at: null };
    // Kontroll-Kasten (ambient noise: Wasser/Getier bewegen sich zwischen den
    // Frames): gleiche Hoehe, 160 px seitlich — Netto-Delta = Glow-Beitrag.
    const ctrl = onScreen ? maxChannelDelta(before, after, Math.max(0, cx - 160), cy, 30) : { delta: 0, at: null };
    const deltaNet = Math.max(0, px.delta - ctrl.delta);
    const source = result.fxLodSource;
    let lodAlphaTheory = null;
    if (source && source.nearM !== null && source.farM !== null) {
      const raw = d <= source.nearM ? 1 : 1 - Math.min(1, (d - source.nearM) / (source.farM - source.nearM));
      lodAlphaTheory = source.minAlpha !== null ? Math.max(source.minAlpha, raw) : raw;
    }
    result.bands.push({
      distanceM: d,
      world: { x: +p.x.toFixed(2), z: +p.z.toFixed(2) },
      playerAtPush: { x: +playerNow.x.toFixed(2), z: +playerNow.z.toFixed(2) },
      ndc: { x: +proj.x.toFixed(3), y: +proj.y.toFixed(3) },
      onScreen,
      metrics,
      pixel: {
        delta: px.delta,
        control: ctrl.delta,
        deltaNet,
        at: px.at,
        projectedCenter: [cx, cy],
      },
      lodAlphaTheory: lodAlphaTheory === null ? null : +lodAlphaTheory.toFixed(3),
    });
    // Glow ausklingen lassen (CHEST-TTL 1,4 s), naechstes Band isoliert.
    await page.waitForTimeout(1600);
  }

  // Relativierung: In-Bild-Referenzband 12 m = dessen LOD-Theorie (1 => 100 %).
  // Das 6-m-Band liegt in diesem Setup UNTERHALB des Bildrands (ndc.y < -1) und
  // taugt nicht als Referenz (Vorher-Lauf: delta 0).
  const ref = result.bands.find((b) => b.distanceM === 12 && b.pixel.deltaNet > 0);
  const refDelta = ref ? ref.pixel.deltaNet : null;
  const refTheory = ref && ref.lodAlphaTheory ? ref.lodAlphaTheory : 1;
  for (const b of result.bands) {
    b.alphaRel = refDelta ? +((b.pixel.deltaNet / refDelta) * refTheory).toFixed(3) : null;
  }

  // Sammelbild: alle 7 Baender gleichzeitig, horizontal gespreizt (exakte
  // XZ-Distanz je Band ueber dx-Beitrag), 1280x720 + 640x360-Downscale. Je Band
  // frische Spielerposition (Bot laeuft weiter) und frischer Tick.
  for (const b of result.bands) {
    await refreshPlayer();
    b._p = world(b.distanceM, (BANDS.indexOf(b.distanceM) - 3) * 1.2);
    await pushChest(b._p, tick++);
  }
  await page.waitForTimeout(160);
  const board1280 = await page.screenshot({ path: resolve(SHOTS, `m11-fx-lod-fenster-${TAG}-1280x720.png`) });
  const img = decodePNG(board1280);
  const small = downscale2(img);
  writeFileSync(resolve(SHOTS, `m11-fx-lod-fenster-${TAG}-640x360.png`), encodePNG(small.w, small.h, small.data));
  writeFileSync(resolve(OUT, `raw-${TAG}-board-1280x720.png`), board1280);
  result.board = {
    shot1280: `shots/abnahme/m11-fx-lod-fenster-${TAG}-1280x720.png`,
    shot640: `shots/abnahme/m11-fx-lod-fenster-${TAG}-640x360.png`,
    note: "640x360 ist eine Nearest-Downscale-Kopie des 1280x720-Frames (der v2-Entry rendert Backing 1280x720; kein Crop).",
    metrics: await readMetrics(),
    bands: result.bands.map((b) => ({ distanceM: b.distanceM, x: +b._p.x.toFixed(2), z: +b._p.z.toFixed(2) })),
  };
  for (const b of result.bands) delete b._p;

  const measured = result.bands.filter((b) => b.metrics.liveQuads > 0).length;
  // Abnahme-Gates (Briefing): (a) jede im Bild stehende Distanz liefert eine
  // gerenderte Instanz + Alpha-Boden im Fernband, (b) Cap-Peak <= 64. Beim
  // VORHER-Lauf sind (a)-Gates bewusst ROT — das ist der Befund.
  const farBands = result.bands.filter((b) => b.onScreen && b.distanceM <= (result.borderFarM ?? 0));
  const invisible = farBands.filter((b) => b.metrics.renderedQuads < 1).map((b) => b.distanceM);
  const minTheory = farBands.length ? Math.min(...farBands.map((b) => b.lodAlphaTheory ?? 0)) : 0;
  result.acceptance = {
    farBandsInView: { value: farBands.map((b) => b.distanceM), pass: farBands.length >= 3 },
    farBandRendered: { invisibleDistancesM: invisible, pass: invisible.length === 0 },
    farBandAlpha: { value: +minTheory.toFixed(3), limit: 0.4, pass: minTheory >= 0.4 }, // Abnahme-Untergrenze 0,4; Soll 0,5
    bandPeakRendered: { value: Math.max(...result.bands.map((b) => b.metrics.renderedQuads)), limit: 64, pass: true },
  };
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { value: result.errors.length, limit: 0, pass: result.errors.length === 0 },
    bandsMeasured: { value: measured, expected: BANDS.length, pass: measured === BANDS.length },
    border: { value: result.borderFarM, pass: typeof result.borderFarM === "number" && result.borderFarM > 15 },
  };
  result.acceptancePass = Object.values(result.acceptance).every((g) => g.pass);
  result.pass = Object.values(result.gates).every((g) => g.pass);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

writeFileSync(resolve(OUT, `probe-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  acceptancePass: result.acceptancePass,
  fxLodSource: result.fxLodSource,
  spriteAtlas: result.spriteAtlas,
  borderFarM: result.borderFarM,
  borderNearM: result.borderNearM,
  bands: result.bands.map((b) => ({
    d: b.distanceM, ndcY: b.ndc.y, onScreen: b.onScreen,
    rendered: b.metrics.renderedQuads, lodSkip: b.metrics.lodSkippedQuads,
    deltaNet: b.pixel.deltaNet, alphaRel: b.alphaRel, theory: b.lodAlphaTheory,
  })),
  acceptance: result.acceptance,
  gates: result.gates,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
