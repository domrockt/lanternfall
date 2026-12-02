import Phaser from "phaser";
import { C, FX_LIGHT, PAL, type FxLightIndex } from "../palette";
import { applyTexture, makeImage } from "../gfx/atlas";
import { GAME_HEIGHT, WORLD_SIZE } from "../config";
// M10-chest-reveal: reine Sequenz-/Layout-Teile liegen in src/logic/chest-reveal.ts
// (unit-getestet ohne Phaser); das ChestSystem ist der Renderer dafuer.
import {
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPEN_REVEAL_MS,
  CHEST_OPENING_TTL_MS,
  chestBurstSpec,
  chestPanelLayout,
  type ChestBurstParticle,
} from "../logic/chest-reveal";

export interface ChestRuntime {
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  phase: number;
  age: number;
  /** M10-chest-reveal: Truhe ist geöffnet (Sequenz läuft im Panel). */
  opened: boolean;
}

/**
 * Truhen-Drop mit Glanz-Animation und Bildschirmrand-Pfeil, solange die Truhe
 * außerhalb des Kamerabereichs liegt.
 */
export interface ChestSpawnRecord {
  x: number;
  y: number;
  /** Run-Zeit (Sekunden) zum Spawn-Zeitpunkt, aus `lf-elapsed`. */
  at: number;
  /** M10-chest-spawn-cell: unfaire Boss-Todeposition (Diagnose, Distanz-Vergleich). */
  fromX?: number;
  fromY?: number;
}

/** Kamera-Stück für das Pfeil-Layout (reine Funktion, unit-testbar). */
export interface ArrowView {
  /** Viewport in Screen-Pixeln (camera.width/height). */
  width: number;
  height: number;
  /** Sichtbarer Weltbereich (camera.worldView). */
  viewX: number;
  viewY: number;
  viewWidth: number;
  viewHeight: number;
  /** Kamera-Zoom (Boss-Intro-Puls 1.14). */
  zoom: number;
}

export interface ArrowLayout {
  visible: boolean;
  /** Renderposition für das scrollFactor-0-Bild (zoom-kompensiert). */
  x: number;
  y: number;
  /** Screen-Rotation (Bogenmaß) in Richtung Truhe. */
  angle: number;
}

/** Einzug, ab dem die Truhe als "im View" gilt (Pfeil aus). */
export const CHEST_ARROW_INSET = 8;
/** Randabstand des Pfeils vom Viewportrand. */
export const CHEST_ARROW_MARGIN = 24;
/**
 * Unterkante des HUD-Topstreifens in Spielpixeln (Inset 0).
 *
 * Quelle: `hudAnchorBoxes` (src/scenes/UI.ts) — tiefste Box ist `iconrow-bg`
 * mit y 13 + h 19 = 32. `tests/chest-arrow-r2.test.ts` pinnt den Wert gegen
 * genau diese Funktion, damit HUD-Umbauten hier auffallen. Mit Geraete-Safe-
 * Area oben wandert der Block nach unten (`hudTopMargin`); dieser Fall ist
 * offen dokumentiert (Lane-Doku) und im Abnahme-Set (Inset 0) nicht enthalten.
 */
export const CHEST_ARROW_HUD_BOTTOM = 32;
/** Halbe Render-Ausdehnung des Pfeils: 16 px Textur × scale 1.35 ≈ 22 px. */
export const CHEST_ARROW_HALF_PX = 11;
/**
 * Oberkante der sicheren Pfeilzone: HUD-Unterkante + halber Pfeil + 1 px Luft.
 *
 * Der HUD liegt in der UI-Szene, die über der Run-Szene rendert
 * (src/main.ts: `run` vor `ui`), ein Pfeil über y 32 wäre also verdeckt.
 */
export const CHEST_ARROW_SAFE_TOP = CHEST_ARROW_HUD_BOTTOM + CHEST_ARROW_HALF_PX + 1; // 44

/**
 * Randpfeil-Layout als reine Funktion:
 * - Screen-Position der Truhe aus der worldView-Mitte × zoom (zoom-fest).
 * - Sichtbarkeits-Check gegen die SICHTBARE Fläche (nicht camera.width).
 * - Randpunkt = Schnitt des Strahls Mitte→Truhe mit dem sicheren Rechteck
 *   (Margin links/rechts/unten, HUD-Unterkante + halber Pfeil oben), damit
 *   der Pfeil in Eckfällen in der echten Richtung liegt und nie hinter dem
 *   HUD verschwindet.
 * - Renderposition rückgerechnet, weil scrollFactor-0-Objekte in Phaser um
 *   die Kameramitte mit zoom skaliert werden.
 */
export function computeChestArrow(view: ArrowView, chestX: number, chestY: number): ArrowLayout {
  const cx = view.width / 2;
  const cy = view.height / 2;
  const zoom = view.zoom > 0 ? view.zoom : 1;
  const sx = cx + (chestX - (view.viewX + view.viewWidth / 2)) * zoom;
  const sy = cy + (chestY - (view.viewY + view.viewHeight / 2)) * zoom;
  const inside =
    sx > CHEST_ARROW_INSET && sx < view.width - CHEST_ARROW_INSET &&
    sy > CHEST_ARROW_INSET && sy < view.height - CHEST_ARROW_INSET;
  if (inside) return { visible: false, x: cx, y: cy, angle: 0 };
  const dx = sx - cx;
  const dy = sy - cy;
  const left = CHEST_ARROW_MARGIN;
  const right = view.width - CHEST_ARROW_MARGIN;
  const bottom = view.height - CHEST_ARROW_MARGIN;
  // Oben unter dem HUD; bei absurd flachen Views (top >= bottom) faellt die
  // Schutzzone auf die normale Margin zurueck, statt das Rechteck zu kippen.
  let top = Math.max(CHEST_ARROW_MARGIN, Math.min(CHEST_ARROW_SAFE_TOP, bottom - 1));
  if (top >= bottom) top = CHEST_ARROW_MARGIN;
  // Strahl Mitte->Truhe mit dem (asymmetrischen) sicheren Rechteck schneiden.
  // dx/dy koennen nicht beide 0 sein, weil die Truhe dann im View laege.
  const tx = dx > 0 ? (right - cx) / dx : dx < 0 ? (left - cx) / dx : Number.POSITIVE_INFINITY;
  const ty = dy > 0 ? (bottom - cy) / dy : dy < 0 ? (top - cy) / dy : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty);
  const bx = cx + dx * t;
  const by = cy + dy * t;
  return {
    visible: true,
    x: cx + (bx - cx) / zoom,
    y: cy + (by - cy) / zoom,
    angle: Math.atan2(dy, dx),
  };
}

// ── Laufzeit der Sequenz (ChestSystem-eigener Renderer, kein FxSystem) ──────
//
// M10-chest-reveal (Supervisor 27.11.): UI.ts ist für diese Lane Tabu. Die
// Öffnungs-Sequenz läuft komplett hier, in drei klar getrennten Phasen mit
// festen Zeitstempeln:
//
//   Phase 1 GLOW     0 ms       Aufleuchten: Glanz-Animation hoch (Welt-Glow)
//   Phase 2 PARTIKEL 280/420 ms Deckel + Münzen-/Funken-Burst aus der Truhe
//   Phase 3 REVEAL   520 ms..   Belohnungs-Reveal nacheinander (Timeline)
//
// Die Untertitel-Position im Panel fixt `applyPanelFix` — ebenfalls hier im
// ChestSystem-eigenen Renderer (Laufzeit-Zugriff auf die existierenden Panel-
// Objekte, kein UI.ts-Edit, kein Duplikat-Rendering).

/** Phase 1 Glow endet (ms): Glanz voll hoch. */
export const CHEST_PHASE_GLOW_END_MS = CHEST_OPEN_LID_MS;
/** Phase 2 Partikel: Deckel auf (ms). */
export const CHEST_PHASE_LID_MS = CHEST_OPEN_LID_MS;
/** Phase 2 Partikel: Burst aus der Truhe (ms). */
export const CHEST_PHASE_BURST_MS = CHEST_OPEN_BURST_MS;
/** Phase 2 endet / Phase 3 Reveal beginnt (ms). */
export const CHEST_PHASE_REVEAL_MS = CHEST_OPEN_REVEAL_MS;

/** Poolgröße für den Öffnungs-Burst (16 Münzen + 8 Funken + Puffer). */
export const CHEST_BURST_POOL = 28;

interface ChestOpening {
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  x: number;
  y: number;
  ageMs: number;
  lidDone: boolean;
  burstDone: boolean;
}

interface BurstParticleRuntime {
  img: Phaser.GameObjects.Image;
  spec: ChestBurstParticle | null;
  x0: number;
  y0: number;
  t: number;
}

// ── M10-chest-spawn-fair / -cell: Fair-Spawn-Regel (SSOT in src/sim) ────────
//
// Truhe = Kernmoment (Dom: "alle 5 min eine Art Boss, der eine Truhe spawnt
// wie in Vampire Survivors"). M11-S5 (Lane m11-split-systems-3): die reine
// Fair-Spawn-Regel `fairChestSpawn` samt Konstanten liegt jetzt in
// `src/sim/systems-waves.ts` (phaser-frei, unit-getestet dort und in
// chest-spawn-fair/-cell — die Tests laufen unverändert gegen die
// Re-Exports); dieses System ist der Renderer-/Adapter-Teil (Sprites, Pfeil,
// Öffnungs-Sequenz). Timing und Belohnungen bleiben unveraendert.
//
// Regel (m10-Stand, unverändert): Vorher spawnte die Truhe exakt an der Boss-
// Todeposition — messbar 5/18 in unfairen Zellen (Moorwasser = 40 % Slow,
// Kante 20 px, v. a. Boss #5). Position wird auf eine freie, erreichbare
// Zelle verschoben (Kanten-Margin, Moorwasser-Ausschluss, Spiral-Fallback,
// Zelle geringster Gegnerdichte in r=64 px). Rein positionell, kein RNG,
// kein Zeitbezug — Timing bleibt bitgleich.
export {
  CHEST_CELL_DENSITY_RADIUS_PX,
  CHEST_CELL_SEARCH_RADIUS_PX,
  CHEST_EDGE_MARGIN_PX,
  CHEST_SPAWN_SEARCH_TILES,
  CHEST_SPAWN_TILE_PX,
  fairChestSpawn,
  ChestDirectorSoA,
  CHEST_SOA_CAPACITY,
  type FairChestSpawnOptions,
  type FairChestSpawnResult,
} from "../sim/systems-waves";

import {
  CHEST_CELL_DENSITY_RADIUS_PX,
  CHEST_EDGE_MARGIN_PX,
  CHEST_SPAWN_TILE_PX,
  ChestDirectorSoA,
} from "../sim/systems-waves";
// M11-S5-Bindung (K3, Lane m11-sim-boss-chest-bind): Spawn-Stufe und Welt-
// Öffnungs-Sequenz als Sim-Schritte (op-für-op zum v1-Inline, bitgleich
// getestet in tests/sim-boss-chest-port.test.ts) — ChestSystem bleibt der
// Renderer-/Adapter-Teil (Sprites, Burst-Pool, Pfeil).
import {
  chestGlowPhase,
  spawnBossChest,
  stepChestOpenings,
  type ChestOpenEvent,
} from "../sim/systems-chest";

/**
 * FX-Licht über die SSOT-Gruppe `FX_LIGHT` (src/palette.ts) — K2 der Lane
 * m11-fx-light-pickups-chest.
 *
 * Rückgabe ist der **PAL-Index** des Tons (12…22); der v1-Aufrufer holt sich
 * den Int mit `PAL[...]` (Phaser-`setTint`). Der Wert wird aus `FX_LIGHT[slot]`
 * gelesen (nicht aus `PAL[C.x]`); ein Ton außerhalb der Gruppe ist bereits ein
 * Typfehler (`FxLightIndex`), die Umstellung kann nicht auf Albedo ausweiten.
 * Zahlenwerte bitgleich zu vorher (`C.lantern` → 16766842, `C.amber` →
 * 16758861), gepinnt in tests/fx-light-pickups-chest.test.ts.
 *
 * `palette.ts` ist in dieser Lane tabu und exportiert (noch) keine Namenssicht
 * auf die Gruppe; derselbe Helfer steht deshalb identisch in
 * src/render3d/pickups.ts (Folgeauftrag: Namenssicht in palette.ts, dann beide
 * Helfer löschen).
 */
type FxLightName = {
  [K in keyof typeof C]: (typeof C)[K] extends FxLightIndex ? K : never;
}[keyof typeof C];

function fxLightIndex(name: FxLightName): FxLightIndex {
  const slot = (FX_LIGHT as readonly number[]).indexOf(C[name]);
  if (slot < 0) throw new Error(`FX_LIGHT: "${name}" ist kein FX-Licht-Ton`);
  return FX_LIGHT[slot];
}

export class ChestSystem {
  readonly chests: ChestRuntime[] = [];
  /** M10-Timing-Beleg: jede Spawn-Zeit wird mitgeschrieben (nur Diagnose). */
  readonly spawns: ChestSpawnRecord[] = [];
  /**
   * M11-S5 (K2): SoA-Spiegel der Spawn-Records in der Sim (SSOT
   * `src/sim/systems-waves.ts`) — Zählung/Timing bitgleich zu `spawns`
   * (exakt dieselben Rundungen, siehe `ChestDirectorSoA.recordSpawn`).
   */
  readonly director = new ChestDirectorSoA();
  private readonly scene: Phaser.Scene;
  private readonly arrow: Phaser.GameObjects.Image;
  /** M10-chest-reveal: laufende Öffnungs-Sequenzen (Sprite/Glow leben weiter). */
  private readonly openings: ChestOpening[] = [];
  /** K3: Ereignis-/Referenz-Scratch für stepChestOpenings (kein Allokat im Frame). */
  private readonly openEvents: ChestOpenEvent[] = [];
  private readonly openingRefs: ChestOpening[] = [];
  /** M10-chest-reveal: eigener Partikel-Pool für den Öffnungs-Burst (kein FxSystem). */
  private readonly burstPool: BurstParticleRuntime[] = [];
  private readonly burstFree: BurstParticleRuntime[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.arrow = makeImage(scene, 0, 0, "arrow_chest")
      .setScrollFactor(0)
      .setDepth(92)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PAL[fxLightIndex("lantern")])
      .setScale(1.35)
      .setVisible(false);
    for (let i = 0; i < CHEST_BURST_POOL; i++) {
      const img = makeImage(scene, 0, 0, "fx_coin")
        .setDepth(8)
        .setVisible(false);
      const p: BurstParticleRuntime = { img, spec: null, x0: 0, y0: 0, t: 0 };
      this.burstPool.push(p);
      this.burstFree.push(p);
    }
  }

  /**
   * M10-chest-arrow: Layout des Randpfeils als reine Funktion (unit-getestet).
   *
   * Vorher zwei Fehler: (1) `Clamp` pro Achse — bei Truhe diagonal hinter einer
   * Ecke lag der Pfeil in der Ecke, zeigte aber bis ~19° daneben; (2) die
   * worldView-Koordinaten wurden gegen `camera.width` geprueft und die Position
   * ohne Zoom-Kompensation gesetzt — beim Boss-Intro-Zoom (1.14) blieb der
   * Pfeil verborgen, obwohl die Truhe off-screen war.
   */
  computeArrowLayout(camera: Phaser.Cameras.Scene2D.Camera, chestX: number, chestY: number): ArrowLayout {
    return computeChestArrow(
      {
        width: camera.width,
        height: camera.height,
        viewX: camera.worldView.x,
        viewY: camera.worldView.y,
        viewWidth: camera.worldView.width,
        viewHeight: camera.worldView.height,
        zoom: camera.zoom,
      },
      chestX,
      chestY,
    );
  }

  spawn(x: number, y: number): ChestRuntime {
    // M10-chest-spawn-fair: Position auf freie, erreichbare Zelle verschieben
    // (Kanten-Margin, Moorwasser-Ausschluss, Spiral-Fallback). Das Spielfeld
    // hat keine Waende — isBlocked kommt aus der Run-Szene (isWaterAt), wenn
    // vorhanden; ohne Szene-Abfrage bleibt die Position unveraendert. Timing
    // (`lf-elapsed`) und Belohnungslogik sind unberuehrt.
    const run = this.scene as unknown as {
      isWaterAt?: (wx: number, wy: number) => boolean;
      enemies?: { active?: readonly { x: number; y: number; alive: boolean }[] };
    } | null;
    // Klassifikation per TILE-MITTE — identisch zur Spiel-Mechanik
    // (Run.terrainFactorAt nutzt denselben Referenzpunkt für den 40-%-Slow).
    // Aufruf ueber `run?.isWaterAt?.(...)` — die Methode als Wert extrahieren
    // (`const waterAt = run.isWaterAt; waterAt(...)`) wuerde `this` verlieren.
    const isBlocked = (wx: number, wy: number): boolean => {
      const bx = Math.floor(wx / CHEST_SPAWN_TILE_PX) * CHEST_SPAWN_TILE_PX + 8;
      const by = Math.floor(wy / CHEST_SPAWN_TILE_PX) * CHEST_SPAWN_TILE_PX + 8;
      return run?.isWaterAt?.(bx, by) ?? false;
    };
    // M10-chest-spawn-cell: Gegner-Snapshot im Spawn-Schritt (VS-Referenzmoment).
    // Nur lesender Zugriff auf Run.enemies.active — Run.ts bleibt unangetastet.
    const alive: { x: number; y: number }[] = [];
    for (const e of run?.enemies?.active ?? []) {
      if (e.alive) alive.push({ x: e.x, y: e.y });
    }
    const enemyCount = alive.length > 0
      ? (wx: number, wy: number): number => {
          let n = 0;
          const r2 = CHEST_CELL_DENSITY_RADIUS_PX ** 2;
          for (const p of alive) {
            const dx = p.x - wx;
            const dy = p.y - wy;
            if (dx * dx + dy * dy <= r2) n += 1;
          }
          return n;
        }
      : undefined;
    const at = Number(this.scene.registry.get("lf-elapsed") ?? 0);
    // M11-S5-Bindung (K3, m11-sim-boss-chest-bind): Spawn-Stufe als Sim-Schritt
    // (spawnBossChest = fairChestSpawn + director.recordSpawn mit exakt den
    // v1-Rundungen, op-für-op). Der `at`-Wert ist registry-get und damit von
    // der Lesereihenfolge unabhängig (Run setzt lf-elapsed pro Substep).
    const fair = spawnBossChest(this.director, x, y, at, { worldSize: WORLD_SIZE, isBlocked, enemyCount });
    x = fair.x;
    y = fair.y;
    this.spawns.push({ x: Math.round(x), y: Math.round(y), at: Math.round(at * 1000) / 1000, fromX: fair.fromX, fromY: fair.fromY });
    const sprite = makeImage(this.scene, Math.round(x), Math.round(y), "chest_closed")
      .setDepth(7)
      .setScale(1);
    const glow = this.scene.add.image(Math.round(x), Math.round(y), "light_radius")
      .setDepth(6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PAL[fxLightIndex("amber")])
      .setScale(0.34)
      .setAlpha(0.55);
    const chest: ChestRuntime = { x, y, sprite, glow, phase: (this.chests.length % 7) * 0.9, age: 0, opened: false };
    this.chests.push(chest);
    return chest;
  }

  /** Glanz-Puls, Öffnungs-Sequenz und Randpfeil zur nächstgelegenen Truhe. */
  update(dt: number, camera: Phaser.Cameras.Scene2D.Camera, playerX: number, playerY: number): void {
    // Öffnungs-Sequenz + Partikel laufen unabhängig von offenen Truhen weiter
    // (updateVisuals läuft auch bei pausierter Sim — Panel offen).
    this.updateOpenings(dt);
    if (this.chests.length === 0) {
      this.arrow.setVisible(false);
      return;
    }
    for (const chest of this.chests) {
      chest.age += dt;
      const pulse = 0.75 + Math.sin(chest.age * 3.4 + chest.phase) * 0.23;
      chest.glow.setAlpha(0.38 + pulse * 0.2);
      chest.glow.setScale(0.3 + pulse * 0.08);      chest.sprite.setY(Math.round(chest.y + Math.sin(chest.age * 2.2 + chest.phase) * 1.5));
    }
    // Pfeil nur, wenn die nächste Truhe außerhalb des Views liegt; Layout
    // (Randprojektion entlang der echten Truchenrichtung, zoom-kompensiert)
    // kommt aus der reinen Funktion.
    let nearest = this.chests[0];
    let best = Number.POSITIVE_INFINITY;
    for (const chest of this.chests) {
      const d = (chest.x - playerX) ** 2 + (chest.y - playerY) ** 2;
      if (d < best) { best = d; nearest = chest; }
    }
    const layout = this.computeArrowLayout(camera, nearest.x, nearest.y);
    if (!layout.visible) {
      this.arrow.setVisible(false);
      return;
    }
    this.arrow.setVisible(true)
      .setPosition(Math.round(layout.x), Math.round(layout.y))
      .setRotation(layout.angle);
  }

  /** Nächstgelegene Truhe in Reichweite (px) oder null. */
  near(playerX: number, playerY: number, range = 16): ChestRuntime | null {
    let found: ChestRuntime | null = null;
    let best = range * range;
    for (const chest of this.chests) {
      const d = (chest.x - playerX) ** 2 + (chest.y - playerY) ** 2;
      if (d <= best) { best = d; found = chest; }
    }
    return found;
  }

  /**
   * M10-chest-reveal: Öffnen startet die inszenierte Sequenz. Das Sprite/Glow
   * leben als `opening` weiter (Phase 1 Glow, Phase 2 Deckel + Münzen/Funken
   * aus dem ChestSystem-eigenen Partikel-Pool), sind aber aus `chests` raus —
   * Pfeil, `near()` und Tap reagieren nicht mehr auf sie. Das Panel folgt
   * derselben Timeline aus `chestOpenTimeline`.
   */
  open(chest: ChestRuntime): void {
    const idx = this.chests.indexOf(chest);
    if (idx >= 0) this.chests.splice(idx, 1);
    if (this.chests.length === 0) this.arrow.setVisible(false);
    chest.opened = true;
    this.openings.push({
      sprite: chest.sprite,
      glow: chest.glow,
      x: chest.x,
      y: chest.y,
      ageMs: 0,
      lidDone: false,
      burstDone: false,
    });
    // Panel-Renderer: Untertitel-/Icon-Position fixen, sobald die UI die
    // Sequenz aufgesetzt hat (onChestOpen läuft synchron beim emit).
    this.scene.time.delayedCall(30, () => this.applyPanelFix());
  }

  /**
   * M10-chest-reveal: Untertitel-Position — ChestSystem-eigener Renderer-Fix
   * zur Laufzeit (UI.ts ist für diese Lane Tabu, Supervisor 27.11.). Der
   * Untertitel wird über seinen Text eindeutig identifiziert und auf die
   * überlappungsfreie Position aus `chestPanelLayout` gesetzt; das Truhen-Icon
   * geht auf Layout-Position/-Skalierung (größer, Kernmoment), die Evo-
   * Hinweiszeilen rücken unter das größere Icon. Es wird nur das existierende
   * Objekt umpositioniert — kein Duplikat-Rendering, keine UI.ts-Änderung.
   * Idempotent: onChestOpen setzt Skalierung/Textur bei jeder Truhe neu,
   * deshalb läuft der Fix bei jedem Öffnen.
   */
  private applyPanelFix(): void {
    const ui = this.scene.scene.get("ui");
    const group = ui?.children.getByName("chest-group") as Phaser.GameObjects.Container | null;
    if (!group) return;
    const oy = Math.round((GAME_HEIGHT - 270) / 2);
    const layout = chestPanelLayout(oy);
    for (const obj of group.list) {
      const ch = obj as Phaser.GameObjects.Container & {
        valueText?: string;
        texture?: Phaser.Textures.Texture | null;
      };
      if (typeof ch.valueText === "string" && ch.valueText === "BELOHNUNGEN ROLLEN ...") {
        ch.setName("chest-subtitle");
        ch.setY(layout.subtitleY);
      } else if (ch.texture && String(ch.texture.key).startsWith("chest_")) {
        ch.setName("chest-icon");
        ch.setY(layout.iconY).setScale(layout.iconScale);
      }
    }
    const hints = [group.getByName("chest-hint-0"), group.getByName("chest-hint-1")];
    hints.forEach((t, i) => (t as unknown as { setY(y: number): unknown } | null)?.setY(layout.hintY[i]));
  }

  /** Aufleuchten → Deckel/Burst → Ausklang; deterministisch pro Opening. */
  private updateOpenings(dt: number): void {
    const dtMs = dt * 1000;
    // M11-S5-Bindung (K3, m11-sim-boss-chest-bind): Welt-Sequenz als Sim-Schritt
    // (stepChestOpenings, op-für-op zum v1-Inline): Alter/Deckel/Burst/TTL-
    // Übergänge im Reverse-Loop + Entfernen nach TTL (Reihenfolge der
    // Verbleibenden erhalten). Ereignis-Indizes beziehen sich auf den Stand
    // VOR dem Schritt — Referenz-Snapshot in ein wiederverwendetes Array.
    const refs = this.openingRefs;
    refs.length = 0;
    for (const o of this.openings) refs.push(o);
    const events = this.openEvents;
    events.length = 0;
    const n = stepChestOpenings(this.openings, dtMs, events);
    // Glow/Bob der Überlebenden (v1-Reihenfolge: rückwärts). Die finalen Glow-
    // Updates der TTL-zerstörten Openings entfallen — die Objekte werden im
    // selben Frame zerstört und nie gerendert (nicht beobachtbar).
    for (let i = this.openings.length - 1; i >= 0; i--) {
      const o = this.openings[i];
      const glowPhase = chestGlowPhase(o.ageMs);
      o.glow.setAlpha(0.55 + glowPhase * 0.45);
      o.glow.setScale(0.34 + glowPhase * 0.26);
      // Bob ruht während der Sequenz; Sprite steht auf der Basisposition.
      o.sprite.setY(Math.round(o.y));
    }
    // Ereignisse in Sim-Reihenfolge (Reverse-Loop) ausführen: Deckel → Burst →
    // Freigabe — die Burst-Pool-Pop-Reihenfolge bleibt bitgleich.
    for (let i = 0; i < n; i++) {
      const ev = events[i];
      const o = refs[ev.index];
      if (ev.event === "lid") {
        applyTexture(o.sprite, "chest_open");
      } else if (ev.event === "burst") {
        this.spawnBurst(o.x, o.y - 4);
      } else {
        o.sprite.destroy();
        o.glow.destroy();
      }
    }
    this.updateBurst(dt);
  }

  /** Münzen-/Funken-Burst aus dem eigenen Pool (deterministische Spec). */
  private spawnBurst(x: number, y: number): void {
    for (const spec of chestBurstSpec()) {
      const p = this.burstFree.pop();
      if (!p) return; // Pool aus: Rest fällt still weg (Cap, kein Wachstum)
      p.spec = spec;
      p.x0 = x;
      p.y0 = y;
      p.t = -spec.delayMs / 1000;
      p.img.setTexture(spec.kind === "coin" ? "fx_coin" : "fx_spark")
        .setBlendMode(spec.kind === "spark" ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL)
        .setTint(spec.kind === "spark" ? PAL[fxLightIndex("lantern")] : PAL[fxLightIndex("amber")])
        .setScale(spec.scale)
        .setAlpha(1)
        .setPosition(Math.round(x), Math.round(y))
        .setVisible(true);
    }
  }

  private updateBurst(dt: number): void {
    for (const p of this.burstPool) {
      if (!p.spec || !p.img.visible) continue;
      p.t += dt;
      if (p.t < 0) continue;
      const life = p.spec.lifeMs / 1000;
      const prog = Math.max(0, Math.min(1, p.t / life));
      const ease = 1 - (1 - prog) ** 3;
      p.img.setPosition(
        Math.round(p.x0 + Math.cos(p.spec.angle) * p.spec.dist * ease),
        Math.round(p.y0 + Math.sin(p.spec.angle) * p.spec.dist * ease - prog * 6),
      ).setAlpha(1 - prog)
        // Pixel-Grid (art-director): Skalierung in 0.5-Schritten (fx_coin ist
        // 2x2) → Partikelbreite bleibt ganzzahlig (1/2/3 px), kein Flackern.
        .setScale(Math.max(0.5, Math.round(p.spec.scale * (1 - prog * 0.6) * 2) / 2));
      if (prog >= 1) {
        p.img.setVisible(false);
        p.spec = null;
        this.burstFree.push(p);
      }
    }
  }

  remove(chest: ChestRuntime): void {
    const idx = this.chests.indexOf(chest);
    if (idx >= 0) this.chests.splice(idx, 1);
    chest.sprite.destroy();
    chest.glow.destroy();
    if (this.chests.length === 0) this.arrow.setVisible(false);
  }

  clear(): void {
    for (const chest of this.chests) {
      chest.sprite.destroy();
      chest.glow.destroy();
    }
    this.chests.length = 0;
    this.spawns.length = 0;
    this.director.reset();
    for (const o of this.openings) {
      o.sprite.destroy();
      o.glow.destroy();
    }
    this.openings.length = 0;
    for (const p of this.burstPool) {
      p.img.setVisible(false);
      p.spec = null;
    }
    this.burstFree.length = 0;
    this.burstFree.push(...this.burstPool);
    this.arrow.setVisible(false);
  }

  get count(): number {
    return this.chests.length;
  }
}
