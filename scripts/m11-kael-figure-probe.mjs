// m11-kael-figures K3: Kontakt-/View-Shots für den Kael-Sheet-Render aus der Asset-Schmiede.
// Muster: scripts/qa-640-sheets.py (Kontakt-Bögen 2-4x nearest für die Sichtprüfung),
// Mira-Lane-Belege (contact/albedo/normal + 56-px-Spielfenster-Simulation des art-directors).
//
// Nutzung: node scripts/m11-kael-figure-probe.mjs <job-dir>
//   <job-dir> = Ordner unter ~/games/.assetforge/done/<id>/ mit kael_albedo.png, kael.json …
// Ausgabe (shots/): m11-kael-figures-contact.png, m11-kael-figures-view-{front,diag,side,back}@3x.png,
//   m11-kael-figures-56px-sim@3x.png. Nearest-Scaling only (2-4x erlaubt, nie verzerren).
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

const jobDir = resolve(process.argv[2] ?? "");
if (!jobDir || !existsSync(jobDir)) {
  console.error(`job-dir fehlt oder existiert nicht: ${jobDir}`);
  process.exit(1);
}
const shotsDir = resolve("shots");
mkdirSync(shotsDir, { recursive: true });

// --- Minimaler PNG-Decoder (8-bit RGB/RGBA, Filter 0-4). ---
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, colorType = 0, idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`bit depth ${data[8]} nicht unterstützt`);
      colorType = data[9];
      if (colorType !== 2 && colorType !== 6) throw new Error(`color type ${colorType} nicht unterstützt`);
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  const ch = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? line[x - ch] : 0;
      const b = prev[x];
      const c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      line[x] = v;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, s = x * ch; // line enthaelt nur Zeile y → Offset x*ch
      out[o] = line[s]; out[o + 1] = line[s + 1]; out[o + 2] = line[s + 2];
      out[o + 3] = ch === 4 ? line[s + 3] : 255;
    }
    prev = line;
  }
  return { w, h, rgba: out };
}

// --- Minimaler PNG-Encoder (RGBA, Filter 0) — wie scripts/m10-fx-mixel.mjs. ---
function crc32(buf) {
  let t = crc32.table;
  if (!t) { t = crc32.table = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
function save(name, w, h, rgba) {
  const p = join(shotsDir, name);
  writeFileSync(p, encodePng(w, h, rgba));
  console.log(p);
}

// --- Sheet-Layout aus <name>.json (Zeilen = Richtungen ab Blick zur Kamera, 45°-Schritte). ---
const layout = JSON.parse(readFileSync(join(jobDir, "kael.json"), "utf8"));
const sheetPath = join(jobDir, "kael_albedo.png");
if (!existsSync(sheetPath)) { console.error(`fehlt: ${sheetPath}`); process.exit(1); }
const sheet = decodePng(readFileSync(sheetPath));
const cols = layout.frames ?? 8, rows = layout.dirs ?? 8;
const fw = Math.floor(sheet.w / cols), fh = Math.floor(sheet.h / rows);
console.log(`sheet ${sheet.w}x${sheet.h}, layout px=${layout.px}, frame ${fw}x${fh}, ${rows} dirs x ${cols} frames`);

// Direkte Belege 1:1 aus dem Job nach shots/ (Kontakt-Bogen = View über alle Richtungen).
copyFileSync(join(jobDir, "kael_contact.png"), join(shotsDir, "m11-kael-figures-contact.png"));
console.log(join(shotsDir, "m11-kael-figures-contact.png"));
for (const extra of ["kael_albedo.png", "kael_normal.png", "kael_preview.gif", "result.json"]) {
  const src = join(jobDir, extra);
  if (existsSync(src)) copyFileSync(src, join(shotsDir, `m11-kael-figures-${extra}`));
}

// Einzel-Frame-Richtung ans Licht ziehen: nearest auf 3x (Vision-Regel 2-4x, nie verzerren).
function frame(row, col) {
  const rgba = Buffer.alloc(fw * fh * 4);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const s = ((row * fh + y) * sheet.w + col * fw + x) * 4, d = (y * fw + x) * 4;
    rgba[d] = sheet.rgba[s]; rgba[d + 1] = sheet.rgba[s + 1]; rgba[d + 2] = sheet.rgba[s + 2]; rgba[d + 3] = 255;
  }
  return { w: fw, h: fh, rgba };
}
function upscale(img, f) {
  const out = Buffer.alloc(img.w * f * img.h * f * 4);
  for (let y = 0; y < img.h * f; y++) for (let x = 0; x < img.w * f; x++) {
    const s = ((y / f | 0) * img.w + (x / f | 0)) * 4, d = (y * img.w * f + x) * 4;
    out[d] = img.rgba[s]; out[d + 1] = img.rgba[s + 1]; out[d + 2] = img.rgba[s + 2]; out[d + 3] = 255;
  }
  return { w: img.w * f, h: img.h * f, rgba: out };
}
function downscaleNearestToHeight(img, targetH) {
  const f = img.h / targetH;
  const w = Math.round(img.w / f), out = Buffer.alloc(w * targetH * 4);
  for (let y = 0; y < targetH; y++) for (let x = 0; x < w; x++) {
    const s = ((y * f | 0) * img.w + (x * f | 0)) * 4, d = (y * w + x) * 4;
    out[d] = img.rgba[s]; out[d + 1] = img.rgba[s + 1]; out[d + 2] = img.rgba[s + 2]; out[d + 3] = 255;
  }
  return { w, h: targetH, rgba: out };
}

const views = [["front", 0], ["diag", 1], ["side", 2], ["back", 4]];
for (const [name, row] of views) {
  const img = upscale(frame(row, 0), 3);
  save(`m11-kael-figures-view-${name}@3x.png`, img.w, img.h, img.rgba);
}

// 56-px-Spielfenster-Simulation (Kriterium des art-directors, vgl. Mira-Lane): Höhe 56 px nearest,
// dann 3x nearest fuer die Sichtprüfung — Reihenfolge front/diag/side/back auf grauem Grund.
const GAME_H = 56;
const cells = views.map(([, row]) => { const d = downscaleNearestToHeight(frame(row, 0), GAME_H); return upscale(d, 3); });
const gap = 12, W = cells.reduce((a, c) => a + c.w + gap, gap), H = GAME_H * 3 + 2 * gap;
const canvas = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) { canvas[i * 4] = 190; canvas[i * 4 + 1] = 190; canvas[i * 4 + 2] = 190; canvas[i * 4 + 3] = 255; }
let x = gap;
for (const c of cells) {
  for (let yy = 0; yy < c.h; yy++) for (let xx = 0; xx < c.w; xx++) {
    const d = ((gap + yy) * W + x + xx) * 4, s = (yy * c.w + xx) * 4;
    canvas[d] = c.rgba[s]; canvas[d + 1] = c.rgba[s + 1]; canvas[d + 2] = c.rgba[s + 2];
  }
  x += c.w + gap;
}
save("m11-kael-figures-56px-sim@3x.png", W, H, canvas);
console.log(`OK: ${views.length + 1} View-Shots + Kontakt-Bogen in shots/`);

// ---------------------------------------------------------------------------
// Retouch-Modus (K4): `node scripts/m11-kael-figure-probe.mjs <jobdir> retouch`
// Deterministische Korrektur der vom art-director belegten Mängel (Urteil Note 3,5,
// Kriterium 4) direkt auf dem Albedo-Sheet — KEIN Neu-Render:
//   M1 rote Patches im Gesicht (#FF8A6B-Salmon, #7A331A-Rotbraun) → warme Haut-Rampe
//      (Ersatzfarbe = Median der warmen Haut-Pixel im 15x15-Fenster, Helligkeitsrampe erhalten)
//   M2 isolierte helle Speckle-Einzelpixel auf Mittelflächen → Median der Nachbarn
// Ausgabe: shots/m11-kael-figures-retouch-*.png + Albedo-Kopie in ~/games/.evidence/.
if (process.argv[3] === "retouch") {
  const px = (x, y) => { const o = (y * sheet.w + x) * 4; return [sheet.rgba[o], sheet.rgba[o + 1], sheet.rgba[o + 2]]; };
  const setPx = (x, y, c) => { const o = (y * sheet.w + x) * 4; sheet.rgba[o] = c[0]; sheet.rgba[o + 1] = c[1]; sheet.rgba[o + 2] = c[2]; };
  const isRed = ([r, g, b]) => (r - g >= 50 && r - b >= 40) || (r >= 90 && g <= 110 && b <= 75 && r - g >= 40);
  const isSkin = ([r, g, b]) => r > g && g > b && r - g >= 15 && r - g <= 60 && r >= 160 && b >= 60;
  const isBrightSpeckle = ([r, g, b]) => Math.min(r, g, b) >= 200 && b >= 180; // #FFF8E6-artig, nicht Haut
  const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

  let fixRed = 0, fixSpeckle = 0;
  const mark = new Uint8Array(sheet.w * sheet.h); // 1 = roter Patch, 2 = Speckle
  for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) {
    const c = px(x, y);
    if (c[3] === undefined) { /* RGBA_decoder liefert immer 4 Kanaele */ }
    if (isRed(c)) mark[y * sheet.w + x] = 1;
  }
  // M2: Speckle nur wenn isoliert (kein heller Nachbar in 3x3) und Umgebung Mittelton
  for (let y = 1; y < sheet.h - 1; y++) for (let x = 1; x < sheet.w - 1; x++) {
    if (mark[y * sheet.w + x]) continue;
    const c = px(x, y);
    if (!isBrightSpeckle(c)) continue;
    let brightNb = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (isBrightSpeckle(px(x + dx, y + dy))) brightNb++;
    }
    if (brightNb === 0) mark[y * sheet.w + x] = 2;
  }
  // M1: rote Patches durch Haut-Median im Fenster ersetzen (Helligkeitsrampe erhalten).
  // 4 Erosions-Pässe: dichte Fleck-Innenräume haben im 1. Pass keine Ersatz-Quelle,
  // da ist nach den Rand-Pässen der ersetzte Nachbar die Quelle (deterministisch begrenzt).
  for (let pass = 0; pass < 4; pass++) {
    const m1 = [];
    for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) {
      if (!mark[y * sheet.w + x] && isRed(px(x, y))) { mark[y * sheet.w + x] = 1; }
      if (mark[y * sheet.w + x] === 1) m1.push([x, y]);
    }
    for (const [x, y] of m1) {
      const win = [];
      for (let dy = -7; dy <= 7 && win.length < 40; dy++) for (let dx = -7; dx <= 7; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= sheet.w || ny >= sheet.h) continue;
        if (mark[ny * sheet.w + nx]) continue;
        const c = px(nx, ny);
        if (isSkin(c)) win.push(c);
      }
      if (!win.length) {
        // Fallback (z. B. Knöchel): Median aller nicht-roten Pixel im Fenster
        for (let dy = -7; dy <= 7 && win.length < 40; dy++) for (let dx = -7; dx <= 7; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= sheet.w || ny >= sheet.h) continue;
          if (mark[ny * sheet.w + nx] || isRed(px(nx, ny))) continue;
          win.push(px(nx, ny));
        }
      }
      if (!win.length) continue; // Interior: nächster Pass hat ersetzte Nachbarn als Quelle
      const mr = med(win.map((c) => c[0])), mg = med(win.map((c) => c[1])), mb = med(win.map((c) => c[2]));
      const [r, g, b] = px(x, y);
      const lum = Math.max(0.55, Math.min(1.25, (r + g + b) / (3 * (mr + mg + mb) || 1)));
      setPx(x, y, [Math.min(255, mr * lum) | 0, Math.min(255, mg * lum) | 0, Math.min(255, mb * lum) | 0]);
      mark[y * sheet.w + x] = 0; // ersetzt → ab jetzt selbst Quelle
      fixRed++;
    }
  }
  // M2: Speckle durch Nachbar-Median ersetzen
  for (let y = 1; y < sheet.h - 1; y++) for (let x = 1; x < sheet.w - 1; x++) {
    if (mark[y * sheet.w + x] !== 2) continue;
    const nb = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= sheet.w || ny >= sheet.h || mark[ny * sheet.w + nx]) continue;
      nb.push(px(nx, ny));
    }
    if (!nb.length) continue;
    setPx(x, y, [med(nb.map((c) => c[0])), med(nb.map((c) => c[1])), med(nb.map((c) => c[2]))]);
    fixSpeckle++;
  }
  // M3: Paintover nach art-director-Re-Check (Note 3,7): exakter Farbschlüssel, kein Hue-Threshold.
  //   - #4D2214/#512A19/#59301C im Kopf-ROI der Side-Zeilen (rows 2+6, y 20..150) → Gesichtsschatten-
  //     Rampe (2 haeufigste Töne aus den sauberen Diag-Faces, row 1, gemappt nach Helligkeit)
  //   - dieselben Keys im Koerper-ROI der Side-Zeilen (y 150..280) → 2-Ton-Leder-Rampe der Stiefel
  const KEYS = new Set([[0x4d, 0x22, 0x14], [0x51, 0x2a, 0x19], [0x59, 0x30, 0x1c]]);
  const isKey = (c) => KEYS.has(c[0] * 65536 + c[1] * 256 + c[2]) || KEYS.has([c[0], c[1], c[2]]);
  const keyEq = (c) => { for (const k of KEYS) if (k[0] === c[0] && k[1] === c[1] && k[2] === c[2]) return true; return false; };
  // Quell-Rampen sammeln (h aeufigste Farben, deterministisch)
  const freq = (x0, x1, y0, y1, pred) => {
    const f = new Map();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = px(x, y);
      if (pred(c)) { const k = c[0] * 65536 + c[1] * 256 + c[2]; f.set(k, (f.get(k) ?? 0) + 1); }
    }
    return [...f.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => [k >> 16 & 255, k >> 8 & 255, k & 255]);
  };
  const isWarmSkinTone = (c) => c[0] > c[1] && c[1] >= c[2] - 10 && c[0] >= 140 && c[0] <= 235;
  const faceShades = freq(0, sheet.w, 1 * fh + 30, 1 * fh + 150, isWarmSkinTone).slice(0, 2); // Diag-Face: tief+mittel
  const isLeather = (c) => c[0] > c[2] && c[0] >= 40 && c[0] <= 120 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) <= 40;
  const leather = freq(0, sheet.w, 2 * fh + 235, 2 * fh + 278, isLeather).slice(0, 2); // Stiefel-Leder
  if (!faceShades.length || !leather.length) { console.log("M3 übersprungen (Rampen leer)"); }
  else {
    let fixFace = 0, fixHand = 0;
    for (const row of [2, 6]) {
      for (let fy = 0; fy < fh; fy++) for (let fx = 0; fx < fw; fx++) {
        const x = 0 * fw + fx, y = row * fh + fy; // Side-Zellen: col 0 (Frame 0 der Walk-Anim)
        for (let col = 0; col < cols; col++) {
          const cx = col * fw + fx;
          const c = px(cx, y);
          if (!keyEq(c)) continue;
          const lum = c[0] + c[1] + c[2];
          if (fy < 150) { // Kopf-ROI → Gesichtsschatten-Rampe
            const t = lum < 160 ? faceShades[0] : faceShades[faceShades.length - 1];
            setPx(cx, y, t); fixFace++;
          } else { // Koerper-ROI → Leder-Rampe
            const t = lum < 150 ? leather[0] : leather[leather.length - 1];
            setPx(cx, y, t); fixHand++;
          }
        }
      }
    }
    console.log(`M3 Paintover: ${fixFace} Gesichts-px, ${fixHand} Koerper/Leder-px ersetzt (Keys #4D2214/#512A19/#59301C, rows 2+6)`);
  }
  console.log(`Retouch: ${fixRed} rote Patch-Pixel, ${fixSpeckle} Speckle-Pixel ersetzt`);

  // Retouchierte Shots mit eigenem Prefix ausgeben (Kontakt-Bogen + Views + 56px-Sim)
  const saveR = (name, w, h, rgba) => { const p = join(shotsDir, name); writeFileSync(p, encodePng(w, h, rgba)); console.log(p); };
  copyFileSync(sheetPath, join(shotsDir, "m11-kael-figures-retouch-before-albedo.png"));
  saveR("m11-kael-figures-retouch-albedo.png", sheet.w, sheet.h, sheet.rgba);
  const frameR = (row, col) => {
    const rgba = Buffer.alloc(fw * fh * 4);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const s = ((row * fh + y) * sheet.w + col * fw + x) * 4, d = (y * fw + x) * 4;
      rgba[d] = sheet.rgba[s]; rgba[d + 1] = sheet.rgba[s + 1]; rgba[d + 2] = sheet.rgba[s + 2]; rgba[d + 3] = 255;
    }
    return { w: fw, h: fh, rgba };
  };
  for (const [name, row] of views) {
    const img = upscale(frameR(row, 0), 3);
    saveR(`m11-kael-figures-retouch-view-${name}@3x.png`, img.w, img.h, img.rgba);
  }
  const cellsR = views.map(([, row]) => upscale(downscaleNearestToHeight(frameR(row, 0), GAME_H), 3));
  const WR = cellsR.reduce((a, c) => a + c.w + gap, gap);
  const canvasR = Buffer.alloc(WR * H * 4);
  for (let i = 0; i < WR * H; i++) { canvasR[i * 4] = 190; canvasR[i * 4 + 1] = 190; canvasR[i * 4 + 2] = 190; canvasR[i * 4 + 3] = 255; }
  let xr = gap;
  for (const c of cellsR) {
    for (let yy = 0; yy < c.h; yy++) for (let xx = 0; xx < c.w; xx++) {
      const d = ((gap + yy) * WR + xr + xx) * 4, s = (yy * c.w + xx) * 4;
      canvasR[d] = c.rgba[s]; canvasR[d + 1] = c.rgba[s + 1]; canvasR[d + 2] = c.rgba[s + 2];
    }
    xr += c.w + gap;
  }
  saveR("m11-kael-figures-retouch-56px-sim@3x.png", WR, H, canvasR);
  process.exit(0);
}
