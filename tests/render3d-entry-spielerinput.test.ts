import { render3dMainSource } from "./_render3d-source";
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
import {
  isPlayerMoveKey,
  playerAxesFromKeys,
  pointerAxesFromClient,
} from "../src/render3d/main";
import { WORLD_SIZE } from "../src/config";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";

/** Ein fester Sim-Tick = 1/60 s (SIM_TICK_HZ). */
const TICKS_PER_SECOND = 60;

/** Vorher-Pin K0: Bot-Pfad ohne Eingabe, Spielermodus, 600 Ticks. */
const K0_PIN_X_M = 75.54334872205932;
const K0_PIN_Z_M = 66.82974457159983;
const K0_PIN_ENEMIES = 4; // v3 M1: Skelett-Fruehwelle (mehr HP) + Start-Budget 0,7 -> 4 lebende nach 600 Ticks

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

  it("Loslassen (0,0) nach Übernahme: stehen, kein Nachlauf, keine Bot-Bahn", () => {
    const src = createSimBindSource(90210, { combat: "player" });
    src.setPlayerInput(1, 0);
    stepTicks(src, 60);
    src.setPlayerInput(0, 0);
    const sx = src.view.playerX;
    const sz = src.view.playerZ;
    stepTicks(src, 120);
    // Position bleibt EXAKT stehen (kein Inertia-Rest, kein Bot-Pfad).
    expect(src.view.playerX).toBe(sx);
    expect(src.view.playerZ).toBe(sz);
    // Bewegungsrichtung 0 -> Held steht in der Idle-Pose (heroIsMoving false).
    expect({ x: src.view.playerDirX, z: src.view.playerDirZ }).toEqual({ x: 0, z: 0 });
  });

  it("(0,0) VOR jeder Eingabe == nie gesetzte Eingabe (Bot-Pfad-Pin)", () => {
    const untouched = createSimBindSource(90210, { combat: "player" });
    const zeroed = createSimBindSource(90210, { combat: "player" });
    zeroed.setPlayerInput(0, 0);
    stepTicks(untouched, 600);
    stepTicks(zeroed, 600);
    expect(zeroed.view.playerX).toBe(untouched.view.playerX);
    expect(zeroed.view.playerZ).toBe(untouched.view.playerZ);
    expect(zeroed.view.playerX).toBe(K0_PIN_X_M);
    expect(zeroed.view.playerZ).toBe(K0_PIN_Z_M);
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

describe("K2: Verdrahtung (Tasten + Zeiger-Drag → Welt-Achsen)", () => {
  it("WASD + Pfeile, kontinuierlicher Zustand, Gegen-Tasten heben sich auf", () => {
    // Kamera steht bei −z, schaut nach +z (hero.ts:63): W = +z (oben am Schirm),
    // D = −x (rechts am Schirm, x-Achse gespiegelt).
    expect(playerAxesFromKeys(["w"])).toEqual({ x: 0, z: 1 });
    expect(playerAxesFromKeys(["ArrowUp"])).toEqual({ x: 0, z: 1 });
    expect(playerAxesFromKeys(["s"])).toEqual({ x: 0, z: -1 });
    expect(playerAxesFromKeys(["ArrowDown"])).toEqual({ x: 0, z: -1 });
    expect(playerAxesFromKeys(["d"])).toEqual({ x: -1, z: 0 });
    expect(playerAxesFromKeys(["ArrowRight"])).toEqual({ x: -1, z: 0 });
    expect(playerAxesFromKeys(["a"])).toEqual({ x: 1, z: 0 });
    // Menge = Zustand: beide Tasten zugleich -> Vektor, nicht Flanke.
    expect(playerAxesFromKeys(["W", "D"])).toEqual({ x: -1, z: 1 });
    expect(playerAxesFromKeys(["a", "ArrowRight"])).toEqual({ x: 0, z: 0 });
    expect(playerAxesFromKeys(["x", "Shift"])).toEqual({ x: 0, z: 0 });
    expect(playerAxesFromKeys([])).toEqual({ x: 0, z: 0 });
  });

  it("isPlayerMoveKey: nur Bewegungs-Tasten (Panel-Ziffern nicht)", () => {
    for (const k of ["w", "A", "s", "D", "ArrowUp", "arrowdown", "ArrowLeft", "ArrowRight"]) {
      expect(isPlayerMoveKey(k)).toBe(true);
    }
    for (const k of ["1", "2", "3", "Enter", " ", "Escape", "Shift"]) {
      expect(isPlayerMoveKey(k)).toBe(false);
    }
  });

  it("Zeiger-Drag: Mitte = 0, rechts am Schirm = −x, oben = +z, geklemmt", () => {
    const rect = { left: 100, top: 50, width: 1280, height: 720 };
    const w = 640;
    const h = 360;
    // Content-Mitte = Client (100+640, 50+360)
    const mid = pointerAxesFromClient(740, 410, rect, w, h);
    expect(mid.x).toBeCloseTo(0, 12);
    expect(mid.z).toBeCloseTo(0, 12);
    const right = pointerAxesFromClient(1100, 410, rect, w, h);
    expect(right.x).toBeLessThan(0); // Schirm rechts -> Welt −x
    expect(right.z).toBe(0);
    const up = pointerAxesFromClient(740, 300, rect, w, h);
    expect(up.z).toBeGreaterThan(0); // Schirm oben -> Welt +z
    expect(up.x).toBe(0);
    // Weit außerhalb: auf ±1 geklemmt
    const far = pointerAxesFromClient(5000, -5000, rect, w, h);
    expect(far.x).toBe(-1);
    expect(far.z).toBe(1);
    // Kaputtes Rechteck (z. B. 0 Höhe) -> keine Eingabe
    expect(pointerAxesFromClient(10, 10, { left: 0, top: 0, width: 0, height: 0 }, w, h)).toEqual({
      x: 0,
      z: 0,
    });
  });

  it("Panel offen ⇒ Kanal wird im Frame auf 0 gesetzt (Gate im Quelltext)", () => {
    const text = render3dMainSource();
    // Gate: levelupPaused-Zweig schreibt (0,0), sonst Tasten+Drag.
    expect(text).toMatch(/if \(levelupPaused\) \{\s*bindSource\.setPlayerInput\(0, 0\);/);
    expect(text).toMatch(/bindSource\.setPlayerInput\(k\.x \+ px, k\.z \+ pz\)/);
    // Loslassen = 0 (kein Nachlauf)
    expect(text).toMatch(/pointerup", endDrag/);
    expect(text).toMatch(/pointercancel", endDrag/);
  });
});

/** Interna für Bestands-Signaturen (Muster render3d-entry-sicht-dichte). */
interface BindEnemyIntern {
  uid: number;
  defIndex: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
}
interface SourceInternals {
  entities: BindEnemyIntern[];
}

function enemySignature(src: unknown): string {
  const { entities } = src as SourceInternals;
  return entities
    .map((e) => `${e.uid}:${e.defIndex}:${e.x.toFixed(9)}:${e.y.toFixed(9)}:${e.hp}:${e.alive ? 1 : 0}`)
    .join("|");
}

/** Gleiche Eingabefolge für jeden Lauf: rechts, oben, diagonal, loslassen. */
function playSchedule(src: { setPlayerInput: (x: number, z: number) => void; stepTick: () => void }): void {
  src.setPlayerInput(1, 0);
  for (let i = 0; i < 60; i++) src.stepTick();
  src.setPlayerInput(0, 1);
  for (let i = 0; i < 60; i++) src.stepTick();
  src.setPlayerInput(-0.7, -0.7);
  for (let i = 0; i < 60; i++) src.stepTick();
  src.setPlayerInput(0, 0);
  for (let i = 0; i < 120; i++) src.stepTick();
}

describe("K3: Determinismus + Trennung der RNG-Ströme", () => {
  it("gleiche Eingabefolge + gleicher Seed ⇒ bitgleiche Position und Bestand", () => {
    const a = createSimBindSource(90210, { combat: "player" });
    const b = createSimBindSource(90210, { combat: "player" });
    playSchedule(a);
    playSchedule(b);
    expect(a.view.playerX).toBe(b.view.playerX);
    expect(a.view.playerZ).toBe(b.view.playerZ);
    expect(a.enemyCount()).toBe(b.enemyCount());
    expect(enemySignature(a)).toBe(enemySignature(b));
  });

  it("anderer Seed ⇒ andere Welt (Pin ist nicht trivial)", () => {
    const a = createSimBindSource(90210, { combat: "player" });
    const b = createSimBindSource(12345, { combat: "player" });
    playSchedule(a);
    playSchedule(b);
    // Spielerposition ist seed-frei (Bot/Input arithmetisch) …
    expect(a.view.playerX).toBe(b.view.playerX);
    // … der Bestand ist es nicht.
    expect(enemySignature(a)).not.toBe(enemySignature(b));
  });

  it("Eingabe ist keine RNG-Quelle: gespawnter Typstrom bleibt gleich", () => {
    // Spielermodus, 10 s: die pickEnemy-Folge
    // darf sich durch Bewegung NICHT ändern — gleiche Typen, gleiche UIDs
    // (Befund: in 10 s stirbt kein Gegner, der Bestand ist reine Spawn-Folge).
    const idle = createSimBindSource(90210, { combat: "player" });
    const steered = createSimBindSource(90210, { combat: "player" });
    steered.setPlayerInput(1, 0);
    for (let i = 0; i < 600; i++) {
      idle.stepTick();
      steered.stepTick();
    }
    const types = (src: unknown): string =>
      (src as SourceInternals).entities.map((e) => `${e.uid}:${e.defIndex}:${e.alive ? 1 : 0}`).join("|");
    expect(types(steered)).toBe(types(idle));
    expect(steered.enemyCount()).toBe(idle.enemyCount());
    expect(types(steered).length).toBeGreaterThan(0); // Pin nicht trivial
    // Kontrolle: die Bewegung ist angekommen (Positionen unterscheiden sich).
    expect(Math.abs(steered.view.playerX - idle.view.playerX)).toBeGreaterThan(1);
  });
});
