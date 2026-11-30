/**
 * scripts/m11-kulisse-fix-sued-heightprobe.mjs — Hilfsprobe (Lane kulisse-fix-sued).
 * Ließt heightNearest (fieldProbe) an den Strahl-Traversen der Probe-Punkte
 * wallFoot ost/west (G5) — entscheidet, ob der Fuß-Punkt die Wand-Face oder den
 * Boden zeigt (Verdeckungs-Check, Lane-Doku). KEIN FPS-Skript → ohne flock.
 */
import { createRequire } from "node:module";
import http from "node:http";

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const vite = await import("vite");
const viteServer = await vite.createServer({ root: process.cwd(), logLevel: "error", server: { middlewareMode: true, hmr: false } });
const server = http.createServer((req, res) => viteServer.middlewares(req, res, () => { res.statusCode = 404; res.end(); }));
await new Promise((res) => server.listen(0, "127.0.0.1", res));
const base = `http://127.0.0.1:${server.address().port}`;

const pw = await loadPlaywright();
const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(`${base}/src/render3d/index.html?res=host&mock=1&probe=1`, { waitUntil: "load" });
await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3d.fieldProbe), { timeout: 60000 });

// Traverse des Strahls eye(125.5, g+19.15, −8.07) → wallFoot (127.9, −5.5, 9):
// Parameter s ∈ [0,1]; Bodenkontakt wo Strahl-y < Terrainhöhe.
function traverse(x0, x1, z0, z1, y0, y1) {
  const out = [];
  for (let i = 0; i <= 20; i++) {
    const s = i / 20;
    out.push([x0 + (x1 - x0) * s, y0 + (y1 - y0) * s, z0 + (z1 - z0) * s, s]);
  }
  return out;
}
const groundYost = await page.evaluate(() => window.__lf3d.fieldProbe(125.5, 8).h);
const groundYwest = await page.evaluate(() => window.__lf3d.fieldProbe(2.5, 8).h);
const rays = {
  ost: traverse(125.5, 127.9, -8.07, 9, groundYost + 19.15, -5.5),
  west: traverse(2.5, 0.1, -8.07, 9, groundYwest + 19.15, -5.5),
};
for (const [k, ray] of Object.entries(rays)) {
  const hs = await page.evaluate((pts) => pts.map(([x, y, z, s]) => ({ x: +x.toFixed(2), z: +z.toFixed(2), rayY: +y.toFixed(2), terr: window.__lf3d.fieldProbe(x, z).h, s: +s.toFixed(2) })), ray);
  const blocked = hs.filter((p) => p.rayY < p.terr);
  console.log(k, "groundY=", (k === "ost" ? groundYost : groundYwest).toFixed(2), "blockiert ab s=", blocked.length ? blocked[0].s : "nie", blocked.length ? JSON.stringify(blocked[0]) : "(Strahl frei → Fuß-Punkt zeigt Wand-Face)");
}
await browser.close();
server.close();
viteServer.close().catch?.(() => {});
process.exit(0);
