/**
 * m11-hit-waffen-id-probe.mjs — Lane m11-render3d-hit-waffen-id (K1 vorher / K4 nachher).
 *
 * Beleg am ECHTEN v2-Entry (`dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`):
 * HIT-Events werden ueber `__lf3d.fx.ring.pushHit(..., weaponId)` in DENSELBEN
 * SimEventRing gepusht, den `FxLayer.update` je Frame drainiert (Debug-Hook,
 * s. main.ts `fx: { ring: fxRing }`). Das Skript misst je Waffe:
 *   - spriteTile der aktiven HIT-Quads (`weaponVfx.quads()` kind === 2)
 *   - Canvas-Readback: Treffer-Pixelzahl, mittlere RGB des Treffers, lumaMax
 * Rueckgabewerte nach `<out>/<tag>.json`; die AD-Bilder liegen in
 * `shots/abnahme/m11-hit-waffen-id-*.png` (Canvas-Readback = EXAKTER Frame,
 * kein Playwright-Screenshot-Delay bei ttl 0,12 s).
 *
 * METHODIK (Briefing Pflicht):
 *  - FX-Pixel NUR per Canvas-Readback (`?probe=1` → preserveDrawingBuffer).
 *  - Feste virtuelle Uhr: `?sim=bind` (Seed 90210) + `source.stepTick()` fuer
 *    den Ambient-Vorlauf; `combat=0` haelt Projektile/Gegnerbewegung aus dem Bild.
 *  - Messung je Waffe getrennt (eigene Aus-/Trefferpaare) + ein gemeinsamer
 *    Frame mit BEIDEN Waffen fuer die AD-Sicht.
 *
 * GATES — VOR der Messung fixiert (keine Wiederholungs-Wahl):
 *   G1 hitSlots >= 1 je Waffe (HIT erreicht den Ring)
 *   G2 VORHER: spriteTile(flail) == spriteTile(frost) == FX_HIT_IMPACT_TILE_DEFAULT (60)
 *      NACHHER: spriteTile(flail) == 60 UND spriteTile(frost) == 61 (fx.ts-Mapping)
 *   G3 Treffer im Bild sichtbar: hitPixels >= 120 je Waffe
 *   G4 jsErrors == 0
 *   G5 renderer kein SwiftShader/llvmpipe
 *   G6 beide Waffen im Gemeinschaftsframe: 2 HIT-Slots, verschiedene spriteTile
 *   INFORMATIV (AD): meanRGB je Waffe — Tint-Unterscheidung im Bild.
 *
 * KEINE FPS-/Echtzeitmessung (Pixel-/JS-Zaehler) → ohne flock.
 * Aufruf: npm run build && node scripts/m11-hit-waffen-id-probe.mjs --tag vorher
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-hit-waffen-id")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);

/** Numerische Waffen-Kennung (Vertrag SIM_WEAPON_ID_BY_ID in src/sim/events.ts). */
const WEAPONS = [
  { name: "flail", simWeaponId: 2, expectedTile: 60 },
  { name: "frost", simWeaponId: 3, expectedTile: 61 },
];

// ---------------------------------------------------------------- PNG-Decode
function decodePng(buf) {
  let off = 8;
  let w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`PNG bitDepth ${bitDepth} nicht unterstuetzt`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : null;
  if (channels === null) throw new Error(`PNG colorType ${colorType} nicht unterstuetzt`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * channels);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = raw[p + x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        v = (v + pred) & 0xff;
      }
      cur[x] = v;
    }
    p += stride;
  }
  return { w, h, channels, data: out };
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Treffer-ROI = alle Pixel, die gegenueber dem Aus-Paar deutlich heller wurden.
 * Der Treffer wird per argmax-Delta lokalisiert (staerkste neue Helligkeit),
 * die ROI ist 120x120 um diesen Punkt — die Post-Kette (Auto-Exposure) hebt
 * sonst das ganze Bild an und verwaessert den Tint. */
function measureHit(hit, bgA, bgB, noiseP95) {
  const thr = Math.max(20, noiseP95 * 1.5);
  const M = 48; // HUD-Raender ausklammern
  let best = -1e9, bx = 0, by = 0;
  for (let y = M; y < hit.h - M; y++) {
    for (let x = M; x < hit.w - M; x++) {
      const o = (y * hit.w + x) * hit.channels;
      const lh = luma(hit.data[o], hit.data[o + 1], hit.data[o + 2]);
      const la = luma(bgA.data[o], bgA.data[o + 1], bgA.data[o + 2]);
      const lb = luma(bgB.data[o], bgB.data[o + 1], bgB.data[o + 2]);
      const d = lh - Math.max(la, lb);
      if (d > best) { best = d; bx = x; by = y; }
    }
  }
  const R = 60;
  const x0 = Math.max(0, Math.min(hit.w - 2 * R, bx - R));
  const y0 = Math.max(0, Math.min(hit.h - 2 * R, by - R));
  let pixels = 0, sumR = 0, sumG = 0, sumB = 0, lumaMax = 0;
  const hitPx = [];
  for (let y = y0; y < y0 + 2 * R; y++) {
    for (let x = x0; x < x0 + 2 * R; x++) {
      const o = (y * hit.w + x) * hit.channels;
      const lh = luma(hit.data[o], hit.data[o + 1], hit.data[o + 2]);
      if (lh > lumaMax) lumaMax = lh;
      const la = luma(bgA.data[o], bgA.data[o + 1], bgA.data[o + 2]);
      const lb = luma(bgB.data[o], bgB.data[o + 1], bgB.data[o + 2]);
      if (lh - Math.max(la, lb) <= thr) continue;
      pixels++;
      sumR += hit.data[o]; sumG += hit.data[o + 1]; sumB += hit.data[o + 2];
      hitPx.push([lh, hit.data[o], hit.data[o + 1], hit.data[o + 2]]);
    }
  }
  const mean = pixels > 0
    ? [sumR / pixels, sumG / pixels, sumB / pixels].map((v) => +v.toFixed(1))
    : null;
  // Kernfarbe = Mittel der hellsten 25 % der Trefferpixel — dort sitzt der
  // Tint des Einschlag-Tiles, waehrend der Rand vom Hintergrund/Exposure
  // verwaessert wird (AD-Beleg "zwei Waffen unterscheidbar").
  hitPx.sort((a, b) => b[0] - a[0]);
  const core = hitPx.slice(0, Math.max(1, Math.ceil(hitPx.length * 0.25)));
  const coreMeanRGB = core.length
    ? [1, 2, 3].map((k) => +(core.reduce((acc, p) => acc + p[k], 0) / core.length).toFixed(1))
    : null;
  return {
    hitPixels: pixels,
    meanRGB: mean,
    coreMeanRGB,
    lumaMax: +lumaMax.toFixed(1),
    threshold: +thr.toFixed(2),
    argmaxDelta: +best.toFixed(1),
    roi: { x: x0, y: y0, w: 2 * R, h: 2 * R },
  };
}

function noiseP95(a, b) {
  const M = 48;
  const arr = [];
  for (let y = M; y < a.h - M; y++) {
    for (let x = M; x < a.w - M; x++) {
      const o = (y * a.w + x) * a.channels;
      arr.push(Math.abs(
        luma(a.data[o], a.data[o + 1], a.data[o + 2]) - luma(b.data[o], b.data[o + 1], b.data[o + 2]),
      ));
    }
  }
  arr.sort((x, y) => x - y);
  return +arr[Math.floor(arr.length * 0.95)].toFixed(2);
}

const result = {
  lane: "m11-render3d-hit-waffen-id",
  tag: TAG,
  entry: `/render3d/index.html?sim=bind&probe=1&res=host&combat=0 (${VW}x${VH})`,
  at: new Date().toISOString(),
  viewport: { w: VW, h: VH },
  weapons: [],
  both: null,
  jsErrors: [],
  gates: {
    G1_hitSlots: 1,
    G2_tile: TAG === "nachher" ? "flail=60,frost=61" : "flail=frost=60",
    G3_hitPixels: 120,
    G4_jsErrors: 0,
    G6_twoDistinctTiles: true,
  },
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
mkdirSync(SHOTS, { recursive: true });
mkdirSync(resolve(homedir(), "tmp/m11-render3d-hit-waffen-id"), { recursive: true });

const port = 6600 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    result.jsErrors.push(`console: ${m.text()}`);
  });

  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=0`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d, { timeout: 25000 });
  await page.waitForFunction(() => window.__lf3d.simSource.injected === true, { timeout: 10000 });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  await page.evaluate(() => window.__lf3d.setResolution(1280, 720));
  await page.waitForTimeout(600);
  // Virtuelle Uhr: 120 feste Sim-Schritte fuer Ambient/Sicht (fester Seed).
  await page.evaluate(async () => {
    const src = window.__lf3dSimBind?.source;
    if (src?.stepTick) for (let i = 0; i < 120; i++) src.stepTick();
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
  await page.waitForTimeout(400);

  const readback = async (name) => {
    const dataUrl = await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"));
    const buf = Buffer.from(String(dataUrl).split(",")[1], "base64");
    const file = resolve(OUT, `${name}-${TAG}.png`);
    writeFileSync(file, buf);
    return { file, img: decodePng(buf) };
  };

  /** HIT-Loop mit Waffen-Kennung; 1 Treffer/Frame, offener Boden 3 m oestlich. */
  const startHits = (weaponIds, offsets) => page.evaluate(({ weaponIds, offsets }) => {
    const st = { on: true, n: 0 };
    window.__probeHits = st;
    const loop = () => {
      if (!st.on) return;
      const ring = window.__lf3d.fx.ring;
      const p = window.__lf3d.simSource.player();
      st.n++;
      for (let i = 0; i < weaponIds.length; i++) {
        ring.pushHit(st.n * 7 + i, -1, (p.x + offsets[i]) * 32, p.z * 32, 45, weaponIds[i]);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, { weaponIds, offsets });
  const stopHits = () => page.evaluate(() => {
    if (window.__probeHits) window.__probeHits.on = false;
  });
  const hitSlots = () => page.evaluate(() => window.__lf3d.weaponVfx.quads()
    .filter((q) => q.kind === 2)
    .map((q) => ({ spriteTile: q.spriteTile, spriteFrames: q.spriteFrames, x: q.x, z: q.z })));

  // Je Waffe: Aus-Paar (Rauschen) → Treffer-Loop → 2 Readbacks + Slots.
  for (const w of WEAPONS) {
    await stopHits();
    await page.waitForTimeout(320);
    const offA = await readback(`off-a-${w.name}`);
    await page.waitForTimeout(45);
    const offB = await readback(`off-b-${w.name}`);
    const noise = noiseP95(offA.img, offB.img);
    await startHits([w.simWeaponId], [3.0]);
    await page.waitForTimeout(120);
    const frames = [];
    for (let k = 0; k < 2; k++) {
      const rb = await readback(`hit-${w.name}-${k}`);
      frames.push({ index: k, file: rb.file, metrics: measureHit(rb.img, offA.img, offB.img, noise) });
      await page.waitForTimeout(60);
    }
    const slots = await hitSlots();
    const expected = TAG === "nachher" ? w.expectedTile : 60;
    result.weapons.push({
      weapon: w.name,
      simWeaponId: w.simWeaponId,
      expectedTile: expected,
      noiseP95: noise,
      spriteTiles: [...new Set(slots.map((s) => s.spriteTile))],
      slotCount: slots.length,
      frames,
      gate_G1: slots.length >= 1,
      gate_G2: slots.length >= 1 && slots.every((s) => s.spriteTile === expected),
      gate_G3: frames.every((f) => f.metrics.hitPixels >= 120),
    });
  }

  // Gemeinschaftsbild: BEIDE Waffen gleichzeitig (AD-Kriterium C).
  await stopHits();
  await page.waitForTimeout(320);
  await startHits(WEAPONS.map((w) => w.simWeaponId), [2.2, 4.6]);
  await page.waitForTimeout(140);
  const bothRb = await readback("both");
  const bothSlots = await hitSlots();
  const bothShot = resolve(SHOTS, `m11-hit-waffen-id-${VW}x${VH}-${TAG}.png`);
  writeFileSync(bothShot, readFileSync(bothRb.file));
  await page.screenshot({ path: resolve(OUT, `both-playwright-${TAG}.png`) });
  result.both = {
    file: bothRb.file,
    shot: bothShot,
    slotCount: bothSlots.length,
    spriteTiles: bothSlots.map((s) => s.spriteTile),
    distinctTiles: [...new Set(bothSlots.map((s) => s.spriteTile))].length,
    // vorher: BEIDE Waffen dasselbe Tile (ein Tile fuer alle) - nachher: 2 Tiles.
    gate_G6: TAG === "nachher"
      ? bothSlots.length >= 2 && new Set(bothSlots.map((s) => s.spriteTile)).size >= 2
      : bothSlots.length >= 2 && new Set(bothSlots.map((s) => s.spriteTile)).size === 1,
  };
  await stopHits();

  result.gate_G4 = result.jsErrors.length === 0;
  result.gate_G5 = result.rendererValid;
  const allWeaponsPass = result.weapons.every((w) => w.gate_G1 && w.gate_G2 && w.gate_G3);
  result.verdict = allWeaponsPass && result.gate_G4 && result.gate_G5 && result.both.gate_G6 ? "PASS" : "FAIL";

  const jsonFile = resolve(OUT, `${TAG}.json`);
  writeFileSync(jsonFile, JSON.stringify(result, null, 1));
  console.log(`JSON: ${jsonFile}`);
  console.log(`Renderer: ${result.rendererString}`);
  for (const w of result.weapons) {
    console.log(`${w.weapon} (id ${w.simWeaponId}): tiles=${JSON.stringify(w.spriteTiles)} `
      + `erwartet=${w.expectedTile} hitPixels=${w.frames.map((f) => f.metrics.hitPixels).join("/")} `
      + `meanRGB=${JSON.stringify(w.frames[0]?.metrics.meanRGB)} G1=${w.gate_G1} G2=${w.gate_G2} G3=${w.gate_G3}`);
  }
  console.log(`beide: slots=${result.both.slotCount} tiles=${JSON.stringify(result.both.spriteTiles)} G6=${result.both.gate_G6}`);
  console.log(`jsErrors=${result.jsErrors.length} genommen=${result.verdict}`);
  if (result.verdict !== "PASS") process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill("SIGTERM");
}
