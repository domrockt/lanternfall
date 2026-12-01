#!/usr/bin/env node
/**
 * m11-render3d-entry-spielerinput — Abnahme-Probe (K5).
 *
 * Misst im ECHTEN Browser (?sim=bind, combatMode "player", game-Kamera):
 *  a) 3 s D (rechts) + 2 s W (oben): Ist-Versatz je Achse gegen
 *     Tempo × Zeit (CHARACTERS.kael.speed 59 px/s) — Toleranz 2 %;
 *     zusätzlich Bildschirmrichtung über __lf3d.projectToScreen.
 *  b) Loslassen: Position bleibt EXAKT (kein Nachlauf, keine Bot-Kreisbahn).
 *  c) 10 s ohne Eingabe: Spielerposition == unabhängige Bot-Integration
 *     (2048 px + Σ cos/sin(t·0.0008)·0.6·64/60) — Toleranz 1e-3 px; Radius
 *     der Bahn nach 600 Ticks 380 px ± 5 px (K0-Pin).
 *  d) Level-up-Panel offen: Tasten bewegen nichts (Position + Tick stehen).
 *  e) 0 JS-Fehler; Zürich-Renderer-String (SwiftShader/llvmpipe = ungültig).
 *
 * FESTE GRENZEN (vor der Messung fixiert, keine Wiederholungs-Würfel):
 *  - Versatz-Fehler <= 2 %, Screen-Richtung muss stimmen (Vorzeichen).
 *  - Loslassen: Delta == 0 (exakt), mind. 60 Ticks vergangen.
 *  - Bot-Pin: |Δ| <= 1e-3 px, Radius 380 ± 5 px.
 *  - Panel: ΔPosition == 0 und ΔTick == 0.
 *  - jsErrors == 0, Renderer nicht Software.
 *
 * Aufruf: node scripts/m11-entry-spielerinput-probe.mjs
 * Belege: ~/games/.evidence/m11-render3d-entry-spielerinput/ (JSON + PNG),
 * Abnahme-Shots: shots/abnahme/m11-entry-spielerinput-*.png
 * Keine FPS-/Echtzeit-Messung → kein flock (Lane-Regeln).
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-entry-spielerinput");
const SHOTS = join(REPO, "shots/abnahme");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5398);
const URL_BASE = `http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind`;

const KAEL_SPEED_PX = 59; // src/data/characters.ts:27 (SSOT)
const PPM = 32; // px pro Meter (src/sim/units.ts)
const BOT_TURN = 0.0008; // src/render3d/simSource.ts:380
const BOT_SPEED_PX = 64; // src/render3d/simSource.ts:370
const BOT_STEP_MUL = 0.6;
const WORLD_CENTER_PX = 2048; // WORLD_SIZE 4096 / 2
const TOL_OFFSET = 0.02; // 2 %
const TOL_BOT_PX = 1e-3;
const RADIUS_TICKS = 600;

const results = { limits: {
  offsetRel: TOL_OFFSET, botPx: TOL_BOT_PX, radiusPx: 5, panelDelta: 0, jsErrors: 0,
}, checks: {} };

/** Positions-Ungleichheit (Bit-Vergleich) mit sprechendem Namen. */
function dragEarlier(a, b) {
  return a.x !== b.x || a.z !== b.z;
}

function fail(name, detail) {
  results.checks[name] = { pass: false, ...detail };
  throw new Error(`${name} FAIL: ${JSON.stringify(detail)}`);
}

/** Bot-Pfad unabhängig nachintegrieren (px) — Formel aus simSource.ts:793-799. */
function botPositionPx(ticks) {
  let x = WORLD_CENTER_PX;
  let y = WORLD_CENTER_PX;
  for (let t = 1; t <= ticks; t++) {
    x += Math.cos(t * BOT_TURN) * BOT_STEP_MUL * (BOT_SPEED_PX / 60);
    y += Math.sin(t * BOT_TURN) * BOT_STEP_MUL * (BOT_SPEED_PX / 60);
  }
  return { x, y };
}

const readState = (page) =>
  page.evaluate(() => ({
    tick: window.__lf3d.simSource.tick(),
    x: window.__lf3d.simSource.player().x,
    z: window.__lf3d.simSource.player().z,
  }));

async function waitTicks(page, from, ticks) {
  await page.waitForFunction((t) => window.__lf3d.simSource.tick() >= t, from + ticks, {
    timeout: 30000,
  });
}

/**
 * Tick-genauer Sampler: je rAF ein Eintrag (Tick, Position, aktive Achsen).
 * Damit wird die Eingabe-Dauer an den ECHTEN Ticks gemessen (die Tasten-Events
 * liegen zwischen zwei Frames) — kein Zeitpolster, keine Toleranz-Frisur:
 *   Eingabe-Ticks = letzter aktiver Tick − letzter inaktiver Tick davor.
 */
async function startSampler(page) {
  await page.evaluate(() => {
    window.__lfProbe = { samples: [], stopped: false };
    const loop = () => {
      if (window.__lfProbe.stopped) return;
      const src = window.__lf3dSimBind.source;
      const p = window.__lf3d.simSource.player();
      window.__lfProbe.samples.push({
        tick: window.__lf3d.simSource.tick(),
        x: p.x,
        z: p.z,
        ax: src.playerInput.x,
        az: src.playerInput.z,
      });
      requestAnimationFrame(loop);
    };
    loop();
  });
}

async function stopSampler(page) {
  return page.evaluate(() => {
    window.__lfProbe.stopped = true;
    return window.__lfProbe.samples;
  });
}

/** Erster zusammenhängender Eingabe-Lauf: {prev(=letzter inaktiver), last, ticks}. */
function activeRun(samples) {
  const first = samples.findIndex((s) => s.ax !== 0 || s.az !== 0);
  if (first < 1) return null;
  let last = first;
  for (let i = first + 1; i < samples.length; i++) {
    if (samples[i].ax !== 0 || samples[i].az !== 0) last = i;
    else break;
  }
  return { prev: samples[first - 1], last: samples[last], ticks: samples[last].tick - samples[first - 1].tick };
}

/**
 * Längster zusammenhängender Lauf mit VOLLER Achse (|v| >= 0.99) — nur dort
 * gilt die Erwartung `speed · ticks / 60`. Teilmagnituden (z. B. die
 * Zwischenschritte des Drag) zählen NICHT als Vollspeed-Ticks.
 */
function fullRun(samples) {
  let best = null;
  let start = -1;
  for (let i = 0; i <= samples.length; i++) {
    const full = i < samples.length && Math.hypot(samples[i].ax, samples[i].az) >= 0.99;
    if (full && start < 0) start = i;
    if (!full && start >= 0) {
      const first = samples[start];
      const last = samples[i - 1];
      const ticks = last.tick - first.tick;
      if (ticks > 0 && (!best || ticks > best.ticks)) best = { first, last, ticks };
      start = -1;
    }
  }
  return best;
}

/** Taste halten, bis N Ticks mit aktiver Eingabe vergangen sind. */
async function holdKey(page, key, ticks) {
  await startSampler(page);
  await page.keyboard.down(key);
  await page.waitForFunction(
    (n) => {
      const s = window.__lfProbe.samples;
      const first = s.findIndex((e) => e.ax !== 0 || e.az !== 0);
      return first >= 0 && s[s.length - 1].tick - s[first].tick >= n;
    },
    ticks,
    { timeout: 30000 },
  );
  await page.keyboard.up(key);
  await new Promise((res) => setTimeout(res, 200));
  const samples = await stopSampler(page);
  const run = activeRun(samples);
  if (!run) throw new Error(`keine aktive Eingabe fuer ${key}`);
  return { before: run.prev, after: run.last, ticks: run.ticks };
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try {
      ready = (await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`)).ok;
    } catch {
      /* wartet */
    }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  if (!ready) {
    vite.kill();
    throw new Error("dev server nicht bereit");
  }

  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"],
  });
  const errors = [];
  try {
    // ── (c) 10 s ohne Eingabe: Bot-Pin (eigene Seite, noch KEINE Eingabe) ──
    const ctxBot = await browser.newContext({ viewport: { width: 640, height: 360 } });
    const botPage = await ctxBot.newPage();
    botPage.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    botPage.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    await botPage.goto(URL_BASE, { waitUntil: "load" });
    await botPage.waitForFunction(() => window.__lf3d && window.__lf3dSimBind, null, {
      timeout: 60000,
    });
    await waitTicks(botPage, 0, RADIUS_TICKS);
    const bot = await readState(botPage);
    const expectBot = botPositionPx(bot.tick);
    const dxPx = bot.x * PPM - expectBot.x;
    const dyPx = bot.z * PPM - expectBot.y;
    const radiusPx = Math.hypot(bot.x * PPM - WORLD_CENTER_PX, bot.z * PPM - WORLD_CENTER_PX);
    results.checks.c_botPin = {
      tick: bot.tick,
      measuredPx: { x: +(bot.x * PPM).toFixed(4), y: +(bot.z * PPM).toFixed(4) },
      analyticPx: { x: +expectBot.x.toFixed(4), y: +expectBot.y.toFixed(4) },
      deltaPx: { x: +dxPx.toFixed(6), y: +dyPx.toFixed(6) },
      radiusPx: +radiusPx.toFixed(3),
      pass: true,
    };
    if (Math.abs(dxPx) > TOL_BOT_PX || Math.abs(dyPx) > TOL_BOT_PX) {
      fail("c_botPin", results.checks.c_botPin);
    }
    if (Math.abs(radiusPx - 380) > 5) fail("c_radius", { radiusPx });
    await botPage.close();
    await ctxBot.close();

    // ── (a) 3 s rechts + 2 s oben, (b) Loslassen, (d) Panel, (e) Renderer ──
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    await page.goto(URL_BASE, { waitUntil: "load" });
    await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind, null, {
      timeout: 60000,
    });
    const renderer = await page.evaluate(() => window.__lf3d.rendererString);
    results.renderer = renderer;
    if (/SwiftShader|llvmpipe|Software/i.test(renderer)) {
      throw new Error(`INVALID_RENDERER: ${renderer}`);
    }
    await new Promise((res) => setTimeout(res, 1200)); // Assets/Schatten einschwingen
    const p0 = await readState(page);

    // (a1) 3 s rechts (D ⇒ Welt −x, Schirm rechts)
    const right = await holdKey(page, "d", 180);
    // (a2) 2 s oben (W ⇒ Welt +z, Schirm oben)
    const up = await holdKey(page, "w", 120);
    const expX = -(KAEL_SPEED_PX * right.ticks) / 60 / PPM;
    const expZ = (KAEL_SPEED_PX * up.ticks) / 60 / PPM;
    const gotX = right.after.x - right.before.x;
    const gotZ = up.after.z - up.before.z;
    const relX = Math.abs((gotX - expX) / expX);
    const relZ = Math.abs((gotZ - expZ) / expZ);
    results.checks.a_offset = {
      rightTicks: right.ticks, upTicks: up.ticks,
      expected: { x: +expX.toFixed(4), z: +expZ.toFixed(4) },
      measured: { x: +gotX.toFixed(4), z: +gotZ.toFixed(4) },
      relError: { x: +relX.toFixed(4), z: +relZ.toFixed(4) },
      pass: true,
    };
    if (relX > TOL_OFFSET || relZ > TOL_OFFSET) fail("a_offset", results.checks.a_offset);

    // Bildschirmrichtung: der STARTpunkt (Kamera folgt dem Spieler) muss nach
    // rechts/unten aus der Mitte gewandert sein, wenn die Figur rechts/oben lief.
    const screen = await page.evaluate(
      (p) => ({
        center: { x: window.__lf3d.lowRes.w / 2, y: window.__lf3d.lowRes.h / 2 },
        start: window.__lf3d.projectToScreen(p.x, p.z),
        now: window.__lf3d.projectToScreen(
          window.__lf3d.simSource.player().x,
          window.__lf3d.simSource.player().z,
        ),
      }),
      { x: p0.x, z: p0.z },
    );
    results.checks.a_screen = {
      startPixel: { x: +screen.start.x.toFixed(2), y: +screen.start.y.toFixed(2) },
      playerPixel: { x: +screen.now.x.toFixed(2), y: +screen.now.y.toFixed(2) },
      center: screen.center,
      pass: true,
    };
    // Startpunkt liegt links unter der Mitte ⇒ Figur ist nach rechts oben gelaufen.
    if (!(screen.start.x < screen.center.x - 20)) fail("a_screen_x", results.checks.a_screen);
    if (!(screen.start.y > screen.center.y + 20)) fail("a_screen_y", results.checks.a_screen);

    // (b) Loslassen: 2 s warten, Position MUSS exakt stehen bleiben.
    const released = await readState(page);
    await waitTicks(page, released.tick, 120);
    const laterState = await readState(page);
    const drift = Math.hypot(laterState.x - released.x, laterState.z - released.z);
    results.checks.b_release = {
      ticksAfter: laterState.tick - released.tick,
      driftM: drift,
      pass: true,
    };
    if (drift !== 0) fail("b_release", results.checks.b_release);
    // Grenze aus dem Kopf: ohne mind. 60 gelaufene Ticks ist Δ 0 keine Aussage.
    if (laterState.tick - released.tick < 60) fail("b_ticks", results.checks.b_release);

    // Abnahme-Shots 1280x720 + 640x360 (Spieler nach der Bewegung, lebende Gegner)
    await page.screenshot({ path: join(SHOTS, "m11-entry-spielerinput-1280x720.png") });
    await page.setViewportSize({ width: 640, height: 360 });
    await new Promise((res) => setTimeout(res, 600));
    await page.screenshot({ path: join(SHOTS, "m11-entry-spielerinput-640x360.png") });
    await page.setViewportSize({ width: 1280, height: 720 });

    // (f) Maus-Drag: pointerdown rechts der Mitte, halten, loslassen.
    // Erwartet: Achse zeigt nach Welt −x (Schirm rechts), Versatz = Tempo × Ticks.
    const canvasRect = await page.evaluate(() => {
      const r = document.querySelector("canvas").getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    });
    const cx = canvasRect.left + canvasRect.width / 2;
    const cy = canvasRect.top + canvasRect.height / 2;
    await startSampler(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + canvasRect.width * 0.3, cy, { steps: 4 });
    await page.waitForFunction(
      () => {
        const s = window.__lfProbe.samples;
        const first = s.findIndex((e) => e.ax !== 0 || e.az !== 0);
        return first >= 0 && s[s.length - 1].tick - s[first].tick >= 120;
      },
      120,
      { timeout: 30000 },
    );
    await page.mouse.up();
    await new Promise((res) => setTimeout(res, 200));
    const dragSamples = await stopSampler(page);
    // Nur die Voll-Achsen-Strecke bewerten (Zwischenschritte des Drag sind
    // Teilmagnituden und dürfen nicht als Vollspeed-Ticks zählen).
    const dragRun = fullRun(dragSamples) ?? activeRun(dragSamples);
    const dragAfter = await readState(page);
    const dragTicks = dragRun ? dragRun.ticks : 0;
    const dragExpX = -(KAEL_SPEED_PX * dragTicks) / 60 / PPM;
    const dragGotX = dragRun
      ? dragRun.last.x - (dragRun.prev ? dragRun.prev.x : dragRun.first.x)
      : 0;
    const dragRel = dragExpX !== 0 ? Math.abs((dragGotX - dragExpX) / dragExpX) : 1;
    results.checks.f_drag = {
      ticks: dragTicks,
      axis: dragRun ? { x: dragRun.last.ax, z: dragRun.last.az } : null,
      expectedX: +dragExpX.toFixed(4),
      measuredX: +dragGotX.toFixed(4),
      relError: +dragRel.toFixed(4),
      pass: true,
    };
    if (!dragRun || dragRun.last.ax > -0.99) fail("f_drag_axis", results.checks.f_drag);
    if (dragRel > TOL_OFFSET) fail("f_drag_offset", results.checks.f_drag);
    // Loslassen nach Drag: Achse 0 und Position steht.
    const dragRelease = await readState(page);
    const stillAxis = await page.evaluate(() => window.__lf3dSimBind.source.playerInput);
    if (stillAxis.x !== 0 || stillAxis.z !== 0) fail("f_drag_release", { stillAxis });
    await waitTicks(page, dragRelease.tick, 60);
    const dragLater = await readState(page);
    results.checks.f_drag_release = {
      ticksAfter: dragLater.tick - dragRelease.tick,
      driftM: Math.hypot(dragLater.x - dragRelease.x, dragLater.z - dragRelease.z),
      pass: true,
    };
    if (dragLater.tick - dragRelease.tick < 60) fail("f_drag_release_ticks", results.checks.f_drag_release);
    if (dragEarlier(dragLater, dragRelease)) fail("f_drag_release_pos", results.checks.f_drag_release);

    // (d) Level-up-Panel offen: Eingabe bewegt nichts. ECHTER Gate-Test:
    // Taste wird VOR dem Öffnen gedrückt und WÄHREND das Panel offen ist
    // gelesen — sonst verwirft schon der keydown-Guard die Taste und der Check
    // wäre tautologisch (Reviewer-Befund).
    await page.keyboard.down("d");
    await page.waitForFunction(
      () => {
        const p = window.__lf3dSimBind.source.playerInput;
        return p.x !== 0 || p.z !== 0;
      },
      null,
      { timeout: 15000 },
    );
    const level = await page.evaluate(() => window.__lf3d.grantXp(500));
    await page.waitForFunction(() => window.__lf3d.levelup.open(), null, { timeout: 15000 });
    const panelBefore = await readState(page);
    const panelAxis = await page.evaluate(() => ({
      input: window.__lf3dSimBind.source.playerInput,
      open: window.__lf3d.levelup.open(),
    }));
    await new Promise((res) => setTimeout(res, 1500));
    const panelAfterWhileHeld = await readState(page);
    const panelAxisHeld = await page.evaluate(() => window.__lf3dSimBind.source.playerInput);
    await page.keyboard.up("d");
    const panelDelta = Math.hypot(
      panelAfterWhileHeld.x - panelBefore.x,
      panelAfterWhileHeld.z - panelBefore.z,
    );
    results.checks.d_panel = {
      level,
      panelOpen: panelAxis.open,
      tickDelta: panelAfterWhileHeld.tick - panelBefore.tick,
      posDeltaM: panelDelta,
      // Während des Haltens gelesen (Taste liegt an, Panel offen) — muss 0 sein.
      inputWhileHeld: panelAxisHeld,
      tickDeltaWhileHeld: panelAfterWhileHeld.tick - panelBefore.tick,
      pass: true,
    };
    if (panelDelta !== 0 || panelAfterWhileHeld.tick !== panelBefore.tick) {
      fail("d_panel", results.checks.d_panel);
    }
    if (panelAxisHeld.x !== 0 || panelAxisHeld.z !== 0) {
      fail("d_panel_gate", results.checks.d_panel);
    }
    await page.screenshot({ path: join(SHOTS, "m11-entry-spielerinput-panel-1280x720.png") });

    // (d2) Der Panel-PICK per Maus darf KEINEN Bewegungs-Drag starten
    // (Panel-Pick-Handler zuerst registriert; er setzt preventDefault).
    const card = await page.evaluate(() => {
      const vm = window.__lf3d.hud.levelup();
      const b = vm?.boxes?.["card-0"];
      const canvasEl = document.querySelector("canvas");
      const r = canvasEl.getBoundingClientRect();
      const lw = window.__lf3d.lowRes.w;
      const lh = window.__lf3d.lowRes.h;
      return b
        ? {
            cx: r.left + ((b.x + b.w / 2) * r.width) / lw,
            cy: r.top + ((b.y + b.h / 2) * r.height) / lh,
          }
        : null;
    });
    if (!card) throw new Error("Karten-Geometrie nicht lesbar (__lf3d.hud.levelup.boxes.card-0)");
    // Ein Grant von 500 XP kann MEHRERE Stufen öffnen (Feed resume hält das
    // Panel offen) — deshalb begrenzt (max. 12) weiterklicken, bis es zu ist.
    let picks = 0;
    let afterPick = { open: true, input: { x: 0, z: 0 } };
    while (picks < 12) {
      const cardNow = await page.evaluate(() => {
        const vm = window.__lf3d.hud.levelup();
        const b = vm?.boxes?.["card-0"];
        const r = document.querySelector("canvas").getBoundingClientRect();
        return b
          ? {
              cx: r.left + ((b.x + b.w / 2) * r.width) / window.__lf3d.lowRes.w,
              cy: r.top + ((b.y + b.h / 2) * r.height) / window.__lf3d.lowRes.h,
            }
          : null;
      });
      if (!cardNow) break;
      // ECHTER Befund-1-Test: Button GEDRÜCKT HALTEN und währenddessen messen
      // (der alte Bug setzte die Achse nur für die Dauer des Drucks).
      await page.mouse.move(cardNow.cx, cardNow.cy);
      await page.mouse.down();
      await new Promise((res) => setTimeout(res, 250)); // >= 200 ms, mehrere Frames
      const heldPick = await page.evaluate(() => ({
        open: window.__lf3d.levelup.open(),
        input: window.__lf3dSimBind.source.playerInput,
      }));
      await page.mouse.up();
      picks++;
      // Befund-1-Guard: ein Karten-Klick darf NIE eine Bewegungsachse setzen.
      if (heldPick.input.x !== 0 || heldPick.input.z !== 0) {
        afterPick = heldPick;
        break;
      }
      afterPick = await page.evaluate(() => ({
        open: window.__lf3d.levelup.open(),
        input: window.__lf3dSimBind.source.playerInput,
      }));
      if (!afterPick.open) break;
    }
    const pickBefore = await readState(page);
    await waitTicks(page, pickBefore.tick, 60);
    const pickAfter = await readState(page);
    const pickDrift = Math.hypot(pickAfter.x - pickBefore.x, pickAfter.z - pickBefore.z);
    results.checks.d2_pick = {
      picks,
      panelClosed: afterPick.open === false,
      inputAfterPick: afterPick.input,
      driftAfterPickM: pickDrift,
      pass: true,
    };
    if (afterPick.open !== false) fail("d2_pick_closed", results.checks.d2_pick);
    if (afterPick.input.x !== 0 || afterPick.input.z !== 0) {
      fail("d2_pick_drag", results.checks.d2_pick); // Befund 1: Klick startete Drag
    }
    if (pickDrift !== 0) {
      // Erste Eingabe-Vektor wäre sofort gelatcht — hier muss die Sim stehen.
      fail("d2_pick_moved", results.checks.d2_pick);
    }

    results.checks.e_errors = { count: errors.length, errors: errors.slice(0, 10), pass: errors.length === 0 };
    if (errors.length > 0) fail("e_errors", results.checks.e_errors);

    results.pass = Object.values(results.checks).every((c) => c.pass !== false);
    writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    vite.kill();
  }
}

main().catch((err) => {
  results.pass = false;
  results.error = String(err?.message ?? err);
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(results, null, 2));
  } catch {
    /* ignore */
  }
  console.error(err);
  process.exit(1);
});
