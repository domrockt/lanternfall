#!/usr/bin/env node
// M11-Vorbereitung (Vorrat-Job m11-ui-pure-contract): Audit über src/ui/**.
//
// Prüft den "Rein-Vertrag" der UI-Logik für den v2 (HD-2D) Umbau: Die Menü-Logik
// (Fokus/Repeat, Options-Zeilen, Touch-Hit-Zonen) bleibt Inhalt von v2 und darf
// deshalb nicht an Phaser/Szenen/Audio/Render3D hängen. Framework-Griffe sind
// nur in dünnen Adapterstellen erlaubt.
//
// Modi:
//   node scripts/m11-ui-audit.mjs --tag=before            # Audit, JSON nach .evidence
//   node scripts/m11-ui-audit.mjs --tag=after --probe     # Audit + phaser-freier Probelauf
//
// Exit 0 = Vertrag hält (alle Rein-Exports in framework-freien Dateien,
// Framework-Imports nur in Adapter-Allowlist). Exit 1 = Befund.
//
// --probe: lädt die puren Kern-Module über Vite-SSR (kein Browser, kein Phaser)
// und fährt einen synthetischen Menü-Tick: Fokus, Repeat, Options-Step,
// Touch-Rect. Belegt, dass die Menü-Logik ohne Phaser lauffähig ist.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Vite-SSR ist ESM; dieses Skript ebenfalls — kein strip-types nötig.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

// ---------------------------------------------------------------------------
// Rein-Vertrag (K2): Diese Exports müssen aus framework-freien Dateien
// kommen (Menü-Visuals, Repeat-Tick, Fokus-Kreis, Options-Zeilen, Touch-Rects).
// Liste ist stabil vor/nach — der Vorher-Lauf zeigt die Lücken als Befund.
// ---------------------------------------------------------------------------
const PURE_CONTRACT = [
  "MIN_TOUCH_SIZE",        // Touch-Rects (src/ui/touch-targets.ts)
  "fitTouchRect",
  "BUTTON_PRESSED_ALPHA",  // Menü-Visuals
  "menuButtonVisual",
  "MENU_REPEAT_FIRST_MS",  // Repeat-Tick
  "MENU_REPEAT_NEXT_MS",
  "menuRepeatTick",
  "MenuFocus",             // Fokus-Kreis (Widget-Ebene, ohne Phaser-Typen)
  "hoverRowAllowed",       // Options-Zeilen (Hover-Guard)
  "wrapRowIndex",
  "isOptionsBackRow",
  "arrowHitDelta",
];

// Dünne Adapterstellen: hier dürfen Framework-Griffe bleiben (v2 baut sie neu).
const ADAPTER_ALLOW = ["src/ui/menu.ts", "src/ui/options-menu.ts"];

// Framework-Kategorien, die laut Vertrag NICHT in die UI-Logik gehören.
function classifySpecifier(spec, fileDir) {
  if (spec === "phaser" || spec.startsWith("phaser/")) return "phaser";
  if (!spec.startsWith(".")) return null;
  const abs = path.resolve(fileDir, spec);
  const rel = path.relative(ROOT, abs).replaceAll("\\", "/");
  if (rel.startsWith("src/scenes/")) return "scenes";
  if (rel.startsWith("src/audio/")) return "audio";
  if (rel.startsWith("src/render3d/")) return "render3d";
  return null;
}

function listUiFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".ts")) out.push(p);
    }
  };
  walk(path.join(ROOT, "src/ui"));
  return out.sort();
}

const IMPORT_RE = /(?:import\s+(?:type\s+)?[\w*{},\s]+?\s+from\s*|import\s+)["']([^"']+)["']/g;
const EXPORT_DECL_RE = /export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|interface|type|enum)\s+([A-Za-z0-9_]+)/g;
const REEXPORT_RE = /export\s*\{([^}]*)\}(?:\s*from\s*["']([^"']+)["'])?/g;

function scanFile(file) {
  const src = readFileSync(file, "utf8");
  const dir = path.dirname(file);
  const imports = [];
  for (const m of src.matchAll(IMPORT_RE)) {
    const spec = m[1];
    const cat = classifySpecifier(spec, dir);
    imports.push({ spec, framework: cat });
  }
  // export { x } from "./y" — Datei hat trotzdem einen Framework-Griff, wenn
  // y Framework ist; die Namen zählen als Re-Export.
  const exports = [];
  for (const m of src.matchAll(EXPORT_DECL_RE)) exports.push({ name: m[1], declared: true });
  for (const m of src.matchAll(REEXPORT_RE)) {
    for (let part of m[1].split(",")) {
      part = part.trim();
      if (!part) continue;
      const as = part.match(/(\w+)\s+as\s+(\w+)/);
      exports.push({ name: as ? as[2] : part, declared: false });
    }
  }
  return {
    file: path.relative(ROOT, file).replaceAll("\\", "/"),
    frameworkImports: imports.filter((i) => i.framework).map((i) => ({ category: i.framework, spec: i.spec })),
    otherImports: imports.filter((i) => !i.framework).map((i) => i.spec),
    exports: [...new Map(exports.map((e) => [e.name, e])).values()].map((e) => e.name),
  };
}

function gitSha() {
  const r = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------
function audit() {
  const files = listUiFiles().map(scanFile);
  const pureByFile = new Map(files.map((f) => [f.file, f.frameworkImports.length === 0]));

  // Rein-Exports: Name gilt als "rein verfügbar", wenn mindestens EINE
  // framework-freie Datei ihn exportiert.
  const exportMap = new Map(); // name -> [files]
  for (const f of files) for (const n of f.exports) {
    if (!exportMap.has(n)) exportMap.set(n, []);
    exportMap.get(n).push(f.file);
  }

  const findings = [];
  const contract = PURE_CONTRACT.map((name) => {
    const exportedBy = exportMap.get(name) ?? [];
    const pureFile = exportedBy.find((f) => pureByFile.get(f)) ?? null;
    if (!pureFile) {
      findings.push({
        type: "pure-export-not-framework-free",
        name,
        exportedBy,
        note: exportedBy.length === 0
          ? "Export fehlt (noch nicht extrahiert)."
          : "Export nur in Datei(en) mit Framework-Importen vorhanden.",
      });
    }
    return { name, pureFile, exportedBy };
  });

  for (const f of files) {
    if (f.frameworkImports.length > 0 && !ADAPTER_ALLOW.includes(f.file)) {
      findings.push({
        type: "framework-import-outside-adapter",
        file: f.file,
        imports: f.frameworkImports,
      });
    }
  }

  return {
    tag: arg("tag", "audit"),
    generatedAt: new Date().toISOString(),
    gitSha: gitSha(),
    contract: { pureExports: PURE_CONTRACT, adapterAllowlist: ADAPTER_ALLOW },
    files,
    contractStatus: contract,
    findings,
    ok: findings.length === 0,
  };
}

// ---------------------------------------------------------------------------
// --probe: synthetischer Menü-Tick ohne Phaser (Vite-SSR, kein Browser)
// ---------------------------------------------------------------------------
async function probe(outDir) {
  const { createServer } = await import("vite");
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok, detail }); return ok; };
  try {
    const menuCore = await server.ssrLoadModule("/src/ui/menu-core.ts");
    const optionsCore = await server.ssrLoadModule("/src/ui/options-core.ts");
    const touch = await server.ssrLoadModule("/src/ui/touch-targets.ts");
    const { C } = await server.ssrLoadModule("/src/palette.ts");

    // 1) Menü-Visuals: Zustandsmatrix (idle/focus/hover/pressed).
    const idle = menuCore.menuButtonVisual({ focus: false, hover: false, pressed: false, baseColorIndex: C.bone });
    const focus = menuCore.menuButtonVisual({ focus: true, hover: false, pressed: false, baseColorIndex: C.bone });
    const pressed = menuCore.menuButtonVisual({ focus: true, hover: false, pressed: true, baseColorIndex: C.bone });
    check("visual.idle.AE-0", idle.outlineVisible === false && idle.bgAlpha === 1 && idle.labelColorIndex === C.bone, idle);
    check("visual.focus", focus.outlineVisible === true && focus.labelColorIndex === C.lantern, focus);
    check("visual.pressed.darker", pressed.bgAlpha === menuCore.BUTTON_PRESSED_ALPHA && menuCore.BUTTON_PRESSED_ALPHA === 0.72, pressed);

    // 2) Repeat-Tick: Press-Flanke, 200 ms Erstrepeat, 100 ms Folgerepeat (driftfrei), Reset.
    const s = { held: false, fires: 0, lastFireMs: -1 };
    const seq = [
      menuCore.menuRepeatTick(s, true, 1000),   // Press feuert sofort
      menuCore.menuRepeatTick(s, true, 1150),   // noch kein Erstrepeat
      menuCore.menuRepeatTick(s, true, 1200),   // Erstrepeat (200 ms)
      menuCore.menuRepeatTick(s, true, 1290),   // noch kein Folgerepeat
      menuCore.menuRepeatTick(s, true, 1300),   // Folgerepeat (100 ms)
      menuCore.menuRepeatTick(s, false, 1301),  // losgelassen
      menuCore.menuRepeatTick(s, true, 1400),   // neuer Press feuert wieder sofort
    ];
    check("repeat.sequence", JSON.stringify(seq) === JSON.stringify([true, false, true, false, true, false, true]), seq);
    check("repeat.constants", menuCore.MENU_REPEAT_FIRST_MS === 200 && menuCore.MENU_REPEAT_NEXT_MS === 100, [menuCore.MENU_REPEAT_FIRST_MS, menuCore.MENU_REPEAT_NEXT_MS]);

    // 3) Fokus-Kreis: Wrap, Direktsprung, confirm feuert genau ein Event.
    const presses = [];
    const focusCircle = new menuCore.MenuFocus(
      [0, 1, 2].map((i) => ({ setFocused() {}, press: () => presses.push(i) })),
    );
    focusCircle.moveFocus(-1);           // 0 -> 2 (wrap)
    focusCircle.confirm(); presses.push("after-confirm@2"); presses.pop();
    focusCircle.moveFocus(1);            // 2 -> 0
    focusCircle.setIndex(2);             // 0 -> 2
    focusCircle.confirm();
    check("focus.wrap+confirm", presses.join(",") === "2,2", presses);

    // 4) Options-Zeilen: Wrap, ZURÜCK-Zeile, "<"-Glyph-Treffer.
    const wrapOk = optionsCore.wrapRowIndex(0, -1, 6) === 5 && optionsCore.wrapRowIndex(5, 1, 6) === 0 && optionsCore.wrapRowIndex(2, 0, 6) === 2;
    const backOk = optionsCore.isOptionsBackRow(5, 6) === true && optionsCore.isOptionsBackRow(0, 6) === false;
    const arrowL = 300;
    const arrowOk = optionsCore.arrowHitDelta(arrowL - 10, arrowL) === -1 && optionsCore.arrowHitDelta(arrowL + 30, arrowL) === 1;
    const hoverOk = optionsCore.hoverRowAllowed({ x: 5, y: 5 }, null) === true
      && optionsCore.hoverRowAllowed({ x: 5, y: 5 }, { x: 5, y: 5 }) === false
      && optionsCore.hoverRowAllowed({ x: 6, y: 5 }, { x: 5, y: 5 }) === true;
    check("options.wrap", wrapOk, wrapOk);
    check("options.back-row", backOk, backOk);
    check("options.arrow-delta", arrowOk, arrowOk);
    check("options.hover-guard", hoverOk, hoverOk);

    // 5) Touch-Rects: min 44x44, in der View gehalten.
    const r = touch.fitTouchRect(5, 5, 8, 8, 480, 270);
    const r2 = touch.fitTouchRect(240, 135, 520, 20, 480, 270);
    check("touch.min-size+clamp", r.w === 44 && r.h === 44 && r.x === 22 && r.y === 22, r);
    check("touch.large-row-clamped", r2.x === 240 && r2.w === 520 && r2.h === 44, r2);
    check("touch.min-const", touch.MIN_TOUCH_SIZE === 44, touch.MIN_TOUCH_SIZE);

    // 6) Modul-Graph: kein Phaser, Adapter nicht geladen.
    const ids = [...server.moduleGraph.idToModuleMap.keys()].map(String);
    const phaserIds = ids.filter((id) => /node_modules[\\/]phaser/.test(id));
    const adapterIds = ids.filter((id) => /src\/ui\/(menu|options-menu)\.ts$/.test(id));
    check("probe.no-phaser-in-graph", phaserIds.length === 0, phaserIds);
    check("probe.adapters-not-loaded", adapterIds.length === 0, adapterIds);

    const ok = checks.every((c) => c.ok);
    const result = {
      tag: `${arg("tag", "audit")}-probe`,
      generatedAt: new Date().toISOString(),
      gitSha: gitSha(),
      description: "Synthetischer Menü-Tick (Fokus, Repeat, Options-Step, Touch-Rect) ohne Phaser via Vite-SSR.",
      checks,
      ok,
    };
    const out = path.join(outDir, `probe-${arg("tag", "audit")}.json`);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
    console.log(`probe: ${ok ? "OK" : "FAIL"} -> ${out}`);
    for (const c of checks) console.log(`  ${c.ok ? "PASS" : "FAIL"}  ${c.name}`);
    return ok;
  } finally {
    await server.close();
  }
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
const outDir = path.join(homedir(), "games", ".evidence", "m11-ui-pure-contract");

if (hasFlag("probe")) {
  const ok = await probe(outDir);
  process.exit(ok ? 0 : 1);
}

const report = audit();
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `audit-${report.tag}.json`);
writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log(`audit: ${report.ok ? "OK (Vertrag hält)" : "BEFUND"} -> ${out}`);
console.log(`  Dateien: ${report.files.length}, Befunde: ${report.findings.length}`);
for (const f of report.findings) {
  console.log(`  - [${f.type}] ${f.name ?? f.file}${f.note ? ` — ${f.note}` : ""}`);
}
process.exit(report.ok ? 0 : 1);
