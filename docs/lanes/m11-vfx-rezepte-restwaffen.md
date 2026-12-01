# Lane m11-vfx-rezepte-restwaffen – Rezepte + Flipbooks für die 4 restlichen Basiswaffen

**Rolle:** vfx-artist (Ilse) · **Kontrolle:** vfx-check · **Branch:** `m11-vfx-rezepte-restwaffen`
**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Waffen-VFX Frostnova und Kettenflegel.md` (Skills `weapon-vfx-forge`, `vorbild-zuerst`)
**Styleguide (verbindlich):** `coding-brain/Wissen/Waffen-VFX-Styleguide.md` v1.1 §2–§4
**Werkzeug:** `~/games/.tools/vfxforge.py` (nur stdlib, deterministisch)
**Spielcode:** nicht angefasst (src/** tabu, Einbinden = eigene Lane).

## K0 – Vorbild gesehen + Frame-Tabellen (Ist-Aufnahme)

Angesehen (nicht nur gelesen):
- `~/games/.vfx/out/frost-nova-ingame.gif`: F1 Flash+kleiner Ring → 70/92/100 % über 4 Frames,
  Ring wird dünner, F5 Scherben stehen, F6/F7 Bayer-Dissolve. Farbe kalt/alpha, kein add.
- `~/games/.vfx/out/flail-swing-ingame.gif`: F1 Sichel sofort voll, F2/F3 gehalten (150 ms),
  F4 zieht sich vom Ende zurück, F5 Dither-Rest. Gewicht über `hold`, nicht über Doppel-Frames.
- Kontaktbogen der beiden zum Vergleich: `~/tmp/m11-vfx-rezepte-restwaffen/*_strip.png`.

Lehren, die in jedes Rezept unten eingehen: **Zeitkurve statt Bild** (F1 = volle Form, dann halten,
dann zurückziehen/zerfallen), **nur Palettenrampen**, **im 40°-Vorschau-GIF prüfen**, **1-bit-Silhouette
muss die Waffe allein tragen**, keine Duplikat-Frames (Gewicht = `hold`).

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
(34–62 px, aus `weapons.ts`), nicht der 5-px-Trefferkreis: `world_radius_px` = Orbit bei L6 (54), der
Trefferkreis steht als `hitbox_radius_px: 5` im Rezept.

### Rezept-Skizzen (vor dem Bauen festgelegt)

#### 4.1 Glutfunke – Komet (`ember`)
- **Form in 1 Satz:** Ein runder glühender Kopf mit spitzem, tropfendem Wachsschweif; die Flugrichtung ist im Standbild lesbar.
- **Geometrie:** Billboard, 16 vorgezeichnete Richtungen (`directions: 16`), Zelle 128 (1:1-Pixel, Kopf ~7 px).
- **Frames/hold:** 4 Frames Flug-Loop à 1 Tick (20 fps, 200 ms) + 6 Frames Einschlag:
  F5 ink-Ring mit amber-Rand, F6 8x8 candleWhite, F7 kantiger Blast, F8–F10 Feuer stirbt (emberBrown-Dither), Rauch fog.
  `hold` [1,1,1,1,1,1,1,1,1,1].
- **Rampe:** Kern lanternWhite 2x2 (add) → glow/amber/flame (add) → emberOrange (add, Ende) → emberBrown/emberDark (alpha
  Dither-Rest), 1-px emberShadow-Rand (alpha). Kein Rot, add endet bei emberOrange.
- **Richtungen:** 16 (Guide §4.1), mindestens 8 gefordert.
- **Hitbox:** `world_radius_px` 3 (§4.1).

#### 4.4 Dornensalve – Nadelfächer (`thorn`)
- **Form in 1 Satz:** Ein Fächer aus langen, dünnen, deckenden Dornen mit Widerhaken, der nach außen breiter wird und nicht glüht.
- **Geometrie:** `dirground`, 16 Richtungen, flach (`tiltDeg 0`), 1-px-ink-Umriss Pflicht, 1-px-ink-Schlagschatten, alpha.
- **Frames/hold:** 6 Frames, 20 fps, `hold` [1,1,1,2,1,1]:
  F1 Spawn-Flash 4x4 bone + voller Fächer bei r=14, F2 Flug r=24, F3 Flug r=34 (Spitzen boneLight),
  F4 Einschlag-Blast 100 ms (Stummel + Splitter), F5 Splitter bone, F6 Stummel-Decals 2x3 (Rest < 35 %).
  Fächer 7 Dornen à 12° (72°), paarweise von innen nach außen.
- **Rampe:** Spitze boneLight → Schaft marshLight → Basis marsh (alles alpha), Umriss + Schatten ink. **Kein add.**
- **Hitbox:** Kapsel 3x12 → `world_radius_px` 6 (halbe Länge).

#### 4.5 Sturmrune – Säule, Scheibe, Kette (`storm`)
- **Form in 1 Satz:** Eine senkrechte Zickzack-Säule mit kaltem Zacken-Halo und Einschlagscheibe, die an- und ausflackert (Leerframes).
- **Geometrie:** Säule als Billboard (48–64 px hoch), Bodenscheibe flach (eigene Squash-Ebene), Kette als Linienzug (Kettenhop-Segment).
- **Frames/hold:** 8 Frames, 24 fps, `hold` [1,1,1,1,1,1,1,1] (≈333 ms):
  F1 Runen-Glyphe 7x7 (boneLight, alpha), F2 Schock A, F3 Zickzack B, **F4 leer**, F5 blasse Kopie A (50 % Bayer),
  **F6 leer**, F7 Fizzle-Funken, F8 Scheibe klingt ab (amber→flame→emberOrange).
- **Rampe:** Kern 1 px lanternWhite (add) + 1 px glow (add); Zacken-Halo boneLight→paleMist (alpha); Scheibe glow→amber→flame→emberOrange (add).
  **Kein Blau** (nicht in der Palette).
- **Hitbox:** Bodenscheibe r=12 (§4.5, Spanne 10–14) → `world_radius_px` 12.

#### 4.6 Geisterlaterne – Irrlicht an der Kette (`lantern`)
- **Form in 1 Satz:** Ein kleines Laternenhaus mit Kappe und Boden in dunklem emberShadow, eine Flamme im Glas, an zwei Kettengliedern, mit warmem Lichtpool und runder Orbit-Spur.
- **Geometrie:** Billboard 10x14 (Pivot Fuß), Lichtpool 3 harte Bänder (8x5/14x9/20x13) flach am Boden, Orbit-Spur als Nachbilder.
- **Frames/hold:** Lebenszyklus statt Endlos-Loop (sonst kann der Ausklang-Gate nie halten):
  F1–F3 Auftauchen (klein→groß, 50 ms), F4–F7 Flacker-Loop 150/100/200/100 ms, F8 Flamme schrumpft (50 ms), F9 Wölkchen fog (50 ms).
  `fps` 20, `hold` [1,1,1,3,2,4,2,1,1] → Flacker-Dauern exakt getroffen.
- **Rampe:** Flamme glow→lantern ≤ 4x6 (add, Dauer-Ausnahme), Rahmen emberShadow deckend (alpha), Kette 2 Glieder emberShadow (alpha),
  Spur amber→flame→emberOrange (add), Lichtpool amber→emberOrange (add, 3 harte Bänder), Ausgang fog/mist (alpha).
- **Hitbox:** Orbit 34–62 (L6 = 54) → `world_radius_px` 54; Trefferkreis 5 px als `hitbox_radius_px`.
