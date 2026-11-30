/**
 * tests/render3d-overview-framing.test.ts — Lane m11-render3d-main-overview-framing (K3).
 *
 * Das Feld ist mit dem Kulisse-Merge (956ba54b) 96 → 128 m gewachsen; die
 * Übersicht-Kamera (CAM_SETUP.overview in src/render3d/main.ts) muss das
 * 128-m-Feld vollständig rahmen — alle 4 Feldkanten im Sichtfrustum, dazu
 * Kronen-/Klippenring der Kartenrand-Barriere und der Außenboden hinter dem
 * Bildrand (0 px Hintergrund/Leere, geometrisch geprüft).
 *
 * Geprüft (reine Kameramathematik, gleiche Projektion wie die Probe
 * scripts/m11-render3d-overview-framing-probe.mjs — three.js lookAt-Basis:
 * f = Blickrichtung, r = f×up, u = r×f; NDC = p·r/(z·tan(hfov/2)) beziehungsweise
 * p·u/(z·tan(vfov/2))):
 *  1. Pin eye/target/fov (Abnahme-relevant, Dom 09:45Z-Muster des gepinnten
 *     Band-Tests zu CAM_SETUP).
 *  2. Alle 4 Feldkanten (je 2 Ecken + Mitte, y=0) im Frustum mit NDC-Margin
 *     ≥ 0,04 gegen das 128-m-Soll.
 *  3. Kronenring (y = BARRIER_H_MAX + BARRIER_CROWN = 8,1 m) und Klippenfuß
 *     (y = BARRIER_FLOOR_Y = −6,5 m) an der Feldkante im Frustum — die
 *     Rand-Kulisse bleibt lesbar (Kulisse-Lane: Kronenband 3,2–5,5 m + Krone
 *     2,6 m, Klippe auf Außenboden −6,5 m).
 *  4. 0 px Leere: alle 8 Bildrand-Strahlen (Ecken + Kantenmitten) treffen
 *     Boden (y=0 oder Außenboden −6,5) innerhalb der Far-Plane (300 m,
 *     main.ts PerspectiveCamera) und der Außenboden-Ausdehnung
 *     (VOID_FLOOR_EXTENT_M 600, worldfield.ts) — hinter keinem Randpixel kann
 *     Hintergrund stehen.
 * Vorher-Beleg (fov 26, Stand vor dem Fix): hardMin −4,127 NDC — 5 von 8
 * Feldpunkten aus dem Frustum; Nachher: +0,07 (Probe-JSONs in
 * ~/games/.evidence/m11-render3d-main-overview-framing/).
 */
import { describe, expect, it } from "vitest";
import { CAM_SETUP } from "../src/render3d/main";

// --- Konstanten (Belege in den Einzeldateien) --------------------------------
const FIELD_M = 128; // SIM_SIZE_M = WORLD_SIZE/PX_PER_METER (worldfield.ts)
const CROWN_TOP_M = 8.1; // BARRIER_H_MAX_M 5,5 + BARRIER_CROWN_M 2,6
const CLIFF_BOTTOM_M = -6.5; // BARRIER_FLOOR_Y_M
const VOID_EXTENT_M = 600; // VOID_FLOOR_EXTENT_M (worldfield.ts)
const FAR_PLANE_M = 300; // PerspectiveCamera near 0,5 / far 300 (main.ts)
const MARGIN_MIN = 0.04; // harte Abnahme: ≥ 4 % Randabstand im NDC
const ASPECT = 1280 / 720; // ?res=host (RES_STAGES, main.ts) — Beleg-Auflösung

// --- Kameramathematik (Spiegel der Probe, rein) ------------------------------
type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

function projectNdc(p: V3, eye: V3, target: V3, fovDeg: number, aspect: number) {
  const f = norm(sub(target, eye));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, eye);
  const z = dot(d, f);
  const tv = Math.tan((fovDeg * Math.PI) / 360);
  return { x: dot(d, r) / (z * tv * aspect), y: dot(d, u) / (z * tv), z };
}

/** Ring aus 8 Punkten (4 Ecken + 4 Kantenmitten) auf Höhe y. */
function ring(lo: number, hi: number, y: number): V3[] {
  const m = (lo + hi) / 2;
  return [
    [lo, y, lo], [lo, y, hi], [hi, y, lo], [hi, y, hi],
    [lo, y, m], [m, y, lo], [hi, y, m], [m, y, hi],
  ];
}

function margins(points: V3[]) {
  const { overview } = CAM_SETUP;
  const eye = overview.eye as V3;
  const target = overview.target as V3;
  return points.map((p) => {
    const n = projectNdc(p, eye, target, overview.fov, ASPECT);
    return {
      z: n.z,
      // Mindestabstand zum Bildrand in NDC (negativ = außerhalb)
      m: Math.min(1 - Math.abs(n.x), 1 - Math.abs(n.y)),
    };
  });
}

// --- 1. Pin ------------------------------------------------------------------
describe("CAM_SETUP.overview (Pin, Karte #22541)", () => {
  it("eye [136,100,64], target [78,0,64], fov 55 (Sweep-Ergebnis, Lane-Doku K1/K2)", () => {
    expect(CAM_SETUP.overview.eye).toEqual([136, 100, 64]);
    expect(CAM_SETUP.overview.target).toEqual([78, 0, 64]);
    expect(CAM_SETUP.overview.fov).toBe(55);
  });
});

// --- 2. Die 4 Feldkanten im Frustum ------------------------------------------
describe("128-m-Feld vollständig im Sichtfrustum", () => {
  const feld = ring(0, FIELD_M, 0);
  it("alle 8 Feldpunkte (4 Kanten je Ecke+Mitte) im Frustum, NDC-Margin ≥ 0,04", () => {
    const ms = margins(feld);
    for (const { z, m } of ms) {
      expect(z).toBeGreaterThan(0.5); // vor der Near-Plane
      expect(z).toBeLessThan(FAR_PLANE_M); // vor der Far-Plane
      expect(m).toBeGreaterThanOrEqual(MARGIN_MIN);
    }
  });
  it("Gegenprobe zum Vorher-Stand: die alte Framing (fov 26, dist 148,6) lässt 5 von 8 Feldpunkte außerhalb", () => {
    // Dokumentarischer Pin: eye [126,92,134]/target [48,0,48]/fov 26 (IST vor
    // dem Fix) lässt 5 von 8 Feldpunkte außerhalb — genau Doms Befund
    // „Übersicht schneidet das Feld ab". Der Pin friert die Ursache ein.
    const oldEye: V3 = [126, 92, 134];
    const oldTarget: V3 = [48, 0, 48];
    const out = feld.filter((p) => {
      const n = projectNdc(p, oldEye, oldTarget, 26, ASPECT);
      return n.z <= 0.5 || Math.min(1 - Math.abs(n.x), 1 - Math.abs(n.y)) < 0;
    });
    expect(out.length).toBe(5);
  });
});

// --- 3. Rand-Kulisse (Krone + Klippenfuß) im Frustum -------------------------
describe("Rand-Kulisse: Kronen- und Klippenring der Barriere", () => {
  it("Kronenring (y 8,1 m) an der Feldkante im Frustum mit Margin ≥ 0,04", () => {
    for (const { z, m } of margins(ring(0, FIELD_M, CROWN_TOP_M))) {
      expect(z).toBeGreaterThan(0.5);
      expect(m).toBeGreaterThanOrEqual(MARGIN_MIN);
    }
  });
  it("Klippenfuß (y −6,5 m) an der Feldkante im Frustum mit Margin ≥ 0,04", () => {
    for (const { z, m } of margins(ring(0, FIELD_M, CLIFF_BOTTOM_M))) {
      expect(z).toBeGreaterThan(0.5);
      expect(m).toBeGreaterThanOrEqual(MARGIN_MIN);
    }
  });
});

// --- 4. 0 px Leere: Bildrand-Strahlen treffen Boden --------------------------
describe("0 px Hintergrund jenseits der Feldkante (geometrisch)", () => {
  const { overview } = CAM_SETUP;
  const eye = overview.eye as V3;
  const target = overview.target as V3;
  const tv = Math.tan((overview.fov * Math.PI) / 360);
  const th = tv * ASPECT;

  function borderRayHit(nx: number, ny: number) {
    const f = norm(sub(target, eye));
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const dir = norm([
      f[0] + r[0] * nx * th + u[0] * ny * tv,
      f[1] + r[1] * nx * th + u[1] * ny * tv,
      f[2] + r[2] * nx * th + u[2] * ny * tv,
    ]);
    // erster Bodenkontakt: Feld (y=0) oder Außenboden (y=−6,5)
    let best: { t: number; p: V3 } | null = null;
    for (const y of [0, CLIFF_BOTTOM_M]) {
      const t = (y - eye[1]) / dir[1];
      const p: V3 = [eye[0] + dir[0] * t, y, eye[2] + dir[2] * t];
      const inExtent =
        Math.abs(p[0] - FIELD_M / 2) <= VOID_EXTENT_M &&
        Math.abs(p[2] - FIELD_M / 2) <= VOID_EXTENT_M;
      if (inExtent && (best === null || t < best.t)) best = { t, p };
    }
    return best;
  }

  it("alle 8 Bildrand-Strahlen (Ecken+Kantenmitten) treffen Boden < Far-Plane", () => {
    const border: Array<[number, number]> = [
      [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0],
    ];
    for (const [nx, ny] of border) {
      const hit = borderRayHit(nx, ny);
      expect(hit, `Randstrahl (${nx},${ny}) ohne Bodentreffer im Außenboden`).not.toBeNull();
      expect(hit!.t, `Randstrahl (${nx},${ny}) trifft erst hinter der Far-Plane`).toBeLessThan(FAR_PLANE_M);
    }
  });
});
