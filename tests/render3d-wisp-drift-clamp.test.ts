/**
 * Lane m11-render3d-wisp-drift-clamp (K3) — Wisp-Drift nahe Ruinen-Ankern
 * clampen. Befund der AD-Recheck-Abnahme (wisp-nah-ruinen-recheck 4/5,
 * Nachbessern 1): gerendert driftet der Wisp bis ~0.7 m horizontal vom
 * Ruinen-Anker weg (K1-Probe: boundCountMin 0 an allen 4 Ankern,
 * centerDistMax ~1.0 m) — der Kontaktbogen "Wisp am Anker" verliert das Ziel.
 *
 * Fix (K2): nahe Anker (≤ 1.0 m) Drift-Amplitude × WISP_ANCHOR_CLAMP_MIN
 * (Rest-Auslenkung ≤ 0.3 m), weicher Smoothstep auf 1.0 ab 1.4 m, plus
 * radiale Basis-Anziehung (buildWispData) — Gesamt-Auslenkung vom Anker
 * (centerDist) ≤ 0.3 m. Erhalt: Drift-Formel, Sprites, Tönung, Kern/Halo und
 * die makeWisps-Basis bleiben bitgleich; Wisps fern von Ankern exakt
 * unverändert (k = 1, dx = dz = 0).
 */
import { describe, expect, it } from "vitest";

const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

describe("wisp-drift-clamp K2: Clamp-Fenster (wispAnchorClampK)", () => {
  it("In Anker-Nähe (≤ 1.0 m) gilt der Mindest-Multiplikator, ab 1.4 m volle Drift", async () => {
    const { wispAnchorClampK, WISP_ANCHOR_CLAMP_MIN, WISP_ANCHOR_CLAMP_NEAR_M, WISP_ANCHOR_CLAMP_FAR_M } =
      await import("../src/render3d/details");
    expect(WISP_ANCHOR_CLAMP_NEAR_M).toBe(1.0);
    expect(WISP_ANCHOR_CLAMP_FAR_M).toBe(1.4);
    expect(wispAnchorClampK(0)).toBe(WISP_ANCHOR_CLAMP_MIN);
    expect(wispAnchorClampK(0.5)).toBe(WISP_ANCHOR_CLAMP_MIN);
    expect(wispAnchorClampK(WISP_ANCHOR_CLAMP_NEAR_M)).toBe(WISP_ANCHOR_CLAMP_MIN);
    expect(wispAnchorClampK(WISP_ANCHOR_CLAMP_FAR_M)).toBe(1);
    expect(wispAnchorClampK(5)).toBe(1);
    expect(WISP_ANCHOR_CLAMP_MIN).toBeLessThan(1);
  });

  it("Weicher Übergang (kein Pop): monoton fallend, stetig über die Rampe", async () => {
    const { wispAnchorClampK, WISP_ANCHOR_CLAMP_MIN, WISP_ANCHOR_CLAMP_FAR_M } =
      await import("../src/render3d/details");
    let prev = 1;
    for (let d = WISP_ANCHOR_CLAMP_FAR_M; d >= 0; d -= 0.02) {
      const k = wispAnchorClampK(d);
      expect(k).toBeLessThanOrEqual(prev + 1e-12); // monoton: näher am Anker ⇒ kleinere Amplitude
      expect(k).toBeGreaterThanOrEqual(WISP_ANCHOR_CLAMP_MIN - 1e-12);
      expect(k).toBeLessThanOrEqual(1 + 1e-12);
      prev = k;
    }
    // Stetigkeit: Nachbar-Samples unterscheiden sich nur minimal (smoothstep)
    for (let d = 1.0; d < 1.4; d += 0.01) {
      expect(Math.abs(wispAnchorClampK(d + 0.01) - wispAnchorClampK(d))).toBeLessThan(0.03);
    }
  });
});

describe("wisp-drift-clamp K2: JS-Spiegel = GLSL-Spiegel", () => {
  it("WISP_VERT multipliziert die Drift mit iMeta.z; Drift-Formel selbst unangetastet", async () => {
    const { WISP_VERT } = await import("../src/render3d/details");
    expect(WISP_VERT).toContain("* iMeta.z;");
    // Drift-Formel (nahband-Pin) unverändert — nur der Multiplikator ist neu:
    expect(WISP_VERT).toContain(
      "vec3 drift = vec3(\n" +
        "    sin(t * 0.19 + ph) * 0.45 + sin(t * 0.07 + ph * 1.7) * 0.25,\n" +
        "    sin(t * 0.13 + ph * 1.1) * 0.10,\n" +
        "    cos(t * 0.17 + ph * 0.9) * 0.45 + cos(t * 0.11 + ph) * 0.25\n" +
        "  ) * iMeta.z;",
    );
  });

  it("buildWispData: iMeta.z = wispAnchorClampK(Ankerabstand) je Wisp; Basis = Anker + k·(Basis − Anker)", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispAnchorFit, wispAnchorClampK } =
      await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    expect(data.length).toBe(wisps.length * 8);
    for (let i = 0; i < wisps.length; i++) {
      const fit = wispAnchorFit(anchors, wisps[i].x, wisps[i].y);
      const d = Math.sqrt(Math.min(...anchors.map((an) => dist2(wisps[i], an))));
      expect(data[i * 8 + 6]).toBe(Math.fround(wispAnchorClampK(d))); // iMeta.z-Slot = JS-Spiegel (Float32)
      // Instanzdaten sind Float32 (wie vor der Lane) — Vergleich mit fround:
      expect(data[i * 8]).toBe(Math.fround(wisps[i].x + fit.dx)); // gerenderte Basis (x)
      expect(data[i * 8 + 2]).toBe(Math.fround(wisps[i].y + fit.dz)); // gerenderte Basis (z)
      // Radiale Anziehung: gerenderte Basis liegt auf der Anker-Geraden skaliert mit k
      if (fit.k < 1) {
        const ax = anchors.reduce((b, an) => (dist2(wisps[i], an) < dist2(wisps[i], b) ? an : b));
        const expectX = ax.x + (wisps[i].x - ax.x) * fit.k;
        const expectZ = ax.y + (wisps[i].y - ax.y) * fit.k;
        expect(Math.abs(data[i * 8] - expectX)).toBeLessThan(1e-5); // Float32-ulp bei Koords ~100
        expect(Math.abs(data[i * 8 + 2] - expectZ)).toBeLessThan(1e-5);
      }
    }
  });

  it("Erhalt: Wisps fern des Ankers bitgleich unverändert (k = 1 exakt, dx = dz = 0)", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispAnchorFit } = await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    let farCount = 0;
    for (let i = 0; i < wisps.length; i++) {
      const fit = wispAnchorFit(anchors, wisps[i].x, wisps[i].y);
      if (fit.k === 1) {
        farCount++;
        expect(data[i * 8]).toBe(Math.fround(wisps[i].x)); // exakt wie vor der Lane (Float32-Speicherung)
        expect(data[i * 8 + 2]).toBe(Math.fround(wisps[i].y));
      }
    }
    // 150 Wisps, 8 gebunden (2 je Anker) ⇒ 142 fern — der globale Teppich ist unberührt
    expect(farCount).toBe(wisps.length - 8);
  });

  it("GLOW_VERT (Glühwürmchen) nutzt den Clamp NICHT — deren Drift bleibt voll", async () => {
    const { GLOW_VERT, WISP_VERT } = await import("../src/render3d/details");
    expect(GLOW_VERT).not.toContain("iMeta.z");
    expect(WISP_VERT).toContain("iMeta.z");
  });
});

describe("wisp-drift-clamp K2: rendernahes Anker-Band (K4-Kriterium in Test-Mathematik)", () => {
  it("Alle 4 Anker: boundCount ≥ 1 im 1,0-m-Radius UND centerDist ≤ 0,3 m über alle Drift-Samples", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispDrift } = await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    expect(anchors.length).toBe(4);
    for (const an of anchors) {
      let boundMin = Infinity;
      let centerMax = 0;
      for (let t = 0; t <= 120; t += 0.5) {
        const bound: [number, number][] = [];
        for (let i = 0; i < wisps.length; i++) {
          const k = data[i * 8 + 6];
          const dr = wispDrift(t, data[i * 8 + 7]);
          const rx = data[i * 8] + dr[0] * k;
          const rz = data[i * 8 + 2] + dr[2] * k;
          if ((rx - an.x) ** 2 + (rz - an.y) ** 2 <= 1) bound.push([rx, rz]);
        }
        boundMin = Math.min(boundMin, bound.length);
        if (bound.length > 0) {
          const cx = bound.reduce((s, w) => s + w[0], 0) / bound.length;
          const cz = bound.reduce((s, w) => s + w[1], 0) / bound.length;
          centerMax = Math.max(centerMax, Math.sqrt(dist2({ x: cx, y: cz }, an)));
        }
      }
      expect(boundMin).toBeGreaterThanOrEqual(1);
      expect(centerMax).toBeLessThanOrEqual(0.3);
    }
  });
});

describe("wisp-drift-clamp K3: Erhalt der tuerkis-Lanes", () => {
  it("Drift-Formel bitgleich (Pins) — der Clamp multipliziert, er formt nicht um", async () => {
    const { wispDrift } = await import("../src/render3d/details");
    expect(wispDrift(0, 0)).toEqual([0, 0, 0.7]);
    expect(wispDrift(1.23, 4.56)).toEqual([-0.19854476360822287, -0.08944882672864085, -0.17921554533244288]);
    expect(wispDrift(12.3, 0.77)).toEqual([0.22200983792577922, 0.06408405168240852, -0.5526751316093139]);
    // deterministisch
    expect(wispDrift(12.3, 4.56)).toEqual(wispDrift(12.3, 4.56));
  });

  it("makeWisps-Basis bitgleich: 150 Wisps, 2 je Ruinen-Anker ≤ 1 m, deterministisch", async () => {
    const { makeWisps, wispRuinAnchors, WISP_COUNT, WISP_RUIN_AT_COUNT } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBe(WISP_COUNT);
    expect(WISP_COUNT).toBe(150);
    const anchors = wispRuinAnchors();
    for (const an of anchors) {
      expect(wisps.filter((w) => dist2(w, an) <= 1).length).toBe(WISP_RUIN_AT_COUNT);
    }
    const b = makeWisps();
    for (let i = 0; i < wisps.length; i++) {
      expect(wisps[i].x).toBe(b[i].x);
      expect(wisps[i].y).toBe(b[i].y);
    }
  });

  it("WISP-Farbe/-Kern/-Halo der tuerkis-Lanes unverändert (gepinnte Konstanten)", async () => {
    const mod = await import("../src/render3d/details");
    expect(mod.WISP_TINT_OFF).toEqual([0.08, 0.6, 0.54]);
    expect(mod.WISP_TINT_ON).toEqual([0.35, 1.0, 0.9]);
    expect(mod.WISP_FLOOR).toBe(0.45);
    expect(mod.WISP_CORE_ALPHA).toBe(0.75);
    expect(mod.WISP_BAND_ALPHA).toBe(0.5);
    expect(mod.WISP_TOON_STEPS).toBe(3);
    // Nacht-Tor unberührt (tuerkis-akzente-Pin im Shader-String)
    expect(mod.WISP_VERT).toContain("smoothstep(1740.0, 1800.0");
    // Ein-Sprite-UV (wisp-form-Pin)
    expect(mod.WISP_VERT).toContain("vUv = vec2(position.x + 0.5, 1.0 - uv.y);");
  });
});
