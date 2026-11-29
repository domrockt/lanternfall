/**
 * Mock-SimView für den HD-2D-Renderer-Spike (M11-proto, Karte K1–K3).
 *
 * Liefert feste, seeded Testdaten, damit der Renderer OHNE die echte Simulation
 * (die erst nach m11-split angebunden wird) entwickelt und gemessen werden kann.
 * Interface-Form angelehnt an Leitfaden §5.2: nur lesend, flache Arrays (SoA),
 * Welt-Einheit 1 = 1 Meter.
 *
 * Diese Datei importiert NIE three/phaser (Simulation/View bleibt renderer-frei).
 */

/** deterministischer PRNG (mulberry32) — gleicher Seed → gleiche Mock-Welt */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nur-lesende Sicht auf den Sim-Zustand, wie der Renderer sie bekommt (§5.2). */
export interface SimView {
  /** Spielerposition in Metern (x, z auf der Ebene) */
  playerX: number;
  playerZ: number;
  /** Bewegungsrichtung des Spielers (für Billboard-/Laternenrichtung) */
  playerDirX: number;
  playerDirZ: number;
  /** Gegner-SoA: Position, Geschwindigkeit, Typ (0..N), Frame, Blickrichtung */
  count: number;
  x: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
  type: Uint8Array;
  frame: Uint8Array;
  facing: Uint8Array; // 8 Richtungen
  /** Sim-Zeit in Sekunden (für Animation) */
  time: number;
}

export const MOCK_SEED = 1337;
export const MOCK_ENEMY_COUNT = 300;
export const MOCK_PROP_COUNT = 150;

/** Mock-Gegnertypen: 3 Test-Sprites (K3), Kreis um den Spieler. */
export const MOCK_ENEMY_TYPES = 3;

/**
 * Erzeugt die Mock-Gegner: 300 Gegner in 3 konzentrischen Ringen
 * (Typ je Ring), die langsam um den Spieler kreisen.
 */
export function createMockEnemies(count = MOCK_ENEMY_COUNT, seed = MOCK_SEED): SimView {
  const rng = mulberry32(seed);
  const x = new Float32Array(count);
  const z = new Float32Array(count);
  const vx = new Float32Array(count);
  const vz = new Float32Array(count);
  const type = new Uint8Array(count);
  const frame = new Uint8Array(count);
  const facing = new Uint8Array(count);

  for (let i = 0; i < count; i++) {
    // 3 Ringe: 5 / 10.5 / 16 m Radius, je ~100 Gegner (Typ je Ring)
    const ring = i % 3;
    const radius = 5 + ring * 5.5;
    const angle = rng() * Math.PI * 2;
    const r = radius * (0.85 + rng() * 0.3);
    x[i] = Math.cos(angle) * r;
    z[i] = Math.sin(angle) * r;
    // Orbit-Geschwindigkeit (rad/s) → Tangentialvektor
    const omega = 0.15 + rng() * 0.1;
    vx[i] = -Math.sin(angle) * omega * r;
    vz[i] = Math.cos(angle) * omega * r;
    type[i] = ring;
    frame[i] = 0;
    facing[i] = 0;
  }

  return {
    playerX: 0,
    playerZ: 0,
    playerDirX: 0,
    playerDirZ: 1,
    count,
    x, z, vx, vz, type, frame, facing,
    time: 0,
  };
}

/**
 * SimSource (K2 m11-render3d-sim-bind): was der Renderer von einer Quelle
 * braucht — die SoA-Sicht (SimView) plus Fortschritt/Animationszeit. Die
 * Mock-Quelle bleibt der Default-Fallback; die echte Sim-Kette (src/sim/*)
 * implementiert dasselbe Interface (src/render3d/simSource.ts, K3).
 */
export interface SimSource {
  /** Quelle-Kennung für lf3d-status / __lf3d („deutlich“, K2). */
  readonly kind: "mock" | "sim";
  /** Menschlich lesbarer Label für den Status (z. B. „MOCK (fallback)“). */
  readonly label: string;
  /** Nur-lesende SoA-Sicht (Renderer konsumiert exakt diese Feldform). */
  readonly view: SimView;
  /** Spielt die Quelle um dt Sekunden Echtzeit weiter (fester Takt bei kind=„sim“). */
  advance(dtSeconds: number): void;
  /** Deterministische Animationszeit in Sekunden (Mock: Wanduhr-Sim-Zeit; sim: tick-gebunden). */
  animTime(): number;
  /** Aktueller Sim-Tick (sim-Quellen; Mock-Fallback ohne Tick-Konzept). */
  readonly tickNow?: () => number;
  /** Echte (lebende) Gegnerzahl — nötig, wenn view.count die Kapazität führt. */
  readonly enemyCount?: () => number;
}

/** Mock-Quelle (Default-Fallback des Renderers). */
export function createMockSource(count = MOCK_ENEMY_COUNT, seed = MOCK_SEED): SimSource {
  const view = createMockEnemies(count, seed);
  return {
    kind: "mock",
    label: `MOCK (fallback) seed=${seed}`,
    view,
    advance: (dt) => advanceMockSim(view, dt),
    animTime: () => view.time,
    enemyCount: () => view.count,
  };
}

/** Spielt die Mock-Gegner einen Schritt weiter (tangentialer Orbit um den Spieler). */
export function advanceMockSim(view: SimView, dt: number): void {
  view.time += dt;
  for (let i = 0; i < view.count; i++) {
    const dx = view.x[i] - view.playerX;
    const dz = view.z[i] - view.playerZ;
    const len = Math.hypot(dx, dz) || 1;
    // leicht nach innen ziehen + tangentiales Kreisen
    const inward = 0.05;
    view.x[i] += (view.vx[i] - (dx / len) * inward * len * 0.02) * dt;
    view.z[i] += (view.vz[i] - (dz / len) * inward * len * 0.02) * dt;
    // 8-Richtungen-Facing aus Bewegungsrichtung (relativ zur +z-Kamera-Achse)
    const speed = Math.hypot(view.vx[i], view.vz[i]);
    if (speed > 0.01) {
      const a = Math.atan2(view.vx[i], view.vz[i]); // 0 = +z
      view.facing[i] = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
      view.frame[i] = Math.floor(view.time * 6) % 4;
    }
  }
}
