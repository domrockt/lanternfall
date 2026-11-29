# Lane m11-render3d-boden-naht

Nebenfund der K4-Abnahme weapon-fx-zielbild (requests.md 2026-11-29): „gerade
Nahtkante im Boden der Evo-Gruppe oben rechts — vermutlich Welt-/Terrain-Ebene
(Chunk-Grenze TerrainRing oder WorldField-Kachelung)". Befund war NICHT
verifiziert; K1 = Repro + Verifikation.

## K1 — Ergebnis: **WIDERLEGT** (Boden-/Chunk-Naht). Belegte Quelle: FX-Quad-Kante

**Probe:** `scripts/m11-boden-naht-probe.mjs` (eingefroren, verbindlicher Lauf
2026-11-29 17:1xZ, JSON: `~/games/.evidence/m11-render3d-boden-naht/boden-naht-probe.json`).

- Setup: WorldField (Terrain + Wasser) + LightsRig + PostPipeline + DetailLayer,
  Spiel-Pfad 1:1 (`world.update`, `lights.setBiome`, Texel-Snap,
  ZIELSZENE_CAM_GAME, native 1280×720). 4 Kamerapositionen: 3× gezielt auf
  32-m-Chunk-Grenzen (Ziele (32,40), (40,64), (64,56)) + Held-Framing (48,48)
  als Befund-Repro. Modi: pure / details / albedo (uDbg=1) / direct (ohne Post).
- Metrik: projizierte Boden-Polylines je Kamera — Grenzlinien (nächste
  32-m-Grenze je Achse) vs. parallele Kontroll-Linien (±4/±8 m Versatz);
  Nahtstärke = |meanSigned| Luma-Sprung quer zur Linie (Vorzeichen-Kohärenz
  unterscheidet lange gerade Kanten von Rauschen).
- Entscheidungsregel (VOR der Messung festgelegt): bestätigt wenn
  Grenz-Nahtstärke ≥ 2× Kontroll-Max UND ≥ 4/255.

**Messwerte (JSON `verdict`):**

| Pfad | boundarySeamMax | controlSeamMax | ratio | Urteil |
|---|---|---|---|---|
| pure (Licht+Post)   | 0.60 | 3.14 | 0.19 | keine Naht |
| details             | wie pure, kein Grenz-Signal | | | keine Naht |
| direct (ohne Post)  | 0.07 | 0.11 | 0.64 | keine Naht |
| albedo (uDbg=1)     | 14.27 | 12.21 | 1.17 | kein Grenz-Signal (Gradient, beide gleich) |

→ **Keine Chunk-Naht messbar** — an keiner der 4 Kamerapositionen, in keiner
Schicht (Licht, Albedo/Splat, Post). Beleg-Shots:
`~/games/.evidence/m11-render3d-boden-naht/shot-cam{0..3}-{pure,details,albedo,direct}.png`.

**Geometrie-Nachweis zusätzlich:** im ZIELSZENE-Framing (Held 48,48, Kamera
dist 14 / tilt 50 / fov 25) ist KEINE 32-m-Grenze sichtbar — alle vier Grenzen
(x/z ∈ {32,64}) liegen ≥ 16 m lateral bzw. ≥ 24 m hinter dem Blickpunkt und
fallen aus dem Sichtfeld (sin/cos-Rechnung im Probe-JSON dokumentiert). Die
gerade Kante im Befundshot (`~/games/.evidence/m11-render3d-weapon-fx-zielbild/gruppe-evo.png`,
~x 930–1035, y≈346) kann daher **keine** Chunk-Grenze sein.

**Belegte Quelle — FX-Quad-Kante (Diskriminierungs-Repro, gleicher Spiel-Pfad):**

- `~/games/.evidence/m11-render3d-boden-naht/evo-repro-ohne-fx.png` — Zielszene
  mit Gegnerschar, **ohne** Evo-FX: keine gerade Kante im Boden.
- `~/games/.evidence/m11-render3d-boden-naht/evo-repro-mit-fx.png` — derselbe
  Frame, Evo-Bogen (6 Signaturen, Radius 4,4 m, Winkel 160–380°, identisch zur
  weapon-fx-Gruppe) gespawnt: gerade Kanten erscheinen exakt an den
  additive-Quad-Grenzen (thunder/wrath-Beam-Segmente unten links,
  thorn_storm-Speichen rechts, geclippte Glow-Quad-Kanten oben rechts).
- Die Radial-Quads der fx.ts-Quad-Pipeline haben EIN Quad je Effekt (K4-Befund
  der weapon-fx-Lane); erreicht der Falloff an der Quad-Berandung nicht 0,
  liest die Grenze als gerade „Nahtkante im Boden". Die Evo-Signaturen
  spawnen genau rechts/oben rechts des Helden (ZIELSZENE_M25_EVO_ANGLE_DEG
  −60…60°) — deckt die Befund-Lage „Evo-Gruppe oben rechts".

## Konsequenz

- K2 (Fix terrain.ts/worldfield.ts) **entfällt** — dort gibt es nichts zu
  fixen; beide Dateien sind unverändert.
- K3 (Nachher-Metrik) und K4 (Farb-Band-Regression) entfallen (kein Fix).
- Der echte Befund gehört zur bereits gemeldeten Nachfolge-Karte
  „geformte Waffen-/Evo-FX" (Job m11-render3d-fx-shapes, fx.ts-Quad-Pipeline):
  das Quad-Clipping (Falloff ≠ 0 an der Quad-Kante) ist ein weiteres Symptom
  desselben Kernmangels und dort mitzubehandeln (z. B. Falloff-Anhebung am
  Quad-Rand oder mehrere Quads je Signatur).
- Boden-Palette/Falloff-Themen (torfiger Boden, Moos-Inseln, Laternenkreis)
  sind von dieser Lane NICHT angefasst — keine Regression möglich.

## Abnahme

- [x] Kanten-Metrik vor/nach im Probe-JSON — entfällt (Widerlegung; Vor-Messung
  = obige Tabelle, „nach" nicht definiert, da kein Fix).
- [x] art-director-Stichprobe — entfällt (kein Nachher-Zustand).
- [x] Kein Doppel: terrain.ts + worldfield.ts unangetastet (claims für diese
  Lane, beide im Commit ohne Code-Änderung).
