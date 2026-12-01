/**
 * scripts/m11-boden-stempel-dichte-tune.mjs — Werkzeug (kein Deliverable).
 *
 * K2: Suchlauf für `densityPerChunk`. Liest Ziel-Instanzzahlen je Art aus einer
 * Tabelle, bisectet die Dichte (feste 14 Iterationen) auf dem 4×4-Feld
 * (128 m, Seed 1234 — exakt das Renderfeld aus src/render3d/worldfield.ts) und
 * gibt die beste Dichte + Ist-Zahlen (4×4 und 3×3 für die Test-Floors) aus.
 * Kein Hand-Drehen von Werten im Loop.
 *
 * Aufruf: node scripts/m11-boden-stempel-dichte-tune.mjs
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** Ziel-Instanzen auf dem 4×4-Renderfeld (K0-Ist = 16 755 placeDetails). */
const TARGET = {
  detail_tuft: 1720,
  detail_pebble: 700,
  detail_leaf: 360,
  detail_clod: 430,
  detail_mushlight: 204,
  detail_bone: 330,
  detail_crack: 1360,
  detail_puddle: 560,
  detail_tritte: 600,
  detail_rinne: 720,
  detail_moss_isle: 380,
  detail_moss_fleck: 520,
  detail_root: 1020,
};

const vite = await import("vite");
const server = await vite.createServer({ root: process.cwd(), logLevel: "error", server: { middlewareMode: true, hmr: false } });
const mod = await server.ssrLoadModule("/assets/world/detail-set.ts");
const terrain = await server.ssrLoadModule("/src/worldgen/terrain.ts");

const FIELD4 = terrain.generateChunks(0, 0, 4, 4, 1234);
const FIELD3 = terrain.generateChunks(0, 0, 3, 3, 1234);
const { MOOR_DETAILS, placeDetails } = mod;

if (process.argv.includes("--verify")) {
  const l4 = placeDetails(FIELD4, 1234, MOOR_DETAILS);
  const l3 = placeDetails(FIELD3, 1234, MOOR_DETAILS);
  const counts = {};
  for (const d of l4) counts[d.recipeId] = (counts[d.recipeId] ?? 0) + 1;
  const counts3 = {};
  for (const d of l3) counts3[d.recipeId] = (counts3[d.recipeId] ?? 0) + 1;
  console.log("id                 ist4  neu3");
  for (const r of MOOR_DETAILS.details) {
    console.log(`${r.id.padEnd(18)} ${String(counts[r.id] ?? 0).padStart(5)} ${String(counts3[r.id] ?? 0).padStart(5)}`);
  }
  const near = {};
  for (const d of l4) {
    if (Math.hypot(d.x - 64, d.y - 64) <= 20) near[d.recipeId] = (near[d.recipeId] ?? 0) + 1;
  }
  console.log("\nNahband r=20 m um (64,64):", JSON.stringify(near));
  const total = l4.length;
  console.log(`\nplaceDetails 4×4 = ${total}; DetailLayer count (= placeDetails + 144 reed) = ${total + 144} = ${(((total + 144) / 16899) * 100).toFixed(1)} % von 16899 (Tor <= 55 %)`);
  const flat = ["crack", "puddle", "tritte", "rinne", "moss_isle", "moss_fleck", "root", "pebble", "leaf", "clod", "bone"];
  const flatN = flat.reduce((a, k) => a + (counts["detail_" + k] ?? 0), 0);
  console.log(`flache Decals = ${flatN} (K0: 11 077 → ${((flatN / 11077) * 100).toFixed(1)} %)`);
  await server.close();
  process.exit(0);
}

function count(list, id) {
  return list.reduce((a, d) => a + (d.recipeId === id ? 1 : 0), 0);
}
function withDensity(id, density) {
  return {
    id: MOOR_DETAILS.id,
    label: MOOR_DETAILS.label,
    details: MOOR_DETAILS.details.map((r) => (r.id === id ? { ...r, densityPerChunk: density } : r)),
  };
}

const istList = placeDetails(FIELD4, 1234, MOOR_DETAILS);
const rows = [];
let total = 0;
for (const recipe of MOOR_DETAILS.details) {
  const ist = count(istList, recipe.id);
  const target = TARGET[recipe.id] ?? ist;
  let density = recipe.densityPerChunk;
  if (recipe.id in TARGET) {
    let lo = 1;
    let hi = 2000;
    let best = null;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) / 2;
      const got = count(placeDetails(FIELD4, 1234, withDensity(recipe.id, mid)), recipe.id);
      if (best === null || Math.abs(got - target) < Math.abs(best.got - target)) best = { density: mid, got };
      if (got < target) lo = mid;
      else hi = mid;
    }
    density = Math.max(1, Math.round(best.density));
  }
  const set = withDensity(recipe.id, density);
  const got4 = count(placeDetails(FIELD4, 1234, set), recipe.id);
  const got3 = count(placeDetails(FIELD3, 1234, set), recipe.id);
  rows.push({ id: recipe.id, ist, target, density, got4, got3 });
  total += got4;
}

const istTotal = istList.length;

if (process.argv.includes("--write")) {
  const fs = await import("node:fs");
  const path = "assets/world/detail-set.ts";
  let src = fs.readFileSync(path, "utf8");
  for (const r of rows) {
    const i = src.indexOf(`id: "${r.id}"`);
    if (i < 0) throw new Error(`Rezept ${r.id} nicht gefunden`);
    const j = src.indexOf("densityPerChunk: ", i);
    const k = src.indexOf(",", j);
    src = src.slice(0, j) + `densityPerChunk: ${r.density}` + src.slice(k);
  }
  fs.writeFileSync(path, src);
  console.log(`\n--write: ${rows.length} Dichten in ${path} geschrieben.`);
}
console.log("id                 ist4  ziel4  dichte  neu4  neu3");
for (const r of rows) {
  console.log(
    `${r.id.padEnd(18)} ${String(r.ist).padStart(5)} ${String(r.target).padStart(5)} ${String(r.density).padStart(7)} ${String(r.got4).padStart(5)} ${String(r.got3).padStart(5)}`,
  );
}
const baseline = 16899;
console.log(`\nplaceDetails 4×4: ${istTotal} -> ${total}`);
console.log(`DetailLayer count (= placeDetails + 144 reed): ${total + 144} = ${(((total + 144) / baseline) * 100).toFixed(1)} % von ${baseline} (Tor <= 55 %)`);
await server.close();
