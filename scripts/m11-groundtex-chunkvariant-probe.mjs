/**
 * m11-groundtex-chunkvariant-probe.mjs — Lane m11-render3d-groundtex-chunkvariant.
 *
 * Instrument (Werkzeug, kein Deliverable — Argus 27.11.) für den Vorher-/Nachher-
 * Beleg des K3-Wirings (groundTileVariant je Chunk, Quelle: feinschliff-Lane):
 *
 *   - Wiederholung: mittlerer Paar-Diff über ALLE Chunk-Paare eines 4×4-Chunk-
 *     Komposits (128-m-Feld, gleiche lokale Position) + mittlere Pearson-
 *     Korrelation + benachbarte Paare (rechts/unten).
 *   - Naht: mittlere |Luma-Diff| über alle internen Chunk-Grenzspalten/-zeilen
 *     gegen Kontroll-Diff im Kachel-Inneren (Naht <= 2× Kontrolle + 4,
 *     Muster feinschliff K3).
 *   - Erhalt-Pins: Neutralität, Makro-Spread, Kachelbarkeit der Basis-Kachel,
 *     Determinismus (zwei Generator-Läufe, gleicher Seed).
 *   - Variante-0-Bytegleichheit (nur wenn groundTileVariant existiert).
 *
 * Das Skript erkennt selbst, ob `groundTileVariant` exportiert wird
 * (variantSupport true/false) — derselbe Code liefert die Vorher-Messung
 * (main: alle Chunks Variante 0) und die Nachher-Messung (post-Merge).
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last.
 * JSON nach ~/games/.evidence/m11-render3d-groundtex-chunkvariant/<label>.json.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "vorher");
const EVID = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-groundtex-chunkvariant")),
);
const SEED = 1234; // WORLD_SEED aus src/render3d/terrain.ts (gepinnt)
const S = 512; // Kachelblock je Chunk (Konvention feinschliff-Probe)
const C = 4; // 4×4 Chunks = 128-m-Feld
const T = S * C;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const result = {
  script: "scripts/m11-groundtex-chunkvariant-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  seed: SEED,
  variantSupport: false,
  variantCount: 1,
  assignments: [],
  verteilung: {},
  wiederholung: {},
  naht: {},
  pins: {},
  variante0Bytegleich: null,
  determinismus: null,
  errors: [],
  pass: false,
};

// ---------- Generator rein lesend ausführen (Muster struktur-probe) ----------

async function loadGroundtex() {
  const gtSrc = readFileSync(join(REPO, "src/worldgen/groundtex.ts"), "utf8");
  const tmpDir = join(homedir(), "tmp/m11-render3d-groundtex-chunkvariant");
  mkdirSync(tmpDir, { recursive: true });
  const tmpJs = join(tmpDir, `groundtex-${LABEL}-${process.pid}.mjs`);
  const js = (await require("vite").transformWithOxc(gtSrc, "groundtex.ts", { lang: "ts" })).code;
  writeFileSync(tmpJs, js);
  const gen = await import(tmpJs);
  rmSync(tmpJs, { force: true });
  return gen;
}

/** Luma (Kanal r; Textur ist neutral r=g=b) + Neutralitäts-Pin. */
function toLuma(data, size) {
  const lum = new Float64Array(size * size);
  let maxDev = 0;
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    lum[i] = r;
  }
  return { lum, maxDev };
}

/** Mittlere |Diff| zweier gleich großer Luma-Blöcke + Pearson-Korrelation. */
function pairStats(a, b, size) {
  let d = 0;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  const n = size * size;
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    d += Math.abs(x - y);
    sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y;
  }
  const cov = sab / n - (sa / n) * (sb / n);
  const va = saa / n - (sa / n) ** 2;
  const vb = sbb / n - (sb / n) ** 2;
  const corr = va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 1;
  return { diff: +(d / n).toFixed(2), corr };
}

// ---------- Erhalt-Pins (Definitionen wie wiring-/struktur-Tests) ------------

function kachelbarkeit(lum, size) {
  const at = (x, y) => lum[((y + size) % size) * size + ((x + size) % size)];
  const diffCol = (x0, x1) => {
    let d = 0;
    for (let y = 0; y < size; y++) d += Math.abs(at(x0, y) - at(x1, y));
    return d / size;
  };
  const diffRow = (y0, y1) => {
    let d = 0;
    for (let x = 0; x < size; x++) d += Math.abs(at(x, y0) - at(x, y1));
    return d / size;
  };
  const seamC = diffCol(0, size - 1), seamR = diffRow(0, size - 1);
  const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202), diffRow(99, 100), diffRow(201, 202));
  return {
    seamCol: +seamC.toFixed(2),
    seamRow: +seamR.toFixed(2),
    wrapControlMean: +ctrl.toFixed(2),
    kachelbar: seamC <= ctrl * 2 + 4 && seamR <= ctrl * 2 + 4,
  };
}

function makroSpread(lum, size, block = 16) {
  const means = [];
  for (let by = 0; by < size; by += block)
    for (let bx = 0; bx < size; bx += block) {
      let s = 0;
      for (let y = by; y < by + block; y++)
        for (let x = bx; x < bx + block; x++) s += lum[y * size + x];
      means.push(s / (block * block));
    }
  means.sort((a, b) => a - b);
  const q = (p) => means[Math.min(means.length - 1, Math.floor(p * means.length))];
  return +(q(0.9) - q(0.1)).toFixed(1);
}

// ---------- Haupt ------------------------------------------------------------

async function main() {
  const gen = await loadGroundtex();
  const hasVariants = typeof gen.groundTileVariant === "function";
  result.variantSupport = hasVariants;
  const N = hasVariants ? (gen.GROUND_TILE_VARIANTS ?? 2) : 1;
  result.variantCount = N;

  const debug = { crack: new Uint8Array(S * S), puddle: new Uint8Array(S * S) };
  const variantOf = (cx, cz) => (hasVariants ? gen.groundTileVariant(cx, cz, SEED) : 0);

  // Variante-0-Bytegleichheit (G3): nur post-Merge prüfbar.
  if (hasVariants) {
    const a = gen.makeGroundTextureData(SEED);
    const b = gen.makeGroundTextureData(SEED, undefined, 0);
    let diffPx = 0;
    if (a.size !== b.size) diffPx = -1;
    else for (let i = 0; i < a.size * a.size * 4; i++) if (a.data[i] !== b.data[i]) diffPx++;
    result.variante0Bytegleich = { gleicheGroesse: a.size === b.size, differenzPixel: diffPx };
  }

  // Kachel-Luma je Variante + Neutralität/Makro/Kachelbarkeit der Basis.
  const variantLum = [];
  let neutralMaxDev = 0;
  for (let v = 0; v < N; v++) {
    const d = hasVariants
      ? gen.makeGroundTextureData(SEED, debug, v)
      : gen.makeGroundTextureData(SEED, debug);
    if (d.size !== S) throw new Error(`Kachelgröße ${d.size} != ${S}`);
    const { lum, maxDev } = toLuma(d.data, S);
    neutralMaxDev = Math.max(neutralMaxDev, maxDev);
    variantLum.push(lum);
    if (v === 0) {
      result.pins.kachelbarkeit = kachelbarkeit(lum, S);
      result.pins.makroSpread = makroSpread(lum, S);
    }
  }
  result.pins.neutralMaxChannelDev = neutralMaxDev;

  // Determinismus: zweiten Lauf je Variante bytegleich?
  let detDiff = 0;
  for (let v = 0; v < N; v++) {
    const d = hasVariants
      ? gen.makeGroundTextureData(SEED, undefined, v)
      : gen.makeGroundTextureData(SEED, undefined);
    const { lum } = toLuma(d.data, S);
    for (let i = 0; i < S * S; i++) if (lum[i] !== variantLum[v][i]) detDiff++;
  }
  result.determinismus = { differenzPixel: detDiff, ok: detDiff === 0 };

  // Zuteilung im 4×4-Feld + Verteilung (G4).
  const counts = {};
  for (let cz = 0; cz < C; cz++)
    for (let cx = 0; cx < C; cx++) {
      const v = variantOf(cx, cz);
      result.assignments.push({ cx, cz, variant: v });
      counts[v] = (counts[v] ?? 0) + 1;
    }
  result.verteilung = counts;

  // Wiederholung (G1/G5): Paar-Diff + Korrelation über alle Chunk-Paare,
  // getrennt gleiche/verschiedene Variante; benachbarte Paare gesondert.
  const lumaFor = (cx, cz) => variantLum[variantOf(cx, cz)];
  let sumAll = 0, nAll = 0, sumDiff = 0, nDiff = 0, sumSame = 0, nSame = 0, sumCorr = 0;
  let repRight = 0, repDown = 0;
  for (let cz = 0; cz < C; cz++)
    for (let cx = 0; cx < C; cx++) {
      const a = lumaFor(cx, cz);
      for (let cz2 = cz; cz2 < C; cz2++)
        for (let cx2 = cz2 === cz ? cx + 1 : 0; cx2 < C; cx2++) {
          const st = pairStats(a, lumaFor(cx2, cz2), S);
          sumAll += st.diff; sumCorr += st.corr; nAll++;
          if (variantOf(cx, cz) === variantOf(cx2, cz2)) { sumSame += st.diff; nSame++; }
          else { sumDiff += st.diff; nDiff++; }
        }
      if (cx + 1 < C) repRight += pairStats(a, lumaFor(cx + 1, cz), S).diff;
      if (cz + 1 < C) repDown += pairStats(a, lumaFor(cx, cz + 1), S).diff;
    }
  const adjN = 2 * C * (C - 1) / 2 * 2; // rechts+unten je 4×3 = 24
  result.wiederholung = {
    meanPairDiffAlle: +(sumAll / nAll).toFixed(2),
    meanPairDiffGleicheVariante: nSame ? +(sumSame / nSame).toFixed(2) : null,
    meanPairDiffVerschiedeneVariante: nDiff ? +(sumDiff / nDiff).toFixed(2) : null,
    pearsonCorrMittel: +(sumCorr / nAll).toFixed(4),
    benachbartRechts: +(repRight / (C * (C - 1))).toFixed(2),
    benachbartRunter: +(repDown / (C * (C - 1))).toFixed(2),
    paarAnzahl: nAll,
  };

  // Naht (G2): interne Chunk-Grenzspalten/-zeilen im Komposit gegen Kontrolle.
  const comp = new Float64Array(T * T);
  for (let cz = 0; cz < C; cz++)
    for (let cx = 0; cx < C; cx++) {
      const lum = lumaFor(cx, cz);
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) comp[(cz * S + y) * T + cx * S + x] = lum[y * S + x];
    }
  const diffCol = (x0, x1) => {
    let d = 0;
    for (let y = 0; y < T; y++) d += Math.abs(comp[y * T + x0] - comp[y * T + x1]);
    return d / T;
  };
  const diffRow = (y0, y1) => {
    let d = 0;
    for (let x = 0; x < T; x++) d += Math.abs(comp[y0 * T + x] - comp[y1 * T + x]);
    return d / T;
  };
  let seamSum = 0, seamN = 0;
  for (let b = 1; b < C; b++) {
    seamSum += diffCol(b * S - 1, b * S) + diffRow(b * S - 1, b * S);
    seamN += 2;
  }
  const ctrlCols = [], ctrlRows = [];
  for (let c = 0; c < C; c++) {
    ctrlCols.push(diffCol(c * S + 255, c * S + 256));
    ctrlRows.push(diffRow(c * S + 255, c * S + 256));
  }
  const controlMean = (ctrlCols.reduce((a, b) => a + b, 0) + ctrlRows.reduce((a, b) => a + b, 0)) / (2 * C);
  result.naht = {
    seamMittel: +(seamSum / seamN).toFixed(2),
    controlMean: +controlMean.toFixed(2),
    grenze: +(controlMean * 2 + 4).toFixed(2),
    nahtOk: seamSum / seamN <= controlMean * 2 + 4,
  };

  // PASS-Auswertung (Grenzen laut Lane-Doku, VOR der Messung fixiert).
  const w = result.wiederholung;
  const checks = {
    G1_wiederholungGesenkt: hasVariants
      ? w.meanPairDiffAlle >= 5
      : w.meanPairDiffAlle === 0, // Vorher-Fall: exakte Wiederholung = Negativ-Beleg
    G2_nahtImBand: result.naht.nahtOk,
    G3_variante0Bytegleich: hasVariants
      ? result.variante0Bytegleich?.differenzPixel === 0
      : null,
    G4_mindestens2Varianten: hasVariants
      ? Object.keys(counts).length >= 2
      : Object.keys(counts).length === 1,
    G5_korrelationGesenkt: hasVariants ? w.pearsonCorrMittel < 1.0 : w.pearsonCorrMittel === 1.0,
    determinismus: result.determinismus.ok,
    neutral: neutralMaxDev === 0,
    kachelbar: result.pins.kachelbarkeit.kachelbar,
  };
  result.checks = checks;
  const relevant = hasVariants
    ? ["G1_wiederholungGesenkt", "G2_nahtImBand", "G3_variante0Bytegleich", "G4_mindestens2Varianten", "G5_korrelationGesenkt", "determinismus", "neutral", "kachelbar"]
    : ["G1_wiederholungGesenkt", "G2_nahtImBand", "G4_mindestens2Varianten", "G5_korrelationGesenkt", "determinismus", "neutral", "kachelbar"];
  result.pass = relevant.every((k) => checks[k] === true);

  mkdirSync(EVID, { recursive: true });
  const out = join(EVID, `${LABEL}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ out, pass: result.pass, variantSupport: result.variantSupport, wiederholung: result.wiederholung, naht: result.naht, checks }, null, 2));
}

main().catch((e) => {
  result.errors.push(String(e?.stack ?? e));
  writeFileSync(join(EVID, `${LABEL}.json`), JSON.stringify(result, null, 2)).catch?.(() => {});
  mkdirSync(EVID, { recursive: true });
  writeFileSync(join(EVID, `${LABEL}-error.json`), JSON.stringify(result, null, 2));
  console.error(result.errors[0]);
  process.exit(1);
});
