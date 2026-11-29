#!/usr/bin/env node
// Lane m11-gfx-ladezeit-bake — K3: Build-Time-Bake der FX-Frames.
//
//   npx vite-node scripts/m11-gfx-ladezeit-bake-bake.mjs
//
// Rechnet fxFrameSpecs(true/false) EINMAL hier (Build-Zeit) und schreibt
// src/gfx/fx-bake-data.ts (generiertes Modul, NICHT von Hand editieren).
// Der Kaltstart laedt nur noch die gebackenen Zeilen (createFxTextures
// registriert sie per putImageData) — keine prozedurale Frame-Berechnung mehr.
//
// version = djb2-Hash ueber die stabile Spec-JSON-Seriierung; der Guard-Test
// (tests/gfx-ladezeit-bake.test.ts) rechnet die Spec nach und pinnt Gleichheit,
// damit gebackene Daten und Spec nicht auseinanderlaufen koennen.
import { writeFileSync } from "node:fs";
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

const header = `/**
 * AUTO-GENERIERT von scripts/m11-gfx-ladezeit-bake-bake.mjs — NICHT von Hand
 * editieren (K3 m11-gfx-ladezeit-bake: Build-Time-Bake der FX-Frames).
 *
 * Quelle der Wahrheit: fxFrameSpecs() in src/gfx/gen-fx.ts. Der Guard-Test
 * tests/gfx-ladezeit-bake.test.ts rechnet die Spec nach und pinnt
 * (a) Inhaltsgleichheit mit diesem Modul und (b) die Versions-Hashes —
 * aendert sich eine FX-Form, schlaegt der Test an und der Bake wird neu
 * erzeugt (ein Befehl, siehe Skript-Header).
 *
 * Format: rows = ein String je Frame, Zeilen mit "|" getrennt,
 * "." = transparent, sonst Zeichen -> Palettenindex (0-9 a-v).
 */

/** djb2-artiger Hash ueber die stabile Spec-JSON-Seriierung (siehe Bake-Skript). */
export function fxSpecsVersionJson(specs: unknown, sigFalse: unknown): string {
  let h1 = 5381;
  let h2 = 52711;
  const json = JSON.stringify({ specs, sigFalse });
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) | 0;
    h2 = ((h2 << 5) + h2 + c * 31) | 0;
  }
  return \`\${(h1 >>> 0).toString(16)}\${(h2 >>> 0).toString(16)}\`;
}

export interface FxBakedDef {
  w: number;
  h: number;
  /** Ein String je Frame; "|" trennt Zeilen, "." = transparent. */
  rows: string[];
}

export interface FxBakeData {
  version: string;
  specs: Record<string, FxBakedDef>;
  /** Keys, deren Frames sich ohne Shot-Signaturen unterscheiden (fx_bolt). */
  sigFalse: Record<string, FxBakedDef>;
}

export const FX_BAKE_VERSION = "${version}";

export const FX_BAKE: FxBakeData = {
  version: FX_BAKE_VERSION,
  specs: {
${specsEntries.join("\n")}
  },
  sigFalse: {
${sigFalseEntries.join("\n")}
  },
};
`;

const outPath = "src/gfx/fx-bake-data.ts";
writeFileSync(outPath, header);
console.log(`[bake] ${outPath}: ${Object.keys(sigTrue).length} Keys (sigFalse-Diff: ${Object.keys(sigFalseDiff).join(", ") || "keine"}), version=${version}`);
