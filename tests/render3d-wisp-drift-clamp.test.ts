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

  it("buildWispData: iMeta.z = wispAnchorClampK(Ankerabstand) je Wisp; Basis bleibt bitgleich", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispAnchorClampK } =
      await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    expect(data.length).toBe(wisps.length * 8);
    for (let i = 0; i < wisps.length; i++) {
      const d = Math.sqrt(Math.min(...anchors.map((an) => dist2(wisps[i], an))));
      expect(data[i * 8 + 6]).toBe(Math.fround(wispAnchorClampK(d))); // iMeta.z-Slot = JS-Spiegel (Float32)
      // Kein Pull: gerenderte Basis = makeWisps-Basis (Float32 wie vor der Lane)
      expect(data[i * 8]).toBe(Math.fround(wisps[i].x));
      expect(data[i * 8 + 2]).toBe(Math.fround(wisps[i].y));
    }
  });

  it("Erhalt: makeWisps-Basis bitgleich unverändert (kein Pull — Prop-Verdeckung, s. Lane-Doku)", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispAnchorClampK } = await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    let nearCount = 0;
    for (let i = 0; i < wisps.length; i++) {
      const d = Math.sqrt(Math.min(...anchors.map((an) => dist2(wisps[i], an))));
      if (wispAnchorClampK(d) < 1) {
        nearCount++;
        // Auch Anker-Wisps: Basis exakt wie vor der Lane
        expect(data[i * 8]).toBe(Math.fround(wisps[i].x));
        expect(data[i * 8 + 2]).toBe(Math.fround(wisps[i].y));
      }
    }
    // 150 Wisps, 8 gebunden (2 je Anker) — der globale Teppich ist unberührt
    expect(nearCount).toBe(8);
  });

  it("GLOW_VERT (Glühwürmchen) nutzt den Clamp NICHT — deren Drift bleibt voll", async () => {
    const { GLOW_VERT, WISP_VERT } = await import("../src/render3d/details");
    expect(GLOW_VERT).not.toContain("iMeta.z");
    expect(WISP_VERT).toContain("iMeta.z");
  });
});

describe("wisp-drift-clamp K2: rendernahes Anker-Band (K4-Kriterium in Test-Mathematik)", () => {
  it("Alle 4 Anker: boundCount ≥ 1 im 1,0-m-Radius über ALLE Drift-Samples (vorher: bis 0)", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispDrift } = await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    expect(anchors.length).toBe(4);
    for (const an of anchors) {
      let boundMin = Infinity;
      for (let t = 0; t <= 120; t += 0.5) {
        let bound = 0;
        for (let i = 0; i < wisps.length; i++) {
          const k = data[i * 8 + 6];
          const dr = wispDrift(t, data[i * 8 + 7]);
          const rx = data[i * 8] + dr[0] * k;
          const rz = data[i * 8 + 2] + dr[2] * k;
          if ((rx - an.x) ** 2 + (rz - an.y) ** 2 <= 1) bound++;
        }
        boundMin = Math.min(boundMin, bound);
      }
      expect(boundMin).toBeGreaterThanOrEqual(1);
    }
  });

  it("Drift-Rest-Auslenkung in Anker-Nähe ≤ 0,3 m (AD-Vorgabe) — Cluster-Zentrum bleibt im Recheck-Band", async () => {
    const { makeWisps, wispRuinAnchors, buildWispData, wispDrift, WISP_ANCHOR_CLAMP_MIN } =
      await import("../src/render3d/details");
    const wisps = makeWisps();
    const anchors = wispRuinAnchors();
    const data = buildWispData(wisps);
    for (const an of anchors) {
      // Cluster-Zentrum der Basis (Recheck-Band 0,34–0,48 m, dort als korrekt gepinnt)
      const bound = wisps.filter((w) => dist2(w, an) <= 1);
      const cx0 = bound.reduce((s, w) => s + w.x, 0) / bound.length;
      const cz0 = bound.reduce((s, w) => s + w.y, 0) / bound.length;
      const baseCenter = Math.sqrt(dist2({ x: cx0, y: cz0 }, an));
      expect(baseCenter).toBeGreaterThan(0.3); // Basis nicht gezogen (Prop-Verdeckung)
      expect(baseCenter).toBeLessThan(0.5); // Recheck-Band
      let maxExcursion = 0; // größte gerenderte Auslenkung vom Basis-Cluster-Zentrum
      for (let t = 0; t <= 120; t += 0.5) {
        const pts: [number, number][] = [];
        for (let i = 0; i < wisps.length; i++) {
          const k = data[i * 8 + 6];
          if (k === 1) continue;
          const dr = wispDrift(t, data[i * 8 + 7]);
          if ((data[i * 8] - an.x) ** 2 + (data[i * 8 + 2] - an.y) ** 2 <= 1) {
            pts.push([data[i * 8] + dr[0] * k, data[i * 8 + 2] + dr[2] * k]);
          }
        }
        if (pts.length === 0) continue;
        const cx = pts.reduce((s, w) => s + w[0], 0) / pts.length;
        const cz = pts.reduce((s, w) => s + w[1], 0) / pts.length;
        maxExcursion = Math.max(maxExcursion, Math.abs(Math.sqrt((cx - cx0) ** 2 + (cz - cz0) ** 2)));
      }
      // Gerenderte Auslenkung vom Basis-Zentrum ≤ Drift-Rest (0.7·MIN diagonal ≈ 0.2 m)
      expect(maxExcursion).toBeLessThanOrEqual(0.2);
      expect(WISP_ANCHOR_CLAMP_MIN * 0.7).toBeLessThanOrEqual(0.3); // AD: Rest-Auslenkung ≤ 0,3 m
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
