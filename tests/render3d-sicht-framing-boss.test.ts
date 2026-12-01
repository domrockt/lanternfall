/**
 * tests/render3d-sicht-framing-boss.test.ts — Lane
 * m11-render3d-sicht-framing-boss-closeup (K4, #30444).
 *
 * Pinnt die Framing-Verträge aus K1/K3 (Mess-JSON
 * ~/games/.evidence/m11-render3d-sicht-framing-boss-closeup/):
 * 1. Boss-Spawn: die projizierte Silhouetten-BBox (obere Schranke = Quad) des
 *    Knochenfürsten am gepinnten Spawn-Anker überlappt die HUD-Boss-Leiste mit
 *    0 px² und hält ≥ 6 px Abstand zum oberen Bildrand — bei 640×360 UND
 *    1280×720 (jeweilige HUD-Leisten-Geometrie, Phase active).
 * 2. Closeup: Default (Fokus = setup.lift 0,8 m, kein Dolly) lässt das Subjekt
 *    im unteren Bilddrittel (Hintergrund-Anteil im zentralen 40%-ROI > 55 %);
 *    mit Subjekt-Fokus 0,4 m + Dolly 3,2 m liegt das Subjekt in der Bildmitte
 *    und der Hintergrund-Anteil ≤ 55 % (K1-Grenze, unverändert übernommen).
 * 3. Bitgleichheits-Pins: sightCloseupFocusY/Dolly ohne Parameter = Bestand
 *    (lift bzw. dist), CAM_SETUP-Werte unverändert (dist/tilt/fov/lift), der
 *    Prop-LookAt-Pfad (sightLookAtY/Anchor) bleibt unberührt.
 */
import { describe, expect, it } from "vitest";
import {
  CAM_SETUP,
  sightCloseupDolly,
  sightCloseupFocusY,
  sightLookAtY,
  sightCloseupAnchor,
} from "../src/render3d/main";
import { BOSS_SPAWN_ANCHOR_FRONT_M, BOSS_SPAWN_ANCHOR_SIDE_M, WORLD_HEIGHT_M } from "../src/render3d/bosses";
import { bossBarGeometry } from "../src/ui/hud-core";
import { BOSS_BAR_H, BOSS_BAR_Y } from "../src/render3d/hud";

// ── Bild-Projektion (identisch zur game-Kamera in main.ts, Texel-Snap) ──────
type Vec3 = [number, number, number];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface CamPose {
  eye: Vec3;
  target: Vec3;
  fov: number;
  w: number;
  h: number;
}

function project(p: Vec3, cam: CamPose): { x: number; y: number } {
  const f = norm(sub(cam.target, cam.eye));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, cam.eye);
  const z = dot(d, f);
  const tv = Math.tan((cam.fov * Math.PI) / 360);
  return {
    x: ((dot(d, r) / (z * tv * (cam.w / cam.h))) * 0.5 + 0.5) * cam.w,
    y: (0.5 - dot(d, u) / (z * tv) / 2) * cam.h,
  };
}

/** Spieler-relative Kamera exakt wie main.ts (game/closeup): Eye = Anker +
 *  (0, sin(tilt)·dist, −cos(tilt)·dist), Blick auf Anker + lift, Texel-Snap. */
function anchorCamera(
  ax: number, az: number, groundY: number,
  spec: { dist?: number; tiltDeg?: number; fov: number; lift?: number },
  w: number, h: number, dollyM = 0,
): CamPose {
  const tilt = ((spec.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = spec.dist ?? 14;
  const effDist = Math.max(dist / 3, dist - dollyM);
  const texel = (2 * dist * Math.tan((spec.fov * Math.PI) / 360)) / h;
  const sx = Math.round(ax / texel) * texel;
  const sz = Math.round(az / texel) * texel;
  const pitch = (spec.tiltDeg ?? 50) * (Math.PI / 180);
  return {
    eye: [sx, groundY + Math.sin(pitch) * effDist, sz - Math.cos(pitch) * effDist],
    target: [sx, groundY + (spec.lift ?? 0.6), sz],
    fov: spec.fov,
    w,
    h,
  };
}

/** Screen-BBox des Billboard-Quadrats (Fußpunkt + Breite/Höhe). */
function quadRect(
  x: number, y: number, z: number, widthM: number, heightM: number, cam: CamPose,
): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const dx of [-widthM / 2, widthM / 2]) {
    for (const dy of [0, heightM]) {
      const p = project([x + dx, y + dy, z], cam);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
  }
  return { x0, y0, x1, y1 };
}

function overlapArea(
  r: { x0: number; y0: number; x1: number; y1: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const ox = Math.max(0, Math.min(r.x1, b.x + b.w) - Math.max(r.x0, b.x));
  const oy = Math.max(0, Math.min(r.y1, b.y + b.h) - Math.max(r.y0, b.y));
  return ox * oy;
}

const TEXEL_H = 360; // LOW_RES-Höhe der Projektion (main.ts) — gilt für die BBox
const GROW_MAX = 1.06; // Spawn-Intro-Overshoot (rise-Kurve, worst case)

describe("Boss-Spawn-Framing — Silhouette frei von der HUD-Boss-Leiste", () => {
  for (const [w, h] of [[640, 360], [1280, 720]] as const) {
    it(`${w}×${h}: 0 px² Überlappung und ≥ ${6 * (w / 640)} px Abstand oben (bone_lord, voll gewachsen)`, () => {
      const px = 64, pz = 64, groundY = 0;
      const bx = px + BOSS_SPAWN_ANCHOR_SIDE_M;
      const bz = pz + BOSS_SPAWN_ANCHOR_FRONT_M;
      const heightM = WORLD_HEIGHT_M.bone_lord * GROW_MAX;
      const cam = anchorCamera(bx, bz, groundY, CAM_SETUP.game, w, h);
      const rect = quadRect(bx, groundY, bz, heightM, heightM, cam); // Quad ist quadratisch
      const g = bossBarGeometry(w);
      const bar = { x: g.left, y: BOSS_BAR_Y, w: g.barW, h: BOSS_BAR_H };
      expect(overlapArea(rect, bar)).toBe(0);
      expect(rect.y0).toBeGreaterThanOrEqual(6 * (w / 640));
      expect(rect.y0).toBeLessThanOrEqual(h); // vollständig im Bild
    });
  }

  it("alle 6 BOSSE am Anker: keine Überlappung (640×360)", () => {
    const w = 640, h = 360, px = 64, pz = 64, groundY = 0;
    const g = bossBarGeometry(w);
    const bar = { x: g.left, y: BOSS_BAR_Y, w: g.barW, h: BOSS_BAR_H };
    for (const [id, hm] of Object.entries(WORLD_HEIGHT_M)) {
      const heightM = hm * GROW_MAX;
      for (const side of [1, -1]) {
        const bx = px + side * BOSS_SPAWN_ANCHOR_SIDE_M;
        const bz = pz + BOSS_SPAWN_ANCHOR_FRONT_M;
        const cam = anchorCamera(bx, bz, groundY, CAM_SETUP.game, w, h);
        const rect = quadRect(bx, groundY, bz, heightM, heightM, cam);
        expect(overlapArea(rect, bar), id).toBe(0);
      }
    }
  });
});

describe("Closeup-Framing — Subjekt-Mitte + Hintergrund-Anteil im zentralen 40%-ROI", () => {
  // Truhen-Billboard aus der K1-Messung (Instanz-Matrix des gerenderten
  // Quads): 0,804 m breit, 0,653 m hoch (offene Truhe), Anker = Truhen-
  // Position, flacher Boden. (Rückgerechnet aus der gemessenen BBox bei
  // bekanntem Dolly/Fokus — Werte stehen im Lane-JSON.)
  const CHEST_W = 0.804;
  const CHEST_H = 0.653;
  const CHEST_GROUND = 0;

  function roiBackground(cam: CamPose, w: number, h: number): { bg: number; offsetY: number } {
    const rect = quadRect(0, CHEST_GROUND, 0, CHEST_W, CHEST_H, cam);
    const roi = { x: w * 0.3, y: h * 0.3, w: w * 0.4, h: h * 0.4 };
    const ox = Math.max(0, Math.min(rect.x1, roi.x + roi.w) - Math.max(rect.x0, roi.x));
    const oy = Math.max(0, Math.min(rect.y1, roi.y + roi.h) - Math.max(rect.y0, roi.y));
    return {
      bg: 100 - ((ox * oy) / (roi.w * roi.h)) * 100,
      offsetY: (rect.y0 + rect.y1) / 2 - h / 2,
    };
  }

  for (const [w, h] of [[640, 360], [1280, 720]] as const) {
    it(`${w}×${h}: Default > 55 % Hintergrund, mit Fokus 0,4 m + Dolly 3,2 m ≤ 55 % und mittig`, () => {
      const before = anchorCamera(0, 0, CHEST_GROUND, CAM_SETUP.closeup, w, h, 0);
      before.target[1] = CHEST_GROUND + sightCloseupFocusY(null, CAM_SETUP.closeup.lift ?? 0.8);
      const b = roiBackground(before, w, h);
      expect(b.bg).toBeGreaterThan(55);

      const dolly = sightCloseupDolly(3.2, CAM_SETUP.closeup.dist ?? 7.5);
      const after = anchorCamera(0, 0, CHEST_GROUND, CAM_SETUP.closeup, w, h, 3.2);
      after.target[1] = CHEST_GROUND + sightCloseupFocusY(0.4, CAM_SETUP.closeup.lift ?? 0.8);
      const a = roiBackground(after, w, h);
      expect(dolly).toBeCloseTo((CAM_SETUP.closeup.dist ?? 7.5) - 3.2, 6);
      expect(a.bg).toBeLessThanOrEqual(55);
      expect(a.bg).toBeLessThan(b.bg);
      expect(Math.abs(a.offsetY)).toBeLessThanOrEqual(12 * (w / 640)); // nahe Bildmitte
    });
  }
});

describe("Bitgleichheits-Pins (Default-Pfad unverändert)", () => {
  it("sightCloseupFocusY ohne Fokus = setup.lift", () => {
    expect(sightCloseupFocusY(null, 0.8)).toBe(0.8);
    expect(sightCloseupFocusY(undefined, 0.6)).toBe(0.6);
    expect(sightCloseupFocusY(Number.NaN, 0.8)).toBe(0.8);
  });

  it("sightCloseupFocusY mit Fokus = Subjekt-Mitte", () => {
    expect(sightCloseupFocusY(0.4, 0.8)).toBe(0.4);
    expect(sightCloseupFocusY(0, 0.8)).toBe(0);
  });

  it("sightCloseupDolly ohne Dolly = dist (bitgleich), geklemmt auf dist/3", () => {
    expect(sightCloseupDolly(null, 7.5)).toBe(7.5);
    expect(sightCloseupDolly(0, 7.5)).toBe(7.5);
    expect(sightCloseupDolly(Number.NaN, 7.5)).toBe(7.5);
    expect(sightCloseupDolly(-1, 7.5)).toBe(7.5);
    expect(sightCloseupDolly(3.2, 7.5)).toBeCloseTo(4.3, 6);
    expect(sightCloseupDolly(99, 7.5)).toBeCloseTo(2.5, 6);
  });

  it("CAM_SETUP unverändert (Kamera-Sicherheits-Pins)", () => {
    expect(CAM_SETUP.game).toEqual({ dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 });
    expect(CAM_SETUP.closeup).toEqual({ dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 });
  });

  it("Prop-LookAt-Pfad unberührt (Mitte = Höhe/2, Anker = Prop)", () => {
    expect(sightLookAtY(3.6, 0.8)).toBe(1.8);
    expect(sightCloseupAnchor(1, 2, { x: 18.23, z: 17.45 }, { x: 0, z: 0, fromProp: false }))
      .toEqual({ x: 18.23, z: 17.45, fromProp: true });
  });
});
