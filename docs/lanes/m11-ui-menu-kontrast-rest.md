# Lane m11-ui-menu-kontrast-rest — Menü-Kontrast/Overlap-Restpunkte

**Stand:** 2026-12-01 · Branch `m11-ui-menu-kontrast-rest` (Worktree `/home/ai/games/lf-lanes/m11-ui-menu-kontrast-rest`)
**Karten:** #30300 (K1 Scan+Vorher) · #30301 (K2 Options-Footer) · #30302 (K3 Credits/CharSelect) ·
#30303 (K4 Title-Gap) · #30304 (K5 Nachher+Test+Doku+Abnahme)
**Akzeptanz (vor der Messung fixiert):** jedes Menü-Label ≥ **4,5:1** (WCAG, gegen den tatsächlich
gerenderten Hintergrund), **0** Text-Overlaps, **Gap KAEL-Zeile ↔ Knopfrahmen ≥ 4 px**, in 640x360
und 1280x720 (zusätzlich 780x360@3, weil die Menüs breitenresponsiv sind).

## Befund vor der Arbeit: die Fixes waren bereits in main gebaut

Das Briefing sagt „gemessen, aber nicht gebaut“. Beim Lesen der vier Zieldateien zeigte sich:
die Restpunkte wurden in einer früheren Lane gebaut und sind über main gemergt. Belege (git):

| Restpunkt | Fix-Commit in main | Änderung |
|---|---|---|
| Options-Footer Farbe+Position | `5678d763` | Footer `mist -> bone`, `H-14 -> H-50` (Overlap 465 px² → 0) |
| Credits-/CharSelect-Labels | `183e795c` | Rollenlabels `fog -> bone`, `mist -> paleMist`, ESC-Hinweis `fog -> bone` |
| Title Bestwerte ↔ Knopfreihe | `d7d5f1e0` | `titleStatsLayout()` + `TITLE_STATS_BUTTON_GAP_MIN = 4` (Gap 1 px → 7 px) |

Diese Lane hat deshalb **keine Verhaltensänderung** vorgenommen, sondern den Ist-Stand mit einem
eigenen, unabhängigen Scan-Werkzeug bei 640x360 **und** 1280x720 nachgewiesen, den Vertrag als
Regressionstest festgenagelt und die Belege abgelegt. In jedem der vier Fixbereiche steht dafür ein
Traceability-Kommentar mit den hier gemessenen Zahlen (kein Codeverhalten geändert).

## Scan-Werkzeug

`scripts/m11-menu-kontrast-scan.mjs` rendert Title, Options-Overlay, Credits und CharSelect
(`?debug=1&seed=7`, Meta-Save vorbefüllt) und misst pro sichtbarem `PixelText`:

1. **Kontrast:** Glyph-Farbe aus dem Texture-Key (`glyph_<colorIdx>_<code>`), Text ausblenden,
   echten Hintergrund per `renderer.snapshotArea` sampeln (Median + min/max Luminanz), WCAG-Ratio.
   Die 32 Palettenwerte werden aus `src/palette.ts` **gelesen**, nicht im Skript dupliziert.
2. **Overlaps:** alle Paare von Text-Rechtecken mit positivem Schnitt (px²).
3. **Gap:** Unterkante der KAEL-Zeile bis Oberkante des `ui_frame`-Rahmens der Knopfreihe
   (aus den echten `getBounds()` der NineSlices; Fallback über die Knopftext-Geometrie).

Aufruf (kein flock — reine Pixel-/Screenshot-Messung):
`node scripts/m11-menu-kontrast-scan.mjs --tag=nachher`
Belege: `~/games/.evidence/m11-ui-menu-kontrast-rest/<tag>-scan.json` + `<tag>-<profil>-<screen>.png`.

## Vorher → Nachher

Vorher-Werte aus der Ursprungsmessung (`~/games/.evidence/m10-menu-contrast-fixes/m10-menu-contrast-before-scan.json`,
Briefing #11113–#11116); Nachher-Werte aus dem neuen Scan (identisch in allen drei Profilen, weil
intern 640x360 bzw. 780x360 gerendert wird und nur der Geräte-Maßstab wechselt).

| Element | Vorher (Ratio) | Nachher (Ratio) | Soll | Status |
|---|---|---|---|---|
| Options-Footer „OPTIONEN GELTEN …" | `mist` 4,34 | `bone` **11,09** | ≥ 4,5 | PASS |
| Options-Footer ↔ Title-Hint Overlap | 465 px² | **0 px²** | 0 | PASS |
| Credits-Rollenlabels (9×) | `fog` 2,73 | `bone` **10,04** | ≥ 4,5 | PASS |
| Credits „ESC / ENTER = ZURÜCK" | `fog` 2,95 | `bone` **10,83** | ≥ 4,5 | PASS |
| Credits Untertitel/Pipeline | `mist` 4,16 | `paleMist` **6,64** | ≥ 4,5 | PASS |
| CharSelect SEED-Zeile | `fog` 2,77 | `bone` **10,85** | ≥ 4,5 | PASS |
| CharSelect „START: …" | `fog` 2,48 | `bone` **9,13** | ≥ 4,5 | PASS |
| CharSelect Bonuszeilen | `mist` 3,78 | `paleMist` **6,04** | ≥ 4,5 | PASS |
| Title KAEL-Zeile ↔ Knopfrahmen | 1 px | **7 px** | ≥ 4 px | PASS |

### Nachher-Scan (alle Labels, alle Screens)

| Profil | Screen | Labels | min Ratio | Kontrast-Fails < 4,5 | Overlaps | Gap |
|---|---|---|---|---|---|---|
| 640x360 | title | 13 | 5,45 | 0 | 0 | 7 px |
| 640x360 | options | 45 | 6,62 | 0 | 0 | – |
| 640x360 | credits | 24 | 6,64 | 0 | 0 | – |
| 640x360 | charselect | 20 | 6,04 | 0 | 0 | – |
| 1280x720 | title | 13 | 5,44 | 0 | 0 | 7 px |
| 1280x720 | options | 45 | 6,62 | 0 | 0 | – |
| 1280x720 | credits | 24 | 6,64 | 0 | 0 | – |
| 1280x720 | charselect | 20 | 6,04 | 0 | 0 | – |
| 780x360@3 (Zusatz) | title | 13 | 5,45 | 0 | 0 | 7 px |
| 780x360@3 (Zusatz) | options | 45 | 6,62 | 0 | 0 | – |
| 780x360@3 (Zusatz) | credits | 24 | 6,64 | 0 | 0 | – |
| 780x360@3 (Zusatz) | charselect | 20 | 6,04 | 0 | 0 | – |

Treiber der 5,44 ist der Title-Untertitel „30 MINUTEN BIS ZUR MORGENDAMMERUNG" (`paleMist`) über dem
warmen Laternen-Glow: Median 5,44, hellster Einzelpixel 2,58 (Glow-Kern). Median ist der Vertrag
(Muster der Vorgänger-Lanes), der Glow bleibt bewusst als Bildsprache.

## Abnahme (Belege)

- **Scan nachher:** `node scripts/m11-menu-kontrast-scan.mjs --tag=nachher` → **PASS**, 0 Kontrast-Fails
  < 4,5, 0 Overlaps, Gap 7 px, 0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`
  (kein SwiftShader) in 640x360, 1280x720 und 780x360@3.
  JSON: `~/games/.evidence/m11-ui-menu-kontrast-rest/nachher-scan.json` (Vorher: `vorher-scan.json`).
- **Regressionstest:** `tests/menu-kontrast-rest.test.ts` — 15/15 grün (Kontrast-Vertrag der 8 Zielzeilen,
  gemessene Hintergründe, fog/mist-Verbot in den 4 Dateien, Footer↔Hint-Overlap 0, Title-Gap >= 4/7 px).
- **Gesamt:** `npm test` 508 Dateien / 5276 Tests grün, `npx tsc --noEmit` rc=0, `npm run build` rc=0.
- **Shots (in git):** `shots/abnahme/m11-menu-kontrast-{640x360,1280x720}-{title,options,credits,charselect}-nachher.png`.
- Keine Palette-Werte geändert, GAME.md unberührt, nur die vier zugewiesenen Quelldateien berührt.

## Offene Punkte

- Der hellste Glow-Pixel unter dem Title-Untertitel liegt bei 2,58:1 (Median 5,44). Wenn Dom auch
  den Worst-Case ≥ 4,5 will, müsste der Untertitel auf `candleWhite` oder der Glow gedimmt werden —
  das wäre eine Bildsprache-Änderung, hier nicht beauftragt.
- `#11113–#11116` (Board, Spalte todo) sind die Ursprungs-Messkarten derselben Restpunkte; sie wurden
  von dieser Lane nicht angefasst (fremder/verwaister Kartenblock, Board-Hygiene).
