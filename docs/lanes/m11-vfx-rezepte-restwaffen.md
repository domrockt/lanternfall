# Lane m11-vfx-rezepte-restwaffen – Rezepte + Flipbooks für die 4 restlichen Basiswaffen

**Rolle:** vfx-artist (Ilse) · **Kontrolle:** vfx-check · **Branch:** `m11-vfx-rezepte-restwaffen`
**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Waffen-VFX Frostnova und Kettenflegel.md` (Skills `weapon-vfx-forge`, `vorbild-zuerst`)
**Styleguide (verbindlich):** `coding-brain/Wissen/Waffen-VFX-Styleguide.md` v1.1 §2–§4
**Werkzeug:** `~/games/.tools/vfxforge.py` (nur stdlib, deterministisch; Stand `c9d3cbd`, Fixes `f9f9a6f`/`65341c9`)
**Spielcode:** nicht angefasst (src/** tabu, Einbinden = eigene Lane).

## K0 – Vorbild gesehen + Frame-Tabellen (Ist-Aufnahme)

Angesehen (nicht nur gelesen):
- `~/games/.vfx/out/frost-nova-ingame.gif`: F1 Flash+kleiner Ring → 70/92/100 % über 4 Frames,
  Ring wird dünner, F5 Scherben stehen, F6/F7 Bayer-Dissolve. Farbe kalt/alpha, kein add.
- `~/games/.vfx/out/flail-swing-ingame.gif`: F1 Sichel sofort voll, F2/F3 gehalten (150 ms),
  F4 zieht sich vom Ende zurück, F5 Dither-Rest. Gewicht über `hold`, nicht über Doppel-Frames.
- Kontaktbogen der beiden zum Vergleich: `~/tmp/m11-vfx-rezepte-restwaffen/*_strip.png`.

Lehren, die in jedes Rezept eingegangen sind: **Zeitkurve statt Bild** (F1 = volle Form, dann halten,
dann zurückziehen/zerfallen), **nur Palettenrampen**, **im 40°-Vorschau-GIF prüfen**,
**1-bit-Silhouette muss die Waffe allein tragen**, keine Duplikat-Frames (Gewicht = `hold`).

### Daten aus `src/data/weapons.ts` (Hitbox/Ausdehnung)

| Waffe | Feld | Wert | Quelle |
|---|---|---|---|
| Glutfunke | Hitbox-Kreis r | **3 px** | Styleguide §4.1 (`hitboxShape: circle`) |
| Dornensalve | Hitbox-Kapsel | **3x12 px** (halbe Länge 6) | Styleguide §4.4 (`hitboxShape: capsule`) |
| Sturmrune | Bodenscheibe r | **10–14 px**, Rezept nutzt 12 | Styleguide §4.5 (`hitboxShape: circle`) |
| Geisterlaterne | Orbit-Radius | **34–62 px**, Rezept nutzt 54 | `src/data/weapons.ts:133` (L1 r=34) bis `:140` (L8 r=62) |
| Geisterlaterne | Treffer-Kreis r | 5 px (Laternenkörper) | Styleguide §4.6 |

Begründung der Abweichung: `weapons.ts` hat für ember/thorn/storm **kein** `radius`-Feld (nur flail/frost/
lantern), dort gilt der Guide-Wert als Spieldatum. Bei der Laterne ist die sichtbare Ausdehnung der Orbit
(34–62 px aus `weapons.ts`), nicht der 5-px-Trefferkreis: `world_radius_px` = 54 (L6), `hitbox_radius_px: 5`.

## Ergebnis: 4 Rezepte, 4 Flipbooks, 1 Sechs-Waffen-Bogen

| Waffe | Rezept | Ausgabe | GIF | Frames × fps | Richtungen | QA (vfxforge) |
|---|---|---|---|---|---|---|
| Dornensalve | `art/vfx/recipes/thorn.json` | `art/vfx/out/thorn/` | `shots/abnahme/m11-vfx-thorn.gif` | 6 × 20 | 16 | offpalette 0, add [], static 0, letzter Frame 9,8 % Peak |
| Sturmrune | `art/vfx/recipes/storm.json` | `art/vfx/out/storm/` | `shots/abnahme/m11-vfx-storm.gif` | 8 × 24 | 1 | offpalette 0, add [], static 0, letzter Frame 5,7 % Peak |
| Geisterlaterne | `art/vfx/recipes/lantern.json` | `art/vfx/out/lantern/` | `shots/abnahme/m11-vfx-lantern.gif` | 9 × 20 | 1 | offpalette 0, add [], static 0, letzter Frame 19,3 % Peak |
| Glutfunke | `art/vfx/recipes/ember.json` | `art/vfx/out/ember/` | `shots/abnahme/m11-vfx-ember.gif` | 10 × 20 | 16 | offpalette 0, add [], static 0, letzter Frame 8,9 % Peak |
| alle 6 | – | `art/vfx/tools/bow.py` | `shots/abnahme/m11-vfx-sechs-waffen.png` | – | – | Farbe + 1-bit, gleiche Kamera für alle |

Alle vier melden `VFXFORGE_DONE`. Gate-Definition = Skill `weapon-vfx-forge`: `offpalette 0`,
`additive_outside_fx_light []`, `static_frames ≤ 1`, letzter Frame < 35 % des Peaks.

### Dornensalve (§4.4) – Nadelfächer, kein add
- 7 Dornen à 12° (72° Fächer), 3 px breit / 12 px lang, Spitze boneLight, Schaft marshLight, Basis marsh,
  1-px-ink-Umriss (Pflicht) + 1-px-ink-Schlagschatten als eigene Layer (um 1 px versetzt).
- F1 voller Fächer bei r=8 (+ 4x4 bone Spawn-Flash), F2 r=20, F3 r=30, F4 Einschlag-Blast (100 ms),
  F5 Splitter, F6 Stummel-Decals 2x3. **Kein additives Element, kein Licht.**
- Abweichung: `stagger 0.42` – die mittleren Dornen fliegen weiter (paarweise von innen nach außen
  abgefeuert, §4.4), sonst liest der Fächer als Reihe von Nadeln. Grund im Rezept.

### Sturmrune (§4.5) – Säule + Scheibe + Leerframes
- F1 Runen-Glyphe 7x7 (boneLight, alpha), F2 Schock A, F3 Zickzack B, **F4 leer**, F5 verblasste Kopie
  (`frame_levels` 0.6), **F6 leer**, F7 Fizzle-Funken, F8 Scheibe klingt ab.
- Kern 1 px lanternWhite + 2 px glow (add), Zacken-Halo boneLight→paleMist→mist (alpha), Bodenscheibe
  amber→flame→emberOrange, Kettenhop-Segment mit Ziel-Funkenstern auf F5. **Kein Blau.**
- Abweichungen: (a) F1 dauert 42 ms statt 17 ms – Raster des 24-fps-Flipbooks; (b) die Bodenscheibe liegt
  im add-Kanal, obwohl sie > 16 px² ist und nach §1/3 MAX bekommen müsste – das Werkzeug kennt nur
  add/alpha. **Bind-Lane: Scheibe mit MAX blenden.**

### Geisterlaterne (§4.6) – gerahmte Laterne
- Körper 10x13 aus `LANTERN_ROWS` (Kappe, Glas, Fuß, Kette) in emberShadow (alpha, deckend), Flamme ≤ 4x6
  im Glas (add, Dauer-Ausnahme), Orbit-Spur als runde Nachbilder hinter der Laterne, Lichtpool 3 harte
  Bänder 8x5/14x9/20x13 (ground).
- F1–F3 Auftauchen über `scales` (0.55/0.75/1.0, kein Mesh-Scaling), F4–F7 Flacker-Loop mit
  `hold [3,2,4,2]` = **150/100/200/100 ms exakt**, F8 Flamme schrumpft, F9 Wölkchen fog.
- Abweichungen: (a) der Lebenszyklus (Auftauchen…Verschwinden) statt Endlos-Loop, sonst kann der
  Ausklang-Gate nie halten – das Flackern selbst ist 1:1 im Loop enthalten; (b) Orbit-Spur mit `drift 0`
  fest hinter dem Körper, Animation über Helligkeit (`frame_levels`) – die Orbitbewegung macht die
  Bind-Lane (Position je Frame/Instanz); (c) Flamme füllt das Glas fast ganz (Breite 4/4/3/4), sonst liest
  der Rahmen als Streifen statt als Laterne.

### Glutfunke (§4.1) – Komet
- F1–F4 Flug-Loop: Kopf 7 px rund, lanternWhite-Kern 2x2 (add), spitzer Wachsschweif, weicht ±1 px pro
  Frame quer aus (`wiggle`), 1-px emberShadow-Rand (alpha). 16 vorgezeichnete Richtungen (Ziel 16).
- F5 ink-Ring mit amber-Rand, F6 8x8 candleWhite, F7 kantiger Blast, F8–F10 Feuer stirbt
  (emberBrown/emberDark alpha-Dither) + Rauch fog. Additive Rampe endet bei emberOrange. Kein Rot.
- Abweichung: der Einschlag ist drehinvariant und liegt in allen 16 Richtungs-Sheets identisch
  (das Werkzeug rendert je Richtung das ganze Rezept); die Bind-Lane nimmt für den Einschlag Richtung 0.

## Werkzeug (vfxforge.py) – was neu ist
`cp vfxforge.py vfxforge.py.bak-20261201` vor dem Umbau. Neue Layer-Typen, alle stdlib + deterministisch,
Docstring ergänzt: **thorn, bolt, rune, lantern, pool, orbTrail, comet**; dazu
`directions` (N vorgezeichnete Drehungen, Ausgabe `<name>-d<NN>-f<N>.png` + `<name>-dirs-sheet.png`),
`only_frames` (An/Aus / Leerframes), `frame_levels` (Helligkeit je Frame),
`ground`-Flag mit getrennten Gruppen Boden/Luft (`-ground-`/`-air-`).
Zwei Fehler, die dabei gefunden und behoben wurden: `comet part core` übermalte den ganzen Körper;
der Lichtpool wurde im Vorschau-Bild über den Figuren gezeichnet (jetzt darunter, §5).
Commits im Werkzeug-Repo (`~/games/.tools`, eigenes Git): `c9d3cbd`, `f9f9a6f`, `65341c9`.

## Abnahme
- Werkzeug-Gates: 4/4 `VFXFORGE_DONE`, offpalette 0, `additive_outside_fx_light []`, `static_frames` 0,
  Ausklang 5,7–19,3 % (alle < 35 %).
- Farben: Frost/Dorn ohne add (thorn add-frei, per QA `blends`), add nur im Warmband (lanternWhite/glow/
  amber/flame/emberOrange), kein Rot, kein Blau (storm-Halo kalt alpha).
- Hitbox = sichtbare Ausdehnung: thorn 6 (Kapsel 3x12), storm 12 (Scheibe), ember 3 (Kreis),
  lantern 54 Orbit / 5 Trefferkreis – Begründung oben.
- 1-bit-Bogen: `shots/abnahme/m11-vfx-sechs-waffen.png`, untere Reihe ohne Farbe.
- vfx-check-Urteil: **siehe Abschnitt „vfx-check“ unten** (Note je Waffe, Korrekturen).

## vfx-check
**Runde 1** (Kontrolleur, Belege in `art/vfx/out/*` + GIFs):

| Waffe | Note | Urteil | Befund |
|---|---|---|---|
| Dornensalve | 3 | FAIL | Fächer mit Loch in der Mitte (las als zwei Zapfen); letzter Frame als blasser Bogen statt Stummel am Einschlagpunkt |
| Sturmrune | 4 | PASS | Blitz + amber-Scheibe sofort lesbar, Leerframes vorhanden; Scheibe additiv (Bind: MAX) |
| Geisterlaterne | 4 | PASS | Flacker-Hold 3/2/4/2, Spur + Pool lesbar; emberShadow-Rahmen vor Gegnern knapp |
| Glutfunke | 3 | FAIL | im GIF 15 statt 16 Richtungen gezählt (d00 fehlte als Datei, weil Richtung 0 die Klarnamen trug); Komet klebte im Vorschau-Bild auf den Heldenfüßen; Ring 30 px vs 7-px-Kopf wirkte als Sticker |

Querschnitt Runde 1: alle 4 Sätze 0 off-palette, Add nur in 13/17/18/20/22, Dorn/Frost ohne Add,
kein Rot/Blau; 1-bit-Bogen: alle 6 unterscheidbar (Glut am schwächsten); 400+ Gegner nicht belegt
(die Vorschau zeigt nur 8 Dummies – Cap/LOD ist Bind-/Perf-Thema). Hinweis des Kontrolleurs:
`public/v2/fx/*` enthält noch alte off-palette Sprites (z. B. `storm-blitz-f1` blau) – die Bind-Lane
darf diese nicht nutzen, sie muss die neuen Sheets laden.

**Runde 2 – Umsetzung (R3, je Waffe die letzte erlaubte Runde)**
- thorn: Fächer beginnt am Handgelenk (`r0 3`, `stagger 0.30`, kein Loch mehr); F6-Stummel als
  4 kurze Dornen am Einschlagpunkt (r 26, 30°). Commit `ab14d9b68`.
- ember: Richtungsdateien `d00..d15` explizit (16 belegt); Antizipations-Ring `r_to 9`;
  Rezeptfeld `preview_shift [24,-14]` zeigt den Kometen im Vorschau-Bild vor dem Helden
  (Sprite bleibt zentriert). Commit `6dd206c3b`.
- Bogen nachgezogen (`33add0cd6`). Werkzeug: `preview_shift` + d00-Ausgabe (`8a50e1d`).
- Re-Check-Urteil Runde 2: **PASS.** thorn 4/5 (Fächer ohne Mittelloch, sdelta 82,5/97,4; Stummel am
  Einschlag, letzter Frame 6,9 % Peak), ember 4/5 (16/16 Richtungen belegt, Komet frei vor dem Helden,
  Ring 4→9), Sturm 4/5, Laterne 4/5. Restnotizen des Kontrolleurs: thorn-F3-Einschlag ist ein 8-px-Weiß-
  Chevron (klein), ember-Ring liest als offenes „C“ (17 ms Antizipation) – beide tolerierbar, keine
  Paletten-/Blend-Abweichung, 0 off-palette. **Gesamturteil PASS.**

## Offen / Resthebel
- Einbinden der 4 Sheets + Licht-Layer ins 3D-Spiel: eigene Lane (engine-dev) – `world_radius_px` →
  Waffenradius, Boden-Layer mit MAX blenden beim Sturm, Flacker-Phase je Laterne versetzen.
- Laterne 10x13 ist an der unteren Grenze der Lesbarkeit; Hebel wäre ein 12x16-Körper (Abweichung von §4.6).
- Die 6 Evolutionen und die Einschläge sind noch offen (gleicher Weg, Vorbild-Haken gesetzt).
