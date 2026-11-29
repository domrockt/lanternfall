#!/usr/bin/env node
// Lane m11-gfx-ladezeit-bake — K3: Build-Time-Bake der FX-Frames.
//
//   npx vite-node scripts/m11-gfx-ladezeit-bake-bake.mjs
//
// Rechnet fxFrameSpecs(true/false) EINMAL hier (Build-Zeit) und schreibt
// public/gen/fx-bake.json (statisches Asset, NICHT von Hand editieren — kein
// JS-Chunk, damit der Bundle-Guard E-3 < 500 kB haelt; gen-fx.ts laedt es per
// fetch beim Modul-Start). Der Kaltstart rechnet dadurch keine Frames mehr
// prozedural; falls das Asset fehlt, greift der pixelidentische Fallback.
//
// version = djb2-Hash ueber die stabile Spec-JSON-Seriierung; der Guard-Test
// (tests/gfx-ladezeit-bake.test.ts) rechnet die Spec nach und pinnt Gleichheit,
// damit gebackene Daten und Spec nicht auseinanderlaufen koennen.
import { mkdirSync, writeFileSync } from "node:fs";
import { fxFrameSpecs } from "../src/gfx/gen-fx.ts";

/** Stabile JSON-Seriierung (Schluessel in Einfuege-Reihenfolge = Spec-Reihenfolge). */
function stableSpecJson(specs) {
  return JSON.stringify(specs);
}

/** djb2-artiger Hash (wie sourceHash in atlas.ts, zwei verkettete 32-bit). */
function specHash(json) {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) | 0;
    h2 = ((h2 << 5) + h2 + c * 31) | 0;
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

const sigTrue = fxFrameSpecs(true);
const sigFalse = fxFrameSpecs(false);

// sigFalse: nur Keys, deren Frames sich unter `shotsig=0` unterscheiden
// (aktuell fx_bolt mit Legacy-Rampe). Keys nur in sigFalse gibt es nicht
// (die 4 Shot-Overrides existieren nur in sigTrue und werden zur Laufzeit
// uebersprungen) — der Guard-Test pinnt beides.
const sigFalseDiff = {};
for (const [key, def] of Object.entries(sigFalse)) {
  const t = sigTrue[key];
  if (!t) throw new Error(`Key nur in sigFalse: ${key}`);
  if (JSON.stringify(t) !== JSON.stringify(def)) sigFalseDiff[key] = def;
}

const version = specHash(stableSpecJson({ specs: sigTrue, sigFalse: sigFalseDiff }));

/** Frame-Zeilen kompakt: ein String je Frame, Zeilen mit "|" getrennt. */
function packDef(def) {
  return { w: def.w, h: def.h, rows: def.frames.map((r) => r.join("|")) };
}

const specsEntries = Object.entries(sigTrue).map(([k, d]) => `  "${k}": ${JSON.stringify(packDef(d))},`);
const sigFalseEntries = Object.entries(sigFalseDiff).map(([k, d]) => `  "${k}": ${JSON.stringify(packDef(d))},`);

// JSON-Asset: rows = ein String je Frame, Zeilen mit "|" getrennt,
// "." = transparent, sonst Zeichen -> Palettenindex (0-9 a-v).
const payload = {
  version,
  specs: Object.fromEntries(Object.entries(sigTrue).map(([k, d]) => [k, packDef(d)])),
  sigFalse: Object.fromEntries(Object.entries(sigFalseDiff).map(([k, d]) => [k, packDef(d)])),
};

const outPath = "public/gen/fx-bake.json";
mkdirSync("public/gen", { recursive: true });
writeFileSync(outPath, JSON.stringify(payload));
console.log(`[bake] ${outPath}: ${Object.keys(sigTrue).length} Keys (sigFalse-Diff: ${Object.keys(sigFalseDiff).join(", ") || "keine"}), version=${version}`);
