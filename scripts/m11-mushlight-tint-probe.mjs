/**
 * scripts/m11-mushlight-tint-probe.mjs — Lane m11-worldgen-mushlight-tint.
 *
 * Probe zu den 102 sichtbaren detail_mushlight-Sprites (Legacy-GIFTPILZ rot/weiß
 * mit GELBEM Glow-Halo, ZIELBILD = hell türkis selbstleuchtende Hüte):
 *
 *  Teil A (immer): Sprite-Farben des detail_mushlight-Pfads aus dem GEBACKENEN
 *    Preview-Atlas — src/worldgen/preview/textures.ts (paintMushlight) wird mit
 *    rolldown (im node_modules vorhanden) zu einem ESM-Bundle gebacken
 *    (~/tmp/m11-worldgen-mushlight-tint/), dort makeSpriteAtlas() aufgerufen und
 *    die Atlas-Zelle SPRITE_MUSHLIGHT pixelweise ausgewertet:
 *      - eindeutige Farben mit Häufigkeit + Hue/Sat/Val,
 *      - Türkis-Anteil (gepinnte Familie Hue 165–200°, sat ≥ 0.25, val ≥ 50),
 *      - Gelb-Anteil (Hue 40–80°, sat ≥ 0.2) — der alte Halo-Ton,
 *      - Halo-Region (Kreis r ≤ 5 um die Hut-Spitze) separat.
 *
 *  Teil B (--render 1): Sichtbeleg im ECHTEN Renderer (Muster
 *    m11-render3d-ambientlife-probe: vite-Middleware + Mini-Szene aus den
 *    echten Modulen LightsRig/WorldField/DetailLayer, Kamera-Mathematik 1:1 aus
 *    main.ts). Zwei Festzeit-Frames t=7.25: nah (dist 14, Spieldistanz) und
 *    zoom (dist 3.2, Pilz-Nahaufnahme). Je Shot Pixel-Zähler türkis/gelb.
 *
 * KEIN FPS-/Echtzeit-Messskript (nur Festzeit-Frames + Standbilder) → läuft
 * OHNE flock (Regel: Mess-Sperre nur für FPS/Echtzeit).
 *
 * Aufruf:
 *   node scripts/m11-mushlight-tint-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-mushlight-tint]
 *       [--render 0|1] [--shotsdir shots/abnahme] [--label-zoom NAME]
 *
 * Ergebnis: <out>/mushlight-<label>.json
 *   + (--render 1) <out>/mushlight-<label>-nah.png, -zoom.png
 *   + (--shotsdir) Kopie des Zoom-Shots als <shotsdir>/m11-mushlight-tint-<label-zoom>.png
 */
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import http from "node:http";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const RENDER = arg("render", "0") === "1";
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-mushlight-tint")));
const SHOTSDIR = arg("shotsdir", "");
const ZOOM_NAME = arg("label-zoom", `m11-mushlight-tint-${LABEL}`);
const VW = 640;
const VH = 360;
const T = 7.25; // Festzeit-Frame (Nacht, wie ambientlife-probe)

const result = {
  script: "scripts/m11-mushlight-tint-probe.mjs",
  lane: "m11-worldgen-mushlight-tint",
  label: LABEL,
  at: new Date().toISOString(),
  pinned: {
    tuerkis: "hue 165–200°, sat ≥ 0.25, val ≥ 50 (ZIELBILD-Familie, tuerkis-korridor)",
    gelb: "hue 40–80°, sat ≥ 0.2 (Legacy-Glow-Halo lanternWhite/glow/lantern)",
    akzeptanz: "gelb = 0 Pixel im Sprite, türkis-Anteil Halo+Hut dominiert",
  },
  errors: [],
  sprite: null, // Teil A
  render: null, // Teil B
  pass: false,
};

// --- Teil A: Sprite-Farben aus dem gebackenen Preview-Atlas -----------------

function hueDeg(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const mx = Math.max(rn, gn, bn), mn = Math.min(rn, gn, bn);
  const d = mx - mn;
  if (d === 0) return 0;
  let h;
  if (mx === rn) h = 60 * (((gn - bn) / d) % 6);
  else if (mx === gn) h = 60 * ((bn - rn) / d + 2);
  else h = 60 * ((rn - gn) / d + 4);
  return h < 0 ? h + 360 : h;
}

const TUERKIS = (r, g, b) => {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255;
  const s = mx === 0 ? 0 : (mx - mn) / mx;
  return hueDeg(r, g, b) >= 165 && hueDeg(r, g, b) <= 200 && s >= 0.25 && mx * 255 >= 50;
};
const GELB = (r, g, b) => {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255;
  const s = mx === 0 ? 0 : (mx - mn) / mx;
  const h = hueDeg(r, g, b);
  return h >= 40 && h <= 80 && s >= 0.2;
};

async function analyseSprite() {
  // Bundle frisch backen (Mess-Skript-Werkzeug, kein Deliverable → ~/tmp).
  const work = resolve(homedir(), "tmp/m11-worldgen-mushlight-tint");
  mkdirSync(work, { recursive: true });
  const bundle = resolve(work, `atlas-${LABEL}.mjs`);
  execSync(
    `npx rolldown src/worldgen/preview/textures.ts -o ${bundle} --format esm --platform node`,
    { cwd: process.cwd(), stdio: "pipe" },
  );
  const mod = await import(pathToFileURL(bundle).href);
  const atlas = mod.makeSpriteAtlas();
  const SPRITE_MUSHLIGHT = mod.SPRITE_MUSHLIGHT ?? 6;
  const CELL = mod.SPRITE_CELL ?? 32;
  const ox = SPRITE_MUSHLIGHT * CELL;
  const tip = { x: 16, y: 19 }; // Hut-Spitze (paintMushlight: cx, tipY)

  const colors = new Map(); // "r,g,b" → count
  let opaque = 0;
  const halo = { n: 0, tuerkis: 0, gelb: 0, colors: new Map() };
  let tuerkisPx = 0;
  let gelbPx = 0;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const o = (y * atlas.width + ox + x) * 4;
      if (atlas.data[o + 3] < 128) continue; // Alpha-Test-Sprite
      opaque++;
      const r = atlas.data[o], g = atlas.data[o + 1], b = atlas.data[o + 2];
      const key = `${r},${g},${b}`;
      colors.set(key, (colors.get(key) ?? 0) + 1);
      const t = TUERKIS(r, g, b);
      const yl = GELB(r, g, b);
      if (t) tuerkisPx++;
      if (yl) gelbPx++;
      if (Math.hypot(x - tip.x, y - tip.y) <= 5) {
        halo.n++;
        if (t) halo.tuerkis++;
        if (yl) halo.gelb++;
        halo.colors.set(key, (halo.colors.get(key) ?? 0) + 1);
      }
    }
  }
  const colorTable = [...colors.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => {
      const [r, g, b] = key.split(",").map(Number);
      return {
        hex: `0x${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`,
        rgb: key,
        n,
        hue: +hueDeg(r, g, b).toFixed(1),
        tuerkis: TUERKIS(r, g, b),
        gelb: GELB(r, g, b),
      };
    });
  return {
    source: "src/worldgen/preview/textures.ts paintMushlight (gebackener Atlas, makeSpriteAtlas)",
    sprite: SPRITE_MUSHLIGHT,
    cell: CELL,
    opaquePixels: opaque,
    tuerkisPixels: tuerkisPx,
    tuerkisShare: +(tuerkisPx / opaque).toFixed(4),
    gelbPixels: gelbPx,
    gelbShare: +(gelbPx / opaque).toFixed(4),
    haloRegion: {
      radiusPx: 5,
      n: halo.n,
      tuerkisShare: +(halo.tuerkis / halo.n).toFixed(4),
      gelbShare: +(halo.gelb / halo.n).toFixed(4),
      colors: [...halo.colors.entries()].sort((a, b) => b[1] - a[1]).map(([rgb, n]) => ({ rgb, n })),
    },
    colors: colorTable,
  };
}

try {
  result.sprite = await analyseSprite();
} catch (err) {
  result.errors.push(`Teil A: ${err}`);
}

// --- Teil B: Sichtbeleg im echten Renderer -----------------------------------

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer } from "/src/render3d/details";
import { MOOR_DETAILS, placeDetails } from "/assets/world/detail-set";
import { FIELD } from "/src/render3d/worldfield";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(${VW}, ${VH});
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, ${VW} / ${VH}, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);

const anchor = findWalkableAnchor();
const mushrooms = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.sprite === 6);
const mush = mushrooms[0] ?? null;
// Laterne (Fokus) bleibt beim Spieler-Anker — im Spiel folgt sie dem Spieler;
// FLUTET man den Pilz direkt (focus = Pilz), liest der Zoom als Orange-Flut.
const focus = { x: anchor.x, z: anchor.z };

// Kamera-Mathematik 1:1 aus main.ts (game/closeup-Zweig, texel-snap inklusive).
function playerCam(px, pz, dist, tiltDeg, fov, lift) {
  const tilt = (tiltDeg * Math.PI) / 180;
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / ${VH};
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  camera.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, heightNearest(sx, sz) + lift, sz);
}

const camRight = new THREE.Vector3();
function frameAt(t) {
  lights.update(focus.x, focus.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  details.update(camera.position, camRight, t);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}

// Pixel-Zähler türkis/gelb (Spiegel der gepinnten Probe-Definition).
function countPx(url) {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => {
    const c = document.createElement("canvas");
    c.width = ${VW}; c.height = ${VH};
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, ${VW}, ${VH}).data;
    let tuerkis = 0, gelb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx === 0) continue;
      const dd = mx - mn;
      let h;
      if (mx === r) h = (60 * (((g - b) / dd) % 6) + 360) % 360;
      else if (mx === g) h = 60 * ((b - r) / dd + 2);
      else h = 60 * ((r - g) / dd + 4);
      const s = dd / mx;
      n++;
      if (h >= 165 && h <= 200 && s >= 0.25 && mx >= 50 / 255) tuerkis++;
      if (h >= 40 && h <= 80 && s >= 0.2) gelb++;
    }
    return { tuerkis, gelb, px: n, share: +(tuerkis / n).toFixed(4) };
  });
}

window.__probeRun = async () => {
  const shots = {};
  const tx = mush ? mush.x : anchor.x;
  const tz = mush ? mush.y : anchor.z;
  // nah: Spieldistanz (Kontext), zoom: Pilz-Nahaufnahme (dist 2.5).
  playerCam(tx, tz, 14, 50, 25, 0.6);
  shots.nah = { cam: { dist: 14 }, png: frameAt(${T}), counts: await countPx(frameAt(${T})) };
  playerCam(tx, tz, 2.5, 50, 25, 0.12);
  shots.zoom = { cam: { dist: 2.5 }, png: frameAt(${T}), counts: await countPx(frameAt(${T})) };
  return {
    shots,
    counts: details.countsByKind,
    mushPos: mush ? { x: mush.x, y: mush.y, scale: mush.scale } : null,
    rendererString: (() => {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
  };
};
window.__probeReady = true;
</script>
</body></html>`;

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

if (RENDER) {
  const port = 5700 + Math.floor(Math.random() * 300);
  let viteServer = null;
  let browser = null;
  try {
    const vite = await import("vite");
    viteServer = await vite.createServer({
      root: process.cwd(),
      logLevel: "error",
      server: { middlewareMode: true, hmr: false },
    });
    const server = http.createServer((req, res) => {
      if (req.url && req.url.startsWith("/__probe")) {
        viteServer.transformIndexHtml("/__probe", PAGE).then((html) => {
          res.setHeader("content-type", "text/html; charset=utf-8");
          res.end(html);
        }).catch((e) => { res.statusCode = 500; res.end(String(e)); });
        return;
      }
      viteServer.middlewares(req, res, () => { res.statusCode = 404; res.end(); });
    });
    await new Promise((res) => server.listen(port, "127.0.0.1", res));
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/__probe`);
        if (r.ok) break;
      } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    mkdirSync(OUT, { recursive: true });
    const pw = loadPlaywright();
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return; // fehlende GLB-Props: messneutral
      result.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });
    const probe = await page.evaluate(() => window.__probeRun());
    result.render = {
      at: new Date().toISOString(),
      rendererString: probe.rendererString,
      rendererValid: !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString)),
      counts: probe.counts,
      mushPos: probe.mushPos,
      shots: {},
    };
    if (!result.render.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);
    for (const cam of ["nah", "zoom"]) {
      const p = resolve(OUT, `mushlight-${LABEL}-${cam}.png`);
      writeFileSync(p, Buffer.from(probe.shots[cam].png.split(",")[1], "base64"));
      result.render.shots[cam] = { png: p, counts: probe.shots[cam].counts };
      if (SHOTSDIR && cam === "zoom") {
        mkdirSync(SHOTSDIR, { recursive: true });
        const dst = resolve(SHOTSDIR, `${ZOOM_NAME}.png`);
        copyFileSync(p, dst);
        result.render.shots.zoom.abnahme = dst;
      }
    }
  } catch (err) {
    result.errors.push(`Teil B: ${err}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (viteServer) await viteServer.close().catch(() => {});
  }
}

// --- Urteil ------------------------------------------------------------------
// Akzeptanz (vor der Messung festgelegt, Lane-Briefing Karte 4):
//   gelbPixels = 0 UND türkis-Anteil im Sprite ≥ 0.25 (Halo+Hut dominieren)
//   UND (--render 1) Renderer gültig, keine Fehler.
result.pass = result.errors.length === 0
  && result.sprite !== null
  && result.sprite.gelbPixels === 0
  && result.sprite.tuerkisShare >= 0.25
  && (!RENDER || (result.render !== null && result.render.rendererValid));

mkdirSync(OUT, { recursive: true });
const jsonPath = resolve(OUT, `mushlight-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, json: jsonPath }, null, 2));
process.exit(result.pass ? 0 : 1);
