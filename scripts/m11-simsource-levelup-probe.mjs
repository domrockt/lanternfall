#!/usr/bin/env node
/**
 * m11-simsource-levelup-probe.mjs — Lane m11-render3d-simsource-levelup (K4).
 *
 * Level-Up-Runde im ECHTEN Bind-Pfad: die Probe fährt die echte Sim-Kette
 * (SimBindSource, src/render3d/simSource.ts, Seed 90210) tick-weise, füttert
 * den deterministischen XP-Hook (`grantXp` → echte applyXp-SSOT) und
 * verdrahtet den Ereignispfad live wie im Spiel:
 *
 *   SimBindSource.stepTick → grantXp → events (SimEventRing, LEVEL_UP)
 *     → drain je Tick → PowerupsLayer.onSimEvent → consumeLevelUp
 *       (generateOffers + erstes Angebot — echte Progressions-Kette)
 *
 * GEGENPROBE: der bisherige direkte Pfad (je Level-Up GENAU EIN
 * `applyOneLevelUp`, derselbe Angebots-RNG-Seed) muss in Grant-MENGE und
 * -IDs bitgleich bleiben — nur der Weg dahin ändert sich.
 *
 * Läuft OHNE Browser und OHNE flock: reine Sim-/Progressions-Logik, keine
 * FPS-/Echtzeit-Messung (Layer ohne Render-Pfad, Textur neutral injiziert).
 * TS-Importe über vite ssrLoadModule (Muster m11-render3d-simelite-probe).
 *
 * Tore (alle PASS = 0): JS-Fehler, Bitgleichheit passives+weapons,
 * levelUpsConsumed === levelUpsEmitted, ring.dropped === 0, Ring nach Drain leer.
 *
 * Aufruf: node scripts/m11-simsource-levelup-probe.mjs
 */
import * as THREE from "three";
import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-simsource-levelup");
const EVIDENCE = join(EVIDENCE_DIR, "probe.json");

const SEED = 90210; // SIM_BIND_SEED
const ROUNDS = 6;
const TICKS_PER_ROUND = 300; // 5 s Spielzeit je Runde (60 Hz)

const log = (m) => console.log(`[m11-simsource-levelup] ${m}`);

const vite = await createServer({
  root: REPO,
  configFile: join(REPO, "vite.config.ts"),
  logLevel: "silent",
  server: { middlewareMode: true },
});

let jsErrors = 0;
try {
  const { createSimBindSource } = await vite.ssrLoadModule("/src/render3d/simSource.ts");
  const { POWERUP_OFFER_SEED, PowerupsLayer } = await vite.ssrLoadModule("/src/render3d/powerups.ts");
  const { applyOneLevelUp } = await vite.ssrLoadModule("/src/sim/systems-progression.ts");
  const { xpToNext } = await vite.ssrLoadModule("/src/sim/systems-waves.ts");
  const { SeededRng } = await vite.ssrLoadModule("/src/logic/rng.ts");

  // ── Live-Verdrahtung (echter Bind-Pfad) ────────────────────────────────────
  const src = createSimBindSource(SEED);
  const layer = new PowerupsLayer(new THREE.Scene(), {
    texture: new THREE.Texture(), // Node-Pfad: neutrale Textur (Muster Test)
    heightAt: () => 0,
    offerSeed: POWERUP_OFFER_SEED,
  });
  // Referenz: bisheriger direkter Pfad — je Level-Up ein applyOneLevelUp,
  // derselbe Angebots-RNG-Seed wie der Layer.
  let direct = { weapons: [], passives: [] };
  const directRng = new SeededRng(POWERUP_OFFER_SEED);

  const rounds = [];
  for (let r = 1; r <= ROUNDS; r++) {
    for (let t = 0; t < TICKS_PER_ROUND; t++) {
      src.stepTick();
      src.events.drain(layer); // Live-Pfad: Ring je Tick drainieren
    }
    // Runde 4: ZWEI Stufen auf einmal → Mehrfach-Ereignis im selben Tick.
    const levels = r === 4 ? 2 : 1;
    let amount = 0;
    for (let l = 0; l < levels; l++) amount += xpToNext(src.level + l);
    src.grantXp(amount);
    // Je Event GENAU EIN Referenz-Dispatch (Menge/IDs müssen bitgleich sein).
    const events = src.events.count;
    src.events.drain(layer);
    for (let i = 0; i < events; i++) direct = applyOneLevelUp(direct, 1, directRng);

    rounds.push({
      round: r,
      tick: src.tick.value,
      level: src.level,
      levelUpEventsThisRound: events,
      passives: layer.build.passives.map((p) => ({ ...p })),
      weapons: layer.build.weapons.map((w) => ({ ...w })),
      grantsTotal: layer.grantsTotal,
      levelUpsConsumed: layer.levelUpsConsumed,
    });
    log(`Runde ${r}: tick=${src.tick.value} level=${src.level} events=${events} grants=${layer.grantsTotal}`);
  }

  // ── Tore ───────────────────────────────────────────────────────────────────
  const bitgleichPassives = JSON.stringify(layer.build.passives) === JSON.stringify(direct.passives);
  const bitgleichWeapons = JSON.stringify(layer.build.weapons) === JSON.stringify(direct.weapons);
  const gates = {
    jsErrors: 0, // keine Exception im ganzen Lauf (try/catch unten)
    bitgleichPassives,
    bitgleichWeapons,
    grantsCountMatch: layer.levelUpsConsumed === src.levelUpsEmitted,
    ringDroppedZero: src.events.dropped === 0,
    ringDrained: src.events.count === 0,
  };
  const allPass = Object.values(gates).every((v) => v === true || v === 0);

  const result = {
    lane: "m11-render3d-simsource-levelup",
    seed: SEED,
    rounds,
    totals: {
      levelUpsEmitted: src.levelUpsEmitted,
      levelUpsConsumed: layer.levelUpsConsumed,
      grantsTotal: layer.grantsTotal,
      ringDropped: src.events.dropped,
    },
    direct: { passives: direct.passives, weapons: direct.weapons },
    gates,
    allPass,
  };

  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2));
  log(`Beleg: ${EVIDENCE}`);
  log(allPass ? "PASS — alle Tore grün" : `FAIL — Tore: ${JSON.stringify(gates)}`);
  process.exitCode = allPass ? 0 : 1;
} catch (e) {
  jsErrors++;
  console.error(`[m11-simsource-levelup] JS-Fehler: ${e?.stack ?? e}`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(EVIDENCE, JSON.stringify({ lane: "m11-render3d-simsource-levelup", jsErrors, error: String(e) }, null, 2));
  process.exitCode = 1;
} finally {
  await vite.close();
}
