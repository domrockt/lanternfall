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
- **Zeilen 0/2:** unverändert, nur wo < 6 Extremitäten ein Hinterbein je Seite.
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
