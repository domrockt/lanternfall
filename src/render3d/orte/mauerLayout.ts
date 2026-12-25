/**
 * K106: Layout der niedrigen, zerfallenen Suedmauer (nur Darstellung).
 *
 * Alte Friedhofsmauern bestehen aus ungleichen Bruchsteinen/Decksteinen:
 * verschiedene Laengen und Hoehen, Luecken, schraege und eingesunkene
 * Stuecke, dazwischen Moos. Die Funktion liefert die Stueckliste rein
 * deterministisch (ohne three/DOM), damit OrtField sie setzt und Tests sie
 * pruefen koennen. Kollision/Wege bleiben unberuehrt.
 */
import type { OrtWall } from "./types";

export interface LowWallPiece {
  /** Mitte entlang der Wandachse (lokale x bei Nord/Sued, z bei Ost/West). */
  center: number;
  /** Laenge entlang der Achse in Metern (Basis fuer die Skalierung). */
  len: number;
  /** Laengen-/Hoehenfaktor relativ zum Grundstueck. */
  lenF: number;
  hF: number;
  /** Absenkung in den Boden (Meter). */
  sink: number;
  tiltX: number;
  tiltZ: number;
  yaw: number;
  /** Quer-Versatz (Meter), damit die Fuge nicht schnurgerade ist. */
  jitter: number;
  /** Farbton (linear, multipliziert mit dem Steinmaterial). */
  color: [number, number, number];
  moss: boolean;
}

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function lowWallLayout(wall: OrtWall, baseLen: number): LowWallPiece[] {
  const horizontal = wall.side === "north" || wall.side === "south";
  const lo = horizontal ? Math.min(wall.from.x, wall.to.x) : Math.min(wall.from.z, wall.to.z);
  const hi = horizontal ? Math.max(wall.from.x, wall.to.x) : Math.max(wall.from.z, wall.to.z);
  const out: LowWallPiece[] = [];
  const base = Math.max(0.35, baseLen);
  let t = lo;
  let seg = 0;
  while (t < hi - 0.05) {
    const h = (k: number): number => hash01(seg * 131 + k, wall.side.length, 431 + k);
    const lenF = 0.32 + h(1) * 1.05; // 0,32..1,37 der Grundlaenge (Brocken bis langes Stueck)
    const len = Math.max(0.22, base * lenF);
    const gap = 0.04 + Math.pow(h(2), 1.4) * 0.65;
    const center = t + len * 0.5;
    // Einzelne Stuecke fehlen ganz (Luecken bleiben Kollision).
    const missing = h(3) < 0.22;
    const inOpening = wall.openings.some((o) => Math.abs(center - o.at) < o.widthM * 0.5 + len * 0.5);
    if (!inOpening && !missing) {
      const hF = 0.34 + h(5) * 0.88; // flache Stummel bis ~0,43 m bei 0,35 m Wand
      const rawSink = Math.pow(h(6), 1.5) * 0.24;
      const sink = Math.min(rawSink, Math.max(0, wall.heightM * hF - 0.07));
      const tone = h(11);
      let color: [number, number, number] = [1, 1, 1];
      let moss = false;
      if (tone < 0.45) {
        color = [0.62 + h(12) * 0.12, 0.88 + h(13) * 0.12, 0.50 + h(14) * 0.10];
        moss = true;
      } else if (tone < 0.75) {
        const g = 0.74 + h(12) * 0.12;
        color = [g, g, g * 0.96];
      }
      out.push({
        center,
        len,
        lenF,
        hF,
        sink,
        tiltX: (h(7) - 0.5) * 0.16,
        tiltZ: (h(8) - 0.5) * 0.26,
        yaw: (h(9) - 0.5) * 0.22,
        jitter: (h(4) - 0.5) * 0.10,
        color,
        moss,
      });
    }
    t += len + gap;
    seg++;
  }
  return out;
}
