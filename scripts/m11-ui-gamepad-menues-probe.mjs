#!/usr/bin/env node
// Lane m11-ui-gamepad-menues K1/K4: Probe fuer Gamepad-Bedienung der Menues
// (Titel, Credits, Optionen). Synthetisches Pad ueber gemocktes
// navigator.getGamepads (Technik wie scripts/m10-gamepad-nav-scenes.mjs).
//
// Messung je Szene:
//   - Fokus-Reaktion auf D-Pad-Press: Frames bis zum Fokuswechsel (rAF-Zaehler)
//   - 2 s gehaltener Stick: Schritte + Doppel-Trigger (Fokuswechsel < 45 ms
//     auseinander = Doppel; Repeat-Schritte (~100 ms) zaehlen nicht)
//   - A/B-Aktionen (Titel A -> CharSelect, Credits A/B -> Titel,
//     Optionen A aendert Wert / B schliesst)
//   - JS-Fehler
//
// Aufruf: node scripts/m11-ui-gamepad-menues-probe.mjs --tag vorher|nachher
// Belege: ~/games/.evidence/m11-ui-gamepad-menues/<tag>/
// Abnahme-PNGs: shots/abnahme/m11-ui-gamepad-menues-<tag>-{640x360,1280x720}.png
// Gates (K4, VOR der Messung festgelegt): Fokus <= 2 Frames, 0 Doppel-Trigger,
// >= 8 Schritte in 2 s gehaltenem Stick (Repeat aktiv), A/B wirken, 0 JS-Fehler.
// Exit 1 nur bei --tag nachher und verletztem Gate.
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const tag = (() => {
  const i = argv.indexOf("--tag");
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : "vorher";
})();
const EVIDENCE = join(homedir(), "games", ".evidence", "m11-ui-gamepad-menues", tag);
const ABNAHME = "shots/abnahme";
mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(ABNAHME, { recursive: true });

const DOUBLE_TRIGGER_MS = 45;
const REPEAT_MIN_STEPS_2S = 8;

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const errors = [];

/** Frische Seite (eigene Szene/State) mit synthetischem Pad ab Init. */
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
    if (localStorage.getItem("m11-gp-seeded") !== "1") {
      localStorage.setItem("m11-gp-seeded", "1");
      localStorage.removeItem("lanternfall-options-v1");
    }
  });
  return page;
}

const BTN = { confirm: 0, back: 1, start: 9, up: 12, down: 13, left: 14, right: 15 };

const setPad = (page, b) => page.evaluate((i) => {
  window.__padButtons = [];
  if (i >= 0) window.__padButtons[i] = true;
}, b);
const setAxes = (page, x, y) => page.evaluate(([ax, ay]) => { window.__padAxes = [ax, ay]; }, [x, y]);

/** Frame-Protokoll: zaehlt rAF-Frames und protokolliert Zustandswechsel. */
const startRecorder = (page) => page.evaluate(() => {
  window.__rec = { frames: 0, events: [] };
  window.__padSetFrame = 0;
  const snapshot = () => {
    const g = window.__game;
    const active = g.scene.getScenes(true).map((s) => s.scene.key).join(",");
    const t = g.scene.getScene("title");
    const c = g.scene.getScene("credits");
    return {
      scene: active,
      titleFocus: t && t.focus ? t.focus.currentIndex : -1,
      titleStarted: t ? t.started === true : false,
      optionsOpen: t && t.options ? t.options.visible : false,
      optionsSelected: t && t.options ? t.options.selected : -1,
      creditsFocus: c && c.scene.isActive() && c.focus ? c.focus.currentIndex : -1,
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

const markSet = (page) => page.evaluate(() => { window.__padSetFrame = window.__rec.frames; });
const readRec = (page) => page.evaluate(() => ({ frames: window.__rec.frames, events: window.__rec.events }));

/** Frames vom Pad-Setzen bis zum ersten passenden Zustandswechsel. */
const framesToEvent = (page, predicateSrc) => page.evaluate((src) => {
  const pred = new Function("e", `return ${src};`);
  const ev = window.__rec.events.find((e) => e.frame > window.__padSetFrame && pred(e));
  if (!ev) return -1;
  return ev.frame - window.__padSetFrame;
}, predicateSrc);

const press = async (page, b, holdMs = 60) => {
  await markSet(page);
  await setPad(page, b);
  await page.waitForTimeout(holdMs);
  await setPad(page, -1);
  await page.waitForTimeout(160);
};

const waitScene = (page, scene) => page.waitForFunction(
  (s) => window.__lf && window.__lf.state().scene === s, scene, { timeout: 5000 },
);

/** Titel: D-Pad-Latenz, 2-s-Stick-Repeat, A -> CharSelect. */
async function probeTitle(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 8000 });
  await waitForScene(page, "title");
  await page.waitForTimeout(400);
  await startRecorder(page);

  // 1. D-Pad rechts: Frame-Latenz bis Fokus 0 -> 1
  await press(page, BTN.right);
  out.titleFocusLatencyFrames = await framesToEvent(page, "e.titleFocus === 1");

  // 2. 2 s gehaltener Stick rechts: Schritte + Doppel-Trigger
  await setPad(page, -1);
  await page.evaluate(() => { window.__rec.events = []; });
  await markSet(page);
  await setAxes(page, 1, 0);
  await page.waitForTimeout(2000);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(200);
  const rec = await readRec(page);
  const focusEvents = rec.events.filter((e) => e.titleFocus >= 0);
  out.titleStickSteps2s = focusEvents.length;
  let doubles = 0;
  let minGap = Infinity;
  for (let i = 1; i < focusEvents.length; i++) {
    const gap = focusEvents[i].t - focusEvents[i - 1].t;
    minGap = Math.min(minGap, gap);
    if (gap < DOUBLE_TRIGGER_MS) doubles += 1;
  }
  out.titleStickDoubleTriggers = doubles;
  out.titleStickMinGapMs = Number.isFinite(minGap) ? Math.round(minGap * 10) / 10 : null;

  // 3. A auf START -> CharSelect (Fokus deterministisch auf 0 setzen)
  await setPad(page, -1);
  for (let i = 0; i < 8; i++) {
    const sel = await page.evaluate(() => window.__game.scene.getScene("title").focus.currentIndex);
    if (sel === 0) break;
    await press(page, BTN.left, 40);
  }
  out.titleFocusForConfirm = await page.evaluate(
    () => window.__game.scene.getScene("title").focus.currentIndex,
  );
  await markSet(page);
  await setPad(page, BTN.confirm);
  await page.waitForTimeout(80);
  await setPad(page, -1);
  try {
    await waitScene(page, "charselect");
    out.titleConfirm = "charselect";
  } catch {
    out.titleConfirm = "none";
  }
  out.titleConfirmFrames = await framesToEvent(page, "e.titleStarted === true");
  return page;
}

/** Credits: per Pad oeffnen, A zurueck, erneut oeffnen, B zurueck. */
async function probeCredits(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 8000 });
  await waitForScene(page, "title");
  await page.waitForTimeout(400);
  await startRecorder(page);

  // Titel: 2x rechts -> CREDITS (Index 2), A oeffnet
  await press(page, BTN.right);
  await press(page, BTN.right);
  await press(page, BTN.confirm);
  try {
    await waitScene(page, "credits");
    out.creditsOpen = "ok";
  } catch {
    out.creditsOpen = "none";
  }
  await page.waitForTimeout(300);
  out.creditsFocus = (await readRec(page)).events.at(-1)?.creditsFocus ?? -1;

  // A auf ZURUECK -> Titel
  await startRecorder(page);
  await markSet(page);
  await setPad(page, BTN.confirm);
  await page.waitForTimeout(80);
  await setPad(page, -1);
  try {
    await waitScene(page, "title");
    out.creditsConfirm = "title";
  } catch {
    out.creditsConfirm = "none";
  }
  out.creditsConfirmFrames = await framesToEvent(page, "e.scene === 'title'");

  // Erneut oeffnen (2x rechts, A), dann B -> Titel
  await page.waitForTimeout(350);
  await press(page, BTN.right);
  await press(page, BTN.right);
  await press(page, BTN.confirm);
  try {
    await waitScene(page, "credits");
    out.creditsReopen = "ok";
  } catch {
    out.creditsReopen = "none";
  }
  await page.waitForTimeout(300);
  await startRecorder(page);
  await markSet(page);
  await setPad(page, BTN.back);
  await page.waitForTimeout(80);
  await setPad(page, -1);
  try {
    await waitScene(page, "title");
    out.creditsBack = "title";
  } catch {
    out.creditsBack = "none";
  }
  out.creditsBackFrames = await framesToEvent(page, "e.scene === 'title'");
  return page;
}

/** Optionen: per Pad oeffnen, down-Repeat, A aendert Wert, B schliesst. */
async function probeOptions(page, out) {
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 8000 });
  await waitForScene(page, "title");
  await page.waitForTimeout(400);
  await startRecorder(page);

  // Titel: rechts -> OPTIONEN, A oeffnet
  await press(page, BTN.right);
  await press(page, BTN.confirm);
  await page.waitForTimeout(250);
  out.optionsOpen = (await readRec(page)).events.at(-1)?.optionsOpen ?? false;

  // D-Pad down: Fokus-Zeile 0 -> 1, Frames
  await markSet(page);
  await setPad(page, BTN.down);
  await page.waitForTimeout(60);
  await setPad(page, -1);
  await page.waitForTimeout(160);
  out.optionsDownLatencyFrames = await framesToEvent(page, "e.optionsSelected === 1");

  // 2 s Stick down halten: Zeilen-Schritte + Doppel-Trigger
  await page.evaluate(() => { window.__rec.events = []; });
  await markSet(page);
  await setAxes(page, 0, 1);
  await page.waitForTimeout(2000);
  await setAxes(page, 0, 0);
  await page.waitForTimeout(200);
  const rec = await readRec(page);
  const rowEvents = rec.events.filter((e) => e.optionsSelected >= 0);
  out.optionsStickSteps2s = rowEvents.length;
  let doubles = 0;
  let minGap = Infinity;
  for (let i = 1; i < rowEvents.length; i++) {
    const gap = rowEvents[i].t - rowEvents[i - 1].t;
    minGap = Math.min(minGap, gap);
    if (gap < DOUBLE_TRIGGER_MS) doubles += 1;
  }
  out.optionsStickDoubleTriggers = doubles;
  out.optionsStickMinGapMs = Number.isFinite(minGap) ? Math.round(minGap * 10) / 10 : null;

  // A: Musik-Wert vor/nach (Fokus auf Zeile 0 setzen: up wiederholt bis 0)
  await page.evaluate(() => { window.__rec.events = []; });
  await setAxes(page, 0, 0);
  await page.waitForTimeout(200);
  for (let i = 0; i < 12; i++) {
    const sel = await page.evaluate(() => window.__game.scene.getScene("title").options.selected);
    if (sel === 0) break;
    await press(page, BTN.up, 40);
  }
  await page.waitForTimeout(150);
  const musicBefore = await page.evaluate(() => window.__lf.options().music);
  await press(page, BTN.confirm, 60);
  await page.waitForTimeout(200);
  const musicAfter = await page.evaluate(() => window.__lf.options().music);
  out.optionsConfirmChangesValue = musicAfter > musicBefore;
  out.optionsMusic = { before: musicBefore, after: musicAfter };

  // B schliesst das Overlay
  await markSet(page);
  await setPad(page, BTN.back);
  await page.waitForTimeout(60);
  await setPad(page, -1);
  try {
    await page.waitForFunction(() => {
      const t = window.__game.scene.getScene("title");
      return t && t.options && t.options.visible === false;
    }, { timeout: 3000 });
    out.optionsBackCloses = true;
  } catch {
    out.optionsBackCloses = false;
  }
  return page;
}

/** Fokus-Ring-Screenshots (Titel auf OPTIONEN, Optionen offen) in beiden Formaten. */
async function shotsAt(width, height, suffix) {
  const page = await newPage(width, height);
  await page.goto(`http://127.0.0.1:${server.port}/?seed=7`);
  await page.waitForFunction(() => Boolean(window.__lf), { timeout: 8000 });
  await waitForScene(page, "title");
  await page.waitForTimeout(500);
  await startRecorder(page);
  await press(page, BTN.right); // START -> OPTIONEN
  await page.waitForTimeout(300);
  const titlePath = join(EVIDENCE, `title-fokus-${suffix}.png`);
  await page.screenshot({ path: titlePath });
  await press(page, BTN.confirm); // Optionen oeffnen
  await page.waitForTimeout(400);
  const optionsPath = join(EVIDENCE, `options-fokus-${suffix}.png`);
  await page.screenshot({ path: optionsPath });
  await page.close();
  return { titlePath, optionsPath };
}

const out = { lane: "m11-ui-gamepad-menues", tag, viewport: "640x360", at: new Date().toISOString(), gates: {} };
let passed = false;
try {
  const p1 = await newPage(640, 360);
  await probeTitle(p1, out);
  await p1.close();
  const p2 = await newPage(640, 360);
  await probeCredits(p2, out);
  await p2.close();
  const p3 = await newPage(640, 360);
  await probeOptions(p3, out);
  await p3.close();

  const s640 = await shotsAt(640, 360, "640x360");
  const s1280 = await shotsAt(1280, 720, "1280x720");
  out.shots = [s640.titlePath, s640.optionsPath, s1280.titlePath, s1280.optionsPath];

  out.gates = {
    titleLatency: out.titleFocusLatencyFrames >= 0 && out.titleFocusLatencyFrames <= 2,
    optionsLatency: out.optionsDownLatencyFrames >= 0 && out.optionsDownLatencyFrames <= 2,
    titleRepeat: out.titleStickSteps2s >= REPEAT_MIN_STEPS_2S,
    optionsRepeat: out.optionsStickSteps2s >= REPEAT_MIN_STEPS_2S,
    noDoubleTriggers: out.titleStickDoubleTriggers === 0 && out.optionsStickDoubleTriggers === 0,
    titleConfirm: out.titleConfirm === "charselect",
    creditsAB: out.creditsConfirm === "title" && out.creditsBack === "title",
    optionsBack: out.optionsBackCloses === true,
    optionsConfirm: out.optionsConfirmChangesValue === true,
    noJsErrors: errors.length === 0,
  };
  passed = Object.values(out.gates).every(Boolean);

  // Abnahme-PNGs (nur diese gehoeren in git).
  copyFileSync(s640.titlePath, join(ABNAHME, `m11-ui-gamepad-menues-${tag}-640x360.png`));
  copyFileSync(s1280.titlePath, join(ABNAHME, `m11-ui-gamepad-menues-${tag}-1280x720.png`));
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
  console.log(`\nm11-ui-gamepad-menues probe (${tag}): ${out.passed ? "PASS" : "FAIL"}`);
  process.exit(tag === "nachher" && !out.passed ? 1 : 0);
}
