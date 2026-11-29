# Lane m11-render3d-pickups-elite-bonus (M11, v2 render3d)

Visueller Abschluss des Elite-Bonus (offener Punkt aus m11-render3d-pickups-gems-bind):
Bei Elite-Tod (DEATH-Event mit `aux === 1`, Merge der Lane m11-render3d-elite-death-aux)
droppen 2 große Kristalle — sichtbar, sogbar, sammelbar wie Gems.

## Karten

### K1 — aux-Konsum über die Brücke (nur lesen) — #19681, Commit eba70667
- `src/render3d/pickups.ts`: DEATH-Event mit `aux === 1` → Elite-Drop-Pfad via
  `gemSizesForDeath(rng, elite)` (Sim-Kern, op-für-op v1-Parität). Die Brücke wird
  NUR LESEND konsumiert; `src/sim/**` und `simEventsBridge.ts` (Fremd-Claims) nicht
  angefasst.
- `PickupEventSource` (count/peek/drain) als Leseseite des Ring-Vertrags für Tests/Probe.
- Merge-Pfad (volles Feld): wiederverwendeter ältester Slot verliert die Elite-Markierung,
  XP bleibt über `pendingXp` VOLL erhalten — nur der Elite-Look verfällt (dokumentiert).

### K2 — Elite-Drop-Visual — #19682, Commit 56ebd3fd
- Eigene Atlas-Zelle 4 (`PICKUP_CELL_ELITE`), `drawEliteGem`: Lantern-Gold-Körper
  (0xffd77a), Glow-Facette oben links, Flame-Schatten (0xcf6b26) als untere rechte
  Kante, untere Spitze emberOrange (0xa84a21), 1 px Sparkle (Blinken im Shader),
  enger Glow-Halo-Ring um die Silhouette.
- `ELITE_GEM_HEIGHT_M = 1.595 m` = 2× der große Standard-Gem (0.7975 m); unter dem
  32-Texel/m-Budget. Render mappt Elite-Marking (WeakSet `eliteGems`) auf Zelle + Höhe.
- Elite-Look NUR an den 2 garantierten großen Kristallen (`elite && s > 0`); der
  gewürfelte Kristall bleibt Standard-Gem (Fix in K3, Sichtbefund: sonst las sich
  der Drop wie 3 Elite-Kristalle).
- 1. Sichtkorrektur nach erster Runde (Pause-Snapshot 94050b90): Gold-dominanter
  Körper (eine flächige Schattenhälfte las den Kristall wie ZWEI Gems wirken) und
  engerer Halo-Ring (die breite Halo-Bar oben/unten las sich wie Hut/Füße).
- 2. Sichtkorrektur nach art-director-Abnahme 1 (FAIL, 2 Punkte):
  - **Skala:** Gemessen ~4–5× statt 2× — Ursache: die Elite-Zelle enthält 21
    Körper-Texelreihen gegenüber 11 beim Standard-Gem; 2× Zellhöhe (1.595 m)
    machte den sichtbaren Körper 3,8×. Fix: Zellhöhe so, dass der KÖRPER = 2×
    Körper des großen Standard-Gems: `ELITE_GEM_HEIGHT_M = (2·0.7975·11)/21
    ≈ 0.8355 m`. Texel-Korn ≈ Standard-Gems (0.0261 vs. 0.0249 m) — einheitliches
    Bildraster. Test pinnt jetzt die Körperquote statt der Zellhöhe; das alte
    Pin „Elite-Zelle > Herz-Zelle“ entfallen (Herz 0.9 m bleibt Muss aus
    gems-bind, Elite-Körper bleibt das Unterscheidungsmerkmal).
  - **Halo:** alle Glints 1 px und direkt anliegend am Kern (vorher losgelöste
    2–6-px-Blöcke, wirkten klebrig/blockig).

### K3 — Sog/Pickup-Kompatibilität gepinnt — #19683, Commit 45ab19ad
- `tests/render3d-pickups-elite-bonus.test.ts` (9 Tests, grün): 0/1/2 Elites —
  Drop-Zahl (Elite = 3 Drops: 1 gewürfelt + 2 große), RNG-Bitgleichheit mit/ohne
  aux-Bit, Sog-Radius gepinnt (`magnetRadiusFor` unverändert), Collect, Merge-Pfad,
  Determinismus.
- gem-sog-Serie unverändert: keine Änderung an Sim-Kinematik, nur Sicht-Dekoration.

### K4 — Probe + Sichtbeleg — #19684, Commit (dieser)
- Probe `scripts/m11-elite-bonus-probe.mjs`: füttert den Ring-Vertrag
  (PickupEventSource-Double) mit 1 Elite-Tod + 30 Standard-Toden, Bot fährt durchs
  Feld. KEINE FPS-Messung (feste 60-Hz-Substeps) → ohne flock.
- **Ergebnis (rc=0, alle 6 Tore grün), Belege in `~/games/.evidence/m11-render3d-pickups-elite-bonus/`:**
  - Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
    kein SwiftShader (Renderer-Pflicht erfüllt).
  - 0 JS-Fehler (pageerror/console).
  - Feld: `elite=2 gems=33 mesh=33 active=33` — genau 2 Elite-Kristalle gemappt,
    30+3 Drops, keine Leichen im Mesh.
  - Sog-Serie: 5 Frames (`elite-bonus-sog-01..05.png`, assembliert
    `elite-bonus-sog.gif`) WÄHREND des Zugs — die Goldmasse wandert sichtbar auf
    die Laterne zu; danach 1 Collect-Frame (`elite-bonus-collect-1.png`).
  - Endstand: `collected=13 xp=66` zum Serienende — Elite-Kristalle sind
    soggbar/sammelbar wie Gems.
- **Sichtbefund (dokumentierte Sim-Treue, kein Fehler):** Beide Elite-Kristalle
  droppen am selben Todespunkt; die v1-treue Pop-Streuung (`(rng-0.5)*30` px/s,
  Dämpfung 0.96/tick) verursacht nur ±wenige px relative Versetzung — das Paar
  liest sich am Drop-Punkt als EINE große Goldmasse. Die „2“ ist über
  Telemetrie (`lastEliteRendered=2`), Drop-Zahl-Tests und Feld-Zähler belegt,
  nicht über getrennte Silhouetten. Eine Trennung würde eine Sim-Änderung
  (Fremd-Claim `src/sim/**`) bedeuten und wurde bewusst NICHT vorgenommen
  (art-director 1. Abnahme: als Sim-Treue akzeptiert).
- Kontrolleure: reviewer zu K3 → **PASS** (siehe K3); art-director → Urteil unten
  (1. Abnahme FAIL: Skala ~4–5×, Halo-Blöcke, Sog-Beleg fehlte — alle 3 Punkte
  nachgebessert, 2. Abnahme unten).

## Urteile der Kontrolleure

- **reviewer zu K3 (#19683, Commit 45ab19ad): PASS.** Claim-Grenzen ok (genau
  pickups.ts + Testfile); Tests echt: 0/1/2 Elites iteriert, RNG-Bitgleichheit
  über unabhängige Referenz-Replikation (`gemsSnapshot`-Stringvergleich aller
  SoA-Felder), Sog-Radius exakt gepinnt, Merge-Pfad mit realistischer
  XP-Erhalt-Prüfung, Determinismus bitgleich; 9/9 grün. Nit (kein Blocker):
  aux=0-Bitgleichheit repliziert gegen lokale Referenz, nicht gegen den
  gems-bind-Layer selbst.
- **art-director 1. Abnahme (K4): FAIL, 3 Punkte** — ① Skala ~112 px Kern
  gemessen statt ~55–60 px (4–5×), ② Halo-Glints als losgelöste Blöcke,
  ③ Sog/Collect nur durch Abwesenheit + Telemetrie belegt (Shots nach dem
  Collect). Asset-Note 4/5 (Form/Facetten/Palette auslieferbar). → alle 3
  Punkte nachgebessert (Skala Körper-basiert 2×, Halo 1 px anliegend,
  Sog-Frame-Serie + GIF während der Wirkung).
- **art-director 2. Abnahme (K4): PASS (Note 4,5, auslieferungsreif).** Belege:
  Skala gemessen 1,87–1,90× gegen LARGE-Referenz (Fix wirksam, 4–5× behoben;
  Anmerkung: die Erwartung „22–30 px → 52–60 px" bezog sich fälschlich auf
  MEDIUM-Körper); Halo-Glints reihenprofil-verifiziert direkt anliegend (Kappe,
  seitliche Nubs, Glut — kein Block mehr); Sog-Zug im GIF messbar sichtbar
  (Zentroid ~29 px/Frame Richtung Laterne, (574,180) → (459,178)); Pixel-Grid/
  Palette sauber, 0 JS-Fehler, Mesa Intel iGPU. Nicht-blockierende Nachbesserungen
  (Probe-Qualität, keine Asset-Defekte): künftig 1–2 karmesine LARGE-Gems ins
  Probe-Feld legen (direkter 2×-Vergleich) und ggf. einen Collect-Frame mit der
  Masse noch am Laternenrand.

## Abnahme

- [x] Gepinnte Tests grün (9/9, `npx vitest run tests/render3d-pickups-elite-bonus.test.ts`)
- [x] Probe rc=0, alle Tore pass (inkl. sogSeries ≥ 3 Frames)
- [x] iGPU-Renderer-String (Mesa Intel RPL-S, kein SwiftShader)
- [x] reviewer-OK zu K3 (PASS oben)
- [x] art-director-Sichtcheck 2. Abnahme: PASS (Urteil oben)

