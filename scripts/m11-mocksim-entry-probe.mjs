/**
 * m11-mocksim-entry-probe.mjs — Lane m11-render3d-mocksim-entry-fallback (K4).
 *
 * Belegt (Abnahme #20065):
 *  1. STATISCH: main.ts hat keinen deprecated Mock-Fallback mehr — genau EINE
 *     debugCreateMockSource()-Stelle, nur hinter ?mock=1; Boot verweigert den
 *     Start ohne Quelle (harter throw). mockSim.ts: Label „MOCK (debug)“,
 *     deprecated createMockSource bleibt nur für Bestands-Tests.
 *  2. BROWSER-LAUF (dist/render3d/index.html, Playwright + Intel-iGPU):
 *     - ?sim=bind : kind=sim, Label REAL+Seed 90210, injected=true,
 *       Gegnerzahl > 0, 0 JS-Fehler → echter Sim-Pfad funktioniert unverändert.
 *     - ?mock=1   : kind=mock, Label „MOCK (debug)“, injected=false → Debug-Mock.
 *     - ohne Parameter: Boot wirft „Keine Quelle beim Boot“ (Entry verweigert).
 *     - WebGL-Renderer-String (Pflicht: Mesa Intel — SwiftShader/llvmpipe macht
 *       den Beleg ungültig, Dom-Wunsch).
 *  3. VITEST: Suites sim-bind, mocksim-exit, hero-bind, simsource-elite.
 *
 * KEIN flock (keine FPS-Messung). Belege nach
 * ~/games/.evidence/m11-render3d-mocksim-entry-fallback/probe-<tag>.json
 *
 * Aufruf: node scripts/m11-mocksim-entry-probe.mjs [--skip-browser] [--skip-tests]
 *         (Browser-Lauf setzt voraus: npm run build)
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-mocksim-entry-fallback");
const TAG =
  process.argv[process.argv.indexOf("--tag") + 1] ||
  new Date().toISOString().replace(/[:.]/g, "-");

const failures = [];
function check(name, ok, detail = "") {
  const d = detail ? ` — ${detail}` : "";
  if (ok) console.log(`PASS  ${name}${d}`);
  else failures.push(name), console.log(`FAIL  ${name}${d}`);
}

// ── 1. Statische Prüfung ─────────────────────────────────────────────────
const mainSrc = readFileSync(join(ROOT, "src/render3d/main.ts"), "utf8");
const mockSimSrc = readFileSync(join(ROOT, "src/render3d/mockSim.ts"), "utf8");
const simSourceSrc = readFileSync(join(ROOT, "src/render3d/simSource.ts"), "utf8");

check(
  "main.ts: kein deprecated createMockSource()-Call",
  !/(?<!debug)createMockSource\s*\(/.test(mainSrc),
);
check(
  "main.ts: genau EINE debugCreateMockSource()-Stelle",
  (mainSrc.match(/debugCreateMockSource\s*\(/g) ?? []).length === 1,
);
check("main.ts: Debug-Gate ?mock=1", mainSrc.includes('q.get("mock") === "1"'));
check("main.ts: Entry verweigert Start ohne Quelle (createRenderer)", mainSrc.includes("Entry verweigert den Start"));
check("main.ts: Boot verweigert Start ohne Quelle", mainSrc.includes("Keine Quelle beim Boot"));
check("main.ts: ?sim=bind Injektion unverändert", mainSrc.includes("{ simSource: createSimBindSource() }"));
check("mockSim.ts: Label ist MOCK (debug)", mockSimSrc.includes("MOCK (debug) seed="));
check("mockSim.ts: kein MOCK (fallback)-Label mehr", !mockSimSrc.includes("MOCK (fallback)"));
check("mockSim.ts: createMockSource bleibt deprecated (Bestands-Tests)", mockSimSrc.includes("@deprecated"));
check(
  "simSource.ts: nur import type aus mockSim (echter Pfad mock-frei zur Laufzeit)",
  simSourceSrc.includes('import type { SimSource } from "./mockSim"') &&
    !/^import\s+(?!type\b)[^;'"]*from\s+["']\.\/mockSim["']/m.test(simSourceSrc),
);

// ── 2. Browser-Lauf ──────────────────────────────────────────────────────
async function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const browserResult = {
  part: "browser",
  url: null,
  rendererString: null,
  rendererValid: false,
  rendererIsMesaIntel: false,
  jsErrors: [],
  simBind: null,
  mockDebug: null,
  noParams: null,
};

async function loadSource(page, query) {
  const url = `http://127.0.0.1:${PORT}/render3d/index.html${query}`;
  const errors = [];
  const onErr = (e) => errors.push(`pageerror: ${e.message.split("\n")[0]}`);
  page.on("pageerror", onErr);
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => {
    const s = window.__lf3d?.simSource;
    return s ? { kind: s.kind, label: s.label, injected: s.injected, count: s.count?.() ?? null } : null;
  }).catch(() => null);
  page.off("pageerror", onErr);
  return { url, state, errors };
}

let server = null;
let PORT = 0;

if (!process.argv.includes("--skip-browser")) {
  const dist = resolve(ROOT, "dist");
  if (!existsSync(resolve(dist, "render3d/index.html"))) {
    check("Browser: dist/render3d/index.html vorhanden", false, "erst npm run build");
  } else {
    try {
      const { chromium } = await loadPlaywright();
      server = spawn("python3", ["-m", "http.server", "8791", "--bind", "127.0.0.1", "-d", dist], { stdio: "ignore" });
      PORT = 8791;
      for (let i = 0; i < 25; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${PORT}/render3d/index.html`);
          if (r.ok) break;
        } catch {}
        await new Promise((res) => setTimeout(res, 200));
      }
      const browser = await chromium.launch({
        args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
      });
      try {
        const page = await browser.newPage({ viewport: { width: 960, height: 540 } });

        // a) ?sim=bind — echter Sim-Pfad
        const simBind = await loadSource(page, "?sim=bind");
        browserResult.jsErrors.push(...simBind.errors);
        browserResult.simBind = simBind.state;
        check(
          "Browser ?sim=bind: kind=sim, REAL-Label, Seed 90210, injected=true, Gegner > 0",
          !!simBind.state &&
            simBind.state.kind === "sim" &&
            /REAL/.test(simBind.state.label) &&
            simBind.state.label.includes("90210") &&
            simBind.state.injected === true &&
            simBind.state.count > 0,
          JSON.stringify(simBind.state),
        );

        // Renderer-String (iGPU-Pflicht) direkt im ?sim=bind-Lauf erfassen
        // (nach dem No-Params-Lauf existiert __lf3d absichtlich NICHT).
        browserResult.rendererString = await page.evaluate("window.__lf3d.rendererString").catch(() => null);

        // b) ?mock=1 — Debug-Mock
        const mockDbg = await loadSource(page, "?mock=1");
        browserResult.jsErrors.push(...mockDbg.errors);
        browserResult.mockDebug = mockDbg.state;
        check(
          "Browser ?mock=1: kind=mock, Label MOCK (debug), injected=false",
          !!mockDbg.state &&
            mockDbg.state.kind === "mock" &&
            /MOCK \(debug\)/.test(mockDbg.state.label) &&
            mockDbg.state.injected === false,
          JSON.stringify(mockDbg.state),
        );

        // c) ohne Parameter — Entry verweigert den Start (Boot-throw).
        //    Der throw ist GEWOLLT — seine Fehler zählen NICHT als JS-Fehler.
        const none = await loadSource(page, "");
        browserResult.noParams = { state: none.state, errors: none.errors };
        check(
          "Browser ohne Parameter: Boot verweigert (throw 'Keine Quelle beim Boot'), kein __lf3d",
          none.state === null && none.errors.some((e) => e.includes("Keine Quelle beim Boot")),
          JSON.stringify(none.errors.slice(0, 2)),
        );

        // d) 0 JS-Fehler auf den erlaubten Pfaden
        check("Browser: 0 JS-Fehler auf ?sim=bind und ?mock=1", browserResult.jsErrors.length === 0,
          browserResult.jsErrors.slice(0, 3).join(" | "));

        // Renderer-String-Lesen (veralteter Leseblock entfernt — Erfassung
        // passiert im ?sim=bind-Block oben).
        browserResult.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(browserResult.rendererString ?? "");
        browserResult.rendererIsMesaIntel = /mesa/i.test(browserResult.rendererString ?? "") && /intel/i.test(browserResult.rendererString ?? "");
        check("Browser: iGPU-Renderer-String (kein SwiftShader/llvmpipe)", browserResult.rendererValid, browserResult.rendererString);
        check("Browser: Renderer ist Mesa Intel (RPL-S)", browserResult.rendererIsMesaIntel, browserResult.rendererString);
      } finally {
        await browser.close();
      }
    } catch (e) {
      check("Browser-Lauf technisch", false, String(e).slice(0, 200));
    } finally {
      if (server) server.kill();
    }
  }
} else {
  console.log("(--skip-browser: Browser-Lauf übersprungen)");
}

// ── 3. Vitest (4 Abnahme-Suiten) ─────────────────────────────────────────
if (!process.argv.includes("--skip-tests")) {
  console.log("\n— vitest run (sim-bind, mocksim-exit, hero-bind, simsource-elite) —");
  const r = spawnSync(
    "npx",
    ["vitest", "run", "tests/render3d-sim-bind.test.ts", "tests/render3d-mocksim-exit.test.ts", "tests/render3d-hero-bind.test.ts", "tests/render3d-simsource-elite.test.ts"],
    { cwd: ROOT, stdio: "inherit" },
  );
  if (r.status !== 0) failures.push("vitest Abnahme-Suiten");
} else {
  console.log("\n(--skip-tests: Vitest übersprungen)");
}

// ── Beleg schreiben ──────────────────────────────────────────────────────
try {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(
    resolve(EVIDENCE, `probe-${TAG}.json`),
    JSON.stringify(
      { script: "scripts/m11-mocksim-entry-probe.mjs", at: new Date().toISOString(), tag: TAG, failures, browserResult },
      null,
      2,
    ),
  );
  console.log(`\nBeleg: ${resolve(EVIDENCE, `probe-${TAG}.json`)}`);
} catch (e) {
  console.log(`(Beleg-Schreiben fehlgeschlagen: ${e.message})`);
}

console.log(`\n${failures.length === 0 ? "PROBE PASS" : "PROBE FAIL"} (${failures.length} Fehler)`);
if (failures.length > 0) console.log(failures.map((f) => `  - ${f}`).join("\n"));
process.exit(failures.length === 0 ? 0 : 1);
