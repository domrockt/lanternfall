#!/usr/bin/env node
/**
 * m11-levelup-wahl-echt-probe.mjs — Lane m11-render3d-levelup-wahl-echt (K0/K5).
 *
 * Belegt am ECHTEN HD-2D-Entry (dist/render3d, ?sim=bind, Spielermodus), ob die
 * Level-up-WAHL den Build bestimmt:
 *  - drei Level-Ups, je ein ANDERES Angebot (Index 0 / 1 / 2)
 *  - mindestens einmal per Tastatur, mindestens einmal per MAUS-Klick auf die
 *    Kartenmitte (echter pointerdown auf das Canvas)
 *  - Build-Signatur (Waffen/Passives mit Level) VOR Grant, bei offenem Panel und
 *    NACH der Wahl → angewendet == gewaehlt
 *  - Tick-Delta waehrend offenem Panel (v1-Vertrag: Welt steht = 0) und Tick
 *    laeuft nach der Wahl weiter
 *  - 0 JS-Fehler, Renderer-String (SwiftShader/llvmpipe = ungueltig)
 *
 * Aufruf: node scripts/m11-levelup-wahl-echt-probe.mjs before|after
 * Laeuft OHNE flock (Screenshot-/Messlauf, kein Echtzeit-FPS-Gate).
 * Belege: ~/games/.evidence/m11-render3d-levelup-wahl-echt/<tag>.json (+ PNG)
 * Abnahme: shots/abnahme/m11-levelup-wahl-echt-*.png (explizit git-adden)
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const TAG = process.argv[2] === "after" ? "after" : "before";
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-levelup-wahl-echt");
const SHOTS = resolve("shots/abnahme");
/** Panel-Fenster laut Feed (hud.ts LEVELUP_PANEL_TIMEOUT_S) — Probe-Grenze davor. */
const PANEL_TIMEOUT_MS = 20000;
const WAIT_OPEN_MS = 6000;
const TICK_SAMPLE_MS = 600;
const RESUME_SAMPLE_MS = 700;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-levelup-wahl-echt-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  levels: [],
  gates: {},
  pass: false,
};

const port = 6500 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

function upscaleNearest(src, dst, factor) {
  // ImageMagick (point = nearest, nie verzerrt) — PIL fehlt im Container.
  execFileSync("convert", [src, "-filter", "point", "-resize", `${factor * 100}%`, dst]);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sig = (b) => [
  ...b.weapons.map((w) => `w:${w.id}:${w.level}`),
  ...b.passives.map((p) => `p:${p.id}:${p.level}`),
].join("|");

/** In-Page: Panel-Zustand + Build + Tick + Kartenmitte in Client-Koordinaten. */
const SNAPSHOT_FN = `() => {
  const lf = window.__lf3d;
  const f = lf.levelup.fields();
  const vm = lf.hud.levelup();
  const cs = Array.from(document.querySelectorAll("canvas"));
  const overlay = cs[cs.length - 1];
  const rect = overlay.getBoundingClientRect();
  const sx = rect.width / overlay.width;
  const sy = rect.height / overlay.height;
  // K3c: Panel-Rechtecke sind CONTENT-Pixel (k-fach hochgerastert) — die
  // Kartenmitte muss mit k in Backing- und dann in Client-Pixel.
  const k = Math.max(1, Math.min(Math.floor(overlay.width / 1280), Math.floor(overlay.height / 720)));
  return {
    open: lf.levelup.open(),
    tick: lf.simSource.tick ? lf.simSource.tick() : null,
    build: lf.levelup.build(),
    level: f ? f.level : null,
    offers: f ? f.offers.map((o) => ({ kind: o.kind, id: o.id, level: o.level, isNew: !!o.isNew, name: o.name })) : null,
    cards: vm ? vm.cards.map((c) => ({
      index: c.index,
      name: c.name.text,
      levelText: c.level.text,
      // Kartenmitte in Content-Pixeln -> Client-Koordinaten der Overlay-Canvas
      cx: rect.left + (c.card.x + c.card.w / 2) * k * sx,
      cy: rect.top + (c.card.y + c.card.h / 2) * k * sy,
    })) : null,
    scale: { sx, sy, k },
    frame: vm ? vm.frame : null,
  };
}`;

async function snapshot(page) {
  return page.evaluate(`(${SNAPSHOT_FN})()`);
}

async function waitPanelOpen(page) {
  await page.waitForFunction(() => window.__lf3d?.levelup?.open() === true, {
    timeout: WAIT_OPEN_MS, polling: 50,
  });
}

/** Erzeugt EIN echtes Level-Up (grantXp bis die Schwelle kippt). */
async function raiseOneLevel(page) {
  return page.evaluate(() => {
    const lf = window.__lf3d;
    const from = lf.level();
    for (let i = 0; i < 400; i++) {
      if (lf.levelup.open()) return { from, level: lf.level(), openedBeforeGrant: true };
      lf.grantXp(1);
      if (lf.levelup.open()) return { from, level: lf.level(), openedBeforeGrant: false };
      if (lf.level() !== from) return { from, level: lf.level(), openedBeforeGrant: false };
    }
    return { from, level: lf.level(), openedBeforeGrant: false, exhausted: true };
  });
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
      result.errors.push(`console: ${m.text()}`);
    }
  });

  await page.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate(() => window.__lf3d.setResolution(1280, 720));
  await page.evaluate(() => document.getElementById("lf3d-status")?.remove());

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  const rstr = (result.rendererString || "").toLowerCase();
  result.rendererValid = !rstr.includes("swiftshader") && !rstr.includes("llvmpipe")
    && rstr !== "unknown" && rstr.length > 0;

  // Erwartete Wahl je Level: 0 = Taste "1", 1 = Taste "2", 2 = MAUS-Klick.
  const plan = [
    { pick: 0, input: "keyboard", key: "1" },
    { pick: 1, input: "keyboard", key: "2" },
    { pick: 2, input: "mouse", key: null },
  ];

  for (let n = 0; n < plan.length; n++) {
    const step = plan[n];
    const buildBeforeGrant = (await snapshot(page)).build;
    const raised = await raiseOneLevel(page);
    await waitPanelOpen(page);
    const atOpen = await snapshot(page);
    const tOpen = atOpen.tick;

    // Panel offen: Welt muss stehen (v1-Vertrag); Ticks duerfen nicht laufen.
    await sleep(TICK_SAMPLE_MS);
    const afterWait = await snapshot(page);
    const tickDeltaOpen = tOpen === null || afterWait.tick === null ? null : afterWait.tick - tOpen;
    const stillOpen = afterWait.open;

    const role = `m11-render3d-levelup-wahl-echt-${TAG}-level${n + 1}`;
    await page.screenshot({ path: resolve(EVIDENCE, `${role}-panel-1x.png`) });

    const offers = atOpen.offers ?? [];
    const chosen = step.pick < offers.length ? offers[step.pick] : null;
    const cards = atOpen.cards ?? [];
    let inputResult = null;
    const openBeforeInput = (await snapshot(page)).open;
    const inputStartedAt = Date.now();

    if (step.input === "mouse" && cards[step.pick]) {
      const { cx, cy } = cards[step.pick];
      await page.mouse.click(cx, cy);
      inputResult = { kind: "mouse", x: Math.round(cx), y: Math.round(cy) };
    } else if (step.input === "keyboard") {
      await page.keyboard.press(step.key);
      inputResult = { kind: "keyboard", key: step.key };
    }
    const openAfterInput = (await snapshot(page)).open;

    // Panel muss durch die Wahl schliessen (Timeout-Fallback = Fehlschlag hier).
    let closed = false;
    try {
      await page.waitForFunction(() => window.__lf3d?.levelup?.open() === false, {
        timeout: WAIT_OPEN_MS, polling: 50,
      });
      closed = true;
    } catch { closed = false; }
    const closedAfterMs = Date.now() - inputStartedAt;

    await sleep(250);
    const afterPick = await snapshot(page);
    const tResume0 = afterPick.tick;
    await sleep(RESUME_SAMPLE_MS);
    const afterResume = await snapshot(page);
    const tickDeltaResume = tResume0 === null || afterResume.tick === null ? null : afterResume.tick - tResume0;

    // Angewendet == gewaehlt? Diff der Build-Signatur gegen den Stand bei offenem Panel.
    const before = sig(afterWait.build);
    const after = sig(afterPick.build);
    const beforeSet = new Set(before.split("|").filter(Boolean));
    const added = after.split("|").filter(Boolean).filter((e) => !beforeSet.has(e));
    const appliedMatch = chosen
      ? added.some((e) => e.endsWith(`:${chosen.id}:${chosen.level}`))
      : added.length === 0;

    // Stand direkt nach dem LEVEL_UP-Ereignis (vor jeder Wahl) — zeigt, ob der
    // Grant schon im Ereignis lief (Ist-Zustand: ja, Angebot 0 des Layer-RNG).
    const grantAtEvent = sig(atOpen.build) !== sig(buildBeforeGrant);

    result.levels.push({
      level: n + 1,
      raised,
      panel: {
        level: atOpen.level,
        offers,
        cardNames: cards.map((c) => c.name),
        stillOpenAfterWait: stillOpen,
        tickDeltaOpen,
        grantAtEvent,
      },
      input: inputResult,
      inputTiming: { openBeforeInput, openAfterInput, closedAfterMs },
      chosenIndex: step.pick,
      chosen,
      panelClosedAfterInput: closed,
      build: {
        beforeGrant: sig(buildBeforeGrant),
        atOpen: sig(atOpen.build),
        afterPick: sig(afterPick.build),
        added,
        appliedMatch,
      },
      tickDeltaResume,
      panelFrame: atOpen.frame,
    });

    const shot = resolve(EVIDENCE, `${role}-build-1x.png`);
    await page.screenshot({ path: shot });
    if (n === 0) {
      copyFileSync(resolve(EVIDENCE, `${role}-panel-1x.png`), resolve(SHOTS, "m11-levelup-wahl-echt-panel-1280.png"));
    }
    if (n === plan.length - 1) {
      copyFileSync(shot, resolve(SHOTS, "m11-levelup-wahl-echt-build-1280.png"));
      upscaleNearest(resolve(EVIDENCE, `${role}-panel-1x.png`), resolve(SHOTS, "m11-levelup-wahl-echt-panel-1280-2x.png"), 2);
    }
  }

  // 640x360: gleiche Wahl per Maus, Beleg der Karten-Geometrie in kleiner Aufl.
  await page.evaluate(() => window.__lf3d.setResolution(640, 360));
  await sleep(200);
  const raised640 = await raiseOneLevel(page);
  await waitPanelOpen(page);
  const at640 = await snapshot(page);
  await page.screenshot({ path: resolve(EVIDENCE, `m11-render3d-levelup-wahl-echt-${TAG}-640-panel-1x.png`) });
  const card640 = (at640.cards ?? [])[1];
  let closed640 = false;
  if (card640) {
    await page.mouse.click(card640.cx, card640.cy);
    try {
      await page.waitForFunction(() => window.__lf3d?.levelup?.open() === false, {
        timeout: WAIT_OPEN_MS, polling: 50,
      });
      closed640 = true;
    } catch { closed640 = false; }
  }
  await sleep(250);
  const after640 = await snapshot(page);
  const offers640 = at640.offers ?? [];
  const chosen640 = offers640[1] ?? null;
  const before640 = new Set(sig(at640.build).split("|").filter(Boolean));
  const added640 = sig(after640.build).split("|").filter(Boolean).filter((e) => !before640.has(e));
  const applied640 = chosen640
    ? added640.some((e) => e.endsWith(`:${chosen640.id}:${chosen640.level}`))
    : added640.length === 0;
  copyFileSync(
    resolve(EVIDENCE, `m11-render3d-levelup-wahl-echt-${TAG}-640-panel-1x.png`),
    resolve(SHOTS, "m11-levelup-wahl-echt-panel-640.png"),
  );
  result.level640 = {
    raised: raised640,
    viewport: await page.evaluate(() => ({
      w: window.__lf3d.lowRes.w, h: window.__lf3d.lowRes.h, overlay: window.__lf3d.lowRes,
    })),
    offers: offers640,
    cards: at640.cards,
    chosenIndex: 1,
    chosen: chosen640,
    panelClosedAfterInput: closed640,
    added: added640,
    appliedMatch: applied640,
    buildAfter: sig(after640.build),
  };

  // K3c (Reviewer-Befund): Geraete-Standard ?res=native (2560x1600) => k=2.
  // Ohne /k traf der Klick daneben — hier mit der korrigierten Umrechnung.
  await page.evaluate(() => window.__lf3d.setResolution(2560, 1600));
  await sleep(250);
  const raisedNative = await raiseOneLevel(page);
  await waitPanelOpen(page);
  const atNative = await snapshot(page);
  const cardNative = (atNative.cards ?? [])[1];
  let closedNative = false;
  if (cardNative) {
    await page.mouse.click(cardNative.cx, cardNative.cy);
    try {
      await page.waitForFunction(() => window.__lf3d?.levelup?.open() === false, {
        timeout: WAIT_OPEN_MS, polling: 50,
      });
      closedNative = true;
    } catch { closedNative = false; }
  }
  await sleep(250);
  const afterNative = await snapshot(page);
  const chosenNative = (atNative.offers ?? [])[1] ?? null;
  const beforeNative = new Set(sig(atNative.build).split("|").filter(Boolean));
  const addedNative = sig(afterNative.build).split("|").filter(Boolean).filter((e) => !beforeNative.has(e));
  result.levelNative = {
    raised: raisedNative,
    viewport: { w: atNative.viewport ?? null, scale: atNative.scale, cards: (atNative.cards ?? []).map((c) => ({ i: c.index, name: c.name })) },
    chosenIndex: 1,
    chosen: chosenNative,
    panelClosedAfterInput: closedNative,
    added: addedNative,
    appliedMatch: chosenNative ? addedNative.some((e) => e.endsWith(`:${chosenNative.id}:${chosenNative.level}`)) : addedNative.length === 0,
    buildAfter: sig(afterNative.build),
  };

  const levels = result.levels;
  const distinctPicks = new Set(levels.map((l) => `${l.chosen && l.chosen.id}:${l.chosenIndex}`));
  result.gates = {
    rendererValid: result.rendererValid,
    jsErrors: result.errors.length === 0,
    threeLevelUps: levels.length === 3 && levels.every((l) => l.panel.offers && l.panel.offers.length > 0),
    threeDistinctPicks: distinctPicks.size === 3,
    picksApplied: levels.every((l) => l.build.appliedMatch === true),
    mousePick: levels.some((l) => l.input?.kind === "mouse" && l.panelClosedAfterInput === true)
      && result.level640.panelClosedAfterInput === true
      && result.level640.appliedMatch === true
      && result.levelNative.panelClosedAfterInput === true
      && result.levelNative.appliedMatch === true,
    keyboardPick: levels.some((l) => l.input?.kind === "keyboard" && l.panelClosedAfterInput === true),
    worldPausedWhileOpen: levels.every((l) => l.panel.tickDeltaOpen === 0),
    tickResumesAfterPick: levels.every((l) => (l.tickDeltaResume ?? 0) > 0),
    panelClosedByChoice: levels.every((l) => l.panelClosedAfterInput === true),
    noGrantBeforeChoice: levels.every((l) => l.panel.grantAtEvent === false),
  };
  result.pass = Object.values(result.gates).every((v) => v === true);

  await browser.close();
  server.kill();
  writeFileSync(resolve(EVIDENCE, `${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ tag: TAG, pass: result.pass, gates: result.gates, errors: result.errors }, null, 2));
  process.exit(result.pass ? 0 : 1);
}

main().catch((e) => {
  result.errors.push(String(e));
  try { server.kill(); } catch { /* egal */ }
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, `${TAG}.json`), JSON.stringify(result, null, 2));
  console.error(e);
  process.exit(1);
});
