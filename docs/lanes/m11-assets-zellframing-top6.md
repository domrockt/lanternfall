# Lane m11-assets-zellframing-top6

Ziel: systemweites Zell-Framing-Problem der 96er-Gegner-Atlanten beheben — die Figuren
schneiden an der Zellkante an (Kopf/Fuß abgeschnitten). Bewiesen am wisp in der Lane
`m11-assets-wisp-zellbleed-import` (dort 0/16 Zellen mit Randkontakt nach dem Fix).
Jetzt die 6 schlimmsten Bestandstypen, **kein Forge-Re-Render**.

Nicht angefasst: `src/render3d/**`, `public/v2/enemies/wisp` (bereits fix), die übrigen
15 Typen (Folge-Job), `atlas-combined.*` nur wenn zwingend (bisher nicht).

## Werkzeug

`scripts/m11-enemy-zellframing-import.mjs` — eigenständige, parametrisierte Kopie des
erprobten `scripts/m11-wisp-zellbleed-import.mjs` (Typ-Pfad als Argument, wisp-Original
unverändert). Modi: `--probe` / `--import --margin N` / `--check` / `--contacts` / `--types a,b,c`.

Kette für die Humanoid-16-Typen (identisch zur abgenommenen Ableitung
`m11-render3d-humanoid16-rebind` / `m11-atlas-cell96`):

1. `<typ>_albedo.png` aus dem Repost-done-Dir (8×8-Kontaktbogen, Zellen 275–281 px).
2. Je genutzter Zelle 16-px-Inset-Crop (gegen Zellüberlauf) → LANCZOS auf 128 px
   = **512²-Zwischenableitung** (freigegebener, art-director-abgenommener Stand).
3. **NEU:** ein gemeinsames quadratisches Crop-Fenster = Union-Bbox aller 16 Zellen
   + 4 px Rand (im 128er-Maßstab) → 96 px = 384²-Atlas. Zeilen `[0,2,4]` + `mirror(2)`,
   Spalten `[0,2,4,6]`, `cellPx 96`, 4×4 → **REBIND/m11-atlas-cell96 unverändert**.

Typ-Pfad je Typ explizit im Skript (`TYPEN`-Tabelle; `menschlich` markiert banshee,
skeleton, cultist — sie laufen über dieselbe 512er-Zwischenableitung, NICHT über die
Forge-Albedo-Kette direkt; Quelle: requests.md 2026-11-30T21:4xZ).

## K1 (#28877) — Gate-Inventar reproduziert + Baseline

`node scripts/m11-enemy-zellframing-import.mjs --probe --types banshee,skeleton,scarecrow,cultist,bogzombie,golem,bog_rat --contacts ~/games/.evidence/m11-assets-zellframing-top6/vorher --out ~/games/.evidence/m11-assets-zellframing-top6/k1-baseline.json`

Soll = Briefing-Tabelle (Inventar-Messung der Lane `m11-assets-wisp-zellbleed-import`,
alpha ≥ 8, Zellkanten y=0 / y=95, 96er-Zellen). Ist mit dem neuen Skript:

| Typ | Soll TOP/BOT | Ist TOP/BOT | Δ | Urteil |
|---|---|---|---|---|
| banshee | 15/15 | **15/15** | 0 | ✅ |
| skeleton | 15/15 | **15/15** | 0 | ✅ |
| scarecrow | 16/15 | **16/15** | 0 | ✅ |
| cultist | 16/13 | **16/13** | 0 | ✅ |
| golem | 15/16 | **15/16** | 0 | ✅ |
| bogzombie | 15/13 | **15/13** | 0 | ✅ |
| bog_rat (Kontrollzeile) | 14/16 | **14/16** | 0 | ✅ |

Alle 6 Typen treffen die Tabelle exakt (±1 erlaubt, keine Doku-Korrektur nötig).
Beleg: `~/games/.evidence/m11-assets-zellframing-top6/k1-baseline.json` (je Typ 16 Zellen
mit TOP/BOT-Pixelzahl, BBox und Randmaßen) + Vorher-Kontaktbögen
`vorher-<typ>-atlas-4x.png` / `vorher-<typ>-frames-1-3.png` im selben Ordner.

**Befund-Abweichung bog_rat/bogzombie (Doku-Korrektur, keine Code-Änderung):** Die
Briefing-Tabelle (Zeile 11) nennt `bog_rat 14/16`, der Job-Record in requests.md sowie die
Disponent-Claims nennen `bogzombie` (15/13). Beide Zahlen sind reproduziert. `bog_rat`
hat **kein Forge-done-Dir** (keine Albedo-Quelle, 0 Treffer in `.assetforge/done`) und ist
nicht geclaimt → es wird `bogzombie` importiert (geclaimte Dateien, Quelle vorhanden);
`bog_rat` bleibt als Beleg-/Folgepunkt (Re-Render nötig, nicht durch diesen Job abgedeckt).
