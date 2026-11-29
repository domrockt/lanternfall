# Lane m11-render3d-ufer-saum-terrain — Landseitiger Ufer-Saum

**Auftrag:** art-director-FAIL 3.3/5 (Lane m11-render3d-water-ufer-mondpfad), Punkt 1 aus
requests.md 2026-11-29: „breiter flächiger heller Ufer-Saum (~90 px) ist überwiegend
LANDSEITIG Terrain — Hebel in src/render3d/terrain.ts/groundtex“. Ziel: Ufer-Saum ≥ 4/5.

**Claims (Disponent):** src/render3d/terrain.ts, scripts/m11-ufer-saum-terrain-probe.mjs,
tests/render3d-ufer-saum-terrain.test.ts, docs/lanes/…, shots/abnahme/m11-ufer-saum-terrain-*.png.
NICHT: src/render3d/water.ts (Lane m11-render3d-water-ufer-w2), src/worldgen/groundtex.ts
(Job m11-worldgen-groundtex-struktur).

## K1 — Vorher-Messung (#22682) — ERLEDIGT, mit entscheidendem Befund

**Probe:** `scripts/m11-ufer-saum-terrain-probe.mjs` (Seed fix 1234, T=7.25, Nacht,
960×540, Renderer Mesa Intel RPL-S — kein SwiftShader, Determinismus 2× bitgleich).
Misst die helle Saum-Laufweite **beidseitig** der Wasserlinie: Linie entlang der Ufer-
Normalen (0,25-m-Schritte, ±8 m), Wasser→Land-Übergang aus der Maske, konsekutive
helle Laufweite (lum ≥ 0,5 / 0,35) in **Bildpixeln** ab dem Übergang. 6 Uferpunkte:
Kanten O/W/S/N + Zufallsposition (mulberry32 20261129) + **mp** = exakter Uferpunkt
und Kamera der mondpfad-Lane (deren findShore) als Cross-Check.

**Ergebnis (`~/games/.evidence/m11-render3d-ufer-saum-terrain/vorher-probe.json`, Belege
`shots/abnahme/m11-ufer-saum-terrain-vorher-*.png`):**

| Punkt | Land hell (px, thr 0.5) | Wasser hell (px, thr 0.5) |
|---|---|---|
| O | 0 | 0 (kein Band > 0,5 — Ufer mondabgewandt, Profile im JSON) |
| W | 0 | n.m.* (Band 0,56–0,63 liegt 0,25–1,5 m draußen im Wasser) |
| S | 0 | 72 |
| N | 0 | n.m.* (Band 0,66–0,72 direkt an der Wasserlinie) |
| rng | 0 | 149 |
| **mp (mondpfad-Kamera)** | **0** | **96** |

\* n.m. = nicht als Laufweite ab dem Übergang messbar, weil die unmittelbare
Wasserzelle dort dunkel rendert (Terrain poakt an der Uferzelle knapp über die
Wasserfläche — eigener Kosmetik-Befund, nicht Teil des Auftrags). Die Profile im
JSON zeigen das helle Band jeweils im Wasser.

**Befund — die Prämisse „überwiegend LANDSEITIG Terrain“ ist FALSCH:**

1. Das helle Saum-Band liegt an **allen gemessenen Ufern auf Wasserzellen** (Luma-Profil
   mp: 0,60–0,63 bei s = +0,75…+1,25 m, alles `water=true`; Landseite 0,13–0,24 = dunkel).2. **Ohne Wasser-Mesh** verschwindet das Band komplett (Diagnose im Probe: Terrain
   beidseitig weit unter den Hell-Schwellen 0,35/0,5 — Maxima je Punkt 0,07–0,24,
   mp 0,317; Beleg `m11-ufer-saum-terrain-vorher-O-ohnewasser.png`).
   → Das Band kommt aus dem **Wasser-Shader**, nicht aus beleuchtetem Terrain.
3. Zoom (`…-vorher-mp-zoom3x.png`): die „Platten“ sind die 1×1-m-Quads des
   Wasser-Oberflächen-Meshes (hard-edged RIM-/Basis-Highlights je Quad).

**Der tatsächliche Hebel (Übergabe an Lane m11-render3d-water-ufer-w2, water.ts):**
`waterBaseLumAt()` (src/render3d/water.ts): linear **WATER_BASE_LUM 0,78 (Ufer) →
DEEP_BASE_LUM 0,42** über depth = shoreDistance/DEEP_SCALE_M (**3 m**). Bei d = −1,5 m
lautet der Basiswert ≈ 0,60 — genau die gemessene 0,6-Plattform über ~1,5–2 m = die
~90 px. Der mondpfad-Sweep hatte nur RIM-/Wet-Uniforms variert (Fenster ≈ 0,04–0,18 m
in Ufer-Distanz — viel zu schmal, um das Band zu erklären); die **Breite kommt aus der
Tiefen-Rampe**. Konkrete Hebel für w2: DEEP_SCALE_M senken (3 → ~1 m) und/oder die Rampe
konzav formen (schneller Abfall in den ersten ~0,5 m), RIM-Kontur als 1–3-px-Linie
erhalten. Wasser-Ufer-Look bleibt Sache der w2-Lane — von dieser Lane NICHT angefasst.

**Konsequenz für K2/K3:** eine landseitige Uferband-Maske in terrain.ts hätte **kein
sichtbares Ziel** — die Landseite misst durchgängig 0,05–0,25 Luma (dunkel, ZIELBILD-
gerecht). K2/K3 sind mit Grund auf `blocked` (Hebel liegt in water.ts, aktiver Claim
m11-render3d-water-ufer-w2). Kein terrain.ts-Edit: Spielverhalten/Worldgen bleiben
zwangsläufig bitgleich — es gab keinen Render-Hebel auf der Terrain-Seite.

## Messwerte (K1, thr 0.5, Land/Wasser)

- Land: n=0 helle Punkte über alle 6 Ufer → kein heller landseitiger Saum vorhanden.
- Wasser: mean 105,7 px, σ 32,2 (n=3 messbar; mp: 96 px — deckt die ~90 px der
  art-director-Beschreibung).
- Determinismus: 2× frameAt(7.25) bitgleich; Renderer Mesa Intel(R) RPL-S.

## Offene Punkte / Übergaben

1. **→ m11-render3d-water-ufer-w2:** Band-Breite = Tiefen-Rampe (`DEEP_SCALE_M` 3 m,
   `WATER_BASE_LUM` 0,78). Zielkorridor aus dieser Messung: heller Saum beidseitig der
   Wasserlinie ≤ ~25–60 px (Briefing-Zielband), Kontur 1–3 px. Probe
   `scripts/m11-ufer-saum-terrain-probe.mjs` misst das reproduzierbar (Seed fix) und
   kann für das w2-Nachher wiederverwendet werden (`--tag=nachher`).
2. groundtex.ts wurde nicht angefasst (Kein-Bedarf: kein landseitiger Hebel).
3. Tests: K4-Test entfällt mit Verweis auf Befund (kein terrain.ts-Change → nichts zu
   pinnen; die Probe JSON ist der Beleg).
4. Probe-Wiederverwendung (w2-Nachher): das Skript-eigene `pass` verlangt `land.n ≥ 4`
   UND `water.n ≥ 4` messbare Punkte — auf dem Vorher-Befund (Landseite dunkel) liefert
   es `pass: false` ohne Messfehler; beim Nachher-Lauf die JSON-Werte direkt lesen
   (Determinismus/Renderer/Profile), Kriterium ggf. dort anpassen.

Belege: `~/games/.evidence/m11-render3d-ufer-saum-terrain/` (JSON + alle Shots),
Kontaktbogen in git: `shots/abnahme/m11-ufer-saum-terrain-vorher-kontaktbogen.png`.
