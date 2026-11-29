import Phaser from "phaser";
import type { GemSize } from "../logic/xp";
// M11-S5-Bindung (K3, Lane m11-sim-boss-chest-bind): Drop-/Merge-/Sammel-Kern
// als Sim-SSOT (GemDirectorSoA + reine Helfer, op-für-op zum v1-Inline-Pfad,
// bitgleich getestet in tests/sim-boss-chest-port.test.ts) — PickupSystem ist
// der Sprite-/Moment-Adapter; src/sim bleibt phaser-frei (Import-Guard).
import {
  GemDirectorSoA,
  magnetRadiusFor as magnetRadiusForSim,
  MAX_VISIBLE_GEMS as MAX_VISIBLE_GEMS_SIM,
  mergeGemValues as mergeGemValuesSim,
  rollGemSize,
} from "../sim/systems-chest";
import { DEPTH } from "../gfx/depth";
import { applyTexture, makeImage } from "../gfx/atlas";
import { iconKeyForOffer } from "../gfx/icons";
import { C, PAL } from "../palette";
import { getAudio, SFX_KEYS } from "../audio/AudioSystem";

interface GemRuntime {
  sprite: Phaser.GameObjects.Image;
  size: GemSize;
  value: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  active: boolean;
  age: number;
}

/** M10-Draw-Cap: harte Obergrenze sichtbarer Kristalle, unabhängig von der
 *  LOD-Stufe. Mehr als 120 Gems bringen im Chaos keinen Lesbarkeitsgewinn,
 *  kosten aber je ein Draw-Objekt. Überschuss wird verlustfrei verschmolzen.
 *  K3-Bindung: Wert aus der Sim-SSOT (systems-chest), kein Duplikat. */
export const MAX_VISIBLE_GEMS = MAX_VISIBLE_GEMS_SIM;

/** m10-gem-value-reading r2 (art-director): LOD-Dim 0,55 machte alle drei
 *  Rampenfarben zu Matsch (Kern (143,71,62) statt crimson). Gems sind bereits
 *  gecappt — der Dim ist nur noch leicht: 0,8 statt 0,55. Nur Darstellung,
 *  keine XP-Wirtschaft. */
export const GEM_DIM_ALPHA = 0.8;
export const GEM_FULL_ALPHA = 0.9;

/** Magnetradius als Vielfaches des Pickup-Radius (M10-Messung: siehe Lane-Doku). */
export const MAGNET_RADIUS_FACTOR = 2.2;

/** M10: Zusätzlicher Magnet-Aufschlag bei vollem Feld (0..+50 %), damit
 *  dicht liegende Kristalle trotz Deckel zuverlässig eingesammelt werden. */
export const MAGNET_COUNT_SCALE = 0.5;

/** M10-Messwerte: von der Abnahme über `scene.pickups.stats` gelesen. */
export interface PickupStats {
  /** drop()-Aufrufe insgesamt (inkl. verworfener). */
  dropped: number;
  /** tatsächlich als Kristall angelegte Drops. */
  added: number;
  /** wegen vollem Cap verworfene Drops (XP-Verlust vor der Cap-Härtung). */
  rejected: number;
  /** per Alter (90 s) recycelte Kristalle (XP-Verlust). */
  expired: number;
  /** eingesammelte Kristalle + summierte XP. */
  collected: number;
  collectedXp: number;
  /** M10: bei vollem Cap verschmolzene Drops (statt verworfen). */
  mergedGems: number;
  /** M10: bei der Verschmelzung direkt gutgeschriebene Rest-XP. */
  mergedXp: number;
  /** M10-Draw-Cap: jemals als Drop erzeugte XP (Kontrolle der XP-Erhaltung). */
  spawnedXp: number;
  /** M10-Draw-Cap: tatsächlich an den Spieler gutgeschriebene XP. */
  grantedXp: number;
}

/** Ergebnis einer Verschmelzung: kanonische Größe + Rest-XP. */
export interface GemMerge {
  size: GemSize;
  value: number;
  credited: number;
}

// ── M10-Pickup-Moment (A10-Lesbarkeit, Dom 21:45Z) ─────────────────────────
//
// Das Einsammeln eines Powerups (Level-up-Wahl oder Truhe) war bisher ein
// lautloser Stat-Austausch — im 500er-Chaos geht verloren, WANN welche
// Stärke aktiv wurde. Der Moment ist bewusst kurz (~0,4 s) und wird in
// Zielgröße gezeichnet: Icon 16x16 @ Scale 1, 1-px-Rim/Ring in Ganzzahl-
// schritten, nur Palettenfarben (kein Mixel, nie > 1x hochskaliert).
// Eigene Phaser-Objekte, eigene Uhr in update() — kein FxSystem-Slot,
// keine Tweens im Massenpfad; der Gem-Pfad bleibt unberührt.

/** M10: Audio-Key des Aufnahme-Moments. "powerup" wird von der sfx-distinct-
 *  Lane in SFX_KEYS/SFX_CONFIG ergänzt (WAV + Mixing-Werte); src/audio ist von
 *  jener Lane geclaimed. Der Guard unten spielt den Sound daher nur, wenn der
 *  Key vorhanden ist — ohne ihn bleibt der Moment still statt zu crashen. */
const POWERUP_SFX_ID = "powerup" as Parameters<ReturnType<typeof getAudio>["play"]>[0];

/** Gesamtdauer eines Aufnahme-Moments (s). Abnahme: <= 0,5 s. */
export const MOMENT_DURATION = 0.4;
/** Maximal parallele Momente (gekettete Level-ups); Ältester wird beendet. */
export const MAX_MOMENTS = 3;
/** Icon-Größe (Spielpixel) — wird mit Scale 1 gezeichnet (kein Mixel). */
export const MOMENT_ICON_SIZE = 16;
/** Ring-Radius in 1-px-Schritten (Aufblitz-Welle um den Spieler). */
export const MOMENT_RING_FROM = 8;
export const MOMENT_RING_TO = 16;
/** Rim-Breite in px (A10-Vertrag: 1-px-Stufen). */
export const MOMENT_RIM_PX = 1;
/** Rim bleibt bis zu diesem Anteil der Dauer sichtbar (art-director Runde 1:
 *  vorher war der volle Rim exakt während des Aufblitz-Blocks aktiv). */
export const MOMENT_RIM_UNTIL = 0.6;
/** Mindest-Alpha der Ring-Welle — stirbt nicht mehr vor Radius 16. */
export const MOMENT_RING_MIN_ALPHA = 0.45;
/** Aufblitz je Powerup = Akzentfarbe (im spec.flash); Laternenweiß würde in
 *  der hellen Level-up-Säule untergehen, die zur selben Zeit läuft. */
/** Über den Gegner-Projektilen, unter dem Licht — im Chaos lesbar. Kein ADD:
 *  Icon (tintFill) und 1-px-Grafik rendern in NORMAL-Blend — der Moment kostet
 *  keine Blend-Grenze und bleibt bewusst oberhalb des Glow-Bands
 *  (m10-blend-band-followup K2: Lesbarkeit im Chaos geht vor Banddisziplin;
 *  Blend-Zähler-Beleg docs/lanes/m10-blend-band-followup.md). */
export const MOMENT_DEPTH = DEPTH.enemyShot + 1;

/** Paletten-Akzentfarbe je Powerup (sprechbare Unterscheidbarkeit im Chaos). */
export const POWERUP_ACCENT: Record<string, number> = {
  boots: C.marshLight, // Windstiefel — helles Moor-Grün
  tome: C.fogBlue, // Arkanes Buch — Nebelblau
  heart: C.crimson, // Eisenherz — Karmesin
  charm: C.amber, // Magnetamulett — Bernstein
  whetstone: C.paleMist, // Wetzstein — heller Dunst (Eisen)
  hourglass: C.glow, // Sanduhr — Glow-Gold
};

/** Datenblatt eines Moments (rein, für Tests + Zeichnen). */
export interface MomentSpec {
  iconKey: string;
  accent: number;
  /** Aufblitz-Farbe (Palette). Default = Akzent; tome liest sich als grau,
   *  dort paleMist + fogBlue-Rim (art-director Runde 1). */
  flash: number;
  /** 1-px dunkle Gegenkontur außen um den Rim (Palette-Ink) — hebt helle/
   *  bodenähnliche Akzente (boots grün auf Moor, whetstone grau auf Skeletten,
   *  tome grau-blau) vom Umfeld ab (art-director Runde 1). */
  edge: number;
  iconSize: number;
  /** Scale des Icons — fest 1: Effekt in Zielgröße, nie hochskaliert. */
  scale: 1;
  ringFrom: number;
  ringTo: number;
  rimPx: 1;
  durationS: number;
}

/** Spezifikation des Moments für ein Powerup (null = unbekannte id). */
export function pickupMomentSpec(id: string): MomentSpec | null {
  const accent = POWERUP_ACCENT[id];
  if (accent === undefined) return null;
  return {
    iconKey: iconKeyForOffer("passive", id),
    accent,
    // tome: fogBlue liest sich als grau — Aufblitz paleMist über fogBlue-Rim
    // macht die blaue Signatur lesbar (art-director Runde 1).
    flash: id === "tome" ? C.paleMist : accent,
    edge: C.ink,
    iconSize: MOMENT_ICON_SIZE,
    scale: 1,
    ringFrom: MOMENT_RING_FROM,
    ringTo: MOMENT_RING_TO,
    rimPx: MOMENT_RIM_PX,
    durationS: MOMENT_DURATION,
  };
}

/** Neue/gestufte Powerups zwischen zwei Passiv-Ständen (rein, für Tests). */
export function diffPassiveAcquisitions(
  prev: readonly { id: string; level: number }[],
  next: readonly { id: string; level: number }[],
): { id: string; kind: "new" | "upgrade" }[] {
  const before = new Map(prev.map((p) => [p.id, p.level]));
  const out: { id: string; kind: "new" | "upgrade" }[] = [];
  for (const p of next) {
    const was = before.get(p.id);
    if (was === undefined) out.push({ id: p.id, kind: "new" });
    else if (p.level > was) out.push({ id: p.id, kind: "upgrade" });
  }
  return out;
}

/** Laufzeitdatensatz eines aktiven Aufnahme-Moments (public für Tests/Messung). */
export interface PowerupMoment {
  id: string;
  icon: Phaser.GameObjects.Image;
  fx: Phaser.GameObjects.Graphics;
  /** Verstrichene Zeit (s). */
  t: number;
  /** Weltbasisposition (Spieler beim Erwerb). */
  x: number;
  y: number;
  /** Icon-Grundlinie (ganzzahlig), inkl. Staffelung bei Parallelen. */
  baseY: number;
}

/**
 * M10: Zwei Kristall-Werte verschmelzen, ohne XP zu verlieren. K3-Bindung:
 * Delegation an die Sim-SSOT (systems-chest.mergeGemValues, op-für-op).
 * Kanonische Größen bleiben eindeutig (small=2, medium=6, large=18):
 * die größtmögliche Größe <= Summe wird genommen, der Rest wird als
 * `credited` sofort dem Spieler gutgeschrieben. `value + credited` ist
 * immer exakt die Summe der Eingangswerte.
 */
export function mergeGemValues(a: number, b: number): GemMerge {
  return mergeGemValuesSim(a, b);
}

/** XP-Kristalle (3 Größen) + Aufsammelradius/Magnet. */
export class PickupSystem {
  /**
   * M11-S5-Bindung (K3, m11-sim-boss-chest-bind): Sim-SSOT des Gem-Kerns
   * (GemDirectorSoA: drop/applyCap/step, op-für-op zum v1-Inline) — Liste,
   * Stats und pendingXp leben in der Sim; `gems` unten ist der visuelle
   * Sprite-Spiegel (per Index synchronisiert, Reihenfolge sichtbar
   * unerheblich, da an gem.x/y mit gem-Textur gerendert wird).
   */
  readonly director = new GemDirectorSoA();
  gems: GemRuntime[] = [];
  /** Abnahme-Messwerte (nur zählen, keine Spielwirkung) — Sim-Zustand. */
  get stats(): PickupStats {
    return this.director.stats;
  }
  /** Letzter an update() übergebener Pickup-Radius (Abnahme-Messung). */
  lastPickupRadius = 0;
  private readonly free: GemRuntime[] = [];
  /** K3: Sammlungs-Ereignisse eines Sim-Schritts (wiederverwendet, kein Allokat). */
  private readonly collectScratch: import("../sim/systems-chest").GemCollectEvent[] = [];
  /** LOD: Kristalle abdunkeln, damit Gegner-Silhouetten lesbar bleiben. */
  private dim = false;
  private readonly scene: Phaser.Scene;

  // ── M10-Aufnahme-Moment ──
  /** Aktive Momente (Ältester zuerst). */
  readonly moments: PowerupMoment[] = [];
  /** Abnahme-Messung: je Powerup ausgelöste Momente. */
  readonly momentStats = { triggered: 0, byId: {} as Record<string, number> };
  /** Passiv-Stand des letzten update()-Durchlaufs (Erkennung neu/Upgrade). */
  private lastPassives: { id: string; level: number }[] = [];
  /** Erstes update() liefert nur den Grundzustand (kein Moment beim Run-Start). */
  private hasPassiveSnapshot = false;
  /** levelSys-Referenz wird lazily gelesen (Run-Szene); null = nicht vorhanden. */
  private levelRef: { passives: { id: string; level: number }[] } | null | undefined;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  drop(x: number, y: number, size: GemSize, rng: { next(): number }): void {
    // M11-S5-Bindung (K3): Drop-/Merge-Entscheidung in der Sim (op-für-op,
    // inkl. Merge-älteste-Semantik bei vollem Cap und RNG-Reihenfolge vx→vy);
    // der Adapter spiegelt nur die Sprite-Liste.
    this.director.drop(x, y, size, rng);
    this.syncGems();
  }

  /** Magnetradius für einen Pickup-Radius (Anziehungsbeginn exakt hier).
   *  M10-Draw-Cap: Bei vollem Feld wächst der Radius mit der Gem-Zahl
   *  (bis +50 %), damit der Deckel die Sammelrate nicht ausbremst.
   *  K3-Bindung: Delegation an die Sim-SSOT. */
  static magnetRadiusFor(pickupRadius: number, gemCount = 0): number {
    return magnetRadiusForSim(pickupRadius, gemCount);
  }

  /** Größe gewichtet würfeln. K3-Bindung: Delegation an die Sim-SSOT. */
  static rollSize(rng: { next(): number }): GemSize {
    return rollGemSize(rng);
  }

  prewarm(n: number): void {
    while (this.free.length < n) {
      const g = this.createRuntime();
      g.sprite.setVisible(false).setActive(false);
      this.free.push(g);
    }
  }

  private createRuntime(): GemRuntime {
    const sprite = makeImage(this.scene, 0, 0, "gem_small").setDepth(DEPTH.gem);
    return { sprite, size: "small", value: 1, x: 0, y: 0, vx: 0, vy: 0, active: false, age: 0 };
  }

  // ── M10-Aufnahme-Moment: API + Zeichnen ────────────────────────────────────

  /** Startet den Aufnahme-Moment für ein Powerup an der Spielerposition. */
  playPowerupMoment(id: string, x: number, y: number): void {
    const spec = pickupMomentSpec(id);
    if (!spec || !this.scene?.add) return;
    // M10: Moment hörbar machen — genau ein Play-Call je gültigem Moment;
    // unbekannte ids (kein spec) und der Gem-/XP-Pfad bleiben lautlos.
    if (POWERUP_SFX_ID in SFX_KEYS) getAudio().play(POWERUP_SFX_ID);
    if (this.moments.length >= MAX_MOMENTS) this.finishMoment(this.moments[0]);
    // Bei Parallelen (gekettete Level-ups) leicht staffeln, sonst Full-Overlap.
    const baseY = Math.round(y) - 20 - this.moments.length * 6;
    const icon = makeImage(this.scene, Math.round(x), baseY, spec.iconKey)
      .setDepth(MOMENT_DEPTH)
      .setScale(spec.scale)
      .setAlpha(1);
    icon.setTintFill(PAL[spec.flash]); // Phase 1: Aufblitz
    const fx = this.scene.add.graphics().setDepth(MOMENT_DEPTH);
    this.moments.push({ id, icon, fx, t: 0, x, y, baseY });
    this.momentStats.triggered += 1;
    this.momentStats.byId[id] = (this.momentStats.byId[id] ?? 0) + 1;
  }

  /** Beendet einen Moment sofort (Objekte weg, Slot frei). */
  private finishMoment(moment: PowerupMoment): void {
    const i = this.moments.indexOf(moment);
    if (i >= 0) this.moments.splice(i, 1);
    moment.icon.destroy();
    moment.fx.destroy();
  }

  /** Eigene Uhr des Moments: 1-px-Schritte, Palette, kein Mixel. */
  private updateMoments(dt: number): void {
    for (let i = this.moments.length - 1; i >= 0; i--) {
      const m = this.moments[i];
      if (!m.icon.active || !m.fx.active) {
        // Szenen-Restart: Phaser hat die Objekte entsorgt — Slot verwerfen.
        this.moments.splice(i, 1);
        continue;
      }
      m.t += dt;
      const p = m.t / MOMENT_DURATION;
      if (p >= 1) {
        this.finishMoment(m);
        continue;
      }
      const spec = pickupMomentSpec(m.id)!;
      // Icon steigt in 1-px-Schritten, letzte 25 % ausblenden.
      const ix = Math.round(m.x);
      const iy = m.baseY - Math.round(p * 6);
      m.icon.setPosition(ix, iy);
      if (p < 0.15) m.icon.setTintFill(PAL[spec.flash]);
      else if (m.icon.tintFill) m.icon.clearTint();
      m.icon.setAlpha(p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25);
      // 1-px-Grafik: Gegenkontur + Rim um das Icon, Ring-Welle am Spieler.
      const g = m.fx;
      g.clear();
      if (p < MOMENT_RIM_UNTIL) {
        // Dunkle Gegenkontur außen (Palette-Ink) — trennt den Akzent vom Boden.
        g.lineStyle(MOMENT_RIM_PX, PAL[spec.edge], p < 0.4 ? 1 : 0.5);
        g.strokeRect(ix - MOMENT_ICON_SIZE / 2 - 2, iy - MOMENT_ICON_SIZE / 2 - 2,
          MOMENT_ICON_SIZE + 4, MOMENT_ICON_SIZE + 4);
        // Akzent-Rim: volle Alpha bis 40 %, danach halbe (art-director Runde 1:
        // volle Rim-Präsenz nicht mehr im Aufblitz-Block "verschenken").
        g.lineStyle(MOMENT_RIM_PX, PAL[spec.accent], p < 0.4 ? 1 : 0.5);
        g.strokeRect(ix - MOMENT_ICON_SIZE / 2 - 1, iy - MOMENT_ICON_SIZE / 2 - 1,
          MOMENT_ICON_SIZE + 2, MOMENT_ICON_SIZE + 2);
      }
      const r = MOMENT_RING_FROM + Math.floor(p * (MOMENT_RING_TO - MOMENT_RING_FROM));
      // Welle läuft sichtbar bis Radius 16 (Mindest-Alpha, statt (1-p)*0.9).
      g.lineStyle(MOMENT_RIM_PX, PAL[spec.accent], Math.max(MOMENT_RING_MIN_ALPHA, 1 - p) * 0.9);
      g.strokeCircle(ix, Math.round(m.y), r);
    }
  }

  /**
   * Erkennt Powerup-Erwerb (neu/Upgrade) ohne Eingriff in Run.ts/UI.ts:
   * levelSys.passives wird pro Frame gelesen und differenziert. Level-ups und
   * Truhen landen beide in applyOffer — der Diff deckt beide Pfade ab. Das
   * erste update() liefert nur den Grundzustand.
   */
  private detectPowerupMoments(playerX: number, playerY: number): void {
    if (this.levelRef === undefined) {
      const run = this.scene as unknown as { levelSys?: { passives: { id: string; level: number }[] } } | null;
      this.levelRef = run?.levelSys?.passives ? run.levelSys : null;
    }
    const passives = this.levelRef?.passives;
    if (!passives) return;
    if (!this.hasPassiveSnapshot) {
      this.lastPassives = passives.map((p) => ({ id: p.id, level: p.level }));
      this.hasPassiveSnapshot = true;
      return;
    }
    // Billiger Vorvergleich ohne Allokation (läuft pro Frame im 500er-Chaos):
    // passives-Änderungen kommen addPassive-seitig (Append/Level-Set/Entfernung),
    // Reihenfolge ist stabil — Länge + id/level genügen als Änderungssignal.
    const prev = this.lastPassives;
    let changed = prev.length !== passives.length;
    if (!changed) {
      for (let i = 0; i < passives.length; i++) {
        if (prev[i].id !== passives[i].id || prev[i].level !== passives[i].level) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;
    const acquired = diffPassiveAcquisitions(prev, passives);
    this.lastPassives = passives.map((p) => ({ id: p.id, level: p.level }));
    for (const a of acquired) this.playPowerupMoment(a.id, playerX, playerY);
  }

  /** Aktive Momente beenden (Run-Neustart/Shutdown). */
  clearMoments(): void {
    while (this.moments.length > 0) this.finishMoment(this.moments[0]);
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    pickupRadius: number,
    onCollect: (value: number, size: GemSize) => void,
    view?: { x0: number; y0: number; x1: number; y1: number },
  ): void {
    this.lastPickupRadius = pickupRadius;
    // M10-Aufnahme-Moment: Erwerb erkennen + eigene Uhr laufen lassen.
    // Reine Zusatz-Pfade — der Gem-/XP-Pfad unten bleibt unverändert.
    this.detectPowerupMoments(playerX, playerY);
    this.updateMoments(dt);
    // M11-S5-Bindung (K3): Gem-Pfad als Sim-Schritt (GemDirectorSoA.step,
    // op-für-op zum v1-Inline): pendingXp-Flush → Ablauf-Nearest-Merge →
    // Magnet-/Dämpfungs-Kinematik → Sammlung (Distanz VOR Bewegung). Die
    // Sammlungs-Ereignisse kommen in v1-Reihenfolge zurück; der Adapter ruft
    // onCollect und spiegelt die Sprites. Scratch vor dem Schritt leeren —
    // die Sim schreibt ab Index 0, Länge = Ereigniszahl (kein Allokat).
    const collects = this.collectScratch;
    collects.length = 0;
    const result = this.director.step(dt, playerX, playerY, pickupRadius, collects);
    if (result.grantedPendingXp > 0) onCollect(result.grantedPendingXp, "small");
    for (let i = 0; i < collects.length; i++) {
      onCollect(collects[i].value, collects[i].size);
    }
    this.syncGems(view);
  }

  /**
   * K3: Sprite-Spiegel der Sim-Liste (per Index). Kein Allokat: freie
   * Runtimes wandern in den Pool, Texturen nur bei Größenwechsel. Das
   * Reihenfolge-Gefüge der Sim (shift/push/splice) wird 1:1 gespiegelt —
   * ps.gems[i] trägt exakt die Felder des i-ten Sim-Kristalls.
   */
  private syncGems(view?: { x0: number; y0: number; x1: number; y1: number }): void {
    const simGems = this.director.gems;
    const gems = this.gems;
    while (gems.length > simGems.length) {
      const g = gems.pop()!;
      g.sprite.setVisible(false).setActive(false);
      this.free.push(g);
    }
    while (gems.length < simGems.length) {
      const g = this.free.pop() ?? this.createRuntime();
      g.sprite.setVisible(true).setActive(true).setDepth(DEPTH.gem);
      gems.push(g);
    }
    for (let i = 0; i < simGems.length; i++) {
      const s = simGems[i];
      const g = gems[i];
      if (g.size !== s.size) applyTexture(g.sprite, `gem_${s.size}`);
      g.size = s.size;
      g.value = s.value;
      g.x = s.x;
      g.y = s.y;
      g.vx = s.vx;
      g.vy = s.vy;
      g.age = s.age;
      g.active = s.active;
      g.sprite.setAlpha(this.dim ? GEM_DIM_ALPHA : GEM_FULL_ALPHA);
      g.sprite.setPosition(Math.round(s.x), Math.round(s.y));
      // Kristalle ausserhalb des Viewports nicht rendern (v1-Verhalten).
      if (view) {
        const show = s.x >= view.x0 && s.x <= view.x1 && s.y >= view.y0 && s.y <= view.y1;
        if (g.sprite.visible !== show) g.sprite.setVisible(show);
      }
    }
  }

  /**
   * LOD-Cap setzen. M10: Überzählige werden nicht verworfen, sondern paarweise
   * verschmolzen (älteste zuerst, kanonische Größe, Rest-XP gutgeschrieben).
   * Danach ist `count <= cap` garantiert.
   */
  setCap(cap: number): void {
    // M11-S5-Bindung (K3): Cap + paarweise Merge (älteste zuerst, Rest-XP
    // gutgeschrieben) in der Sim (applyCap, op-für-op); danach ist count <= cap
    // garantiert. Der Adapter setzt den Dim-Flag wie v1 und spiegelt die
    // Sprites (Alpha/Textur je Spiegel-Index).
    this.director.applyCap(cap);
    this.dim = this.director.maxGems <= MAX_VISIBLE_GEMS;
    this.syncGems();
  }

  get count(): number {
    return this.gems.length;
  }

  /** Kumulierte XP aller Kristalle + noch nicht gutgeschriebener Rest (Sim). */
  get totalXp(): number {
    return this.director.totalXp;
  }

  /** Aktuell wirksame Obergrenze (Abnahme-Messung) — Sim-Zustand. */
  get cap(): number {
    return this.director.maxGems;
  }

  releaseAll(): void {
    this.clearMoments();
    for (const g of this.gems) {
      g.sprite.setVisible(false).setActive(false);
      this.free.push(g);
    }
    this.gems.length = 0;
    // K3: Sim-Liste leeren — Stats/pendingXp BLEIBEN (v1-Verhalten, bitgleich).
    this.director.gems.length = 0;
  }
}
