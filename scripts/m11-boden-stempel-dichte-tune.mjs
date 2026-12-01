/**
 * scripts/m11-boden-stempel-dichte-tune.mjs — Werkzeug (kein Deliverable).
 *
 * K2: Suchlauf für `densityPerChunk`. Liest Ziel-Instanzzahlen je Art aus einer
 * Tabelle, bisectet die Dichte (feste 14 Iterationen) auf dem 3×3-Feld
 * (Seed 1234, dasselbe Feld wie src/render3d/worldfield.ts) und gibt die
 * beste Dichte + Ist-Zahlen aus. Kein Hand-Drehen von Werten im Loop.
 *
 * Aufruf: node scripts/m11-boden-stempel-dichte-tune.mjs
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const TARGET = {
  detail_tuft: 1750,
  detail_pebble: 850,
  detail_leaf: 430,
  detail_clod: 650,
  detail_mushlight: 210,
  detail_bone: 380,
  detail_crack: 1230,
  detail_puddle: 500,
  detail_tritte: 640,
  detail_rinne: 660,
  detail_moss_isle: 340,
  detail_moss_fleck: 540,
  detail_root: 900,
};

const vite = await import("vite");
const server = await vite.createServer({ root: process.cwd(), logLevel: "error", server: { middlewareMode: true, hmr: false } });
const mod = await server.ssrLoadModule("/assets/world/detail-set.ts");
const terrain = await server.ssrLoadModule("/src/worldgen/terrain.ts");

const FIELD = terrain.generateChunks(0, 0, 3, 3, 1234);
const { MOOR_DETAILS, placeDetails } = mod;

function countsWith(set) {
  const out = {};
  for (const d of placeDetails(FIELD, 1234, set)) out[d.recipeId] = (out[d.recipeId] ?? 0) + 1;
  return out;
}

function withDensity(id, density) {
  return {
    id: MOOR_DETAILS.id,
    label: MOOR_DETAILS.label,
    details: MOOR_DETAILS.details.map((r) => (r.id === id ? { ...r, densityPerChunk: density } : r)),
  };
}

const rows = [];
let total = 0;
for (const recipe of MOOR_DETAILS.details) {
  const ist = countsWith(MOOR_DETAILS)[recipe.id] ?? 0;
  const target = TARGET[recipe.id] ?? ist;
  if (target === ist && !(recipe.id in TARGET)) {
    rows.push({ id: recipe.id, ist, target, density: recipe.densityPerChunk, got: ist, note: "unverändert" });
    total += ist;
    continue;
  }
  let lo = 1;
  let hi = 2000;
  let best = null;
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2;
    const got = countsWith(withDensity(recipe.id, mid))[recipe.id] ?? 0;
    if (best === null || Math.abs(got - target) < Math.abs(best.got - target)) best = { density: mid, got };
    if (got < target) lo = mid;
    else hi = mid;
  }
  const density = Math.max(1, Math.round(best.density));
  const got = countsWith(withDensity(recipe.id, density))[recipe.id] ?? 0;
  rows.push({ id: recipe.id, ist, target, density, got, note: "" });
  total += got;
}

const istTotal = placeDetails(FIELD, 1234, MOOR_DETAILS).length;
console.log("id                 ist   ziel  dichte   ist_neu");
for (const r of rows) {
  console.log(
    `${r.id.padEnd(18)} ${String(r.ist).padStart(5)} ${String(r.target).padStart(5)} ${String(r.density).padStart(7)} ${String(r.got).padStart(8)}${r.note ? "  (" + r.note + ")" : ""}`,
  );
}
console.log(`\nDecals gesamt: ${rows.reduce((a, r) => a + r.got, 0)}  (placeDetails-Feld: ${istTotal} -> ${rows.reduce((a, r) => a + r.got, 0)})`);
console.log(`Quote = ${((100 * rows.reduce((a, r) => a + r.got, 0)) / istTotal).toFixed(1)} % (Ziel <= 55 % von 16734 placeDetails-Instanzen)`);
await server.close();
