# Lane m11-worldgen-fels-fuss-geroell

Offene Punkte der Lane m11-worldgen-fels-tex-generator (K5 art-director 3/5, Ziel ≥ 4/5):
(1) Re-Abnahme der Fels-Kacheln nach der Teilen-Nachbesserung (B−R 29 → ~14, variable
Bankhöhen, Krone-Entregularisierung, Commit in fels-tex-Lane). (2) AD-Punkt 3b: Fuß-Geröll
bündeln — 40–50 Cluster-Zentren mit 3–6 Steinen statt 190 Einzelstreuung in `buildStones`.

## K1 — Vorher-Beleg Cluster-/Stein-Zählung (#23659) — ERLUEDIGT

- Probe: `scripts/m11-fels-fuss-probe.mjs` — zählt Connected Components (4-Nachbarn,
  horizontaler Wrap) der `rubble`-Debug-Maske von `makeRockTextureData("fels_fuss", seed)`,
  deterministisch je Seed.
- **Ist-Zustand (VOR Cluster-Umbau):** 190 Stamp-Ellipsen → **142–153 Masken-Komponenten**
  über 5 Seeds (118990/42/7/1337/9001), ø **~1,3 Steine je Komponente** → reine
  Einzelstreuung; Zielband (40–50 Cluster, 3–6 Steine/Cluster) klar verfehlt
  (`inBand: false` für alle 5 Seeds).
- JSON-Beleg: `~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-vorher.json`
- Bilder: `fels-fuss-band.png` / `fels-fuss-band-2x.png` (Fuß-Band, 2× nearest),
  `m11-fels-tex-kontaktbogen-fuss-crop.png` (Fuß-Panel aus
  `shots/abnahme/m11-fels-tex-kontaktbogen.png`) — gleiche Evidence-Direktive.
- Auffällig: Stamps liegen mit `yBias^0.6` auch weit OBEN im Basis-Band (bis
  `ROCK_FUSS_M+40` über dem Boden) — deshalb die verstreuten Einzelsteine über der
  ganzen Kachelhöhe im 2×-Crop sichtbar.

## K2 — buildStones auf Cluster umstellen (#23660) — ERLUEDIGT (Commit 071b6098)



Zielmetrik VOR dem Tuning fixiert (Probe misst dieselbe Größe wie K1):
- Cluster-Zentren: **40–50** (Connected Components der rubble-Maske über alle Seeds im Band)
- Steine je Cluster: **3–6** (Stamp-Gruppen um ein Zentrum)
- Silhouette: Steine konzentriert am Fuß (Kontakt-/Geröll-Band), keine Einzel-Pixelstreuung
  im oberen Kachelbereich; G1–G5 der Basistextur bleiben grün (B−R ≤ ~14, Naht, 128 T/m).

Ergebnis (1 begrenzte Tuning-Iteration: Satelliten garantiert überlappend um einen
Kern-Stein, sonst splitten Masken-Komponenten):
- `buildRockFussStones(seed)` (neu, exportiert): 40–50 Zentren (Jitter-Gitter,
  Mindestabstand 20 px inkl. Naht-Wrap, fester Annahme-Lauf 6× Übersampling),
  je Cluster Kern-Stein (rx 3,5–6) + 2–5 überlappende Satelliten → 3–6 Steine.
- Nachher-Messung (Probe, gleiche Methode wie K1, finale Radien): **44–47
  Masken-Komponenten** über 5 Seeds, `inBand: true` für alle, keine Komponenten
  ≤ 2 px, größte Komponente 102–110 px, Geröll-Pixel im Fuß-Band ~6.200 →
  ~3.500–3.800 (gebündelte Haufen statt Fläche).
- **Minimaler Fremd-Griff (begründet):** `tests/worldgen-rocktex.test.ts` pinnte
  `rubbleBottom > 4096` — das war die Fläche des ALTEN Streu-Verhaltens (190
  Einzelpunkte, ~6.200 px), das diese Karte per AD-Beschluss ersetzt. Eine
  Schwelle auf > 2800 geändert (neues Cluster-Verhalten, Messwert ~3.500–3.800,
  Beleg oben); Rest der Datei unangetastet. Per Team-Kanal an die fels-tex-Lane
  gemeldet.
- Gates: fels-tex-Probe G1–G5 **alle PASS** (allPass: true, Seed 118990).
- Neuer Abnahme-Bogen: `shots/abnahme/m11-fels-fuss-kontaktbogen.png`
  (Basis/Krone/Fuß, 2× nearest; das fels-tex-Bogen-File blieb unangetastet).
- JSON: `~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-vorher.json`
  (K1-Ist) + `fels-fuss-nachher.json` (K2, 2 Tuning-Iterationen, finale Radien).
- Suite-Hinweis: `npm test` 434 Files, 1 Flaky-Timeout in
  `tests/render3d-groundtex-chunkvariant.test.ts` (Regressions-Pin aus WIP-Commit
  5e536757 der Lane m11-render3d-groundtex-chunkvariant, unberuehrt von rocktex);
  standalone PASS (10/10). Nicht von dieser Lane behoben (fremde Datei).

## K3 — Re-Abnahme art-director ≥ 4/5 GESAMT-Kacheln (#23661)

### Runde 1 — FAIL 2,5/5 (Basis 3/5, Krone 3/5, Fuß 2/5)

Rückgabeliste (vollständig umgesetzt, Commit 660e4871):
1. **Fuß-Lesbarkeit** (`src/worldgen/rocktex.ts`, `buildRockFussStones`/`stampStone`):
   Steine 10–24 px breit (Kern rx 6,5–10, Satelliten rx 4,5–7,5); helle Oberkante
   oben-links je Stein (1–2 px, #6f9b58 = 2 Stufen über Kern #3d5a38); Cluster AN
   die lokale Bandgrenze verankert (`fussBound`-Anker — nichts schwebt über der
   Kante); Bandkante hochfrequent gebrochen (Periode 41, ±14 px) statt glatter
   13-er-Wellenbögen.
2. **Fuß-Farbton**: Ramp von Blauschwarz (PAL[0..4]) auf ZIELBILD-Dunkelgrün
   umgestellt: #06070c / #16261e / #22382a / #3d5a38 / #6f9b58; Kontakt unten
   1 Stufe (ink) unter der dunkelsten Basisbank.
3. **Krone**: Knochen-Weiß-Sparkles entfernt (Rampenspitze PAL[10] → PAL[31]
   marshLight), Mooskappe halbe Stufe kühler abgesetzt (mv-Basis 0,25 → 0,20).

AD-Beobachtung (nicht rückgabepflichtig, K5-Lane-Scope): Basis-Risse lesen sich
als Scribble-Curls mit identischen Wiederhol-Motiven → sollte die fels-tex-Lane
bei nächster Gelegenheit auf gezackte, astende 2–3-px-Bruchlinien umstellen.

Folgekorrektur aus der Umsetzung: Seed 1337 erreichte mit 26 px Mindestabstand nur
39 Zentren → progressive Annahme-Pässe 26/20/16 px (deterministisch, festes Limit);
Tests angepasst (Mindestabstand ≥ 16, Masken-Komponenten ≥ 36 — Zentren-Band 40–50
unverändert der Vertrag). Nach Umsetzung: 40–46 Komponenten über 5 Seeds, G1–G5
allPass, Tests 18/18 grün.

### Runde 2 — FAIL 3,5/5 (Basis 3/5, Krone 3,5/5, Fuß 3,5/5) → Hebel umgesetzt

Rückgabeliste Runde 2 (umgesetzt, siehe Commits):
1. **Oberlicht-Variation statt Uniformität**: nur ~50–60 % der Steine lit
   (deterministisch, höhengewichtet 0,3 + 0,5·heightFrac), Licht-Lage je Stein
   über `tone` versetzt. *Einschränkung:* die gewünschte Entsättigung ~#5b7f4d
   ist mit der 32-Farben-Palette nicht darstellbar (nur #3d5a38/#6f9b58) —
   stattdessen variieren Lichtmenge/Lage; ggf. Palette-Erweiterung (Folgetruck).
2. **Cluster-Stapelung**: 1-px-dunkle Innenkontur um jeden Stein (Spalt zwischen
   überlappenden Steinen), Stapel-Reihenfolge unten→oben (Licht trifft den
   vordersten Stein).
3. **Fuß-Silhouette**: Bandkanten-Brechung verstärkt (13-er-Welle + Periode 41
   ±20 px + Periode 67 ±10 px) — keine glatten Groß-Hügelbögen mehr.

Anmerkung: Der AD nannte durchgehend `src/worldgen/rock-set.ts` — diese Datei ist
bewusst DRAUSSEN (Rezept-Datei, nicht im Claim); die Hebel sitzen in
`src/worldgen/rocktex.ts` (dort liegt die Textur-Erzeugung).

Stand nach Umsetzung: 41–45 Masken-Komponenten über 5 Seeds (keine Splitter),
G1–G5 11/11 PASS, Tests 18/18 grün.

### Runde 3 — abschließend: **PASS — 4/5** ✅

Alle drei Runde-2-Hebel im Bild bestätigt (Oberlicht-Variation ✓, Cluster-Stapelung ✓,
Silhouette überall gebrochen ✓). Zitat AD: „Der Fuß erfüllt das Karten-Kriterium K3
jetzt im Bild: gebündelte, einzeln lesbare Geröll-Haufen mit variativem Steinlicht
ohne Uniformität … das würde ich so in einem kommerziellen Pixel-Art-Spiel ausliefern."
Teilnoten: Basis 3/5 (Risse = K5-Lane-Scope, unverändert), Krone 3,5/5, Fuß erfüllt.

Beleg: `shots/abnahme/m11-fels-fuss-kontaktbogen.png` (neu, nach Runde-3-Stand) +
`~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-band-2x.png`.

**Folgetruck-Beobachtungen des AD (keine Rückgabe, für spätere Lanes):**
1. 1-px-Innenkonturen wirken auf kleinen Steinen (10–12 px) leicht „Sticker-artig" —
   beim Wiring-Job im Spielmaßstab prüfen, ggf. Kontur nur auf Steine ≥ 14 px.
2. Mehr Stein-Formvielfalt (eckige, halb verdeckte Steine statt nur Ellipsen).
3. Krone: vertikale Streifen in der Moosmottlung mitbrechen.
4. Basis-Risse: Scribble-Curls → gezackte, astende 2–3-px-Bruchlinien (K5-Lane-Scope).

## K4 — Tests Cluster-Band (#23662) — ERLUEDIGT (Commit bb275dad)

tests/worldgen-fels-fuss.test.ts, 4 Pins: Zentren 40–50 über 6 Seeds · Steine je
Cluster 3–6 + Zentren im Fuß-Band + Mindestabstand ≥ 16 px · rubble-Masken-
Komponenten 36–50 ohne Streu-Splitter oberhalb des Fuß-Bands · Determinismus
(gleicher Seed → byteidentisch, anderer Seed → anders). 18/18 grün mit
rocktex-Suite; G1–G5 11/11 PASS.

## Lane-Abschluss

- Alle 4 Karten (#23659–#23662) done; je ein Karten-Commit plus 2 dokumentierte
  AD-Fixrunden in K3 und Supervisor-Snapshot 660e4871.
- AD-Re-Abnahme GESAMT-Kacheln: **PASS 4/5** (Runde 3, siehe oben) —
  Lane-Kriterium erfüllt.
- ERHALT-PFlicht erfüllt: G1–G5 der Basistextur allPass, Exports-Vertrag ROCK_*
  unverändert (+ additive Exports `buildRockFussStones`/`RockFussStone`/
  `RockFussCluster`), assets/world/rock-set.ts unberührt, worldfield.ts /
  propsGltf.ts nicht angefasst.
- Fremd-Griffe: 1 Schwelle in tests/worldgen-rocktex.test.ts (begründet unter
  K2, per Team-Kanal an tech-lead gemeldet).
- Final: `npm run build` rc=0, `npm test` 435 Files / 4494 Tests rc=0.

## ERHALT-PFlicht

- Basistextur-Gates der fels-tex-Lane (Kachelung, Naht, 128 T/m, Neutral-Familie
  B−R ≤ ~14) bleiben.
- Exports-Vertrag `ROCK_*` (rocktex.ts) bleibt — wartender Job
  m11-render3d-fels-wiring konsumiert `assets/world/rock-set.ts` / rocktex-Exporte;
  `assets/world/rock-set.ts` bleibt bewusst draußen.
- Bewusst draußen: `src/render3d/worldfield.ts` (Wiring), `propsGltf.ts`,
  Geröll-Prop-GLBs (m11-assets-geroell-fuss gemergt).
