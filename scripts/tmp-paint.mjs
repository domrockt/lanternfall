import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const port = 6240 + Math.floor(Math.random() * 40);
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/render3d/index.html`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }

const pw = require("playwright");
const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", String(e)));
await page.goto(`${base}/render3d/index.html?mock=1&probe=1`, { waitUntil: "load" });
await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 30000 });
await page.evaluate(() => { document.getElementById("lf3d-status")?.remove(); window.__lf3d.sight.setCamera("closeup"); window.__lf3d.sight.setPose(64, 64); });
await new Promise((r) => setTimeout(r, 500));

await page.evaluate((offs) => {
  const hook = window.__lf3dPickups;
  const a = window.__lf3d.simSource.player();
  const evs = offs.map(([ex, ez]) => ({ kind: 1, tick: 0, index: -1, x: Math.round((a.x + ex) * 32), y: Math.round((a.z + ez) * 32), aux: 0 }));
  let i = 0;
  hook.layer.drainEvents({ count: evs.length, peek: () => evs[i++ % evs.length], drain: () => {} });
}, [[-2.3, 0.2], [-1.9, -0.3], [1.9, 0.3], [2.3, -0.2]]);
await new Promise((r) => setTimeout(r, 300));

const out = await page.evaluate(async () => {
  const hook = window.__lf3dPickups;
  const tex = hook.mesh.material.uniforms.uAtlas.value;
  const canvas = tex.image;
  const c = canvas.getContext("2d");
  const cells = [0, 32, 64, 128];
  const bodyRows = { 0: [8, 18], 32: [8, 18], 64: [8, 18], 128: [5, 25] };
  const saved = [];
  const savePixel = (x, y) => saved.push([x, y, Array.from(c.getImageData(x, y, 1, 1).data)]);
  // alle Körperpixel der 4 Zellen sichern, dann magenta einfärben; Sparkle grün
  for (const ox of cells) {
    const [y0, y1] = bodyRows[ox];
    for (let y = y0; y <= y1; y++) for (let x = 0; x < 32; x++) savePixel(ox + x, y);
  }
  savePixel(8, 5); savePixel(40, 5); savePixel(72, 5); savePixel(16 + 128, 9);
  const paint = () => {
    for (const ox of cells) {
      const [y0, y1] = bodyRows[ox];
      c.fillStyle = "rgb(255,0,255)";
      c.fillRect(ox, y0, 32, y1 - y0 + 1);
    }
    for (const [x, y] of [[8, 5], [40, 5], [72, 5], [144, 9]]) { c.fillStyle = "rgb(0,255,0)"; c.fillRect(x, y, 1, 1); }
    tex.needsUpdate = true;
  };
  const restore = () => {
    for (const [x, y, d] of saved) { c.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`; c.fillRect(x, y, 1, 1); }
    tex.needsUpdate = true;
  };
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const glc = document.querySelector("canvas").getContext("webgl2") || document.querySelector("canvas").getContext("webgl");
  const W = glc.drawingBufferWidth, H = glc.drawingBufferHeight;
  const grab = () => { const a = new Uint8Array(W * H * 4); glc.readPixels(0, 0, W, H, glc.RGBA, glc.UNSIGNED_BYTE, a); return a; };

  paint();
  await frame(); await frame();
  const A = grab();
  restore();
  const green = [], magenta = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const r = A[i], g = A[i + 1], b = A[i + 2];
    if (g > 80 && g > r * 2 && g > b * 2) green.push([x, H - 1 - y]);
    if (r > 90 && b > 90 && g < r * 0.75 && g < b * 0.75) magenta.push([x, H - 1 - y]);
  }
  const uTime = hook.mesh.material.uniforms.uTime.value;
  const gems = hook.layer.director.gems.map((g) => ({ x: g.x, y: g.y, size: g.size }));
  const mats = Array.from(hook.mesh.instanceMatrix.array).slice(0, hook.mesh.count * 16);
  const cellsArr = Array.from(hook.mesh.geometry.attributes.aData.array).slice(0, hook.mesh.count * 3);
  const player = window.__lf3d.simSource.player();
  const uniq = [...new Set(magenta.map((p) => p[0]))].sort((a, b) => a - b);
  const groups = []; let g0 = uniq[0], prev = uniq[0];
  for (const x of uniq.slice(1)) { if (x - prev > 120) { groups.push([g0, prev]); g0 = x; } prev = x; }
  groups.push([g0, prev]);
  const blobs = groups.map(([x0, x1]) => {
    const sel = magenta.filter((p) => p[0] >= x0 && p[0] <= x1);
    return { x0, x1, y0: Math.min(...sel.map((p) => p[1])), y1: Math.max(...sel.map((p) => p[1])), n: sel.length };
  });
  return { W, H, uTime, gems, mats, cellsArr, player, green, greenPts: green, blobs, gy: window.__lf3d.fieldProbe(player.x, player.z).h };
});
console.log("DATA "+JSON.stringify(out));


await browser.close();
srv.kill();
