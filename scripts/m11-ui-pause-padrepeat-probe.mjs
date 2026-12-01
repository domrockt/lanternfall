#!/usr/bin/env node
// Lane m11-ui-pause-padrepeat K1/K4: Probe fuer den Repeat-Takt im
// PAUSEN-Optionsmenue (src/scenes/UI.ts, handlePad).
//
// Befund (requests.md 13:35Z, Lane m11-ui-gamepad-menues): das Pausen-Overlay
// reichte nur Flanken-Actions an OptionsMenu.handlePad weiter -> gehaltener
// Stick scrollte nicht. Titel-Optionen laufen seit dem Merge mit Repeat.
//
// Messung:
//   1. Spiel starten, per Pad-Start pausieren, Pausen-Fokus auf OPTIONEN,
//      A oeffnet das Options-Overlay.
//   2. Stick 1,2 s nach unten gehalten -> Fokus-Wechsel (Zeilen) im
//      PAUSEN-Optionsmenue zaehlen (Ist vor dem Fix: 1 = nur Press-Flanke).
//   3. Kontrolle Titel-Optionen: gleicher 1,2-s-Stick -> >= 3 Wechsel
//      (dort ist der Repeat bereits gemergt).
//   4. Einzel-Tap (60 ms) im Pausen-Optionsmenue = genau 1 Wechsel
//      (kein Doppel-Sprung).
//   5. Pause-Gate: Sim-Zeit waehrend offenem Pausen-Optionsmenue eingefroren.
//   6. Screenshots 640x360 + 1280x720 im geoeffneten Pausen-Optionsmenue.
//
// Grenzen (VOR der Messung festgelegt, nicht nachjustiert):
//   - K1 VORHER (Ist-Stand dokumentieren): pauseOptionsSteps1_2s <= 1,
//     titleOptionsSteps1_2s >= 3, tapSteps === 1, simTimeDelta === 0,
//     0 JS-Fehler, beide Shots vorhanden.
//   - K4 NACHHER (Abnahme): pauseOptionsSteps1_2s >= 3 (Repeat laeuft),
//     titleOptionsSteps1_2s >= 3 (unveraendert), tapSteps === 1,
//     simTimeDelta === 0 (Pause-Gate unveraendert), 0 JS-Fehler,
//     beide Shots vorhanden.
//   - Exit 1 nur bei --tag nachher und verletztem Gate.
//
// Aufruf: node scripts/m11-ui-pause-padrepeat-probe.mjs --tag vorher|nachher
// Belege: ~/games/.evidence/m11-ui-pause-padrepeat/<tag>/
// Abnahme-PNGs: shots/abnahme/m11-ui-pause-padrepeat-<tag>-{640x360,1280x720}.png
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const tag = (() => {
  const i = argv.indexOf("--tag");
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : "vorher";
})();
const EVIDENCE = join(homedir(), "games", ".evidence", "m11-ui-pause-padrepeat", tag);
const ABNAHME = "shots/abnahme";
mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(ABNAHME, { recursive: true });

const HOLD_MS = 1200;
const REPEAT_MIN_STEPS_1_2S = 3;

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const errors = [];

/** Frische Seite mit synthetischem Pad ab Init (Technik aus m11-ui-gamepad-menues). */
async function newPage(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (e) => errors.push(e.stack ?? String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => {
    window.__padButtons = [];
    window.__padAxes = [0, 0];
    navigator.getGamepads = () => [{
      connected: true,
      axes: window.__padAxes,
      buttons: Array.from({ length: 17 }, (_, i) => {
        const p = window.__padButtons[i] === true;
        return { pressed: p, value: p ? 1 : 0 };
      }),
    }];
  });
  return page;
}

const BTN = { confirm: 0, back: 1, start: 9, up: 12, down: 13, left: 14, right: 15 };

const setPad = (page, b) => page.evaluate((i) => {
  window.__padButtons = [];
  if (i >= 0) window.__padButtons[i] = true;
}, b);
const setAxes = (page, x, y) => page.evaluate(([ax, ay]) => { window.__padAxes = [ax, ay]; }, [x, y]);

/** Frame-Protokoll: Fokus-Werte von Pausen-Options- und Titel-Optionsmenue. */
const startRecorder = (page) => page.evaluate(() => {
  window.__rec = { frames: 0, events: [] };
  const snapshot = () => {
    const g = window.__game;
    const ui = g.scene.getScene("ui");
    const t = g.scene.getScene("title");
    const run = ui && ui.run ? ui.run : null;
    let simTime = -1;
    try { simTime = run ? Math.round(run.getHudState().time * 1000) / 1000 : -1; } catch { simTime = -1; }
    return {
      pauseOptions: ui && ui.options ? ui.options.selected : -1,
      pauseOptionsOpen: ui && ui.options ? ui.options.visible : false,
      pauseVisible: ui && ui.pauseGroup ? ui.pauseGroup.visible : false,
      pauseFocus: ui && ui.pauseFocus ? ui.pauseFocus.currentIndex : -1,
      titleOptions: t && t.options ? t.options.selected : -1,
      titleOptionsOpen: t && t.options ? t.options.visible : false,
      simTime,
    };
  };
  let last = JSON.stringify(snapshot());
  const loop = () => {
    window.__rec.frames += 1;
    const snap = snapshot();
    const key = JSON.stringify(snap);
    if (key !== last) {
      last = key;
      window.__rec.events.push({ frame: window.__rec.frames, t: performance.now(), ...snap });
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

const readRec = (page) => page.evaluate(() => ({ frames: window.__rec.frames, events: window.__rec.events }));

const press = async (page, b, holdMs = 60) => {
  await setPad(page, b);
  await page.waitForTimeout(holdMs);
  await setPad(page, -1);
  await page.waitForTimeout(160);
};

/** Zaehlt echte Wertwechsel eines Snapshot-Feldes (Recorder loggt nur Aenderungen). */
function countSteps(events, field, baseline) {
  let prev = baseline;
  const steps = [];
  for (const e of events) {
    if (typeof e[field] !== "number") continue;
    if (e[field] !== prev) { steps.push(e); prev = e[field]; }
  }
  return steps;
}

/** Titel + CharSelect per Tastatur (grosszuegige Timeouts: Parallel-Lanes-Last). */
async function enterRun(page) {
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 20000 });
  await waitForScene(page, "title", 30000);
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await waitForScene(page, "charselect", 20000);
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await waitForScene(page, "run", 20000);
}

/** Titel + CharSelect per Tastatur, dann Pad-Start -> Pause, Fokus OPTIONEN, A. */
async function openPauseOptions(page) {
  await enterRun(page);
  await page.waitForTimeout(600);
  await press(page, BTN.start, 100);
  await page.waitForFunction(() => {
    const ui = window.__game.scene.getScene("ui");
    return ui && ui.pauseGroup && ui.pauseGroup.visible === true;
  }, { timeout: 4000 });
  await page.waitForTimeout(200);
  // Pausen-Fokus 0 (FORTSETZEN) -> 1 (OPTIONEN)
  for (let i = 0; i < 3; i++) {
    const focus = await page.evaluate(() => window.__game.scene.getScene("ui").pauseFocus.currentIndex);
    if (focus === 1) break;
    await press(page, BTN.down, 60);
  }
  await press(page, BTN.confirm, 60);
  await page.waitForFunction(() => {
    const ui = window.__game.scene.getScene("ui");
    return ui && ui.options && ui.options.visible === true;
  }, { timeout: 4000 });
  await page.waitForTimeout(250);
}

/** Kernmessung Pausen-Optionsmenue: 1,2 s Stick, Tap, Sim-Freeze. */
async function probePauseOptions(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await openPauseOptions(page);
  out.pauseOptionsSelectedAtOpen = await page.evaluate(
    () => window.__game.scene.getScene("ui").options.selected,
  );
  out.pauseFocusAtOpen = await page.evaluate(
    () => window.__game.scene.getScene("ui").pauseFocus.currentIndex,
  );
  out.pauseVisibleWhileOptions = await page.evaluate(
    () => window.__game.scene.getScene("ui").pauseGroup.visible,
  );
  await startRecorder(page);
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.__rec.events = []; });

  // 1,2 s Stick nach unten halten (Repeat-Beleg)
  const baseline = out.pauseOptionsSelectedAtOpen;
  await setAxes(page, 0, 1);
  await page.waitForTimeout(HOLD_MS);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(250);
  let rec = await readRec(page);
  const holdSteps = countSteps(rec.events, "pauseOptions", baseline);
  out.pauseOptionsSteps1_2s = holdSteps.length;
  out.pauseOptionsStepsMs = holdSteps.map((e) => Math.round(e.t));

  // Sim-Freeze waehrend offenem Pausen-Optionsmenue (Pause-Gate)
  const simBefore = await page.evaluate(
    () => window.__game.scene.getScene("ui").run.getHudState().time,
  );
  await page.waitForTimeout(400);
  const simAfter = await page.evaluate(
    () => window.__game.scene.getScene("ui").run.getHudState().time,
  );
  out.simTimeBefore = Math.round(simBefore * 1000) / 1000;
  out.simTimeAfter = Math.round(simAfter * 1000) / 1000;
  out.simTimeDelta = Math.round((simAfter - simBefore) * 1000) / 1000;

  // Einzel-Tap = genau 1 Zeilenwechsel (kein Doppel-Sprung)
  const tapBaseline = await page.evaluate(
    () => window.__game.scene.getScene("ui").options.selected,
  );
  await page.evaluate(() => { window.__rec.events = []; });
  await press(page, BTN.down, 60);
  rec = await readRec(page);
  out.pauseOptionsTapSteps = countSteps(rec.events, "pauseOptions", tapBaseline).length;
  return page;
}

/** Kontrolle Titel-Optionen: gleicher 1,2-s-Stick (Repeat dort bereits gemergt). */
async function probeTitleOptions(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 20000 });
  await waitForScene(page, "title", 30000);
  await page.waitForTimeout(500);
  await startRecorder(page);
  await press(page, BTN.right); // START -> OPTIONEN
  await press(page, BTN.confirm); // Optionen oeffnen
  await page.waitForTimeout(300);
  out.titleOptionsSelectedAtOpen = await page.evaluate(
    () => window.__game.scene.getScene("title").options.selected,
  );
  const baseline = out.titleOptionsSelectedAtOpen;
  await page.evaluate(() => { window.__rec.events = []; });
  await setAxes(page, 0, 1);
  await page.waitForTimeout(HOLD_MS);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(250);
  const rec = await readRec(page);
  out.titleOptionsSteps1_2s = countSteps(rec.events, "titleOptions", baseline).length;
  return page;
}

/** Screenshot im offenen Pausen-Optionsmenue in einem Viewport. */
async function shotPauseOptions(width, height, suffix) {
  const page = await newPage(width, height);
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await openPauseOptions(page);
  const path = join(EVIDENCE, `pause-options-${suffix}.png`);
  await page.screenshot({ path });
  await page.close();
  return path;
}

const out = { lane: "m11-ui-pause-padrepeat", tag, at: new Date().toISOString(), gates: {} };
let passed = false;
try {
  const p1 = await newPage(640, 360);
  await probePauseOptions(p1, out);
  await p1.close();
  const p2 = await newPage(640, 360);
  await probeTitleOptions(p2, out);
  await p2.close();

  const s640 = await shotPauseOptions(640, 360, "640x360");
  const s1280 = await shotPauseOptions(1280, 720, "1280x720");
  out.shots = [s640, s1280];

  out.gates = {
    // VORHER dokumentiert den Ist-Stand (1 Wechsel), NACHHER fordert Repeat.
    pauseRepeat: tag === "nachher"
      ? out.pauseOptionsSteps1_2s >= REPEAT_MIN_STEPS_1_2S
      : out.pauseOptionsSteps1_2s <= 1,
    titleRepeatUnchanged: out.titleOptionsSteps1_2s >= REPEAT_MIN_STEPS_1_2S,
    tapSingle: out.pauseOptionsTapSteps === 1,
    pauseGate: out.simTimeDelta === 0,
    pauseOverlayVisible: out.pauseVisibleWhileOptions === true,
    noJsErrors: errors.length === 0,
  };
  passed = Object.values(out.gates).every(Boolean);

  copyFileSync(s640, join(ABNAHME, `m11-ui-pause-padrepeat-${tag}-640x360.png`));
  copyFileSync(s1280, join(ABNAHME, `m11-ui-pause-padrepeat-${tag}-1280x720.png`));
} catch (err) {
  errors.push(String(err));
  console.error(err);
} finally {
  out.jsErrors = errors;
  out.passed = passed && errors.length === 0;
  writeFileSync(join(EVIDENCE, `probe-${tag}.json`), JSON.stringify(out, null, 2));
  await browser.close();
  server.stop();
  console.log(JSON.stringify(out, null, 2));
  console.log(`\nm11-ui-pause-padrepeat probe (${tag}): ${out.passed ? "PASS" : "FAIL"}`);
  process.exit(tag === "nachher" && !out.passed ? 1 : 0);
}
