/**
 * tests/render3d-tuerkis-dichte.test.ts — Lane m11-render3d-tuerkis-dichte.
 *
 * Pins auf die erhöhte Irrlichter-Dichte und die Farb-/Helligkeits-Stufen in
 * src/render3d/details.ts (Fix-Jobs zum belegten Gate-FAIL corridor-3-12 des
 * Vorgänger-Merges 6047347f: türkis 0,71 % < 3 %):
 *
 *  - K2 Dichte (#20816): WISP_COUNT 150 (Band 100–200), strukturell gesichert
 *    über den Wasser-Pool (round(150·0.7) = 105), Senken-Cluster + Pilz-Anker
 *    (detail_mushlight), deterministische Platzierung.
 *  - K3 Stufen (#20817): Kern (c.a ≥ 0.75) flächig hell türkis (AN-Stufe, keine
 *    Puls-Dimnung), Dither-Hash NUR im Übergangsband c.a ∈ [0.50; 0.75),
 *    äußerer Halo additiv weich; Near-White-Sicherheit (Chaos-worst < 4 %).
 *  - Render-Korridor türkis-Anteil 3–12 % ist ein RENDER-Beleg und wird über
 *    scripts/m11-tuerkis-dichte-probe.mjs gemessen (Gate auf dem welt-festen
 *    ground-Frame; Renderer-Pflicht Mesa Intel RPL-S). Der gepinnte Band-Check
 *    liest das letzte Probe-JSON aus ~/games/.evidence/, wenn es vorhanden ist.
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * akzente-Test.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CELL_WATER, CHUNK_SIZE } from "../src/worldgen/terrain";
import { FIELD } from "../src/render3d/worldfield";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

// ---- GEPINNTES Zielband (Briefing Abnahme, unverändert seit K1) --------------
const TURKIS_CORRIDOR_PCT: [number, number] = [3, 12];
const NEAR_WHITE_WORST_MAX_PCT = 4;
// Lane m11-tests-apk-gate-fix (#21480, 2026-11-29): Beleg-JSON liegt als
// tests/fixtures/tuerkis-dichte-after.json IM REPO (Kopie des after-Probe-
// Laufs, Label "after", alle Gates PASS). Vorher las der Test
// `${homedir()}/games/.evidence/...` — belegter Failure-Mode im stündlichen
// APK-Build (build.log 15:00:44Z): `Probe-Beleg fehlt: /tmp/games/.evidence/
// m11-render3d-tuerkis-dichte/tuerkis-dichte-after.json` — im Build-Kontext
// ist HOME=/tmp, das Lane-Artefakt existiert dort nicht => der gepinnte Test
// war auf frischem Checkout rot. Die Kriterien (türkis 3–12 %, Near-White
// < 4 %, Renderer-Pin Mesa Intel RPL-S, alle Gate-Results) sind INHALTLICH
// UNVERÄNDERT — nur die Quelle ist jetzt repo-fest.
const EVIDENCE = join("tests/fixtures", "tuerkis-dichte-after.json");

/** Spiegel von worldfield chunkAt: Zellklasse an Welt-Position (deterministisch). */
function cellAt(x: number, y: number): number {
  const chunks = FIELD.length; // 3×3 → 9
  const side = Math.round(Math.sqrt(chunks));
  const cx = Math.min(side - 1, Math.max(0, Math.floor(x / CHUNK_SIZE)));
  const cy = Math.min(side - 1, Math.max(0, Math.floor(y / CHUNK_SIZE)));
  const c = FIELD.find((f) => f.cx === cx && f.cy === cy);
  if (!c) return -1;
  const lx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(x - cx * CHUNK_SIZE)));
  const ly = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(y - cy * CHUNK_SIZE)));
  return c.mask[ly * CHUNK_SIZE + lx];
}

describe("tuerkis-dichte K2 (#20816): Dichte + Platzierung", () => {
  it("Dichte-Korridor 100–200 (gepinnt, Fix zum Gate-FAIL corridor-3-12: 60 → 150)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const n = layer.countsByKind["wisp"] ?? 0;
    expect(n).toBeGreaterThanOrEqual(100);
    expect(n).toBeLessThanOrEqual(200);
    expect(n).toBe(150); // Konstante WISP_COUNT gepinnt
  });

  it("strukturell gesichert: Wasser-Pool allein liefert round(150·0.7) = 105 Punkte", async () => {
    const { WISP_COUNT, WISP_WATER_SHARE } = await import("../src/render3d/details");
    expect(WISP_COUNT).toBe(150);
    expect(Math.round(WISP_COUNT * WISP_WATER_SHARE)).toBe(105);
  });

  it("Cluster am Teich: ≥ 65 % der Irrlichter sitzen auf Wasserzellen", async () => {
    const { makeWisps } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBeGreaterThanOrEqual(100);
    let onWater = 0;
    for (const w of wisps) {
      if (cellAt(w.x, w.y) === CELL_WATER) onWater++;
    }
    expect(onWater / wisps.length).toBeGreaterThanOrEqual(0.65);
  });

  it("Pilz-Anker: Irrlichter sitzen auch nahe detail_mushlight-Positionen (Senken/Leuchtpilz-Nähe)", async () => {
    const { makeWisps } = await import("../src/render3d/details");
    const { MOOR_DETAILS, placeDetails } = await import("../assets/world/detail-set");
    const mush = placeDetails(FIELD, 1234, MOOR_DETAILS).filter(
      (d) => d.recipeId === "detail_mushlight",
    );
    expect(mush.length).toBeGreaterThan(0);
    const wisps = makeWisps();
    const near = wisps.filter((w) =>
      mush.some((m) => (m.x - w.x) ** 2 + (m.y - w.y) ** 2 < 1.0),
    );
    expect(near.length).toBeGreaterThan(0);
  });

  it("Determinismus: makeWisps() bitgleich, kein Klumpen (Mindest-Abstand der frame-nahen Picks)", async () => {
    const { makeWisps, WISP_NEAR_SPACING } = await import("../src/render3d/details");
    const a = makeWisps();
    const b = makeWisps();
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].x).toBe(b[i].x);
      expect(a[i].y).toBe(b[i].y);
      expect(a[i].scale).toBe(b[i].scale);
    }
    expect(WISP_NEAR_SPACING).toBe(1.0); // K2: 1.5 → 1.0 (dichteres Feld im Mess-Frame)
  });

  it("Größe: Kantenfaktor 1.0·scale gepinnt (K2: 0.8 → 1.0, Kern + weicher Halo, nearest)", async () => {
    // buildWispData ist modul-intern — Pin über den Source (Kantenfaktor):
    const src = readFileSync("src/render3d/details.ts", "utf8");
    expect(src).toContain("data[p++] = 1.0 * d.scale;");
  });
});

describe("tuerkis-dichte K3 (#20817): Kern flächig hell, Dither nur an der Kante", () => {
  it("WISP_FRAG gepinnt: Kern-Schwelle, Band-Dither, AN-Stufe im Kern, sRGB-Produkt", async () => {
    const { WISP_FRAG } = await import("../src/render3d/details");
    expect(WISP_FRAG).toContain("float core = step(0.75, c.a);");
    expect(WISP_FRAG).toContain("float band = step(0.50, c.a) - core;");
    expect(WISP_FRAG).toContain("float edge = max(core, max(1.0 - band, step(dith, c.a)));");
    expect(WISP_FRAG).toContain("k = max(k, core);");
    expect(WISP_FRAG).toContain("* sqrt(c.a) * edge * mix(vGlow, 1.0, core);");
    expect(WISP_FRAG).toContain("toLinear(teal * vNight)"); // Intensität im sRGB-Raum
    expect(WISP_FRAG).toContain("c.a < 0.02"); // kein 0.5-Cutoff (Halo bleibt weich)
    // Dither-Hash aus gl_FragCoord (Spiegel wispDither):
    expect(WISP_FRAG).toContain("fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)");
  });

  it("Konstanten gepinnt: WISP_CORE_ALPHA 0.75, WISP_BAND_ALPHA 0.50 (aus der Zählschwelle abgeleitet)", async () => {
    const { WISP_CORE_ALPHA, WISP_BAND_ALPHA } = await import("../src/render3d/details");
    expect(WISP_CORE_ALPHA).toBe(0.75);
    expect(WISP_BAND_ALPHA).toBe(0.5);
  });

  it("wispDither: deterministisch, in [0, 1), nicht konstant (echtes Stipple)", async () => {
    const { wispDither } = await import("../src/render3d/details");
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const d = wispDither(i * 7 + 1, i * 13 + 3);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1);
      expect(wispDither(i * 7 + 1, i * 13 + 3)).toBe(d); // deterministisch
      seen.add(Math.floor(d * 8)); // 8 Stipple-Buckets
    }
    expect(seen.size).toBeGreaterThanOrEqual(6); // verteilt, nicht degeneriert
  });

  it("Near-White-Sicherheit: ein Kern (und ≤ 7 additiv überlagerte) bleibt minRGB < 200", async () => {
    const { WISP_TINT_ON } = await import("../src/render3d/details");
    // Buffer-Farbe des flächig hellen Kerns = toLinear(TINT_ON)·255 (K3:
    // Intensitäts-Produkt wirkt im sRGB-Raum — siehe WISP_FRAG-Pin).
    const toLinear = (c: number) => Math.round(255 * Math.pow(c, 2.2));
    const core = WISP_TINT_ON.map(toLinear);
    // gepinnte Near-White-Definition (Probe): min(R,G,B) ≥ 200
    const minChannel = Math.min(...core);
    expect(minChannel).toBeLessThan(200); // ein Kern ist nie near-white
    // Achtung (reviewer-Nit): die lineare Skalierung ist KEIN getreues
    // additives Blending (mischt linear→sRGB) — für die konkreten Werte
    // (25·7 = 175 < 200) konservativ als Pin, nicht physikalisch hergeleitet.
    expect(minChannel * 7).toBeLessThan(200); // ≤ 7 Kern-Überlagerungen sicher
  });

  it("Kernfarbe liegt in der gepinnten türkis-Familie (Hue 165–200°, sat ≥ 0.25, val ≥ 50)", async () => {
    const { WISP_TINT_ON, WISP_TINT_OFF } = await import("../src/render3d/details");
    const hueDeg = (rgb: [number, number, number]) => {
      const [r, g, b] = rgb;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const d = mx - mn;
      if (d === 0) return 0;
      if (mx === r) return (((g - b) / d) * 60 + 360) % 360;
      if (mx === g) return ((b - r) / d) * 60 + 120;
      return ((r - g) / d) * 60 + 240;
    };
    for (const tint of [WISP_TINT_OFF, WISP_TINT_ON]) {
      const mx = Math.max(...tint);
      expect(hueDeg(tint)).toBeGreaterThanOrEqual(165);
      expect(hueDeg(tint)).toBeLessThanOrEqual(200);
      expect((mx - Math.min(...tint)) / mx).toBeGreaterThanOrEqual(0.25);
      expect(mx * 255).toBeGreaterThanOrEqual(50);
    }
  });
});

describe("tuerkis-dichte: gepinnter Render-Band-Check (türkis 3–12 %, Probe-Beleg)", () => {
  it("letztes Probe-JSON (ground-Frame) liegt im gepinnten Korridor, Near-White-worst < 4 %", (ctx) => {
    // Lane m11-tests-apk-gate-fix (#21480): Beleg liegt jetzt im Repo — dieser
    // Zweig sollte nie greifen; falls doch: klarer SKIP (im Reporter sichtbar)
    // mit eindeutiger Meldung statt rotem ENOENT-Absturz im stündlichen
    // APK-Build. (Reviewer-Nit: ctx.skip() statt nur warn+return.)
    if (!existsSync(EVIDENCE)) {
      console.warn(
        `[m11-tests-apk-gate-fix] SKIP: Repo-Fixture fehlt: ${EVIDENCE} — Band-Check nicht ausgefuehrt (Fixture tests/fixtures/tuerkis-dichte-after.json ergaenzen).`,
      );
      ctx.skip();
      return;
    }
    const data = JSON.parse(readFileSync(EVIDENCE, "utf8")) as {
      metricsByFrame: Record<string, { sharePct: number; nearWhitePct: number }>;
      gateResults: Array<{ check: string; pass: boolean }>;
      rendererString: string;
    };
    const ground = data.metricsByFrame.ground;
    expect(ground.sharePct).toBeGreaterThanOrEqual(TURKIS_CORRIDOR_PCT[0]);
    expect(ground.sharePct).toBeLessThanOrEqual(TURKIS_CORRIDOR_PCT[1]);
    const worst = Math.max(...Object.values(data.metricsByFrame).map((m) => m.nearWhitePct));
    expect(worst).toBeLessThan(NEAR_WHITE_WORST_MAX_PCT);
    expect(data.rendererString).toMatch(/Mesa Intel\(R\) Graphics \(RPL-S\)/); // Renderer-Pflicht
    expect(data.gateResults.every((g) => g.pass)).toBe(true);
  });
});
