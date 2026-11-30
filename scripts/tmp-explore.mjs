/**
 * TEMP-Exploration (wird geloescht): prueft readPixels-Hook, Sparkle-Alpha-Toggle
 * und projizierten Anker auf ?mock=1&probe=1.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const OUT = resolve(homedir(), "tmp/m11-render3d-pickups-sparkle-tor/explore");
mkdirSync(OUT, { recursive: true });

const port = 6130 + Math.floor(Math.random() * 40);
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(`${base}/render3d/index.html`)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 100));
}

const CLOSEUP = { dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 };

function projectCam(px, pz, gy, W, H) {
  const tilt = (CLOSEUP.tiltDeg * Math.PI) / 180;
  const texel = (2 * CLOSEUP.dist * Math.tan((CLOSEUP.fov * Math.PI) / 360)) / 360;
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  const eye = [sx, gy + Math.sin(tilt) * CLOSEUP.dist, sz - Math.cos(tilt) * CLOSEUP.dist];
  const tgt = [sx, gy + CLOSEUP.lift, sz];
  return { eye, tgt, project(pt) {
    const zAx = norm([eye[0]-tgt[0], eye[1]-tgt[1], eye[2]-tgt[2]]);
    const xAx = norm(cross([0,1,0], zAx));
    const yAx = cross(zAx, xAx);
    const v = [pt[0]-eye[0], pt[1]-eye[1], pt[2]-eye[2]];
    const vz = dot(v, zAx), vx = dot(v, xAx), vy = dot(v, yAx);
    const tanHalf = Math.tan((CLOSEUP.fov * Math.PI) / 360);
    const nx = (vx / -vz) / (tanHalf * (W / H));
    const ny = (vy / -vz) / tanHalf;
    return { x: ((nx + 1) / 2) * W, y: ((1 - ny) / 2) * H };
  }};
}
const cross = (a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=(a)=>{const l=Math.hypot(...a);return a.map(x=>x/l);};

const pw = require("playwright");
const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/render3d/index.html?mock=1&probe=1`, { waitUntil: "load" });
await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 30000 });
await page.evaluate(() => { document.getElementById("lf3d-status")?.remove(); });
await page.evaluate(() => window.__lf3d.sight.setCamera("closeup"));
await page.evaluate(() => window.__lf3d.sight.setPose(64, 64));
await new Promise((r) => setTimeout(r, 400));
const p1 = await page.evaluate(() => window.__lf3d.simSource.player());
await new Promise((r) => setTimeout(r, 300));
const p2 = await page.evaluate(() => window.__lf3d.simSource.player());
const fps = await page.evaluate(() => ({ w: window.__lf3d.lowRes.w, h: window.__lf3d.lowRes.h, glW: document.querySelector("canvas").getContext("webgl2")?.drawingBufferWidth, glH: document.querySelector("canvas").getContext("webgl2")?.drawingBufferHeight }));
const renderer = await page.evaluate(() => window.__lf3d.rendererString);
console.log("player", p1, p2, "lowRes", fps, "renderer", renderer);

// Feed 4 gems, offsets >=1.9 m (ausser Magnetradius 1.5 m)
const feed = await page.evaluate((offs) => {
  const hook = window.__lf3dPickups;
  const a = window.__lf3d.simSource.player();
  const evs = offs.map(([ex, ez], i) => ({
    kind: 1, tick: 0, index: -1,
    x: Math.round((a.x + ex) * 32), y: Math.round((a.z + ez) * 32), aux: 0,
  }));
  let i = 0;
  hook.layer.drainEvents({ count: evs.length, peek: () => evs[i++ % evs.length], drain: () => {} });
  return { gems: hook.layer.director.gems.length, sizes: hook.layer.director.gems.map(g => g.size) };
}, [[-2.3, 0.2], [-1.9, -0.3], [1.9, 0.3], [2.3, -0.2]]);
console.log("feed", feed);
await new Promise((r) => setTimeout(r, 200));

// Instance-Matrizen lesen
const mats = await page.evaluate(() => {
  const hook = window.__lf3dPickups;
  const arr = Array.from(hook.mesh.instanceMatrix.array);
  const data = Array.from(hook.mesh.geometry.attributes.aData.array);
  return { count: hook.mesh.count, mats: arr.slice(0, hook.mesh.count * 16), cells: data.slice(0, hook.mesh.count * 3) };
});
const W = fps.w, H = fps.h;
const gx = p1.x, gz = p1.z;
const gy = (await page.evaluate(([x, z]) => window.__lf3d.fieldProbe(x, z).h, [gx, gz]));
const cam = projectCam(gx, gz, gy, W, H);
console.log("groundY", gy, "eye", cam.eye, "tgt", cam.tgt);

const anchors = [];
for (let i = 0; i < mats.count; i++) {
  const m = mats.mats.slice(i * 16, i * 16 + 16); // column-major
  const wx = m[12], wy = m[13], wz = m[14], h = m[0];
  const cell = mats.cells[i * 3];
  const lx = (8.5 / 32) - 0.5, ly = 1 - (5.5 / 32);
  const p = cam.project([wx + lx * h, wy + ly * h, wz]);
  anchors.push({ i, wx, wy, wz, h, cell, sx: p.x, sy: p.y });
}
console.log("anchors", JSON.stringify(anchors));

// Probe-Hook: Fensterpunkte setzen und lesen
async function grabWindow(cx, cy, r) {
  const pts = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) pts.push([Math.round(cx) + dx, Math.round(cy) + dy]);
  return await page.evaluate(async (pts) => {
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    const H = gl.drawingBufferHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const out = [];
    for (const [x, y] of pts) {
      const px = new Uint8Array(4);
      gl.readPixels(x, H - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      out.push([px[0], px[1], px[2]]);
    }
    return out;
  }, pts);
}

// Sparkle-Alpha-Toggle im Atlas-Canvas
const toggle = await page.evaluate(() => {
  const hook = window.__lf3dPickups;
  const tex = hook.mesh.material.uniforms.uAtlas.value;
  const canvas = tex.image;
  const c = canvas.getContext("2d");
  const spots = [[8, 5], [40, 5], [72, 5], [144, 9]];
  const saved = spots.map(([x, y]) => Array.from(c.getImageData(x, y, 1, 1).data));
  window.__sparkleToggle = {
    off: () => { for (const [x, y] of spots) c.clearRect(x, y, 1, 1); tex.needsUpdate = true; },
    on: () => { spots.forEach(([x, y], i) => { const d = saved[i]; c.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`; c.fillRect(x, y, 1, 1); }); tex.needsUpdate = true; },
    saved,
  };
  return { canvas: [canvas.width, canvas.height], saved };
});
console.log("toggle", JSON.stringify(toggle));

// Messung: A (sparkle an) / B (sparkle aus) Fenster je Anker
const results = [];
for (const a of anchors) {
  await page.evaluate(() => window.__sparkleToggle.on());
  await new Promise((r) => setTimeout(r, 120));
  const A = await grabWindow(a.sx, a.sy, 3);
  await page.evaluate(() => window.__sparkleToggle.off());
  await new Promise((r) => setTimeout(r, 120));
  const B = await grabWindow(a.sx, a.sy, 3);
  await page.evaluate(() => window.__sparkleToggle.on());
  // max near-white + diff
  let best = null;
  for (let k = 0; k < A.length; k++) {
    const av = A[k], bv = B[k];
    const diff = (av[0]-bv[0]) + (av[1]-bv[1]) + (av[2]-bv[2]);
    const minA = Math.min(av[0], av[1], av[2]);
    if (best === null || diff > best.diff) best = { k, av, bv, diff, minA };
  }
  results.push({ a, best });
}
console.log(JSON.stringify({ errors, results }, null, 1));

// Ganzes Bildpaar mit/ohne Sparkle als PNG speichern (Sichtprüfung)
await page.evaluate(() => window.__sparkleToggle.on());
await new Promise((r) => setTimeout(r, 150));
await page.screenshot({ path: resolve(OUT, "sparkle-on.png") });
await page.evaluate(() => window.__sparkleToggle.off());
await new Promise((r) => setTimeout(r, 150));
await page.screenshot({ path: resolve(OUT, "sparkle-off.png") });
await page.evaluate(() => window.__sparkleToggle.on());
await browser.close();
srv.kill();
console.log("done", OUT);
