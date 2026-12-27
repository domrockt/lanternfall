/**
 * Ort-Simulation (three-frei, deterministisch): Kollision mit Abgleiten,
 * Flussfeld (1-m-Raster, hoechstens alle 0,2 s neu), Wasser-Bremse,
 * Projektil-Blocker und Spawnquellen-Auswahl mit Auftauch-Ereignissen.
 *
 * Alle Positionen der Sim sind v1-Pixel (32 px/m). Die Ortdatei ist in
 * lokalen Metern (x Osten, z Sueden); die Umrechnung laeuft ausschliesslich
 * ueber die Helfer unten (worldPxToLocal / localToWorldPx).
 */
import type { EnemyId } from "../../data/types";
import { SeededRng } from "../../logic/rng";
import { outsideViewSpawnOffset, SPAWN_RING_RADIUS_M } from "../viewField";
import type { OrtDef, OrtSpawnSource } from "./types";
import {
  blockedAt,
  blocksProjectileAt,
  botBlockedAt,
  buildWalkGrid,
  gridCenter,
  gridIndexAt,
  innerBounds,
  localToWorld,
  obstacleContains,
  pointInSource,
  resolveCircleInto,
  segmentBlocked,
  slideMoveInto,
  sourcePointValid,
  surfaceAt,
  terrainFactorAt,
  walkableRatio,
  worldToLocal,
  type ResolveResult,
  type WalkGrid,
} from "./ortGeometry";

export const PX_PER_M = 32;
export const FLOW_INTERVAL_TICKS = 12; // 0.2 s bei 60 Hz
const FLOW_UNREACHABLE = 0xffff;

export interface OrtEmergeEvent {
  tick: number;
  enemyId: string;
  sourceId: string;
  /** Weltposition in Metern (fuer Darstellung/Figuren-Spur). */
  xM: number;
  zM: number;
  /** Lokaler Yaw (0 = Sueden / zur Kamera). */
  yaw: number;
  style: OrtSpawnSource["emerge"]["style"];
  durationS: number;
  sinkM: number;
  elite: boolean;
}

export interface PxResolveResult {
  x: number;
  y: number;
  hit: boolean;
}

export interface SpawnPick {
  sourceId: string;
  /** Sim-Pixel (Welt). */
  x: number;
  y: number;
  /** Lokaler Yaw. */
  yaw: number;
  style: OrtSpawnSource["emerge"]["style"];
  durationS: number;
  sinkM: number;
}

export class OrtRuntime {
  readonly ort: OrtDef;
  readonly grid: WalkGrid;
  /** Distanz (Schritte) zum Spieler je Zelle; 0xffff = unerreichbar. */
  readonly flowDist: Uint16Array;
  readonly flowDirX: Float32Array;
  readonly flowDirZ: Float32Array;
  private lastFlowTick = -1000;
  private lastFlowCell = -1;
  private readonly queue: Int32Array;
  private readonly tmpResolve: ResolveResult = { x: 0, z: 0, hit: false };
  private readonly boundsPx = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  private boundsPxReady = false;
  flowRebuilds = 0;
  lastFlowMs = 0;

  private readonly cx: number;
  private readonly cz: number;

  constructor(ort: OrtDef) {
    this.ort = ort;
    this.cx = ort.centerWorld.x;
    this.cz = ort.centerWorld.z;
    this.grid = buildWalkGrid(ort, 1, 0.35);
    const n = this.grid.cols * this.grid.rows;
    this.flowDist = new Uint16Array(n).fill(FLOW_UNREACHABLE);
    this.flowDirX = new Float32Array(n);
    this.flowDirZ = new Float32Array(n);
    this.queue = new Int32Array(n);
  }

  worldPxToLocal(px: number, py: number): { x: number; z: number } {
    return worldToLocal(this.ort, px / PX_PER_M, py / PX_PER_M);
  }

  /** Allokationsfrei: Weltpixel -> lokale Meter in out schreiben. */
  worldPxToLocalInto(px: number, py: number, out: { x: number; z: number }): void {
    out.x = this.ort.centerWorld.x - px / PX_PER_M;
    out.z = this.ort.centerWorld.z - py / PX_PER_M;
  }

  /** Allokationsfrei: ist ein Weltpixel-Kreis lokal frei? */
  isFreeWorldPx(px: number, py: number, radiusM: number): boolean {
    const lx = this.ort.centerWorld.x - px / PX_PER_M;
    const lz = this.ort.centerWorld.z - py / PX_PER_M;
    return this.isFreeLocal(lx, lz, radiusM, false);
  }

  /** K114: Bot-Ausweichprobe (Weltpixel) mit groessenabhaengiger Zone. */
  isFreeForBotWorldPx(px: number, py: number, radiusM: number): boolean {
    const lx = this.ort.centerWorld.x - px / PX_PER_M;
    const lz = this.ort.centerWorld.z - py / PX_PER_M;
    return !botBlockedAt(this.ort, lx, lz, radiusM);
  }

  localToWorldPx(lx: number, lz: number): { x: number; y: number } {
    const w = localToWorld(this.ort, lx, lz);
    return { x: w.x * PX_PER_M, y: w.z * PX_PER_M };
  }

  /** Weltmeter -> lokale Meter. */
  worldMToLocal(wx: number, wz: number): { x: number; z: number } {
    return worldToLocal(this.ort, wx, wz);
  }

  localMToWorld(lx: number, lz: number): { x: number; z: number } {
    return localToWorld(this.ort, lx, lz);
  }

  /** Begehbarer Weltbereich in Sim-Pixeln (fuer den guten Bot). */
  worldBoundsPx(): { minX: number; maxX: number; minY: number; maxY: number } {
    if (!this.boundsPxReady) {
      const ib = innerBounds(this.ort);
      const w0 = localToWorld(this.ort, ib.maxX, ib.maxZ);
      const w1 = localToWorld(this.ort, ib.minX, ib.minZ);
      this.boundsPx.minX = Math.min(w0.x, w1.x) * PX_PER_M;
      this.boundsPx.maxX = Math.max(w0.x, w1.x) * PX_PER_M;
      this.boundsPx.minY = Math.min(w0.z, w1.z) * PX_PER_M;
      this.boundsPx.maxY = Math.max(w0.z, w1.z) * PX_PER_M;
      this.boundsPxReady = true;
    }
    return this.boundsPx;
  }

  terrainFactorAtPx(px: number, py: number, who: "player" | "enemy"): number {
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    return terrainFactorAt(this.ort, lx, lz, who);
  }

  surfaceAtPx(px: number, py: number): ReturnType<typeof surfaceAt> {
    const lx = this.ort.centerWorld.x - px / PX_PER_M;
    const lz = this.ort.centerWorld.z - py / PX_PER_M;
    return surfaceAt(this.ort, lx, lz);
  }

  blocksProjectileAtPx(px: number, py: number): boolean {
    const lx = this.ort.centerWorld.x - px / PX_PER_M;
    const lz = this.ort.centerWorld.z - py / PX_PER_M;
    return blocksProjectileAt(this.ort, lx, lz);
  }

  /** Kreis aus Hindernissen/Grenze schieben (Abgleiten). Pixel rein/raus. */
  resolvePxInto(
    px: number, py: number, radiusPx: number, ignoreObstacles: boolean, ignoreBounds: boolean,
    out: PxResolveResult,
  ): void {
    const lx = this.ort.centerWorld.x - px / PX_PER_M;
    const lz = this.ort.centerWorld.z - py / PX_PER_M;
    const r = resolveCircleInto(this.ort, lx, lz, radiusPx / PX_PER_M, this.tmpResolve, ignoreObstacles, ignoreBounds);
    out.x = (this.ort.centerWorld.x - r.x) * PX_PER_M;
    out.y = (this.ort.centerWorld.z - r.z) * PX_PER_M;
    out.hit = r.hit;
  }

  resolvePx(px: number, py: number, radiusPx: number, ignoreObstacles = false, ignoreBounds = false): PxResolveResult {
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    const r = resolveCircleInto(this.ort, lx, lz, radiusPx / PX_PER_M, this.tmpResolve, ignoreObstacles, ignoreBounds);
    return { x: (this.cx - r.x) * PX_PER_M, y: (this.cz - r.z) * PX_PER_M, hit: r.hit };
  }

  /** Spieler-Schritt: Geschwindigkeit in px/s, Wasser-Bremse, Abgleiten. */
  stepPlayerInto(
    px: number, py: number, dx: number, dy: number, speedPxS: number, dt: number, radiusPx: number,
    out: { x: number; y: number; terrainFactor: number; hit: boolean; moving: boolean },
  ): void {
    const len = Math.hypot(dx, dy);
    if (len < 0.001) { out.x = px; out.y = py; out.terrainFactor = 1; out.hit = false; out.moving = false; return; }
    let mx = dx;
    let my = dy;
    if (len > 1) { mx = dx / len; my = dy / len; }
    const tf = this.terrainFactorAtPx(px, py, "player");
    const nx = px + mx * speedPxS * tf * dt;
    const ny = py + my * speedPxS * tf * dt;
    this.resolvePxInto(nx, ny, radiusPx, false, false, out);
    out.terrainFactor = tf;
    out.moving = true;
  }

  stepPlayer(
    px: number,
    py: number,
    dx: number,
    dy: number,
    speedPxS: number,
    dt: number,
    radiusPx = 9,
  ): { x: number; y: number; terrainFactor: number; hit: boolean; moving: boolean } {
    const out = { x: 0, y: 0, terrainFactor: 1, hit: false, moving: false };
    this.stepPlayerInto(px, py, dx, dy, speedPxS, dt, radiusPx, out);
    return out;
  }

  /** Gegner-Schritt: Wasser-Bremse, Abgleiten; Flieger/Geister ignorieren Hindernisse. */
  resolveEnemyStepInto(
    px: number, py: number, radiusPx: number, ignoreObstacles: boolean,
    out: { x: number; y: number; hit: boolean },
  ): void {
    this.resolvePxInto(px, py, radiusPx, ignoreObstacles, false, out);
  }

  /** K371: Gegner-Schritt mit Abgleiten (nur Eindringanteil streichen). */
  slideEnemyStepInto(
    fromPx: number, fromPy: number, toPx: number, toPy: number,
    radiusPx: number, ignoreObstacles: boolean,
    out: { x: number; y: number; hit: boolean },
  ): void {
    const fx = this.cx - fromPx / PX_PER_M;
    const fz = this.cz - fromPy / PX_PER_M;
    const tx = this.cx - toPx / PX_PER_M;
    const tz = this.cz - toPy / PX_PER_M;
    const r = slideMoveInto(this.ort, fx, fz, tx, tz, radiusPx / PX_PER_M, this.tmpResolve, ignoreObstacles, false);
    out.x = (this.cx - r.x) * PX_PER_M;
    out.y = (this.cz - r.z) * PX_PER_M;
    out.hit = r.hit;
  }

  /** K371: Flussfeld-Distanz am Weltpunkt (px) fuer die Seitenwahl am Hindernis. */
  flowDistanceAtPx(px: number, py: number): number {
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    const idx = gridIndexAt(this.grid, lx, lz);
    return idx >= 0 ? this.flowDist[idx] : FLOW_UNREACHABLE;
  }

  resolveEnemyStep(
    px: number,
    py: number,
    radiusPx: number,
    ignoreObstacles: boolean,
  ): { x: number; y: number; hit: boolean } {
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    const r = resolveCircleInto(this.ort, lx, lz, radiusPx / PX_PER_M, this.tmpResolve, ignoreObstacles, false);
    return { x: (this.cx - r.x) * PX_PER_M, y: (this.cz - r.z) * PX_PER_M, hit: r.hit };
  }

  /**
   * Flussfeld neu rechnen (BFS vom Spieler aus, 8 Nachbarn, keine Diagonale
   * durch blockierte Ecken). Laeuft hoechstens alle FLOW_INTERVAL_TICKS.
   */
  updateFlow(playerPx: number, playerPy: number, tick: number, force = false): boolean {
    const pl = this.worldPxToLocal(playerPx, playerPy);
    let start = gridIndexAt(this.grid, pl.x, pl.z);
    if (start < 0 || !this.grid.walkable[start]) {
      // Naechste begehbare Zelle suchen (deterministisch, kleiner Umkreis).
      start = -1;
      let best = Infinity;
      for (let j = 0; j < this.grid.rows; j++) {
        for (let i = 0; i < this.grid.cols; i++) {
          const idx = j * this.grid.cols + i;
          if (!this.grid.walkable[idx]) continue;
          const cx = this.grid.originX + (i + 0.5) * this.grid.cellM;
          const cz = this.grid.originZ + (j + 0.5) * this.grid.cellM;
          const d = (cx - pl.x) ** 2 + (cz - pl.z) ** 2;
          if (d < best) { best = d; start = idx; }
        }
      }
    }
    if (start < 0) return false;
    if (!force && start === this.lastFlowCell) return false;
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.lastFlowTick = tick;
    this.lastFlowCell = start;
    this.flowRebuilds++;
    const g = this.grid;
    const cols = g.cols;
    const rows = g.rows;
    const dist = this.flowDist;
    dist.fill(FLOW_UNREACHABLE);
    const q = this.queue;
    let head = 0;
    let tail = 0;
    dist[start] = 0;
    q[tail++] = start;
    const w = g.walkable;
    // K74: BFS entrollt (4 Kanten + 4 Diagonalen ohne Closure/Array-Zugriff).
    while (head < tail) {
      const cur = q[head++];
      const cj = (cur / cols) | 0;
      const ci = cur - cj * cols;
      const nd = dist[cur] + 1;
      if (ci + 1 < cols) {
        const n = cur + 1;
        if (w[n] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (ci > 0) {
        const n = cur - 1;
        if (w[n] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (cj + 1 < rows) {
        const n = cur + cols;
        if (w[n] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (cj > 0) {
        const n = cur - cols;
        if (w[n] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (ci + 1 < cols && cj + 1 < rows) {
        const n = cur + cols + 1;
        if (w[n] && w[cur + 1] && w[cur + cols] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (ci + 1 < cols && cj > 0) {
        const n = cur - cols + 1;
        if (w[n] && w[cur + 1] && w[cur - cols] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (ci > 0 && cj + 1 < rows) {
        const n = cur + cols - 1;
        if (w[n] && w[cur - 1] && w[cur + cols] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
      if (ci > 0 && cj > 0) {
        const n = cur - cols - 1;
        if (w[n] && w[cur - 1] && w[cur - cols] && dist[n] === FLOW_UNREACHABLE) { dist[n] = nd; q[tail++] = n; }
      }
    }
    // Fliessrichtung je Zelle: zum Nachbarn mit kleinerer Distanz (feste
    // Reihenfolge E,W,S,N,SE,NE,SW,NW; Diagonalen ohne hypot).
    const fx = this.flowDirX;
    const fz = this.flowDirZ;
    fx.fill(0);
    fz.fill(0);
    const invD = 1 / Math.hypot(1, 1);
    for (let j = 0; j < rows; j++) {
      const rowBase = j * cols;
      for (let i = 0; i < cols; i++) {
        const idx = rowBase + i;
        if (!w[idx]) continue;
        const d0 = dist[idx];
        if (d0 === 0 || d0 === FLOW_UNREACHABLE) continue;
        let bestD = d0;
        let bx = 0;
        let bz = 0;
        if (i + 1 < cols) {
          const n = idx + 1;
          if (w[n] && dist[n] < bestD) { bestD = dist[n]; bx = 1; bz = 0; }
        }
        if (i > 0) {
          const n = idx - 1;
          if (w[n] && dist[n] < bestD) { bestD = dist[n]; bx = -1; bz = 0; }
        }
        if (j + 1 < rows) {
          const n = idx + cols;
          if (w[n] && dist[n] < bestD) { bestD = dist[n]; bx = 0; bz = 1; }
        }
        if (j > 0) {
          const n = idx - cols;
          if (w[n] && dist[n] < bestD) { bestD = dist[n]; bx = 0; bz = -1; }
        }
        if (i + 1 < cols && j + 1 < rows) {
          const n = idx + cols + 1;
          if (w[n] && w[idx + 1] && w[idx + cols] && dist[n] < bestD) { bestD = dist[n]; bx = invD; bz = invD; }
        }
        if (i + 1 < cols && j > 0) {
          const n = idx - cols + 1;
          if (w[n] && w[idx + 1] && w[idx - cols] && dist[n] < bestD) { bestD = dist[n]; bx = invD; bz = -invD; }
        }
        if (i > 0 && j + 1 < rows) {
          const n = idx + cols - 1;
          if (w[n] && w[idx - 1] && w[idx + cols] && dist[n] < bestD) { bestD = dist[n]; bx = -invD; bz = invD; }
        }
        if (i > 0 && j > 0) {
          const n = idx - cols - 1;
          if (w[n] && w[idx - 1] && w[idx - cols] && dist[n] < bestD) { bestD = dist[n]; bx = -invD; bz = -invD; }
        }
        if (bx !== 0 || bz !== 0) { fx[idx] = bx; fz[idx] = bz; }
      }
    }
    this.lastFlowMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return true;
  }

  /** Ist die direkte Linie zum Spieler durch ein Hindernis versperrt? */
  isDirectBlockedPx(px: number, py: number, playerPx: number, playerPy: number): boolean {
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    const plx = this.cx - playerPx / PX_PER_M;
    const plz = this.cz - playerPy / PX_PER_M;
    return segmentBlocked(this.ort, lx, lz, plx, plz, 0.2);
  }

  /** Laufrichtung fuer Boden-Gegner: direkte Linie, sonst Flussfeld. */
  steerDirPx(
    px: number,
    py: number,
    playerPx: number,
    playerPy: number,
    out: { x: number; y: number },
  ): void {
    const dx = playerPx - px;
    const dy = playerPy - py;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) { out.x = 0; out.y = 0; return; }
    if (len < PX_PER_M * 1.5) {
      out.x = dx / len;
      out.y = dy / len;
      return;
    }
    const lx = this.cx - px / PX_PER_M;
    const lz = this.cz - py / PX_PER_M;
    const plx = this.cx - playerPx / PX_PER_M;
    const plz = this.cz - playerPy / PX_PER_M;
    if (!segmentBlocked(this.ort, lx, lz, plx, plz, 0.2)) {
      out.x = dx / len;
      out.y = dy / len;
      return;
    }
    const g = this.grid;
    const idx = gridIndexAt(g, lx, lz);
    let targetCell = -1;
    if (idx >= 0 && g.walkable[idx] && this.flowDist[idx] !== FLOW_UNREACHABLE) {
      const fx = this.flowDirX[idx];
      const fz = this.flowDirZ[idx];
      if (fx !== 0 || fz !== 0) {
        const ci = idx % g.cols;
        const cj = (idx - ci) / g.cols;
        const ni = ci + Math.sign(fx);
        const nj = cj + Math.sign(fz);
        if (ni >= 0 && nj >= 0 && ni < g.cols && nj < g.rows) {
          const n = nj * g.cols + ni;
          if (g.walkable[n]) targetCell = n;
        }
      }
    }
    if (targetCell < 0) {
      // Koerper klebt an einem Hindernis und steht in einer Rasterzelle, deren
      // Mittelpunkt im Hindernis liegt: naechste Zelle mit Flussrichtung suchen.
      const ci = Math.floor((lx - g.originX) / g.cellM);
      const cj = Math.floor((lz - g.originZ) / g.cellM);
      let bestDist = FLOW_UNREACHABLE;
      for (let r = 1; r <= 3 && targetCell < 0; r++) {
        for (let dj = -r; dj <= r; dj++) {
          for (let di = -r; di <= r; di++) {
            if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
            const ni = ci + di;
            const nj = cj + dj;
            if (ni < 0 || nj < 0 || ni >= g.cols || nj >= g.rows) continue;
            const n = nj * g.cols + ni;
            if (!g.walkable[n] || this.flowDist[n] === FLOW_UNREACHABLE) continue;
            if (this.flowDist[n] < bestDist) {
              bestDist = this.flowDist[n];
              targetCell = n;
            }
          }
        }
      }
    }
    if (targetCell >= 0) {
      const tci = targetCell % g.cols;
      const tcj = (targetCell - tci) / g.cols;
      const tlx = g.originX + (tci + 0.5) * g.cellM - lx;
      const tlz = g.originZ + (tcj + 0.5) * g.cellM - lz;
      const tlen = Math.hypot(tlx, tlz);
      if (tlen > 1e-4) {
        // Lokal -> Welt ist die 180-Grad-Drehung (beide Achsen negieren).
        out.x = -tlx / tlen;
        out.y = -tlz / tlen;
        return;
      }
    }
    out.x = dx / len;
    out.y = dy / len;
  }

  /** Punkt frei fuer einen Koerper? (lokale Meter) */
  isFreeLocal(lx: number, lz: number, radiusM: number, ignoreObstacles = false): boolean {
    return !blockedAt(this.ort, lx, lz, radiusM, ignoreObstacles, false);
  }

  /** Naechster freier Punkt (Fallback, falls ein Spawn/Ziel in einem Hindernis liegt). */
  nearestFreePx(px: number, py: number, radiusPx: number, ignoreObstacles = false): { x: number; y: number } {
    if (!this.resolvePx(px, py, radiusPx, ignoreObstacles).hit) return { x: px, y: py };
    const l = this.worldPxToLocal(px, py);
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let r = 0.5; r <= 12; r += 0.5) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const cx = l.x + Math.cos(a) * r;
        const cz = l.z + Math.sin(a) * r;
        if (blockedAt(this.ort, cx, cz, radiusPx / PX_PER_M, ignoreObstacles, false)) continue;
        const d = (cx - l.x) ** 2 + (cz - l.z) ** 2;
        if (d < bestD) { bestD = d; best = this.localToWorldPx(cx, cz); }
      }
      if (best) return best;
    }
    const ib = innerBounds(this.ort);
    return this.localToWorldPx((ib.minX + ib.maxX) / 2, (ib.minZ + ib.maxZ) / 2);
  }
}

/** Spawnquellen-Director: waehlt Quellen verteilt um den Spieler, >= 6 m. */
export class OrtSpawnDirector {
  readonly ort: OrtDef;
  readonly runtime: OrtRuntime;
  readonly events: OrtEmergeEvent[] = [];
  readonly maxEvents = 256;
  private readonly rng: SeededRng;
  private readonly lastSourceIds: string[] = [];
  private readonly lastAngles: number[] = [];
  private spawnCounter = 0;
  private ringCounter = 0;
  /** Quellen-Nutzung (Beleg/Tests). */
  readonly sourceUseCount: Record<string, number> = {};
  /** Beleg: Spawns ueber den Nah-Ring vs. Quellenflaeche. */
  ringPicks = 0;
  areaPicks = 0;

  constructor(ort: OrtDef, runtime: OrtRuntime, seed: number) {
    this.ort = ort;
    this.runtime = runtime;
    this.rng = new SeededRng((seed ^ 0x0a17c0de) >>> 0);
  }

  private viewHalf(playerPx: number, playerPy: number, lx: number, lz: number): { inView: boolean; distM: number; angle: number } {
    const l = this.runtime.worldPxToLocal(playerPx, playerPy);
    const dx = lx - l.x;
    const dz = lz - l.z;
    const distM = Math.hypot(dx, dz);
    // Sichtfeld-Naeherung der Spielkamera (ca. 21 m breit, 12 m tief).
    const inView = Math.abs(dx) < 10.5 && Math.abs(dz) < 6.5;
    return { inView, distM, angle: Math.atan2(dz, dx) };
  }

  private samplePoint(src: OrtSpawnSource, rng: SeededRng): { x: number; z: number } {
    if (src.shape === "point") {
      const r = (src.rx ?? src.rz ?? 0.8) * Math.sqrt(rng.next());
      const a = rng.next() * Math.PI * 2;
      return { x: src.x + Math.cos(a) * r, z: src.z + Math.sin(a) * r };
    }
    if (src.shape === "ellipse") {
      const r = Math.sqrt(rng.next());
      const a = rng.next() * Math.PI * 2;
      return { x: src.x + Math.cos(a) * (src.rx ?? 0) * r, z: src.z + Math.sin(a) * (src.rz ?? 0) * r };
    }
    const x = src.x + (rng.next() - 0.5) * (src.w ?? 0);
    const z = src.z + (rng.next() - 0.5) * (src.d ?? 0);
    return { x, z };
  }

  /**
   * Waehlt eine Quelle fuer `enemyId` und liefert Position + Auftauchdaten.
   * Regeln: passende Quelle, Mindestabstand (>= 6 m), nicht in Hindernissen,
   * abwechselnd/um den Spieler verteilt, bevorzugt nahe Quellen (Balance).
   */
  pick(
    enemyId: EnemyId,
    playerPx: number,
    playerPy: number,
    elite: boolean,
    radiusM = 0.45,
    ignoreObstacles = false,
  ): SpawnPick | null {
    const candidates: { src: OrtSpawnSource; lx: number; lz: number; distM: number; angle: number; score: number; usedRing: boolean }[] = [];
    const minDist = Math.max(6, this.ort.rules.minSpawnDistanceM);
    const pl = this.runtime.worldPxToLocal(playerPx, playerPy);
    const tries = 14;
    // Balance-Radius (Bauplan erlaubt Quellen-/Radienanpassung): wie in der
    // alten Welt liegt der Spawn-Ring knapp ausserhalb des Sicht-Trapezes der
    // v3-Kamera (viewField.ts, 13 m, goldener Winkel, >= 6 m Abstand). Die
    // Quelle liefert weiterhin Auftauch-Stil/Dauer; der Teich bleibt am Wasser.
    const ringPts: { lx: number; lz: number; distM: number; angle: number; inView: boolean }[] = [];
    {
      const base = this.ringCounter++;
      for (let k = 0; k < 6; k++) {
        const a = (((base + k) * 2.3999632297) + (this.rng.next() - 0.5) * 0.35) % (Math.PI * 2);
        const kf = 0.55 + this.rng.next() * 0.2;
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * kf);
        // viewField rechnet in Weltachsen; lokal ist die 180-Grad-Drehung.
        const px = pl.x - off.x;
        const pz = pl.z - off.z;
        const distM = Math.hypot(off.x, off.z);
        if (distM < minDist) continue;
        if (blockedAt(this.ort, px, pz, radiusM, false, false)) continue;
        // Keine Spawns hinter grossen Hindernissen (sonst laufen sie lange
        // Umwege und der Gegner-Deckel fuellt sich mit Nachzueglern).
        if (!ignoreObstacles && segmentBlocked(this.ort, px, pz, pl.x, pl.z, 0.15)) continue;
        const v = this.viewHalf(playerPx, playerPy, px, pz);
        if (v.distM < minDist) continue;
        ringPts.push({ lx: px, lz: pz, ...v });
      }
    }
    for (let si = 0; si < this.ort.spawnSources.length; si++) {
      const src = this.ort.spawnSources[si];
      if (!src.enemies.includes(enemyId)) continue;
      const minD = Math.max(minDist, src.minDistM);
      let best: { lx: number; lz: number; distM: number; angle: number; inView: boolean } | null = null;
      let usedRing = false;
      if (src.kind !== "pond" && ringPts.length > 0) {
        usedRing = true;
        // Punkt mit groesstem Winkelabstand zu den letzten Spawns waehlen
        // (Quellen abwechselnd und um den Spieler verteilt).
        let bestSpread = -1;
        for (const pt of ringPts) {
          let spread = Math.PI;
          for (let a = 0; a < this.lastAngles.length; a++) {
            let da = Math.abs(pt.angle - this.lastAngles[a]) % (Math.PI * 2);
            if (da > Math.PI) da = Math.PI * 2 - da;
            if (da < spread) spread = da;
          }
          if (spread > bestSpread) { bestSpread = spread; best = { ...pt }; }
        }
      }
      if (!best) {
        usedRing = false;
        for (let k = 0; k < tries; k++) {
          const p = this.samplePoint(src, this.rng);
          if (!pointInSource(src, p.x, p.z, 0)) continue;
          if (!sourcePointValid(this.ort, src, p.x, p.z, radiusM)) continue;
          const v = this.viewHalf(playerPx, playerPy, p.x, p.z);
          if (v.distM < minD) continue;
          if (!best || v.distM < best.distM) best = { lx: p.x, lz: p.z, ...v };
        }
      }
      if (!best) {
        // Deterministischer Ring-Scan um den Spieler: findet jeden gueltigen
        // Punkt der Quelle mit >= minD (z. B. Teichufer, wenn der Spieler im
        // Teichzentrum steht).
        const reach = minD + 8;
        outer: for (let rr = minD; rr <= reach; rr += 0.5) {
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            const px = pl.x + Math.cos(a) * rr;
            const pz = pl.z + Math.sin(a) * rr;
            if (!pointInSource(src, px, pz, 0)) continue;
            if (!sourcePointValid(this.ort, src, px, pz, radiusM)) continue;
            const v = this.viewHalf(playerPx, playerPy, px, pz);
            if (v.distM < minD) continue;
            best = { lx: px, lz: pz, ...v };
            break outer;
          }
        }
      }
      if (!best) continue;
      // Abwechslung: kuerzlich genutzte Quelle und gleiche Richtung bestrafen.
      const recentIdx = this.lastSourceIds.lastIndexOf(src.id);
      const sameRecent = recentIdx >= 0 ? 1 - (this.lastSourceIds.length - recentIdx) / (this.lastSourceIds.length + 1) : 0;
      let sameSector = 0;
      for (let k = 0; k < this.lastAngles.length; k++) {
        let da = Math.abs(best.angle - this.lastAngles[k]) % (Math.PI * 2);
        if (da > Math.PI) da = Math.PI * 2 - da;
        if (da < Math.PI / 4) sameSector += 1 / (k + 1);
      }
      const viewPenalty = best.inView ? 0.78 : 1.0; // sichtbare Quelle ist erlaubt, aber etwas seltener
      const nearScore = 1 / (1 + best.distM / 9);
      const score = src.weight * nearScore * (1 - 0.55 * sameRecent) * (1 / (1 + 0.5 * sameSector)) * viewPenalty * (0.85 + 0.3 * this.rng.next());
      candidates.push({ src, lx: best.lx, lz: best.lz, distM: best.distM, angle: best.angle, score, usedRing });
    }
    if (candidates.length === 0) {
      // Fallback: naechste Quelle mit passendem Gegnertyp, freien Punkt suchen.
      for (const src of this.ort.spawnSources) {
        if (!src.enemies.includes(enemyId)) continue;
        for (let k = 0; k < 40; k++) {
          const p = this.samplePoint(src, this.rng);
          const v = this.viewHalf(playerPx, playerPy, p.x, p.z);
          if (v.distM < minDist) continue;
          if (blockedAt(this.ort, p.x, p.z, radiusM, false, false)) continue;
          if (src.kind === "pond") continue;
          candidates.push({ src, lx: p.x, lz: p.z, distM: v.distM, angle: v.angle, score: 1, usedRing: false });
          break;
        }
        if (candidates.length > 0) break;
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score || a.src.id.localeCompare(b.src.id));
    const pick = candidates[0];
    if (pick.usedRing) this.ringPicks++; else this.areaPicks++;
    const src = pick.src;
    const l = this.runtime.worldPxToLocal(playerPx, playerPy);
    // Blickrichtung beim Auftauchen: Quellen-Yaw oder zum Spieler.
    let yaw = src.emerge.yaw ?? 0;
    if (src.kind === "breach" || src.kind === "gate" || src.emerge.style === "run_in") {
      yaw = Math.atan2(l.x - pick.lx, l.z - pick.lz);
    }
    const w = this.runtime.localToWorldPx(pick.lx, pick.lz);
    this.lastSourceIds.push(src.id);
    if (this.lastSourceIds.length > 5) this.lastSourceIds.shift();
    this.lastAngles.push(pick.angle);
    if (this.lastAngles.length > 4) this.lastAngles.shift();
    this.sourceUseCount[src.id] = (this.sourceUseCount[src.id] ?? 0) + 1;
    this.spawnCounter++;
    void elite;
    return {
      sourceId: src.id,
      x: w.x,
      y: w.y,
      yaw,
      style: src.emerge.style,
      durationS: src.emerge.durationS,
      sinkM: src.emerge.sinkM ?? 0,
    };
  }

  /** Legt ein Auftauch-Ereignis fuer die Figuren-/Render-Spur ab. */
  emitEmerge(tick: number, enemyId: string, pick: SpawnPick, elite: boolean): OrtEmergeEvent {
    const l = this.runtime.worldPxToLocal(pick.x, pick.y);
    const w = localToWorld(this.ort, l.x, l.z);
    const ev: OrtEmergeEvent = {
      tick,
      enemyId,
      sourceId: pick.sourceId,
      xM: w.x,
      zM: w.z,
      yaw: pick.yaw,
      style: pick.style,
      durationS: pick.durationS,
      sinkM: pick.sinkM,
      elite,
    };
    if (this.events.length >= this.maxEvents) this.events.shift();
    this.events.push(ev);
    return ev;
  }

  /** Ereignisse seit dem letzten Aufruf abholen (leert den Puffer). */
  drainEvents(): OrtEmergeEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  get spawns(): number {
    return this.spawnCounter;
  }
}

/** Bauplan-Kennzahlen fuer Bericht/Tests. */
export function ortRuntimeStats(ort: OrtDef): {
  walkableRatio: number;
  gridCells: number;
  obstacles: number;
  sources: number;
} {
  const g = buildWalkGrid(ort, 1, 0.35);
  let walk = 0;
  for (let i = 0; i < g.walkable.length; i++) walk += g.walkable[i];
  return {
    walkableRatio: walkableRatio(ort),
    gridCells: g.cols * g.rows,
    obstacles: ort.obstacles.length,
    sources: ort.spawnSources.length,
  };
}

/** Nur fuer Tests/Diagnose: ist ein Punkt in einem Hindernis? */
export function obstacleAtLocal(ort: OrtDef, lx: number, lz: number): boolean {
  return ort.obstacles.some((o) => obstacleContains(o, lx, lz, 0));
}
