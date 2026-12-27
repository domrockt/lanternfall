/**
 * K91: Layout der hohen Bruchstein-Ringmauern (Nord/Ost/West).
 *
 * Alte Bruchsteinmauern bestehen aus ungleich langen und hohen Steinen,
 * versetzten Lagen und unregelmaessigen Decksteinen; Fugen laufen nie
 * ueber die ganze Wand gerade durch. Die Funktion liefert die Stueckliste
 * rein deterministisch (ohne three/DOM), damit OrtField sie setzt und Tests
 * sie pruefen koennen. Die Suedmauer (niedrig-zerfallen, K106) bleibt
 * unberuehrt. K69-Steinform und K119-Moos/Farbe (GLB) bleiben erhalten.
 */
import type { OrtWall } from "./types";

export interface BruchWallPiece {
  row: number;
  /** Mitte entlang der Wandachse (lokale x bei Nord/Sued, z bei Ost/West). */
  center: number;
  /** Sichtbare Laenge entlang der Achse in Metern. */
  len: number;
  /** Skalierung der Modellbreite (inkl. kleiner Ueberlappung gegen Luecken). */
  scaleX: number;
  /** Skalierung der Modellhoehe relativ zur Modellhoehe. */
  scaleY: number;
  /** Unterkante ueber dem Boden in Metern. */
  y: number;
  /** Oberkante ueber dem Boden in Metern. */
  top: number;
  depthF: number;
  /** 180 Grad gedreht: gespiegelte Steinfolge, keine 2-m-Wiederholung. */
  yawFlip: boolean;
  yawJitter: number;
  tiltX: number;
  tiltZ: number;
  /** Quer-Versatz (Meter), damit die Wandflaeche nicht plan ist. */
  crossJitter: number;
}

export interface BruchWallCapstone {
  /** Mitte entlang der Wandachse. */
  center: number;
  /** Unterkante (leicht in die Wand eingelassen) ueber dem Boden. */
  y: number;
  /** Oberkante ueber dem Boden. */
  top: number;
  /** Gleichmaessige Skalierung des Deckstein-Modells (Alt-Tests/Stein). */
  scale: number;
  /** K308: flache Deckstein-Platte (Breite entlang Wand, Hoehe, Tiefe) in m. */
  w: number;
  h: number;
  d: number;
  /** Drehung relativ zur Wandachse. */
  yaw: number;
  tiltX: number;
  tiltZ: number;
  crossJitter: number;
}

/** K159: Schutt/Halde am Mauerende aus vorhandenen Stein-Modellen. */
export interface BruchWallRubble {
  model: "geroell-steine" | "stein-gross" | "stein-mittel";
  /** Mitte entlang der Wandachse. */
  center: number;
  /** Quer-Versatz (Meter) in lokaler Achsenrichtung (inkl. Innenseite). */
  cross: number;
  /** Zielhoehe des Modells in Metern (gleichmaessige Skalierung). */
  heightM: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  /** Hoehe ueber dem Boden (auf der Halde) vor dem Einsinken. */
  y: number;
  /** Einsinken in den Boden (Meter). */
  sink: number;
}

export interface BruchWallLayout {
  rows: number;
  rowPitch: number;
  pieces: BruchWallPiece[];
  capstones: BruchWallCapstone[];
  /** K159: Torpfeiler an den Torwangen (gleiches Bruchstein-Modell). */
  piers: BruchWallPiece[];
  /** K159: Schutt/Halden an allen Mauerenden (Tor, Kapelle, Durchbruch). */
  rubble: BruchWallRubble[];
}

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Laengen der Modellstuecke: Deckstein-Rohbreite 0,34 m, Hoehe 0,22 m. */
const CAP_RAW_W = 0.34;
const CAP_RAW_H = 0.22;
/** K159: Breite eines Torpfeilers entlang der Wand (Meter). */
const GATE_PIER_W = 0.9;

export function bruchWallLayout(
  wall: OrtWall,
  baseLen: number,
  baseHeight: number,
  capHeight = CAP_RAW_H,
): BruchWallLayout {
  const horizontal = wall.side === "north" || wall.side === "south";
  const lo = horizontal ? Math.min(wall.from.x, wall.to.x) : Math.min(wall.from.z, wall.to.z);
  const hi = horizontal ? Math.max(wall.from.x, wall.to.x) : Math.max(wall.from.z, wall.to.z);
  const sideSeed = wall.side.charCodeAt(0) * 131 + wall.side.length * 17 + wall.id.length * 7;
  const base = Math.max(0.8, baseLen);
  const bh = Math.max(0.1, baseHeight);

  // Oeffnungen (Tor, Kapelle, Durchbruch) exakt aussparen; kleiner Rand,
  // damit kein Stueck in die Oeffnung hineinragt.
  const margin = 0.04;
  const segs: [number, number][] = [];
  let cursor = lo;
  const openings = [...wall.openings].sort((a, b) => a.at - b.at);
  // K159: Am Tor ruecken die Wandstuecke um die Pfeilerbreite zurueck, damit
  // der Pfeiler (nicht eine glatte Schnittkante) das Mauerende bildet.
  for (const o of openings) {
    const extra = o.reason === "gate" ? GATE_PIER_W : 0;
    const a = Math.max(lo, o.at - o.widthM * 0.5 - extra - margin);
    const b = Math.min(hi, o.at + o.widthM * 0.5 + extra + margin);
    if (b <= cursor) continue;
    if (a > cursor + 0.2) segs.push([cursor, Math.min(a, hi)]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < hi - 0.2) segs.push([cursor, hi]);

  // Innenseite des Friedhofs in lokaler Querachse (+z Nord, -z Sued, -x Ost,
  // +x West): Schutt und Pfeiler stehen leicht nach innen versetzt.
  const insideSign = wall.side === "north" || wall.side === "west" ? 1 : -1;
  const ends: { edge: number; dir: 1 | -1; gate: boolean }[] = [];
  for (const o of openings) {
    const a = o.at - o.widthM * 0.5;
    const b = o.at + o.widthM * 0.5;
    if (a > lo + 0.5 && a < hi - 0.5) ends.push({ edge: a, dir: -1, gate: o.reason === "gate" });
    if (b > lo + 0.5 && b < hi - 0.5) ends.push({ edge: b, dir: 1, gate: o.reason === "gate" });
  }

  // 3 Steinlagen ~0,8 m; die Decksteine bilden die unregelmaessige Krone.
  const stoneTarget = Math.max(0.55, wall.heightM - 0.82);
  const rows = Math.max(1, Math.round(stoneTarget / 0.9));
  const rowPitch = stoneTarget / rows;
  // Jede Lage ueberlappt die darunter deutlich (nominale Modellhoehe
  // rowPitch + 0,50), damit die starke Hoehenstreuung (+-0,15 m) keine
  // Luecken reisst und die horizontale Fuge in Stufen zickzackt.
  const nomH = rowPitch + 0.5;

  const pieces: BruchWallPiece[] = [];
  for (let r = 0; r < rows; r++) {
    for (let si = 0; si < segs.length; si++) {
      const [a, b] = segs[si];
      let t = a;
      let k = 0;
      while (b - t > 0.12) {
        const h = (j: number): number => hash01(si * 1009 + r * 97 + k * 13 + j, sideSeed, 431 + j * 7);
        const rem = b - t;
        // Ungleiche Steinlaengen (1,35..2,6 m), ungerade Lagen beginnen
        // kuerzer -> senkrechte Fugen sind versetzt, nie im 2-m-Raster.
        let len: number;
        if (r % 2 === 1 && k === 0) {
          len = Math.max(0.65, Math.min(1.25, base * (0.36 + h(1) * 0.24)));
        } else {
          len = base * (0.68 + h(1) * 0.6);
        }
        if (rem <= 1.05) len = rem;
        else if (rem - len < 0.6) len = rem * 0.58;
        len = Math.max(0.25, Math.min(rem, len));

        const center = t + len * 0.5;
        const hF = 0.95 + h(2) * 0.12;
        const scaleY = (nomH / bh) * hF;
        const y = r === 0 ? -0.04 - h(3) * 0.04 : r * rowPitch + (h(3) - 0.5) * 0.3;
        const top = y + bh * scaleY;
        const overlap = Math.min(0.06, len * 0.12);
        pieces.push({
          row: r,
          center,
          len,
          scaleX: (len + overlap) / base,
          scaleY,
          y,
          top,
          depthF: 0.93 + h(4) * 0.13,
          yawFlip: h(5) < 0.5,
          yawJitter: (h(6) - 0.5) * 0.03,
          tiltX: (h(7) - 0.5) * 0.04,
          tiltZ: (h(8) - 0.5) * 0.07,
          crossJitter: (h(9) - 0.5) * 0.05,
        });
        t += len;
        k++;
      }
    }
  }

  // K159: Mauerenden ausbrechen statt glatt abschneiden. Die oberste Lage
  // rueckt an jedem Ende zurueck und faellt ab, die mittlere Lage verliert
  // einen schmalen Streifen; die unterste Lage bleibt als Sockel stehen.
  for (const e of ends) {
    const endCoord = e.edge + e.dir * (e.gate ? GATE_PIER_W : 0);
    const topZone = e.gate ? 1.35 : 1.65;
    const hv = (j: number): number => hash01(Math.round(e.edge * 100) + j * 17, sideSeed, 1409 + j * 7);
    const pullTop = (e.gate ? 0.82 : 0.98) + hv(1) * 0.35;
    const pullMid = (e.gate ? 0.24 : 0.34) + hv(2) * 0.16;
    const dropNear = 0.68 + hv(3) * 0.08;
    const dropNext = 0.84 + hv(4) * 0.07;
    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i];
      if (p.row < rows - 2) continue;
      const nearD = e.dir * (p.center - endCoord) - p.len * 0.5;
      const farD = nearD + p.len;
      if (farD <= 0.01 || nearD >= topZone) continue;
      if (p.row === rows - 1) {
        if (nearD < pullTop) {
          const cut = Math.min(p.len - 0.4, pullTop - nearD);
          if (cut > 0) {
            const newLen = p.len - cut;
            if (newLen < 0.5) {
              pieces.splice(i, 1);
              continue;
            }
            p.center += e.dir * (cut / 2);
            p.len = newLen;
            p.scaleX = (newLen + Math.min(0.06, newLen * 0.12)) / base;
          }
        }
        const d = e.dir * (p.center - endCoord) - p.len * 0.5;
        if (d < 1.0) p.scaleY *= dropNear;
        else if (d < 2.6) p.scaleY *= dropNext;
        p.tiltZ += e.dir * 0.07;
        p.crossJitter += insideSign * 0.03 * e.dir;
        p.top = p.y + bh * p.scaleY;
      } else {
        if (nearD < pullMid) {
          const cut = Math.min(p.len - 0.5, pullMid - nearD);
          if (cut > 0) {
            p.center += e.dir * (cut / 2);
            p.len -= cut;
            p.scaleX = (p.len + Math.min(0.06, p.len * 0.12)) / base;
          }
        }
        const d = e.dir * (p.center - endCoord) - p.len * 0.5;
        if (d < 1.15) p.scaleY *= 0.88;
        p.top = p.y + bh * p.scaleY;
      }
    }
  }

  // Unregelmaessige Decksteine auf der obersten Lage: verschiedene Groessen,
  // Hoehen, Neigungen und Drehungen, mit einzelnen Luecken (Krone bleibt
  // sichtbar ungleich).
  const capstones: BruchWallCapstone[] = [];
  const topRow = rows - 1;
  const topPieces = pieces.filter((p) => p.row === topRow);
  for (let si = 0; si < segs.length; si++) {
    const [a, b] = segs[si];
    let t = a + 0.1;
    let k = 0;
    while (t < b - 0.18) {
      const h = (j: number): number => hash01(si * 1777 + k * 29 + j, sideSeed, 811 + j * 11);
      const scale = 0.85 + h(1) * 1.1;
      const capW = CAP_RAW_W * scale;
      const center = t + capW * 0.5;
      if (center > b - 0.05) break;
      if (h(2) >= 0.14) {
        let best: BruchWallPiece | null = null;
        let bestD = Infinity;
        for (const p of topPieces) {
          const d = Math.abs(center - p.center);
          if (d <= p.len * 0.5 + 0.02 && d < bestD) {
            best = p;
            bestD = d;
          }
        }
        if (best) {
          const y = best.top - 0.04 - h(3) * 0.04;
          // K308: verwitterte Deckstein-Platte statt runder Wattekugel:
          // 0,30-0,62 m breit, 0,12-0,19 m hoch, 0,40-0,56 m tief.
          const hCap = capHeight * (0.50 + h(3) * 0.28);
          const wCap = 0.36 + h(4) * 0.24 + (scale - 0.85) * 0.08;
          const dCap = 0.42 + h(7) * 0.16;
          capstones.push({
            center,
            y,
            top: y + hCap,
            scale,
            w: wCap,
            h: hCap,
            d: dCap,
            yaw: (h(4) - 0.5) * 1.1,
            tiltX: (h(5) - 0.5) * 0.22,
            tiltZ: (h(6) - 0.5) * 0.26,
            crossJitter: (h(7) - 0.5) * 0.06,
          });
        }
      }
      const step = capW * 0.84 + 0.02 + h(8) * 0.08;
      t += Math.max(0.24, step);
      k++;
    }
  }

  // K159: Torpfeiler aus demselben Bruchstein-Modell (4 Kurse, etwas
  // tiefer und hoeher als die Wand), leicht nach innen versetzt.
  const piers: BruchWallPiece[] = [];
  const rubble: BruchWallRubble[] = [];
  let endIdx = 0;
  for (const e of ends) {
    const h = (j: number): number => hash01(endIdx * 7919 + j * 37, sideSeed, 1231 + j * 13);
    const pierCenter = e.edge + e.dir * (GATE_PIER_W * 0.5 + 0.07);
    if (e.gate) {
      const courses = 4;
      const courseH = 0.84;
      for (let c = 0; c < courses; c++) {
        const hp = (j: number): number => hash01(endIdx * 911 + c * 71 + j, sideSeed, 1613 + j * 19);
        const w = (c === 0 ? 0.94 : 0.88) * (0.96 + hp(1) * 0.06);
        const scaleY = (courseH / bh) * (0.94 + hp(2) * 0.12);
        const y = c * courseH - 0.04 + (hp(3) - 0.5) * 0.04;
        piers.push({
          row: c,
          center: pierCenter + e.dir * hp(4) * 0.03,
          len: w,
          scaleX: w / base,
          scaleY,
          y,
          top: y + bh * scaleY,
          depthF: 1.68 + hp(5) * 0.08,
          yawFlip: c % 2 === 1,
          yawJitter: (hp(6) - 0.5) * 0.02,
          tiltX: (hp(7) - 0.5) * 0.015,
          tiltZ: (hp(8) - 0.5) * 0.02,
          crossJitter: insideSign * (0.12 + (hp(9) - 0.5) * 0.04),
        });
      }
      const pierTop = Math.max(...piers.slice(-courses).map((p) => p.top));
      for (let k = 0; k < 2; k++) {
        const hc = (j: number): number => hash01(endIdx * 577 + k * 43 + j, sideSeed, 1877 + j * 11);
        const scale = 1.5 + hc(1) * 0.35;
        const y = pierTop - 0.04 - hc(2) * 0.03;
        const hCap = capHeight * (0.62 + hc(3) * 0.18);
        capstones.push({
          center: pierCenter + (k === 0 ? -0.22 : 0.22) + (hc(3) - 0.5) * 0.05,
          y,
          top: y + hCap,
          scale,
          w: 0.46 + hc(4) * 0.20,
          h: hCap,
          d: 0.46 + hc(7) * 0.10,
          yaw: (hc(4) - 0.5) * 0.9,
          tiltX: (hc(5) - 0.5) * 0.12,
          tiltZ: (hc(6) - 0.5) * 0.16,
          crossJitter: insideSign * (0.12 + (hc(7) - 0.5) * 0.04),
        });
      }
    }

    // Halde am Fuss: ein vorhandenes Geroell-Polster plus einzelne
    // Bruchsteine (gross/mittel), teils auf der Halde, teils am Wandfuss und
    // etwas in den Friedhof gestreut, damit die Halde bei 1:00 lesbar ist.
    const pileCenter = e.edge + e.dir * ((e.gate ? 1.05 : 1.0) + h(1) * 0.18);
    const pileCross = insideSign * (0.68 + h(2) * 0.16);
    rubble.push({
      model: "geroell-steine",
      center: pileCenter,
      cross: pileCross,
      heightM: 0.68 + h(3) * 0.18,
      yaw: h(4) * Math.PI * 2,
      tiltX: (h(5) - 0.5) * 0.12,
      tiltZ: (h(6) - 0.5) * 0.12,
      y: 0,
      sink: 0.05,
    });
    for (let i = 0; i < 3; i++) {
      const hg = (j: number): number => hash01(endIdx * 7919 + 101 + i * 53 + j, sideSeed, 2003 + j * 17);
      const onPile = i === 0;
      const center = onPile
        ? pileCenter + e.dir * (hg(1) - 0.5) * 0.4
        : e.edge + e.dir * ((e.gate ? 0.72 : 0.78) + hg(1) * 1.5);
      const cross = onPile ? pileCross + insideSign * (hg(2) - 0.5) * 0.18 : insideSign * (0.5 + hg(2) * 0.85);
      rubble.push({
        model: "stein-gross",
        center,
        cross,
        heightM: 0.3 + hg(3) * 0.22,
        yaw: hg(4) * Math.PI * 2,
        tiltX: (hg(5) - 0.5) * 0.5,
        tiltZ: (hg(6) - 0.5) * 0.5,
        y: onPile ? 0.26 + hg(7) * 0.14 : 0,
        sink: onPile ? 0.02 : 0.04 + hg(7) * 0.08,
      });
    }
    for (let i = 0; i < 4; i++) {
      const hm = (j: number): number => hash01(endIdx * 7919 + 307 + i * 61 + j, sideSeed, 2333 + j * 23);
      const onPile = i === 0;
      const center = onPile
        ? pileCenter + e.dir * (hm(1) - 0.5) * 0.5
        : e.edge + e.dir * ((e.gate ? 0.58 : 0.64) + hm(1) * 1.8);
      const cross = onPile ? pileCross + insideSign * (hm(2) - 0.5) * 0.22 : insideSign * (0.35 + hm(2) * 0.9);
      rubble.push({
        model: "stein-mittel",
        center,
        cross,
        heightM: 0.15 + hm(3) * 0.11,
        yaw: hm(4) * Math.PI * 2,
        tiltX: (hm(5) - 0.5) * 0.6,
        tiltZ: (hm(6) - 0.5) * 0.6,
        y: onPile ? 0.4 + hm(7) * 0.16 : 0,
        sink: onPile ? 0.02 : 0.02 + hm(7) * 0.04,
      });
    }
    endIdx++;
  }

  return { rows, rowPitch, pieces, capstones, piers, rubble };
}
