import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const port = 6260 + Math.floor(Math.random() * 40);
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
  const hook = window.__lf3dPickups; const a = window.__lf3d.simSource.player();
  const evs = offs.map(([ex, ez]) => ({ kind: 1, tick: 0, index: -1, x: Math.round((a.x + ex) * 32), y: Math.round((a.z + ez) * 32), aux: 0 }));
  let i = 0; hook.layer.drainEvents({ count: evs.length, peek: () => evs[i++ % evs.length], drain: () => {} });
}, [[-2.3, 0.2], [-1.9, -0.3], [1.9, 0.3], [2.3, -0.2]]);
await new Promise((r) => setTimeout(r, 300));

const res = await page.evaluate(async () => {
  const hook = window.__lf3dPickups; const tex = hook.mesh.material.uniforms.uAtlas.value;
  const canvas = tex.image, c = canvas.getContext("2d");
  const spots = [[8, 5], [40, 5], [72, 5], [144, 9]];
  const saved = spots.map(([x, y]) => Array.from(c.getImageData(x, y, 1, 1).data));
  const on = () => { spots.forEach(([x, y], i) => { const d = saved[i]; c.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`; c.fillRect(x, y, 1, 1); }); tex.needsUpdate = true; };
  const off = () => { for (const [x, y] of spots) c.clearRect(x, y, 1, 1); tex.needsUpdate = true; };
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const glc = document.querySelector("canvas").getContext("webgl2");
  const W = glc.drawingBufferWidth, H = glc.drawingBufferHeight;
  const px = new Uint8Array(4);
  const readAt = (pts) => pts.map(([x, y]) => { glc.readPixels(x, H - 1 - y, 1, 1, glc.RGBA, glc.UNSIGNED_BYTE, px); return [px[0], px[1], px[2]]; });

  // Kamera-Replik
  const player = window.__lf3d.simSource.player();
  const gy = window.__lf3d.fieldProbe(player.x, player.z).h;
  const DIST = 7.5, TILT = 36 * Math.PI / 180, FOV = 25, texel = (2 * DIST * Math.tan(FOV * Math.PI / 360)) / 1600;
  const sx = Math.round(player.x / texel) * texel, sz = Math.round(player.z / texel) * texel;
  const eye = [sx, gy + Math.sin(TILT) * DIST, sz - Math.cos(TILT) * DIST], tgt = [sx, gy + 0.8, sz];
  const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const zAx = norm(sub(eye, tgt)), xAx = norm(cross([0, 1, 0], zAx)), yAx = cross(zAx, xAx), tanh = Math.tan(FOV * Math.PI / 360);
  const proj = (p) => { const v = sub(p, eye), vz = dot(v, zAx), vx = dot(v, xAx), vy = dot(v, yAx);
    return [((vx / -vz) / (tanh * W / H) + 1) / 2 * W, (1 - (vy / -vz) / tanh) / 2 * H]; };
  const mats = Array.from(hook.mesh.instanceMatrix.array);
  const anchors = [];
  for (let i = 0; i < hook.mesh.count; i++) {
    const m = mats.slice(i * 16, i * 16 + 16); const wx = m[12], wy = m[13], wz = m[14], h = m[0];
    const p = proj([wx + ((8.5 / 32) - 0.5) * h, wy + (1 - 5.5 / 32) * h, wz]);
    anchors.push({ i, wx, wy, wz, h, sx: Math.round(p[0]), sy: Math.round(p[1]) });
  }
  const win = (a, r) => { const pts = []; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) pts.push([a.sx + dx, a.sy + dy]); return pts; };

  const out = [];
  for (let t = 0; t < 40; t++) {
    on(); await frame();
    const ut2 = hook.mesh.material.uniforms.uTime.value;
    const Aall = anchors.map((a) => readAt(win(a, 3)));
    off(); await frame();
    const Ball = anchors.map((a) => readAt(win(a, 3)));
    on();
    const row = { ut: ut2, gems: [] };
    for (let g = 0; g < anchors.length; g++) {
      const a = anchors[g];
      const spx = a.wx + ((8.5 / 32) - 0.5) * a.h; const ph = (ut2 * 1.5 + spx * 3.7 + a.wz * 2.9) % 1;
      const predOn = ((ph % 1) + 1) % 1 >= 0.7;
      let best = null;
      for (let k = 0; k < Aall[g].length; k++) {
        const av = Aall[g][k], bv = Ball[g][k];
        const diff = Math.abs(av[0]-bv[0]) + Math.abs(av[1]-bv[1]) + Math.abs(av[2]-bv[2]);
        const minA = Math.min(av[0], av[1], av[2]);
        const score = (minA >= 150 && diff >= 60) ? diff : -1;
        if (best === null || score > best.score || (best.score < 0 && diff > best.diff)) best = { av, bv, diff, minA, score };
      }
      row.gems.push({ predOn, ph: +(((ph % 1) + 1) % 1).toFixed(3), ...best });
    }
    out.push(row);
    await new Promise((r) => setTimeout(r, 40));
  }
  return { W, H, anchors, rows: out };
});
const onRows = res.rows.flatMap((r) => r.gems.map((g) => ({ ...g, ut: r.ut })));
const clean = onRows.filter((g) => Math.abs(g.ph - 0.7) > 0.06 && g.ph < 0.94);
const pred = clean.filter((g) => g.predOn);
const offs = clean.filter((g) => !g.predOn && g.ph < 0.62);
const stat = (arr) => ({ n: arr.length, hit: arr.filter((g) => g.score >= 0).length,
  maxDiff: Math.max(...arr.map((g) => g.diff)), minMinA: Math.min(...arr.map((g) => g.minA)),
  hiDiff: arr.map((g) => g.diff).sort((a, b) => b - a).slice(0, 5),
  colors: arr.filter((g) => g.score >= 0).slice(0, 4).map((g) => ({ av: g.av, bv: g.bv, diff: g.diff })) });
const lines = [];
for (const r of res.rows) for (const g of r.gems) lines.push(`${r.ut.toFixed(2)} ph=${g.ph.toFixed(3)} pred=${g.predOn?1:0} diff=${g.diff} minA=${g.minA} av=${g.av} bv=${g.bv}`);
console.log(lines.join("\n"));
console.log(JSON.stringify({ W: res.W, H: res.H, anchors: res.anchors, predOn: stat(pred), predOff: stat(offs), totalOn: pred.length, rows: res.rows.length }, null, 1));
await browser.close(); srv.kill();
