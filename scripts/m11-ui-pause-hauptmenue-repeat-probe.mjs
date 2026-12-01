#!/usr/bin/env node
// Lane m11-ui-pause-hauptmenue-repeat K3: Probe fuer den Repeat-Takt im
// PAUSEN-HAUPTMENUE (FORTSETZEN/OPTIONEN/AUFGABE, src/scenes/UI.ts handlePad).
//
// Befund (docs/lanes/m11-ui-pause-padrepeat.md, "Offene Punkte / Grenzen"):
// das Pausen-Hauptmenue tickt seine Repeat-Kanaele mit der PRESS-FLANKE
// (a[dir] aus InputState.update) statt mit dem GEHALTENEN Zustand
// (readGamepadMoveActions) und synct beim Overlay-Close nicht -> gehaltener
// Stick wiederholt nicht, nach Options-Close bleibt es bis zum Loslassen still.
//
// Messung (je frischer Lauf, deterministische Pad-Sequenzen):
//   1. HOLD   : Pause offen, Fokus FORTSETZEN, Stick 1,2 s nach unten halten
//               -> Anzahl Fokus-Wechsel im Pausen-Hauptmenue.
//   2. TAP    : 60-ms-Stick-Tap -> genau 1 Wechsel (kein Doppel-Sprung).
//   3. RELEASE: nach dem Loslassen 500 ms warten -> 0 weitere Wechsel
//               (Loslassen setzt zurueck); danach neuer Press = sofort 1 Wechsel.
//   4. CONFIRM: Fokus OPTIONEN, EIN A-Tap -> Options-Overlay oeffnet genau 1x
//               (eine Aktion pro Loslass-Zyklus, kein Doppel-Trigger).
//   5. RETURN : Options offen, Stick gehalten, B schliesst das Overlay WAEHREND
//               der Stick gehalten bleibt -> Wechsel im Hauptmenue in 1,2 s,
//               erster Wechsel >= 50 ms nach Close (= Flanke konsumiert, kein
//               Sofort-Schritt), Overlay bleibt zu.
//   6. 0 JS-Fehler, Sim-Zeit waehrend Pause unveraendert (Pause-Gate).
//
// Grenzen (VOR der Messung festgelegt, nicht nachjustiert):
//   VORHER (Ist-Stand dokumentieren): holdSteps <= 1, tapSteps === 1,
//     releaseExtraSteps === 0, returnSteps === 0 (still bis Loslassen),
//     confirmOpens === 1, simTimeDelta === 0, 0 JS-Fehler.
//   NACHHER (Abnahme): holdSteps >= 8, tapSteps === 1, releaseExtraSteps === 0,
//     returnSteps >= 8, returnFirstStepMs in [50, 600], overlay bleibt zu,
//     confirmOpens === 1, simTimeDelta === 0, 0 JS-Fehler.
//   Exit 1 nur bei --tag nachher und verletztem Gate.
//
// Aufruf: node scripts/m11-ui-pause-hauptmenue-repeat-probe.mjs --tag vorher|nachher
// Belege: ~/games/.evidence/m11-ui-pause-hauptmenue-repeat/<tag>/
// Shots:  shots/abnahme/m11-ui-pause-hauptmenue-repeat-<tag>-{640x360,1280x720}.png
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const tag = (() => {
  const i = argv.indexOf("--tag");
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : "vorher";
})();
const EVIDENCE = join(homedir(), "games", ".evidence", "m11-ui-pause-hauptmenue-repeat", tag);
const ABNAHME = "shots/abnahme";
mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(ABNAHME, { recursive: true });

const HOLD_MS = 1200;
const REPEAT_MIN_STEPS_1_2S = 8;

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const errors = [];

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

const startRecorder = (page) => page.evaluate(() => {
  window.__rec = { frames: 0, events: [] };
  const snapshot = () => {
    const g = window.__game;
    const ui = g.scene.getScene("ui");
    const run = ui && ui.run ? ui.run : null;
    let simTime = -1;
    try { simTime = run ? Math.round(run.getHudState().time * 1000) / 1000 : -1; } catch { simTime = -1; }
    return {
      pauseFocus: ui && ui.pauseFocus ? ui.pauseFocus.currentIndex : -1,
      optionsOpen: ui && ui.options ? ui.options.visible : false,
      pauseVisible: ui && ui.pauseGroup ? ui.pauseGroup.visible : false,
      paused: run ? run.getHudState().paused : false,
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
const clearRec = (page) => page.evaluate(() => { window.__rec.events = []; });
const nowMs = (page) => page.evaluate(() => performance.now());

/**
 * Zaehlt echte WECHSEL eines Snapshot-Feldes gegen eine Baseline. Der Recorder
 * loggt nur Frames, in denen sich IRGENDEIN Feld aendert — deshalb wird der
 * Feldwert gegen den letzten bekannten Wert geprueft (kein Doppel-Zaehlen).
 */
function countFieldChanges(events, field, baseline, sinceT = -1) {
  const out = [];
  let prev = baseline;
  for (const e of events) {
    const v = e[field];
    if (typeof v !== "number" && typeof v !== "boolean") continue;
    if (v !== prev && e.t > sinceT) out.push(e);
    prev = v;
  }
  return out;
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

const press = async (page, b, holdMs = 60, settle = 160) => {
  await setPad(page, b);
  await page.waitForTimeout(holdMs);
  await setPad(page, -1);
  await page.waitForTimeout(settle);
};

async function openPause(page) {
  await enterRun(page);
  await page.waitForTimeout(600);
  await press(page, BTN.start, 100);
  await page.waitForFunction(() => {
    const ui = window.__game.scene.getScene("ui");
    return ui && ui.pauseGroup && ui.pauseGroup.visible === true;
  }, { timeout: 5000 });
  await page.waitForTimeout(250);
}

const focusIndex = (page) => page.evaluate(() => window.__game.scene.getScene("ui").pauseFocus.currentIndex);
const setFocus = (page, i) => page.evaluate((idx) => window.__game.scene.getScene("ui").pauseFocus.setIndex(idx), i);
const optionsOpen = (page) => page.evaluate(() => window.__game.scene.getScene("ui").options.visible);

async function probeMain(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await openPause(page);
  out.pauseVisible = await page.evaluate(() => window.__game.scene.getScene("ui").pauseGroup.visible);
  out.focusAtOpen = await focusIndex(page);
  await startRecorder(page);
  await page.waitForTimeout(200);

  // 1. HOLD 1,2 s
  await clearRec(page);
  const holdBase = await focusIndex(page);
  await setAxes(page, 0, 1);
  await page.waitForTimeout(HOLD_MS);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(250);
  let rec = await readRec(page);
  let steps = countFieldChanges(rec.events, "pauseFocus", holdBase);
  out.holdBase = holdBase;
  out.holdSteps1_2s = steps.length;
  out.holdStepMs = steps.map((e) => Math.round(e.t));

  // 2. RELEASE: 500 ms nach dem Loslassen keine weiteren Wechsel
  const focusAfterRelease = await focusIndex(page);
  await page.waitForTimeout(500);
  const focusAfterWait = await focusIndex(page);
  out.releaseExtraSteps = focusAfterWait === focusAfterRelease ? 0 : 1;
  out.focusAfterRelease = focusAfterRelease;

  // 3. TAP 60 ms = genau 1 Wechsel; danach neuer Press = sofort wieder 1
  await clearRec(page);
  const tapBase = await focusIndex(page);
  await press(page, BTN.down, 60, 100);
  rec = await readRec(page);
  steps = countFieldChanges(rec.events, "pauseFocus", tapBase);
  out.tapSteps = steps.length;
  out.tapBase = tapBase;
  await page.waitForTimeout(400);
  const repressBase = await focusIndex(page);
  await clearRec(page);
  await press(page, BTN.down, 60, 100);
  rec = await readRec(page);
  out.repressSteps = countFieldChanges(rec.events, "pauseFocus", repressBase).length;
  out.repressBase = repressBase;

  // 4. CONFIRM: ein A-Tap oeffnet OPTIONEN genau 1x
  await setFocus(page, 1);
  await page.waitForTimeout(100);
  await clearRec(page);
  await press(page, BTN.confirm, 60, 250);
  rec = await readRec(page);
  out.confirmOpens = countFieldChanges(rec.events, "optionsOpen", false).filter((e) => e.optionsOpen === true).length;
  out.optionsOpenAfterConfirm = await optionsOpen(page);

  // 5. RETURN: Options offen + Stick gehalten -> B schliesst Overlay, Stick bleibt
  if (!out.optionsOpenAfterConfirm) {
    // Options ggf. erneut oeffnen (A auf OPTIONEN)
    await press(page, BTN.confirm, 60, 250);
  }
  await page.waitForTimeout(150);
  await setAxes(page, 0, 1); // Stick gehalten, waehrend das Overlay offen ist
  await page.waitForTimeout(500);
  await clearRec(page);
  const tBeforeClose = await nowMs(page);
  await setPad(page, BTN.back);
  await page.waitForTimeout(80);
  await setPad(page, -1);
  const tClose = await nowMs(page);
  const focusAtClose = await focusIndex(page);
  await page.waitForTimeout(HOLD_MS);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(250);
  rec = await readRec(page);
  const retSteps = countFieldChanges(rec.events, "pauseFocus", focusAtClose, tClose);
  out.returnSteps1_2s = retSteps.length;
  out.returnFirstStepMs = retSteps.length > 0 ? Math.round(retSteps[0].t - tClose) : null;
  out.returnStepMs = retSteps.map((e) => Math.round(e.t - tClose));
  out.overlayStaysClosed = !(await optionsOpen(page));
  out.tCloseMinusBefore = Math.round(tClose - tBeforeClose);

  // 6. Pause-Gate: Sim-Zeit steht still
  const simBefore = await page.evaluate(() => window.__game.scene.getScene("ui").run.getHudState().time);
  await page.waitForTimeout(400);
  const simAfter = await page.evaluate(() => window.__game.scene.getScene("ui").run.getHudState().time);
  out.simTimeDelta = Math.round((simAfter - simBefore) * 1000) / 1000;
  return page;
}

/** Sicht-Shot: Pausen-Hauptmenue mit markiertem Eintrag nach 2 Wiederholungen. */
async function shot(width, height, suffix) {
  const page = await newPage(width, height);
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await openPause(page);
  // Zwei Repeat-Schritte mit gehaltenem Stick abwarten (Markierung wandert).
  await setAxes(page, 0, 1);
  await page.waitForTimeout(HOLD_MS);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(150);
  const path = join(EVIDENCE, `pause-hauptmenue-${suffix}.png`);
  await page.screenshot({ path });
  await page.close();
  return path;
}

/** Sicht-Shot: Rueckkehr aus dem Options-Overlay mit gehaltenem Stick. */
async function shotReturn(width, height, suffix) {
  const page = await newPage(width, height);
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await openPause(page);
  await setFocus(page, 1);
  await page.waitForTimeout(100);
  await press(page, BTN.confirm, 60, 250);
  await setAxes(page, 0, 1);
  await page.waitForTimeout(500);
  await setPad(page, BTN.back);
  await page.waitForTimeout(80);
  await setPad(page, -1);
  await page.waitForTimeout(700);
  const path = join(EVIDENCE, `pause-rueckkehr-${suffix}.png`);
  await page.screenshot({ path });
  await page.close();
  return path;
}

const out = { lane: "m11-ui-pause-hauptmenue-repeat", tag, at: new Date().toISOString(), gates: {} };
let passed = false;
let p1;
try {
  p1 = await newPage(640, 360);
  await probeMain(p1, out);
  await p1.close();

  const s640 = await shot(640, 360, "640x360");
  const s1280 = await shotReturn(1280, 720, "1280x720");
  out.shots = [s640, s1280];

  out.gates = tag === "nachher"
    ? {
      holdRepeat: out.holdSteps1_2s >= REPEAT_MIN_STEPS_1_2S,
      tapSingle: out.tapSteps === 1,
      releaseResets: out.releaseExtraSteps === 0,
      repressFires: out.repressSteps === 1,
      confirmSingle: out.confirmOpens === 1,
      returnNotSilent: out.returnSteps1_2s >= REPEAT_MIN_STEPS_1_2S,
      returnNoInstantDouble: out.returnFirstStepMs !== null
        && out.returnFirstStepMs >= 50 && out.returnFirstStepMs <= 600,
      overlayStaysClosed: out.overlayStaysClosed === true,
      pauseGate: out.simTimeDelta === 0,
      noJsErrors: errors.length === 0,
    }
    : {
      holdFlankOnly: out.holdSteps1_2s <= 1,
      tapSingle: out.tapSteps === 1,
      releaseResets: out.releaseExtraSteps === 0,
      confirmSingle: out.confirmOpens === 1,
      returnSilent: out.returnSteps1_2s === 0,
      pauseGate: out.simTimeDelta === 0,
      noJsErrors: errors.length === 0,
    };
  passed = Object.values(out.gates).every(Boolean);

  copyFileSync(s640, join(ABNAHME, `m11-ui-pause-hauptmenue-repeat-${tag}-640x360.png`));
  copyFileSync(s1280, join(ABNAHME, `m11-ui-pause-hauptmenue-repeat-${tag}-1280x720.png`));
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
  console.log(`\nm11-ui-pause-hauptmenue-repeat probe (${tag}): ${out.passed ? "PASS" : "FAIL"}`);
  process.exit(tag === "nachher" && !out.passed ? 1 : 0);
}
