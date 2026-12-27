/**
 * Reine Geometrie des Ortes (three-frei, deterministisch):
 * Umrechnung lokal <-> Welt, Oberflaechen, Hindernisse, Abgleiten, Flussfeld-
 * Raster, Sicht-/Bauplan-Pruefungen. Wird von Simulation, Darstellung,
 * Planzeichnung und Tests gemeinsam genutzt.
 */
import type {
  OrtCircle,
  OrtDef,
  OrtObstacle,
  OrtRect,
  OrtSpawnSource,
  OrtSurfaceKind,
  OrtWater,
  Vec2,
} from "./types";

export interface Bounds2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Halbe Wandstaerke (0,45 / 2) — Innenkante der Ringmauer. */
export function wallInset(ort: OrtDef): number {
  let t = 0;
  for (const w of ort.walls) t = Math.max(t, w.thicknessM);
  return t * 0.5;
}

export function localToWorld(ort: OrtDef, x: number, z: number): Vec2 {
  return { x: ort.centerWorld.x - x, z: ort.centerWorld.z - z };
}

export function worldToLocal(ort: OrtDef, wx: number, wz: number): Vec2 {
  return { x: ort.centerWorld.x - wx, z: ort.centerWorld.z - wz };
}

export function localBounds(ort: OrtDef): Bounds2 {
  return {
    minX: -ort.widthM / 2,
    maxX: ort.widthM / 2,
    minZ: -ort.heightM / 2,
    maxZ: ort.heightM / 2,
  };
}

/** Begehbare Innenkante (Innenflaeche ohne Wandkoerper). */
export function innerBounds(ort: OrtDef): Bounds2 {
  const b = localBounds(ort);
  const inset = wallInset(ort);
  return { minX: b.minX + inset, maxX: b.maxX - inset, minZ: b.minZ + inset, maxZ: b.maxZ - inset };
}

export function pointInRect(x: number, z: number, r: OrtRect, pad = 0): boolean {
  return Math.abs(x - r.x) <= r.w * 0.5 + pad && Math.abs(z - r.z) <= r.d * 0.5 + pad;
}

export function pointInCircle(x: number, z: number, c: OrtCircle, pad = 0): boolean {
  const rr = c.r + pad;
  return (x - c.x) ** 2 + (z - c.z) ** 2 <= rr * rr;
}

export function pointInEllipse(x: number, z: number, cx: number, cz: number, rx: number, rz: number, pad = 0): boolean {
  const ax = rx + pad;
  const az = rz + pad;
  if (ax <= 0 || az <= 0) return false;
  return ((x - cx) / ax) ** 2 + ((z - cz) / az) ** 2 <= 1;
}

export function obstacleContains(o: OrtObstacle, x: number, z: number, pad = 0): boolean {
  if (!o.blocksMovement) return false;
  if (o.shape === "circle") {
    const r = (o.r ?? 0) + pad;
    return (x - o.x) ** 2 + (z - o.z) ** 2 <= r * r;
  }
  const hw = (o.w ?? 0) * 0.5 + pad;
  const hd = (o.d ?? 0) * 0.5 + pad;
  return Math.abs(x - o.x) <= hw && Math.abs(z - o.z) <= hd;
}

export function waterAt(ort: OrtDef, x: number, z: number): OrtWater | null {
  for (const w of ort.water) {
    if (w.shape === "ellipse") {
      if (pointInEllipse(x, z, w.x, w.z, w.w * 0.5, w.d * 0.5)) return w;
    } else if (pointInRect(x, z, w)) return w;
  }
  return null;
}

export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 <= 1e-12) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function distToPath(ort: OrtDef, x: number, z: number): { dist: number; widthM: number } {
  let best = Infinity;
  let width = 0;
  for (const p of ort.paths) {
    const half = p.widthM * 0.5;
    for (let i = 0; i + 1 < p.points.length; i++) {
      const a = p.points[i];
      const b = p.points[i + 1];
      const d = distToSegment(x, z, a.x, a.z, b.x, b.z) - half;
      if (d < best) {
        best = d;
        width = p.widthM;
      }
    }
  }
  return { dist: best, widthM: width };
}

export function surfaceAt(ort: OrtDef, x: number, z: number): OrtSurfaceKind {
  const b = localBounds(ort);
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return "outside";
  if (waterAt(ort, x, z)) return "water";
  if (pointInCircle(x, z, ort.plaza)) return "plaza";
  const p = distToPath(ort, x, z);
  if (p.dist <= 0) return "path";
  for (const f of ort.graveFields) {
    if (pointInRect(x, z, f)) return "gravefield";
  }
  return "grass";
}

export function terrainFactorAt(ort: OrtDef, x: number, z: number, who: "player" | "enemy"): number {
  const w = waterAt(ort, x, z);
  if (!w) return 1;
  return who === "player" ? w.slowPlayer : w.slowEnemy;
}

interface FlatBlocker {
  circle: boolean;
  x: number;
  z: number;
  r: number;
  hw: number;
  hd: number;
  /** K114: Bot-Ausweichfaktor, an die Kollidergroesse gekoppelt. */
  scale: number;
}

interface GeomCache {
  ib: Bounds2;
  blockers: FlatBlocker[];
  projBlockers: FlatBlocker[];
}

const geomCache = new WeakMap<OrtDef, GeomCache>();

/** K74: Hindernisse/Bounds je Ort einmal flach vorberechnen (Hot-Path). */
function geomFor(ort: OrtDef): GeomCache {
  let c = geomCache.get(ort);
  if (c) return c;
  const ib = innerBounds(ort);
  const blockers: FlatBlocker[] = [];
  const projBlockers: FlatBlocker[] = [];
  for (const o of ort.obstacles) {
    // K114/K153: Die Bot-Ausweichzone waechst mit der Kollidergroesse
    // (Faktor 1 + 0,275 * Groesse, gedeckelt auf 2,5): kleine Fuss-/Sockel-
    // kollider ~1,1-1,2x, grosse Bauwerke/Eiche/Denkmal bis ~1,8x. So
    // umgeht der Bot grosse Hindernisse in weitem Bogen statt in Ecken daran
    // haengen zu bleiben; 0,275 statt 0,30 gibt der 3-Seed-Balance die
    // Marge zurueck (K153: -5,76 % statt -9,73 % Kills gegen ALT).
    const size = o.shape === "circle"
      ? (o.r ?? 0)
      : Math.min(o.w ?? 0, o.d ?? 0) * 0.5;
    const scale = Math.max(1, Math.min(2.5, 1 + 0.275 * size));
    const f: FlatBlocker = o.shape === "circle"
      ? { circle: true, x: o.x, z: o.z, r: o.r ?? 0, hw: 0, hd: 0, scale }
      : { circle: false, x: o.x, z: o.z, r: 0, hw: (o.w ?? 0) * 0.5, hd: (o.d ?? 0) * 0.5, scale };
    if (o.blocksMovement) blockers.push(f);
    if (o.blocksProjectiles) projBlockers.push(f);
  }
  c = { ib, blockers, projBlockers };
  geomCache.set(ort, c);
  return c;
}

/** Blockiert fuer einen Koerper mit Radius `radius` (Boden-Gegner/Spieler)? */
export function blockedAt(
  ort: OrtDef,
  x: number,
  z: number,
  radius: number,
  ignoreObstacles = false,
  ignoreBounds = false,
): boolean {
  const c = geomFor(ort);
  if (!ignoreBounds) {
    const ib = c.ib;
    if (x < ib.minX + radius || x > ib.maxX - radius || z < ib.minZ + radius || z > ib.maxZ - radius) return true;
  }
  if (ignoreObstacles) return false;
  const bl = c.blockers;
  for (let i = 0; i < bl.length; i++) {
    const o = bl[i];
    if (o.circle) {
      const rr = o.r + radius;
      const dx = x - o.x;
      const dz = z - o.z;
      if (dx * dx + dz * dz <= rr * rr) return true;
    } else if (Math.abs(x - o.x) <= o.hw + radius && Math.abs(z - o.z) <= o.hd + radius) {
      return true;
    }
  }
  return false;
}

/** K114: Bot-Ausweichprobe mit groessenabhaengiger Zone je Hindernis. */
export function botBlockedAt(
  ort: OrtDef,
  x: number,
  z: number,
  radius: number,
  ignoreBounds = false,
): boolean {
  const c = geomFor(ort);
  if (!ignoreBounds) {
    const ib = c.ib;
    if (x < ib.minX + radius || x > ib.maxX - radius || z < ib.minZ + radius || z > ib.maxZ - radius) return true;
  }
  const bl = c.blockers;
  for (let i = 0; i < bl.length; i++) {
    const o = bl[i];
    const rad = radius * o.scale;
    if (o.circle) {
      const rr = o.r + rad;
      const dx = x - o.x;
      const dz = z - o.z;
      if (dx * dx + dz * dz <= rr * rr) return true;
    } else if (Math.abs(x - o.x) <= o.hw + rad && Math.abs(z - o.z) <= o.hd + rad) {
      return true;
    }
  }
  return false;
}

export interface ResolveResult {
  x: number;
  z: number;
  hit: boolean;
}

/**
 * Schiebt einen Kreis aus Hindernissen und der Feldgrenze heraus (Abgleiten:
 * die Bewegungsrichtung bleibt erhalten, nur der Ueberlapp wird normal
 * zurueckgeschoben). Deterministisch, ohne Allokation im Hot-Path (Ergebnis
 * wird in ein wiederverwendetes Objekt geschrieben, wenn `out` uebergeben ist).
 */
export function resolveCircleInto(
  ort: OrtDef,
  x: number,
  z: number,
  radius: number,
  out: ResolveResult,
  ignoreObstacles = false,
  ignoreBounds = false,
): ResolveResult {
  let px = x;
  let pz = z;
  let hit = false;
  const c = geomFor(ort);
  const bl = c.blockers;
  const ib = c.ib;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    if (!ignoreBounds) {
      const loX = ib.minX + radius;
      const hiX = ib.maxX - radius;
      const loZ = ib.minZ + radius;
      const hiZ = ib.maxZ - radius;
      if (px < loX) { px = loX; moved = true; }
      else if (px > hiX) { px = hiX; moved = true; }
      if (pz < loZ) { pz = loZ; moved = true; }
      else if (pz > hiZ) { pz = hiZ; moved = true; }
    }
    if (!ignoreObstacles) {
      for (let i = 0; i < bl.length; i++) {
        const o = bl[i];
        if (o.circle) {
          const rr = o.r + radius;
          let dx = px - o.x;
          let dz = pz - o.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-6) { dx = 0; dz = 1; d = 1; }
          px = o.x + (dx / d) * rr;
          pz = o.z + (dz / d) * rr;
          moved = true;
        } else {
          const hw = o.hw + radius;
          const hd = o.hd + radius;
          const dx = px - o.x;
          const dz = pz - o.z;
          if (Math.abs(dx) >= hw || Math.abs(dz) >= hd) continue;
          // Kleinste Eindringtiefe: entlang dieser Achse herausschieben
          // (ergibt das natuerliche Abgleiten an der Kante).
          const penX = hw - Math.abs(dx);
          const penZ = hd - Math.abs(dz);
          if (penX <= penZ) {
            px = o.x + (dx >= 0 ? hw : -hw);
          } else {
            pz = o.z + (dz >= 0 ? hd : -hd);
          }
          moved = true;
        }
      }
    }
    if (!moved) break;
    hit = true;
  }
  // Ecken-Fall (Hindernis direkt an der Mauer): Nach dem Push ggf. wieder
  // ausserhalb der Grenze -> letzte Grenzklemme + naechsten freien Punkt am
  // Hindernisrand suchen, statt in der Mauer zu landen. Nur bei Treffer!
  if (hit && !ignoreBounds) {
    const loX = ib.minX + radius, hiX = ib.maxX - radius;
    const loZ = ib.minZ + radius, hiZ = ib.maxZ - radius;
    if (px < loX) px = loX; else if (px > hiX) px = hiX;
    if (pz < loZ) pz = loZ; else if (pz > hiZ) pz = hiZ;
  }
  if (hit && !ignoreObstacles) {
    const inside = (x: number, z: number, skip: number): boolean => {
      if (!ignoreBounds && (x < ib.minX + radius || x > ib.maxX - radius || z < ib.minZ + radius || z > ib.maxZ - radius)) return true;
      for (let i = 0; i < bl.length; i++) {
        if (i === skip) continue;
        const o = bl[i];
        if (o.circle) {
          const rr = o.r + radius;
          if ((x - o.x) ** 2 + (z - o.z) ** 2 < rr * rr) return true;
        } else {
          const hw = o.hw + radius;
          const hd = o.hd + radius;
          if (Math.abs(x - o.x) < hw && Math.abs(z - o.z) < hd) return true;
        }
      }
      return false;
    };
    for (let fix = 0; fix < 3; fix++) {
      let oi = -1;
      for (let i = 0; i < bl.length; i++) {
        const o = bl[i];
        if (o.circle) {
          const rr = o.r + radius;
          if ((px - o.x) ** 2 + (pz - o.z) ** 2 < rr * rr) { oi = i; break; }
        } else {
          const hw = o.hw + radius;
          const hd = o.hd + radius;
          if (Math.abs(px - o.x) < hw && Math.abs(pz - o.z) < hd) { oi = i; break; }
        }
      }
      if (oi < 0) break;
      const o = bl[oi];
      let bx = px, bz = pz, bd = Infinity;
      const tryPoint = (cx: number, cz: number): void => {
        if (inside(cx, cz, oi)) return;
        const d = (cx - px) ** 2 + (cz - pz) ** 2;
        if (d < bd) { bd = d; bx = cx; bz = cz; }
      };
      if (o.circle) {
        const rr = o.r + radius + 1e-3;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          tryPoint(o.x + Math.cos(a) * rr, o.z + Math.sin(a) * rr);
        }
      } else {
        const hw = o.hw + radius + 1e-3;
        const hd = o.hd + radius + 1e-3;
        for (let k = 0; k <= 4; k++) {
          const t = k / 4;
          tryPoint(o.x - hw + 2 * hw * t, o.z - hd);
          tryPoint(o.x - hw + 2 * hw * t, o.z + hd);
          tryPoint(o.x - hw, o.z - hd + 2 * hd * t);
          tryPoint(o.x + hw, o.z - hd + 2 * hd * t);
        }
      }
      if (!Number.isFinite(bd)) break;
      px = bx; pz = bz; hit = true;
    }
  }
  out.x = px;
  out.z = pz;
  out.hit = hit;
  return out;
}

/**
 * K371: Bewegung von `from` nach `to` mit Hindernis-Abgleiten: zeigt der
 * Versatz in ein Hindernis, wird nur der Anteil gestrichen, der IN das
 * Hindernis zeigt; der Anteil entlang der Kante bleibt (am Stein entlang-
 * gleiten statt zurueckspringen). `from` ist ein freier Punkt.
 */
export function slideMoveInto(
  ort: OrtDef,
  fromX: number, fromZ: number,
  toX: number, toZ: number,
  radius: number,
  out: ResolveResult,
  ignoreObstacles = false,
  ignoreBounds = false,
): ResolveResult {
  let dx = toX - fromX;
  let dz = toZ - fromZ;
  const c = geomFor(ort);
  const bl = c.blockers;
  if (!ignoreObstacles) {
    for (let i = 0; i < bl.length; i++) {
      const o = bl[i];
      if (o.circle) {
        const rr = o.r + radius;
        const ox = toX - o.x, oz = toZ - o.z;
        if (ox * ox + oz * oz >= rr * rr) continue;
        const d = Math.sqrt(ox * ox + oz * oz);
        const nx = d > 1e-6 ? ox / d : 0;
        const nz = d > 1e-6 ? oz / d : 1;
        const dot = dx * nx + dz * nz;
        if (dot < 0) { dx -= dot * nx; dz -= dot * nz; }
      } else {
        const hw = o.hw + radius;
        const hd = o.hd + radius;
        const ox = toX - o.x, oz = toZ - o.z;
        const ax = Math.abs(ox), az = Math.abs(oz);
        if (ax >= hw || az >= hd) continue;
        if (hw - ax <= hd - az) {
          const nx = ox >= 0 ? 1 : -1;
          const dot = dx * nx;
          if (dot < 0) dx -= dot * nx;
        } else {
          const nz = oz >= 0 ? 1 : -1;
          const dot = dz * nz;
          if (dot < 0) dz -= dot * nz;
        }
      }
    }
  }
  return resolveCircleInto(ort, fromX + dx, fromZ + dz, radius, out, ignoreObstacles, ignoreBounds);
}

export function resolveCircle(ort: OrtDef, x: number, z: number, radius: number, ignoreObstacles = false, ignoreBounds = false): ResolveResult {
  return resolveCircleInto(ort, x, z, radius, { x: 0, z: 0, hit: false }, ignoreObstacles, ignoreBounds);
}

/** Projektile bleiben an grossen Hindernissen und der Ringmauer haengen. */
export function blocksProjectileAt(ort: OrtDef, x: number, z: number): boolean {
  const c = geomFor(ort);
  const ib = c.ib;
  if (x < ib.minX || x > ib.maxX || z < ib.minZ || z > ib.maxZ) return true;
  const bl = c.projBlockers;
  for (let i = 0; i < bl.length; i++) {
    const o = bl[i];
    if (o.circle) {
      if ((x - o.x) ** 2 + (z - o.z) ** 2 <= o.r ** 2) return true;
    } else if (Math.abs(x - o.x) <= o.hw && Math.abs(z - o.z) <= o.hd) {
      return true;
    }
  }
  return false;
}

/** Schneidet die Strecke a->b ein Hindernis (fuer die Direktlinien-Pruefung)? */
export function segmentBlocked(ort: OrtDef, ax: number, az: number, bx: number, bz: number, pad = 0.25): boolean {
  const c = geomFor(ort);
  const ib = c.ib;
  // Feldgrenze: beide Punkte sind normalerweise innerhalb; nur wenn b ausserhalb.
  if (bx < ib.minX || bx > ib.maxX || bz < ib.minZ || bz > ib.maxZ) return true;
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-12) return false;
  const bl = c.blockers;
  for (let i = 0; i < bl.length; i++) {
    const o = bl[i];
    if (o.circle) {
      const r = o.r + pad;
      let t = ((o.x - ax) * dx + (o.z - az) * dz) / len2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const cx = ax + dx * t;
      const cz = az + dz * t;
      if ((cx - o.x) ** 2 + (cz - o.z) ** 2 <= r * r) return true;
    } else {
      const hw = o.hw + pad;
      const hd = o.hd + pad;
      // Slab-Test gegen das erweiterte Rechteck (ohne Closure-Allokation).
      let t0 = 0;
      let t1 = 1;
      if (Math.abs(dx) < 1e-9) {
        if (ax < o.x - hw || ax > o.x + hw) continue;
      } else {
        let ta = (o.x - hw - ax) / dx;
        let tb = (o.x + hw - ax) / dx;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) {
        if (az < o.z - hd || az > o.z + hd) continue;
      } else {
        let ta = (o.z - hd - az) / dz;
        let tb = (o.z + hd - az) / dz;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) continue;
      }
      return true;
    }
  }
  return false;
}

/** Punkt in einer Spawn-Quellenflaeche? */
export function pointInSource(src: OrtSpawnSource, x: number, z: number, pad = 0): boolean {
  if (src.shape === "point") {
    const r = (src.rx ?? src.rz ?? 0.8) + pad;
    return (x - src.x) ** 2 + (z - src.z) ** 2 <= r * r;
  }
  if (src.shape === "ellipse") {
    return pointInEllipse(x, z, src.x, src.z, src.rx ?? 0, src.rz ?? 0, pad);
  }
  return pointInRect(x, z, { x: src.x, z: src.z, w: src.w ?? 0, d: src.d ?? 0 }, pad);
}

/** Umkreis-Radius einer Quelle (fuer Mindestabstand/Pruefungen). */
export function sourceReach(src: OrtSpawnSource): number {
  if (src.shape === "point") return Math.max(src.rx ?? 0, src.rz ?? 0, 0.8);
  if (src.shape === "ellipse") return Math.max(src.rx ?? 0, src.rz ?? 0);
  return Math.hypot((src.w ?? 0) * 0.5, (src.d ?? 0) * 0.5);
}

export interface WalkGrid {
  cellM: number;
  cols: number;
  rows: number;
  /** Lokale Koordinate der linken/oberen Kante (minX, minZ). */
  originX: number;
  originZ: number;
  /** 1 = begehbar (Boden; Wasser ist begehbar, aber langsam). */
  walkable: Uint8Array;
  /** 1 = Wasserzelle. */
  water: Uint8Array;
  /** 1 = Hindernis/Feldgrenze. */
  blocked: Uint8Array;
}

/**
 * 1-m-Raster fuer Flussfeld, Begehbarkeitsquote und Sackgassen-Pruefung.
 * Wasser ist begehbar (bremst nur); Hindernisse und die Ringmauer blockieren.
 */
export function buildWalkGrid(ort: OrtDef, cellM = 1, padM = 0.35): WalkGrid {
  const cols = Math.ceil(ort.widthM / cellM);
  const rows = Math.ceil(ort.heightM / cellM);
  const originX = -ort.widthM / 2;
  const originZ = -ort.heightM / 2;
  const walkable = new Uint8Array(cols * rows);
  const water = new Uint8Array(cols * rows);
  const blocked = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    const z = originZ + (j + 0.5) * cellM;
    for (let i = 0; i < cols; i++) {
      const x = originX + (i + 0.5) * cellM;
      const idx = j * cols + i;
      const isWater = waterAt(ort, x, z) !== null;
      if (isWater) water[idx] = 1;
      if (blockedAt(ort, x, z, padM, false, false)) {
        blocked[idx] = 1;
        walkable[idx] = 0;
      } else {
        walkable[idx] = 1;
      }
    }
  }
  return { cellM, cols, rows, originX, originZ, walkable, water, blocked };
}

export function gridIndexAt(grid: WalkGrid, x: number, z: number): number {
  const i = Math.floor((x - grid.originX) / grid.cellM);
  const j = Math.floor((z - grid.originZ) / grid.cellM);
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return -1;
  return j * grid.cols + i;
}

export function gridCenter(grid: WalkGrid, idx: number): Vec2 {
  const i = idx % grid.cols;
  const j = Math.floor(idx / grid.cols);
  return {
    x: grid.originX + (i + 0.5) * grid.cellM,
    z: grid.originZ + (j + 0.5) * grid.cellM,
  };
}

/** Begehbarer Anteil der Innenflaeche (Wasser zaehlt als begehbar-slow). */
export function walkableRatio(ort: OrtDef, cellM = 0.5, padM = 0.2): number {
  const g = buildWalkGrid(ort, cellM, padM);
  let walk = 0;
  let total = 0;
  for (let j = 0; j < g.rows; j++) {
    const z = g.originZ + (j + 0.5) * g.cellM;
    for (let i = 0; i < g.cols; i++) {
      const x = g.originX + (i + 0.5) * g.cellM;
      if (Math.abs(x) > ort.widthM / 2 || Math.abs(z) > ort.heightM / 2) continue;
      total++;
      if (g.walkable[j * g.cols + i]) walk++;
    }
  }
  return total === 0 ? 0 : walk / total;
}

/** Sackgassen: begehbare 1-m-Zelle mit weniger als 2 begehbaren 8-Nachbarn. */
export function countDeadEndCells(ort: OrtDef): { count: number; cells: Vec2[] } {
  const g = buildWalkGrid(ort, 1, 0.35);
  const cells: Vec2[] = [];
  for (let j = 0; j < g.rows; j++) {
    for (let i = 0; i < g.cols; i++) {
      if (!g.walkable[j * g.cols + i]) continue;
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= g.cols || nj >= g.rows) continue;
          if (g.walkable[nj * g.cols + ni]) n++;
        }
      }
      if (n < 2) cells.push({ x: g.originX + (i + 0.5), z: g.originZ + (j + 0.5) });
    }
  }
  return { count: cells.length, cells };
}

/** Zusammenhang der begehbaren Flaeche (BFS von playerStart aus). */
export function walkableConnectedRatio(ort: OrtDef): number {
  const g = buildWalkGrid(ort, 1, 0.35);
  let start = gridIndexAt(g, ort.playerStart.x, ort.playerStart.z);
  if (start < 0 || !g.walkable[start]) {
    for (let i = 0; i < g.walkable.length; i++) {
      if (g.walkable[i]) { start = i; break; }
    }
  }
  if (start < 0) return 0;
  const seen = new Uint8Array(g.walkable.length);
  const q: number[] = [start];
  seen[start] = 1;
  let reached = 0;
  let total = 0;
  for (let i = 0; i < g.walkable.length; i++) if (g.walkable[i]) total++;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head];
    reached++;
    const ci = cur % g.cols;
    const cj = Math.floor(cur / g.cols);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (di === 0 && dj === 0) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= g.cols || nj >= g.rows) continue;
        const n = nj * g.cols + ni;
        if (seen[n] || !g.walkable[n]) continue;
        // Keine Diagonale durch eine blockierte Ecke.
        if (di !== 0 && dj !== 0 && (!g.walkable[cj * g.cols + ni] || !g.walkable[nj * g.cols + ci])) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
  }
  return total === 0 ? 0 : reached / total;
}

/** Freier begehbarer Radius um einen Punkt (fuer Boss-Arenen). */
export function freeRadiusAround(ort: OrtDef, x: number, z: number, maxR = 10, stepM = 0.25): number {
  // In 16 Richtungen pruefen, wie weit ein Punkt frei von Hindernissen/Grenze ist.
  let minR = maxR;
  const ib = innerBounds(ort);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let r = 0;
    while (r + stepM <= maxR) {
      const nr = r + stepM;
      const px = x + dx * nr;
      const pz = z + dz * nr;
      if (px < ib.minX + 0.2 || px > ib.maxX - 0.2 || pz < ib.minZ + 0.2 || pz > ib.maxZ - 0.2) break;
      let hit = false;
      for (const o of ort.obstacles) {
        if (obstacleContains(o, px, pz, 0.2)) { hit = true; break; }
      }
      if (hit) break;
      r = nr;
    }
    if (r < minR) minR = r;
  }
  return minR;
}

/** Prueft, ob ein Punkt in einer Spawn-Quelle frei von Hindernissen ist. */
export function sourcePointValid(ort: OrtDef, src: OrtSpawnSource, x: number, z: number, radius = 0.45): boolean {
  if (!pointInSource(src, x, z, 0)) return false;
  if (blockedAt(ort, x, z, radius, false, false)) return false;
  if (src.kind === "pond") {
    if (waterAt(ort, x, z) !== null) return true;
    // Schlammufer: bis 1,5 m ausserhalb der Wasserflaeche erlaubt.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (waterAt(ort, x + Math.cos(a) * 1.5, z + Math.sin(a) * 1.5) !== null) return true;
    }
    return false;
  }
  return true;
}
