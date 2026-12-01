/**
 * m11-render3d-entry-spielerinput: Vertrag der Spieler-Eingabe im Bind-Entry.
 *
 * Befund (K0, requests.md 2026-12-01): Der 3D-Entry (?sim=bind,
 * combatMode "player") fährt den Spieler mit der Bot-Kreisbahn
 * (simSource.ts BOT_TURN/BOT_SPEED_PX) — es gibt keine Eingangsverkabelung,
 * der Spieler kann sich nicht bewegen/ausweichen/positionieren.
 *
 * Gepinnt (K0, Vorher-Pin):
 * 1. Ohne Eingabe ist die Spielerposition nach 600 Ticks bitgleich zum
 *    bisherigen Bot-Pfad (Ist-Stand vor dem Fix, Seed 90210).
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  normalizePlayerInput,
} from "../src/render3d/simSource";
import { CHARACTERS } from "../src/data/characters";
import { WORLD_SIZE } from "../src/config";

/** Ein fester Sim-Tick = 1/60 s (SIM_TICK_HZ). */
const TICKS_PER_SECOND = 60;

/** Vorher-Pin K0: Bot-Pfad ohne Eingabe, Spielermodus, 600 Ticks. */
const K0_PIN_X_M = 75.54334872205932;
const K0_PIN_Z_M = 66.82974457159983;
const K0_PIN_ENEMIES = 3;

function stepTicks(src: { stepTick: (a?: number) => void }, n: number): void {
  for (let i = 0; i < n; i++) src.stepTick();
}

describe("m11-render3d-entry-spielerinput K0: Vorher-Pin Bot-Pfad", () => {
  it("ohne Eingabe: Spielerposition nach 600 Ticks == Pin", () => {
    const src = createSimBindSource(90210, { combat: "player" });
    stepTicks(src, 10 * TICKS_PER_SECOND);
    expect(src.view.playerX).toBe(K0_PIN_X_M);
    expect(src.view.playerZ).toBe(K0_PIN_Z_M);
    expect(src.enemyCount()).toBe(K0_PIN_ENEMIES);
  });
});

describe("K1: Eingabemodell (normalizePlayerInput)", () => {
  it("Deadzone: innerhalb 0.2 exakt (0,0), NaN zählt als 0", () => {
    expect(normalizePlayerInput(0, 0)).toEqual({ x: 0, z: 0 });
    expect(normalizePlayerInput(0.1, 0.1)).toEqual({ x: 0, z: 0 });
    expect(normalizePlayerInput(0.2, 0)).toEqual({ x: 0, z: 0 });
    expect(normalizePlayerInput(Number.NaN, Number.NaN)).toEqual({ x: 0, z: 0 });
    // NaN auf EINER Achse zählt als 0 — die andere bleibt wirksam.
    expect(normalizePlayerInput(Number.NaN, 1)).toEqual({ x: 0, z: 1 });
    expect(normalizePlayerInput(1, Number.POSITIVE_INFINITY)).toEqual({ x: 1, z: 0 });
  });

  it("Magnitude über die Deadzone stetig, Länge <= 1 (Diagonale geklemmt)", () => {
    // (0.5, 0) → (0.5-0.2)/0.8 = 0.375
    const half = normalizePlayerInput(0.5, 0);
    expect(half.x).toBeCloseTo(0.375, 12);
    expect(half.z).toBe(0);
    // voller Ausschlag → exakt 1
    expect(normalizePlayerInput(1, 0)).toEqual({ x: 1, z: 0 });
    // Tastatur-Diagonale (1,1) → Einheitslänge
    const diag = normalizePlayerInput(1, 1);
    expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(1, 12);
    // Rohwert > 1 bleibt geklemmt
    expect(normalizePlayerInput(2, 0)).toEqual({ x: 1, z: 0 });
  });

  it("Tempo = CHARACTERS[aktiver Charakter].speed (nicht hartkodiert)", () => {
    // Kael (Start, speed 59 px/s): 1 s nach rechts = 59 px = 1.84375 m
    const kael = createSimBindSource(90210, { combat: "player" });
    const x0 = kael.view.playerX;
    const z0 = kael.view.playerZ;
    kael.setPlayerInput(1, 0);
    stepTicks(kael, TICKS_PER_SECOND);
    expect(kael.view.playerX - x0).toBeCloseTo(CHARACTERS.kael.speed / 32, 10);
    expect(kael.view.playerZ).toBe(z0);

    // Mira (speed 62 px/s) über setPlayerCharacter — Tempo folgt der SSOT.
    const mira = createSimBindSource(90210, { combat: "player" });
    mira.setPlayerCharacter("mira");
    const mx0 = mira.view.playerX;
    mira.setPlayerInput(0, 1); // unten = +z
    stepTicks(mira, TICKS_PER_SECOND);
    expect(mira.view.playerZ).toBeCloseTo(WORLD_SIZE / 32 / 2 + CHARACTERS.mira.speed / 32, 10);
    expect(mira.view.playerX).toBe(mx0);
  });

  it("Loslassen: Bot-Pfad-Schritt bitgleich, kein Nachlauf der Eingabe", () => {
    // Der Bot-Pfad ist RELATIV (Drall je Tick) — der Pin vergleicht deshalb den
    // Positions-ZUWACHS der Ticks nach dem Loslassen mit einem nie gestörten
    // Bot über dieselben Ticks: gleiche Arithmetik, kein Eingabe-Rest.
    const src = createSimBindSource(90210, { combat: "player" });
    src.setPlayerInput(1, 0);
    stepTicks(src, 120);
    src.setPlayerInput(0, 0);

    const clean = createSimBindSource(90210, { combat: "player" });
    stepTicks(clean, 120);
    const cx = clean.view.playerX;
    const cz = clean.view.playerZ;
    stepTicks(clean, 60);

    const sx = src.view.playerX;
    const sz = src.view.playerZ;
    stepTicks(src, 60);
    expect(src.view.playerX - sx).toBe(clean.view.playerX - cx);
    expect(src.view.playerZ - sz).toBe(clean.view.playerZ - cz);
  });

  it("Bot-/Mock-Modus ignoriert Eingabe (Bestands-Pfad unberührt)", () => {
    const bot = createSimBindSource(90210, { combat: "bot" });
    const botIdle = createSimBindSource(90210, { combat: "bot" });
    bot.setPlayerInput(1, 0);
    stepTicks(bot, 600);
    stepTicks(botIdle, 600);
    expect(bot.view.playerX).toBe(botIdle.view.playerX);
    expect(bot.view.playerZ).toBe(botIdle.view.playerZ);
    expect(bot.enemyCount()).toBe(botIdle.enemyCount());
  });
});
