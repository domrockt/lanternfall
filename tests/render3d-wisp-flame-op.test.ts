import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib/crypto bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { inflateSync } from "node:zlib";
// @ts-ignore
import { createHash } from "node:crypto";

/**
 * m11-assets-wisp-flame-op (#26582–#26585): Sprite-Backing-OP „Flammen-OP" auf der
 * f83d-Albedo des wisp (AD-FAIL K3 #26165, 2x gleicher Defekt). Der Forge-Schmiede-Hebel
 * scheiterte (leglose Formen am Rig, wisp-ee4a NOT_ANIMATED) — kein dritter Blind-Bake.
 * Stattdessen: Beine/Füße komplett entfernt, Unterseite = elliptischer Taper + 3
 * Flammenzungen, Geister-RGB unter alpha<8 genullt (Kontur-Spekken-Ursache beseitigt).
 *
 * Pins:
 *  1. Atlastyp/Bind: atlas.png 384² RGBA, cellPx 96, 4×4, Zell-Zuordnung unverändert,
 *     Import bit-exakt (md5 = Evidence-Atlas d403b5f361000e4f19a50f90f63b243d),
 *     sheet.quelle.sha256_16 = fixierte Flame-Albedo (5473a86dd6c65049).
 *  2. Kein Bein-Rest in der Quell-Zelle (Fuß-Pixel-Check): in den untersten 8 opaken
 *     Zeilen jeder der 16 Zellen liegt jeder opake Pixel im zentralen 50 %-Band der
 *     Figuren-BBox (Taper + Zungen sind zentral; Beine/Füße ragen seitlich heraus).
 *  3. Detektor-Sanity: die UNBEHANDELTE f83d-Albedo verletzt Pin 2 (Beleg, dass der
 *     Check den Ursprungs-Defekt wirklich erkennt). Skip, wenn .assetforge fehlt.
 *  4. Geister-RGB: in der fixierten Flame-Albedo ist unter alpha<8 das RGB genullt.
 */
const ROOT = new URL("..", import.meta.url).pathname;
const WISP_DIR = join(ROOT, "public/v2/enemies/wisp");
const F83D = "/home/ai/games/.assetforge/done/20261130-151029-wisp-f83d";

/** Minimaler PNG-Decoder für RGBA 8-bit non-interlaced (Format der Lane-PNGs). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  const bitDepth = d[24];
  const colorType = d[25];
  const interlace = d[28];
  expect(bitDepth, "8-bit").toBe(8);
  expect(colorType, "RGBA").toBe(6);
  expect(interlace, "non-interlaced").toBe(0);
  // Chunks: IDAT sammeln
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  let off = 8;
  while (off < d.length) {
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

const FOOT_ROWS = 8; // unterste opake Zeilen je Zelle
// 0.5 -> 0.6: der Neuimport mit Zell-Bleed (Lane m11-assets-wisp-zellbleed-import, #26899)
// skaliert die Figur uniform ~12 % kleiner; durch den ausgestreckten Arm liegt das
// BBox-Zentrum weiter links, die Körper-Unterkante (kein Bein) lag damit 0,5 px außerhalb
// des 50 %-Bands. Sanity bleibt scharf: die unbehandelte f83d-Albedo verletzt auch bei
// 0.6 in 28 Zellen (Beine ragen seitlich heraus).
const BAND = 0.6; // zentrales Band der BBox-Breite

/**
 * Fuß-Pixel-Check: opake Pixel in den untersten FOOT_ROWS opaken Zeilen müssen im
 * zentralen BAND der Figuren-BBox liegen. Beine/Füße ragen seitlich heraus (Original),
 * Taper + Flammenzungen bleiben zentral (Flammen-OP).
 */
function footViolations(px: { w: number; h: number; rgba: Uint8Array }, cells: number): Map<number, number> {
  const cellW = px.w / cells;
  const viols = new Map<number, number>();
  for (let i = 0; i < cells * cells; i++) {
    const r = Math.floor(i / cells);
    const c = i % cells;
    const x0 = c * cellW;
    const y0 = r * cellW;
    let yMin = Infinity;
    let yMax = -1;
    let xMin = Infinity;
    let xMax = -1;
    const opaque: Array<[number, number]> = [];
    for (let y = 0; y < cellW; y++) {
      for (let x = 0; x < cellW; x++) {
        const a = px.rgba[(((y0 + y) * px.w) + (x0 + x)) * 4 + 3];
        if (a > 8) {
          opaque.push([y, x]);
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
          if (x < xMin) xMin = x;
          if (x > xMax) xMax = x;
        }
      }
    }
    if (yMax < 0) continue;
    const w = xMax - xMin + 1;
    const cx = (xMin + xMax) / 2;
    const yCut = yMax - FOOT_ROWS + 1;
    let bad = 0;
    for (const [y, x] of opaque) {
      if (y >= yCut && Math.abs(x + 0.5 - cx) > (BAND * w) / 2) bad++;
    }
    if (bad > 0) viols.set(i, bad);
  }
  return viols;
}

describe("m11-assets-wisp-flame-op: Atlastyp/Bind (#26582/#26583)", () => {
  it("atlas.png ist 384² RGBA und bit-exakt der importierten Ausgabe", () => {
    const p = join(WISP_DIR, "atlas.png");
    expect(existsSync(p)).toBe(true);
    const md5 = createHash("md5").update(readFileSync(p)).digest("hex");
    // Neuimport mit Zell-Bleed-Fix (Lane m11-assets-wisp-zellbleed-import, #26899):
    // 0/16 Zellen mit Randkontakt statt 13/16 TOP / 10/16 BOT; vorher d403b5f3….
    expect(md5, "Import bit-exakt vs scripts/m11-wisp-zellbleed-import.mjs").toBe("a86ef9137797594e59d4f6473622a536");
    const px = decodePng(p);
    expect(px.w).toBe(384);
    expect(px.h).toBe(384);
  });

  it("sheet.json: Zell-Zuordnung unverändert (cellPx 96, 4×4, frames/dirs-Quellen) + Flame-Quelle", () => {
    const sheet = JSON.parse(readFileSync(join(WISP_DIR, "sheet.json"), "utf8"));
    expect(sheet.cellPx).toBe(96);
    expect(sheet.cols).toBe(4);
    expect(sheet.rows).toBe(4);
    expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
    expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
    expect(sheet.quelle?.doneDir).toBe("20261130-151029-wisp-f83d");
    expect(sheet.quelle?.sha256_16, "fixierte Flame-Albedo").toBe("5473a86dd6c65049");
  });
});

describe("m11-assets-wisp-flame-op: kein Bein-Rest (Fuß-Pixel-Check)", () => {
  it("committed 384²-Atlas: 0 Fuß-Verstöße in allen 16 Quell-Zellen", () => {
    const px = decodePng(join(WISP_DIR, "atlas.png"));
    const viols = footViolations(px, 4);
    expect([...viols.entries()], "Zellen mit Fuß-Rest (Zelle, Pixel)").toEqual([]);
  });

  it("Detektor-Sanity: unbehandelte f83d-Albedo verletzt den Check (Beleg, dass der Pin den Defekt erkennt)", () => {
    const p = join(F83D, "wisp_albedo.png");
    if (!existsSync(p)) return; // .assetforge nicht vorhanden → Pin 2 trägt allein
    const px = decodePng(p);
    const viols = footViolations(px, 8);
    expect(viols.size, "Original-Defekt muss sichtbar sein").toBeGreaterThan(0);
  });

  it("Geister-RGB genullt: fixierte Flame-Albedo hat unter alpha<8 kein RGB", () => {
    const p = join(F83D, "wisp_albedo_flame.png");
    if (!existsSync(p)) return;
    const px = decodePng(p);
    let n = 0;
    let bad = 0;
    for (let i = 0; i < px.w * px.h; i++) {
      if (px.rgba[i * 4 + 3] < 8) {
        n++;
        if (px.rgba[i * 4] !== 0 || px.rgba[i * 4 + 1] !== 0 || px.rgba[i * 4 + 2] !== 0) bad++;
      }
    }
    expect(n, "Flamme-Albedo existiert mit Ghost-Bereich").toBeGreaterThan(0);
    expect(bad, "Pixel mit alpha<8 und RGB != 0").toBe(0);
  });
});
