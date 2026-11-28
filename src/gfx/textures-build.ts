/**
 * m11-split K3 (#14651): sammelnder Textur-Creator (Render-Seite).
 *
 * createAllTextures wurde aus src/gfx/textures.ts hierher gezogen, damit
 * textures.ts phaser-frei bleibt (nur Daten + Canvas-Bytes). Diese Datei
 * importiert die phaser-seitigen Creator (icons/chars/enemySprites/gen-fx/
 * bakeAtlas) und gehört damit zur Render-Seite — src/logic/src/sim importieren
 * sie nie (Guard: tests/sim-render-guard.test.ts).
 */
import { addGridTexture, SPRITE_GRIDS } from "./textures";
import { createLightTexture, createVignetteTexture, createShadowTexture } from "./textures";
import { createRingTexture, createEnemyProjectileTextures, createTelegraphTextures } from "./textures";
import type Phaser from "phaser";
import { createIconTextures } from "./icons";
import { createCharTextures } from "./chars";
import { createEnemyTextures, createBossTextures } from "./enemySprites";
import { createFxTextures } from "./gen-fx";
import { bakeStaticAtlas } from "./bakeAtlas";
import { GEN_UI } from "./gen-ui";
import { GEN_TITLE } from "./gen-title";
import { GEN_PROPS } from "./gen-props";

/** Erzeugt alle Sprite-Texturen + Licht/Vignette (idempotent je Key). */
export function createAllTextures(scene: Phaser.Scene): void {
  createCharTextures(scene);
  for (const [key, def] of Object.entries(SPRITE_GRIDS)) {
    addGridTexture(scene, key, def.rows, def.w, def.h);
  }
  createEnemyTextures(scene);
  createBossTextures(scene);
  for (const [key, def] of Object.entries(GEN_TITLE)) {
    addGridTexture(scene, key, def.frames[0], def.w, def.h);
  }
  for (const [key, def] of Object.entries(GEN_UI)) {
    def.frames.forEach((rows, i) => {
      addGridTexture(scene, i === 0 ? key : `${key}_${i + 1}`, rows, def.w, def.h);
    });
  }
  for (const [key, def] of Object.entries(GEN_PROPS)) {
    addGridTexture(scene, key, def.frames[0], def.w, def.h);
  }
  createLightTexture(scene);
  createVignetteTexture(scene);
  createShadowTexture(scene);
  createFxTextures(scene);
  createRingTexture(scene, "ring_burst", [17, 19, 21, 13]);
  createRingTexture(scene, "ring_seal", [20, 21, 13]);
  createRingTexture(scene, "ring_soul", [8, 12, 13]);
  createEnemyProjectileTextures(scene);
  createTelegraphTextures(scene);
  createIconTextures(scene);
  // K2 m10-atlas-pack: statische Klein-Texturen (Props, Icons, Player-/Portrait-
  // Frames) nach dem Erzeugen in Atlas-Seiten <= 2048 px kopieren. Die Keys
  // bleiben unveraendert (Re-Registrierung ueber geteilte GL-Textur), daher
  // brauchen die Aufrufer (GroundRenderer, UI) keine Aenderung.
  bakeStaticAtlas(scene);
}
