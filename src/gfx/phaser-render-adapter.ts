/**
 * m11-split K2 (#14650): Phaser-Adapter für die Render-Ports.
 *
 * „Phaser als Adapter dahinter“ (Dom 2026-11-28T20:40Z): Diese Datei ist die
 * EINZIGE Stelle, die Phaser-Szenen-API in Sprite-Handles übersetzt. Sie ist
 * Render-Code (importiert phaser) und wird vom Sim-Code nie importiert —
 * der Guard-Test (tests/sim-render-guard.test.ts) erzwingt das für src/logic
 * und künftig src/sim.
 *
 * Wrappen ist nicht nötig: Phaser.GameObjects.Image erfüllt SpritePort
 * strukturell (siehe render-port.ts Kopf). Der Adapter erzeugt das Image
 * über die makeImage-Semantik (Runtime-Atlas-Auflösung) und liefert es als
 * SpritePort getypt zurück.
 */
import type Phaser from "phaser";
import { makeImage } from "./atlas";
import type { RenderPort, SpritePort } from "./render-port";

export class PhaserRenderPort implements RenderPort {
  constructor(private readonly scene: Phaser.Scene) {}

  image(key: string, x: number, y: number): SpritePort {
    return makeImage(this.scene, x, y, key);
  }
}

// Statische Konformitätsprüfung (nur Compile-Zeit, kein Runtime-Code):
// Phaser.GameObjects.Image muss SpritePort strukturell erfüllen — sonst
// bricht der Build, bevor ein Sim-Modul versehentlich Phaser-Typen annimmt.
type ImageSatisfiesSpritePort = Phaser.GameObjects.Image extends SpritePort ? true : never;
const IMAGE_SATISFIES_SPRITE_PORT: ImageSatisfiesSpritePort = true;
void IMAGE_SATISFIES_SPRITE_PORT;
