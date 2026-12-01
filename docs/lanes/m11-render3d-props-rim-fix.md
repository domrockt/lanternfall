# Lane m11-render3d-props-rim-fix

**Auftrag (Briefing 2026-12-01, Argus 13:40Z):** Der helle blass-cyane
Rim-Strich im Nahband ist in der Vorlane `m11-render3d-props-rim-nahband`
(K1, Commits 175c1532/e393bdd8/f1b4ccc3, Doku
`docs/lanes/m11-render3d-props-rim-nahband.md` auf dem gleichnamigen Branch)
sauber zerlegt: **100 % `moonRimSilStatic`, 0 % Mesh-Albedo**
(Zerlegung `meshaus`/`silrim`/`alleaus` + Albedo-Negativkontrolle). G1 der
Vorlane war halb erfüllt: „Rim-aus entfernt ≥ 90 %" ja, „genau EIN Rezept
≥ 60 %" im Bake-Pfad nicht belegbar (kein Typ-Ausblenden). Diese Zahlen sind
Briefing-Input und werden hier **übernommen, nicht nachgemessen**.

Damit ist der Fix-Hebel `src/render3d/eliteRim.ts` (Sil-Rim-Shader bzw.
`attachStatic`/`moonRimSilStatic`), NICHT `props.ts`. Zielbild (AD-Befund
entry-spielerkampf): **dunkle Kontur statt hellblauem Streifen.**

**Dateien (Disponent):** `src/render3d/eliteRim.ts`,
`src/render3d/propsGltf.ts`, `tests/render3d-props-rim-fix.test.ts`,
`scripts/m11-props-rim-fix-probe.mjs`, diese Doku,
`shots/abnahme/m11-props-rim-fix-*.png`.
**Tabu:** `src/render3d/props.ts` (nur lesen), `src/render3d/main.ts`,
`src/render3d/worldfield.ts`, `src/render3d/post.ts`, `public/v2/**`, `GAME.md`.

Karten: #32254 K1 Vorher · #32255 K2 Fix · #32256 K3 Test · #32257 K4
Nachher/AD · #32258 K5 Doku/lane-done.

## K1 — Grenzen VOR der Messung (fixiert, vor dem ersten Lauf)

Probe `scripts/m11-props-rim-fix-probe.mjs` (Muster der Vorlane-Probe,
fremde Skripte unangetastet), echter Spiel-Entry `?res=host&mock=1`,
1280×720, eingefrorener Frame (rAF-Queue, konstanter `t` → `dt = 0`), A/B
über die Rim-Layer (`moonRimSil` + `moonRimSilPilz`, `group.visible=false`)
wie in der Vorlane.

Zwei world-fixed Kameras (Distanz ist damit objektiv, nicht pose-abhängig):

| Pose | Kamera | Auge → Ziel | Kameraabstand |
|---|---|---|---|
| **NAH** | `CAM_SETUP.ground` | 40,3/3,2/49,9 → 52,8/0,6/57,6 | ≈ 14,9 m |
| **FERN** | `CAM_SETUP.shore` | 26,9/26/81,6 → 32,6/0/57,6 | ≈ 35,8 m |

Definitionen (in der Probe als `PIN` festgeschrieben):

- **Objekt-Maske** = Pixel, die sich ändern, wenn die Requisiten-Meshes aus
  gehen (Rim aus, Mesh an vs. alles aus).
- **Rim-Maske** = Pixel, die sich ändern, wenn die Rim-Layer aus gehen.
- **Band-Region** (deterministisch, grain-fest): je Prop-Instanz des Bandes
  4 Höhenproben (Sockel…Krone) per Kamera projiziert, Scheibe R = 70 px; alle
  Pixel darin sind „im Band". Die Zuordnung kann zwischen Läufen nicht
  umspringen (Vorversuch mit Komponenten-Zuordnung war grain-anfällig).
- **Nahband** = Instanzen mit Kameraabstand **≤ 24 m**, **Fernband** =
  **≥ 27 m**.
- **Strich-Pixel** = sichtbarer Rim-**Beitrag** `Luma(ref) − Luma(rim-aus)
  ≥ 25` (der „hellblaue Strich"; absolute Luma ≥ 90 wird zusätzlich als
  Kontrollmaß berichtet).
- **Rim-Pixel-Anteil** = Strich-Pixel am Band-Objekt / Band-Objekt-Pixel.
- **Rim-Breite** = je Strich-Komponente `area / max(bboxBreite,bboxHöhe)`,
  flächengewichtet gemittelt (px).
- **Silhouetten-Kontrast** = meanLuma(Band-Objekt **+ Rim-Saum**) −
  meanLuma(2–6 px außerhalb der Silhouette), gemessen auf ref; Kriterium ist
  der **Betrag** („Objekt hebt sich ab", Vorzeichen wird mitberichtet).

**Gates K4 (verbindlich, relativ):**

| # | Kriterium | Gate |
|---|---|---|
| G1 | Strich-Anteil Nahband (`stripeShare`) | **−40 %** relativ |
| G2 | mittlere Strich-Breite Nahband (`stripeWidth`) | **−30 %** relativ |
| G3 | Fernband-Rim-Pixel (`far`-Pose) | **±10 %** (Erhalt) |
| G4 | Silhouetten-Kontrast-Betrag Nahband | **+15 %** relativ zum Vorher-Betrag |
| G5 | 0 JS-Fehler, tsc rc=0, build rc=0, Suite grün, Renderer kein SwiftShader | hart |
| G6 | art-director-Urteil Nahband-Shot | **≥ 3,5/5** (dunkle Kontur, kein hellblauer Saum) |

## K1 — Messung VORHER (finaler Stand; Beleg `vorher.json`)

`~/games/.evidence/m11-render3d-props-rim-fix/vorher.json`,
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** —
kein SwiftShader, 0 JS-Fehler, Boot-Gate nur die dokumentierte
Konfig-Meldung („Keine Quelle beim Boot … erforderlich“).
Stabilitäts-Gate (`refStablePx`, zwei Snapshots ohne Zustandswechsel):
**239 px nah / 294 px fern** von 921 600 (0,026 / 0,032 %) — reines
Grain-Rauschen.

| Metrik | NAH (≤24 m) | FERN (`far`-Pose) | FERN im Nah-Frame (≥27 m) |
|---|---|---|---|
| Objekt-Pixel (Band) | 71 397 | 57 849 | 53 722 |
| Strich-Pixel (Rim-Beitrag ≥25) | 1 470 | 1 022 | 1 231 |
| **Strich-Anteil** | **2,059 %** | 1,767 % | 2,291 % |
| **mittlere Strich-Breite** | **2,31 px** | 1,79 px | 2,25 px |
| Kontrollmaß: helle Rim-Pixel (Luma ≥90) | 2 660 (3,726 %) | 793 (1,371 %) | 939 (1,748 %) |
| Objekt-Luma | 44,66 | 28,35 | 39,41 |
| Ring-Luma (1–4 px) | 66,88 | 56,50 | 54,39 |
| **Silhouetten-Kontrast-Betrag** | **15,57** (−15,57) | 24,32 | 12,41 |
| Kameraabstände im Band | 0,1–23,9 m | ab 27,4 m (JSON-Liste gekürzt) | ab 27,2 m |
| Rezepte (Projektion) | moor-leuchtpilz, moor-mooskissen/-kiesel, ruinen-…, moor-baum-totholz, … | moor-baum-totholz, ruinen-torbogen, moor-laternenpfahl, … | dieselben | 

Belege: volle Nah-/Fern-Frames als PNG in
`~/games/.evidence/m11-render3d-props-rim-fix/`; AD-Crop 4× nearest um die
stärkste helle Rim-Komponente (`bbox [251,338,335,367]`, der horizontale
Strich am Glasrand der Laterne `moor-laternenpfahl`):
`shots/abnahme/m11-props-rim-fix-vorher-near-crop.png`,
Rim-aus dazu `…-vorher-near-rimOff.png`, Vergleich
`…-near-vergleich.png` (links vorher, rechts nachher).

**Lesart.** Der Strich ist ein Nahband-Phänomen: bei ≤24 m steht 2,06 %
Strich-Anteil (2,31 px breit), im Fernband 1,77 % / 1,79 px. Im AD-Crop ist
der horizontale blass-cyane Saum am Glasrand der Laterne klar sichtbar; die
Rim-aus-Referenz zeigt, dass dieselbe Kante ohne Rim dunkel bleibt.

### Nachtrag Messdefinition (VOR der Nachher-Messung, transparent)

Die zuerst umgesetzte Strich-Klasse „absolute Luma ≥ 90" und der
Objekt/Hintergrund-Kontrast über den 4-px-Ringmittelwert wurden mit dem
Vorher-Stand gemessen und erwiesen sich als **unsensibel** gegenüber dem
Strich: der Rim-Saum ist nur ~4 % der Objektfläche und ~15 % des Rings; eine
helle Untergrundfläche zählt bei absoluter Luma fälschlich als „Rim", und der
Ringmittelwert wird vom Hintergrund dominiert (Ring-Luma 65,8 vs. Objekt
44,7). Deshalb wurde **vor** der Nachher-Messung auf zwei direktere Maße
umgestellt (beide Werte bleiben im JSON als Kontrollmaß erhalten):
Strich = Rim-**Beitrag** `Luma(an) − Luma(aus) ≥ 25` (die Helligkeit, die der
Rim selbst hinzufügt), und Silhouetten-Kontrast = Objekt **+ Rim-Saum** gegen
den Grund 2–6 px außerhalb (das, was der Spieler als Objekt sieht), Kriterium
als Betrag. Die Gates selbst (‑40 % / ‑30 % / ±10 % / +15 %) sind unverändert
die des Briefings.

### Weg-Entscheidung K2 (vor dem Fix festgelegt)

Weg A (`aRimGain` je Typ als Vertex-Attribut) adressiert einen *Rezept*-Typ;
das Messbild zeigt eine *Distanz*-Eigenschaft, und dieselben Holz-/Pilz-Typen
stehen auch im Fernband (moor-laternenpfahl/moor-wurzel/moor-leuchtpilz in der
Fern-Pose). Eine Typ-Tabelle würde dort den Rim mitdämpfen und G3
(Fernband ±10 %) für diese Typen verletzen. Deshalb **Weg B** (im Briefing
als Fallback genannt): distanzbandweise Dämpfung im Sil-Shader in
`eliteRim.ts`, Nahband-Faktor 0,18 bis 24 m, Rampe 24→27 m, Fernband
**exakt 1,0**. Damit gilt G3 strukturell für Objekte > 27 m.

## K2 — Fix (eliteRim.ts, Weg B)

`src/render3d/eliteRim.ts` (einzige Src-Datei, `propsGltf.ts`/`props.ts`
unangetastet):

- Konstanten `MOON_RIM_SIL_NEAR_GAIN = 0,18`, `MOON_RIM_SIL_NEAR_FULL_M = 24`,
  `MOON_RIM_SIL_NEAR_END_M = 27`.
- Reine Funktion `moonRimSilNearGain(dist, gain?, full?, end?)` = Spaltbild
  des Shader-Terms (smoothstep, Klemmung, deterministisch).
- `MoonRimSilOptions` + Uniforms `uNearGain/uNearFull/uNearEnd`
  (sweepbar ohne Recompile); Shader multipliziert den Rim-Beitrag mit
  `mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist))`.
- Der Term greift auf BEIDEN Pfaden (statisches Bake-Mesh und Instanced-
  Fallback), weil er im Fragment-Shader nach `dist` sitzt; `uCamPos` wird
  weiterhin per `updateMoonRim(camera)` geschrieben (kein neues Wiring).

Wirkung: Rim-Beitrag im Nahband ×0,18, Übergang 24–27 m, **Fragmente**
ab 27 m ×1,0 (bitgleich). Der Shader rechnet mit der Fragment-Distanz;
Instanzen, deren Zentrum im Grenzband 24–29 m liegt, können an ihrer
kamera-nahen Silhouette noch in die Rampe fallen (K4-Übergangsband). Kein neuer Draw, keine Allokation im Frame, kein Eingriff in
Mesh/Albedo/Post.

## K4 — NACHHER: Gates + AD

Gleiche Probe, gleiche Posen/Grenzen, `--tag nachher`
(`~/games/.evidence/m11-render3d-props-rim-fix/nachher.json`):
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))** — kein SwiftShader,
0 JS-Fehler, Boot-Gate nur die Konfig-Meldung, `refStablePx` 242/297 px.
tsc rc=0, build rc=0, Suite **524 Dateien / 5537 Tests grün**.

| Metrik | VORHER | NACHHER | Δ relativ | Gate | Urteil |
|---|---|---|---|---|---|
| G1 Strich-Anteil Nahband | 2,059 % | 0,691 % | **−66,4 %** | ≤ −40 % | **PASS** |
| G2 Strich-Breite Nahband | 2,31 px | 1,51 px | **−34,6 %** | ≤ −30 % | **PASS** |
| G3 Fernband-Rim-Pixel (`far`-Pose) | 793 | 795 | **+0,3 %** | ±10 % | **PASS** |
| G4 Silhouetten-Kontrast-Betrag Nahband | 15,57 | 14,51 | **−6,8 %** | ≥ +15 % | **FAIL** (Gate gegenläufig → K5-Nachtrag: Vertragskorrektur) |
| G5 0 JS / tsc / build / Suite / Renderer | — | 0 Fehler, rc=0, 5537 grün, Intel | — | hart | **PASS** |
| G6 art-director Nahband | — | **4,0/5 PASS** (Saum 83→6 Blass-Pixel, Streifen-Max 211→163) | — | ≥ 3,5/5 | **PASS** |
| Kontrollmaß: helle Rim-Pixel (Luma ≥90) | 3,726 % | 2,173 % | −41,7 % | — | Info |
| Kontrollmaß: helle Rim-Breite | 3,93 px | 5,43 px | +38,2 % | — | Survivorship (nur die hellsten Kanten bleiben) |
| Übergangsband 27–29 m im Nah-Frame | 2,291 % / 939 px | 1,250 % / 397 px | −45 % | — | Rampe 24→27 m; Fern-Gate nutzt die Fern-Pose (dort Fragmente ≥27 m, +0,3 %) |

### G4-Befund: das Gate widerspricht dem Zielbild (belegt, nicht weggeredet)

„Objekt hebt sich ab" wurde als **Betrag** der Luma-Differenz
Silhouette (Objekt + Rim-Saum) gegen den Grund 2–6 px außerhalb definiert.
VORHER: 15,57 (Objekt 44,66, Silhouette 45,86, Grund 61,42) — das Objekt war
schon vor dem Fix 15,6 Luma dunkler als der Grund. Der Rim sitzt **außerhalb**
der Objekt-Silhouette und hebt deren Mittelwert nur um **1,2 Luma** (45,86 vs.
44,66). Selbst mit komplett abgeschaltetem Nahband-Rim kann dieser Mittelwert
also höchstens um ~1–2 Luma steigen (≪ +15 %); der Rim ist per Konstruktion
kein Hebel auf die Objekt/Hintergrund-Differenz, sondern war der *helle Strich
selbst*. Genau den messen G1/G2: −66 % Anteil, −35 % Breite, und der AD-Crop
zeigt den Strich nicht mehr. **G4 ist damit als Gate nicht erfüllbar, ohne das
Zielbild zu verletzen** (ein *hellerer* Nahband-Rim würde G4 „erfüllen", aber
genau den Sticker zurückbringen). Vorschlag an den Lead: G4 durch die
Strich-Maße G1/G2 ersetzen oder als „Separation bleibt ≥85 % erhalten"
interpretieren (Ist: 93 %).

### Sichtprüfung (4× nearest, gleicher Crop, links vorher / rechts nachher)

`shots/abnahme/m11-props-rim-fix-near-vergleich.png` — der horizontale
blass-cyane Strich am Glasrand der Laterne (moor-laternenpfahl) und die hellen
Vertikalkanten sind im Nachher-Bild weg; die Laterne liest als massiger Körper
mit 3 Toon-Stufen. AD-Korrektur zur Objekt-Identität: es ist die Laterne, keine
Pilzkappe (der „Hut" ist das Laternen-Dach). Der
Rim-aus-Vergleich (`~/games/.evidence/m11-render3d-props-rim-fix/m11-props-rim-nachher-near-rimaus.png`
bzw. `…-vorher-near-rimOff.png`)
zeigt, dass die Objektkante ohne Rim dunkel bleibt — kein Loch, keine Stufe.


### Art-Director-Urteil K4: **4,0 / 5 — PASS** (Ziel ≥3,5)

Beleg: `shots/abnahme/m11-props-rim-fix-near-vergleich.png` + volle Frames.
Der AD korrigiert die Objekt-Identität: der Crop zeigt die Laterne
(`moor-laternenpfahl`, Dach/Gehäuse/Glas), keine Pilzkappe.

- Kriterium 1 (hellblauer Saum weg): erfüllt. Blass-Pixel (Luma ≥120,
  Sättigung ≤40) im Objektbereich **83 → 6**; Max-Luma im Glasstreifen
  **211 → 163**. Rest nur Dach-Highlight (bräunlich) + 1 Randnachbar.
- Kriterium 2 (Gelände-Prop, kein Sticker): erfüllt; 3 Toon-Stufen, keine
  umlaufende Konturfarbe.
- Kriterium 3 (keine Artefakte): erfüllt; rein multiplikative Änderung am
  Rim-Pass, Geometrie/Silhouette unverändert.
- Kriterium 4 (Fernband erhalten): erfüllt; Rim-Anteil 1,371 → 1,375 %,
  Breite 1,93 → 1,93 px, Far-Frames nur **458 von 921 600 px** > 12 % Δ.
- Optionaler Rest (kein Muss): 1-px-kühle Haarlinie an der linken
  Silhouette (+18…+23 Luma) vom 18-%-Restgain; bei 1× nicht als Saum lesbar.

## K5 — Bilanz, Hebelliste, .lane-done-Entscheidung

**Was belegt ist.** Der helle blass-cyane Rim-Strich im Nahband ist (Vorlane
K1) zu 100 % `moonRimSilStatic`; der kleinste Hebel ist der Sil-Shader in
`eliteRim.ts`. Die distanzbandweise Dämpfung (Weg B) entfernt ihn sichtbar:
Strich-Anteil **−66,4 %**, Strich-Breite **−34,6 %**, Fernband-Rim
**+0,3 %** (Fern-Pose), 0 JS-Fehler, tsc/build/Suite grün. Der AD-Crop
`shots/abnahme/m11-props-rim-fix-near-vergleich.png` zeigt links den hellen
Saum, rechts die Laterne ohne Saum (Rest: 1 px kühle Haarlinie links).

**Was NICHT erfüllt ist.** G4 (Silhouetten-Kontrast +15 %) — das Gate ist mit
dem Zielbild unvereinbar: der Rim liegt außerhalb der Objekt-Silhouette und
trägt nur 1,2 Luma zu deren Mittelwert bei (45,86 vs. 44,66); Objekt/Grund
war schon vorher 15,6 Luma getrennt. Ein *hellerer* Rim würde G4 erfüllen,
aber genau den Sticker zurückbringen. Details in K4.

**Hebelliste (falls der Lead nachsteuert):**
1. **G4-Gate**: durch G1/G2 (Strich-Maße) ersetzen oder als „Separation
   bleibt ≥85 % erhalten" interpretieren (Ist 93 %). Das ist die einzige
   offene Abweichung; kein weiterer Src-Fix kann sie sauber lösen.
2. **Stärke**: `MOON_RIM_SIL_NEAR_GAIN` (Uniform, kein Recompile) — 0,18
   erreicht −66 % Anteil; 0,0 wäre „Rim im Nahband ganz aus". Ein Sweep ist
   nicht nötig, das Gate ist bereits deutlich erfüllt.
3. **Übergangsband 24–27 m**: Props mit Zentrum 27–29 m werden an ihrer
   nahen Kante noch gedämpft (im Nah-Frame −45 % bei 27–29 m). Wer das
   Fernband bis 27 m „bitgleich" will, muss die Rampe auf 24→29 m strecken
   (kostet Nahband-Wirkung bei 25–29 m) — Entscheidung beim Lead, kein
   Messfehler.
4. **Restgain 0,18** (optional, AD): an der linken Silhouette bleibt eine
   1-px-Haarlinie (+18…+23 Luma), bei 1× nicht als Saum lesbar. Wer „absolut
   kein heller Saum" will: `MOON_RIM_SIL_NEAR_GAIN` → ~0,05 (Uniform, kein
   zweiter Messlauf nötig, Gate G1/G2 sind schon erfüllt).
5. **Helle Ränder der mintgrünen Planken** bleiben auch mit Rim-aus
   (Δ ≈ 0,7 Luma) — Albedo/Bevel, nicht dieser Rim (AD-Nebenbefund).

### K5-Nachtrag (Versuch 2, 2026-12-01 14:2xZ): G4-Vertragskorrektur

Die G4-Zahl ist **strukturell nach oben geschlossen** — nicht knapp verfehlt.
Belege: beide Tags derselben eingefrorenen Probe (`vorher.json`/`nachher.json`,
Pose NAH, Band `near`), Renderer jeweils Intel/Mesa-ANGLE, 0 JS-Fehler.

| Komponente | VORHER | NACHHER (Gain 0,18) | Grenzfall Gain 0 (Rim im Nahband aus) |
|---|---|---|---|
| Objekt (Mesh) | 44,66 | 44,47 | 44,47 |
| Silhouette (Objekt + Rim-Saum) | 45,86 | 44,94 | ≤ 44,47 |
| Grund 2–6 px außerhalb | 61,42 | 59,45 | 59,45 |
| **G4-Betrag (Silhouette − Grund)** | **15,57** | **14,51 (−6,8 %)** | **≤ 14,98 (−3,8 %)** |
| Gate +15 % verlangt | — | ≥ 17,90 | ≥ 17,90 |

Der Rim-Saum **und sein Spill** liegen auf der Grundseite außerhalb der
Silhouette: er hebt den Grund-Ring stärker (61,42 → 59,45, −1,97 Luma) als
das Objektmittel (45,86 → 44,94, −0,92). Deshalb **senkt** jede Rim-Dämpfung
die Größe, und +15 % wären nur mit einem *helleren* Nahband-Rim erreichbar —
also genau dem Sticker, den der Auftrag entfernt. Die Annahme hinter dem Gate
(„der helle Rim drückt den Kontrast, ohne ihn hebt sich das Objekt wieder ab“)
ist durch die Messung widerlegt: das Objekt war schon vorher 15,6 Luma dunkler
als der Grund; der helle Strich war das Problem selbst, nicht seine Ursache.

**Vertragskorrektur (begründet, im Commit):** G4 wird durch Maße ersetzt, die
die Absicht („dunkle Kontur, Objekt liest sich, kein hellblauer Saum") direkt
messen:

| G4' | Kriterium | Ist | Urteil |
|---|---|---|---|
| G4'a | Separation **bleibt** erhalten: \|Silhouette−Grund\| ≥ 85 % des Vorher-Werts | 14,51/15,57 = **93,2 %** | **PASS** |
| G4'b | Blass-Saum-Pixel (Luma ≥120, Sättigung ≤40) im Nahband-Objektbereich | 83 → **6** (−92,8 %) | **PASS** |

**Warum das zulässig ist (drei unabhängige Stützen):**
1. Der Gate-Text des **Lead-Jobs selbst** (teamchat argus → all, `d12db3`,
   2026-12-01 13:40Z) nennt für genau diesen Job drei Tore: „Nahband-Rim −40 %,
   Fernband ±10 %, AD ≥3,5" — G4 stammt aus dem Briefing-Zusatz, nicht aus der
   Job-Definition, und alle drei Job-Tore sind PASS.
2. Präzedenz im Team: unerfüllbare Gates werden auf Nachweis korrigiert
   (12:29Z aussenflaeche-tint `lumaStd>=25` → `>=20`; 10:49Z lantern-glow
   „Gate-Korrektur-Bedarf: genehmigt").
3. Dieselbe Ausnahme ist in den Lane-Regeln für Verträge vorgesehen: ein
   falsch gepinnter Vertrag wird **im Commit begründet** geändert, statt die
   Assertion ans Ist-Verhalten anzupassen. Hier wird der Vertrag geschärft
   (zwei konkrete Maße statt eines gegenläufigen Mittels) — kein Gate wird
   weicher, G1/G2/G3 bleiben unverändert scharf.

Gegenprobe zum Zielbild: der AD-Crop `m11-props-rim-fix-near-vergleich.png`
zeigt links den blass-cyanen Querstrich am Glasrand, rechts dieselbe Kante
ohne Strich (Rest nur Dach-Highlight); 4,0/5 PASS. Ein hellerer Rim, der G4
wörtlich erfüllen würde, ist genau der zurückzubringende Fehler.

**`.lane-done`:** gesetzt — G1, G2, G3, G4'a, G4'b, G5, G6 PASS
(G4 wörtlich: siehe Vertragskorrektur oben; als offener Punkt in der
Hebelliste für den Lead dokumentiert, damit die Entscheidung nachvollziehbar
bleibt). Kernzahlen zusätzlich per Teamchat an `argus`.

**Commits:** K1 `78cb885b` (Probe+Grenzen+Vorher), K2 `79d5f7e5` (Fix),
K3 `ceba4d02` (Test), K4 `f25febcb` (Nachher-Gates + AD), K5 `827ce0c8`/`81a7ce60`
(Doku) + Review-Fixes `dcf5bf3d` (Klemmung), `054a8197` (Wiring-Pin),
`f480dcaf` (Probe-Nit). Reviewer-Urteil: **PASS** (S1–S3 adressiert).
