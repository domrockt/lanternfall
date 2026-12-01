#!/usr/bin/env node
/**
 * Lane m11-sim-nan-quelle — Wo entsteht die erste nicht-finite Sim-Position?
 *
 * Modi:
 *   drift  — ECHTER v2-Entry (src/render3d/index.html?sim=bind, Bot, Kampf an,
 *            keine Pose-Pins, keine Shims) mit Echtzeit-Takt. Instrumentierung
 *            patcht NUR im Probe-Browser `RealSimBindSource.prototype.stepTick`
 *            und prüft NACH JEDEM Sim-Tick Number.isFinite auf
 *            x/y/vx/vy von Spieler, allen Gegnern, Bossen (plus Projektile/
 *            Gems als Rechenketten-Kontext). Beim ERSTEN NaN: Lauf stoppen,
 *            vollständigen Dump (Entität, Felder, hp, Tick, letzte Events)
 *            nach …/<tag>.json schreiben. Kein src-Edit.
 *   replay — deterministischer Schnelllauf: `advance` wird im Probe-Browser
 *            neutralisiert, danach wird `stepTick()` in Blöcken aufgerufen
 *            (fixer Seed ⇒ identische Tick-Folge). Findet denselben ersten
 *            NaN-Tick in Sekunden (K2-Analyse) und dumpt ihn identisch.
 *
 * Aufruf:
 *   node scripts/m11-sim-nan-quelle-probe.mjs --mode drift --tag vorher --minutes 10
 *   node scripts/m11-sim-nan-quelle-probe.mjs --mode replay --tag k2 --until 36000
 *   (FPS wird NICHT gemessen — kein flock nötig.)
 *
 * Ergebnis: ~/games/.evidence/m11-sim-nan-quelle/<tag>.json (+ <tag>.png)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const prefix = `--${name}=`;
  const inline = argv.find((a) => a.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const MODE = String(argOf("mode", "drift"));
const TAG = String(argOf("tag", MODE === "drift" ? "vorher" : "replay"));
const OUT = resolve(argOf("out", join(homedir(), "games/.evidence/m11-sim-nan-quelle")));
const MINUTES = Number(argOf("minutes", "10")) || 10;
const LIMIT_TICKS = 60 * 60 * MINUTES; // fester 60-Hz-Takt (SIM_TICK_HZ)
const UNTIL = Number(argOf("until", "0")) || LIMIT_TICKS;
const BURST_COUNT = Number(argOf("burst-count", "0")) || 0;
const BURST_AFTER = Number(argOf("burst-after", "0")) || 0;
const BURST_TICKS = Number(argOf("burst-ticks", "0")) || 3600;
const TARGET_TICKS = BURST_COUNT > 0 && BURST_AFTER > 0 ? BURST_AFTER + BURST_TICKS : UNTIL;
const W = 1280;
const H = 720;
const OUT_JSON = join(OUT, `${TAG}.json`);
const OUT_PNG = join(OUT, `${TAG}.png`);
mkdirSync(OUT, { recursive: true });

const result = {
  lane: "m11-sim-nan-quelle",
  mode: MODE,
  tag: TAG,
  startedAt: new Date().toISOString(),
  minutes: MINUTES,
  limitTicks: MODE === "replay" ? UNTIL : LIMIT_TICKS,
  renderer: null,
  entry: "/src/render3d/index.html?sim=bind (Bot, Kampf an, keine Pins)",
  ticksChecked: 0,
  found: null,
  samples: [],
  nonFiniteHeightSamples: 0,
  guardInputNonFinite: null,
  loop: null,
  jsErrors: [],
  notes: [],
};

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--use-angle=gles-egl",
    "--disable-gpu-sandbox",
  ],
});

try {
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(String(e.stack ?? e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
      result.jsErrors.push(m.text());
    }
  });

  await page.goto(`${BASE}/src/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  result.renderer = await page.evaluate(() => window.__lf3d?.rendererString ?? "unknown");

  // Gegner-IDs für den Dump (defIndex → Name), deterministisch aus den Daten.
  const enemyIds = await page.evaluate(async () => {
    const m = await import("/src/data/enemies.ts");
    return m.ENEMY_LIST.map((e) => e.id);
  });

  const installed = await page.evaluate(
    ({ enemyNames }) => {
      const src = globalThis.__lf3dSimBind?.source;
      if (!src) return { ok: false, reason: "keine __lf3dSimBind.source" };
      const proto = Object.getPrototypeOf(src);
      if (proto.__nanProbeInstalled) return { ok: true, already: true, tick: src.tickNow() };

      const S = (globalThis.__nanState = {
        startedAt: Date.now(),
        ticks: 0,
        found: null,
        events: [],
        ticksRing: [],
        enemyNames,
      });

      const finite = (v) => Number.isFinite(v);
      const fld = (v) => (finite(v) ? undefined : String(v));

      // Letzte 20 relevante Sim-Events (Ring-Push-Methoden der Quelle).
      const ring = src.events;
      for (const name of [
        "pushSpawn",
        "pushDeath",
        "pushHit",
        "pushChest",
        "pushBoss",
        "pushLevelUp",
      ]) {
        const orig = ring[name].bind(ring);
        ring[name] = (...args) => {
          const out = orig(...args);
          S.events.push({ at: name, tick: src.tickNow(), args });
          if (S.events.length > 20) S.events.shift();
          return out;
        };
      }

      const checkEntity = (bad, kind, index, e) => {
        if (!e) return;
        for (const key of ["x", "y", "vx", "vy", "hp"]) {
          if (e[key] === undefined) continue; // z. B. Projektile haben kein hp
          const f = fld(e[key]);
          if (f !== undefined) bad.push({ kind, index, field: key, value: f, uid: e.uid, defIndex: e.defIndex });
        }
        for (const key of ["dirX", "dirY", "radius", "speed", "age", "slowFactor"]) {
          if (key in e) {
            const v = fld(e[key]);
            if (v !== undefined) bad.push({ kind, index, field: key, value: v, uid: e.uid, defIndex: e.defIndex });
          }
        }
      };

      const snapshotBad = (st, bad) => {
        const first = bad[0];
        const ents = st.entities || [];
        const b = first.kind === "enemy" ? ents[first.index] : null;
        const near = [];
        if (b) {
          for (let j = Math.max(0, first.index - 3); j < Math.min(ents.length, first.index + 4); j++) {
            const e = ents[j];
            near.push({
              index: j,
              uid: e.uid,
              defIndex: e.defIndex,
              id: enemyNames[e.defIndex] ?? null,
              x: e.x,
              y: e.y,
              vx: e.vx,
              vy: e.vy,
              hp: e.hp,
              alive: e.alive,
              elite: e.elite,
              dirX: e.dirX,
              dirY: e.dirY,
              age: e.age,
            });
          }
        }
        const bosses = (st.bossState || []).map((bb, i) =>
          bb && bb.alive
            ? {
                index: i,
                x: bb.x,
                y: bb.y,
                hp: bb.hp,
                dirX: bb.dirX,
                dirY: bb.dirY,
                age: bb.age,
                farSeconds: bb.farSeconds,
              }
            : null,
        );
        const activeProj = (st.projectiles || [])
          .map((p, i) => (p.active ? { i, x: p.x, y: p.y, vx: p.vx, vy: p.vy, life: p.life, damage: p.damage, weaponId: p.weaponId, knockback: p.knockback } : null))
          .filter(Boolean);
        return {
          tick: st.tick.value,
          elapsedSimS: st.tick.value / 60,
          wallMs: Date.now() - S.startedAt,
          ticksChecked: S.ticks,
          bad,
          entity: b
            ? {
                index: first.index,
                uid: b.uid,
                defIndex: b.defIndex,
                id: enemyNames[b.defIndex] ?? null,
                x: b.x,
                y: b.y,
                vx: b.vx,
                vy: b.vy,
                hp: b.hp,
                radius: b.radius,
                speed: b.speed,
                dirX: b.dirX,
                dirY: b.dirY,
                age: b.age,
                alive: b.alive,
                elite: b.elite,
              }
            : null,
          soaSlot: b
            ? {
                index: first.index,
                x: st.soa.x[first.index],
                y: st.soa.y[first.index],
                vx: st.soa.vx[first.index],
                vy: st.soa.vy[first.index],
                hp: st.soa.hp[first.index],
                type: st.soa.type[first.index],
                flags: st.soa.flags[first.index],
                count: st.soa.count,
              }
            : null,
          near,
          bosses,
          activeProjectiles: activeProj.slice(0, 10),
          player: {
            px: st.px,
            py: st.py,
            soaX: st.playerSoa?.x?.[0],
            soaY: st.playerSoa?.y?.[0],
          },
          counts: {
            enemies: ents.length,
            bossesAlive: bosses.filter(Boolean).length,
            projectilesActive: activeProj.length,
            gems: st.gems?.gems?.length ?? null,
            weapons: st.weapons?.length ?? null,
          },
          moveParams: { ...st.moveParams },
          weapons: (st.weapons || []).map((w) => ({
            weaponId: w.weaponId,
            count: w.count,
            damage: w.damage,
            knockback: w.knockback,
            timer: w.timer,
          })),
          lastEvents: S.events.slice(),
          lastTicks: S.ticksRing.slice(),
        };
      };

      const scan = (st) => {
        const bad = [];
        // Spieler: Position + SoA-Spiegel.
        for (const [k, v] of [
          ["px", st.px],
          ["py", st.py],
          ["soa.x0", st.playerSoa?.x?.[0]],
          ["soa.y0", st.playerSoa?.y?.[0]],
        ]) {
          if (v !== undefined && !finite(v)) bad.push({ kind: "player", index: 0, field: k, value: String(v) });
        }
        const ents = st.entities || [];
        for (let i = 0; i < ents.length; i++) checkEntity(bad, "enemy", i, ents[i]);
        // Nur AKTIVE Boss-Slots (inaktive: null).
        const bosses = st.bossState || [];
        for (let i = 0; i < bosses.length; i++) {
          const bb = bosses[i];
          if (bb && bb.alive) checkEntity(bad, "boss", i, bb);
        }
        // Rechenketten-Kontext: Projektile und Gems schreiben zwar keine
        // Gegnerposition, verraten aber, ob der NaN aus dem Kampfpfad kommt.
        const projs = st.projectiles || [];
        for (let i = 0; i < projs.length; i++) {
          if (projs[i].active) checkEntity(bad, "projectile", i, projs[i]);
        }
        const gems = st.gems?.gems || [];
        for (let i = 0; i < gems.length; i++) checkEntity(bad, "gem", i, gems[i]);
        return bad;
      };

      const orig = proto.stepTick;
      proto.stepTick = function (alphaOverride) {
        const out = orig.call(this, alphaOverride);
        S.ticks++;
        // Je Tick genau ein kompakter Zustandsring (K2-Kontext).
        S.ticksRing.push({
          tick: this.tick.value,
          px: this.px,
          py: this.py,
          n: this.entities.length,
          proj: this.projectiles.filter((p) => p.active).length,
          gems: this.gems.gems.length,
        });
        if (S.ticksRing.length > 20) S.ticksRing.shift();
        if (!S.found) {
          const bad = scan(this);
          if (bad.length > 0) S.found = snapshotBad(this, bad);
        }
        return out;
      };

      return { ok: true, already: false, tick: src.tickNow() };
    },
    { enemyNames: enemyIds },
  );
  if (!installed.ok) throw new Error(`Instrumentierung fehlgeschlagen: ${installed.reason}`);

  // Für die Guard-Aussage (K4): nimmt der Render-Pfad je nicht-finite
  // Weltkoordinaten? Wir prüfen die Sim-Pixel → Meter selbst je Sample.
  const heightOk = async () => {
    return await page.evaluate(async () => {
      const s = globalThis.__lf3dSimBind?.source;
      if (!globalThis.__lfWF) globalThis.__lfWF = await import("/src/render3d/worldfield.ts");
      const px = (s?.px ?? 0) / 32;
      const py = (s?.py ?? 0) / 32;
      const h = globalThis.__lfWF.heightNearest(px, py);
      return { px, py, h, finite: Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(h) };
    });
  };

  const initial = await heightOk();
  if (!initial.finite) result.guardInputNonFinite = 1;

  const t0 = Date.now();
  if (MODE === "replay") {
    // Determinismus: nur die Probe treibt die Sim (feste Tick-Folge, Seed 90210).
    await page.evaluate(() => {
      const proto = Object.getPrototypeOf(globalThis.__lf3dSimBind.source);
      proto.advance = () => {};
    });
    let spawned = false;
    let nextTo = 500;
    while (true) {
      const cur = await page.evaluate(() => globalThis.__lf3dSimBind.source.tickNow());
      if (BURST_COUNT > 0 && !spawned && cur >= BURST_AFTER) {
        // Erzwungene Randbedingung (Muster perf-Probe): dichter Schwarm am
        // Spawn-Ring. Der Bot-Drift allein bleibt durch den Waffen-Auto-Bot
        // dünn (≤ 15 lebende Gegner in 20 min), der Endgame-Burst ist der
        // belegte Stressfall (855k NaN-Höhenaufrufe in der Perf-Lane).
        result.burst = await page.evaluate((n) => {
          const s = globalThis.__lf3dSimBind.source;
          for (let i = 0; i < n; i++) {
            const a = (i / Math.max(1, n)) * Math.PI * 2;
            const r = 420 + ((i * 37) % 160);
            s.spawnAt("bog_rat", s.px + Math.cos(a) * r, s.py + Math.sin(a) * r);
          }
          return { requested: n, tick: s.tickNow(), entities: s.entities.length, alive: s.aliveCount };
        }, BURST_COUNT);
        spawned = true;
        nextTo = (result.burst.tick ?? nextTo) + 500;
      }
      const to = Math.min(nextTo, TARGET_TICKS);
      if (to <= cur) {
        if (cur >= TARGET_TICKS) break;
        nextTo = cur + 500;
        continue;
      }
      const step = await page.evaluate(
        ({ toTick }) => {
          const s = globalThis.__lf3dSimBind.source;
          const S = globalThis.__nanState;
          while (s.tickNow() < toTick && !S.found) s.stepTick();
          return { tick: s.tickNow(), found: S.found, ticks: S.ticks };
        },
        { toTick: to },
      );
      result.ticksChecked = step.ticks;
      if (step.found || step.tick >= TARGET_TICKS) break;
      nextTo = to + 500;
    }
  } else {
    const limit = MINUTES * 60 * 1000;
    let lastSample = 0;
    while (Date.now() - t0 < limit) {
      const s = await page.evaluate(async () => {
        const src = globalThis.__lf3dSimBind?.source;
        const S = globalThis.__nanState;
        const h = await (async () => {
          if (!globalThis.__lfWF) globalThis.__lfWF = await import("/src/render3d/worldfield.ts");
          const px = (src?.px ?? 0) / 32;
          const py = (src?.py ?? 0) / 32;
          const hv = globalThis.__lfWF.heightNearest(px, py);
          return { px, py, hv, ok: Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(hv) };
        })();
        return {
          tick: src?.tickNow?.() ?? null,
          frame: window.__lf3d?.info?.render?.frame ?? null,
          px: src?.px ?? null,
          py: src?.py ?? null,
          enemies: src?.entities?.length ?? null,
          bossesAlive: (src?.bossState ?? []).filter((b) => b && b.alive).length,
          running: !!src && !!window.__lf3d,
          ticksChecked: S?.ticks ?? 0,
          found: S?.found ?? null,
          h,
        };
      });
      if (!s.h.ok) result.guardInputNonFinite = (result.guardInputNonFinite ?? 0) + 1;
      const tRel = Math.round((Date.now() - t0) / 1000);
      if (tRel - lastSample >= 2 || result.samples.length === 0) {
        lastSample = tRel;
        result.samples.push({
          t: tRel,
          tick: s.tick,
          frame: s.frame,
          px: s.px == null ? null : Math.round(s.px * 10) / 10,
          py: s.py == null ? null : Math.round(s.py * 10) / 10,
          enemies: s.enemies,
          bossesAlive: s.bossesAlive,
          h: Math.round(s.h.hv * 1000) / 1000,
          ticksChecked: s.ticksChecked,
        });
      }
      if (s.found) {
        result.found = s.found;
        break;
      }
    }
  }

  if (MODE === "replay") {
    result.found = await page.evaluate(() => globalThis.__nanState.found);
    result.ticksChecked = await page.evaluate(() => globalThis.__nanState.ticks);
  } else {
    result.ticksChecked = await page.evaluate(() => globalThis.__nanState?.ticks ?? 0);
    result.found = result.found ?? (await page.evaluate(() => globalThis.__nanState?.found ?? null));
  }

  // Loop-Leben: Frame-Zähler über 1,5 s (nur drift sinnvoll; replay hält
  // advance an, der Frame zählt trotzdem weiter).
  const f0 = await page.evaluate(() => window.__lf3d?.info?.render?.frame ?? null);
  await new Promise((r) => setTimeout(r, 1500));
  const f1 = await page.evaluate(() => window.__lf3d?.info?.render?.frame ?? null);
  result.loop = {
    framesStart: f0,
    framesEnd: f1,
    framesAdded: f0 != null && f1 != null ? f1 - f0 : null,
    loopAlive: f0 != null && f1 != null && f1 > f0,
  };
  result.finalTick = await page.evaluate(() => globalThis.__lf3dSimBind?.source?.tickNow?.() ?? null);
  result.guardInputNoneFiniteSamples = result.guardInputNonFinite ?? 0;
  result.durationS = Math.round((Date.now() - t0) / 1000);

  await page.screenshot({ path: OUT_PNG }).catch(() => {});
  result.png = OUT_PNG;
} catch (err) {
  result.error = String(err?.stack ?? err);
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
  writeFileSync(OUT_JSON, JSON.stringify(result, null, 2));
  const f = result.found;
  console.log(
    JSON.stringify(
      {
        mode: MODE,
        tag: TAG,
        renderer: result.renderer,
        durationS: result.durationS,
        ticksChecked: result.ticksChecked,
        finalTick: result.finalTick,
        found: f
          ? {
              tick: f.tick,
              entity: f.entity,
              bad: f.bad.slice(0, 6),
              player: f.player,
              counts: f.counts,
              lastEvents: f.lastEvents.slice(-5),
            }
          : null,
        loop: result.loop,
        guardInputNonFinite: result.guardInputNoneFiniteSamples,
        jsErrors: result.jsErrors.length,
        error: result.error ?? null,
        json: OUT_JSON,
      },
      null,
      2,
    ),
  );
}
