/**
 * m11-split K2 (#14650): Render-Port-Verträge — DIE Render-Schnittstelle des
 * S0-Trennschnitts (Plan v2.md Karte 1: „Spielzustand/Logik ohne
 * Phaser-Abhängigkeit, Render-Schnittstelle“).
 *
 * Diese Datei ist absichtlich PHASER-FREI (und three-frei): sie darf von
 * Sim-Code (src/logic, künftig src/sim) importiert werden, ohne die
 * Sim↔Render-Grenze zu verletzen. Der Import-Guard-Test
 * (tests/sim-render-guard.test.ts) duldet genau diesen Import.
 *
 * Richtung der Abhängigkeiten (S0-Konvention):
 *   render (Adapter, Phaser) ──implementiert──▶ RenderPort/SpritePort
 *   sim (logic/sim) ──kennnt nur──▶ RenderPort/SpritePort (Typen)
 *   sim importiert NIE phaser/three/src/scenes/src-gfx.
 *
 * Phaser-Kompatibilität: Phaser.GameObjects.Image/Sprite erfüllen SpritePort
 * strukturell (gleiche Methodensignaturen, chainable `this`) — der Adapter
 * muss daher NICHT wrappen; „Phaser als Adapter“ bedeutet: Phaser-Objekte
 * werden NUR an der Adaptergrenze erzeugt und danach als SpritePort getypt.
 */

/** Blend-Modi in Port-Semantik. Zahlen (Phaser BlendModes) werden durchgereicht.
 * ACHTUNG (Reviewer m11-split): Phaser.Image.setBlendMode akzeptiert nur Zahlen —
 * ein Adapter MUSS "add"/"normal" auf Phaser.BlendModes mappen, bevor ein
 * Phaser-Sprite den Wert erhält. Der heutige Phaser-Adapter wrapt nicht
 * (strukturelle Konformität), daher nutzen Konsumenten heute Zahlen. */
export type BlendMode = number | "add" | "normal";

/**
 * Ein Sprite-Handle aus Sicht des Sim-Codes: Position/Tiefe/Sichtbarkeit/
 * Optik. Bewusst SCHMAL — nur die Operationen, die die gemischten Systeme
 * (Inventar K1: 12/14 „gemischt“) heute auf Sprite-Zustand aufrufen:
 * setVisible/setAlpha/setPosition/setScale/setDepth/setRotation/setBlendMode/
 * setTint/setTintFill/clearTint/setY/setActive/setTexture (+ Lesezugriff
 * x/y/frame.name/texture.key für „nur bei Änderung setzen“-Vergleiche).
 * Nicht enthalten (bewusst, S2/S5): Origin, ScrollFactor, Crop, Tinten-
 * detailsteuerung, Interaktion — das bleibt Render-Seite.
 */
export interface SpritePort {
  /** Welt-/Screen-Position (lesend; schreibend über setPosition). */
  readonly x: number;
  readonly y: number;
  /** Aktueller Frame-Name (für currentFrame-Vergleiche). */
  readonly frame: { readonly name: string };
  /** Aktueller Textur-Key (für sameTexture-Vergleiche). */
  readonly texture: { readonly key: string };
  /** Sichtbarkeit („nur bei Änderung setzen“-Pfade, Run.ts). */
  readonly visible: boolean;
  /** Alpha 0..1 (Run.ts: nur bei Änderung setzen). */
  readonly alpha: number;
  /** Erster Tint-Slot (Run.ts: Flash/Rot-Nur-bei-Änderung). */
  readonly tintTopLeft: number;

  setPosition(x: number, y: number): this;
  setY(y: number): this;
  setDepth(depth: number): this;
  setScale(scale: number, scaleY?: number): this;
  setRotation(radians: number): this;
  setAlpha(alpha?: number): this;
  setVisible(visible: boolean): this;
  setActive(active: boolean): this;
  setTexture(key: string): this;
  setBlendMode(mode: BlendMode): this;
  setTint(tint?: number, tint2?: number): this;
  setTintFill(tint?: number, tint2?: number): this;
  clearTint(): this;
  setFlipX(flip: boolean): this;
  /** Gibt die Ressource frei (Pool-Rückbau / Szenen-Abbau). */
  destroy(): void;
}

/**
 * Fabrik für Sprite-Handles aus Sicht des Sim-Codes. Der Phaser-Adapter
 * (src/gfx/phaser-render-adapter.ts) implementiert sie auf Phaser.Scene;
 * Tests nutzen eine In-Memory-Implementierung. Der Sim erstellt Sprites
 * ausschließlich über diese Schnittstelle — niemals direkt über
 * `scene.add.*` (das ist Render-Code).
 */
export interface RenderPort {
  /**
   * Erzeugt ein Image-Sprite mit Atlas-Frame `key`. Der Adapter entscheidet,
   * ob der Key aus dem Runtime-Atlas kommt (makeImage-Semantik).
   */
  image(key: string, x: number, y: number): SpritePort;
}
