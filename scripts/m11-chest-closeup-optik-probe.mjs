/**
 * m11-chest-closeup-optik-probe.mjs — Lane m11-render3d-chest-closeup-optik
 * (K1 Vorher-Baseline, K4 Nachher-Probe; IDENTISCHES Skript für beide Tags).
 *
 * Messobjekt: die Truhe in der CLOSEUP-Pose (Board #31019, offener Rest der
 * Lane m11-render3d-sicht-framing-boss-closeup: AD-Befund „flacher
 * Farbverlaufs-Quad, Deckel durchscheinend + breiter als der Korpus,
 * Innenlicht harter gelber Block, keine 1-px-Kontur, kein Kontaktschatten").
 *
 * Aufbau (dist-Build, echte GPU, Muster aus scripts/m11-sicht-framing-boss-probe.mjs,
 * NICHT editiert):
 *   __lf3dSimBind.debugOpenChest() → echte Öffnungs-Kette, dann
 *   sight.setCamera("closeup") + setPose(truhe) + Fokus 0,4 / Dolly 3,2
 *   (metrik-optimaler Stand der Vor-Lane) und Aufnahme bei tOpen + 0,4 s.
 *   Beide Zielauflösungen 1280×720 und 640×360, WAHR gerendert (setResolution).
 *
 * Zwei Messquellen:
 *  A) ATLAS der Bühne (autoritativ für Deckel/Korpus/Innenlicht): DataTexture
 *     `stage.mesh.material.uniforms.uAtlas.value.image.data` (2 Zellen à 128 px,
 *     Zelle 0 = closed, 1 = open). Daraus:
 *       - Deckel-Deckung  = Anteil Deckel-Pixel mit Alpha >= 250
 *       - Deckelbreite / Korpusbreite in Zell-px (Zeilen-Profil)
 *       - Holz-Luma-Bänder im Korpus (8-Bit-Quantisierung, Anteil >= 3 %)
 *       - 1-px-Kontur: Kontrast der äußersten Silhouetten-Zeile/-Spalte je Kante
 *       - Innenlicht: Anteil >= 200 Luma + größter SOLIDER Quadrat-Block >= 240
 *  B) SCREENSHOT (Closeup-Pose, echtes Bild): Truhen-Quad projiziert wie im
 *     Spiel (Matrix-Formel der Vor-Lane-Probe) → Kontaktschatten-Höhe in px
 *     unter dem Korpus (Zentrumsband >= 10 Luma dunkler als das Seitenband
 *     derselben Zeile), Bild-Luma. PNG wird als Abnahme-Bild kopiert.
 *
 * Grenzen (K4-Gate, VOR der K1-Messung festgeschrieben — nicht nachziehen):
 *   Deckel-Deckung >= 99 % · |Deckelbreite − Korpusbreite − 2| <= 1 px ·
 *   >= 3 Holz-Luma-Bänder im Korpus · 1-px-Kontur auf allen 4 Außenkanten ·
 *   Kontaktschatten >= 2 px · kein solider 3×3-Block mit Luma >= 240 ·
 *   echte GPU (kein SwiftShader/llvmpipe) · 0 JS-Fehler.
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-closeup-optik-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
if (TAG !== "vorher" && TAG !== "nachher") {
  console.error("FEHLER: --tag muss vorher|nachher sein");
  process.exit(1);
}

const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-closeup-optik", TAG);
const SHOTS = resolve("shots/abnahme");
const DIST = resolve("dist");

/** Closeup-Pose der Vor-Lane (Metrik-Optimum, AD-verworfen — genau der Shot). */
const FOCUS_Y = 0.4;
const DOLLY = 3.2;
const BURST_S = 0.4;
const CELL = 128;
const RES = [1280, 640];

/** K4-Gate — eingefroren VOR der K1-Messung. */
const GATES = {
  lidCoverageMinPct: 99,
  lidWidthPlusPx: 2,
  lidWidthTolPx: 1,
  woodBandsMin: 3,
  contourAllFourEdges: true,
  shadowMinPx: 2,
  maxSolidLuma240Square: 3, // Gate: größter solider Block < 3×3
  jsErrorsMax: 0,
};

const log = (m) => console.log(`[m11-chest-closeup] ${m}`);

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** PNG → RGB-Rohbytes (ImageMagick, wie die bestehenden Probes). */
function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

// ── A) Atlas-Metriken (2 Zellen à 128 px, RGBA) ─────────────────────────────

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[(s.length / 2) | 0];
}

/** Atlas-Metriken einer Zelle. */
function cellMetrics(data, w, h, cellX0) {
  const px = (x, y) => (y * w + x) * 4; // Zell-lokale Koordinaten
  const at = (x, y) => px(cellX0 + x, y);

  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < CELL; x++) {
      if (data[at(x, y) + 3] > 127) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { empty: true };

  const rows = [];
  for (let y = minY; y <= maxY; y++) {
    let x0 = CELL, x1 = -1;
    for (let x = minX; x <= maxX; x++) if (data[at(x, y) + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    rows.push({ y, x0, x1, w: x1 >= x0 ? x1 - x0 + 1 : 0 });
  }

  // Korpusbreite = Median der Zeilenbreiten im unteren 40 %-Band (Korpus steht
  // dort ohne Deckel-Überstand). Deckelbereich = Zeilen darüber, in denen die
  // Silhouette breiter als der Korpus ist (Deckel-/Kronen-Überstand).
  const contentH = maxY - minY + 1;
  const bodyBand = rows.filter((r) => r.y >= minY + Math.floor(contentH * 0.6) && r.w > 0);
  const bodyWidth = median(bodyBand.map((r) => r.w));
  const lidRows = rows.filter((r) => r.w > bodyWidth + 1);
  const lidWidth = lidRows.length ? Math.max(...lidRows.map((r) => r.w)) : 0;
  const bodyTopRow = lidRows.length ? Math.max(...lidRows.map((r) => r.y)) : minY;

  // Deckel-Region = äußerste Deckelzeilen (von oben bis Korpus-Oberkante +2).
  const lidBand = rows.filter((r) => r.y <= bodyTopRow + 2 && r.w > 0);
  let lidPx = 0, lidOpaque = 0, alphaMin = 255, alphaSum = 0;
  for (const r of lidBand) {
    for (let x = r.x0; x <= r.x1; x++) {
      const a = data[at(x, r.y) + 3];
      if (a <= 127) continue;
      lidPx++;
      alphaSum += a;
      if (a < alphaMin) alphaMin = a;
      if (a >= 250) lidOpaque++;
    }
  }

  // Holz-Luma-Bänder im Korpus: Innenbereich (3 px Abstand zur Silhouette),
  // nur warme Holz-Pixel (r > g > b), Luma ganzzahlig (8 Bit). Ein „Band“ zählt
  // ab 3 % der Holz-Pixel; Metall (b >= r) und Kontur (ink) fallen raus.
  const woodHist = new Array(256).fill(0);
  let woodTotal = 0;
  const innerMargin = 3;
  for (let y = bodyTopRow + innerMargin; y <= maxY - innerMargin; y++) {
    const r = rows.find((q) => q.y === y);
    if (!r || r.w <= 2 * innerMargin) continue;
    for (let x = r.x0 + innerMargin; x <= r.x1 - innerMargin; x++) {
      const i = at(x, y);
      if (data[i + 3] <= 127) continue;
      const R = data[i], G = data[i + 1], B = data[i + 2];
      if (!(R > 30 && R > G + 8 && G >= B)) continue; // Holz, kein Metall
      woodHist[Math.round(luma(R, G, B))]++;
      woodTotal++;
    }
  }
  const woodBands = [];
  for (let v = 0; v < 256; v++) if (woodTotal && woodHist[v] / woodTotal >= 0.03) woodBands.push(v);

  // 1-px-Kontur: äußerste Silhouetten-Zeile/-Spalte je Kante gegen den Ring
  // 3..5 px innen. Kontur vorhanden = Außenkante <= 55 % der Innen-Luma.
  const meanLumaRect = (pred) => {
    let sum = 0, n = 0;
    for (let y = minY; y <= maxY; y++) {
      const r = rows.find((q) => q.y === y);
      if (!r || r.w <= 0) continue;
      for (let x = r.x0; x <= r.x1; x++) {
        if (!pred(x, y, r)) continue;
        const i = at(x, y);
        if (data[i + 3] <= 127) continue;
        sum += luma(data[i], data[i + 1], data[i + 2]); n++;
      }
    }
    return n ? sum / n : 0;
  };
  const edges = {
    top: {
      edge: meanLumaRect((x, y) => y === minY),
      inner: meanLumaRect((x, y) => y >= minY + 3 && y <= minY + 5),
    },
    bottom: {
      edge: meanLumaRect((x, y) => y === maxY),
      inner: meanLumaRect((x, y) => y <= maxY - 3 && y >= maxY - 5),
    },
    left: {
      edge: meanLumaRect((x, y, r) => x === r.x0),
      inner: meanLumaRect((x, y, r) => x >= r.x0 + 3 && x <= r.x0 + 5),
    },
    right: {
      edge: meanLumaRect((x, y, r) => x === r.x1),
      inner: meanLumaRect((x, y, r) => x <= r.x1 - 3 && x >= r.x1 - 5),
    },
  };
  const contour = {};
  for (const [k, v] of Object.entries(edges)) {
    contour[k] = {
      edgeLuma: +v.edge.toFixed(1),
      innerLuma: +v.inner.toFixed(1),
      present: v.inner > 0 && v.edge <= v.inner * 0.55,
    };
  }

  // Innenlicht: Anteil >= 200 Luma (an allen Truhen-Pixeln) und größter
  // SOLIDER Quadrat-Block mit Luma >= 240 („harter gelber/weißer Vollblock“).
  let content = 0, bright = 0;
  const hot = new Uint8Array(CELL * h);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = at(x, y);
      if (data[i + 3] <= 127) continue;
      content++;
      const L = luma(data[i], data[i + 1], data[i + 2]);
      if (L >= 200) bright++;
      if (L >= 240) hot[y * CELL + x] = 1;
    }
  }
  let largestSquare = 0;
  const dp = new Int32Array(CELL * h);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!hot[y * CELL + x]) continue;
      const left = x > 0 ? dp[y * CELL + x - 1] : 0;
      const up = y > 0 ? dp[(y - 1) * CELL + x] : 0;
      const diag = x > 0 && y > 0 ? dp[(y - 1) * CELL + x - 1] : 0;
      const v = 1 + Math.min(left, up, diag);
      dp[y * CELL + x] = v;
      if (v > largestSquare) largestSquare = v;
    }
  }

  return {
    bboxPx: { x0: minX, y0: minY, x1: maxX, y1: maxY, w: maxX - minX + 1, h: contentH },
    bodyWidthPx: bodyWidth,
    lidWidthPx: lidWidth,
    lidWidthMinusBodyPx: lidWidth - bodyWidth,
    bodyTopRowY: bodyTopRow,
    lidPixels: lidPx,
    lidCoveragePct: lidPx ? +((lidOpaque / lidPx) * 100).toFixed(2) : 0,
    lidAlphaMin: lidPx ? alphaMin : 255,
    lidAlphaMean: lidPx ? +(alphaSum / lidPx).toFixed(1) : 0,
    woodBands,
    woodBandCount: woodBands.length,
    contour,
    contourAllEdges: Object.values(contour).every((c) => c.present),
    innerLight: {
      brightPct: content ? +((bright / content) * 100).toFixed(2) : 0,
      largestSolidLuma240SquarePx: largestSquare,
    },
  };
}

// ── B) Screenshot-Metriken (Closeup-Pose) ───────────────────────────────────

/**
 * Kontaktschatten-Beitrag im Bild (anker-frei, K1-Metrik): A = voller Frame,
 * C = DERSELBE Frame mit ausgeblendeten Schatten-Meshes (stage.shadows +
 * stage.contact). Pixel, die A >= 10 Luma dunkler zeigt als C, sind der
 * Schatten-Beitrag im FERTIGEN Bild (nach Post/Bloom). Zeilen mit >= 12
 * solchen Pixeln gelten als Schattenzeile; der größte zusammenhängende Lauf
 * ist die Kontaktschatten-Höhe unter dem Korpus.
 * (Drei Fehlversuche davor — projiziertes Quad, „warme Komponente", A/B ohne
 * Truhen-Mesh — scheiterten an Kamera-Anker bzw. Truhen-Eigenlicht; der
 * reine Schatten-Diff ist davon unabhängig. Lane-Doku, K1.)
 */
function shadowDiff(a, c, w, hgt) {
  const rowCounts = new Array(hgt).fill(0);
  let x0 = w, x1 = -1, y0 = hgt, y1 = -1;
  for (let y = 0; y < hgt; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const la = luma(a[i], a[i + 1], a[i + 2]);
      const lc = luma(c[i], c[i + 1], c[i + 2]);
      if (la > lc - 10) continue;
      rowCounts[y]++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const minPx = 12;
  let best = 0, cur = 0;
  for (let y = 0; y < hgt; y++) {
    if (rowCounts[y] >= minPx) { cur++; if (cur > best) best = cur; }
    else cur = 0;
  }
  return {
    shadowHeightPx: best,
    shadowRowsMinPx: minPx,
    shadowPxTotal: rowCounts.reduce((s, v) => s + v, 0),
    shadowBoxPx: x1 >= 0 ? { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null,
    shadowRowCounts: rowCounts.filter((v) => v > 0).slice(0, 40),
  };
}

function imageStats(img, w, hgt, box) {
  let sum = 0, n = 0, bright = 0;
  const x0 = Math.max(0, Math.round(box.x0)), x1 = Math.min(w, Math.round(box.x1));
  const y0 = Math.max(0, Math.round(box.y0)), y1 = Math.min(hgt, Math.round(box.y1));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 3;
      const L = luma(img[i], img[i + 1], img[i + 2]);
      sum += L; n++;
      if (L >= 200) bright++;
    }
  }
  return n ? { meanLuma: +(sum / n).toFixed(1), brightPct: +((bright / n) * 100).toFixed(1) } : null;
}

// ── Lauf ────────────────────────────────────────────────────────────────────

const result = {
  script: "scripts/m11-chest-closeup-optik-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  lane: "m11-render3d-chest-closeup-optik",
  cards: ["31019"],
  pose: { camera: "closeup", focusY: FOCUS_Y, dolly: DOLLY, burstS: BURST_S },
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  atlas: {},
  shots: {},
  errors: [],
  checks: {},
  pass: false,
};

const distPort = 6480 + Math.floor(Math.random() * 60);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${distBase}/render3d/index.html`)).ok) return; } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitDistReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const W of RES) {
    const H = Math.round((W * 9) / 16);
    const key = `${W}x${H}`;
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
    });
    await page.goto(
      `${distBase}/render3d/index.html?r=three&sim=bind&res=host&sightHideHero=1&sightFocusY=${FOCUS_Y}&sightDolly=${DOLLY}`,
      { waitUntil: "load" },
    );
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    if (!result.rendererString) {
      result.rendererString = rendererString;
      const r = (rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
    }

    const chain = await page.evaluate(() => {
      const hook = window.__lf3dSimBind;
      if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
      return { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length };
    });
    await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
    const slot = await page.evaluate(() => (window.__lf3d?.chest?.slots?.() ?? []).find((x) => x && x.active) ?? null);
    if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
    else {
      await page.evaluate(({ x, z }) => {
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setPose(x, z);
        window.__lf3d.sight.setFocusY?.(0.4);
        window.__lf3d.sight.setDolly?.(3.2);
      }, slot);
    }
    const tOpen = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
    if (tOpen !== null) {
      await page.waitForFunction(
        (target) => (window.__lf3d?.simSource?.animTime?.() ?? -1) >= target,
        tOpen + BURST_S,
        { timeout: 8000, polling: "raf" },
      ).catch(() => {});
    } else {
      await new Promise((r) => setTimeout(r, BURST_S * 1000));
    }
    // Atlas + Truhen-Instanz VOR dem Screenshot lesen: die Truhe despawned
    // bei CHEST_OPENING_TTL_MS (1,6 s); ein 1280er Screenshot dauert > 1 s.
    const probe = await page.evaluate(() => {
      const st = window.__lf3d.chest.stage;
      const tex = st.mesh.material.uniforms.uAtlas.value;
      const img = tex.image ?? tex.source?.data;
      const slots = window.__lf3d.chest.slots();
      const s = (slots ?? []).find((q) => q && q.active);
      if (!s) return { atlas: null, slot: null };
      const m = Array.from(st.mesh.instanceMatrix.array.slice(s.slot * 16, s.slot * 16 + 16));
      return {
        atlas: { w: img.width, h: img.height, data: Array.from(img.data) },
        slot: s,
        inst: {
          x: m[12], y: m[13], z: m[14],
          sx: Math.hypot(m[0], m[1], m[2]),
          sy: Math.hypot(m[4], m[5], m[6]),
        },
        groundY: window.__lf3d.fieldProbe(s.x, s.z).h,
        camera: window.__lf3d.sight.spec?.() ?? null,
        captureSim: window.__lf3d?.simSource?.animTime?.() ?? null,
        cell: tex.image ? null : null,
      };
    });

    const shot = resolve(EVIDENCE, `m11-chest-closeup-${TAG}-${key}.png`);
    await page.screenshot({ path: shot });
    const abnahme = resolve(SHOTS, `m11-chest-closeup-${TAG}-${key}.png`);
    copyFileSync(shot, abnahme);

    let atlasMetrics = null;
    if (probe.atlas) {
      const data = Uint8Array.from(probe.atlas.data);
      atlasMetrics = {
        closed: cellMetrics(data, probe.atlas.w, probe.atlas.h, 0),
        open: cellMetrics(data, probe.atlas.w, probe.atlas.h, CELL),
      };
      if (!result.atlas.WIDTHS) result.atlas = { texture: `${probe.atlas.w}x${probe.atlas.h}`, closed: atlasMetrics.closed, open: atlasMetrics.open };
    }

    const img = rgbOf(shot);
    // C-Frame: NUR die Schatten-Meshes der Bühne ausblenden (Truhe bleibt
    // sichtbar) → der Pixel-Diff A−C ist exakt der Schatten-Beitrag.
    const noShadowShot = resolve(EVIDENCE, `m11-chest-closeup-${TAG}-${key}-ohne-schatten.png`);
    await page.evaluate(() => {
      const st = window.__lf3d.chest.stage;
      st.shadows.visible = false;
      st.contact.visible = false;
    });
    await page.screenshot({ path: noShadowShot });
    await page.evaluate(() => {
      const st = window.__lf3d.chest.stage;
      st.shadows.visible = true;
      st.contact.visible = true;
    });
    const shadow = shadowDiff(img, rgbOf(noShadowShot), W, H);
    if (!shadow.shadowBoxPx) errs.push("kein Schatten-Beitrag im Shot messbar");
    result.shots[key] = {
      shot,
      abnahme,
      noShadowShot,
      chain,
      slot,
      captureSim: probe.captureSim,
      image: imageStats(img, W, H, { x0: 0, y0: 0, x1: W, y1: H }),
      contact: shadow,
      cameraSpec: probe.camera,
      errors: errs,
    };
    result.errors.push(...errs.map((e) => `shot/${key}: ${e}`));
    await context.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

// ── Urteil gegen die eingefrorenen Grenzen ─────────────────────────────────
const o = result.atlas.open ?? null;
const c = result.atlas.closed ?? null;
const shotVals = Object.values(result.shots);
const shotWorst = shotVals.reduce((a, s) => (s.contact && (!a || s.contact.shadowHeightPx < a.contact.shadowHeightPx) ? s : a), null);
result.checks = {
  lidCoverage: !!o && o.lidCoveragePct >= GATES.lidCoverageMinPct,
  lidWidth: !!o && Math.abs(o.lidWidthMinusBodyPx - GATES.lidWidthPlusPx) <= GATES.lidWidthTolPx
    && !!c && Math.abs(c.lidWidthMinusBodyPx - GATES.lidWidthPlusPx) <= GATES.lidWidthTolPx,
  woodBands: !!o && o.woodBandCount >= GATES.woodBandsMin,
  contour: !!o && o.contourAllEdges === GATES.contourAllFourEdges
    && !!c && c.contourAllEdges === GATES.contourAllFourEdges,
  contactShadow: !!shotWorst && shotWorst.contact.shadowHeightPx >= GATES.shadowMinPx,
  noSolidBlock: !!o && o.innerLight.largestSolidLuma240SquarePx < GATES.maxSolidLuma240Square,
  renderer: result.rendererValid,
  jsErrors: result.errors.length <= GATES.jsErrorsMax,
};
result.pass = Object.values(result.checks).every(Boolean);
result.worstShot = shotWorst ? { key: Object.keys(result.shots).find((k) => result.shots[k] === shotWorst), contact: shotWorst.contact } : null;

const out = resolve(EVIDENCE, `m11-chest-closeup-${TAG}.json`);
writeFileSync(out, JSON.stringify(result, null, 2));
log(`JSON: ${out}`);
log(`PASS=${result.pass} checks=${JSON.stringify(result.checks)}`);
if (o) log(`open: ${JSON.stringify({ lidCov: o.lidCoveragePct, lidW: o.lidWidthPx, bodyW: o.bodyWidthPx, d: o.lidWidthMinusBodyPx, bands: o.woodBandCount, contour: o.contourAllEdges, brightPct: o.innerLight.brightPct, solid240: o.innerLight.largestSolidLuma240SquarePx })}`);
if (c) log(`closed: ${JSON.stringify({ lidCov: c.lidCoveragePct, lidW: c.lidWidthPx, bodyW: c.bodyWidthPx, d: c.lidWidthMinusBodyPx, bands: c.woodBandCount, contour: c.contourAllEdges, solid240: c.innerLight.largestSolidLuma240SquarePx })}`);
log(`contact: ${JSON.stringify(Object.fromEntries(shotVals.map((s) => [s.abnahme.split("/").pop(), s.contact?.shadowHeightPx])))}`);
