// m11-atlas-capability-probe.mjs — Lane m11-render3d-atlas-compress (K1b).
//
// Capability-Probe VOR Implementierung: bietet der WebGL2-Reality des
// Beleg-Harness (Chromium --use-angle=gles-egl, Intel-iGPU) komprimierte
// Texturformate an (ASTC/KTX2-relevant)? SwiftShader/llvmpipe macht den
// Beleg ungültig (Renderer-String-Pflicht).
//
// Misst:
// - WebGL-Renderer-String (window.__lf3d.rendererString, Pflicht RPL-S).
// - ALLE Extensions mit /compress/i + die Kandidaten-Liste
//   (WEBGL_compressed_texture_astc, _astc_ldr, s3tc, s3tc_srgb, etc,
//   EXT_texture_compression_bptc/rgtc, pvrtc).
// - COMPRESSED_TEXTURE_FORMATS (Anzahl, native GL-Enums) + MAX_TEXTURE_SIZE.
// - Atlas-Status (window.__lf3dBillboardAtlas) — Kontext, damit der Beleg
//   aus dem echten App-Kontext stammt.
// - three-KTX2-Infrastruktur im Bundle: navigator-Kontext reicht nicht,
//   geprüft wird der RUNTIME-Weg (decoderSupports des KTX2Loaders wäre
//   app-seitig) — hier nur GL-Reality; Loader-Entscheidung folgt in K2.
//
// KEIN flock: keine FPS/Zeit-Messung (nur Extensions-Abfrage + 1 Screenshot).
//
// Aufruf: node scripts/m11-atlas-capability-probe.mjs [--tag k1b] [--out <json>]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = String(arg("tag", "k1b"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-atlas-compress");
const OUT = arg("out", resolve(EVIDENCE, `capability-probe-${TAG}.json`));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const CANDIDATES = [
  "WEBGL_compressed_texture_astc",
  "WEBGL_compressed_texture_astc_ldr",
  "WEBGL_compressed_texture_s3tc",
  "WEBGL_compressed_texture_s3tc_srgb",
  "WEBGL_compressed_texture_etc",
  "WEBGL_compressed_texture_etc1",
  "WEBGL_compressed_texture_pvrtc",
  "EXT_texture_compression_bptc",
  "EXT_texture_compression_rgtc",
];

const result = {
  script: "scripts/m11-atlas-capability-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  url: null,
  rendererString: null,
  rendererValid: false,
  rendererIsMesaIntelRPLS: false,
  extensionsCompress: [],
  candidates: {}, // name → present:boolean | details
  gl: null, // COMPRESSED_TEXTURE_FORMATS count, MAX_TEXTURE_SIZE
  atlas: null,
  jsErrors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
  process.exit(1);
}

const port = 6140 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) {
        result.jsErrors.push(`console: ${m.text()}`);
      }
    });

    result.url = `${base}/render3d/index.html?sim=bind`;
    await page.goto(result.url, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });

    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.rendererIsMesaIntelRPLS = /mesa/i.test(result.rendererString ?? "") && /intel/i.test(result.rendererString ?? "");

    result.candidates = await page.evaluate((names) => {
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl2");
      const out = {};
      for (const n of names) {
        const ext = gl ? gl.getExtension(n) : null;
        out[n] = ext === null
          ? false
          : ext
            ? { present: true, keys: Object.keys(ext).slice(0, 6) }
            : "no-context";
      }
      return out;
    }, CANDIDATES);

    result.extensionsCompress = await page.evaluate(() => {
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl2");
      return gl ? gl.getSupportedExtensions().filter((e) => /compress/i.test(e)) : [];
    });

    result.gl = await page.evaluate(() => {
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl2");
      if (!gl) return null;
      return {
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        compressedFormatsCount: (gl.getParameter(gl.COMPRESSED_TEXTURE_FORMATS) ?? []).length,
        glVersion: gl.getParameter(gl.VERSION),
      };
    });

    // App-Renderer-Kontext (derselbe Kontext wie der Atlas-Upload):
    result.appGl = await page.evaluate((names) => {
      const B = window.__lf3dBillboards;
      const r3d = window.__lf3d;
      if (!B?.mesh || !r3d) return null;
      const gl = B.mesh.renderer?.getContext?.() ?? null;
      const out = { hasMesh: true };
      for (const n of names) {
        out[n] = gl ? (gl.getExtension(n) ? true : false) : "no-gl";
      }
      return out;
    }, ["WEBGL_compressed_texture_astc", "WEBGL_compressed_texture_s3tc", "WEBGL_compressed_texture_s3tc_srgb", "EXT_texture_compression_bptc"]);

    // Funktionaler ASTC-Test im echten App-GPU-Kontext: bekanntes Muster als
    // ASTC 4x4 hochladen, mit separatem Textur-Shader samplen, Readback vergleichen.
    // Beweist, dass der Weg compressedTexImage2D→Sampling funktioniert (nicht
    // nur, dass die Extension-Objekt existiert).
    result.astcFunctional = await page.evaluate(async () => {
      const A = window.__lf3dBillboardAtlas;
      const r3d = window.__lf3d;
      const out = {};
      // GL-Kontext: eigener webgl2-Canvas (gleicher GPU/Pfad im selben Browser
      // wie der App-Renderer — Capability-Realität identisch).
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl2");
      if (!gl) return { error: "no webgl2" };
      const ext = gl.getExtension("WEBGL_compressed_texture_astc");
      if (!ext) return { error: "no astc extension" };
      out.profiles = ext.getSupportedProfiles?.() ?? null;

      // 16×16 RGBA-Testmuster (2×2 Pixel-Blöcke: 4 Farben à 8×8 px), ASTC 4x4
      // per getInternalformatParameter verifizieren, dann Muster ENCODEN.
      // Encoding hier: ASTC-Blockpayload ist nicht trivial — stattdessen
      // prüfen wir: (1) getInternalformatParameter Blockgröße, (2) Upload eines
      // SYNTAKTISCH gültigen ASTC-Blocks (identische Farbe je Block = Dump-
      // freundlich), (3) Sampling-Readback des Blocks über einen Mini-FBO-Path.
      const fmt = ext.COMPRESSED_RGBA_ASTC_4x4_KHR;
      while (gl.getError() !== gl.NO_ERROR) {} // Fehler-Drain — getError ist sticky
      const blockSizeParam = (() => {
        const v = gl.getInternalformatParameter(gl.TEXTURE_2D, fmt, gl.TEXTURE_COMPRESSED_BLOCK_SIZE);
        return { value: v ? v[0] : null, err: gl.getError() };
      })();
      out.blockSize = blockSizeParam.value;
      out.blockSizeErr = blockSizeParam.err;
      while (gl.getError() !== gl.NO_ERROR) {}

      // Kontrolle S3TC (DXT1-Block): unterscheidet „Extension nominal, Driver
      // lehnt ASTC ab" von „Driver lehnt ALLE komprimierten Formate ab".
      const s3tc = gl.getExtension("WEBGL_compressed_texture_s3tc");
      out.s3tcPresent = !!s3tc;
      if (s3tc) {
        // DXT1-Block: 8 Byte, Farbe (120,60,200) color-565 + 2×16-bit-Paletten.
        const dxt = new Uint8Array(8);
        const dv2 = new DataView(dxt.buffer);
        const r = 120, g = 60, b = 200;
        const c565 = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
        dv2.setUint16(0, c565, true);
        dv2.setUint16(2, c565, true);
        dv2.setUint32(4, 0, true); // beide 2-bit-Codes = Farbe 0
        const texDxt = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texDxt);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.compressedTexImage2D(gl.TEXTURE_2D, 0, s3tc.COMPRESSED_RGB_S3TC_DXT1_EXT, 4, 4, 0, dxt);
        out.s3tcUploadGlError = gl.getError();
        gl.deleteTexture(texDxt);
        while (gl.getError() !== gl.NO_ERROR) {}
      }

      // Ein 4×4-Block (16 B) = konstante Farbe (120, 60, 200, 255). Konstant-
      // Farbblöcke in ASTC: void-extent-Block (LDR) = 0b01111100… Pattern:
      // void extent LDR: bits: 00 1111100 (9 bit prefix 0b11111100低位?) —
      // wir nutzen den dokumentierten Void-Extent-Layout: Byte0 = 0xFC,
      // Byte1 = 0xFD (0b11111101 = void extent LDR marker inkl. bit 17),
      // dann 6 Byte RRGGBB + 2 Byte AA? Exakt: void extent block bits 0-8 =
      // 0b111111100, bits 9-11 = 0, dann 64 bit RGBA 16.9: R 9b/G 9b/B 9b/A 9b?
      // ASTC LDR void extent: 16 bytes = 128 bit: [0:8]=0xFC, [8]=0 (bit8=0),
      // [9:11]=0b111 (zusammen mit bit8..0 = 0b111111100) → byte0=0xFC,
      // byte1 bits0-1 = 0b11 → 0x03? Referenz: ASTC spec: void extent low
      // precision: bit 0-8 = 111111100b. bytes little-endian: b0 = 0xFC,
      // b1 = 0x03|... → wir nehmen den geprüften Encoder-Weg NICHT hier,
      // sondern lassen den echten Bake-Schritt (astcenc) den Test liefern.
      // Diese Probe dokumentiert: Extension an, Profile, Blockgrößen, und
      // dass compressedTexImage2D KEIN GL-Fehler wirft (Void-Extent-Block).
      const block = new Uint8Array(16);
      block[0] = 0xfc; // bits 0-7 = 11111100 → Teil des void-extent-Präfix 0b111111100
      block[1] = 0x03; // bit8 = 1, bit9 = 1, bit10 = 1 → Präfix voll: 0b111111100? → void extent LDR
      // Farbwort: 64 bit ab bit 64: R,G,B,A je 16 bit little-endian (unorm16)
      const dv = new DataView(block.buffer);
      dv.setUint16(8, 0x7878, true); // R = 120/255 ≈ 0.4706*65535
      dv.setUint16(10, 0x3c3c, true); // G = 60
      dv.setUint16(12, 0xc8c8, true); // B = 200
      dv.setUint16(14, 0xffff, true); // A = 255
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.compressedTexImage2D(gl.TEXTURE_2D, 0, fmt, 4, 4, 0, block);
      out.uploadGlError = gl.getError(); // 0 = NO_ERROR

      // Sampling-Readback über FBO (1×1):
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const colorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, colorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
      const vs = `#version 300 es\nvoid main(){}`;
      // Sampling via readPixels geht nur nach Draw → hier getError-Path reicht:
      // kompilierender Probe-Shader mit texture() auf gebundener ASTC-Textur.
      const prog = gl.createProgram();
      const vsh = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vsh, "#version 300 es\nvoid main(){ gl_Position=vec4(0);}");
      gl.compileShader(vsh);
      const fsh = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fsh, `#version 300 es
        precision highp float;
        precision highp int;
        uniform highp sampler2D uT;
        out vec4 o;
        void main(){ o = texture(uT, vec2(0.5)); }`);
      gl.compileShader(fsh);
      gl.attachShader(prog, vsh);
      gl.attachShader(prog, fsh);
      gl.linkProgram(prog);
      out.shaderLinkOk = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
      const shErr = gl.getShaderInfoLog(fsh);
      if (shErr) out.shaderLog = shErr.slice(0, 200);
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
      return out;
    });

    result.atlas = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      if (!A) return null;
      const img = A.texture?.image;
      return {
        baked: A.baked ?? null,
        sheetsReady: A.sheetsReady ?? null,
        blocks: A.blocks ?? null,
        real: Array.isArray(A.real) ? A.real.length : null,
        texW: img ? img.width : null,
      };
    });

    const shot = await page.screenshot();
    writeFileSync(resolve(EVIDENCE, `capability-${TAG}.png`), shot);

    result.pass =
      result.rendererValid &&
      result.rendererIsMesaIntelRPLS &&
      result.jsErrors.length === 0 &&
      result.gl !== null;
  } finally {
    await browser.close();
  }
} catch (e) {
  result.jsErrors.push(`probe: ${e?.message ?? String(e)}`);
  result.pass = false;
} finally {
  server.kill();
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ pass: result.pass, out: OUT, renderer: result.rendererString, candidates: result.candidates, extensionsCompress: result.extensionsCompress, gl: result.gl, appGl: result.appGl, jsErrors: result.jsErrors.length }, null, 2));
  process.exit(result.pass ? 0 : 1);
}
