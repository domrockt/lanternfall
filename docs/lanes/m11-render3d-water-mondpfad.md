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

## K2 — Streak-Term

`src/render3d/water.ts`: Streak-Term mit deterministischer Glanzmitte
`moonPathCenterXZ` (Spiegelung der Licht-Richtung an der Wasserebene: cam +
(camY/L.y)·L), JS-Spiegel `moonPathWeightAt` (laterale 3 harte Toon-Stufen,
weicher Anlauf ab Vordergrund, Glanzmitte-Boost, exp-Dämpfung mit Entfernung —
Konstanten MOON_PATH_*). Interaktionsfrei zum Schaum: der Schaum-Term bleibt
unangetastet, der Pfad wird multiplikativ mit (1 − foam) abgeschaltet. Anwendung
NACH dem Nebel-Mix (Pfad = Mondlicht, wird nicht vom Distanznebel aufgehoben),
als Toon-Mix Richtung uGlintCol (Gain 0.5, Obergrenze 0.55) statt Addition —
ein rein additiver Pfad blies in der ersten Nachher-Probe zu einer weißen Blase
auf (Lehrbuch, Probe-Runde 4).

Probe rc=0 (night + dawn), tsc sauber.

## K3 — Tageszeit-Kopplung + Test-Pins

`WaterSurface.setDayNight(simSeconds)` konsumiert `dayNightAt` (daynight.ts NUR
gelesen): dawnK 0 (Nacht) → Intensität bitgleich 1, dawnK 1 (Dawn) →
MOON_PATH_DAWN_KEEP 0.35. `tests/render3d-water-mondpfad.test.ts`, 5 Tests:
(1) Glanzmitte pinnt Zahlen (cam 60/20/80, L −0.8/0.3/−0.52 → Mitte
(6.667, 45.333)) + Bitgleichheit + Flachmond-Stabilität, (2) Pfad-Gewicht:
Maximum an der Glanzmitte = exp(−tC/90), lateral Toon-Stufen nicht-steigend,
fern gedämpft, deterministisch, (3) Tageszeit: Nacht bitgleich 1, Dawn 0.35,
NaN → sicherer Nacht-Default, (4) Palette-Treue, (5) moonDirOf-Verträglichkeit.
Suite grün (npm test, 74 Dateien), npm run build grün.

## K4 — Vorher/Nachher + art-director

Shots (git): `shots/abnahme/m11-water-mondpfad-{before,after,after-dawn}-shore.png`
(+ je `_2x.png`, nearest 2×); Rohdaten + JSON in
`~/games/.evidence/m11-render3d-water-mondpfad/` (Renderer iGPU, 2× bitgleich).

**art-director Runde 1: FAIL (3/5)** — Wash reduziert, Tiefe/Schaum lesbar (4),
Dawn-Kopplung eindeutig (4), ABER kein elongierter Streak erkennbar (runder
Fleck, Gradient-Hülle statt Toon-Bänder). Korrektur (Iteration A): längs
Anlauf + Glanzmitte-Boost statt Gauß um die Mitte (Pfad läuft vom Vordergrund
in die Tiefe), laterale 3 harte Toon-Stufen, Breitenzuwachs 0.06 → 0.012/m
(Perspektive: vorne breit, hinten schmal), quer verlaufende Wellen-Lichtbänder
(toonBand aus dem Wellenfeld), Anwendung nach dem Nebel-Mix.

**art-director Runde 2: FAIL (3,5/5)** — Positiv: Ansatz am Ufer, elongiert,
3 harte Toon-Stufen mit durchscheinendem Wellenfeld, kein Wash-Ghost, Dawn-
Kopplung eindeutig (2: 4,5 · 3: 4,5). Ein Blocker: der Pfad-Keil lief zum
Horizont auseinander (las sich als Lichtkegel aus dem Himmel, nicht als
Spiegelung). Korrektur (Iteration B): Welt-Breite konvergiert jetzt explizit
(MOON_PATH_WIDTH_TAPER_M −0.028/m, min 0,4 m — vormals +0,012/m), Projektion
erzeugt den Fluchtpunkt. 14/14 Tests grün, after/after-dawn-Shots erneuert
(Commit 9269919c).

**art-director Runde 3: PASS (4,3/5)** — Blocker behoben und verifiziert: der
Pfad läuft vorne breit (~24 % Bildbreite am Ufer) und hinten schmal (~5 %) auf
einen Fluchtpunkt zu; Noten 4,5 / 4,5 / 4,5 / 4. Toon-Stufen und Wellenfeld
lesen sich als Spiegelung, kein Wash, Schilf/Schaum/Tiefe unversehrt, Dawn-
Kopplung eindeutig. Nicht blockierende Anmerkungen → Folgekarten: (a) Pfad-
kanten 1–2 px durch das Wellenfeld mitziehen lassen (organischer), (b) Schilf-
Rim-Light im Pfad, (c) Frischling-Shot gegen das ZIELBILD, sobald die Nebel-
Lane den Staging-Wash reduziert.

## Offene Punkte

- Pfadkanten organisch (Wellen-Auslenkung 1–2 px) — Folgekarte (art-director
  R3, nice-to-have).
- Schilf-Rim-Light auf der mondzugewandten Seite — Folgekarte (art-director R1/R3).
- Staging: heller Szenen-Nebel rechts der Bildmitte überlagert die Pfadmitte
  (fremde Lane); finaler Stimmungs-Shot gegen das ZIELBILD nach deren Fix.

