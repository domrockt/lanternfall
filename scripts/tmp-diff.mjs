import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const port = 6200 + Math.floor(Math.random() * 40);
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

const feed = await page.evaluate((offs) => {
  const hook = window.__lf3dPickups;
  const a = window.__lf3d.simSource.player();
  const evs = offs.map(([ex, ez]) => ({ kind: 1, tick: 0, index: -1, x: Math.round((a.x + ex) * 32), y: Math.round((a.z + ez) * 32), aux: 0 }));
  let i = 0;
  hook.layer.drainEvents({ count: evs.length, peek: () => evs[i++ % evs.length], drain: () => {} });
  return { gems: hook.layer.director.gems.length };
}, [[-2.3, 0.2], [-1.9, -0.3], [1.9, 0.3], [2.3, -0.2]]);
console.log("feed", feed);
await new Promise((r) => setTimeout(r, 300));

const out = await page.evaluate(async () => {
  const hook = window.__lf3dPickups;
  const tex = hook.mesh.material.uniforms.uAtlas.value;
  const canvas = tex.image;
  const c = canvas.getContext("2d");
  const spots = [[8, 5], [40, 5], [72, 5], [144, 9]];
  const saved = spots.map(([x, y]) => Array.from(c.getImageData(x, y, 1, 1).data));
  const on = () => { spots.forEach(([x, y], i) => { const d = saved[i]; c.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`; c.fillRect(x, y, 1, 1); }); tex.needsUpdate = true; };
  const off = () => { for (const [x, y] of spots) c.clearRect(x, y, 1, 1); tex.needsUpdate = true; };
  const gl = canvas.getContext ? document.querySelector("canvas").getContext("webgl2") : null;
  const glc = document.querySelector("canvas").getContext("webgl2") || document.querySelector("canvas").getContext("webgl");
  const W = glc.drawingBufferWidth, H = glc.drawingBufferHeight;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const grab = () => { const a = new Uint8Array(W * H * 4); glc.readPixels(0, 0, W, H, glc.RGBA, glc.UNSIGNED_BYTE, a); return a; };

  on();
  await frame(); await frame();
  const A = grab();
  off();
  await frame(); await frame();
  const B = grab();
  on();
  const pts = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
    if (d > 30) pts.push([x, H - 1 - y, A[i], A[i + 1], A[i + 2], B[i], B[i + 1], B[i + 2], d]);
  }
  const uTime = hook.mesh.material.uniforms.uTime.value;
  const gems = hook.layer.director.gems.map((g) => ({ x: g.x, y: g.y, size: g.size }));
  const mats = Array.from(hook.mesh.instanceMatrix.array).slice(0, hook.mesh.count * 16);
  return { W, H, uTime, gems, mats, n: pts.length, pts: pts.slice(0, 400) };
});
console.log(JSON.stringify({ W: out.W, H: out.H, uTime: out.uTime, gems: out.gems, n: out.n }, null, 1));
console.log("filled", out.pts.length, "first", JSON.stringify(out.pts.slice(0, 10)));
const bx = out.pts.map((p) => p[0]), by = out.pts.map((p) => p[1]);
console.log("bbox", Math.min(...bx), Math.min(...by), Math.max(...bx), Math.max(...by));
await browser.close();
srv.kill();
