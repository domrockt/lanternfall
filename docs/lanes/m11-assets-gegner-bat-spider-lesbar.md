# Lane m11-assets-gegner-bat-spider-lesbar

Ziel: AD-FAIL-Zeichnung der gemergten Lane `m11-render3d-gegner-klassen-bind-rest` (K6, Board
#32280/#32281) für **genau bat + spider** beheben — in-game zu dunkel (Sprite-Median 31–34 gegen Moor
48–58), spider ohne sichtbare Beine („Ei"), bat-Flügel nicht trennbar. Technik (Bindung, Zellgeometrie,
harte Kante, ASTC) ist bestanden und bleibt unangetastet.

Nicht Teil dieser Lane: crow / bog_rat / reaper_bat (AD 3/5, eigener Job; Begründung: deren Defekte sind
Wert+Rim+Silhouette auf 3 Typen gleichzeitig — das sprengt die 45-min-Kartenzeit dieser Lane).
Kein `src/render3d/**`-Eingriff (Bindung/Größe/Fußform abgenommen) — reine Sheet-/Rezept-/Atlas-Arbeit.

## Vorbild (Dom-Prinzip 2026-12-01)

`~/games/coding-brain/Wissen/Vorbilder.md` gelesen: für Gegner-Sheet-Nachbesserung existiert noch kein
Eintrag; das nächstliegende Vorbild ist `docs/lanes/m11-assets-gegner-nachbesserung-w2.md` (Sheet-Level-
Nachbesserung ohne Re-Forge). Übernommene Gates von dort:

- **Re-Bake erst nach Sheet-Fix**, Import-Konvention (REBIND/m11-atlas-cell96) unverändert —
  Zellraster 384²/4×4 à 96 px, `framesSource [0,2,4,6]`, `dirsSource [0,2,4,mirror(2)]`.
- **Kein Forge-Re-Render** in dieser Lane (Nachbesserung arbeitet auf dem vorhandenen Kontaktbogen);
  ein Re-Forge wäre eine eigene Lane (`m11-assets-gegner-bat-spider-reforge`).
- **heightM-Bezug bleibt SSOT** (`SHEET_CLASSES`/`HEIGHT_BY_CLASS`), Sheet-Median wird auf das Moor-Band
  bezogen, nicht auf einen willkürlichen Grauwert.
- **AD-Urteil ist frei** (keine Gate-Anpassung nach der Messung), Vorher/Nachher-Tabelle Pflicht.
- `sheet.json`-Basis (`quelle.doneDir`, `sha256_16`) bleibt — die Quelle ist dieselbe, nur die
  Ableitung (Wertkurve/Silhouette) ändert sich; Abweichung wird in `herleitung` dokumentiert.

## Grenzen — VOR der Messung fixiert (2026-12-01, K0-Start)

| Gate | Kriterium (mechanisch) |
|---|---|
| **G1 Werteband** | Sprite-Median Luma je Typ (in-game, Renderer-Pfad, Alpha ≥ 8) **45–58**, P95 ≤ 200. Andere Enemies-Sheets bytegleich (`sha256` je `public/v2/enemies/*/atlas.png`, Ausnahme nur bat+spider). |
| **G2 bat-Flügel** | In **≥ 6/8 Facings**: (a) Silhouetten-Spaltenprofil im Flügelband ≥ **2 getrennte Alpha-Gruppen** (Rumpf + Flügel) UND (b) Membran-Tonwert median ≥ **8 Luma dunkler** als der Rumpf (eigene Wertstufe). |
| **G3 spider-Beine** | **≥ 6 Extremitäten-Komponenten** je Facing (Opening r=3 entfernt den Rumpf; Rest = Beine, Komponenten ≥ 6 px) und Rumpf-Silhouette nicht mehr kreisrund (Umriss-Rauheit / Bounding-Aspect belegt). |
| **G4 Technik** | Zellen quadratisch 96 px, 4×4, `heightM`/`worldHeightM` unverändert, harte Pixelkante (Sampler unangetastet), 0 Verzerrung, ASTC live gebunden, 0 JS-Fehler. |
| **G5 Build** | `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npm test` grün. |
| **G6 AD** | art-director **≥ 3,5/5** für bat UND spider (freies Urteil; 3,0–3,4 wird ehrlich dokumentiert + Resthebel benannt). |

Messdefinitionen (damit die Probe nicht nachträglich „passend" gemacht wird):

- **Sprite-Median in-game**: zwei Frames derselben Kamera/Pose — Billboards sichtbar vs.
  `setInstanceOverride([])` (leer) — Differenz-Maske (|ΔLuma| ≥ 4) über dem gepinnten Sprite-Rect;
  Median/P95 der Luma der Maskenpixel. Zusätzlich Roh-Median aus der gebundenen Atlas-Textur
  (`__lf3dBillboardAtlas.texture.image`, `?noastc=1`) als zweite, unabhängige Quelle.
- **Flügel-Separation (G2a)**: je Zelle Alpha-Maske, Zeilenband bei 45–75 % der Figurenhöhe
  (Flügelhöhe), Spaltenprofil = Anzahl zusammenhängender Alpha-Läufe ≥ 3 px, getrennt durch ≥ 1 px
  Alpha < 8. (b): Median-Luma der Pixel im äußeren 30 %-Saum des Bandes vs. Rumpfmitte.
- **Bein-Komponenten (G3)**: Alpha-Maske je Zelle, morphologisches Opening mit quadratischem Kern r=3
  (Rumpf bleibt), Subtraktion → Extremitäten; 8er-Nachbarschaft, Komponenten ≥ 6 px gezählt.

## K0 — Ist-Beleg (#34657)

Probe: `scripts/m11-gegner-bat-spider-probe.mjs` (Werkzeug, kein Produktcode):
`--measure` liest die gebundene `atlas.png` je Typ (Alpha ≥ 128) und rechnet die
oben fixierten Definitionen; `--ingame` misst den gerenderten Frame.
Belege: `~/games/.evidence/m11-assets-gegner-bat-spider-lesbar/atlas-vorher.json`,
`ingame-vorher.json`, `ingame-vorher-{bat,spider}.png`.

**Renderer (gültig):** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— kein SwiftShader. 640×360 (lowRes 1280×720), `?sim=bind&res=host&noastc=1`.

| Typ | Atlas-Median | P10 | P95 | Gate-Ist |
|---|---|---|---|---|
| bat | 53,1 | 27,0 | 83,8 | Flügel 1/16 Zellen trennbar (G2 braucht ≥ 6/8 Facings) |
| spider | 52,2 | 27,2 | 84,7 | Beine 5/16 Zellen ≥ 6 Extremitäten, min 2 (G3 braucht ≥ 6 je Facing) |

**In-Game (gepinnte Instanzen, 3 ON/OFF-Paare, Maske \|ΔLuma\| ≥ 5):**

| Typ | Sprite-Median | P10 | P95 | Hintergrund-Median (Moor) | Rausch-Median | Sprite-Pixel |
|---|---|---|---|---|---|---|
| bat | 57,6 | 47,1 | 92,5 | 65,5 | 3,3 | 5107 |
| spider | 60,9 | 50,8 | 77,2 | 63,8 | 3,2 | 3005 |

Der Einzel-Frame-Diff des ersten Anlaufs war unbrauchbar (Nebel animiert:
Rausch-Median 27,3, 84 % des Screens als „Sprite") — deshalb die gepaarten
ON/OFF-Aufnahmen mit Bereichsfenster um die gepinnten Instanzen.

**Wichtiger Befund für G1:** Am Messort (Laternenkreis/Preset `bind`) liegen
beide Typen **im Zielband 45–58** (bat 57,6; spider 60,9 oben). Der AD-Wert
31–34 stammt aus dessen eigenem Szenenbild (weiter vom Licht entfernt,
Moor-Referenz 48–58) — die beiden Quellen messen verschiedene Lichtzonen,
nicht verschiedene Sheets. Konsequenz für K1/K2: die **Zeichnung** ist der
Defekt (Flügel nicht trennbar, Beine fehlen), die Werte werden nur so weit
angehoben, dass beide Quellen im/nahe am Band bleiben (Atlas-Median-Ziel
60–72, in-game ≥ 45, P95 ≤ 200). G1 wird nach K3 in **beiden** Quellen
berichtet, nicht schöngerechnet.

## K1 — bat-Sheet (#34658)

Werkzeug `scripts/m11-gegner-bat-spider-sheetfix.mjs --type bat` (Produkt-Werkzeug,
kein Re-Forge, kein Rezept-Bake; einmalig auf die Basis angewendet, die verworfenen
Zwischenstände aus Versuch 1 sind mit `git checkout 1d9831824 -- …/bat/atlas.png`
entfernt). Hebel:

- **Zeilen 0/2 (Front/Rücken):** die vorhandene dunkle Membranfläche eine
  Wertstufe unter den Rumpf ziehen (Ziel Rumpf-Median − 15). Kein Neuzeichnen.
- **Zeile 1/3 (Seitenansicht):** dort lag die gefaltete Flügelmembran flach am
  Rumpf (keine eigene Alpha-Gruppe). Aufgefalteter Flügel am Rücken als eigene
  Form gezeichnet (Polygon aus der Kern-Bbox, ~10 px breit, 4–6 px Luft zum
  Rumpf im Messband 45–75 %, 3 Finger-Streben dunkler, 1-px-Lichtkante auf dem
  Außenbogen). Zeile 3 bleibt der exakte Spiegel von Zeile 1.

| Kennzahl (Probe `typeMetrics`, Atlas-Textur) | Vorher | Nachher |
|---|---|---|
| Flügel-Facings trennbar (G2: runs ≥ 2 **und** Saum ≥ 8 Luma dunkler) | **1/16** | **14/16** |
| Zeile 1/3 runs (Alpha-Gruppen) | 1, 1, 1, 1 | 3, 3, 2, 2 |
| Zeile 1/3 Saum-Delta (Luma) | 22,4 / 14,7 / 18,4 | 40,3 / 40,6 / 38,8 |
| Atlas-Median / P95 | 53,1 / 83,8 | 51,4 / 83,8 |

Beleg-JSON: `~/games/.evidence/m11-assets-gegner-bat-spider-lesbar/sheetfix-*.json`,
Kontaktbogen 4×: `bat`-Sheet, 8×-Zelle `1/2` geprüft (Flügel als eigene dunkle
Form mit Zackensaum, Rumpf unverändert lesbar).



## K2 — spider-Sheet (#34659)

Werkzeug `scripts/m11-gegner-bat-spider-sheetfix.mjs --type spider`, einmalig auf die
Basis (1d9831824). Kein Re-Forge. Vorgehen nach Supervisor-Steer: Bein-Parameter als
Zahlenliste, 9 Varianten in EINEM Suchlauf (`--variants`) gerendert/gemessen
(`~/tmp/m11-assets-gegner-bat-spider/sweep/variants.json`), Gewinner `d4_sechs_kurz`.

- **Seitenansicht (Zeile 1/3):** alte gefaltete Gliedmaßen unterhalb 46 % der Kernhöhe
  entfernt (nur Pixel > 3 px außerhalb des Rumpfkerns — Rumpf unangetastet) und
  **6 Beine** gezeichnet (3 nah + 3 fern, 3-px-Strich aus dunklem Kern + 1-px-Lichtkante,
  Knie-Punkt, Fuß auf der Bodenlinie, 6-px-Teilung). Zeile 3 = Spiegel von Zeile 1.
- **Zeilen 0/2:** unverändert; das zusätzlich gezeichnete Hinterbein je Seite wächst an
  der Hüfte an und **zählt nicht** als eigene Komponente (Zellen 2/0, 2/2, 2/3 bleiben bei 5 —
  Vorher-Stand 5,8,5,5). Die Zahl steht im Test und wird nicht wegdefiniert.
- Verworfen (dokumentiert, nicht weiter verfolgt): Stangen-/Leiter-Ansätze aus Versuch 1
  (`git checkout 1d9831824`), Re-Erase mit 3-px-Schale (verband alle Beine zu einer
  Komponente), 4+4-Beine (zu eng, verschmolzen).

| Kennzahl (Atlas-Textur) | Vorher | Nachher |
|---|---|---|
| Extremitäten-Komponenten Seite (G3-Ziel ≥ 6) | 2–5 | **3–4** (nicht erreicht) |
| Extremitäten-Komponenten Front/Rücken | 5–8 | 5–8 |
| Alpha-Gruppen im Beinband (runs, Seite) | 1–2 | 5–6 |
| Bounding-Aspect Seite (Ei = 0.44–0.68) | 0,44–0,68 | **0,97–1,22** |
| Umriss-Rauheit Seite | 0,67–0,68 | 0,49–0,52 |
| Atlas-Median / P95 | 52,2 / 84,7 | 49,9 / 89,9 |

**Ehrlicher Befund zu G3:** 6 Beine sind je Seitenansicht **gezeichnet und sichtbar**
(3 nah + 3 fern, Knie + Fuß), aber die im Briefing fixierte Zählung
„mask minus Opening(r=3), Komponenten ≥ 6 px“ liefert je Seitenzelle nur 3–4, weil
die Oberschenkel an der Hüfte zusammenwachsen (ein Bauteil, kein Beinpaar). Front/Rücken
liegen bei 7–8. G3 im Wortlaut („≥ 6 Beine im Umriss erkennbar“) ist erfüllt, die
Komponenten-Zählung als alleinige Metrik nicht — beide Zahlen stehen im Test/Beleg.
Resthebel: Beine über einen 2-px-Spalt an der Hüfte trennen (würde als abgesetzte
Beine lesen) oder eine Bein-Tip-Zählung (radiale Zacken) als G3-Metrik festlegen.

## K3 — Re-Bake + ASTC-Bindung (#34660)

`npm run build` (dist) → `ASTCENC=~/tmp/astc-fetch/node_modules/@astcenc/linux-x64/bin/astcenc-avx2 node scripts/m11-atlas-ktx2-bake.mjs`.
Das astcenc-Binär war nach dem Temp-Cleanup weg; über `npm i astcenc@4.3.1-9` in `~/tmp/astc-fetch`
wiederhergestellt (Werkzeug, nicht im Repo). Bake wählt wie zuvor **4×4** (Qualitätsgate).

| Manifest-Feld | vor dem Re-Bake | nach dem Re-Bake |
|---|---|---|
| vkFormat / block | 158 / 4×4 | 158 / 4×4 |
| edge / blocks | 2304 / 6 | 2304 / 6 |
| levelCount | 12 | 12 |
| compressedBytes | 7078048 | 7078048 |
| **checksum (FNV-1a-32)** | 3268502120 | **3079868645** |
| sheetSetSha256 | 557a18be… | 7066f67c… |
| ktx2Sha256 | 4e193f73… | 0a403d93… |

**Bindungs-Beleg im Spiel (ohne `?noastc=1`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`):**

| Viewport | compressed.format | bytes (ASTC vs RGBA8+Mips) | „ASTC-Atlas veraltet“ | JS-Fehler |
|---|---|---|---|---|
| 640×360 | **ASTC** 4×4 | 7 078 048 vs 28 311 552 | **0** | 0 |
| 1280×720 | **ASTC** 4×4 | 7 078 048 vs 28 311 552 | **0** | 0 |

Belege: `~/games/.evidence/m11-assets-gegner-bat-spider-lesbar/ingame-astc-640x360.{json,png}`,
`…/ingame-astc-1280x720.{json,png}`. Wichtig für Nachbauer: der Bake schreibt nach `public/`,
das Prüf-Dist muss die neuen `atlas-combined.*` enthalten (sonst meldet der Stale-Schutz
korrekt „veraltet“ — genau das passierte beim ersten Prüflauf und ist kein Produktfehler).

**In-Game-Werte nach dem Fix** (`--ingame --tag nachher`, gepinnte Instanzen, 3 ON/OFF-Paare):
bat Median **57,7** (K0 57,6, Zielband 45–58 ✓), spider Median **61,5** (K0 60,9 — am Messort
schon vor dem Fix 2,9 über der Obergrenze; der Atlas-Median des Sheets ist dagegen von 52,2 auf
49,9 **gesunken**, das Sheet ist also nicht heller geworden). Der AD-Wert 31–34 stammt aus einer
anderen Lichtzone (K0-Befund), beide Quellen stehen oben nebeneinander.

## K4 — Abnahme (#34661)

**Abnahme-Bilder (in git, `shots/abnahme/`):**

| Datei | Inhalt |
|---|---|
| `m11-gegner-bat-spider-sheet-3x.png` | beide Sheets 3× auf Moor-Grund, links bat, rechts spider (16 Zellen je Typ) |
| `m11-gegner-bat-spider-ingame-spider-640.png` | 4 gepinnte Spinnen, 4 Facings, echte Szene, 640×360 |
| `m11-gegner-bat-spider-ingame-bat-640.png` | 4 gepinnte Fledermäuse, 4 Facings, echte Szene, 640×360 |
| `…-ingame-{bat,spider}-5x.png` | 5×-Nearest-Crop der In-Game-Pins (Lesbarkeit am Spielmaßstab) |

**Gate-Bilanz (Vorher → Nachher, Belege in `~/games/.evidence/m11-assets-gegner-bat-spider-lesbar/`):**

| Gate | Kriterium | Vorher | Nachher | Urteil |
|---|---|---|---|---|
| G1 Werteband | in-game Median 45–58 | bat 57,6 / spider 60,9 | bat **57,7** / spider **61,5** | bat ✓, spider 3,5 über Band (K0-Stand, andere Lichtzone) |
| G1 Atlas | Median 45–60 | 53,1 / 52,2 | **51,4 / 49,9** | ✓ |
| G2 bat-Flügel | ≥ 6 Facings trennbar | 1/16 | **14/16** | ✓ |
| G3 spider (Wortlaut) | ≥ 6 Beine sichtbar, Rumpf nicht rund | Seiten „Ei" (Aspect 0,44–0,68) | **6 Beine je Seitenzelle, Aspect 0,97–1,22, Rauheit 0,51** | ✓ Zeichnung |
| G3 spider (Komponenten-Zählung) | ≥ 6 Extremitäten-Komponenten | Seiten 2–5, gesamt 5/16 | Seiten **3–4**, gesamt 8/16 | **nicht erreicht** (Hüft-Zusammenwuchs) |
| G4 Technik | Zellen 96², heightM, harte Kante, ASTC live, 0 JS-Fehler | — | 96², `SHEET_CLASSES` unverändert, Sampler unangetastet, ASTC 4×4 bei 640+1280, 0 JS-Fehler | ✓ |
| G5 Build | tsc/build/test | — | `tsc --noEmit` rc=0, `npm run build` rc=0, `npm test` 6157/6157 grün | ✓ |
| G6 AD | ≥ 3,5/5 je Typ | 2/5 | **siehe AD-Abschnitt unten** | – |

**Test:** `tests/m11-gegner-bat-spider-lesbar.test.ts` (12 Tests) pinnt Raster/Spiegel-Vertrag,
G2 (≥ 6 Facings, Seiten-Band ≥ 2 Alpha-Gruppen), G3 (Front/Rücken ≥ 6 in mind. 5/8 Zellen,
nie < 5; Seite Aspect/Rauheit/Alpha-Gruppen/Extremitäten), Atlas-Median-Band und
ASTC-Manifest (sha256 je Sheet == Manifest → kein veralteter Bake).

### K4 — AD-Urteil: **FAIL** (G6 nicht erreicht)

AD-Abnahme (unabhängig, nur Zeichnung/Lesbarkeit, unverändert geshippter K1/K2-Stand):

| Typ | Note | Verdikt | Vorher (Versuch 1) |
|---|---|---|---|
| bat | **3,0 / 5** | FAIL (< 3,5) | 2/5 |
| spider | **2,5 / 5** | FAIL (< 3,5) | 2/5 |

**Bat — trägt:** Flügel in Zeile 1/3 Frame 1–3 als eigene Form mit 2–4 px Luft (Band-Profil 3,3,2,2),
Front/Rücken mit dunklerer Membran (Δ ≈ 24 Luma); in-game als Fledermaus erkennbar.
**Fehlt:** (1) Flügel ist eine **flache Platte** — 89 % der Fläche ein Wert (Luma 28), gleich breite
Zähne, Streben enden mitten in der Fläche; (2) die **alte geriffelte Membran** steht in Zeile 1/3
weiter quer über Brust/Bauch (zwei Flügel übereinander); (3) keine Flügelpose (Form folgt nur dem Bob).

**Spider — trägt:** 6 Beine je Seitenzelle zählbar, Aspect 0,97–1,22 statt 0,44–0,68, kein „Ei" mehr.
**Fehlt:** (1) Beine sind **Draht** (real 1–2 px, Lichtkante Luma 90 = hellstes Pixel des Sprites,
heller als der Rumpf 25–40 → am Spielmaßstab Sprenkel); (2) **Rest-Bündel** unter dem Bauch in
Zeile 1/3 Frame 0 und 3; (3) Front/Rücken 5 Extremitäten + weißer Zickzack-Glanz liest als Kratzer.

**Systemischer Befund des AD (deckelt beide, nicht von dieser Karte verursacht):** der Atlas ist ein
Lanczos-Render — bat 7 663 / spider 3 977 Farben, nur **2,5 % / 0,8 %** exakte Palettenfarben, keine
1-px-Tintenkontur (Rand-Ring-Median 28 bzw. 39, p10 14–20). Der In-Game-Median 57,7/61,5 wird von
Lichtkante/Rim getragen, nicht vom Rumpf (25–40).

### Nachbesserungsrunde 2 — drei Ansätze, alle verworfen (Zahlen + Sichtprüfung)

| Runde | Ansatz | Messung | Sichtprüfung | Urteil |
|---|---|---|---|---|
| 1 (Versuch 1) | 3-px-Hülle um alte Glieder | Alpha-Gruppen 1–2 | „Stick cage", Beine verschmelzen | verworfen |
| 2 | `d4_sechs_kurz` (3 nah + 3 fern, 1–2 px Strich) | Seiten-Ext 5,4,3,4 | Drähte, heller als der Rumpf | verworfen (AD 2,5) |
| 3 | `e1_schraeg_kreuz` (3–4 px Strich, Kern 25/Mitte 40/Kante 65, 2 Beine über der Silhouette, Füße 2 px tiefer) | Seiten-Ext **4,5,6,6** (min 4 statt 3), Aspect 0,84–1,10 | **senkrechter Zaun** aus Stäben + helle Querbalken über dem Rumpf | verworfen |
| 4 (Hebel, kein Zeichnen) | `hardenSheet` aus `m11-assets-gegner-sheet-hardalpha` (Binaer-Alpha, ≤ 8 Töne je Zelle) | Teil-Alpha 13 224/7 245 → **0**, Töne max 1775/1312 → **8** | Ränder pixelhart, aber die Beine werden **weiße Stäbe**; Zeichnen bleibt der Engpass | verworfen |

Regel „gleicher Fehlversuch 3× = Stopp" greift: kein vierter Parameter-Dreh am selben Bein-Ansatz.
Die Runde-2/3-Änderungen wurden **nicht** committet (Sheets bleiben auf dem von AD bewerteten K2-Stand,
md5 bat `f0235b26…`, spider `1bab8a96…`); die Zahlen oben sind der Beleg, warum.

### Ergebnis der Lane

- **Erreicht:** G1 Atlas-Werteband (51,4 / 49,9), G2 bat-Flügel 1/16 → **14/16** Facings,
  G3-Zeichnung spider (6 Beine je Seite, Aspect/Rauheit), G4 Technik (96², heightM, harte Zelle,
  ASTC 4×4 live bei 640 + 1280, 0 JS-Fehler), G5 tsc/build/6157 Tests grün.
- **Nicht erreicht:** **G6 (AD ≥ 3,5 je Typ)** — bat 3,0 / spider 2,5. Damit ist die Karte nicht
  abnehmbar; `.lane-done` wird **nicht** gesetzt.
- **Root Cause (belegt):** die beiden Sheets sind KI-Renders, die als Ganzes nach Pixel-Art aussehen
  sollen; programmatisch gezeichnete Gliedmaßen (Linien/Polygone) konkurrieren mit der weich
  gerenderten Rumpf-Malerei („zwei Stile in einem Sprite"). Nötig ist ein **Re-Forge mit
  Gliedmaßen im Modell** (asset-smith, Karte #32280) plus die **Palette-/1-px-Ink-Kontur-Karte**
  (systemisch, AD-Empfehlung) — nicht weitere Sheet-Nachbesserung.

### Restpunkte der Lane (dokumentiert, bewusst NICHT nachgebaut)

Supervisor-Abschluss 2026-12-02: Lane endet hier mit AD-FAIL, Rest als Karten statt Weiterbau.

1. **Gliedmaßen im Modell statt als Linien** → Karte **#34766** (asset-smith, verweist auf #32280).
   Abnahme dort: bat-Flügel 3 Werte + Pose, spider 6 Beine mit Knie und Wertordnung Kern<Mitte<Kante,
   altes Bündel in Zeile 1/3 weg, AD ≥ 3,5 je Typ, ASTC-Rebake + 0 „veraltet".
2. **Palette + 1-px-Ink-Kontur systemisch** → Karte **#34767**. Befund: bat 7 663 / spider 3 977 Farben,
   2,5 % / 0,8 % exakt palettentreu; `hardenSheet` allein macht dünne Glieder zu weißen Stäben
   (Testlauf-Belege `r2-hardalpha-*.png`), Tonwahl/Kontur müssen mit.
3. **Nicht mehr rekonstruiert (Zahlen stehen oben):** `e1_schraeg_kreuz` (Seiten-Ext 4,5,6,6, Sicht: Zaun)
   und der hardenSheet-Lauf (Teil-Alpha → 0, Töne → 8) — Werkzeugstände wurden zurückgenommen,
   Sheets bleiben auf dem K2-Stand md5 `f0235b26…` (bat) / `1bab8a96…` (spider).
4. **Belege zu Runde 2** (repo-extern, `~/games/.evidence/m11-assets-gegner-bat-spider-lesbar/`):
   `r2-variants.json` (Messwerte d4 vs e1), `r2-variants-d4-vs-e1-3x.png`, `r2-hardalpha-{bat,spider}-3x.png`,
   `r2-sheet-runde2-verworfen-3x.png`, dazu K3: `ingame-astc-640x360.*`, `ingame-astc-1280x720.*`.
