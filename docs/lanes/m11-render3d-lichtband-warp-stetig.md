# Lane m11-render3d-lichtband-warp-stetig — Boden-Lichtbänder: Hash-Jitter → stetige Oktave

**Anlass:** Die Lane `m11-render3d-bodenband-bruch-r2` hat den Ring-Bruch der Boden-Lichtbänder
exakt lokalisiert und den Soll-Hebel belegt, aber NICHT gebaut (fremder Claim). Diese Lane baut ihn.

**Fundstelle (K0 gelesen, nicht verschoben):** `src/render3d/lights.ts:937-938`,
`patchTerrainBandsSource` → `lfToonPool`, Zeile `float warp = …` (Ist-Leerzeichen-normalisiert:
`(lfToonNoise(world.xz * 0.4) - 0.5) * 0.95 + (lfToonHash(floor(world.xz * 3.0)) - 0.5) * 0.3;`).

**Vorgänger-Belege (gelesen, nicht abgeschrieben):** `docs/lanes/m11-render3d-bodenband-bruch-r2.md`
(K1 + Soll-Hebel), `docs/lanes/m11-look-toon-lichtbaender-rest.md`,
`~/games/.evidence/m11-render3d-bodenband-bruch-r2/k1-formel-beleg.json` (2 934 Grenz-Paare,
`hashoff` 2 222, `warpoff` 2 188, 0 Doppelsprünge), `requests.md` 2026-12-02T04:31Z.

**Karten:** #36034 (K0) · #36035 (K1) · #36036 (K2) · #36037 (K3) · #36038 (K4).

**Belege (nicht in git):** `~/games/.evidence/m11-render3d-lichtband-warp-stetig/`.

**Mess-Regel dieser Lane:** Bild-Metriken sind KEIN Beweis (die eingefrorene Bild-Metrik misst das
Kachelkorn: `warpoff` 23,6 % vs `base` 21,1 %). Nachweis = FORMEL: Grenz-Paar-Zählung auf dem
3-cm-Gitter + Stetigkeits-/Knick-Test der Warp-Funktion.

---

## K0 — Vorher-Beleg reproduziert (#36034)

**Probe (neu):** `scripts/m11-lichtband-warp-probe.mjs`. Sie liest die Warp-Zeile **direkt aus der
GLSL-Quelle** (`float warp = …;` in `lights.ts`), übersetzt die vec2-Aufrufe
(`lfToonNoise(world.xz*k[+c])`, `lfToonHash(floor(world.xz*k))`) in eine bitgleiche JS-Transkription
(gleiches `fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453)` + Smoothstep-Bilinear) und wertet die
Band-Schwelle aus `lfToonPool` (R = 5,4 m, Schwellen 0,05/0,20/0,42, flacher Boden n = (0,1,0),
Laternenhöhe 1,7 m) auf demselben 3-cm-Gitter ±6,2 m wie der Vorgänger aus.
Unbekannte Warp-Formen brechen die Probe mit Fehler ab (kein stiller Fallback).

**Ist-Beleg:** `~/games/.evidence/m11-render3d-lichtband-warp-stetig/k0-base.json` (Label `base`).

| Metrik (3-cm-Gitter) | Ist (base) | Vorgänger-Beleg | Delta |
|---|---|---|---|
| Band-Grenz-Paare | **2 928** | 2 934 | −6 (−0,2 %, fp32/fp64-Randeffekt am Hash) |
| Gitter-Paare | 341 964 | 341 964 | identisch |
| max \|Δwarp\| je Gitterschritt | **0,2833** | – (neu) | Hash-Zellkante (Amplitude 0,3) |
| max \|Δ²warp\| (Knick/Zahn) | **0,2738** | – (neu) | Zellkante |
| max \|Δwarp\| an floor(x·3)-Kante | **0,2833** | – (neu) | = Gesamtmaximum → Sprung kommt aus dem Hash |
| Level-Anteile 0 / 0,32 / 0,62 / 1 | 68,2 / 17,7 / 8,0 / 6,2 % | 68,2 / 17,7 / 8,0 / 6,2 % | identisch |
| `hashTermPresent` | true | – | Quelle enthält `lfToonHash(floor(...))` |
| 5-cm / 10-cm-Grenz-Paare | 1 696 / 776 | 1 696 / 776 | identisch |

**Toleranz (dokumentiert):** GLSL fp32 vs JS fp64; die Zählung ist gegen ±3 % robust
(Vorbeleg: 5-cm- und 10-cm-Gitter liefern dieselbe Reihenfolge). Ist-Abweichung 0,2 % → Reproduktion
gilt als getroffen.

**Ist-Stand Test:** `npx vitest run tests/m11-look-toon-lichtbaender.test.ts` → **23/23 grün**
(der bestehende Vertrag pinnt Band-Stufen/Gain, nicht die Warp-Form).

Status: K0 erledigt.
