/**
 * Basis-Bodentextur (m11-world-boden-detail K3) — Ersatz für die neutrale
 * Rausch-Textur in src/render3d/terrain.ts (32 Texel/m, strukturlos).
 *
 * Dom 2026-11-29 17:05Z: „Die Bodentextur muss viel detaillierter werden.“
 * Leitfaden §6.1: 128 Texel/m am Boden (Minimum 64). → 512 px je 4 m Kachel
 * = 128 Texel/m, kachelbar, mit:
 *   - Makro-Variation (Nass-/Trocken-Patches, 2 Skalen) gegen Kachel-Wiederholung
 *   - Torfrissen (verzweigte Dunkellinien, K1)
 *   - feinem Korn (2-px-Gruppen, wie v1 — keine Einzelpixel-Flecken)
 *   - spärlichen Glanz-Punkten in Nass-Patches (monden Pfützen-Schimmer, K1)
 *
 * Die Textur bleibt NEUTRAL (r = g = b): die Biom-Farbzone kommt aus den
 * Vertex-Tints des Terrain-Materials (gleiche Architektur wie zuvor) — diese
 * Datei ändert nur STRUKTUR, keine Farben (Palette-Regel unberührt).
 * Deterministisch: gleicher Seed → identische Pixel.
 */

/** Kachelkante in Pixeln. 512 px / 4 m = 128 Texel/m (Leitfaden §6.1). */
export const GROUND_TEX_PX = 512;
/** Weltkante der Kachel in Metern (UV-Skala in terrain.ts bleibt /4). */
export const GROUND_TILE_M = 4;

export interface GroundTextureData {
  size: number;
  /** RGBA, r=g=b (neutral), a = 255. */
  data: Uint8Array;
}

/** 32-Bit-Hash → [0, 1). Kachelbar: Gitterkoordinaten werden modulo genommen. */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wert-Rausch mit Periode P (Kacheln via Modulo), bilinear interpoliert. */
function wrapNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const xa = ((x0 % period) + period) % period;
  const ya = ((y0 % period) + period) % period;
  const a = hash2(xa, ya, seed);
  const b = hash2(x1, ya, seed);
  const c = hash2(xa, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** 2×2-Gruppierung (v1-Konvention: keine Einzelpixel-Flecken). */
function group(v: number, g: number): number {
  return Math.floor(v / g) * g;
}

/**
 * Erzeugt die kachelbare, neutrale Boden-Strukturtextur (128 Texel/m).
 * Luminanzband 0,30–1,00 (wie die alte Textur 0,35–1,00, durch Struktur
 * etwas erweitert) — Tint/Licht machen die Farbe.
 */
export function makeGroundTextureData(seed: number): GroundTextureData {
  const s = GROUND_TEX_PX;
  const data = new Uint8Array(s * s * 4);

  // Riss-Netz: Random-Walks auf dem Kachelraster — Ankerpunkte aus dem Seed,
  // Walks WRAPPEN (Modulo) → nahtlos. Pro Kachel ~18 Risse à ~40–90 px.
  const crackSeeds: { x: number; y: number; dir: number; len: number }[] = [];
  for (let i = 0; i < 18; i++) {
    crackSeeds.push({
      x: hash2(i, 1, seed ^ 0x51a7) * s,
      y: hash2(i, 2, seed ^ 0x51a7) * s,
      dir: hash2(i, 3, seed ^ 0x51a7) * Math.PI * 2,
      len: 40 + hash2(i, 4, seed ^ 0x51a7) * 50,
    });
  }
  const crack = new Float32Array(s * s); // 0 = kein Riss, 1 = Kern
  for (const c of crackSeeds) {
    let x = c.x;
    let y = c.y;
    let dir = c.dir;
    for (let i = 0; i < c.len; i++) {
      dir += (hash2(Math.round(x), Math.round(y), seed ^ 0xbeef) - 0.5) * 0.6;
      x = ((x + Math.cos(dir)) % s + s) % s;
      y = ((y + Math.sin(dir)) % s + s) % s;
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      crack[iy * s + ix] = 1;
      // 1 px Nebenast (Tiefe)
      if (hash2(ix, iy, seed ^ 0x777) < 0.3) {
        const nx = (ix + (hash2(ix, iy, seed ^ 0x778) < 0.5 ? 1 : -1) + s) % s;
        crack[iy * s + nx] = Math.max(crack[iy * s + nx], 0.55);
      }
    }
  }

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // Makro: Nass-/Trocken-Patches in 2 Skalen (Wellenlängen ~128 px = 1 m
      // und ~42.7 px = 1/3 m) — bricht die Kachel-Wiederholung. GANZZAHLIGE
      // Gitterzellen über die Kachel → Nahtlos-Wrap garantiert.
      const wet =
        wrapNoise((x * 4) / s, (y * 4) / s, 4, seed ^ 0x1001) * 0.65 +
        wrapNoise((x * 12) / s, (y * 12) / s, 12, seed ^ 0x1002) * 0.35;
      // Feinkorn: 2-px-Gruppen + mittlere Skala (Torf-Brösel).
      const grain =
        hash2(group(x, 2), group(y, 2), seed ^ 0x2001) * 0.55 +
        hash2(group(x, 5), group(y, 5), seed ^ 0x2002) * 0.45;

      // Basis-Luminanz: VOLLE Spanne nutzen (Makro ±0.30 um 0.62, Korn ±0.20)
      // — die additive Laternenfläche (worldfield, fremder Hebel) wäscht
      // Kontrast im Zentrum weg; nur hohe Amplitude überlebt den Spiel-Look.
      let v = 0.62 + (wet - 0.5) * 0.6 + (grain - 0.5) * 0.4;

      // Nass-Patches: dunkler UND glatter (weniger Korn — Wasser glättet).
      if (wet > 0.62) {
        const k = Math.min(1, (wet - 0.62) / 0.25);
        v = v * (1 - 0.3 * k) - (grain - 0.5) * 0.1 * k;
        // Mond-Schimmer: sehr spärliche helle Punkte in Nass-Patches (K1).
        if (hash2(x, y, seed ^ 0x3001) > 0.9985) v = 1.0;
      }

      // Torfriss: dunkel + hart (0.5/0.75-Faktor).
      const cr = crack[y * s + x];
      if (cr > 0) v *= cr >= 1 ? 0.5 : 0.75;

      const px = Math.round(255 * Math.min(1, Math.max(0.3, v)));
      const o = (y * s + x) * 4;
      data[o] = px;
      data[o + 1] = px;
      data[o + 2] = px;
      data[o + 3] = 255;
    }
  }
  return { size: s, data };
}
