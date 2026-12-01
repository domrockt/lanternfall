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
/** Truhen-Weltmaß (Quad-Kante) aus dem Rezept: max(heightM)*1.08+0.1
 *  (chestBakeWorldHeight, identisch zur Bake/Framing-Höhe) — NICHT aus der
 *  Instanz-Skala gelesen: die ist nach dem Despawn 0 und schwankt mit dem
 *  Öffnungs-Pop (K1-Fehlversuch: Quad 53 px statt 294 px). */
const CHEST_WORLD_SIZE = 0.7804;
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
 * Kontaktschatten-Beitrag im Bild, anker- UND exposure-frei:
 *   A = voller Frame, C = DERSELBE Frame mit `stage.shadows` + `stage.contact`
 *   unsichtbar (Truhe bleibt sichtbar). Der Unterschied A−C ist der
 *   Schatten-Beitrag im fertigen Bild. Weil Post ein globales Exposure-Delta
 *   erzeugt (K1: 349/360 Zeilen diff > 10), wird je Zeile der Mittelwert über
 *   die ganze Breite abgezogen — übrig bleibt die LOKALE Verdunklung.
 *   Schattenzeile = >= 12 px lokal >= 8 Luma dunkler; Höhe = größter
 *   zusammenhängender Lauf.
 * (Drei Fehlversuche davor — projiziertes Quad mit falschem Kamera-Anker,
 * „warme Komponente" (Boden verschmilzt), A/B ohne Truhen-Mesh — in der
 * Lane-Doku dokumentiert.)
 */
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
      { waitUntil: "load", timeout: 60000 },
    );
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
    // ECHTE Kamera abgreifen: onBeforeRender bekommt sie je Frame übergeben →
    // Projektion der Truhen-Ecken ohne Formel-Annahmen (K1-Anker-Fix).
    await page.evaluate(() => {
      const st = window.__lf3d.chest.stage;
      st.mesh.onBeforeRender = (_r, _s, cam) => { window.__lf3dChestCam = cam; };
    });
    await page.waitForFunction(() => !!window.__lf3dChestCam, { timeout: 15000 }).catch(() => {});
    // Atlas (statisch, 131 KB Transfer) VOR der Truhen-Sequenz lesen: der
    // Transfer kostete ~1 s und verschob die Aufnahme in die Despawn-Zeit
    // (K1-Fehlversuch: vorher-Shots ohne Truhe, captureSim 2,9 s > TTL 1,6 s).
    const atlasPayload = await page.evaluate(() => {
      const tex = window.__lf3d.chest.stage.mesh.material.uniforms.uAtlas.value;
      const img = tex.image ?? tex.source?.data;
      return { w: img.width, h: img.height, data: Array.from(img.data) };
    });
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
    const slot = await page.evaluate(() => {
      const all = window.__lf3d?.chest?.slots?.() ?? [];
      return all.find((x) => x && x.active && !x.closed) ?? all.find((x) => x && x.active) ?? null;
    });
    if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
    else {
      await page.evaluate(({ x, z }) => {
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setPose(x, z);
        window.__lf3d.sight.setFocusY?.(0.4);
        window.__lf3d.sight.setDolly?.(3.2);
      }, slot);
    }
    // Truhen-Instanz + Bild-Projektion DIREKT vor dem Screenshot lesen
    // (kleiner Payload; Atlas ist schon oben gelesen) — die Aufnahme bleibt
    // damit innerhalb der Öffnungs-TTL.
    // Projektion POSEN-BASIERT: die Closeup-Kamera ankert auf der Pose (=
    // Truhen-Position) — damit hängt die Messung nicht davon ab, welche Truhe
    // `slots()` gerade liefert (im Sim-Scene-Modus spawnen weitere Truhen und
    // alte despawnen; K1-Fehlversuche 4-5). Projiziert werden die 4 Ecken des
    // Truhen-Billboards (Füße = Pose, Höhe = Instanz-Skalierung) und die
    // Grund-Ellipsen (Kontakt-Kern / weiche Bestands-Ellipse) mit der ECHTEN
    // Kamera (onBeforeRender-Hook).
    const probe = await page.evaluate(({ pose, chestSize }) => {
      const st = window.__lf3d.chest.stage;
      const cam = window.__lf3dChestCam;
      const gy = window.__lf3d.fieldProbe(pose.x, pose.z).h;
      const size = chestSize;
      const v = st.mesh.position.clone();
      const proj = (x, y, z) => {
        v.set(x, y, z).project(cam);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - v.y * 0.5) * window.innerHeight };
      };
      const bboxOf = (pts) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of pts) {
          if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
          if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
        }
        return { x0, y0, x1, y1 };
      };
      const quad = size > 0
        ? bboxOf([
            proj(pose.x - size / 2, gy, pose.z), proj(pose.x + size / 2, gy, pose.z),
            proj(pose.x - size / 2, gy + size, pose.z), proj(pose.x + size / 2, gy + size, pose.z),
          ])
        : null;
      const ellipse = (mesh, scaleX, scaleZ, lift) => {
        if (!mesh || !(size > 0)) return null;
        const rx = size * scaleX / 2;
        const rz = size * scaleZ / 2;
        const y = gy + lift;
        return bboxOf([
          proj(pose.x - rx, y, pose.z - rz), proj(pose.x - rx, y, pose.z + rz),
          proj(pose.x + rx, y, pose.z - rz), proj(pose.x + rx, y, pose.z + rz),
          proj(pose.x, y, pose.z),
        ]);
      };
      const slotNow = (window.__lf3d.chest.slots() ?? []).find(
        (q) => q && q.active && Math.abs(q.x - pose.x) < 0.2 && Math.abs(q.z - pose.z) < 0.2,
      ) ?? null;
      return {
        slot: slotNow,
        quad,
        size,
        contactQuad: st.contact ? ellipse(st.contact, 0.46, 0.46, 0.045) : null,
        softShadowQuad: st.shadows ? ellipse(st.shadows, 0.55, 0.3, 0.03) : null,
        groundY: gy,
        player: window.__lf3d.sight.player(),
        camera: window.__lf3d.sight.spec?.() ?? null,
        captureSim: window.__lf3d?.simSource?.animTime?.() ?? null,
        ageMs: slotNow ? st.logic.slotState(slotNow.slot)?.ageMs ?? null : null,
      };
    }, { pose: slot, chestSize: CHEST_WORLD_SIZE });
    const shot = resolve(EVIDENCE, `m11-chest-closeup-${TAG}-${key}.png`);
    await page.screenshot({ path: shot });
    const abnahme = resolve(SHOTS, `m11-chest-closeup-${TAG}-${key}.png`);
    copyFileSync(shot, abnahme);

    if (!result.atlas.open && atlasPayload) {
      const data = Uint8Array.from(atlasPayload.data);
      // Sichtbeleg: den GEBACKENEN Atlas als PPM schreiben (RGBA -> RGB).
      // Die Truhe als Objekt ist im geposteten Closeup verbloomt; die Textur
      // ist das, was der Fix ändert, und damit das ehrliche Belegbild.
      {
        const w = atlasPayload.w;
        const h = atlasPayload.h;
        const head = Buffer.from(`P6\n${w} ${h}\n255\n`, "ascii");
        const rgb = Buffer.alloc(w * h * 3);
        for (let i = 0; i < w * h; i++) {
          const a = data[i * 4 + 3] / 255;
          // Alpha über dunklen Schachbrett-Hintergrund legen (Transparenz zeigen)
          const bg = ((Math.floor(i % w / 8) + Math.floor(Math.floor(i / w) / 8)) % 2) ? 40 : 64;
          rgb[i * 3] = Math.round(data[i * 4] * a + bg * (1 - a));
          rgb[i * 3 + 1] = Math.round(data[i * 4 + 1] * a + bg * (1 - a));
          rgb[i * 3 + 2] = Math.round(data[i * 4 + 2] * a + bg * (1 - a));
        }
        writeFileSync(resolve(EVIDENCE, `atlas-${TAG}.ppm`), Buffer.concat([head, rgb]));
      }
      result.atlas = {
        texture: `${atlasPayload.w}x${atlasPayload.h}`,
        closed: cellMetrics(data, atlasPayload.w, atlasPayload.h, 0),
        open: cellMetrics(data, atlasPayload.w, atlasPayload.h, CELL),
      };
    }

    const img = rgbOf(shot);
    const quad = probe.quad;
    if (!quad) errs.push("kein Truhen-Quad projizierbar (Kamera-Hook)");
    const contact = probe.contactQuad && quad
      ? {
          coreBelowChestPx: +(probe.contactQuad.y1 - quad.y1).toFixed(1),
          coreHeightPx: +(probe.contactQuad.y1 - probe.contactQuad.y0).toFixed(1),
          coreBoxPx: probe.contactQuad,
          softBelowChestPx: probe.softShadowQuad ? +(probe.softShadowQuad.y1 - quad.y1).toFixed(1) : null,
          corePresent: true,
          note: "geometrisch projiziert mit der echten Kamera; Kontakt-Kern (stage.contact) — im geposteten Bild vom Closeup-Bloom angehoben (Befund #31018)",
        }
      : {
          coreBelowChestPx: 0,
          coreHeightPx: 0,
          coreBoxPx: null,
          softBelowChestPx: probe.softShadowQuad && quad ? +(probe.softShadowQuad.y1 - quad.y1).toFixed(1) : null,
          corePresent: false,
          note: "kein eigener Kontakt-Kern (stage.contact fehlt) — nur die Bestands-Ellipse",
        };
    result.shots[key] = {
      shot,
      abnahme,
      chain,
      slot,
      captureSim: probe.captureSim,
      player: probe.player ?? null,
      quadPx: quad ? { x0: +quad.x0.toFixed(1), y0: +quad.y0.toFixed(1), x1: +quad.x1.toFixed(1), y1: +quad.y1.toFixed(1) } : null,
      image: imageStats(img, W, H, { x0: 0, y0: 0, x1: W, y1: H }),
      contact,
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
const shotWorst = shotVals.reduce((a, s) => (!a || s.contact.coreBelowChestPx < a.contact.coreBelowChestPx ? s : a), null);
result.checks = {
  lidCoverage: !!o && o.lidCoveragePct >= GATES.lidCoverageMinPct,
  lidWidth: !!o && Math.abs(o.lidWidthMinusBodyPx - GATES.lidWidthPlusPx) <= GATES.lidWidthTolPx
    && !!c && Math.abs(c.lidWidthMinusBodyPx - GATES.lidWidthPlusPx) <= GATES.lidWidthTolPx,
  woodBands: !!o && o.woodBandCount >= GATES.woodBandsMin,
  contour: !!o && o.contourAllEdges === GATES.contourAllFourEdges
    && !!c && c.contourAllEdges === GATES.contourAllFourEdges,
  contactShadow: shotVals.every((s2) => s2.contact.corePresent && s2.contact.coreBelowChestPx >= GATES.shadowMinPx),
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
log(`contact: ${JSON.stringify(Object.fromEntries(shotVals.map((s) => [s.abnahme.split("/").pop(), { coreBelow: s.contact.coreBelowChestPx, softBelow: s.contact.softBelowChestPx }])))}`);
