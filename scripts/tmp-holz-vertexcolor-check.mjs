// TEMP-Diagnose 2 (nicht committen): findet im __lf3d-Hook ein Objekt mit
// .children (Szene/Gruppe) und liest die Vertex-Farben der Extras-Atlasgruppe.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const port = 6300 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
const pw = require("playwright");
const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
try {
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 20000 });
  const out = await page.evaluate(async () => {
    await window.__lf3d.propsReady;
    const api = window.__lf3d;
    const roots = [];
    for (const [k, v] of Object.entries(api)) {
      if (v && typeof v === "object" && Array.isArray(v.children)) roots.push(k);
    }
    const names = [];
    let found = null;
    const seen = new Set();
    for (const k of roots) {
      const walk = (o) => {
        if (!o || seen.has(o)) return; seen.add(o);
        if (typeof o.name === "string" && o.name.startsWith("propbake:")) {
          names.push(o.name);
          if (o.name.startsWith("propbake:atlas4")) found = o;
        }
        (o.children ?? []).forEach(walk);
      };
      walk(api[k]);
    }
    if (!found) return { apiKeys: Object.keys(api), roots, names, extras: null };
    const col = found.geometry.attributes.color;
    const set = new Map();
    for (let i = 0; i < col.count; i++) {
      const k = [col.getX(i), col.getY(i), col.getZ(i)].map((v) => v.toFixed(4)).join(",");
      set.set(k, (set.get(k) ?? 0) + 1);
    }
    return { roots, names, extras: {
      vertices: col.count, distinct: set.size,
      colors: [...set.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      visible: found.visible, matColor: found.material?.color?.getHexString?.(),
    } };
  });
  console.log(JSON.stringify(out, null, 2));
} finally {
  await browser.close().catch(() => {});
  server.kill();
}
