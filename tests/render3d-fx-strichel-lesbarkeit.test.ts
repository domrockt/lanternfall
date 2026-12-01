import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  FX_INTENSITY,
  FX_SIZE,
  FX_TTL,
} from "../src/render3d/fx";
import {
  WEAPON_VFX_IDS,
  WEAPON_VFX_KUEHL_CHROMA,
  WEAPON_VFX_SHOT_BASE_PX,
  WEAPON_VFX_TTL_SHOT,
  weaponVfxKuehlChroma,
  weaponVfxPlan,
  weaponVfxQuads,
} from "../src/render3d/weaponsVfx";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_H } from "../src/render3d/zielszene";

/**
 * Lane m11-render3d-fx-strichel-lesbarkeit (K3) — Guard fuer die K1/K2-Entscheidung.
 *
 * Befund K1 (Beleg: ~/games/.evidence/m11-render3d-fx-strichel-lesbarkeit/
 * m11-fx-strichel-vorher.json, Mesa Intel RPL-S, 0 JS-Fehler):
 * im Chaos-Minute-25-Frame liegen 97.6 % der hellen Streifen <= 12 px
 * (L-Strichel-Klasse), die Waffen-/Evo-FX messen dagegen 107-379 px. Die
 * Strichel sitzen auf Gegner-Billboards (925) und Prop-Facetten (158), Held 0.
 * Deshalb: K2 = dokumentiertes Ok, KEIN src-Edit. Dieser Test pinnt den
 * Vertrag, damit eine spaetere FX-Aenderung die Trennung nicht still verletzt:
 *  - V5: keine Signatur/Treffer-FX faellt in die 1-12-px-Strichel-Klasse,
 *  - V6: FX sind Blitze (TTL <= 1.5 s, Treffer <= 0.2 s), kein Standbild,
 *  - V7: Kuehl-Chroma >= 0.05 unveraendert, Warm-Ids bleiben Identitaet,
 *          Palette 32 Farben (Farb-SSOT nicht angefasst).
 *
 * Grenzen sind die VOR der Messung fixierten K1-Werte (Lane-Doku-Tabelle).
 */

/** V1-Grenze: laengster noch als "Strichel" gewerteter Track (px, 1x). */
const STRICHEL_LEN_MAX_PX = 12;
/** V5-Grenze: minimale FX-Ausdehnung, damit FX NICHT Strichel-Klasse ist. */
const FX_EXTENT_MIN_PX = 24;
/**
 * Zielszene-Kamera (ZIELSZENE_CAM_GAME, zielszene.ts) -> px pro Meter bei 720p.
 * Aus den Kamera-Konstanten abgeleitet (nicht hartkodiert): eine Kamera-Änderung
 * verschiebt die V5-Grenze automatisch mit, statt sie still falsch zu machen.
 */
const PPM_ZIELSZENE_14M =
  (ZIELSZENE_RES_H / 2) / (ZIELSZENE_CAM_GAME.dist * Math.tan((ZIELSZENE_CAM_GAME.fov * Math.PI) / 360));
/** V6: TTL-Vertrag. */
const FX_TTL_MAX_S = 1.5;
const HIT_TTL_MAX_S = 0.2;
/** V7: Kuehl-Chroma-Gate. */
const KUEHL_CHROMA_MIN = 0.05;
/** Warm-Signaturen: kein Kuehl-Push, Farbe = Identitaet (Erhalt-Pflicht). */
const WARM_IDS = ["ember", "lantern", "flail", "wrath_pendulum", "thunder_seal"] as const;

describe("V5 Strichel-Klasse — FX liegen belegbar ausserhalb", () => {
  it("alle 12 Signaturen loesen einen Plan auf", () => {
    expect(WEAPON_VFX_IDS.length).toBe(12);
    for (const id of WEAPON_VFX_IDS) expect(weaponVfxPlan(id), `Plan fehlt: ${id}`).not.toBeNull();
  });

  it("jede Signatur ist bei Zielszene-Kamera >= 24 px (groesser als die 12-px-Strichel)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const px = (weaponVfxPlan(id) as { size: number }).size * PPM_ZIELSZENE_14M;
      expect(px, `${id} ${px.toFixed(0)} px`).toBeGreaterThanOrEqual(FX_EXTENT_MIN_PX);
    }
  });

  it("Marge: die kleinste Signatur liegt ueber 2x der Strichel-Grenze (kein Grenzfall)", () => {
    const smallest = Math.min(
      ...WEAPON_VFX_IDS.map((id) => (weaponVfxPlan(id) as { size: number }).size * PPM_ZIELSZENE_14M),
    );
    expect(smallest).toBeGreaterThan(STRICHEL_LEN_MAX_PX * 2);
  });

  it("Code-Vertrag: Shot-Basis >= 24 Referenz-px (Zweitquelle zu V5)", () => {
    expect(WEAPON_VFX_SHOT_BASE_PX).toBeGreaterThanOrEqual(FX_EXTENT_MIN_PX);
  });

  it("Treffer-/Tod-/Truhen-Billboard bleibt ebenfalls ausserhalb der Strichel-Klasse", () => {
    for (const [kind, sizeM] of Object.entries(FX_SIZE)) {
      const px = sizeM * PPM_ZIELSZENE_14M;
      expect(px, `${kind} ${sizeM} m = ${px.toFixed(0)} px`).toBeGreaterThanOrEqual(FX_EXTENT_MIN_PX);
    }
  });

  it("jede Signatur hat >= 2 Form-Bausteine (kein Ein-Pixel-Blitz)", () => {
    for (const id of WEAPON_VFX_IDS) {
      expect(weaponVfxQuads(id).length, id).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("V6 FX-Dauer — Blitz statt Standbild", () => {
  it("Signatur-TTL <= 1.5 s", () => {
    expect(WEAPON_VFX_TTL_SHOT).toBeLessThanOrEqual(FX_TTL_MAX_S);
    for (const id of WEAPON_VFX_IDS) {
      const ttl = (weaponVfxPlan(id) as { ttl: number }).ttl;
      expect(ttl, id).toBeGreaterThan(0);
      expect(ttl, id).toBeLessThanOrEqual(FX_TTL_MAX_S);
    }
  });

  it("Treffer-TTL <= 0.2 s, alle Sim-Effekt-TTLs positiv und <= 1.5 s", () => {
    expect(FX_TTL.hit).toBeGreaterThan(0);
    expect(FX_TTL.hit).toBeLessThanOrEqual(HIT_TTL_MAX_S);
    for (const [kind, ttl] of Object.entries(FX_TTL)) {
      expect(ttl, kind).toBeGreaterThan(0);
      expect(ttl, kind).toBeLessThanOrEqual(FX_TTL_MAX_S);
    }
  });

  it("Near-White-Deckel: Intensitaeten bleiben <= 1.0", () => {
    for (const [kind, value] of Object.entries(FX_INTENSITY)) {
      expect(value, kind).toBeGreaterThan(0);
      expect(value, kind).toBeLessThanOrEqual(1);
    }
  });
});

describe("V7 Erhalt — Kuehl-Chroma und Farb-SSOT unberuehrt", () => {
  it("jede deklarierte Kuehl-Signatur haelt chroma >= 0.05", () => {
    const ids = Object.keys(WEAPON_VFX_KUEHL_CHROMA);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const chroma = weaponVfxKuehlChroma(id);
      expect(chroma, id).toBeGreaterThanOrEqual(KUEHL_CHROMA_MIN);
    }
    // Die beiden kalten Kern-Signaturen der palette-kuehl-Lane bleiben drin.
    expect(ids).toEqual(expect.arrayContaining(["frost", "eternal_winter"]));
  });

  it("Warm-Signaturen bleiben Identitaet (kein Kuehl-Push)", () => {
    // Die Warm-Ids muessen real in WEAPON_VFX_IDS stehen, sonst waere der
    // Chroma-Check unten vakuos (unbekannte Ids liefern 0).
    expect(WEAPON_VFX_IDS).toEqual(expect.arrayContaining([...WARM_IDS]));
    for (const id of WARM_IDS) expect(weaponVfxKuehlChroma(id), id).toBe(0);
  });

  it("Palette unveraendert: 32 eindeutige Farben", () => {
    expect(PAL.length).toBe(32);
    const values = new Set<number>(PAL);
    expect(values.size).toBe(32);
  });
});
