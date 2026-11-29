#!/usr/bin/env node
/**
 * m11-coven-single-recipes — Build + Probe (K2/K3/K4).
 *
 *   node scripts/m11-coven-recipes-probe.mjs build   # Subjekt-Atlanten + composition.json bauen
 *   node scripts/m11-coven-recipes-probe.mjs probe   # WebGL2-Kompositions-Shot (iGPU-Pflicht)
 *
 * BUILD: liest die Schmiede-Belege (albedo/normal, 8 Richtungen × 8 Frames, dir-major)
 * aus ~/games/.evidence/m11-coven-single-recipes/<job-id>/, downsampelt je Zelle auf
 * 96² (Box-Filter), paletten-snapt (deterministische Stufe aus src/render3d/bosses.ts)
 * und backt die Feuer-Orbs als Emissive-Feld in Glut-Palette (PAL 16/17/18 — der
 * farbbasierte Glow-Pfad des Boss-Shaders) ans eigene Billboard. Ergebnis:
 * public/v2/bosses/coven/<name>/{atlas.png, atlas_normal.png, boss.json}
 * + public/v2/bosses/coven/composition.json (parts = v1-Übergang, forgeParts = Ziel).
 * Der Root-Atlas/-Manifest/-Bridge bleibt unangetastet (Austausch macht
 * m11-bosses-v2-integrate, s. Befund B-C1 in der Lane-Doku).
 *
 * PROBE: rendert forgeParts (3 Billboards nach Config: rect/offset/heightM) in einem
 * eigenen, minimalen WebGL2-Kontext (Alpha-Test, Nearest, keine Abhängigkeiten),
 * iGPU-Pflicht (SwiftShader = FAIL), Screenshots + Renderer-String als Beleg.
 * Keine FPS-Messung → kein flock.
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { deflateSync, inflateSync, crc32 } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const REPO = "/home/ai/games/lf-lanes/m11-coven-single-recipes";
const EVIDENCE = join(homedir(), "games/.evidence/m11-coven-single-recipes");
const OUT = join(REPO, "public/v2/bosses/coven");
const SHOTS = join(REPO, "shots/abnahme");
const PORT = 5331;

/** Subjekt-Konfiguration (K1-Rezepte, K2-Jobs, K3-ForgeParts). */
const SUBJECTS = [
  {
    id: "coven_priesterin",
    file: "boss-coven-priestess",
    job: "20261129-040442-boss-coven-priestess-5a25",
    offset: [0, 0], // m, relativ zum Boss-Fußpunkt [x, z]
    heightM: 3.0, // groß/dominant (Priorität)
    orb: { u: 0.78, v: 0.4, rM: 0.2 }, // Emissive-Orb: Zell-Fraktion + Radius in m
  },
  {
    id: "coven_akolyth1",
    file: "boss-coven-akolyth1",
    job: "20261129-041519-boss-coven-akolyth1-32e2",
    offset: [-1.6, 0.3],
    heightM: 1.8,
    orb: { u: 0.8, v: 0.42, rM: 0.12 },
  },
  {
    id: "coven_akolyth2",
    file: "boss-coven-akolyth2",
    job: "20261129-042137-boss-coven-akolyth2-f667",
    offset: [1.6, 0.3],
    heightM: 1.8,
    orb: { u: 0.8, v: 0.42, rM: 0.12 },
  },
];

const CELL = 96; // Ziel-Zellgröße im Spiel-Atlas (px 96, 32 Texel/m bei 3 m)
const NC = 48; // Normal-Atlas halbe Kantenlänge (Budget, wie Integrate-Lane)
const GLUT = {
  core: [207, 107, 38], // PAL 18
  mid: [168, 74, 33], // PAL 17
  edge: [122, 51, 26], // PAL 16
};
const BOB = [0, -1, -2, -1]; // Orb-Bob je Frame (px, deterministisch)

const log = (m) => console.log(`[m11-coven-recipes] ${m}`);

// ---------------------------------------------------------------------------
// PNG-Codec (zlib, deterministisch; identisch zur Integrate-Lane)
// ---------------------------------------------------------------------------

function pngChunks(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    raw[y * (img.w * 4 + 1)] = 0; // Filter None
    for (let x = 0; x < img.w * 4; x++) {
      raw[y * (img.w * 4 + 1) + 1 + x] = img.data[y * img.w * 4 + x];
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunks("IHDR", ihdr),
    pngChunks("IDAT", deflateSync(raw, { level: 9 })),
    pngChunks("IEND", Buffer.alloc(0)),
  ]);
}

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let off = 8;
  let w = 0;
  let h = 0;
  let colorType = 6;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error("bitdepth != 8");
      colorType = data[9];
      if (colorType !== 6 && colorType !== 2) throw new Error(`colortype ${colorType} nicht unterstützt`);
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") break;
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const img = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  const stride = w * bpp;
  let prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    raw.copy(cur, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      if (f === 1) cur[x] = (cur[x] + a) & 255;
      else if (f === 2) cur[x] = (cur[x] + b) & 255;
      else if (f === 3) cur[x] = (cur[x] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        cur[x] = (cur[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    for (let x = 0; x < w; x++) {
      const di = (y * w + x) * 4;
      if (colorType === 6) {
        for (let k = 0; k < 4; k++) img.data[di + k] = cur[x * 4 + k];
      } else {
        img.data[di] = cur[x * 3];
        img.data[di + 1] = cur[x * 3 + 1];
        img.data[di + 2] = cur[x * 3 + 2];
        img.data[di + 3] = 255;
      }
    }
    cur.copy(prev);
  }
  return img;
}

function crop(img, x0, y0, w, h) {
  const out = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * img.w + x0 + x) * 4;
      const di = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  }
  return out;
}

function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      const di = ((oy + y) * dst.w + ox + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[di + k] = src.data[si + k];
    }
  }
}

function nearest4x(img) {
  const out = { w: img.w * 4, h: img.h * 4, data: new Uint8ClampedArray(img.w * img.h * 16 * 4) };
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / 4) * img.w + Math.floor(x / 4)) * 4;
      const di = (y * out.w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Orb-Bake (Emissive-Feld in Glut-Palette — farbbasierter Glow-Pfad des Shaders)
// ---------------------------------------------------------------------------

function bakeOrb(cell, s, frame) {
  const rPx = Math.max(2, Math.round((s.orb.rM * CELL) / s.heightM));
  const cx = Math.round(s.orb.u * CELL);
  const cy = Math.round(s.orb.v * CELL) + BOB[frame % 4];
  for (let y = Math.max(0, cy - rPx); y <= Math.min(CELL - 1, cy + rPx); y++) {
    for (let x = Math.max(0, cx - rPx); x <= Math.min(CELL - 1, cx + rPx); x++) {
      const d = Math.hypot(x - cx, y - cy) / rPx;
      if (d > 1) continue;
      const c = d < 0.45 ? GLUT.core : d < 0.75 ? GLUT.mid : GLUT.edge;
      const i = (y * CELL + x) * 4;
      cell.data[i] = c[0];
      cell.data[i + 1] = c[1];
      cell.data[i + 2] = c[2];
      cell.data[i + 3] = 255;
    }
  }
}

// ---------------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------------

async function build() {
  const t0 = Date.now();
  const server = await createServer({ root: REPO, server: { port: 0, strictPort: false }, logLevel: "silent" });
  await server.listen();
  const bosses = await server.ssrLoadModule("/src/render3d/bosses.ts");

  const missing = SUBJECTS.filter((s) => !s.job || !existsSync(join(EVIDENCE, s.job)));
  if (missing.length) {
    await server.close();
    throw new Error(`Schmiede-Belege fehlen für: ${missing.map((s) => s.id).join(", ")} (K2 eerst fertigstellen)`);
  }

  mkdirSync(OUT, { recursive: true });
  const summary = { startedAt: new Date().toISOString(), subjects: {}, textureBytes: 0 };

  for (const s of SUBJECTS) {
    const layout = JSON.parse(readFileSync(join(EVIDENCE, s.job, `${s.file}.json`), "utf8"));
    const SRC = layout.px; // Sheet-Zellgröße drift pro Job (Schmiede-Lehre) → aus Layout lesen
    const albedo = decodePNG(readFileSync(join(EVIDENCE, s.job, `${s.file}_albedo.png`)));
    const normal = decodePNG(readFileSync(join(EVIDENCE, s.job, `${s.file}_normal.png`)));
    if (albedo.w !== SRC * 8 || albedo.h !== SRC * 8) {
      throw new Error(`${s.id}: Sheet ${albedo.w}x${albedo.h} != 8*${SRC} (Layout-Drift?)`);
    }
    const atlas = { w: 8 * CELL, h: 8 * CELL, data: new Uint8ClampedArray(8 * CELL * 8 * CELL * 4) };
    const atlasN = { w: 8 * NC, h: 8 * NC, data: new Uint8ClampedArray(8 * NC * 8 * NC * 4) };
    let orbPixels = 0;
    for (let d = 0; d < 8; d++) {
      for (let f = 0; f < 8; f++) {
        // dir-major: Zeile = Richtung (0 = Blick zur Kamera), Spalte = Frame
        const cellA = bosses.boxDownscale(crop(albedo, f * SRC, d * SRC, SRC, SRC), CELL, CELL);
        const cellN = bosses.boxDownscale(crop(normal, f * SRC, d * SRC, SRC, SRC), NC, NC);
        bosses.snapPalette(cellA);
        bakeOrb(cellA, s, f); // Emissive-Orb NACH Snap in exakten Glut-Palettenfarben
        bosses.snapPalette(cellA); // Hygiene: Bake darf keine Nicht-Paletten-/Halb-Alpha-Texel hinterlassen
        const alphaLo = bosses.boxDownscale(cellA, NC, NC);
        for (let i = 0; i < cellN.data.length; i += 4) {
          cellN.data[i + 3] = alphaLo.data[i + 3] >= 128 ? 255 : 0;
          if (cellN.data[i + 3] === 0) {
            cellN.data[i] = 128;
            cellN.data[i + 1] = 128;
            cellN.data[i + 2] = 255;
          }
        }
        paste(atlas, cellA, f * CELL, d * CELL);
        paste(atlasN, cellN, f * NC, d * NC);
        if (d === 0 && f === 0) orbPixels = 1; // Orb ist in jeder Zelle gebacken
      }
    }
    const dir = join(OUT, s.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "atlas.png"), encodePNG(atlas));
    writeFileSync(join(dir, "atlas_normal.png"), encodePNG(atlasN));
    const manifest = {
      id: s.id,
      source: "forge",
      cellPx: CELL,
      cols: 8,
      rows: 8,
      framesPerDir: 8,
      worldHeightM: s.heightM,
      hasNormal: true,
      hasEmissive: true, // Orbs = farbbasierte Glut-Maske (PAL 16-18) im Boss-Shader
      job: s.job,
    };
    writeFileSync(join(dir, "boss.json"), JSON.stringify(manifest, null, 2) + "\n");
    const bytes = atlas.w * atlas.h * 4 + atlasN.w * atlasN.h * 4;
    summary.textureBytes += bytes;
    summary.subjects[s.id] = {
      source: "forge",
      job: s.job,
      srcCellPx: SRC,
      atlas: `${atlas.w}x${atlas.h}`,
      textureBytes: bytes,
      worldHeightM: s.heightM,
      orb: { ...s.orb, rPx: Math.max(2, Math.round((s.orb.rM * CELL) / s.heightM)) },
    };
    log(`${s.id}: Sheet-Zelle ${SRC}px → ${CELL}px, Atlas ${atlas.w}², Orb r=${summary.subjects[s.id].orb.rPx}px`);
    // Abnahme-Kontaktbogen (4x nearest, dir 0-Zeile + Ganzsheet) → shots/abnahme
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, `m11-coven-${s.id}-sheet4x.png`), encodePNG(nearest4x(atlas)));
  }

  // composition.json — Schema der Integrate-Lane (parseCovenComposition) + forgeParts-Ziel
  const composition = {
    id: "coven",
    lane: "m11-coven-single-recipes",
    semantics:
      "parts = Übergang für den AKTUELLEN Renderer: 1 Part = volles v1-Frame (identisch zum Brücken-Pfad, " +
      "rect [x,y,w,h] in Atlas-Pixeln des Root-Atlas, dir0/frame0). forgeParts = ZIEL (B2 = a): 3 Subjekt-" +
      "Billboards, rect = volles 8x8-Sheet des Subjekts in seinem EIGENEN Atlas (<id>/atlas.png, cellPx 96, " +
      "dir-major: Zeile = Richtung, Spalte = Frame); uv(frame,dir) = rect.xy + (frame*cellPx, dir*cellPx); " +
      "offset = [x,z] in Metern relativ zum Boss-Fußpunkt; heightM = Billboard-Höhe (Priesterin dominant). " +
      "orbs = gebackene Emissive-Orb-Felder (Glut-Palette PAL 16/17/18, Glow über die farbbasierte Maske des " +
      "Boss-Shaders): u/v = Zell-Fraktion (x von links, y von oben), rM = Radius in Metern. Der Root-Atlas/" +
      "Manifest wird erst beim Aktivieren von forgeParts getauscht (m11-bosses-v2-integrate, Befund B-C1).",
    parts: [{ rect: [0, 0, 192, 192], offset: [0, 0], heightM: 3.0 }],
    forgeParts: SUBJECTS.map((s) => ({
      id: s.id,
      atlas: `${s.id}/atlas.png`,
      atlasNormal: `${s.id}/atlas_normal.png`,
      rect: [0, 0, 8 * CELL, 8 * CELL],
      cellPx: CELL,
      cols: 8,
      rows: 8,
      framesPerDir: 8,
      offset: s.offset,
      heightM: s.heightM,
      orbs: [{ u: s.orb.u, v: s.orb.v, rM: s.orb.rM }],
    })),
    jobs: Object.fromEntries(SUBJECTS.map((s) => [s.id, s.job])),
  };
  writeFileSync(join(OUT, "composition.json"), JSON.stringify(composition, null, 2) + "\n");
  summary.composition = { parts: composition.parts.length, forgeParts: composition.forgeParts.length };
  summary.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(join(EVIDENCE, "build-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  log(`composition.json: ${composition.parts.length} part(s), ${composition.forgeParts.length} forgeParts; Textur ${(summary.textureBytes / 1048576).toFixed(2)} MB`);
  await server.close();
}

// ---------------------------------------------------------------------------
// PROBE (minimaler WebGL2-Kontext, iGPU-Pflicht, keine Abhängigkeiten)
// ---------------------------------------------------------------------------

const PROBE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#101318}</style></head>
<body><canvas id="c" width="640" height="360"></canvas><script type="module">
const res = await fetch("/v2/bosses/coven/composition.json");
const comp = await res.json();
const gl = document.getElementById("c").getContext("webgl2");
const ext = gl.getExtension("WEBGL_debug_renderer_info");
window.__probe = {
  rendererString: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown",
  parts: [], jsErrors: [],
};
const VS = \`#version 300 es
in vec2 aPos; uniform vec2 uPos; uniform vec2 uSize; out vec2 vQuad;
void main(){ vQuad = aPos; gl_Position = vec4(uPos + aPos * uSize, 0.0, 1.0); }\`;
const FS = \`#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uUvOrigin; uniform vec2 uUvCell; in vec2 vQuad; out vec4 o;
void main(){
  vec2 uv = uUvOrigin + vec2(vQuad.x, 1.0 - vQuad.y) * uUvCell;
  vec4 c = texture(uTex, uv);
  if (c.a < 0.5) discard;
  o = vec4(c.rgb, 1.0);
}\`;
function sh(type, src){ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 0,1, 0,1, 1,0, 1,1]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "aPos");
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
gl.viewport(0, 0, 640, 360);
gl.clearColor(0.063, 0.075, 0.094, 1);
gl.clear(gl.COLOR_BUFFER_BIT);
const u = (n) => gl.getUniformLocation(prog, n);
// Priesterin dominant in der Mitte; Scaling: 3 m = 65 % der 360er-Höhe (k = px/m)
const k = 0.65 * 360 / 3.0;
// Zeichnen fern→nah (offset[1] = z; größeres z steht weiter hinten) — die dominante
// Priesterin (z 0) überdeckt ihre Akolythen wie in der v1-Gruppe.
const drawOrder = [...comp.forgeParts].sort((a, b) => b.offset[1] - a.offset[1]);
for (const p of drawOrder) {
  const img = await createImageBitmap(await (await fetch("/v2/bosses/coven/" + p.atlas)).blob());
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  const dir = Number(new URLSearchParams(location.search).get("dir") ?? 0);
  const frame = Number(new URLSearchParams(location.search).get("frame") ?? 0);
  const col = (dir * p.framesPerDir + frame) % p.cols;
  const row = dir % p.rows;
  gl.uniform2f(u("uUvOrigin"), (p.rect[0] + col * p.cellPx) / img.width, (p.rect[1] + row * p.cellPx) / img.height);
  gl.uniform2f(u("uUvCell"), p.cellPx / img.width, p.cellPx / img.height);
  // NDC: 1 Einheit = 320 px (x) bzw. 180 px (y) bei 640×360
  const w = (p.heightM * k) / 320, h = (p.heightM * k) / 180;
  const cx = (p.offset[0] * k) / 320; // zentriert: offset 0 → Bildmitte
  const cy = -0.78 + (p.offset[1] * k * 0.35) / 180; // Füße unten, z-Offset als Tiefen-Verschiebung
  gl.uniform2f(u("uPos"), cx - w / 2, cy);
  gl.uniform2f(u("uSize"), w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  const px = new Uint8Array(64 * 360 * 4);
  for (let band = 0; band < 10; band++) {
    gl.readPixels(band * 64, 0, 64, 360, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) lit++;
    p.__lit = p.__lit || [];
    p.__lit.push(lit);
  }
  window.__probe.parts.push({ id: p.id, heightM: p.heightM, offset: p.offset, dir, frame, texW: img.width, texH: img.height, uPos: [cx - w / 2, cy], uSize: [w, h], litBands: p.__lit });
}
window.__probe.ready = true;
</script></body></html>`;

async function probe() {
  const t0 = Date.now();
  if (!existsSync(join(OUT, "composition.json"))) throw new Error("erst build ausführen");
  const server = await createServer({ root: REPO, server: { port: PORT, strictPort: true, host: "127.0.0.1" }, logLevel: "silent" });
  await server.listen();
  const actualPort = server.httpServer?.address()?.port ?? PORT;
  const url = `http://127.0.0.1:${actualPort}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const errors = [];
  await ctx.route("**/coven-probe.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
  );
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 640, height: 360 });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(`${url}/coven-probe.html?dir=0&frame=0`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probe && window.__probe.ready, null, { timeout: 30000 });
  const result = await page.evaluate(() => ({ ...window.__probe, parts: window.__probe.parts }));
  log(`Renderer: ${result.rendererString}`);
  if (/SwiftShader|llvmpipe|Software/i.test(result.rendererString)) {
    throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  await page.screenshot({ path: join(EVIDENCE, "probe-coven-forgeparts-dir0-640x360.png") });
  await page.goto(`${url}/coven-probe.html?dir=2&frame=3`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probe && window.__probe.ready, null, { timeout: 30000 });
  await page.screenshot({ path: join(EVIDENCE, "probe-coven-forgeparts-dir2f3-640x360.png") });
  result.jsErrors = errors;
  result.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  writeFileSync(join(EVIDENCE, "probe-coven.json"), JSON.stringify(result, null, 2) + "\n");
  log(`Probe: ${result.parts.length}/3 Parts gerendert, ${errors.length} JS-Fehler → ${join(EVIDENCE, "probe-coven.json")}`);
  await browser.close();
  await server.close();
  if (errors.length) {
    log(`JS-FEHLER: ${errors.join(" | ")}`);
    process.exitCode = 1;
  }
}

const cmd = process.argv[2];
if (cmd === "build") await build();
else if (cmd === "probe") await probe();
else {
  console.error("usage: node scripts/m11-coven-recipes-probe.mjs build|probe");
  process.exit(2);
}
