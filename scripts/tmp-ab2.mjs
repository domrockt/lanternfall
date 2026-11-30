import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const port = 6300 + Math.floor(Math.random() * 40);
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
  // uTime-Write-Proxy: liefert die Zeit des zuletzt GERENDERTEN Frames
  const uni = hook.mesh.material.uniforms.uTime;
  let utv = uni.value; window.__utLast = utv;
  Object.defineProperty(uni, "value", { get: () => utv, set: (x) => { utv = x; window.__utLast = x; } });

  // Anker je Instanz aus aktueller Matrix
  const W = 2560, H = 1600;
  const player = window.__lf3d.simSource.player();
  const gyP = window.__lf3d.fieldProbe(player.x, player.z).h;
  const DIST = 7.5, TILT = 36 * Math.PI / 180, FOV = 25, texel = (2 * DIST * Math.tan(FOV * Math.PI / 360)) / H;
  const sx0 = Math.round(player.x / texel) * texel, sz0 = Math.round(player.z / texel) * texel;
  const eye = [sx0, gyP + Math.sin(TILT) * DIST, sz0 - Math.cos(TILT) * DIST], tgt = [sx0, gyP + 0.8, sz0];
  const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const zAx = norm(sub(eye, tgt)), xAx = norm(cross([0, 1, 0], zAx)), yAx = cross(zAx, xAx), tanh = Math.tan(FOV * Math.PI / 360);
  const proj = (p) => { const v = sub(p, eye), vz = dot(v, zAx), vx = dot(v, xAx), vy = dot(v, yAx);
    return [((vx / -vz) / (tanh * W / H) + 1) / 2 * W, (1 - (vy / -vz) / tanh) / 2 * H]; };

  const anchorsOf = () => {
    const m4 = Array.from(hook.mesh.instanceMatrix.array);
    const out = [];
    for (let i = 0; i < hook.mesh.count; i++) {
      const m = m4.slice(i * 16, i * 16 + 16); const wx = m[12], wy = m[13], wz = m[14], h = m[0];
      const p = proj([wx + ((8.5 / 32) - 0.5) * h, wy + (1 - 5.5 / 32) * h, wz]);
      out.push({ i, wx, wy, wz, h, sx: Math.round(p[0]), sy: Math.round(p[1]) });
    }
    return out;
  };
  const ptsFor = (anchors) => { const pts = [], map = [];
    for (const a of anchors) { const idx = []; for (let dy = -9; dy <= 9; dy++) for (let dx = -4; dx <= 4; dx++) { idx.push(pts.length); pts.push([a.sx + dx, a.sy + dy]); } map.push(idx); }
    return { pts, map }; };

  const readFrame = (pts) => new Promise((res2) => {
    const h = window.__lf3d;
    h.last = null; h.pending = pts;
    const spin = () => { if (h.last !== null) { const px = h.last; h.last = null; res2({ px, ut: window.__utLast }); } else setTimeout(spin, 0); };
    spin();
  });

  const rows = [];
  for (let t = 0; t < 30; t++) {
    const anA = anchorsOf();
    const { pts, map } = ptsFor(anA);
    on();
    const A = await readFrame(pts);
    off();
    const B = await readFrame(pts);
    on();
    const gems = anA.map((a, g) => {
      let best = { diff: -1, minA: -1, av: null, bv: null };
      for (const k of map[g]) { const av = A.px[k], bv = B.px[k];
        const diff = Math.abs(av[0]-bv[0]) + Math.abs(av[1]-bv[1]) + Math.abs(av[2]-bv[2]);
        const minA = Math.min(av[0], av[1], av[2]);
        if (diff > best.diff) best = { diff, minA, av, bv };
        if (minA >= 150 && diff >= 60 && diff > (best.hitDiff ?? -1)) best.hitDiff = diff;
      }
      const spx = a.wx + ((8.5 / 32) - 0.5) * a.h;
      const ph = ((A.ut * 1.5 + spx * 3.7 + a.wz * 2.9) % 1 + 1) % 1;
      return { ph: +ph.toFixed(3), predOn: ph >= 0.7, hit: (best.hitDiff ?? -1) >= 60, ...best };
    });
    rows.push({ ut: +A.ut.toFixed(3), gems });
    await new Promise((r) => setTimeout(r, 30));
  }
  return { rows };
});
const all = res.rows.flatMap((r) => r.gems.map((g) => ({ ...g, ut: r.ut })));
const clean = all.filter((g) => Math.abs(g.ph - 0.7) > 0.05 && g.ph < 0.93);
const pred = clean.filter((g) => g.predOn), offs = clean.filter((g) => !g.predOn);
const st = (arr) => ({ n: arr.length, hit: arr.filter((g) => g.hit).length,
  maxDiff: Math.max(...arr.map((g) => g.diff)), maxHitDiff: Math.max(-1, ...arr.map((g) => g.hitDiff ?? -1)),
  minAOfHits: arr.filter((g) => g.hit).map((g) => g.minA).sort((a,b)=>a-b).slice(0,3) });
import("node:fs").then(fs=>fs.writeFileSync(process.env.HOME+"/tmp/m11-render3d-pickups-sparkle-tor/abrows.json", JSON.stringify(res.rows)));
console.log(JSON.stringify({ on: st(pred), off: st(offs), rows: res.rows.length,
  onColors: pred.filter((g) => g.hit).slice(0, 3).map((g) => ({ av: g.av, bv: g.bv, diff: g.diff })) }, null, 1));
await browser.close(); srv.kill();
