/**
 * Gepinnter Befund-Test der Lane m11-render3d-leuchtpilz-glow (K2).
 *
 * Die Lane hat den Leuchtpilz-Befund der Grafik-Todo 1.4 gemessen (docs/lanes/
 * m11-render3d-leuchtpilz-glow.md) und drei Root-Causes belegt, die ALLE außerhalb
 * von props.ts liegen (Dreiecksbudget propsGltf.ts, Legacy-Giftpilz-Sprite
 * preview/textures.ts, vWorldW-Präfix-Defekt materials.ts/lights.ts). Dieser Test
 * pinnt die zwei props.ts-seitigen Fakten, an die Folge-Lanes anknüpfen:
 *
 *  1. Pilz-Cluster liegen außerhalb des Zielszene-Kamerabandes — deterministisch
 *     (Seed 90211). Regression-Schutz: verschiebt worldgen/PropFieldGltf Pilze in
 *     das Sichtband, greift dieser Pin (und die Folge-Lane muss die Lane-Doku-
 *     Zahlen nachziehen).
 *  2. PROP_PILZ_EMISSIVE bleibt in der gepinnten türkis-Familie (Hue 171–173°,
 *     WISP_TINT_ON der tuerkis-Lane) und PROP_PILZ_EMISSIVE_INTENSITY auf dem
 *     gemergten Stand 0.9 (tuerkis-korridor K1) — gegen unbeabsichtigte Drift,
 *     BEVOR eine Folge-Lane den Hebel mit echtem Nah-Shot-Beleg neu setzt.
 */
import { describe, expect, it } from "vitest";
import {
  buildZielszeneLayout,
  ZIELSZENE_CAM_GAME,
  ZIELSZENE_MUSHROOM_RADIUS_M,
} from "../src/render3d/zielszene";
import { PROP_PILZ_EMISSIVE, PROP_PILZ_EMISSIVE_INTENSITY } from "../src/render3d/props";

/** HSV-Hue (0–360) aus 0xRRGGBB — Spiegel der gepinnten Probe-Definition. */
function hueDeg(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  if (max === r) return (((g - b) / d) * 60 + 360) % 360;
  if (max === g) return ((b - r) / d) * 60 + 120;
  return ((r - g) / d) * 60 + 240;
}

describe("leuchtpilz-glow — Befund-Pins (Lane m11-render3d-leuchtpilz-glow)", () => {
  const layout = buildZielszeneLayout();

  it("kein Pilz-Cluster-Mitglied im Sichtband der Zielszene-Kamera (Befund: Pilze nicht sichtbar)", () => {
    // Kameramathematik zielszene.ts frame() (CAM_SETUP.game-Kopie): dist 14,
    // tilt 50°, fov 25 → sichtbares Bodenantband um den Held (dirZ = +1):
    // Tiefe z ∈ [hero.z − 4, hero.z + 6] (Strahl-Boden-Intersektionen 5,55/13,9 m
    // vor der Kamera bei 9,0 m Kamera-Abstand), Breite |dx| ≤ 7 m (halber
    // horizontaler FOV-Aufspann am Boden + Puffer;Cluster-Mitglieder liegen im
    // Radius ZIELSZENE_MUSHROOM_RADIUS_M um ihr Zentrum).
    const band = { dx: 7, dzMin: -4, dzMax: 6 };
    const hero = layout.hero;
    const inside = layout.mushrooms.filter(
      (p) => Math.abs(p.x - hero.x) <= band.dx && p.z - hero.z >= band.dzMin && p.z - hero.z <= band.dzMax,
    );
    expect(inside).toEqual([]);
    // Kontext-Pin: das dichteste Cluster liegt messbar WEIT draußen (Lane-Doku:
    // 20,7 m Zentrum-Distanz). Fail hier = worldgen-Drift → Lane-Doku nachziehen.
    const xs = layout.mushrooms.map((p) => p.x).sort((a, b) => a - b);
    const zs = layout.mushrooms.map((p) => p.z).sort((a, b) => a - b);
    const cx = xs[Math.floor(xs.length / 2)];
    const cz = zs[Math.floor(zs.length / 2)];
    const dCenter = Math.hypot(cx - hero.x, cz - hero.z);
    expect(dCenter).toBeGreaterThan(ZIELSZENE_MUSHROOM_RADIUS_M + 6);
  });

  it("PROP_PILZ_EMISSIVE bleibt in der gepinnten türkis-Familie, Intensität auf gemergtem Stand", () => {
    // WISP_TINT_ON = (0.35, 1.0, 0.9) ⇒ Hue 171–173° (tuerkis-Lane K1/K3);
    // gepinnter Farbraum Hue 165–200°. 0x59ffe6 (tuerkis-korridor K1) liegt
    // exakt in der Familie — Folge-Lanes dürfen den Hebel nur MIT Nah-Shot-Beleg
    // verschieben (Lane-Doku „Offen“).
    expect(hueDeg(PROP_PILZ_EMISSIVE)).toBeGreaterThanOrEqual(165);
    expect(hueDeg(PROP_PILZ_EMISSIVE)).toBeLessThanOrEqual(200);
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9);
  });

  it("Kamera-Konstanten der Zielszene unverändert (Basis der Sichtband-Berechnung)", () => {
    // 1:1-Kopie aus main.ts CAM_SETUP.game (Herkunftsnotiz zielszene.ts) —
    // ändert main.ts die Spiel-Kamera, verschiebt das Sichtband und dieser Pin
    // + der Band-Pin oben müssen gemeinsam nachgezogen werden.
    expect(ZIELSZENE_CAM_GAME).toEqual({ dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 });
  });
});
