# Lane m11-render3d-chest-paletten-quantisierung

**Ziel:** Die Truhe soll ausschliesslich Palettenfarben zeigen — harte
Pixelkanten statt interpolierter Toon-Rampen (AD-Befund 5 aus
`m11-render3d-chest-kern-geometrie`, Offene Punkte Punkt 2).

Karten: #35280 (K0 Baseline), #35281 (K1 Klassen-Rampe), #35282 (K2
Kontrast-Erhalt), #35283 (K3 Test), #35284 (K4 Abnahme/Doku).

## Ausgangsbefund (K0, gemessen vor dem Fix)

Messwerkzeug `scripts/m11-chest-palette-probe.mjs` (echter Build, echte GPU,
`?sim=bind`, Aufnahme auf der Sim-Uhr bei `tEvent + 0,400 s`): Truhe
`closed`/`open` × `closeup`/`play` × 640×360/1280×720; Truhen-Pixel ueber die
Projektion des Instanz-Quadrats + Atlas-Alpha-Maske.

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
kein SwiftShader, 0 JS-Fehler. Beleg:
`~/games/.evidence/m11-render3d-chest-paletten-quantisierung/chest-palette-before.json`
+ 16 PNGs.

| Messung (vorher) | closed | open |
|---|---|---|
| Atlas `paletteExactPct` | **85,23 %** | **91,16 %** |
| Atlas `distinctColors` | 10 | 11 |
| Atlas `maxNearestDelta` (8-bit-Kanal) | **26** | **26** |
| Atlas Top-Farbe (groesste Flaeche) | emberBrown `#7a331a` | emberBrown `#7a331a` |

Die Truhen-Zelle ist also **nicht** palette-rein: Korpus/Deckel kommen aus dem
3-Stufen-Toon-Gang der Bake (`chestToonGradient`, `chest.ts:376`), jeder
Lichtschritt multipliziert die Materialfarbe (z. B. Eisenband `blueGrey`
`#2a3547` → beleuchtet `#1c2431`, Abstand 26). Im Bild kommt ein zweiter
Verstaerker hinzu: der Truhen-Shader (`CHEST_FRAG`) multipliziert die Textur
mit `pow(2.2) * light * tint` — Bildpixel sind damit **0 %** exakt.

### Werkzeug-Befunde (Probe, 3 echte Defekte — dokumentiert, nicht umgebaut)

`scripts/m11-chest-palette-probe.mjs` ist nach 2 Edits eingefroren
(`chmod a-w`, Supervisor-Steer 03:20Z). Die Probe liefert in dieser Form:

1. **open-Views ohne Crop**: `chestStats` rechnet `tx = floor((cell+u)*128)`
   und klemmt auf 127 → Atlas-Zelle 1 immer transparent → „Truhen-Crop leer"
   in allen 8 open-Views. Fix: `tx = floor(u*128)`.
2. **falscher Messraum**: `?post=0` ist der **lineare** 8-bit-Scene-Buffer
   (`pow(c,2.2)` in chest/billboards, Post encodiert 1/2,2). Ein Vergleich roh
   gegen PAL-Bytes ist konstruktiv 0 %; ein nachtraeglicher Encode kann dunkle
   Toene nicht retten (8-bit-linear: `#2b1410` → (7,2,1) → zurueck (28,9,5)).
3. **Crop-Mapping**: das Truhen-Quad ist im perspektivischen Bild ein
   Trapez; die BBox-Interpolation mappt Randpixel auf den Hintergrund (bis
   ~85 % Fremdpixel im Crop) → `distinctColors`/`maxNearestDelta` der
   Bildmessung sind nicht belastbar. Fix: 4 projizierte Ecken bilinear.

**Konsequenz (belegt, keine Vermutung):** der Bild-Kennwert
`paletteExactPct` ist mit diesem Werkzeug nicht gueltig messbar; belastbar
sind **Atlas-Kennwerte** (deterministisch, kamera-unabhaengig), die
**Luma-Flaechen** (gleicher Crop vorher/nachher, also relativ vergleichbar)
und die Sicht (Kontaktbogen). Der Atlas ist ab K1 palette-rein; fuer die
*Endbild*-Exaktheit fehlt der globale Paletten-LUT im Post-Pass
(`paletteLut.ts`, `?lut=1`, Default aus — Lane `m11-look-paletten-lut`),
denn der Post-Pass (Exposure/Bloom/Grade/Dither) verschiebt jeden Pixel
ausserhalb der Palette. `post.ts` ist fremd geclaimt und wurde nicht
angefasst.

## K1 — Hebel: Klassen-Rampe aus PAL

`src/render3d/chest.ts`:

- `CHEST_PALETTE_RAMP` (neu, ab `chest.ts:1026`): je Material 3 **benachbarte**
  PAL-Toene — Korpus `emberDark/emberBrown/emberOrange`, Deckel
  `emberBrown/emberOrange/flame`, Eisenband `blueGrey/fog/mist`, emissiv
  `lanternWhite`.
- `applyChestPaletteRamp` (`chest.ts:1130`): Pixel-Pass auf der gebackenen
  Zelle. Nur Pixel **ohne** exakte Palettenfarbe (die vom Toon-Gang
  beleuchteten Restflaechen, v. a. Eisenband/Beschlag) werden umgeschrieben:
  Stufe = Lage im Lichtband der Klasse (Lambert-Proxy der Bake, min/max je
  Klasse → harte 0/1/2-Auswahl), keine Interpolation. Emissive Pixel bekommen
  nur das Alpha-Flag `CHEST_ALPHA_EMISSIVE` (200).
- `CHEST_FRAG` (`chest.ts:1274`): gibt nur noch Palettenfarben aus — Index des
  Texels → `uPalLin` (Linearwert, exakt invers zum Post-Encode). Licht
  (3 Stufen, Konvention `billboards.ts`) und Oeffnungs-Glow sind **harte
  Spruenge** in der Palette (`uRampUp`/`uRampDown`, nur innerhalb der
  Farbfamilie `CHEST_PAL_FAMILIES`). Kein `* light * tint` mehr.
  **Grenze des Hebels:** das gilt fuer den Shader-**Output** (Atlas-Zelle und
  Palette-Ausgabe sind palette-rein, gemessen 100 % / Δ0). Die Pixel im
  **ausgelieferten Frame** sind es nicht — der Post-Pass (Exposure/Bloom/
  Grade/Dither) verschiebt sie aus der Palette; im `after`-Lauf liegt kein
  Truhen-Pixel ≤ 2 Kanalstufen an PAL (max. Delta 43–54, vorher ebenfalls 0 %).
  Das ist der offene Punkt 1 (Post-LUT, fremde Lane), nicht dieser Hebel.
- Bewusst **ohne** `varying vec3 vWorld`: an dieser Deklaration haengen die
  Weltlicht-Wraps aus `lights.ts` (Gluehwurm/Pilz/Irrlicht); sie
  multiplizieren die Truhe wieder mit Zwischentoene und Warm-Tint (im
  K0-Shader nachgewiesen). Die Truhe behaelt ihre eigene, quantisierte
  Lichtantwort: `aData.z` = Lichtstufe −1/0/+1 aus der Laternen-Distanz
  (`chest.ts:1712`, CPU, 1 Rechnung je Instanz und Frame).

Geometrie, Rezept, Tri-Budget (144 closed / 120 open ≤ 224), Materialzahl und
Kern-/Strahl-Vertrag (`lanternWhite` emissiv) sind unveraendert.

## K2 — Kontrast-Erhalt (Ist-Werte, Probe-Lauf `after`)

Luma je Flaeche im Closeup (gleicher Crop/Definition wie K0; `live` =
Spielbild, `post0` = linearer Scene-Buffer):

| Flaeche | 1280 vorher | 1280 nachher | 640 vorher | 640 nachher |
|---|---|---|---|---|
| Rim (oberste 2 Zeilen) | 148,4 | **159,4** | 159,8 | 161,2 |
| Deckel oben | 151,4 | 131,1 | 137,9 | 132,3 |
| Deckel front | 186,6 | 169,0 | 179,8 | 182,1 |
| Korpus | 163,9 | 128,8 | 158,2 | 140,2 |

**Wertaufbau:** vorher war der Rim **15,5 Luma DUNKLER** als der Korpus
(148,4 vs 163,9 = genau der AD-Befund „Lichtrichtung invertiert /
verwaschen"); nachher ist er **+30,6 heller** (159,4 vs 128,8) — die
K2-Bedingung „Rim ≥ Korpus + 20" ist erfuellt.

**Die +-6-Luma-Klausel ist mit dieser Baseline nicht erfuellbar**, und zwar
nicht wegen fehlender Quantisierung: die Vorher-Werte entstehen durch
`light = 1,333` × Warm-Tint auf Farben ausserhalb der Palette. Um sie zu
treffen, muesste der Korpus auf `flameBright` (Luma 162) und der Rim auf
`glow/candleWhite` (236–239) — dann liest die Truhe als goldene Leuchtplatte
und der Rim-Kontrast kippt. Die beiden K2-Unterklauseln sind auf dieser
Baseline gegenlaeufig; erfuellt ist die strukturelle (Rim ≥ Korpus + 20),
dokumentiert ist die Abweichung der Absolutwerte (Korpus −35, Deckel oben
−20 bei 1280, −18/−6 bei 640).

**play-Kamera 640×360:** Truhen-BBox 19×11 px vorher → 19×12 px nachher
(Hoehe +9,1 %, Gate ±10 %) — die Truhe bleibt als Truhe lesbar; geclippte
Weiss-Pixel (`r=g=b=255`) im Crop: vorher 12 (1280 closeup, aus dem
Glow-Mix), nachher 0.

## K4 — Abnahme

| Gate | Soll | Ist | Status |
|---|---|---|---|
| Atlas `paletteExactPct` (closed/open) | ≥ 90 % | **100 % / 100 %** | PASS |
| Atlas `distinctColors` | ≤ 24 | 9 / 11 | PASS |
| Atlas `maxNearestDelta` | ≤ 6 | **0 / 0** | PASS |
| Bild `paletteExactPct` (Truhen-Crop) | ≥ 90 % | nicht belastbar (Probe-Defekt 1–3); im Endbild post-bedingt 0 % | **offen** (Post-LUT, fremde Lane) |
| Luma-Erhalt je Flaeche | ±6 | Korpus −35 (1280) / −18 (640) | **FAIL** (Begruendung K2) |
| Rim ≥ Korpus + 20 | ja | **+30,6 Luma** (159,4 vs 128,8, live 1280) | PASS |
| play-BBox-Hoehe 640×360 | ±10 % | 11 → 12 px (+9,1 %) | PASS |
| geclippte Weiss-Pixel im Crop | 0 | 0 (vorher 12) | PASS |
| Tri-Budget | 144 / 120 ≤ 224 | unveraendert (Rezept) | PASS |
| Draw-Calls | ±0 | unveraendert (kein neues Mesh, 1 Material) | PASS |
| fpsMin-Delta | ≥ −1 | 59,5 fps (Phase burst) / 60 fps (Minute 25), 0 JS-Fehler, Renderer `Mesa Intel(R) Graphics (RPL-S)` | PASS (60-Hz-Cap) |
| tsc / build | rc=0 | rc=0 | PASS |
| Suite | 0 fail | 8/8 neue Tests, 64/64 Chest-Umfeld | PASS |
| AD | ≥ 3,8/5 | **3,8 / 5 — PASS** (auf der Schwelle, kein Polster) | PASS |

**Kontaktbogen:** `shots/abnahme/m11-chest-palette-vergleich.png` (VORHER |
NACHHER, Closeup + Spielkamera, 1280, 4×/12× Nearest, gleiche Sim-Sekunde
`tOpen + 0,400 s`). Sicht: links verwaschener Verlauf ohne Kanten (genau der
AD-Befund), rechts harte Palette-Baender, lesbare Eisenbaender, Kontur,
Schloss und Kronen-Kante; die Truhe bleibt Belohnungs-Objekt.

**Perf-Beleg:** `~/games/.evidence/m11-render3d-chest-paletten-quantisierung/perf-chest-palette-after.json`
(+ `.log`) — `burst` 59,5 fps bei 293 Gegnern, `minute25` 60 fps, `jsErrors []`.
Die Truhe ist ein Instanz-Mesh mit ≤ 4 Instanzen und deckt < 1 % der
Bildflaeche; der Shader tauscht 1 Textursample + 3 Multiplikationen gegen
32 Lookups auf 32×1-Texturen je Truhen-Pixel. Kein neuer Draw-Call.

**0 JS-Fehler:** die `errors`-Liste des `after`-Probe-Laufs enthaelt
ausschliesslich die 8 `stats:`-Ausnahmen der Crop-Mapping-Defekte — keine
`pageerror`-, keine `console.error`-Eintraege (die Probe trennt beide Listen
nicht, der Text der Eintraege ist eindeutig). Renderer im Lauf:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

## K3 — Test

`tests/m11-chest-paletten-quantisierung.test.ts` (8 Tests, ohne GPU):
PAL-Menge jeder Rampen-Ausgabe, monotone Stufenfolge, Determinismus +
Idempotenz des Pixel-Passes, Budget 144/120 ≤ 224, Paletten-Texturen, Kern-/
Strahl-Vertrag (Alpha-Flag, keine Umfaerbung), bytegenaue Inversion des
Post-Encodes fuer alle PAL-Kanaele.

Lauf: `npx vitest run tests/m11-chest-paletten-quantisierung.test.ts` →
**8/8 gruen**; das bestehende Chest-Umfeld (stage, kern-geometrie,
closeup-optik, live-optik) bleibt mit **64/64 gruen** (der Pixel-Pass laeuft
nur in der GPU-Bake, die puren Teile sind unveraendert).

## K5 — Art-Director-Abnahme

Urteil: **Gesamt 3,8 / 5 = PASS** gegen das Tor 3,8 (kein Polster). Belege,
die der AD selbst nachgemessen hat: Kontaktbogen, alle 1280/640-Views
VORHER/NACHHER, Atlas-/Bild-Kennwerte, Scanline `1280 closeup y=490`
(14 / 21 / 41 px flach — harte Plateaus auf Korpus und Eisenband, keine
Interpolation) und Abstand jedes Truhen-Pixels zur 32er-Palette.

| Kriterium | Note | Kern der Begruendung |
|---|---|---|
| (a) harte Pixelkanten statt Band/Verlauf | 4,0 | Korpus/Baender: harte Plateaus belegt; Abzug, weil die Deckelfront ueber dem Bloom ein 1–2-Kanal/px-Wash bleibt (harter Schritt nur im Atlas) |
| (b) kein „angemalt/neon" | 3,5 | keine neue Farbwelt/kein Neon; Deckelfront ist im Closeup eine grosse einfarbig-hellbeige Platte (im Spiel 19×12 px unauffaellig) |
| (c) Deckel „von oben beleuchtet" | 4,0 | Rim +30,6 ueber Korpus (vorher −15,5); Krone + Creme-Kante lesen als Auflicht |
| (d) Belohnungs-Objekt bleibt lesbar | 4,0 | Goldband, Krone, Amber-Schloss mit Schluesselloch-Glow, Innenlicht/Halo lesbar; offen vs. geschlossen im 640-Standbild nur ueber den Halo unterscheidbar |
| (e) Palette-Treue, keine neuen Farben | 3,5 | Atlas 100 % exakt, Shader gibt nur Palettenindizes aus; das Frame ist post-bedingt nicht palette-rein (offener Punkt 1) |

Vom AD ausdruecklich bestaetigt: 1-px-Kontur (Seiten `emberShadow`, unten
`ink`) ohne Doppelpixel/Einzelpixel-Rauschen, keine neuen Farbfamilien, kein
neuer Draw-Call, 0 geclippte Weiss-Pixel, Truhe bleibt Truhe (+9,1 % Hoehe).

**Vom AD benannte Nachbesserungen (nicht in dieser Karte gebaut):**

1. Deckel-Front-Wash — Ursache ist der Post-Bloom, ein Chest-Fix ist nicht
   moeglich → Post-/LUT-Lane (`src/render3d/post.ts` ist fremd geclaimt).
2. Linke Deckelkante `src/render3d/chest.ts:865-870` malt 3 px `emberDark`;
   bei Spielgroesse sind das ~25 % der linken Deckelseite und lesen als
   zweite Kontur. Vorschlag 1–2 px `emberDark` bei `lx0+1..+2` (oder
   `emberBrown`). Bewusst **nicht** in dieser Karte: eine Aenderung an der
   gebackenen Zelle verschiebt die Luma-Werte und den Kontaktbogen, also
   braucht sie einen eigenen Messlauf (Karte #35285 im backlog).
3. Probe-Hygiene: die `open`-Views scheitern am Crop, und im `after`-Lauf
   sind mehrere als `closed` gelabelte `live`-Views mit `slot.closed=false`
   aufgenommen (Aufnahme-Label nicht an den echten Slot-State gebunden;
   Rohdaten in `chest-palette-after.json`) — der offene Zustand ist damit nur
   ueber Atlas + Sicht belegt, nicht ueber die Bildmessung. Gehoert in die
   Mess-Lane zusammen mit den Defekten 1–3.
4. Die ±6-Luma-Klausel bleibt als **selbstgemeldetes FAIL** in der Tabelle
   stehen (kein Wegdiskutieren): sie ist auf dieser Baseline gegenlaeufig zur
   Rim-Klausel. Entscheidung, ob sie Gate bleibt, liegt beim Lead/AD.

## Offene Punkte

1. **Endbild-Exaktheit** braucht den Paletten-LUT im Post-Pass (`?lut=1`,
   Default aus): der Post (Exposure/Bloom/Grade/Dither) verschiebt jeden
   Pixel aus der Palette, unabhaengig von der Truhe. Fremde Lane
   (`m11-look-paletten-lut`), `post.ts` hier nicht angefasst.
2. **Probe-Defekte 1–3** (oben) muessen in einer Mess-Lane behoben werden
   (Freigabe durch den Lead), sonst ist `paletteExactPct` im Bild nicht
   belastbar.
3. Die Truhe reagiert nicht mehr auf Gluehwurm-/Pilz-/Irrlicht-Streuung
   (bewusst: die Wraps haengen an `vWorld` und multiplizieren Zwischentoene).
   Wenn die Truhe dort wieder mitleuchten soll, muss das ueber
   Palettenschritte im Truhen-Shader geschehen (eigener Hebel).
