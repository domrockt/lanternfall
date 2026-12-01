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

_offen — wird nach dem Probelauf gefüllt._
