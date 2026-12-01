#!/usr/bin/env node
/**
 * m11-waffenparitaet-probe.mjs — Lane m11-render3d-waffenparitaet-v1 (K0/K4).
 *
 * EIN Messwerkzeug fuer Vorher/Nachher. Spielermodus (`?sim=bind`-Default),
 * 3 Seeds (101/202/404), 2:00 Laufzeit, Sichtfeld 640x360 UND 1280x720.
 *
 * Messung je Waffe (Kern von K0: "welcher Pfad ist im Default-Build aktiv?"):
 *  - projectiles / homingProjectiles: an `spawnProjectile` gezaehlt (Homing =
 *    Projektil hat beim Start einen Ziel-Anker). Flail/frost/storm/lantern
 *    MUESSEN im Spielermodus 0 sein (v1-Definition ohne `speed`).
 *  - directHits / directKills: an `hitEnemyDirect` gezaehlt (Nahbereich/Puls).
 *  - hitEvents + Treffer-Distanz (Mittel/Max ab Spieler): belegt "Nahbereich"
 *    (flail <= radius+Gegnerradius, frost <= Radius) vs. "Flugbahn".
 *  - kills / killsOutside: Todes-uid ohne removeAt (Recycling zaehlt nicht),
 *    Zuordnung ueber den letzten gemeldeten Treffer (`emitHit`/`hitEnemyDirect`).
 *
 * Abnahme-Kennzahlen (gleich wie Lane entry-sicht-dichte, damit vergleichbar):
 *  - Kills ausserhalb des Bildes (Anteil, 3 Seeds gepoolt, 640x360 player)
 *  - Gegner im Bild bei 1:00 (1-s-Samples, Mittel der 3 Seeds)
 *  - TTK Tier-0 ab Erstkontakt (erste hp-Abnahme -> Tod) UND ab Spawn
 *
 * Aufruf:
 *   node scripts/m11-waffenparitaet-probe.mjs --tag vorher|nachher [--out <json>]
 * Kein WebGL, keine flock-Sperre (reine Sim-Ticks im Browser-JS).
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0) return process.argv[i + 1] ?? true;
  return fallback;
}

const TAG = arg("tag", "vorher");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-waffenparitaet-v1");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));
const SEEDS = [101, 202, 404];
const VIEWS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "1280x720", w: 1280, h: 720 },
];
const RUN_SECONDS = 120;
const RUN_TICKS = RUN_SECONDS * 60;
const VITE_PORT = 5400 + Math.floor(Math.random() * 80);
const log = (m) => console.log(`[waffenparitaet-probe] ${m}`);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

async function waitFor(url, tries, ms) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`waitFor: ${url} nicht erreichbar (${tries} Versuche)`);
}

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { ENEMY_LIST } from "/src/data/enemies.ts";
import { SIM_TICK_STEP } from "/src/sim/clock.ts";
import { setGameView } from "/src/config.ts";

const RUN_TICKS = ${RUN_TICKS};
const COVER_TICKS = 60 * 60;
const SAMPLE_EVERY = 60;
const W1 = 60 * 60;

function hashInt(h, v) {
  h ^= v | 0;
  return Math.imul(h, 0x01000193) >>> 0;
}

// Abdeckungs-Build (K0 "je Waffe"): alle 6 Waffen auf L4 (storm hat dort
// chain=2, also Kettenblitz-Pflicht). Wird als Annahme-Ziel registriert — der
// Rebuild-Pfad (effectiveBuild) zieht ihn wie im Entry, kein Sonderpfad.
const COVER_WEAPONS = ["ember", "flail", "frost", "thorn", "storm", "lantern"];
const COVER_BUILD = { weapons: COVER_WEAPONS.map((id) => ({ id, level: 4 })), passives: [] };

function runOne(seed, vw, vh, opts) {
  setGameView(vw, vh, 1);
  const src = createSimBindSource(seed, { combat: "player" });
  if (opts && opts.cover) {
    src.chestRewardTarget = { getBuild: () => COVER_BUILD, setBuild: () => {} };
    src.stepTick(); // Build-Referenz greift im naechsten stepCombat
  }

  // ── Per-Waffe-Instrumentierung (nur Beobachtung, kein Eingriff) ──────────
  const per = new Map();
  const ws = (id) => {
    let s = per.get(id);
    if (!s) {
      s = {
        id, projectiles: 0, homingProjectiles: 0, directHits: 0, directKills: 0,
        hitEvents: 0, hitDistSum: 0, hitDistN: 0, hitDistMax: 0,
        kills: 0, killsOutside: 0,
      };
      per.set(id, s);
    }
    return s;
  };
  const origSpawn = src.spawnProjectile.bind(src);
  src.spawnProjectile = function (w, angle, bossFocus, ...rest) {
    const s = ws(w.weaponId);
    const inactive = src.projectiles.filter((q) => !q.active);
    // ALLE Argumente weiterreichen (spec = Homing/Leben/Radius, aimMargin):
    // ein Wrapper, der sie schluckt, misst einen anderen Pfad als das Spiel.
    const ok = origSpawn(w, angle, bossFocus, ...rest);
    s.projectiles++;
    if (ok) {
      const p = inactive.find((q) => q.active) ?? src.projectiles[src.projectiles.length - 1];
      if (p && p.weaponId === w.weaponId && p.target) s.homingProjectiles++;
    }
    return ok;
  };
  const origDirect = src.hitEnemyDirect.bind(src);
  src.hitEnemyDirect = function (e, w) {
    const s = ws(w.weaponId);
    s.directHits++;
    const wasAlive = e.hp;
    const res = origDirect(e, w);
    if (wasAlive > 0 && e.hp <= 0) s.directKills++;
    lastWeapon.set(e.uid, w.weaponId);
    return res;
  };
  const origEmit = src.emitHit.bind(src);
  src.emitHit = function (e, dmg, wid) {
    const s = ws(wid);
    s.hitEvents++;
    const d = Math.hypot(e.x - src.px, e.y - src.py);
    s.hitDistSum += d;
    s.hitDistN++;
    if (d > s.hitDistMax) s.hitDistMax = d;
    lastWeapon.set(e.uid, wid);
    return origEmit(e, dmg, wid);
  };

  const lastWeapon = new Map();
  const recycled = new Set();
  const origRemove = src.removeAt;
  src.removeAt = function (idx) {
    const e = this.entities[idx];
    if (e) recycled.add(e.uid);
    return origRemove.call(this, idx);
  };

  const TICKS = (opts && opts.ticks) || RUN_TICKS;
  const active = new Map();
  const kills = [];
  const samples = [];
  let observed = 0;
  let recycledObserved = 0;
  let h = 0x811c9dc5;

  for (let tick = 1; tick <= TICKS; tick++) {
    src.stepTick();
    const ents = src.entities;
    h = hashInt(h, ents.length);
    h = hashInt(h, Math.round(src.px * 100));
    h = hashInt(h, Math.round(src.py * 100));
    const seen = new Set();
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      seen.add(e.uid);
      h = hashInt(h, e.uid);
      h = hashInt(h, e.defIndex);
      h = hashInt(h, Math.round(e.x * 100));
      h = hashInt(h, Math.round(e.y * 100));
      h = hashInt(h, Math.round(e.hp * 100));
      let r = active.get(e.uid);
      if (!r) {
        r = { uid: e.uid, defIndex: e.defIndex, elite: e.elite === true, spawnTick: tick, firstHitTick: null, hp0: e.hp, hp: e.hp, x: e.x, y: e.y };
        active.set(e.uid, r);
        observed++;
      } else {
        if (e.hp < r.hp && r.firstHitTick === null) r.firstHitTick = tick;
        r.hp = e.hp;
        r.x = e.x;
        r.y = e.y;
      }
    }
    for (const r of active.values()) {
      if (seen.has(r.uid)) continue;
      active.delete(r.uid);
      if (recycled.has(r.uid)) { recycledObserved++; continue; }
      const wid = lastWeapon.get(r.uid) ?? "unknown";
      const outside = Math.abs(r.x - src.px) > vw / 2 || Math.abs(r.y - src.py) > vh / 2;
      const k = {
        uid: r.uid, defIndex: r.defIndex, tier: ENEMY_LIST[r.defIndex].tier,
        elite: r.elite, weapon: wid, deathTick: tick,
        ttkSpawn: (tick - r.spawnTick) * SIM_TICK_STEP,
        ttkContact: r.firstHitTick === null ? null : (tick - r.firstHitTick) * SIM_TICK_STEP,
        outside, x: r.x, y: r.y,
      };
      kills.push(k);
      const s = ws(wid);
      s.kills++;
      if (outside) s.killsOutside++;
    }
    if (tick % SAMPLE_EVERY === 0) {
      let inView = 0;
      for (const e of ents) {
        if (Math.abs(e.x - src.px) <= vw / 2 && Math.abs(e.y - src.py) <= vh / 2) inView++;
      }
      samples.push({ tick, inView, alive: ents.length });
    }
  }

  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const t0 = kills.filter((k) => k.tier === 0);
  const ttContact = t0.filter((k) => k.ttkContact !== null).map((k) => Math.round(k.ttkContact * 1000) / 1000);
  const ttSpawn = t0.map((k) => Math.round(k.ttkSpawn * 1000) / 1000);
  const outKills = kills.filter((k) => k.outside).length;
  const at = (t) => samples.find((s) => s.tick === t)?.inView ?? null;

  const weapons = {};
  for (const s of per.values()) {
    weapons[s.id] = {
      projectiles: s.projectiles,
      homingProjectiles: s.homingProjectiles,
      directHits: s.directHits,
      directKills: s.directKills,
      hitEvents: s.hitEvents,
      hitDistMean: s.hitDistN ? Math.round((s.hitDistSum / s.hitDistN) * 10) / 10 : null,
      hitDistMax: s.hitDistN ? Math.round(s.hitDistMax * 10) / 10 : null,
      kills: s.kills,
      killsOutside: s.killsOutside,
    };
  }

  return {
    seed,
    view: vw + "x" + vh,
    combatMode: src.combatMode ?? null,
    weaponsAtStart: (src.weapons ?? []).map((w) => w.weaponId),
    weaponsAtEnd: (src.weapons ?? []).map((w) => w.id + ":" + w.weaponId),
    tick: src.tick.value,
    cover: !!(opts && opts.cover),
    killsTotal: kills.length,
    killsTier0: t0.length,
    killsPerMin: kills.length / (TICKS / 60 / 60),
    killsOutside: outKills,
    killsOutsideShare: kills.length ? outKills / kills.length : null,
    killsByWeapon: per.size ? Object.fromEntries(
      [...per.values()].map((s) => [s.id, { kills: s.kills, outside: s.killsOutside }]),
    ) : {},
    unattributedKills: kills.filter((k) => k.weapon === "unknown").length,
    ttkTier0Contact: { median: median(ttContact), mean: mean(ttContact), n: ttContact.length, values: ttContact },
    ttkTier0Spawn: { median: median(ttSpawn), mean: mean(ttSpawn), n: ttSpawn.length },
    lebendeImBild: { mean: mean(samples.map((s) => s.inView)), at60: at(W1), meanAlive: mean(samples.map((s) => s.alive)) },
    weapons,
    fingerprint: h.toString(16).padStart(8, "0"),
  };
}

window.__lf3dWaffenProbe = { runOne, COVER_TICKS };
</script></body></html>`;

const result = {
  script: "scripts/m11-waffenparitaet-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  seeds: SEEDS,
  views: VIEWS.map((v) => v.name),
  window: `0:00-${RUN_SECONDS / 60}:00 (Tick fuer Tick), Modus player`,
  method: {
    path: "spawnProjectile-Wrap (Projektil/Homing) vs hitEnemyDirect-Wrap (Direkt/Nahbereich)",
    kill: "uid verschwindet ohne removeAt (Recycling zaehlt nicht)",
    attribution: "letzter gemeldeter Treffer (emitHit/hitEnemyDirect); ohne Treffer 'unknown'",
    ttkContact: "erste beobachtete hp-Abnahme -> Tod (Tier-0)",
    lebendeImBild: "|x-px| <= vw/2 && |y-py| <= vh/2, 1-s-Samples, Mittel ueber den Lauf",
    viewBinding: "setGameView(vw, vh, 1) vor createSimBindSource",
    fingerprint: "FNV-1a ueber Tick/px/py + je Gegner uid/defIndex/x/y/hp",
  },
  gatesFixed: {
    note: "VOR dem Fix festgeschrieben (K0); im Nachher-Lauf unveraendert angewandt.",
    offscreenShare: { soll: "<= 0.30", ref: "70,6 % (Lane entry-spielerkampf K4/K5a)" },
    viewAt60Mean: { soll: ">= 3 (Mittel 3 Seeds)", ref: "0,15 (dito)" },
    ttkContact: { soll: "1,27 .. 2,11 s (+-25 % von 1,69 s)", ref: "1,69 s Erstkontakt->Tod, Lead-Entscheidung #32688" },
    pathParity: {
      soll: "flail/frost/storm/lantern projectiles == 0; thorn projectiles > 0 & homing == 0; ember homing > 0",
      ref: "src/data/weapons.ts (speed nur ember/thorn) + CombatSystem v1 fireFlail/fireFrost/fireThorn/fireStorm/fireLantern",
    },
    hitBand: {
      soll: "flail hitDistMax <= 110 (94+16), frost hitDistMax <= 84 (78+6)",
      ref: "weapons.ts L8 radius 94 / 78",
    },
  },
  jsErrors: [],
  runs: [],
  coverage: [],
  pooled: {},
  gates: {},
  gatesPass: null,
  pass: false,
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const server = spawn("npx", ["vite", "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO, stdio: "ignore",
});

try {
  await waitFor(`http://127.0.0.1:${VITE_PORT}/`, 120, 500);
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`); });
  await page.route("**/probe.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  await page.goto(`http://127.0.0.1:${VITE_PORT}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction("window.__lf3dWaffenProbe", null, { timeout: 60000 });

  for (const view of VIEWS) {
    for (const seed of SEEDS) {
      const run = await page.evaluate(([s, vw, vh]) => window.__lf3dWaffenProbe.runOne(s, vw, vh), [seed, view.w, view.h]);
      result.runs.push(run);
      const wsum = Object.entries(run.weapons)
        .map(([k, v]) => `${k}:p${v.projectiles}/h${v.homingProjectiles}/d${v.directHits}/k${v.kills}`)
        .join(" ");
      log(`${view.name} seed=${seed}: kills=${run.killsTotal} outside=${run.killsOutsideShare?.toFixed(3)} `
        + `at60=${run.lebendeImBild.at60} ttkC=${run.ttkTier0Contact.median} (n=${run.ttkTier0Contact.n}) unattr=${run.unattributedKills}`);
      log(`   ${wsum}`);
    }
  }

  // Abdeckungs-Laeufe (K0/K4 "je Waffe"): alle 6 Waffen L4, 60 s, 640x360,
  // gleiche Seeds. Nur fuer Pfad-Paritaet je Waffe (nicht fuer die Gates).
  for (const seed of SEEDS) {
    const run = await page.evaluate(
      ([s, vw, vh]) => window.__lf3dWaffenProbe.runOne(s, vw, vh, { cover: true, ticks: 60 * 60 }),
      [seed, 640, 360],
    );
    result.coverage.push(run);
    const wsum = Object.entries(run.weapons)
      .map(([k, v]) => `${k}:p${v.projectiles}/h${v.homingProjectiles}/d${v.directHits}/k${v.kills}`)
      .join(" ");
    log(`COVER 640x360 seed=${seed}: kills=${run.killsTotal} outside=${run.killsOutsideShare?.toFixed(3)} ${wsum}`);
  }
  await browser.close();

  for (const view of VIEWS) {
    const rs = result.runs.filter((r) => r.view === view.name);
    const kills = rs.reduce((a, r) => a + r.killsTotal, 0);
    const outside = rs.reduce((a, r) => a + r.killsOutside, 0);
    const ttAll = rs.flatMap((r) => r.ttkTier0Contact.values);
    const perWeapon = {};
    for (const r of rs) {
      for (const [id, w] of Object.entries(r.weapons)) {
        const t = perWeapon[id] ?? (perWeapon[id] = {
          projectiles: 0, homingProjectiles: 0, directHits: 0, directKills: 0,
          hitEvents: 0, kills: 0, killsOutside: 0, distMax: 0, distMean: [],
        });
        for (const k of ["projectiles", "homingProjectiles", "directHits", "directKills", "hitEvents", "kills", "killsOutside"]) {
          t[k] += w[k];
        }
        if (w.hitDistMax !== null) t.distMax = Math.max(t.distMax, w.hitDistMax);
        if (w.hitDistMean !== null) t.distMean.push(w.hitDistMean);
      }
    }
    for (const t of Object.values(perWeapon)) t.distMean = mean(t.distMean);
    result.pooled[view.name] = {
      killsTotal: kills,
      killsPerMin: kills / (3 * RUN_SECONDS / 60),
      killsOutsideShare: kills ? outside / kills : null,
      viewAt60Mean: mean(rs.map((r) => r.lebendeImBild.at60)),
      viewMean: mean(rs.map((r) => r.lebendeImBild.mean)),
      ttkContactMedian: median(ttAll),
      ttkContactValues: ttAll,
      ttkSpawnMedianJeSeed: rs.map((r) => r.ttkTier0Spawn.median),
      unattributedKills: rs.reduce((a, r) => a + r.unattributedKills, 0),
      weaponsAtStart: rs.map((r) => r.weaponsAtStart.join(",")),
      weaponsAtEnd: rs.map((r) => r.weaponsAtEnd.join(",")),
      perWeapon,
      fingerprints: Object.fromEntries(rs.map((r) => [r.seed, r.fingerprint])),
    };
  }
  if (result.coverage.length) {
    const perWeapon = {};
    for (const r of result.coverage) {
      for (const [id, w] of Object.entries(r.weapons)) {
        const t = perWeapon[id] ?? (perWeapon[id] = {
          projectiles: 0, homingProjectiles: 0, directHits: 0, directKills: 0,
          hitEvents: 0, kills: 0, killsOutside: 0, distMax: 0, distMean: [],
        });
        for (const k of ["projectiles", "homingProjectiles", "directHits", "directKills", "hitEvents", "kills", "killsOutside"]) t[k] += w[k];
        if (w.hitDistMax !== null) t.distMax = Math.max(t.distMax, w.hitDistMax);
        if (w.hitDistMean !== null) t.distMean.push(w.hitDistMean);
      }
    }
    for (const t of Object.values(perWeapon)) t.distMean = mean(t.distMean);
    result.coveragePooled = {
      build: "alle 6 Waffen L4, 60 s, 640x360, 3 Seeds",
      perWeapon,
      killsOutsideShare: (() => {
        const k = result.coverage.reduce((a, r) => a + r.killsTotal, 0);
        const o = result.coverage.reduce((a, r) => a + r.killsOutside, 0);
        return k ? o / k : null;
      })(),
      viewAt60Mean: mean(result.coverage.map((r) => r.lebendeImBild.at60)),
      ttkContactMedian: median(result.coverage.flatMap((r) => r.ttkTier0Contact.values)),
    };
  }

  result.pass = result.jsErrors.length === 0;
} finally {
  server.kill("SIGTERM");
}

// Gates immer ausweisen (K0: Ist-Stand gegen die festgeschriebenen Soll-Werte;
// K4: derselbe Code, keine nachtraegliche Anpassung).
const p = result.pooled["640x360"] ?? null;
if (p) {
  // Pfad-Paritaet: Summe aus realistischen Laeufen UND Abdeckungs-Build
  // (alle 6 Waffen L4) — im realistischen Build fehlen thorn/storm je nach
  // Seed, im Abdeckungs-Build kommen Nahkampf-Waffen selten in Reichweite.
  const cw = result.coveragePooled?.perWeapon ?? {};
  const merged = {};
  for (const src of [p.perWeapon, cw]) {
    for (const [id, w] of Object.entries(src)) {
      const t = merged[id] ?? (merged[id] = {
        projectiles: 0, homingProjectiles: 0, directHits: 0, directKills: 0,
        hitEvents: 0, kills: 0, killsOutside: 0, distMax: 0,
      });
      for (const k of ["projectiles", "homingProjectiles", "directHits", "directKills", "hitEvents", "kills", "killsOutside"]) t[k] += w[k];
      if (w.distMax != null) t.distMax = Math.max(t.distMax, w.distMax);
    }
  }
  const pw = merged;
  const g = {
    offscreenShareLe30: { soll: "<= 0.30", ist: p.killsOutsideShare },
    viewAt60MeanGe3: { soll: ">= 3", ist: p.viewAt60Mean },
    ttkContactIn25Pct: { soll: "1.27 .. 2.11", ist: p.ttkContactMedian },
    flailNoProjectile: { soll: "flail projectiles == 0", ist: pw.flail?.projectiles ?? null },
    frostNoProjectile: { soll: "frost projectiles == 0", ist: pw.frost?.projectiles ?? null },
    stormNoProjectile: { soll: "storm projectiles == 0", ist: pw.storm?.projectiles ?? null },
    lanternNoProjectile: { soll: "lantern projectiles == 0", ist: pw.lantern?.projectiles ?? null },
    thornFanNoHoming: { soll: "thorn projectiles > 0, homing == 0", ist: pw.thorn ? `${pw.thorn.projectiles}/${pw.thorn.homingProjectiles}` : null },
    emberHoming: { soll: "ember homing > 0", ist: pw.ember?.homingProjectiles ?? null },
    flailHitBand: { soll: "<= 110 px", ist: pw.flail?.distMax ?? null },
    frostHitBand: { soll: "<= 84 px", ist: pw.frost?.distMax ?? null },
    jsErrors0: { soll: "0", ist: result.jsErrors.length },
  };
  g.offscreenShareLe30.pass = p.killsOutsideShare !== null && p.killsOutsideShare <= 0.3;
  g.viewAt60MeanGe3.pass = p.viewAt60Mean !== null && p.viewAt60Mean >= 3;
  g.ttkContactIn25Pct.pass = p.ttkContactMedian !== null && p.ttkContactMedian >= 1.27 && p.ttkContactMedian <= 2.11;
  g.flailNoProjectile.pass = g.flailNoProjectile.ist === 0;
  g.frostNoProjectile.pass = g.frostNoProjectile.ist === 0;
  g.stormNoProjectile.pass = g.stormNoProjectile.ist === 0;
  g.lanternNoProjectile.pass = g.lanternNoProjectile.ist === 0;
  g.thornFanNoHoming.pass = pw.thorn ? pw.thorn.projectiles > 0 && pw.thorn.homingProjectiles === 0 : false;
  g.emberHoming.pass = (pw.ember?.homingProjectiles ?? 0) > 0;
  g.flailHitBand.pass = pw.flail?.distMax != null && pw.flail.distMax <= 110;
  g.frostHitBand.pass = pw.frost?.distMax != null && pw.frost.distMax <= 84;
  g.jsErrors0.pass = result.jsErrors.length === 0;
  result.gates = g;
  result.gatesPass = Object.values(g).every((x) => x.pass === true);
  result.pass = result.pass && result.gatesPass;
}

mkdirSync(EVIDENCE, { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON -> ${OUT}`);
for (const [view, p] of Object.entries(result.pooled)) {
  log(`${view}: kills/min=${p.killsPerMin?.toFixed(1)} outside=${p.killsOutsideShare?.toFixed(3)} `
    + `view60=${p.viewAt60Mean?.toFixed(2)} ttkContact=${p.ttkContactMedian} unattr=${p.unattributedKills}`);
  for (const [id, w] of Object.entries(p.perWeapon)) {
    log(`  ${id}: proj=${w.projectiles} homing=${w.homingProjectiles} direct=${w.directHits} `
      + `kills=${w.kills} (aus=${w.killsOutside}) dist=${w.distMean}/${w.distMax}`);
  }
}
if (result.gatesPass !== null) {
  log(`gatesPass=${result.gatesPass}`);
  for (const [k, v] of Object.entries(result.gates)) log(`  ${v.pass ? "PASS" : "FAIL"} ${k}: ${v.soll} ist=${v.ist}`);
}
log(`jsErrors=${result.jsErrors.length}`);
process.exit(0);
