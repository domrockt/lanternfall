/**
 * tests/render3d-billboard-kanten.test.ts — Lane m11-render3d-billboard-kanten K3.
 *
 * Negativ-Check zum Schnittkanten-Fix an der Form-5-Wisp-Maske (fx.ts
 * `quadGlowMask`, TS-Spiegel des QUAD_FRAG — der Probe belegt, dass das
 * GERENDERTE Bild dem Spiegel folgt, Muster tests/render3d-evo-shape.test.ts):
 *
 *  - Befund: der tail-Term war am UNTEREN Quad-Rand maximal (0.55) → harte
 *    Schnittkante; core trug ~0.06 über die Oberkante.
 *  - Fix: edgeFade (1 - smoothstep(0.78, 0.98, |v|)) im Form-5-Zweig.
 *
 * Gepinnt wird (Akzeptanzgrenzen VOR dem Fix festgelegt, docs/lanes/
 * m11-render3d-billboard-kanten.md K1):
 *  1. Rand: Maske an/über der 0.98-Kante EXAKT 0 — kein Beitrag jenseits der
 *     Auslauf-Kante (keine Schnittkante; "Rand > 0" gilt für das PROFIL im
 *     Band: weiches, monotones Verlöschen statt Sprung).
 *  2. Band: im Falloff-Band (0.78..0.98) liegt die Maske UNTER der alten
 *     Formel und fällt monoton + glatt (kein Zeilensprung) — Rand läuft weich
 *     aus, ist aber > 0 bis tief ins Band (nicht hart abgestanzt).
 *  3. Kern unverändert: INNERHALB des Bands (|v| <= 0.78) ist die Maske
 *     bitgleich zur alten Formel (Kern-Form/-Farbe unberührt).
 *  4. Andere Effekt-Signaturen unverändert: Formen 0..4 (radial/ring/beam/
 *     splitter/cloudIce) sind auf einem Punktgitter bitgleich zur alten
 *     Formel — der Fix berührt NUR Form 5.
 */
import { describe, expect, it } from "vitest";
import { quadGlowMask } from "../src/render3d/fx";
import { WEAPON_VFX_FORM } from "../src/render3d/weaponsVfx";

/** Kanten-Falloff-Konstanten des Fixes (Spiegel fx.ts Form 5). */
const EDGE0 = 0.78;
const EDGE1 = 0.98;

function sstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** ALTE Form-5-Maske (vor dem Fix) — Pin-Basis für "Kern unverändert". */
function oldWispMask(u: number, v: number, variant: number): number {
  const d = Math.hypot(u, v);
  const wob = 0.08 * Math.sin(v * 5 + variant * 1.1);
  const core = (1 - sstep(0.06, 0.28, Math.abs(u + wob * v)))
    * (1 - sstep(0.3, 0.95, Math.abs(v - 0.15)));
  const tail = (1 - sstep(0.02, 0.24, Math.abs(u - wob))) * Math.max(0, -v) * 0.55;
  const glow = Math.max(0, 1 - d) ** 2;
  return core + tail + glow * 0.2;
}

/** Alte Masken der Formen 0..4 (unverändert — Pin-Basis für den Negativ-Check). */
function oldOtherMask(u: number, v: number, form: number, variant: number): number {
  const d = Math.hypot(u, v);
  const ang = Math.atan2(v, u);
  if (form < 0.5) {
    const a = Math.max(0, 1 - d);
    return a * a;
  }
  if (form < 1.5) {
    const rr = d + 0.07 * Math.sin(ang * 8 + variant * 0.4);
    const band = sstep(0.4, 0.56, rr) * (1 - sstep(0.62, 0.8, rr));
    const inner = Math.max(0, 1 - d) ** 2;
    return band * 1.15 + inner * 0.3;
  }
  if (form < 2.5) {
    const t = v * 1.6 + variant * 0.37;
    const tri = Math.abs((((t % 2) + 2) % 2) - 1) * 2 - 1;
    const xoff = Math.abs(u - 0.3 * tri);
    const yfade = 1 - sstep(0.55, 0.95, Math.abs(v));
    const core = (1 - sstep(0.03, 0.15, xoff)) * yfade;
    const glow = Math.max(0, 1 - d) ** 2;
    return core * 1.05 + glow * 0.25;
  }
  if (form < 3.5) {
    const shards = 4 + (variant % 3);
    const rot = variant * 0.37;
    const stepA = (Math.PI * 2) / shards;
    let am = (ang - rot) % (Math.PI * 2);
    if (am < 0) am += Math.PI * 2;
    am %= stepA;
    const sd = am - stepA * 0.5;
    const fam = variant / 6;
    const bend = 0.34 * (1 - fam);
    const daC = Math.abs(sd - bend * d);
    const e0 = 0.75 - 0.3 * fam;
    const e1 = 1.0 - 0.15 * fam;
    const len = 1 - sstep(e0, e1, d);
    const w = 0.62 + 0.73 * fam;
    const tip = sstep(0.55, 0.75, d) * (1 - sstep(0.78, 0.95, d)) * (1 - fam);
    const k = (2.6 + d * 5.5) / w - tip * 1.4;
    const spoke = Math.max(0, 1 - daC * k) * len * sstep(0.04, 0.16, d);
    const core = Math.max(0, 1 - d) ** 2;
    return spoke + core * 0.22;
  }
  // Kristall-Facetten (form 4, Stand main nach m11-render3d-fx-kern-sat K3):
  // Rebase-Konfliktlösung — die Pin-Referenz folgt der von main abgenommenen
  // crystalShard-Formel (Spiegel fx.ts), damit Pin 4 weiterhin beweist, dass
  // der Kanten-Fix NUR Form 5 berührt.
  const shard = (cx: number, cy: number, br: number, amp: number, rot: number): number => {
    const qx0 = u - cx, qy0 = v - cy;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const qx = ca * qx0 - sa * qy0;
    const qy = sa * qx0 + ca * qy0;
    const bd = Math.abs(qx) / (br * 1.4) + Math.abs(qy) / (br * 0.45); // Eisnadel-Diamant
    const solid = 1 - sstep(0.7, 1.0, bd);
    const coreB = 1 - sstep(0, 0.45, bd);
    const rim = sstep(0.62, 0.78, bd) * (1 - sstep(0.8, 0.95, bd));
    return Math.max(0, amp * (0.55 + 0.65 * coreB) * solid - rim * 0.45);
  };
  const m =
    shard(-0.38, -0.22, 0.46, 1.05, -0.5) +
    shard(0.32, -0.3, 0.42, 0.9, 0.9) +
    shard(0.44, 0.24, 0.46, 1.3, 0.2) + // akzentuierter Splitter
    shard(-0.2, 0.38, 0.4, 0.85, -1.1) +
    shard(0.02, 0.02, 0.36, 0.95, 0.7);
  const glow = Math.max(0, 1 - d) ** 2;
  return Math.min(1.15, m * 0.55 + glow * 0.08);
}

describe("render3d-billboard-kanten: Form-5-Wisp Kanten-Falloff", () => {
  const VARIANT = 7; // Probe-Variante (spawnWeaponFx variant 7)

  it("Pin 1 — Rand: Maske an/über der 0.98-Kante exakt 0 (kein Beitrag jenseits)", () => {
    for (const u of [-0.3, -0.08, 0, 0.05, 0.2]) {
      for (const v of [-(1 - 1e-9), -0.99, 0.99, 1 - 1e-9]) {
        expect(quadGlowMask(u, v, WEAPON_VFX_FORM.wisp, VARIANT)).toBe(0);
      }
    }
    // kurz UNTER der Kante: bereits stark verloschen (Band verläuft weich)
    expect(quadGlowMask(0, -0.96, WEAPON_VFX_FORM.wisp, VARIANT)).toBeLessThan(0.02);
    expect(quadGlowMask(0, 0.96, WEAPON_VFX_FORM.wisp, VARIANT)).toBeLessThan(0.02);
  });

  it("Pin 2 — Band: Maske liegt UNTER der alten Formel und fällt monoton/glatt aus", () => {
    // unter der alten Formel im Band (Fix wirkt NUR dort)
    for (let v = -0.97; v <= -0.79; v += 0.03) {
      expect(quadGlowMask(0, v, WEAPON_VFX_FORM.wisp, VARIANT))
        .toBeLessThanOrEqual(oldWispMask(0, v, VARIANT) + 1e-12);
    }
    // Rand bleibt > 0 bis tief ins Band (weich, nicht hart abgestanzt): bei
    // -0.85 ist der alte tail-Wert noch deutlich vorhanden, der neue merklich
    // reduziert aber nicht 0
    const at = quadGlowMask(0, -0.85, WEAPON_VFX_FORM.wisp, VARIANT);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(oldWispMask(0, -0.85, VARIANT));
    // glatter, MONOTONER Falloff: der Faktor neue/alte Maske (= edgeFade) fällt
    // im Band monoton auf 0 (die Maske selbst wabbelt durch den Sway-Wob —
    // deshalb der Faktor, nicht der Absolutwert)
    let prevF = Number.POSITIVE_INFINITY;
    for (let v = -0.79; v >= -0.97; v -= 0.01) {
      const o = oldWispMask(0, v, VARIANT);
      if (o < 1e-6) continue;
      const f = quadGlowMask(0, v, WEAPON_VFX_FORM.wisp, VARIANT) / o;
      expect(f).toBeLessThanOrEqual(prevF + 1e-12);
      expect(f).toBeGreaterThanOrEqual(0);
      prevF = f;
    }
    // glatt: kein Zeilensprung (max relativer Deltaschritt klein, wie im
    // Probe-Profil — harte Kante wäre ein Sprung auf/nach 0 neben vollem Wert)
    let prevM = quadGlowMask(0, -0.5, WEAPON_VFX_FORM.wisp, VARIANT);
    for (let v = -0.51; v >= -0.98; v -= 0.01) {
      const m = quadGlowMask(0, v, WEAPON_VFX_FORM.wisp, VARIANT);
      expect(prevM - m).toBeLessThanOrEqual(Math.max(0.035, prevM * 0.22) + 1e-12);
      prevM = m;
    }
  });

  it("Pin 3 — Kern unverändert: innerhalb des Bands bitgleich zur alten Formel", () => {
    for (let u = -0.6; u <= 0.6; u += 0.15) {
      for (let v = -0.78; v <= 0.78; v += 0.13) {
        expect(quadGlowMask(u, v, WEAPON_VFX_FORM.wisp, VARIANT))
          .toBeCloseTo(oldWispMask(u, v, VARIANT), 12);
      }
    }
    // Kern-Zentrum + Sway-Schweifknoten (Kern-Form/-Farbe unverändert)
    expect(quadGlowMask(0, 0.15, WEAPON_VFX_FORM.wisp, VARIANT)).toBeCloseTo(1.1445, 12);
    expect(quadGlowMask(0, 0, WEAPON_VFX_FORM.wisp, VARIANT)).toBeCloseTo(1.2, 12);
  });

  it("Pin 4 — andere Effekt-Signaturen unverändert: Formen 0..4 bitgleich zum Ist", () => {
    for (let form = 0; form <= 4; form++) {
      for (let u = -0.9; u <= 0.9; u += 0.3) {
        for (let v = -0.9; v <= 0.9; v += 0.3) {
          for (const variant of [0, 2, 6]) {
            expect(quadGlowMask(u, v, form, variant))
              .toBeCloseTo(oldOtherMask(u, v, form, variant), 12);
          }
        }
      }
    }
  });

  it("Determinismus: gleiche Eingaben → gleiche Maske", () => {
    for (const [u, v] of [[0, -0.9], [0.1, -0.5], [-0.2, 0.4]] as const) {
      expect(quadGlowMask(u, v, WEAPON_VFX_FORM.wisp, VARIANT))
        .toBe(quadGlowMask(u, v, WEAPON_VFX_FORM.wisp, VARIANT));
    }
  });
});
