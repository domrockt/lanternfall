#!/usr/bin/env node
// Lane m11-gfx-atlas-gutter — Atlas-Güte-Audit (hart): rendert den echten
// Runtime-Atlas im laufenden Spiel (alle prozedural erzeugten heißen Texturen)
// und prüft pixelgenau:
//
//   (a) Bleed: für jede Frame-Zelle werden die Rand-Pixel im 2-px-Ring
//       außerhalb der Zelle gegen den eigenen, geklemmten Frame-Rand
//       ("Replika", ok) und gegen Transparent (ok) verglichen. Jeder andere
//       Pixel ist ein Bleed-Pixel (Fremdinhalt, z. B. vom Nachbar-Frame).
//       Zusätzlich: jeder Frame-Inhalts-Pixel muss pixelidentisch zur Quelle
//       sein (Render/Draw hat nichts verändert).
//   (b) Coverage: jeder heiße Key (ATLAS_PREFIXES, DENY ausgenommen, plus
//       Enemy-/Boss-Frame-Listen aus gen-enemies/gen-bosses + data/enemies/
//       bosses) muss als Atlas-Frame existieren.
//   (c) Duplikate: keine doppelten Frame-Keys, keine überlappenden Zellen,
//       und (Bericht) keine Pixel-identischen Frames (Platzverschwender).
//   (d) Determinismus: das JSON enthält keinen Zeitstempel und sortierte
//       Arrays — 2 Läufe liefern byte-identische Reports.
//
//   node scripts/m11-atlas-gutter-audit.mjs --out <pfad.json> [--shot <pfad.png>] [--shot-key <frame>]
//
// Quelle der Wahrheit: src/gfx/atlas.ts (ATLAS_KEY/PREFIXES/DENY, statisch
// geparst), src/gfx/gen-enemies.ts / gen-bosses.ts, src/data/enemies.ts /
// bosses.ts, laufendes Spiel (window.__game.textures).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const hasFlag = (name) => argv.includes(`--${name}`);
const outPath = opt("out", "shots/m11-atlas-gutter-audit.json");
const shotPath = hasFlag("shot") ? opt("shot", "shots/m11-atlas-gutter-zoom.png") : "";
const shotKeyOpt = opt("shot-key", "");

// ---------------------------------------------------------------- Quellen
const atlasSrc = readFileSync("src/gfx/atlas.ts", "utf8");
const atlasKey = /export const ATLAS_KEY = "([a-z0-9_]+)"/.exec(atlasSrc)?.[1];
if (!atlasKey) throw new Error("ATLAS_KEY nicht in src/gfx/atlas.ts gefunden");

const prefixesBlock = /const ATLAS_PREFIXES = \[([\s\S]*?)\];/.exec(atlasSrc)?.[1] ?? "";
const prefixes = [...prefixesBlock.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]);

const denyBlock = /const ATLAS_DENY = new Set\(\[([\s\S]*?)\]\)/.exec(atlasSrc)?.[1] ?? "";
const deny = new Set([...denyBlock.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]));

/** Liest GEN_ENEMIES/GEN_BOSSES: Key + Frame-Anzahl. */
function parseGen(file) {
  const src = readFileSync(file, "utf8");
  const entries = new Map();
  const re = /^ {2}([a-z0-9_]+): \{ w: (\d+), h: (\d+), frames: \[/gm;
  let m;
  while ((m = re.exec(src))) {
    const [, key] = m;
    let i = re.lastIndex;
    let depth = 1;
    let frames = 0;
    while (i < src.length && depth > 0) {
      const ch = src[i];
      if (ch === "[") {
        if (depth === 1) frames++;
        depth++;
      } else if (ch === "]") depth--;
      i++;
    }
    entries.set(key, frames);
  }
  return entries;
}

const genEnemies = parseGen("src/gfx/gen-enemies.ts");
const genBosses = parseGen("src/gfx/gen-bosses.ts");
const spriteKeys = [...readFileSync("src/data/enemies.ts", "utf8").matchAll(/spriteKey: "([a-z0-9_]+)"/g)].map((m) => m[1]);
const bossIds = [...readFileSync("src/data/bosses.ts", "utf8").matchAll(/id: "([a-z0-9_]+)"/g)].map((m) => m[1]);

const frameKeysFor = (base, count) => Array.from({ length: count }, (_, i) => (i === 0 ? base : `${base}_${i + 1}`));
const expectedEnemyKeys = [...new Set(spriteKeys.flatMap((sk) => genEnemies.has(sk) ? frameKeysFor(sk, genEnemies.get(sk)) : [sk]))];
const expectedBossKeys = [...new Set(bossIds.flatMap((id) => genBosses.has(`boss_${id}`) ? frameKeysFor(`boss_${id}`, genBosses.get(`boss_${id}`)) : [`boss_${id}`]))];

// ---------------------------------------------------------------- Runtime
ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const jsErrors = [];
page.on("pageerror", (e) => jsErrors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });

let result;
try {
  await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=1`);
  await page.waitForFunction(() => Boolean(window.__game), { timeout: 10000 });
  await waitForScene(page, "title");
  await page.waitForFunction(
    (k) => Boolean(window.__game?.textures?.exists?.(k)),
    atlasKey,
    { timeout: 15000 },
  );

  result = await page.evaluate(({ atlasKey, prefixes, deny }) => {
    const tm = window.__game.textures;
    if (!tm.exists(atlasKey)) return { error: `Atlas "${atlasKey}" existiert nicht` };
    const atlas = tm.get(atlasKey);
    const source = atlas.getSourceImage();
    const img = source.getContext("2d").getImageData(0, 0, source.width, source.height);
    const at = (x, y) => {
      if (x < 0 || y < 0 || x >= source.width || y >= source.height) return null;
      const i = (y * source.width + x) * 4;
      return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
    };
    const same = (a, b) => a !== null && b !== null && a.length === b.length && a.every((v, i) => v === b[i]);

    const rects = Object.entries(atlas.frames)
      .filter(([n]) => n !== "__BASE")
      .map(([name, f]) => ({
        key: name,
        x: f.cutX ?? f.x, y: f.cutY ?? f.y,
        w: f.cutWidth ?? f.width, h: f.cutHeight ?? f.height,
      }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    // ---- Quelldaten je Frame (Identitäts-/Replika-Prüfung).
    const srcData = new Map();
    for (const r of rects) {
      const tex = tm.get(r.key);
      if (!tex) continue;
      const s = tex.getSourceImage();
      if (!s || typeof s.getContext !== "function") continue;
      const c = s.getContext("2d");
      if (!c) continue;
      const f = tex.get();
      try {
        srcData.set(r.key, {
          data: c.getImageData(0, 0, s.width, s.height).data, sw: s.width,
          fx: f.cutX ?? f.x, fy: f.cutY ?? f.y, fw: f.cutWidth ?? f.width, fh: f.cutHeight ?? f.height,
        });
      } catch { /* Quelle nicht lesbar -> überspringen */ }
    }
    const srcPx = (d, x, y) => {
      const i = (y * d.sw + x) * 4;
      return [d.data[i], d.data[i + 1], d.data[i + 2], d.data[i + 3]];
    };

    // ---- Duplikate I: doppelte Frame-Keys (Phaser-Object verdeckt das nicht
    // -> über die Pack-Ebene zählen wir stattdessen überlappende Zellen und
    // pixel-identische Inhalte).
    const keyCounts = new Map();
    for (const r of rects) keyCounts.set(r.key, (keyCounts.get(r.key) ?? 0) + 1);
    const duplicateKeys = [...keyCounts.entries()].filter(([, n]) => n > 1).map(([k, n]) => ({ key: k, count: n }));

    // ---- Duplikate II: überlappende Zellen (doppelte Platznutzung).
    // Zell-Aliase (Duplikat-Dedupe in buildRuntimeAtlas) teilen sich exakt
    // dasselbe Rect — das ist kein Overlap.
    const overlapping = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) continue;
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
          overlapping.push({ a: a.key, b: b.key });
        }
      }
    }

    // ---- Duplikate III: pixel-identische Frame-Inhalte an VERSCHIEDENEN
    // Rects (Platzverschwender; Zell-Aliase am selben Rect sind kein Duplikat).
    const hashFrame = (r) => {
      let h1 = 5381, h2 = 52711;
      const parts = [];
      for (let y = 0; y < r.h; y++) {
        for (let x = 0; x < r.w; x++) {
          const p = at(r.x + x, r.y + y) ?? [0, 0, 0, 0];
          for (const v of p) { h1 = ((h1 << 5) + h1 + v) | 0; h2 = ((h2 << 5) + h2 + v * 31) | 0; }
        }
      }
      return `${r.w}x${r.h}:${h1 >>> 0}:${h2 >>> 0}`;
    };
    const byHash = new Map();
    for (const r of rects) {
      const h = hashFrame(r);
      if (!byHash.has(h)) byHash.set(h, []);
      byHash.get(h).push(r.key);
    }
    const contentDupCandidates = [...byHash.values()].filter((g) => g.length > 1);
    // Hash-Kandidaten pixelweise verifizieren (gleicher Kontext wie at()).
    const contentDuplicates = [];
    for (const group of contentDupCandidates) {
      const g = group.map((k) => rects.find((r) => r.key === k));
      for (let i = 1; i < g.length; i++) {
        const a = g[0], b = g[i];
        if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) continue; // Zell-Alias
        if (a.w !== b.w || a.h !== b.h) continue;
        let identical = true;
        for (let y = 0; y < a.h && identical; y++) {
          for (let x = 0; x < a.w; x++) {
            if (!same(at(a.x + x, a.y + y), at(b.x + x, b.y + y))) { identical = false; break; }
          }
        }
        if (identical) contentDuplicates.push({ a: a.key, b: b.key });
      }
    }
    contentDuplicates.sort((p, q) => (p.a < q.a ? -1 : p.a > q.a ? 1 : p.b < q.b ? -1 : 1));

    // ---- Gutter: kleinster Zellabstand (inkl. Padding-Zellen).
    let minGap = Infinity;
    const gutterViolations = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        // Zell-Aliase (Duplikat-Dedupe) teilen sich exakt dasselbe Rect.
        if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) continue;
        const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
        const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
        const gap = Math.max(dx, dy);
        if (gap < minGap) minGap = gap;
        if (gap < 2) gutterViolations.push({ a: a.key, b: b.key, gapPx: gap });
      }
    }

    // ---- Bleed: 2-px-Ring außerhalb jeder Zelle. Klassifikation je opakem
    // Pixel: transparent (ok) | eigene Replika = pixelidentisch zur geklemmten
    // eigenen Kante (ok) | Fremdinhalt (Bleed-Pixel, Zähler).
    const bleedCases = [];
    let bleedPixels = 0;
    let replicaPixels = 0;
    let ringPixels = 0;
    let transparentRingPixels = 0;
    const edgeContentAdvisory = [];
    for (const r of rects) {
      const d = srcData.get(r.key);
      let foreign = 0, replicas = 0, selfEdge = 0;
      for (let y = r.y - 2; y < r.y + r.h + 2; y++) {
        for (let x = r.x - 2; x < r.x + r.w + 2; x++) {
          const inside = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
          const p = at(x, y);
          if (inside) {
            if (p && p[3] > 0 && (x === r.x || x === r.x + r.w - 1 || y === r.y || y === r.y + r.h - 1)) selfEdge++;
            continue;
          }
          ringPixels++;
          if (!p || p[3] === 0) { transparentRingPixels++; continue; }
          if (d && r.w === d.fw && r.h === d.fh) {
            const sx = Math.min(Math.max(x - r.x, 0), d.fw - 1) + d.fx;
            const sy = Math.min(Math.max(y - r.y, 0), d.fh - 1) + d.fy;
            if (same(p, srcPx(d, sx, sy))) { replicas++; continue; }
          }
          foreign++;
        }
      }
      bleedPixels += foreign;
      if (foreign > 0) bleedCases.push({ key: r.key, foreignPx: foreign });
      if (selfEdge > 0) edgeContentAdvisory.push({ key: r.key, edgePixels: selfEdge });
      replicaPixels += replicas;
    }
    bleedCases.sort((a, b) => b.foreignPx - a.foreignPx || (a.key < b.key ? -1 : 1));

    // ---- Frame-Inhalt pixelidentisch zur Quelle?
    const contentMismatches = [];
    let contentCheckedFrames = 0;
    for (const r of rects) {
      const d = srcData.get(r.key);
      if (!d || r.w !== d.fw || r.h !== d.fh) continue;
      contentCheckedFrames++;
      let bad = 0;
      for (let y = 0; y < r.h && bad === 0; y++) {
        for (let x = 0; x < r.w; x++) {
          if (!same(at(r.x + x, r.y + y), srcPx(d, d.fx + x, d.fy + y))) { bad++; break; }
        }
      }
      if (bad > 0) contentMismatches.push({ key: r.key });
    }

    // ---- Coverage: heiße Keys vorhanden?
    const shouldAtlas = (key) => key !== atlasKey && !deny.includes(key) && prefixes.some((p) => key.startsWith(p));
    const present = new Set(rects.map((r) => r.key));
    const allKeys = tm.getTextureKeys();
    const hotKeys = allKeys.filter(shouldAtlas).sort();
    const uncoveredHotKeys = hotKeys.filter((k) => !present.has(k));
    const expectedKeys = hotKeys; // Merge mit Frame-Listen erfolgt in Node.

    // ---- Kritischster Frame für den Zoom-Shot.
    let critical = rects[0]?.key ?? "";
    let criticalEdge = 0;
    for (const e of edgeContentAdvisory) {
      if (e.edgePixels > criticalEdge) { criticalEdge = e.edgePixels; critical = e.key; }
    }

    return {
      atlasSize: { width: source.width, height: source.height },
      frameCount: rects.length,
      rects,
      hotKeys,
      uncoveredHotKeys,
      expectedKeys,
      duplicateKeys,
      overlapping,
      contentDuplicates,
      minGapPx: minGap === Infinity ? null : minGap,
      gutterViolations,
      bleedPixels,
      bleedCases,
      ringPixels,
      transparentRingPixels,
      replicaPixels,
      contentMismatches,
      contentCheckedFrames,
      edgeContentAdvisory,
      criticalFrame: critical,
      srcFramesReadable: srcData.size,
    };
  }, { atlasKey, prefixes, deny: [...deny].sort() });

  // ---- 4x-Zoom-Shot eines kritischen Frames (Nachbar-Kontext sichtbar).
  if (shotPath && result && !result.error) {
    const dataUrl = await page.evaluate(({ atlasKey, shotKeyOpt, critical }) => {
      const src = window.__game.textures.get(atlasKey).getSourceImage();
      const rects = Object.entries(window.__game.textures.get(atlasKey).frames)
        .filter(([n]) => n !== "__BASE")
        .map(([name, f]) => ({ key: name, x: f.cutX ?? f.x, y: f.cutY ?? f.y, w: f.cutWidth ?? f.width, h: f.cutHeight ?? f.height }));
      const key = shotKeyOpt && rects.some((r) => r.key === shotKeyOpt) ? shotKeyOpt : critical;
      const r = rects.find((x) => x.key === key);
      if (!r) return null;
      const Z = 4, cx = 6;
      const sx = Math.max(0, r.x - cx), sy = Math.max(0, r.y - cx);
      const sw = Math.min(src.width - sx, r.w + 2 * cx), sh = Math.min(src.height - sy, r.h + 2 * cx);
      const c = document.createElement("canvas");
      c.width = sw * Z; c.height = sh * Z;
      const ctx = c.getContext("2d");
      for (let y = 0; y < sh; y += 4) {
        for (let x = 0; x < sw; x += 4) {
          ctx.fillStyle = ((x / 4 + y / 4) | 0) % 2 === 0 ? "#242424" : "#2e2e2e";
          ctx.fillRect(x * Z, y * Z, 4 * Z, 4 * Z);
        }
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw * Z, sh * Z);
      ctx.strokeStyle = "#ff2222";
      ctx.lineWidth = 2;
      ctx.strokeRect((r.x - sx) * Z + 1, (r.y - sy) * Z + 1, r.w * Z - 2, r.h * Z - 2);
      return c.toDataURL("image/png");
    }, { atlasKey, shotKeyOpt, critical: result.criticalFrame });
    if (dataUrl) {
      mkdirSync(dirname(shotPath), { recursive: true });
      writeFileSync(shotPath, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
      result.shotSaved = shotPath;
    }
  }
} finally {
  await browser.close();
  server.stop();
}

if (!result || result.error) {
  console.error(result?.error ?? "Audit ohne Ergebnis");
  process.exit(1);
}

// ---------------------------------------------------------------- Report (deterministisch)
const present = new Set(result.rects.map((r) => r.key));
const expectedKeys = [...new Set([...expectedEnemyKeys, ...expectedBossKeys, ...result.hotKeys])].sort();
const missing = expectedKeys.filter((k) => !present.has(k));
const coveragePct = expectedKeys.length === 0 ? 0
  : Math.round((10000 * (expectedKeys.length - missing.length)) / expectedKeys.length) / 100;

const contentDuplicates = result.contentDuplicates;

const report = {
  tool: "scripts/m11-atlas-gutter-audit.mjs",
  lane: "m11-gfx-atlas-gutter",
  atlasKey: result.atlasKey,
  atlasSize: result.atlasSize,
  atlasPixels: result.atlasSize.width * result.atlasSize.height,
  frameCount: result.frameCount,
  frames: result.rects.map((r) => ({ key: r.key, x: r.x, y: r.y, w: r.w, h: r.h })),
  hotKeyCount: result.hotKeys.length,
  coverage: {
    present: result.expectedKeys.length - missing.length,
    total: result.expectedKeys.length,
    percent: coveragePct,
    missing,
    uncoveredHotKeys: result.uncoveredHotKeys,
    complete: missing.length === 0 && result.uncoveredHotKeys.length === 0,
  },
  bleed: {
    bufferPx: 2,
    pixels: result.bleedPixels,
    cases: result.bleedCases,
    count: result.bleedCases.length,
    ringPixels: result.ringPixels,
    transparentRingPixels: result.transparentRingPixels,
    replicaPixels: result.replicaPixels,
    contentCheckedFrames: result.contentCheckedFrames,
    contentMismatches: result.contentMismatches,
    edgeContentAdvisory: result.edgeContentAdvisory,
    ok: result.bleedPixels === 0 && result.contentMismatches.length === 0,
  },
  gutter: {
    requiredPx: 2,
    minGapPx: result.minGapPx,
    violations: result.gutterViolations,
    ok: (result.minGapPx ?? 0) >= 2 && result.gutterViolations.length === 0,
  },
  duplicates: {
    duplicateKeys: result.duplicateKeys,
    overlappingCells: result.overlapping,
    identicalFrames: contentDuplicates,
    count: result.duplicateKeys.length + result.overlapping.length + contentDuplicates.length,
    ok: result.duplicateKeys.length === 0 && result.overlapping.length === 0 && contentDuplicates.length === 0,
  },
  criticalFrame: result.criticalFrame,
  shot: result.shotSaved ? { path: result.shotSaved } : undefined,
  jsErrors: [...jsErrors].sort(),
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");

const pass = report.coverage.complete && report.bleed.ok && report.gutter.ok && report.duplicates.ok && report.jsErrors.length === 0;
console.log(`Atlas: ${result.atlasSize.width}x${result.atlasSize.height} (${Math.ceil(report.atlasPixels * 4 / 1024)} KiB RGBA), ${result.frameCount} Frames`);
console.log(`Coverage: ${report.coverage.present}/${report.coverage.total} (${coveragePct}%)` +
  (missing.length ? `  fehlend: ${missing.join(", ")}` : "") +
  (result.uncoveredHotKeys.length ? `  heiss un-abgedeckt: ${result.uncoveredHotKeys.join(", ")}` : ""));
console.log(`Bleed: ${result.bleedPixels} Pixel in ${result.bleedCases.length} Frames` +
  (result.bleedCases.length ? ` -> ${result.bleedCases.slice(0, 8).map((c) => `${c.key}(${c.foreignPx})`).join(", ")}` : "") +
  `, Inhalts-Differenzen: ${result.contentMismatches.length}`);
console.log(`Gutter: min ${report.gutter.minGapPx}px, Verstoesse ${report.gutter.violations.length}`);
console.log(`Duplikate: ${report.duplicates.count} (doppelte Keys ${result.duplicateKeys.length}, Überlappungen ${result.overlapping.length}, identische Frames ${contentDuplicates.length})`);
if (contentDuplicates.length) console.log(`  identische Frames: ${contentDuplicates.slice(0, 8).map((c) => `${c.a}==${c.b}`).join(", ")}`);
console.log(`JS-Fehler: ${report.jsErrors.length}`);
console.log(`JSON: ${outPath}`);
console.log(pass ? "PASS" : "FAIL");
process.exit(pass ? 0 : 1);
