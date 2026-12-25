/**
 * m11-render3d-boss-spawn-komposition (K3): Pins für die Spawn-Komposition im
 * Spawn-Moment (A10-Restpunkt, art-director „Boss spawnt am oberen Rand HINTER
 * seiner HP-Leiste, Banner überdeckt die Mitte").
 *
 * Gepinnt wird rein, ohne WebGL:
 * - Anker-Werte (aus dem K1-Sweep eingefroren, docs/lanes/
 *   m11-render3d-boss-spawn-komposition.md): front 0,5 / side 2,6 — Anheben
 *   gegenüber dem boss-stage-Stand 1,45/3,8 ist BEGRÜNDET: der alte Wert war an
 *   der dist-14-Kamera eingefroren; seit m11-render3d-kamera-zielbild steht
 *   CAM_SETUP.game auf dist 25, der Boss hing mit nur 24 px Clearance knapp
 *   unter der Banner-Zone (Vorher-Beleg boss-spawn-komp-vor.json).
 * - Kamera-Guard: Probe-Kamera-Konstanten == main.ts CAM_SETUP.game (nur
 *   gelesen; main.ts ist in node side-effect-frei, siehe Main-Header).
 * - Kopf-Freiheit im Spawn-Moment je Boss: analytische BBox-Projektion des
 *   Boss-Billboards am Anker (worst-case grow = max der Rise-Kurve, Overshoot
 *   ~1,06) gegen die Banner-Union (Platte ∪ HP-Leiste) aus dem echten hud.ts
 *   ViewModel (Phase "active" = Spawn-Moment, bossBarGeometry nur gelesen).
 * - Bestehende Boss-Pins (tests/render3d-boss-stage.test.ts) bleiben NICHT
 *   angehoben: front 0,5 < 1,7 und headAngle atan(2,6/(0,5+9)) = 15,3° > 12,5°
 *   erfüllen die alten Sichtkorridor-Pins unverändert (Suite grün).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CAM_SETUP } from "../src/render3d/main";
import {
  BOSS_SPAWN_ANCHOR_FRONT_M,
  BOSS_SPAWN_ANCHOR_SIDE_M,
  BOSS_SPAWN_INTRO_TICKS,
  BOSS_SPAWN_KOMP_GAME_CAM,
  WORLD_HEIGHT_M,
  bossSpawnAnchor,
  bossSpawnRise,
} from "../src/render3d/bosses";
import { heightNearest } from "../src/render3d/worldfield";
import { createSimBindSource } from "../src/render3d/simSource";
import { demoHudCoreState, hudViewModelWithBoss } from "../src/render3d/hud";

/** Canvas-Logikauflösung der Probe (640×360, wie bootBossSpawnKompProbe). */
const W = 640;
const H = 360;

/** max der Rise-Kurve = worst-case grow im Spawn-Moment (Overshoot). */
function maxRise(): number {
  let max = 0;
  for (let t = 0; t <= BOSS_SPAWN_INTRO_TICKS; t++) max = Math.max(max, bossSpawnRise(t));
  return max;
}

/** Banner-Union (Platte ∪ HP-Leiste) aus dem echten hud-ViewModel, Phase active. */
function bannerUnion(): { x: number; y: number; w: number; h: number; bottom: number } {
  const vm = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "active"));
  const rects = [vm.boss?.plate, vm.boss?.bar?.box].filter(Boolean) as Array<{
    x: number; y: number; w: number; h: number;
  }>;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x, y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
    bottom: Math.max(...rects.map((r) => r.y + r.h)),
  };
}

describe("K3 Spawn-Anker-Pins: eingefrorene Werte + Kamera-Guard (A10-Restpunkt)", () => {
  it("Anker = K1-Sweep-Bester front 0,5 / side 2,6 (komposition: Kopf UNTER der Banner-Zone)", () => {
    // Bewusst gepinnt: jede Änderung braucht neuen Sweep + Doku-Eintrag.
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBe(0.5);
    expect(BOSS_SPAWN_ANCHOR_SIDE_M).toBe(2.6);
  });

  it("Probe-Kamera == main.ts CAM_SETUP.game (nur gelesen; Kamera-Distanz unverändert)", () => {
    expect(BOSS_SPAWN_KOMP_GAME_CAM.dist).toBe(CAM_SETUP.game.dist);
    expect(BOSS_SPAWN_KOMP_GAME_CAM.tiltDeg).toBe(CAM_SETUP.game.tiltDeg);
    expect(BOSS_SPAWN_KOMP_GAME_CAM.fov).toBe(CAM_SETUP.game.fov);
    expect(BOSS_SPAWN_KOMP_GAME_CAM.lift).toBe(CAM_SETUP.game.lift);
        // Kamera-Distanz-Korridor (Urteil m11-render3d-kamera-zielbild, Ziel 18–22 m
    // Sichtfeld; dist 25 ist der gepinnte Ist-Stand — NICHT ändern):
    expect(CAM_SETUP.game.dist).toBe(17);
  });
});

describe("K3 Kopf-Freiheit im Spawn-Moment je Boss (analytische BBox-Projektion)", () => {
  // Spieleraufnahme wie render3d-boss-stage.test.ts: SimBindSource, fester Seed.
  const src = createSimBindSource();
  const px = src.view.playerX;
  const pz = src.view.playerZ;
  const banner = bannerUnion();
  const grow = maxRise(); // worst case: Overshoot der Rise-Kurve

  function screenRectFor(bossHeightM: number, side: 1 | -1): {
    x0: number; y0: number; x1: number; y1: number;
  } {
    const [ax, az] = bossSpawnAnchor(side, px, pz);
    const groundY = heightNearest(ax, az);
    // gameCamera-Formel (main.ts CAM_SETUP.game-Pfad, Spieler-Texel-Snap):
    const camGroundY = heightNearest(px, pz);
    const tilt = (BOSS_SPAWN_KOMP_GAME_CAM.tiltDeg * Math.PI) / 180;
    const dist = BOSS_SPAWN_KOMP_GAME_CAM.dist;
    const texel = (2 * dist * Math.tan((BOSS_SPAWN_KOMP_GAME_CAM.fov * Math.PI) / 360)) / H;
    const sx = Math.round(px / texel) * texel;
    const sz = Math.round(pz / texel) * texel;
    const cam = new THREE.PerspectiveCamera(BOSS_SPAWN_KOMP_GAME_CAM.fov, W / H, 0.5, 300);
    cam.position.set(sx, camGroundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
    cam.updateProjectionMatrix();
    cam.lookAt(sx, camGroundY + BOSS_SPAWN_KOMP_GAME_CAM.lift, sz);
    cam.updateMatrixWorld();
    // Billboard-BBox: Breite = Höhe = bossHeightM·grow (PlaneGeometry 1×1
    // skaliert), Fußpunkt auf Geländehöhe am Anker. Tiefe ±0,1 m (dünne Ebene).
    const hgt = bossHeightM * grow;
    const box = {
      minX: ax - hgt / 2, maxX: ax + hgt / 2,
      minY: groundY, maxY: groundY + hgt,
      minZ: az - 0.1, maxZ: az + 0.1,
    };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.maxX : box.minX, i & 2 ? box.maxY : box.minY, i & 4 ? box.maxZ : box.minZ);
      v.project(cam);
      const sxpx = (v.x * 0.5 + 0.5) * W;
      const sypx = (-v.y * 0.5 + 0.5) * H;
      x0 = Math.min(x0, sxpx); y0 = Math.min(y0, sypx);
      x1 = Math.max(x1, sxpx); y1 = Math.max(y1, sypx);
    }
    return { x0, y0, x1, y1 };
  }

  function headOverlapBannerPx(rect: { x0: number; y0: number; x1: number; y1: number }): number {
    // Kopf = oberes Drittel der BBox (Definition wie im Probe, K1).
    const headY1 = rect.y0 + (rect.y1 - rect.y0) / 3;
    const ox = Math.max(0, Math.min(rect.x1, banner.x + banner.w) - Math.max(rect.x0, banner.x));
    const oy = Math.max(0, Math.min(headY1, banner.y + banner.h) - Math.max(rect.y0, banner.y));
    return Math.round(ox * oy);
  }

  for (const [boss, heightM] of Object.entries(WORLD_HEIGHT_M)) {
    it(`${boss} (${heightM} m): Kopf im Spawn-Moment frei von Banner-Union (0 px, beide Seiten)`, () => {
      for (const side of [1, -1] as const) {
        const rect = screenRectFor(heightM, side);
        expect(headOverlapBannerPx(rect)).toBe(0);
        // Zusätzlich Klartext-Pin: Kopf beginnt UNTERHALB der Banner-Zone.
        expect(rect.y0).toBeGreaterThanOrEqual(banner.bottom);
        // vollständig im Bild (Spawn-Moment nicht am Rand abgeschnitten):
        expect(rect.x0).toBeGreaterThanOrEqual(0);
        expect(rect.x1).toBeLessThanOrEqual(W);
        expect(rect.y1).toBeLessThanOrEqual(H);
      }
    });
  }

  it("Clearance unter dem Banner bleibt robust (bone_lord worst ≥ 20 px @ 640x360, neue Kamera)", () => {
    // v3-Lens-Shift (FOV 73,72°): der 3-m-Boss erscheint bei 640x360 mit
    // ~28 px Abstand unter der Banner-Zone (vorher 47 px bei FOV 25°).
    const rect = screenRectFor(WORLD_HEIGHT_M.bone_lord, 1);
    const headClearance = rect.y0 - banner.bottom;
    expect(headClearance).toBeGreaterThanOrEqual(20);
  });
});
