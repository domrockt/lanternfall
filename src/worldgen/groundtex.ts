/**
 * Basis-Bodentextur (m11-world-boden-detail K3) — Ersatz für die neutrale
 * Rausch-Textur in src/render3d/terrain.ts (32 Texel/m, strukturlos).
 *
 * Dom 2026-11-29 17:05Z: „Die Bodentextur muss viel detaillierter werden.“
 * Leitfaden §6.1: 128 Texel/m am Boden (Minimum 64). → 512 px je 4 m Kachel
 * = 128 Texel/m, kachelbar, mit:
 *   - Makro-Variation (Nass-/Trocken-Patches, 2 Skalen) gegen Kachel-Wiederholung
 *   - Torfrissen (verzweigte 2-3-px-Netzwerke mit Kantensaum, K1 + AD-Hebel 1)
 *   - Pfützen als abgegrenzte glatte Nass-Formen (AD-Hebel 4)
 *   - feinem Korn (2-px-Gruppen, wie v1 — keine Einzelpixel-Flecken)
 *   - Mond-Schimmer als 2-4-px-Cluster in Nass-Formen (K1 + AD-Hebel 2)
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
/** Pfützen-Schwelle im dritten Wert-Rausch (abgegrenzte Nass-Formen, AD-Hebel 4). */
export const GROUND_PUDDLE_T = 0.72;

/**
 * Feinschliff (c): Anzahl der Kachel-Varianten — terrain.ts kann je Chunk-Position
 * eine Variante wählen (groundTileVariant) — benachbarte Chunks wiederholen
 * sich im Nah-Cam sichtbar weniger, das Makro-Feld (und damit die Naht-
 * Kontinuität) bleibt geteilt.
 */
export const GROUND_TILE_VARIANTS = 2;

/**
 * Deterministische Varianten-Zuteilung je Chunk-Position (gleicher Chunk →
 * gleiche Variante, unabhängig von Lade-Reihenfolge). Wiring (terrain.ts) folgt
 * auf main — diese Lane ändert nur den Generator.
 */
export function groundTileVariant(cx: number, cz: number, seed: number): number {
  return hash2(cx | 0, cz | 0, seed ^ 0x71a3) < 0.5 ? 0 : 1;
}

export interface GroundTextureData {
  size: number;
  /** RGBA, r=g=b (neutral), a = 255. */
  data: Uint8Array;
}

/** Optionale Debug-Ausgaben (Test-/Probe-Pins, kein Rendering-Pfad). */
export interface GroundTextureDebug {
  /** 1 = Riss-Kern (2-3 px breit), sonst 0. */
  crack?: Uint8Array;
  /** 1 = Pfütze (abgegrenzte Nass-Form), sonst 0. */
  puddle?: Uint8Array;
  /** > 0 = Mond-Schimmer-Cluster (2-4 px, in Nass-Formen), sonst 0. */
  shimmer?: Uint8Array;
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
 *
 * Feinschliff (c, Kachel-Wiederholung): `variant` wählt eine von
 * GROUND_TILE_VARIANTS Kachel-Varianten. Varianten teilen die MAKRO-Felder
 * (Nass-Patches, Pfützen — gleiche Formen und Naht-Eigenschaften), unterscheiden
 * sich aber in der MIKRO-Struktur (Riss-Netz, Korn, Mond-Schimmer) → benachbarte
 * Chunks wiederholen sich im Nah-Cam nicht mehr. Variante 0 ist bytegleich zum
 * bisherigen Ergebnis. Bewusst KEINE Rotation: sie würde das geteilte Makro-Feld
 * mitdrehen und die Naht an Chunk-Grenzen brechen (Erhalt "Kachelung").
 */
export function makeGroundTextureData(
  seed: number,
  debug?: GroundTextureDebug,
  variant = 0,
): GroundTextureData {
  const s = GROUND_TEX_PX;
  const data = new Uint8Array(s * s * 4);
  // Mikro-Seed der Variante: variant 0 → identisch zum Basis-Seed (Pin).
  const mSeed = (seed ^ Math.imul(variant, 0x9e3779b9)) | 0;

  // Riss-Netz: Random-Walks auf dem Kachelraster — Ankerpunkte aus dem Seed,
  // Walks WRAPPEN (Modulo) → nahtlos. AD-Hebel 1 (Urteil 3,5 → >= 4):
  //   - Kerne 2-3 px breit (Stempel um den Walk, Radius 1,0-1,5 px) statt
  //     1-px-Linien (flimmern bei Nearest/Bewegung)
  //   - Walks verzweigen (Sub-Walks) und starten mit ~70 % Wahrscheinlichkeit
  //     auf dem vorherigen Walk → verbundene Netzwerke statt isolierter Bögen
  //   - hellerer Kantensaum 1 px um den Kern (Pixel-Loop unten)
  const crackSeeds: { x: number; y: number; dir: number; len: number }[] = [];
  for (let i = 0; i < 14; i++) {
    crackSeeds.push({
      x: hash2(i, 1, mSeed ^ 0x51a7) * s,
      y: hash2(i, 2, mSeed ^ 0x51a7) * s,
      dir: hash2(i, 3, mSeed ^ 0x51a7) * Math.PI * 2,
      len: 120 + hash2(i, 4, mSeed ^ 0x51a7) * 100,
    });
  }
  const crack = new Float32Array(s * s); // 0 = kein Riss, 1 = Kern
  // Feinschliff (a): Verzweigungsgrad deterministisch je Seed begrenzen —
  // hartes globales Zweig-Budget je Kachel + kleinere Sub-Walk-Budgets.
  // AD-Abnahme (Struktur-Lane, 4/5): "rechtes Netzwerk dicht verworfen".
  let branchBudget = 14;
  // Alle Walk-Punkte (für die Verkettung zu verbundenen Netzwerken).
  const walkPts: number[] = [];
  // Stempel: setze alle Zellen im Umkreis r (mit Wrap) auf max(strength).
  function stamp(cx: number, cy: number, r: number, strength: number) {
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const ix = (((Math.floor(cx) + dx) % s) + s) % s;
        const iy = (((Math.floor(cy) + dy) % s) + s) % s;
        crack[iy * s + ix] = Math.max(crack[iy * s + ix], strength);
      }
    }
  }
  for (let k = 0; k < crackSeeds.length; k++) {
    const c = crackSeeds[k];
    // Netzwerk: Startpunkt mit ~80 % auf einem PUNKT eines vorherigen Walks
    // (Kette) statt isoliert — alle Kern-Punkte sind in walkPts gesammelt.
    let startX = c.x;
    let startY = c.y;
    if (k > 0 && walkPts.length > 0 && hash2(k, 9, mSeed ^ 0x51a7) < 0.7) {
      const j = 2 * Math.floor(hash2(k, 10, mSeed ^ 0x51a7) * (walkPts.length / 2));
      startX = walkPts[j];
      startY = walkPts[j + 1];
    }
    type Sub = { x: number; y: number; dir: number; len: number };
    const queue: Sub[] = [{ x: startX, y: startY, dir: c.dir, len: c.len }];
    let budget = c.len + 1 * 70; // kleinere Obergrenze: weniger dichte Verzweigung
    while (queue.length > 0 && budget > 0) {
      const w = queue.shift()!;
      let x = w.x;
      let y = w.y;
      let dir = w.dir;
      for (let i = 0; i < w.len && budget > 0; i++) {
        budget--;
        dir += (hash2(Math.round(x), Math.round(y), mSeed ^ 0xbeef) - 0.5) * 0.6;
        x = ((x + Math.cos(dir)) % s + s) % s;
        y = ((y + Math.sin(dir)) % s + s) % s;
        // Kern 2-3 px: Radius variiert langsam entlang des Walks (1,0-1,5)
        const r = 1.0 + hash2(i >> 3, k + 20, mSeed ^ 0x51a9) * 0.5;
        stamp(x, y, r, 1);
        if ((i & 3) === 0) walkPts.push(x, y); // Sampling für die Verkettung
        // Verzweigung: Sub-Walk wächst aus dem Kern (Netzwerk-Tiefe) —
        // Wahrscheinlichkeit halbiert (0.06 → 0.03), Queue 3 → 2, globales
        // Zweig-Budget: das Netzwerk bleibt verbunden, verheddert sich aber
        // nicht mehr (AD: "dicht verworfen").
        if (
          hash2(Math.round(x), Math.round(y), mSeed ^ 0x777) < 0.02 &&
          queue.length < 2 &&
          branchBudget > 0
        ) {
          branchBudget--;
          queue.push({
            x,
            y,
            dir: dir + (hash2(Math.round(x), Math.round(y), mSeed ^ 0x778) - 0.5) * 2.2,
            len: 25 + hash2(Math.round(x), Math.round(y), mSeed ^ 0x779) * 45,
          });
        }
      }
    }
  }

  // Debug-Maske für Test-/Probe-Pins (Kernbreite, Netzwerk-Verbund).
  if (debug?.crack) {
    for (let i = 0; i < s * s; i++) debug.crack[i] = crack[i] > 0 ? 1 : 0;
  }

  // Mond-Schimmer: 2-4-px-Cluster INNERHALB der Nass-Patches bzw. Pfützen
  // (AD-Hebel 2 — vorher Einzelpixel verstreut über die ganze Kachel, die
  // laschten nicht als Wasserglanz). 8-px-Zellen, deterministisch, gekachelt.
  const shimmerF = new Float32Array(s * s);
  const puddleF = new Uint8Array(s * s);
  {
    const cell = 8; // 64x64 Zellen
    for (let cy = 0; cy < s / cell; cy++) {
      for (let cx = 0; cx < s / cell; cx++) {
        if (hash2(cx, cy, mSeed ^ 0x3001) > 0.045) continue;
        // Nass-Feld an der Zellmitte (gleiche Mischung wie im Pixel-Loop)
        const mx = ((cx * cell + cell / 2) * 4) / s;
        const my = ((cy * cell + cell / 2) * 4) / s;
        const wetC =
          wrapNoise(mx, my, 4, seed ^ 0x1001) * 0.65 + wrapNoise(mx * 3, my * 3, 12, seed ^ 0x1002) * 0.35;
        const pC =
          wrapNoise(((cx * cell + 4) * 8) / s, ((cy * cell + 4) * 8) / s, 8, seed ^ 0x4001);
        if (wetC <= 0.62 && pC <= GROUND_PUDDLE_T) continue; // nur in Nass-Formen
        const t = hash2(cx, cy, mSeed ^ 0x3002);
        const w = t < 0.35 ? 2 : t < 0.65 ? 3 : 4; // 2-4 px breit
        const h = w === 2 && hash2(cx, cy, mSeed ^ 0x3003) < 0.5 ? 2 : 1; // Fläche 2-4 px
        const ox = cx * cell + Math.floor(hash2(cx, cy, mSeed ^ 0x3004) * (cell - w));
        const oy = cy * cell + Math.floor(hash2(cx, cy, mSeed ^ 0x3005) * (cell - h));
        const bright = 0.96 + hash2(cx, cy, mSeed ^ 0x3006) * 0.04;
        // Riss-Kerne nicht überstäuben (sonst zerschneiden sie Cluster zu
        // Einzelpixeln); Cluster mit < 2 px übrig fallen lassen.
        let n = 0;
        for (let dy = 0; dy < h; dy++)
          for (let dx = 0; dx < w; dx++) {
            const ix = (ox + dx) % s;
            const iy = (oy + dy) % s;
            if (crack[iy * s + ix] > 0) continue;
            shimmerF[iy * s + ix] = bright;
            n++;
          }
        if (n < 2) {
          for (let dy = 0; dy < h; dy++)
            for (let dx = 0; dx < w; dx++) {
              const ix = (ox + dx) % s;
              const iy = (oy + dy) % s;
              if (crack[iy * s + ix] === 0) shimmerF[iy * s + ix] = 0;
            }
        }
      }
    }
  }

  // Pfützen-Rausch-Feld einmal vorberechnen (Rand-AA braucht Nachbarschafts-
  // Gradienten; Werte identisch zum bisherigen wrapNoise-Aufruf im Pixel-Loop).
  const pF = new Float32Array(s * s);
  for (let py = 0; py < s; py++)
    for (let px2 = 0; px2 < s; px2++) pF[py * s + px2] = wrapNoise((px2 * 8) / s, (py * 8) / s, 8, seed ^ 0x4001);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // Makro: Nass-/Trocken-Patches in 2 Skalen (Wellenlängen ~128 px = 1 m
      // und ~42.7 px = 1/3 m) — bricht die Kachel-Wiederholung. GANZZAHLIGE
      // Gitterzellen über die Kachel → Nahtlos-Wrap garantiert.
      const wet =
        wrapNoise((x * 4) / s, (y * 4) / s, 4, seed ^ 0x1001) * 0.65 +
        wrapNoise((x * 12) / s, (y * 12) / s, 12, seed ^ 0x1002) * 0.35;
      // Pfützen: drittes, großskaliges Wert-Rausch → abgegrenzte Nass-Formen
      // (AD-Hebel 4 — vorher fehlten sie komplett).
      const p = pF[y * s + x];
      const isPuddle = p > GROUND_PUDDLE_T;
      if (isPuddle) puddleF[y * s + x] = 1;
      // Feinkorn: 2-px-Gruppen + mittlere Skala (Torf-Brösel). In Pfützen und
      // Nass-Patches gedämpft (Wasser glättet).
      const grain =
        hash2(group(x, 2), group(y, 2), mSeed ^ 0x2001) * 0.55 +
        hash2(group(x, 5), group(y, 5), mSeed ^ 0x2002) * 0.45;

      // Nass-Kern (für Glättung + Verdunkelung)
      const wetK = wet > 0.62 ? Math.min(1, (wet - 0.62) / 0.25) : 0;

      // Feinschliff (b, AD-Abnahme: "Ränder teils hart/vektorhaft"): die
      // Nass-/Trocken-Grenze der Pfützen über ~1-2 px antialiasen. Bandbreite
      // aus dem lokalen Gradienten des Pfützen-Rauschs (flache Stellen → Mindest-
      // breite), smoothstep-Blende zwischen Trocken- (+ Ufer-Saum, ebenfalls
      // weich über die Bandbreite gerampt statt harte Schwelle) und Nass-Wert.
      // Die Pfützen-FORM (Debug-Maske, Schwelle GROUND_PUDDLE_T) bleibt
      // unverändert — nur der Werteübergang wird weich.
      const grad =
        Math.max(
          Math.abs(pF[y * s + ((x + 1) % s)] - pF[y * s + ((x - 1 + s) % s)]),
          Math.abs(pF[((y + 1) % s) * s + x] - pF[((y - 1 + s) % s) * s + x]),
        ) * 0.5;
      const eps = Math.max(grad * 1.5, 0.006);
      const tEdge = Math.min(1, Math.max(0, (p - (GROUND_PUDDLE_T - eps)) / (2 * eps)));
      const q = tEdge * tEdge * (3 - 2 * tEdge);

      // Basis-Luminanz: Makro-Amplitude 0.6 → 0.8 (AD-Hebel 3 — bei Toon-3-Stufen
      // kommt die Wertdifferenz Nass/Trocken fast nur aus der Textur). Feinkorn:
      // in Pfützen gedämpft (Wasser glättet) — jetzt WEICH über die Blende
      // statt hart an der Masken-Grenze.
      const v0 = 0.62 + (wet - 0.5) * 0.8;
      const vDry = v0 + (grain - 0.5) * (0.4 - 0.25 * wetK);
      const vPud = v0 + (grain - 0.5) * 0.05;

      // Ufer-Saum: weich über die Bandbreite (vorher harte Schwelle T-0.05).
      const shoreW = Math.min(1, Math.max(0, (p - (GROUND_PUDDLE_T - 0.05)) / 0.05));
      const vd = Math.min(1, vDry * (1 + 0.06 * shoreW) + 0.02 * shoreW);
      const vp = vPud * 0.6 - 0.02; // Pfütze: dunkel + glatt
      let v = vd + (vp - vd) * q;

      // Nass-Patches: dunkler (Verdunkelung 0.3 → 0.45, AD-Hebel 3).
      if (wetK > 0) v *= 1 - 0.45 * wetK;

      // Mond-Schimmer: 2-4-px-Cluster (helliger als die Basis).
      const sh = shimmerF[y * s + x];
      if (sh > 0) v = Math.max(v, sh);

      // Torfriss: Kern dunkel + hart (0.5), hellerer Kantensaum 1 px um den
      // Kern (AD-Hebel 1 — Saum hebt die Risse vom Korn ab, weniger Flimmern).
      const cr = crack[y * s + x];
      if (cr > 0) {
        v *= 0.5;
      } else {
        const rim =
          crack[y * s + ((x + 1) % s)] > 0 ||
          crack[y * s + ((x - 1 + s) % s)] > 0 ||
          crack[((y + 1) % s) * s + x] > 0 ||
          crack[((y - 1 + s) % s) * s + x] > 0;
        if (rim) v = Math.min(1, v * 1.15 + 0.04);
      }

      const px = Math.round(255 * Math.min(1, Math.max(0.3, v)));
      const o = (y * s + x) * 4;
      data[o] = px;
      data[o + 1] = px;
      data[o + 2] = px;
      data[o + 3] = 255;
    }
  }

  // Debug-Maske Pfützen/Schimmer (für Test-/Probe-Pins, Anteil/Größe).
  if (debug?.puddle) {
    for (let i = 0; i < s * s; i++) debug.puddle[i] = puddleF[i];
  }
  if (debug?.shimmer) {
    for (let i = 0; i < s * s; i++) debug.shimmer[i] = shimmerF[i] > 0 ? 1 : 0;
  }
  return { size: s, data };
}
