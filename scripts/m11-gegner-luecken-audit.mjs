#!/usr/bin/env node
/**
 * m11-assets-gegner-luecken-rezepte K1 (#25690): Audit aller 30 Gegner-Typen
 * gegen den Forge-Beleg.
 *
 * Quellen je Typ:
 *  - src/data/enemies.ts       : die 30 Typen (SSOT des Spiels)
 *  - src/data/waves.ts         : Sichtbarkeit (TIER_MIXES, LATE_GAME_MIX, Minute 25)
 *  - public/v2/enemies/<t>/sheet.json : gebakte Forge-Figur im Repo
 *  - assets/recipes/enemies/   : Rezept vorhanden? (Konzept-zuerst)
 *  - ~/.games/.assetforge/done : Bake existiert im Forge-Beleg (auch unimportiert)
 *
 * Output: klassifizierte Liste (baked / recipe-only / v1-gap), priorisiert nach
 * Sichtbarkeit. JSON nach ~/games/.evidence/m11-assets-gegner-luecken-rezepte/.
 * moor-queen ist NICHT Teil der 30, wird aber als "in Arbeit" (fremds-Claim
 * m11-assets-moorkoenig-prop-anim) extra gelistet.
 */
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const ENEMIES_TS = join(ROOT, "src/data/enemies.ts");
const WAVES_TS = join(ROOT, "src/data/waves.ts");
const SHEET_DIR = join(ROOT, "public/v2/enemies");
const RECIPE_DIR = join(ROOT, "assets/recipes/enemies");
const FORGE_DONE = "/home/ai/games/.assetforge/done";
const EVIDENCE = join(homedir(), "games/.evidence/m11-assets-gegner-luecken-rezepte");

const hyphen = (id) => id.replace(/_/g, "-");

// ── 1) Die 30 Typen aus enemies.ts (Regex-Parse, kein TS-Import noetig) ──────
const enemiesSrc = readFileSync(ENEMIES_TS, "utf8");
const types = [];
for (const m of enemiesSrc.matchAll(/(\w+):\s*\{\s*id:\s*"(\w+)",\s*name:\s*"([^"]+)",\s*archetype:\s*"(\w+)",\s*tier:\s*(\d+)/g)) {
  types.push({ id: m[1], name: m[3], archetype: m[4], tier: Number(m[5]) });
}

// ── 2) Sichtbarkeit aus waves.ts ─────────────────────────────────────────────
const wavesSrc = readFileSync(WAVES_TS, "utf8");
const tierMixes = {};
for (const m of wavesSrc.matchAll(/(\d):\s*\{([^}]*)\}/g)) {
  const tier = Number(m[1]);
  if (tier > 4) continue;
  const mix = {};
  for (const w of m[2].matchAll(/(\w+):\s*(\d+)/g)) mix[w[1]] = Number(w[2]);
  tierMixes[tier] = mix;
}
let lateMix = {};
{
  const m = wavesSrc.match(/LATE_GAME_MIX[^=]*=\s*\{([^}]*)\}/);
  if (m) for (const w of m[1].matchAll(/(\w+):\s*(\d+)/g)) lateMix[w[1]] = Number(w[2]);
}

// Sichtbarkeits-Score: Summe der Mix-Gewichte ueber alle 30 Minuten
// (Typ des Tiers t faengt ab Minute 5*t an) + Late-Game-Mix ab Minute 25.
const LATE_MINUTE = 25;
const minutesForTier = (tier) => Math.max(0, 30 - tier * 5);
const visibility = {};
for (const t of types) {
  let score = 0;
  for (const [tier, mix] of Object.entries(tierMixes)) {
    if (Number(tier) === t.tier && mix[t.id]) score += mix[t.id] * minutesForTier(t.tier);
  }
  if (lateMix[t.id]) score += lateMix[t.id] * 5 * 3; // Minute 25-30: Chaos-Phase, 3x gewichtet
  visibility[t.id] = score;
}

// ── 3) Belege je Typ ─────────────────────────────────────────────────────────
const sheetDirs = new Set(readdirSync(SHEET_DIR));
const recipes = new Set(readdirSync(RECIPE_DIR));
let forgeDone = [];
try {
  forgeDone = readdirSync(FORGE_DONE);
} catch { /* Forge-Belegordner optional */ }
const forgeMtimes = new Map(forgeDone.map((d) => [d, statSync(join(FORGE_DONE, d)).mtimeMs]));

function forgeHit(id) {
  const h = hyphen(id);
  const hits = forgeDone
    .map((d) => d.replace(/^2026\d{4}-\d{6}-/, "")) // Jobname = <name>-<hash>
    .filter((n) => !n.includes("konzept")) // Konzept-Bakes sind keine Figuren
    .filter((n) => n.toLowerCase().startsWith(`${h}-`)); // exakter Typ, kein Teilwort (bat ⊄ reaper-bat)
  if (!hits.length) return null;
  hits.sort((a, b) => forgeMtimes.get(b) - forgeMtimes.get(a));
  return hits[0];
}

const rows = types.map((t) => {
  const h = hyphen(t.id);
  const baked = (sheetDirs.has(h) || sheetDirs.has(t.id)) &&
    existsSync(join(SHEET_DIR, sheetDirs.has(t.id) ? t.id : h, "sheet.json"));
  const sheet = baked
    ? JSON.parse(readFileSync(join(SHEET_DIR, sheetDirs.has(t.id) ? t.id : h, "sheet.json"), "utf8"))
    : null;
  const recipeFile = recipes.has(`${t.id}.json`) ? `${t.id}.json`
    : recipes.has(`${h}.json`) ? `${h}.json`
    : recipes.has(`${h}-prop.json`) ? `${h}-prop.json`
    : recipes.has(`${h}-konzept.json`) ? `${h}-konzept.json`
    : null;
  const forge = forgeHit(t.id);
  return {
    id: t.id,
    name: t.name,
    tier: t.tier,
    archetype: t.archetype,
    visibilityScore: visibility[t.id],
    chaosMinute25: Boolean(lateMix[t.id]),
    status: baked ? "baked" : recipeFile && forge ? "bake-ready (Rezept + Forge-Bake vorhanden, nicht importiert)"
      : recipeFile ? "recipe-only (Rezept da, kein Bake-Beleg)"
      : forge ? "forge-only (Bake-Beleg da, kein Rezept im Repo)"
      : "v1-gap (keine Forge-Figur, kein Rezept)",
    recipe: recipeFile,
    forgeDone: forge,
    sheetCellPx: sheet?.cellPx ?? null,
  };
});

// ── 4) Klassifikation + Priorisierung ────────────────────────────────────────
const gaps = rows.filter((r) => !r.id.match && false); // (nur Lesbarkeit)
const luecken = rows.filter((r) => r.status !== "baked").sort((a, b) => b.visibilityScore - a.visibilityScore);
const baked = rows.filter((r) => r.status === "baked");

// moor-queen (Boss, fremds-Claim) nur informativ
let moorQueen = null;
if (sheetDirs.has("moor-queen")) {
  const sq = JSON.parse(readFileSync(join(SHEET_DIR, "moor-queen", "sheet.json"), "utf8"));
  moorQueen = { id: "moor-queen", status: "in Arbeit (fremds-Claim m11-assets-moorkoenig-prop-anim, AD PASS 4.25/5)", cellPx: sq.cellPx ?? null };
}

const result = {
  generated: new Date().toISOString(),
  lane: "m11-assets-gegner-luecken-rezepte",
  karte: "#25690",
  total: rows.length,
  bakedCount: baked.length,
  gapCount: luecken.length,
  moorQueen,
  priorityOrder: luecken.map((r) => r.id),
  rows: [...rows].sort((a, b) => b.visibilityScore - a.visibilityScore),
};

mkdirSync(EVIDENCE, { recursive: true });
const out = join(EVIDENCE, "audit.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

console.log(`Audit: ${rows.length} Typen, ${baked.length} baked, ${luecken.length} Luecken -> ${out}`);
console.log("\nPriorisierte Luecken (Sichtbarkeit abwaerts):");
for (const r of luecken) {
  console.log(`  ${r.id.padEnd(12)} T${r.tier} score=${String(r.visibilityScore).padStart(4)} m25=${r.chaosMinute25 ? "ja" : "nein"}  ${r.status}${r.recipe ? ` (${r.recipe})` : ""}${r.forgeDone ? ` [${r.forgeDone}]` : ""}`);
}
if (moorQueen) console.log(`\nInfo: ${moorQueen.id} -> ${moorQueen.status}`);
