/**
 * Vertrag der R3-Gras-Optik (Lane m11-render3d-gras-optik-r3, Karte #35435).
 *
 * Die fuenf Must-fix-Punkte des art-director aus
 * `docs/lanes/m11-render3d-gras-optik-r2.md` (Z. 264-269) werden hier an der
 * ECHTEN Textur gepinnt (kein WebGL noetig):
 *
 *  1. Fuss trapezfoermig (unterste Zeile Eckpixel weg, keine Rechteck-Platte)
 *  2. hoher Tussock max. 1-2 Fusszeilen / 2 px
 *  3. Archetyp-KONTUR statt -Skalierung (breit gewoelbt / hoch faserig / rund)
 *  4. Halmspitzen >= 2 px und mit dem Koerper verbunden (keine 1-px-Einzelpixel)
 *  5. Sub-2-px-Tufts gecullt (Textur: kein Halm < 3 Zeilen; Szene: Cull-Regel)
 *
 * Semantik der Bestandstests (`m11-look-gras-cluster`, `m11-gras-optik-r2`,
 * `m11-gras-optik-tonwert`) bleibt unveraendert — hier kommen nur die
 * R3-Formzusagen dazu.
 */
import { describe, expect, it } from "vitest";
import {
  GRASS_FORMS,
  GRASS_MIN_SCREEN_PX,
  GRASS_TEXTURE_PX,
  GRASS_VARIANTS,
  buildGrassTextureData,
  connectGrassTips,
  createGrassField,
  grassTuftScreenHeightPx,
} from "../src/render3d/grass";

const N = GRASS_TEXTURE_PX;
const W = N * GRASS_VARIANTS;
const DATA = buildGrassTextureData(1234);

function occ(tile: number, x: number, y: number): boolean {
  if (x < 0 || x >= N || y < 0 || y >= N) return false;
  return DATA[(y * W + tile * N + x) * 4 + 3] >= 128;
}

/** Belegte Spanne (Breite) einer Texturzeile; y=0 ist die UNTERKANTE. */
function rowSpan(tile: number, y: number): { w: number; lo: number; hi: number } {
  let lo = -1;
  let hi = -1;
  for (let x = 0; x < N; x++) {
    if (!occ(tile, x, y)) continue;
    if (lo < 0) lo = x;
    hi = x;
  }
  return { w: hi >= 0 ? hi - lo + 1 : 0, lo, hi };
}

function occupiedRows(tile: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < N; y++) if (rowSpan(tile, y).w > 0) out.push(y);
  return out;
}

/** Silhouetten-Box der Variante in Texeln (Breite/Hoehe). */
function bounds(tile: number): { width: number; height: number; aspect: number } {
  const rows = occupiedRows(tile);
  let lo = N;
  let hi = -1;
  for (const y of rows) {
    const s = rowSpan(tile, y);
    lo = Math.min(lo, s.lo);
    hi = Math.max(hi, s.hi);
  }
  const width = hi >= 0 ? hi - lo + 1 : 0;
  const height = rows.length ? rows[rows.length - 1] - rows[0] + 1 : 0;
  return { width, height, aspect: height > 0 ? width / height : 0 };
}

/**
 * Dieselbe Definition wie die Probe-Metrik `single_px_spikes`: belegtes Pixel
 * ohne belegtes Pixel darueber (y+1) und mit hoechstens einem belegten
 * 4-Nachbarn = 1-px-Einzelspitze ohne Koerperbindung.
 */
function spikes(tile: number): number {
  let n = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (!occ(tile, x, y) || occ(tile, x, y + 1)) continue;
      const nb = (occ(tile, x - 1, y) ? 1 : 0) + (occ(tile, x + 1, y) ? 1 : 0)
        + (occ(tile, x, y - 1) ? 1 : 0) + (occ(tile, x, y + 1) ? 1 : 0);
      if (nb <= 1) n++;
    }
  }
  return n;
}

describe("Must-fix 1: Fuss-Trapez (keine Rechteck-Platte)", () => {
  it("jede Variante ist in der untersten Zeile SCHMALER als eine Zeile darueber", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const bottom = rowSpan(v, 0);
      const above = rowSpan(v, 1);
      expect(bottom.w).toBeGreaterThanOrEqual(1);
      expect(above.w).toBeGreaterThan(0);
      expect(bottom.w).toBeLessThan(above.w);
    }
  });

  it("Fuss liegt zentriert unter dem Faecher (kein Ueberstand nach einer Seite)", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const bottom = rowSpan(v, 0);
      const above = rowSpan(v, 1);
      expect(bottom.lo).toBeGreaterThanOrEqual(above.lo);
      expect(bottom.hi).toBeLessThanOrEqual(above.hi);
    }
  });
});

describe("Must-fix 2: hoher Tussock — Fuss max. 1-2 Zeilen / 2 px", () => {
  it("Formtabelle: hoher Tussock (Var. 1) haelt 2 px / 2 Zeilen, mittlerer Tussock (Var. 3) max. 2 Zeilen", () => {
    expect(GRASS_FORMS[1].footW).toBeLessThanOrEqual(2);
    for (const v of [1, 3]) {
      expect(GRASS_FORMS[v].footRows).toBeGreaterThanOrEqual(1);
      expect(GRASS_FORMS[v].footRows).toBeLessThanOrEqual(2);
    }
    // Pixel-Beleg: die Fusszeile ueber der untersten ist beim hohen Tussock max. 2 px.
    expect(rowSpan(1, 1).w).toBeLessThanOrEqual(2);
    expect(rowSpan(3, 1).w).toBeLessThanOrEqual(3);
  });

  it("kein Fuss ist breiter als 1/3 der Kachel und keiner hoeher als 2 Zeilen", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      expect(GRASS_FORMS[v].footW).toBeLessThanOrEqual(Math.floor(N / 3) + 1);
      expect(GRASS_FORMS[v].footRows).toBeLessThanOrEqual(2);
    }
  });
});

describe("Must-fix 3: Archetyp-KONTUR (breit gewoelbt / hoch faserig / rund)", () => {
  it("breit = waagerecht/gewoelbt: deutlich breiter als hoch, flache breite Spitzenzeile", () => {
    const b0 = bounds(0);
    expect(b0.aspect).toBeGreaterThanOrEqual(1.3);
    expect(b0.height).toBeLessThanOrEqual(9);
    // Die Randfaeden kippen oben waagerecht um -> die oberste Zeile ist breit.
    expect(rowSpan(0, b0.height - 1).w).toBeGreaterThanOrEqual(3);
  });

  it("hoch = schmal/faserig: deutlich hoeher als breit", () => {
    const b1 = bounds(1);
    expect(b1.aspect).toBeLessThanOrEqual(0.6);
    expect(b1.height).toBeGreaterThanOrEqual(12);
    expect(b1.width).toBeLessThanOrEqual(7);
  });

  it("mittel = rund: mittlere Kuppel, Raender niedriger (Var. 2 und 3)", () => {
    for (const v of [2, 3]) {
      const b = bounds(v);
      expect(b.aspect).toBeGreaterThanOrEqual(0.7);
      expect(b.aspect).toBeLessThanOrEqual(1.1);
      expect(b.height).toBeGreaterThanOrEqual(10);
      // Kuppel: die mittlere Spalte ist hoeher als die aeusserste belegte.
      const cols = occupiedRows(v);
      const lo = rowSpan(v, 0).lo;
      const hi = rowSpan(v, 0).hi;
      const mid = Math.round((lo + hi) / 2);
      const heightAt = (x: number): number => {
        let top = -1;
        for (let y = 0; y < N; y++) if (occ(v, x, y)) top = y;
        return top;
      };
      expect(cols.length).toBeGreaterThan(0);
      // Kein Sattel: die Mitte ist nie niedriger als die Raender.
      expect(heightAt(mid)).toBeGreaterThanOrEqual(heightAt(lo));
      expect(heightAt(mid)).toBeGreaterThanOrEqual(heightAt(hi));
      expect(heightAt(mid)).toBeGreaterThanOrEqual(11);
    }
  });

  it("die drei Familien unterscheiden sich in der KONTUR, nicht nur in der Groesse", () => {
    const a = bounds(0).aspect;
    const b = bounds(1).aspect;
    const c = bounds(2).aspect;
    expect(Math.abs(a - b)).toBeGreaterThanOrEqual(0.15);
    expect(Math.abs(a - c)).toBeGreaterThanOrEqual(0.15);
    expect(Math.abs(b - c)).toBeGreaterThanOrEqual(0.15);
  });
});

describe("Must-fix 4: Halmspitzen >= 2 px und mit dem Koerper verbunden", () => {
  it("keine 1-px-Einzelspitze in irgendeiner der 8 Varianten", () => {
    // Vertrag angehoben (Lane m11-render3d-gras-fernband-varianten-8, #36490):
    // vorher waren nur die 4 R4-Varianten geprueft, jetzt alle GRASS_VARIANTS.
    const total = Array.from({ length: GRASS_VARIANTS }, (_, v) => spikes(v))
      .reduce((acc, n) => acc + n, 0);
    expect(total).toBe(0);
  });

  it("jede Zeile oberhalb des Fusses besteht aus Spannen >= 2 px", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const footRows = GRASS_FORMS[v].footRows;
      for (const y of occupiedRows(v)) {
        if (y <= footRows) continue;
        // jede zusammenhaengende Spanne einer Zeile ist mindestens 2 px breit
        let run = 0;
        for (let x = 0; x <= N; x++) {
          if (x < N && occ(v, x, y)) {
            run++;
            continue;
          }
          if (run > 0) expect(run).toBeGreaterThanOrEqual(2);
          run = 0;
        }
      }
    }
  });

  it("connectGrassTips() ist idempotent (Textur ist schon gebunden)", () => {
    const copy = new Uint8Array(DATA);
    expect(connectGrassTips(copy)).toBe(0);
    expect([...copy]).toEqual([...DATA]);
  });
});

describe("Must-fix 5: Sub-2-px-Cull", () => {
  it("Schwelle ist 2 px und der Cull ist monoton in der Distanz", () => {
    expect(GRASS_MIN_SCREEN_PX).toBe(2);
    const near = grassTuftScreenHeightPx(0.53, 10);
    const mid = grassTuftScreenHeightPx(0.53, 30);
    const far = grassTuftScreenHeightPx(0.53, 120);
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    // In der Spielpose (Sichtradius 30 m) greift der Cull nicht …
    expect(mid).toBeGreaterThanOrEqual(GRASS_MIN_SCREEN_PX);
    // … bei Zoom-out/Fernpose schneidet er die Sub-2-px-Koerner weg.
    expect(far).toBeLessThan(GRASS_MIN_SCREEN_PX);
  });

  it("jeder Halm in der Textur hat mindestens 3 Zeilen ueber dem Fuss", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const f = GRASS_FORMS[v];
      expect(f.hMin - f.footRows).toBeGreaterThanOrEqual(3);
    }
  });
});

/**
 * K1/K2 der Lane m11-render3d-gras-fernband-varianten-8 (#36489/#36490):
 * 4 -> 8 Varianten. Neue Gates: alle 8 Formen sind eigene Silhouetten
 * (Form-Signatur + Pixel-Maske), keine ist eine 2x-Kopie, und die Zuteilung
 * im Feld ist deterministisch gleichverteilt (0..7).
 */
describe("Fernband-Lane: 8 eigene Varianten, gleichverteilt", () => {
  it("GRASS_VARIANTS ist 8 und der Atlas hat 8 Spalten", () => {
    expect(GRASS_VARIANTS).toBe(8);
    expect(DATA.length).toBe(N * GRASS_VARIANTS * N * 4);
  });

  it("keine 2x-Kopie: Form-Signatur (Halmanzahl, Spitzen, Wurzeln, Fuss) je Variante eindeutig", () => {
    const sig = GRASS_FORMS.map((f) =>
      `${f.footW}|${f.footRows}|${f.crown.length}|` +
      f.crown.map((b) => `${b.root}>${b.tip}@${b.top}`).join(";"));
    expect(new Set(sig).size).toBe(GRASS_VARIANTS);
  });

  it("paarweise Pixel-Differenz > 0 (jede Variante ist eine eigene Silhouette)", () => {
    const mask = (tile: number): number[] => {
      const out: number[] = [];
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) out.push(occ(tile, x, y) ? 1 : 0);
      }
      return out;
    };
    const masks = GRASS_FORMS.map((_, v) => mask(v));
    for (let a = 0; a < GRASS_VARIANTS; a++) {
      for (let b = a + 1; b < GRASS_VARIANTS; b++) {
        let diff = 0;
        for (let k = 0; k < masks[a].length; k++) if (masks[a][k] !== masks[b][k]) diff++;
        // > 0 ist das Gate; >= 6 px haelt "eigene Silhouette" statt 1-px-Zufall.
        expect(diff, `Varianten ${a}/${b} zu aehnlich`).toBeGreaterThanOrEqual(6);
      }
    }
  });

  it("jede der 8 Formen: 2-4 Halme, Fuss <= 6 px, hMin >= Fuss+3, hMax <= 13", () => {
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const f = GRASS_FORMS[v];
      expect(f.crown.length).toBeGreaterThanOrEqual(2);
      expect(f.crown.length).toBeLessThanOrEqual(4);
      expect(f.footW).toBeLessThanOrEqual(6);
      expect(f.hMax).toBeGreaterThanOrEqual(5);
      expect(f.hMax).toBeLessThanOrEqual(13);
      expect(f.hMin).toBeGreaterThanOrEqual(f.footRows + 3);
      // Fuss-Trapez gilt fuer ALLE 8 (nicht nur die 4 R4-Varianten).
      expect(rowSpan(v, 0).w).toBeLessThan(rowSpan(v, 1).w);
    }
  });

  it("Feld-Zuteilung deterministisch und gleichverteilt 0..7 (±30 % um 1/8)", () => {
    const field = createGrassField({ clearing: { x: 48, z: 48 }, seed: 1234 });
    field.update({ x: 48, z: 48 }, 0.5, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
    const attr = field.mesh.geometry.getAttribute("aVariant") as { array: Float32Array };
    const hist = new Array<number>(GRASS_VARIANTS).fill(0);
    for (let i = 0; i < field.count; i++) hist[Math.round(attr.array[i])]++;
    const expectShare = 1 / GRASS_VARIANTS;
    for (let v = 0; v < GRASS_VARIANTS; v++) {
      const share = hist[v] / field.count;
      expect(share, `Variante ${v}: ${share}`).toBeGreaterThan(expectShare * 0.7);
      expect(share, `Variante ${v}: ${share}`).toBeLessThan(expectShare * 1.3);
    }
    // Zweiter Aufbau, gleicher Seed -> identische Zuteilung.
    const again = createGrassField({ clearing: { x: 48, z: 48 }, seed: 1234 });
    again.update({ x: 48, z: 48 }, 0.5, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
    const attr2 = again.mesh.geometry.getAttribute("aVariant") as { array: Float32Array };
    expect([...attr2.array.slice(0, again.count)]).toEqual([...attr.array.slice(0, field.count)]);
  });
});
