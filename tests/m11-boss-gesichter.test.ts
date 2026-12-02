/**
 * tests/m11-boss-gesichter.test.ts — Lane m11-assets-boss-gesichter (K2).
 *
 * Vertrag für die zwei reparierten Boss-Atlanten (Gesicht + Augen):
 *
 *  1. Zellraster aus `boss.json` unverändert (cellPx 128, 8×8, framesPerDir 8,
 *     Atlas 1024²) — die Atlas-Bindung des Renderers bleibt gültig.
 *  2. Die Atlanten sind bytegleich zum gebackenen Stand (sha256) — der Bake aus
 *     `scripts/m11-boss-gesichter-bake.mjs` ist reproduzierbar, keine Handarbeit.
 *  3. Nur Palettenfarben (src/palette.ts) auf opaken Pixeln.
 *  4. Silhouette je Richtung unverändert: opake Pixelzahl UND BBox exakt wie K0
 *     (Gate „±2 %“ ist damit deutlich schärfer als gefordert).
 *  5. Augenstempel: je Gesichts-Richtung ein 4×3-px-Stempel (Profil 3×3) mit
 *   - mindestens einem warmen Pixel mit Luma ≥ 240 (Glutkern, Gate des
 *     Boss-Kopf-Briefings: Peak ≥ 240),
 *   - mindestens 3 dunklen Fassungspixeln (Luma < 95) → Auge liest als Auge,
 *   - vollständig innerhalb der Gesichtsbox.
 *  6. Gesichtsfläche zeigt mindestens 3 Paletten-Wertstufen (Fläche, kein Block).
 *  7. Fremde Assets bytegleich: alle anderen `public/v2/bosses/**`-Atlanten und
 *     `public/v2/enemies/atlas-combined.*`.
 *  8. Die Rezepte tragen die Augen-Spezifikation (`_face-note`) als
 *     reproduzierbare Quelle des Fixes.
 *
 * Läuft ohne WebGL/Renderer: PNG-Bytes + zlib-Decode (Muster der bestehenden
 * Atlas-Tests `tests/render3d-fx-atlas-pixel.test.ts`).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { createHash } from "node:crypto";
// @ts-ignore — Node-Typen (s. o.)
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { inflateSync } from "node:zlib";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";

import { PAL } from "../src/palette";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LUM = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
/** Glut-/Warmton-Test des Glow-Pfads (src/render3d/bosses.ts: warme Glut ist r > b). */
const WARM = (r: number, g: number, b: number) => r - b >= 18 && r >= g;

const EYE_PEAK_MIN = 240;
const EYE_RING_DARK = 95;
const EYE_RING_MIN = 3;

interface BossPin {
  id: string;
  dir: string;
  /** Vollständiger sha256 des Atlas (Stand des Bakes, K1). */
  sha256: string;
  /** Gesichts-Richtungen mit Augenstempel: [view, faceBox, augen]. */
  faces: Readonly<
    Record<number, { view: "front" | "threequarter" | "profile"; face: readonly [number, number, number, number]; eyes: ReadonlyArray<readonly [number, number]> }>
  >;
  /** Opake Pixelzahl + BBox je Richtung (K0 = K1, Silhouette unverändert). */
  silhouette: Readonly<Record<number, { px: number; bbox: readonly [number, number, number, number] }>>;
  /** sha256 der unveränderten Rückansichts-Zeilen (1024×128 px, K0-Original). */
  backRows: Readonly<Record<number, string>>;
}

const PALe: BossPin = {
  id: "pale_shepherd",
  dir: "public/v2/bosses/pale_shepherd",
  sha256: "a8a9199bf96cbd90cf77457132243617b3137efb1fe5c7ccaf8b1321adbd0804",
  faces: {
    0: { view: "front", face: [48, 33, 75, 53], eyes: [[52, 40], [68, 40]] },
    1: { view: "threequarter", face: [56, 32, 80, 50], eyes: [[60, 39], [67, 40]] },
    2: { view: "profile", face: [64, 30, 84, 50], eyes: [[73, 35]] },
    6: { view: "profile", face: [40, 28, 60, 48], eyes: [[48, 37]] },
    7: { view: "threequarter", face: [38, 32, 62, 52], eyes: [[48, 41], [57, 41]] },
  },
  silhouette: {
    0: { px: 4715, bbox: [20, 5, 96, 125] },
    1: { px: 4475, bbox: [14, 7, 101, 127] },
    2: { px: 4034, bbox: [35, 10, 91, 121] },
    3: { px: 3926, bbox: [36, 11, 94, 116] },
    4: { px: 4474, bbox: [32, 9, 108, 122] },
    5: { px: 4377, bbox: [27, 9, 114, 122] },
    6: { px: 3939, bbox: [37, 8, 93, 119] },
    7: { px: 4054, bbox: [34, 6, 93, 116] },
  },
  backRows: {
    3: "e7ecbc9c81433544190503cf7c96efeaeb731248c1e4f434fa406d017ca2cc81",
    4: "203eaeb66fa64e5c12ec2b9bb9ec7acd587acd8c89dda139b846a823590623eb",
    5: "b39c450b23228075372ba92b2185400de32b30f1659134712d0dd17818573b78",
  },
};

const COVEN: BossPin = {
  id: "coven_priesterin",
  dir: "public/v2/bosses/coven/coven_priesterin",
  sha256: "ed9be32fd4e5c7be6b1d13bea0c56a2bbb53179def08b5f18f346d869021e9d6",
  faces: {
    0: { view: "front", face: [46, 25, 82, 49], eyes: [[57, 38], [73, 38]] },
    1: { view: "threequarter", face: [42, 26, 74, 50], eyes: [[50, 40], [65, 39]] },
    2: { view: "profile", face: [60, 28, 84, 48], eyes: [[72, 38]] },
    6: { view: "profile", face: [44, 30, 68, 50], eyes: [[52, 40]] },
    7: { view: "threequarter", face: [44, 28, 72, 50], eyes: [[52, 37], [64, 40]] },
  },
  silhouette: {
    0: { px: 4920, bbox: [18, 1, 109, 120] },
    1: { px: 4613, bbox: [12, 4, 109, 122] },
    2: { px: 4118, bbox: [31, 11, 109, 120] },
    3: { px: 4075, bbox: [33, 14, 109, 116] },
    4: { px: 4560, bbox: [26, 15, 110, 123] },
    5: { px: 4156, bbox: [28, 15, 116, 126] },
    6: { px: 3979, bbox: [43, 11, 109, 121] },
    7: { px: 4381, bbox: [41, 4, 109, 114] },
  },
  backRows: {
    3: "d09705ba1a7db05a50a9abe7f32c537f855bfab0870909bda168d1879bb11048",
    4: "aeddd330769c96ad8232470516066c6534aef1e80dd7804901f1594b6eb14d88",
    5: "07c1f2710d81ff74c78b1735794b61b36d04facf3f8ceffae25236f59534dfb7",
  },
};

const BOSSES = [PALe, COVEN];
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** Fremde Boss-Dateien, die bytegleich bleiben müssen (K0-Hashes). */
const FREMDE_ATLANTEN: ReadonlyArray<[string, string]> = [
  ["public/v2/bosses/bell_golem/atlas.png", "9d78b3203054259a9f915b4b4b898834334c6d3019b0a796e3e3d1c4c2de0bc9"],
  ["public/v2/bosses/bone_lord/atlas.png", "6d2b3115c0300a4ff67cf875ffa357ebb907d7efe704ff49f9086b688cf91c35"],
  ["public/v2/bosses/hollow_king/atlas.png", "7effd598a9b356fa50005c80d54bec4f33d61f2bccc6c0a64cd89c40bd7efeff"],
  // 2026-12-02: moor_queen ist ausgetauscht (Lane m11-assets-moor-queen-bruecke K2: forge-Atlas
  // 8×8×128 statt v1-Brücke) — Hash-Pin auf den neuen Atlas gezogen, übrige 8 Hashes unverändert.
  ["public/v2/bosses/moor_queen/atlas.png", "0e7f21a075d5104efcb6f6fe242e336ece444fd9e487198f677baccf5984738f"],
  ["public/v2/bosses/coven/atlas.png", "1d6fe980d2661730cb9cc262c38a647b24a6c47611c5558c5126cf1bb9abff89"],
  ["public/v2/bosses/coven/coven_akolyth1/atlas.png", "dd2890b05bd8efca6b38e9c1fc4a61290ee0d4bf5efa5b1dccc0ec908dd1535e"],
  ["public/v2/bosses/coven/coven_akolyth2/atlas.png", "36212d12f871d2cd57537533010430a95ec97bf0a94ccdd52fa4ea48482ca27a"],
  ["public/v2/enemies/atlas-combined.json", "bb60baa7c28188387d6a30baa254812fac72656c09425c3cfed415b13658d34b"],
  ["public/v2/enemies/atlas-combined.ktx2", "edbe383775e18db8c2fdeab29ed6d9d151cbeafac6ed0c9d39db224802c16f84"],
];

const CELL = 128;

/** Minimaler PNG-Decoder für RGBA8 non-interlaced (Format der Boss-Atlanten). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path) as any;
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  expect(d[24], "8-bit").toBe(8);
  expect(d[25], "RGBA").toBe(6);
  expect(d[28], "non-interlaced").toBe(0);
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  for (let off = 8; off < d.length; ) {
    const len = d.readUInt32BE(off);
    const type = d.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(d.subarray(off + 8, off + 8 + len));
      idatLen += len;
    }
    off += 12 + len;
  }
  const packed = new Uint8Array(idatLen);
  let po = 0;
  for (const ch of idat) {
    packed.set(ch, po);
    po += ch.length;
  }
  const raw = inflateSync(packed) as unknown as Uint8Array;
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[x] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

const sha256 = (path: string): string => createHash("sha256").update(readFileSync(path) as any).digest("hex");

const at = (img: { w: number; rgba: Uint8Array }, x: number, y: number) => {
  const i = (y * img.w + x) * 4;
  return [img.rgba[i], img.rgba[i + 1], img.rgba[i + 2], img.rgba[i + 3]] as const;
};
const opaque = (img: { w: number; rgba: Uint8Array }, x: number, y: number) => at(img, x, y)[3] > 127;

const PAL_SET = new Set<number>(PAL as unknown as number[]);

describe("m11-boss-gesichter — Gesicht/Augen der zwei Boss-Atlanten", () => {
  for (const boss of BOSSES) {
    describe(`${boss.id}`, () => {
      const dirAbs = `${ROOT}${boss.dir}`;
      const manifest = JSON.parse(readFileSync(`${dirAbs}/boss.json`, "utf8") as string);
      const img = decodePng(`${dirAbs}/atlas.png`);

      it("Manifest-Zellraster unverändert (128 px, 8×8, 8 Frames/Richtung, Atlas 1024²)", () => {
        expect(manifest.cellPx).toBe(CELL);
        expect(manifest.cols).toBe(8);
        expect(manifest.rows).toBe(8);
        expect(manifest.framesPerDir).toBe(8);
        expect(img.w).toBe(1024);
        expect(img.h).toBe(1024);
      });

      it("Atlas ist bytegleich zum reproduzierbar gebackenen Stand (sha256)", () => {
        expect(sha256(`${dirAbs}/atlas.png`)).toBe(boss.sha256);
      });

      it("nur Palettenfarben auf opaken Pixeln", () => {
        const fremd = new Set<number>();
        for (let y = 0; y < img.h; y++) {
          for (let x = 0; x < img.w; x++) {
            const [r, g, b, a] = at(img, x, y);
            if (a <= 127) continue;
            const c = (r << 16) | (g << 8) | b;
            if (!PAL_SET.has(c)) fremd.add(c);
          }
        }
        expect([...fremd].map((c) => c.toString(16).padStart(6, "0"))).toEqual([]);
      });

      it("Silhouette je Richtung exakt wie K0 (opake px + BBox)", () => {
        for (const d of DIRS) {
          let px = 0;
          let x0 = Number.POSITIVE_INFINITY;
          let y0 = Number.POSITIVE_INFINITY;
          let x1 = -1;
          let y1 = -1;
          for (let y = 0; y < CELL; y++) {
            for (let x = 0; x < CELL; x++) {
              if (!opaque(img, x, d * CELL + y)) continue;
              px++;
              x0 = Math.min(x0, x);
              y0 = Math.min(y0, y);
              x1 = Math.max(x1, x);
              y1 = Math.max(y1, y);
            }
          }
          expect({ dir: d, px, bbox: [x0, y0, x1, y1] }).toEqual({ dir: d, ...boss.silhouette[d] });
        }
      });

      it("Augen lesen in 5/5 Gesichts-Richtungen: Peak ≥ 240, dunkle Fassung, im Gesicht", () => {
        const bericht: Record<string, unknown>[] = [];
        for (const [dirKey, spec] of Object.entries(boss.faces)) {
          const d = Number(dirKey);
          const [fx0, fy0, fx1, fy1] = spec.face;
          const breit = spec.view === "profile" ? 3 : 4;
          for (const [cx, cy] of spec.eyes) {
            const bx = cx - (breit === 3 ? 1 : 2);
            const by = cy - 1;
            expect({ dir: d, ecke: [bx, by, bx + breit - 1, by + 2], imGesicht: bx >= fx0 && by >= fy0 && bx + breit - 1 <= fx1 && by + 2 <= fy1 }).toMatchObject({
              imGesicht: true,
            });
            let peak = 0;
            let ring = 0;
            let opak = 0;
            for (let y = by; y <= by + 2; y++) {
              for (let x = bx; x <= bx + breit - 1; x++) {
                if (!opaque(img, x, d * CELL + y)) continue;
                opak++;
                const [r, g, b] = at(img, x, d * CELL + y);
                const l = LUM(r, g, b);
                if (WARM(r, g, b) && l > peak) peak = l;
                if (l < EYE_RING_DARK) ring++;
              }
            }
            bericht.push({ dir: d, auge: [cx, cy], peak: Math.round(peak), ring, opak });
            expect(peak, `d${d} Auge ${cx}/${cy} Glutkern >= ${EYE_PEAK_MIN}`).toBeGreaterThanOrEqual(EYE_PEAK_MIN);
            expect(ring, `d${d} Auge ${cx}/${cy} dunkle Fassung`).toBeGreaterThanOrEqual(EYE_RING_MIN);
            expect(opak, `d${d} Auge ${cx}/${cy} vollständig deckend`).toBe(breit * 3);
          }
        }
        expect(bericht.length).toBe(Object.values(boss.faces).reduce((n, f) => n + f.eyes.length, 0));
      });

      it("Rückansichten (d3/d4/d5) bytegleich zum K0-Original (kein Stempel, kein Speckle)", () => {
        // Der Bake schreibt nur auf Gesichts-Richtungen. Die Rückansichten
        // bleiben Pixel für Pixel wie vorher — gepinnt als sha256 der Zelle
        // (1024×128 = alle 8 Frames der Richtung), aus dem K0-Atlas gerechnet.
        const img2 = decodePng(`${dirAbs}/atlas.png`);
        for (const d of [3, 4, 5]) {
          const h = createHash("sha256");
          for (let y = d * CELL; y < d * CELL + CELL; y++) {
            h.update(img2.rgba.subarray(y * img2.w * 4, (y + 1) * img2.w * 4));
          }
          expect({ dir: d, sha: h.digest("hex") }).toEqual({ dir: d, sha: boss.backRows[d] });
        }
      });

      it("Gesichtsfläche hat mindestens 3 Paletten-Wertstufen", () => {
        for (const spec of Object.values(boss.faces)) {
          const [fx0, fy0, fx1, fy1] = spec.face;
          const d = Number(Object.entries(boss.faces).find(([, s]) => s === spec)![0]);
          const toene = new Set<number>();
          for (let y = fy0; y <= fy1; y++) {
            for (let x = fx0; x <= fx1; x++) {
              if (!opaque(img, x, d * CELL + y)) continue;
              const [r, g, b] = at(img, x, d * CELL + y);
              toene.add((r << 16) | (g << 8) | b);
            }
          }
          expect(toene.size, `d${d} Gesichts-Wertstufen`).toBeGreaterThanOrEqual(3);
        }
      });
    });
  }

  it("fremde Boss-Atlanten und atlas-combined bytegleich (sha256)", () => {
    for (const [rel, sha] of FREMDE_ATLANTEN) {
      expect(sha256(`${ROOT}${rel}`), rel).toBe(sha);
    }
  });

  it("Rezepte tragen die Augen-Spezifikation als reproduzierbare Quelle", () => {
    for (const rel of ["assets/recipes/bosses/pale_shepherd.json", "assets/recipes/bosses/coven_priesterin.json"]) {
      const r = JSON.parse(readFileSync(`${ROOT}${rel}`, "utf8") as string);
      const note = String(r["_face-note"] ?? "");
      expect(note, `${rel} _face-note`).toMatch(/4x3/);
      expect(note, `${rel} Fassung`).toMatch(/emberShadow/);
      expect(note, `${rel} Glutkern`).toMatch(/lanternWhite/);
      expect(note, `${rel} Bake-Werkzeug`).toMatch(/m11-boss-gesichter-bake\.mjs/);
    }
  });
});
