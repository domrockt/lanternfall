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
import { createSimBindSource } from "../src/render3d/simSource";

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
