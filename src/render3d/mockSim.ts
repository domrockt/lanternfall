/**
 * Mock-SimView für den HD-2D-Renderer-Spike (M11-proto, Karte K1–K3).
 *
 * Liefert feste, seeded Testdaten, damit der Renderer OHNE die echte Simulation
 * entwickelt und gemessen werden kann. Interface-Form angelehnt an Leitfaden
 * §5.2: nur lesend, flache Arrays (SoA), Welt-Einheit 1 = 1 Meter.
 *
 * Lane m11-render3d-mocksim-exit (K2): Die echte Sim-Kette (SimBindSource,
 * src/render3d/simSource.ts, ?sim=bind) ist die Quelle des Renderers. Der Mock
 * ist DEBUG-ONLY: Erzeugung nur über den expliziten Debug-Export
 * `debugCreateMockSource()` (oder direkt in Tests). Der alte Pfad
 * `createMockSource()` ist @deprecated und warnt beim Aufruf — er dient nur
 * noch als Restpfad für den (belegten) main.ts-Fallback bis zum Folge-Job.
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
  /** v3-Figur (optional): Trefferblitz 0..1 je Slot. */
  hit?: Float32Array;
  /** v3-Figur (optional): Alter seit Spawn in Sekunden (Auftauchen 0.6-0.9 s). */
  spawnAge?: Float32Array;
  /** K523 (optional): Horden-Streuung je UID. */
  phase?: Float32Array;
  size?: Float32Array;
  tilt?: Float32Array;
  gait?: Uint8Array;
  hitHeavy?: Float32Array;
  emergeTotal?: Float32Array;
  /** K315: Angriffsbeginn in Spielzeit (s, -1 = kein Angriff) je Slot. */
  angriffStart?: Float32Array;
  /** K315: Angriffsart (ANGRIFF_ART, 0 = keiner) je Slot. */
  angriffArt?: Uint8Array;
  /** K315: Zielwinkel (Welt-Yaw, atan2(dx, dz)) je Slot. */
  zielWinkel?: Float32Array;
  /** v3-Figur (optional): kurze Todesanimationen (Render-Ring, Meter). */
  dying?: {
    count: number;
    x: Float32Array;
    z: Float32Array;
    type: Uint8Array;
    facing: Uint8Array;
    frame: Uint8Array;
    age: Float32Array;
    /** K535: Waffenart des toetenden Treffers (0 neutral, 1 Feuer, 2 Frost, 3 Blitz). */
    kind?: Uint8Array;
  };
}

export const MOCK_SEED = 1337;
export const MOCK_ENEMY_COUNT = 300;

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
 * echte Sim-Kette (src/sim/*) implementiert dieses Interface
 * (src/render3d/simSource.ts, SimBindSource, ?sim=bind) und ist die
 * NORMALE Quelle des Renderers. Mock-Instanzen sind debug-only (K2
 * m11-render3d-mocksim-exit) — siehe `debugCreateMockSource()`.
 */
export interface SimSource {
  /** Quelle-Kennung für lf3d-status / __lf3d („deutlich“, K2). */
  readonly kind: "mock" | "sim";
  /** Menschlich lesbarer Label für den Status (z. B. „MOCK (debug)“). */
  readonly label: string;
  /** Nur-lesende SoA-Sicht (Renderer konsumiert exakt diese Feldform). */
  readonly view: SimView;
  /** Spielt die Quelle um dt Sekunden Echtzeit weiter (fester Takt bei kind=„sim“). */
  advance(dtSeconds: number): void;
  /** Deterministische Animationszeit in Sekunden (Mock: Wanduhr-Sim-Zeit; sim: tick-gebunden). */
  animTime(): number;
  /** Aktueller Sim-Tick (sim-Quellen; Mock-Debug-Quelle ohne Tick-Konzept). */
  readonly tickNow?: () => number;
  /** Echte (lebende) Gegnerzahl — nötig, wenn view.count die Kapazität führt. */
  readonly enemyCount?: () => number;
}

/**
 * DEBUG-ONLY: Erzeugt die Mock-Quelle — NUR für Tests, Mess-Probes und
 * Rendering-Debugging (`?mock=1`-artige Debug-Pfade). Der Renderer läuft im
 * Normalfall auf der echten Sim-Kette (SimBindSource). Paritäts-sicher:
 * bitgleiche Erzeugung wie `createMockSource()` (gleicher Seed → gleiche
 * Mock-Welt), damit Messwerte vergleichbar bleiben.
 */
export function debugCreateMockSource(count = MOCK_ENEMY_COUNT, seed = MOCK_SEED): SimSource {
  return createMockSource(count, seed);
}

let mockDeprecationWarned = false;

/**
 * @deprecated STILLER Mock-Pfad (K2 m11-render3d-mocksim-exit): Seit K1
 * m11-render3d-mocksim-entry-fallback erzeugt main.ts den Mock nur noch über
 * `debugCreateMockSource()` hinter ?mock=1 — dieser deprecated Pfad bleibt
 * NUR für Bestands-Tests. Neu nutzen bitte `debugCreateMockSource()` (Debug)
 * bzw. `createSimBindSource()` (echte Sim). Warnt einmalig laut, damit
 * stille Mock-Nutzung im Log sichtbar ist.
 */
export function createMockSource(count = MOCK_ENEMY_COUNT, seed = MOCK_SEED): SimSource {
  if (!mockDeprecationWarned) {
    mockDeprecationWarned = true;
    console.warn(
      "[mockSim] Mock-SimSource ist deprecated (Debug-only): echte Quelle ist SimBindSource " +
        "(?sim=bind). Explizit debuggen: debugCreateMockSource().",
    );
  }
  const view = createMockEnemies(count, seed);
  return {
    kind: "mock",
    label: `MOCK (debug) seed=${seed}`,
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
