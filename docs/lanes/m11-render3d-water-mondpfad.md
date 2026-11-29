# Lane m11-render3d-water-mondpfad

Ziel (Dom 21:50Z Punkt 4, Kurs Optik/Effekte): Mondpfad/Licht-Streak auf der
Wasser-Oberfläche im 3D-Proto — Glanzspur in Licht-Richtung, Dämpfung mit
Entfernung, verträglich mit Schaum-/Ufer-/Schilf-Termen, Intensität an die
Tageszeit-Kurve gekoppelt (Konsum der daynight-Exporte, kein Edit an
daynight.ts/worldfield.ts).

Karten: #19059 K1 Baseline, #19060 K2 Streak-Term, #19061 K3 Tageszeit + Tests,
#19062 K4 Vorher/Nachher + art-director, #19063 K5 Doku/.lane-done.

## K1 — Baseline (tag=before, phase=night, Probe rc=0)

Belege: `~/games/.evidence/m11-render3d-water-mondpfad/before-{shore,overview}.png`,
`before-probe.json` (Renderer iGPU, kein SwiftShader; Determinismus 2× bitgleich).

IST-Parameter des Mond-Glanz-Terms (`src/render3d/water.ts`, Block „Mond-Glanzstreifen“):

| Parameter | Wert | Quelle |
|---|---|---|
| Licht-Richtung (Nacht, lights.ts-Mond) | (−0.7998, 0.2999, −0.5199) | `moonDirOf`, flacher NW-Mond, Elevation ≈ 17.5° |
| Pfad-Azimut-Fenster | `smoothstep(0.99, 0.999, along)` ≈ 2.5–8° um die Mond-Achse | water.ts |
| Sparkles (Half-Vektor) | spec > 0.945/0.97 → 0.22/0.45 | water.ts |
| Grund-Schimmer | 0.05 · path · smoothstep(0.5, 0.9, depth) | water.ts |
| Glanzfarbe | PAL[12] candleWhite | WATER_LOOK_COLORS.glint |
| Kamera shore | (37.72, 5.14, 57.44), Blick W/NW über das Wasser | Probe |

**Befund Baseline:** Der Mondpfad ist im before-Short **nicht ablesbar**. Gründe:
(1) Azimut-Fenster extrem schmal und an `depth ≥ 0.15` gekoppelt — nahe Ufer
leer; (2) kein Pfad-Träger zwischen den Sparkles; (3) Distanz-Fog/Mist hebt den
fern Teil der Fläche auf Hellgrau (weiße Wash-Fläche rechts oben im Shot), der
Glanz geht dort visuell unter. Staging-Entscheidung: die Laterne steht im Probe
hinter der Kamera (Anker shore+16/+10) — ihr ~12-m-Fleck überstrahlte im ersten
Lauf den gesamten Nahbereich; Subjekt dieser Lane ist der Pfad (lights.ts
unangetastet, nur Probe-Anker).

Soll (K2): Streak-Träger entlang der Spiegelachse der Licht-Richtung —
Glanzmitte = Spiegelungspunkt des Monds an der Wasserebene (deterministisch),
laterale sanfte Ausklingung, Dämpfung mit Entfernung, Pfad-Term interaktionsfrei
zum Schaum (multiplikativ (1−foam)), Fog-Cap bleibt.

## K2 — Streak-Term (nach Umsetzung ergänzt)

## K3 — Tageszeit-Kopplung + Test-Pins (nach Umsetzung ergänzt)

## K4 — Vorher/Nachher + art-director (nach Umsetzung ergänzt)

## Offene Punkte

- (keine)
