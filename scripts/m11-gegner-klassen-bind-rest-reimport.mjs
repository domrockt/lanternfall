#!/usr/bin/env node
/**
 * m11-gegner-klassen-bind-rest-reimport.mjs — Lane
 * m11-render3d-gegner-klassen-bind-rest (K3).
 *
 * Re-Import der zwei Humanoid-Sheets, deren LIVE-Bakes von der AD abgelehnt
 * wurden (ghoul d0a6 OPEN FAIL 3/5, wraith b845 OPEN FAIL 2/5), aus den
 * bereits vorhandenen AD-PASS-Albedos (je 4/5, despeckle-Repost):
 *   ghoul  20261129-143945-ghoul-b130  37022eaae8dd58ed..  (2232² → 279er-Zellen)
 *   wraith 20261129-143945-wraith-b06f  2671399ecc3909ba..  (2216² → 277er-Zellen)
 *
 * Methode = bestehendes Werkzeug der Lane zellframing-rest-b (importAtlas:
 * Union-Bbox der 16 genutzten Zellen + 4 px Rand, Lanczos auf 96-px-Zellen,
 * Zeile 3 = Spiegel von Zeile 1). Kein Schmieden, kein PC-Worker, keine
 * Aenderung an atlas.png der 6 Forge-Sheets.
 *
 * Aufruf: node scripts/m11-gegner-klassen-bind-rest-reimport.mjs [--dry]
 * Kein FPS-Budget → kein flock.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  countCellEdges,
  decodePng,
  encodePngRgba,
  importAtlas,
  sourceInfo,
} from "./m11-enemy-zellframing-rest-b.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const LANE = "m11-render3d-gegner-klassen-bind-rest";
const EVIDENCE = join(homedir(), "games/.evidence", LANE);
const DRY = process.argv.includes("--dry");
const CELL = 96;

/** AD-PASS-Quellen (sha256-Praefix aus dem Briefing; Abweichung = Abbruch). */
const TYPES = [
  {
    id: "ghoul",
    doneDir: "20261129-143945-ghoul-b130",
    albedo: "ghoul_albedo.png",
    sha16: "37022eaae8dd58ed",
    worldHeightM: 1.1,
    altById: "20261129-051534-ghoul-d0a6",
  },
  {
    id: "wraith",
    doneDir: "20261129-143945-wraith-b06f",
    albedo: "wraith_albedo.png",
    sha16: "2671399ecc3909ba",
    worldHeightM: 1.2,
    altById: "20261129-052000-wraith-b845",
  },
];

function sha16(buf) {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

/** Zeile 3 == horizontales Spiegelbild von Zeile 1 (Zelle fuer Zelle). */
function mirrorOk(img, cell = CELL) {
  const cols = Math.floor(img.width / cell);
  const rows = Math.floor(img.height / cell);
  if (rows < 4) return false;
  for (let c = 0; c < cols; c++) {
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const a = ((1 * cell + y) * img.width + c * cell + (cell - 1 - x)) * 4;
        const b = ((3 * cell + y) * img.width + c * cell + x) * 4;
        for (let k = 0; k < 4; k++) if (img.rgba[a + k] !== img.rgba[b + k]) return false;
      }
    }
  }
  return true;
}

function readSheet(id) {
  return JSON.parse(readFileSync(resolve(ROOT, "public/v2/enemies", id, "sheet.json"), "utf8"));
}

function writeSheet(id, sheet) {
  const path = resolve(ROOT, "public/v2/enemies", id, "sheet.json");
  const raw = readFileSync(path, "utf8");
  const indent = Number(raw.match(/^\{\r?\n( +)"/)?.[1]?.length ?? 2);
  if (!DRY) writeFileSync(path, JSON.stringify(sheet, null, indent) + "\n");
}

const results = [];
for (const t of TYPES) {
  const srcPath = join(homedir(), "games/.assetforge/done", t.doneDir, t.albedo);
  const srcBuf = readFileSync(srcPath);
  const got = sha16(srcBuf);
  if (got !== t.sha16) throw new Error(`${t.id}: sha256 ${got} != Briefing ${t.sha16} — Abbruch`);
  const src = decodePng(srcBuf);
  const info = sourceInfo(src);
  const expectedSrcCell = src.width / 8;
  const built = importAtlas({ src, srcCell: info.srcCell, atlasCell: CELL, marginPx: 4 });
  if (built.width !== 384 || built.height !== 384) {
    throw new Error(`${t.id}: Atlas ${built.width}x${built.height} != 384x384`);
  }
  const floor = built.rgba;
  const png = encodePngRgba(built.width, built.height, floor);
  const atlasPath = resolve(ROOT, "public/v2/enemies", t.id, "atlas.png");
  if (!DRY) writeFileSync(atlasPath, png);

  // Gate: 16/16 Zellen mit Inhalt, 0/16 TOP, 0/16 BOT, Zeile 3 = Spiegel Zeile 1.
  const img = { width: built.width, height: built.height, rgba: floor };
  const edges = countCellEdges(img, CELL);
  const withContent = edges.cells.filter((c) => c.opaque > 0).length;
  const topCells = edges.cells.filter((c) => c.top > 0).length;
  const bottomCells = edges.cells.filter((c) => c.bottom > 0).length;
  const mirrored = mirrorOk(img, CELL);

  // sheet.json: bestehende Datei als Basis, nur Quelle/Herleitung ergaenzen.
  const sheet = readSheet(t.id);
  const oldQuelle = sheet.quelle ?? {};
  const oldDoneDir = oldQuelle.doneDir;
  sheet.worldHeightM = t.worldHeightM;
  sheet.quelle = {
    doneDir: t.doneDir,
    albedo: t.albedo,
    albedoSha256_16: got,
    ...(oldQuelle.repost ? { repost: oldQuelle.repost } : {}),
  };
  if (t.id === "ghoul") {
    const alt = String(sheet.herleitung ?? "");
    // Alten Text behalten; nur den AD-PASS-Reimport anhaengen.
    sheet.herleitung =
      `${alt.trim()} REIMPORT (${LANE}): AD-PASS-Quelle b130 statt d0a6 ` +
      `(${t.doneDir}/${t.albedo}, sha256 ${got}..), Zellen mit Union-Bbox + 4px Rand ` +
      `aus dem 8x8-Kontaktbogen neu abgeleitet (${info.srcCell}px -> ${CELL}px, Zeile 3 = ` +
      `Spiegel Zeile 1), Layout/Framing unveraendert; Urteil art-director 4/5 PASS (2026-11-30).`;
    sheet.reimport = { lane: LANE, alt: t.altById };
  } else {
    // wraith: zellframing-Block behalten (Methode = rest-b), Quelle/Ableitung neu.
    sheet.zellframing = {
      ...(sheet.zellframing ?? {}),
      srcCell: info.srcCell,
      window: built.geometry.window,
      marginPx: 4,
      quelle: `${t.doneDir}/${t.albedo}`,
      beruehrt: { top: 0, bottom: 0 },
      reimport: { lane: LANE, alt: t.altById },
    };
    sheet.herleitung =
      `${String(sheet.herleitung ?? "").trim()} REIMPORT (${LANE}): AD-PASS-Quelle b06f statt b845 ` +
      `(${t.doneDir}/${t.albedo}, sha256 ${got}..); Methode/Zell-Layout unveraendert, neues ` +
      `Union-Bbox-Fenster ${built.geometry.window.side}px @ (${built.geometry.window.x0},` +
      `${built.geometry.window.y0}) je ${info.srcCell}px-Zelle.`;
  }
  if (!DRY) writeSheet(t.id, sheet);

  results.push({
    id: t.id,
    src: srcPath,
    srcSha16: got,
    srcSize: `${src.width}x${src.height}`,
    srcCell: info.srcCell,
    expectedSrcCell,
    window: built.geometry.window,
    atlas: `${built.width}x${built.height}`,
    atlasSha16: sha16(png),
    cellsWithContent: withContent,
    topCells,
    bottomCells,
    mirrorRow3: mirrored,
    worldHeightM: t.worldHeightM,
    oldDoneDir,
    pass: withContent === 16 && topCells === 0 && bottomCells === 0 && mirrored,
  });
  console.log(
    `${t.id.padEnd(7)} ${src.width}x${src.height} srcCell ${info.srcCell} fenster ` +
      `${built.geometry.window.side}@${built.geometry.window.x0},${built.geometry.window.y0} -> ` +
      `Zellen ${withContent}/16 TOP ${topCells}/16 BOT ${bottomCells}/16 Spiegel ${mirrored}`,
  );
}

const report = { script: "scripts/m11-gegner-klassen-bind-rest-reimport.mjs", lane: LANE, at: new Date().toISOString(), dry: DRY, types: results, pass: results.every((r) => r.pass) };
mkdirSync(dirname(join(EVIDENCE, "reimport.json")), { recursive: true });
writeFileSync(join(EVIDENCE, "reimport.json"), JSON.stringify(report, null, 1) + "\n");
console.log(`Reimport: ${results.filter((r) => r.pass).length}/${results.length} PASS -> ${join(EVIDENCE, "reimport.json")}`);
process.exitCode = report.pass ? 0 : 2;
