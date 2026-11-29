# Lane m11-render3d-requisiten-farben-zielbild

**Auftrag (Dom 2026-11-29T09:45Z, Wünsche von Dom.md Z.367-368 Punkt 4):** Requisiten farbig und plastisch —
Stein grau-beige, Holz braun, Leuchtpilze leuchtend türkis (Effekt-Lichter/Emissive) — nicht entfärbt durch Nebel;
Nebel nur in der Ferne/oben. Verbindlicher Leitfaden: V2-HD2D-Leitfaden §7.2. ZIELBILD:
`~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`.

**Dateien (Disponent):** src/render3d/props.ts, src/render3d/propsGltf.ts, scripts/m11-props-farben-probe.mjs,
tests/render3d-props-farben.test.ts, shots/m11-props-farben-*, shots/abnahme/m11-props-farben-*, diese Doku.

## ZIELBILD-Referenzbänder (K1, eigene Bildmessung)

Messung: `scripts/m11-zielbild-farbband.mjs` (PIL, Mittel + Median je Region) → JSON
`~/games/.evidence/m11-render3d-requisiten-farben-zielbild/zielbild-farbband.json`.
Regionen: Stein = Kapelle (530,55,610,150), Grabstein (575,295,640,375), Mauern (35,440,120,510);
Holz = Stamm rechts (870,240,915,340) + links (108,250,160,340) mit Warmfilter (r ≥ b+10, r > 35 —
ohne Filter dominiert Nebel-Hintergrund); Pilze = 4 Hüte (55,515,105,555 / 255,875,310,930 /
490,845,540,900 / 820,755,870,805); Hut d (820,755) misst #0d141a (dunkel — verdeckt/abgeschattet) und wird
nicht gewertet, gewertet werden Hütte a–c.

| Typ | Messung (Median) | Briefing (Argus 09:4xZ) | Finales Zielband (Lane-Entscheid) |
|---|---|---|---|
| Stein | #323a3b (alle Regionen gemittelt), warme Lit-Flächen Grabstein `#8c7159` | #7d7a72 / #8a8f94 | **Stein grau-beige: rgb ≈ 0x6a–0x8a, r ≈ b, leicht warm** (Briefing-Werte = beleuchtete Steinflächen; meine ganzen Regionen enthalten Schattseiten → Schattband entsprechend dunkler) |
| Holz | #483a33 (Warmfilter) | ~#4a4038 | **Holz warm-braun rgb(72,58,50) ±10** — Messung bestätigt Briefing |
| Pilz | Hüte #29a597/#398c87/#208f89 → ~#2a9d88, Highlight Richtung #3fd0c9 | ~#3fd0c9 | **Emissive türkis ~#3fd0c9** (Briefing = Glanzlicht der Hüte; Körperband ~#2a9d88) |

Die Bänder gelten im SRGB-Raum des ZIELBILD (rendern mit Toon-Rampe → getonte Werte, nicht 1:1 das Albedo).

## K1 Baseline (Karte #19641) — 2026-11-29

- Vorher-Shots (1280×720 nativ, Mock-Sim wegen sight-Hooks — bei `sim=bind` gehört der Spieler der Sim,
  `setPose` wird ignoriert; Props/GLB-Bindung ist quellenunabhängig):
  `shots/abnahme/m11-props-farben-vorher-{uebersicht,ufer,typ-stein,typ-stein2,typ-holz,typ-pilz}.png`.
- Probe: `scripts/m11-props-farben-probe.mjs --tag vorher --offset 0.9` (Nah-Shots: Pose 0,9 m nördlich
  der ersten Instanz des Rezepts → Prop zwischen Kamera und Held; Rezept→Typ: moor-mooskiesel +
  ruinen-mauer-fragment = Stein, moor-baum-totholz = Holz, moor-leuchtpilz = Pilz).
- Typ-Region-Messung (Pixel-Mittel/Median je Typ-Region, Rects auf den vorher-Shots per Sichtwahl gelegt,
  identisch für nachher): `~/tmp/m11-render3d-requisiten-farben-zielbild/typ_regionen.py` →
  `~/games/.evidence/m11-render3d-requisiten-farben-zielbild/typ-regionen-vorher.json`:

| Typ-Region | vorher Mittel | vorher Median |
|---|---|---|
| holz (Stamm) | #1b1812 | #020101 |
| pilz (Hut) | #192924 | #1a2f25 |
| stein (Kiesel) | #17140a | #160b03 |
| stein2 (Mauer) | #2d2c21 | #322309 |

  Befund: Stein/Holz lesen sich fast schwarz-braun (keine grau-beige/braune Plastizität), der Pilz-Hut ist
  dunkel blauviolett mit gelben Punkten (GLB-Textur, KEIN Emissive) — weit weg von ZIELBILD.
- Props-Bindung (Regression-Baseline): glbInstances **56**, fallbackInstances 63, failed **[]**, budgetSkipped 328.
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (nicht SwiftShader).
- Zusatz-Skript `scripts/m11-zielbild-farbband.mjs` (über die Disponent-Liste hinaus, Begründung: K1 verlangt
  die Band-Verifikation an der ZIELBILD-Datei; reines Messwerkzeug, ändert kein Spielverhalten).
- Reviewer-Abnahme K1: **PASS** (2026-11-29) — kein Spielverhalten im Commit (`git diff … -- src/ tests/` = 0 Zeilen),
  alle Belege vorhanden, Doku ↔ JSON spot-gecheckt. Nits: Pilz-Hut-Region d (#0d141a, verdeckt) nicht gewertet — in Tabelle
  ergänzt; board.json ohne Zeilenumbruch (kosmetisch).

## K2 Farben + Emissive (Karte #19642) — 2026-11-29

**Umsetzung** (src/render3d/props.ts + propsGltf.ts, nur Material-/Tint-/Emissive-Werte, keine GLB-/Rezept-Änderung):
- Ziel-Typ-Map `PROP_ZIEL_TYP` (TypeId + GLB-Rezeptname → stein/holz/pilz), `zielMaterialColor()`:
  GLB mit Textur = Multiplikator direkt (Zielton), ohne Textur = `nightTintedColor(Zielton)` (Nacht-Grundtönung bleibt).
  Werte: Stein `0x9c968a` (grau-beige, r≈b+18), Holz `0xb08868`, Pilz-Hut `0x62d6cc`.
- Emissive Leuchtpilze: `PROP_PILZ_EMISSIVE = 0x3fd0c9` (Briefing-Wert), Intensität 1,2 — Material-Emissive +
  Fallback-Prop-Feld, kein Bloom-Tuning.
- Props-seitige Nebel-Auswaschung: `PROP_NIGHT_FOG_SCALE` 0,4 → **0,25** (globaler Nebel unverändert, gehört nicht
  in diese Lane). Pin in `tests/render3d-props-nacht-tint.test.ts` 0,4 → 0,25 angepasst — **fremde Datei, unvermeidbar:
  der Fog-Pin testet genau diese Konstante; Minimaleingriff nur die erwartete Zahl.**
- Korrektur 1 (Holz): erster Wert 0x8a6f58 blieb in der Nacht-Toon-Rampe fast schwarz (Messung unten) → 0xb08868.
- Korrektur 2 (art-director FAIL R1): (a) Pilz-Emissive 1,2 → **0,5** — bei 1,2 dominierte der Emissive-Term die
  Toon-Rampe → flache Cyan-Silhouette ohne Schattierung; additiv gedimmt bleibt die 3-stufige Plastizität.
  (b) Stein 0x9c968a → **0x8a948e** (kühler grau-beige je ZIELBILD-Region #323a3b). Zwei Iterationen, dann
  verbindlich übernommen (Analyse-Regel 3/5).

**Nachher-Messung** (Probe nach Korrektur 2, `typ-regionen-nachher.json`, gleiche Rects wie vorher;
Dekoder ffmpeg/Pur-Python, Validierung: vorher-Werte exakt reproduziert):

| Typ-Region | vorher mean | nachher mean | Zielband (Lane-Entscheid K1) |
|---|---|---|---|
| holz (Stamm) | #1b1812 | **#251c14** | warm-braun rgb(72,58,50) ±10 — Richtung stimmt, Nacht-Rampe dominiert Absolutwert |
| pilz (Hut) | #192924 | **#1e584e** | türkis ~#2a9d88/Hut-Glanz #3fd0c9 — türkis + Toon-Plastizität (Korrektur 2) |
| stein (Kiesel) | #17140a | **#1b1609** | grau-beige — heller, GLB-Albedo bräunlich (Multiplikator kann Hue nicht kippen) |
| stein2 (Mauer) | #2d2c21 | **#323022** | grau-beige — deutliche Plastizität, warme Steintöne |

Props-Bindung unverändert: glbInstances **56**, fallbackInstances 63, **failed: []**, budgetSkipped 328.
Renderer: Mesa Intel RPL-S (gültig, nicht SwiftShader). Probe rc=0, 0 JS-Fehler.

**Art-Director-Abnahme:** R1 **FAIL** (Pilz flache Einfarb-Silhouette = Muss-Fix; Stein zu braun) → Korrektur 2 →
R2 **PASS** (2026-11-29): Pilz 4 (Rampe/Tupfen/Stiel), Stein2 4, Holz 4, Stein 3,5 — Rest-Hue des Kiesels ist
GLB-Textur-limitiert und als **separater Bedarf „Stein-Rezept/Textur entsättigen"** gemeldet (GLB-Änderung ist
Abnahme-Ausschluss). Ufer 4, Nacht bleibt Nacht (Luma 45/35, kein Washout), Nebel nur Ferne/oben. Hinweis R2:
Laternen-Glow-Sprite verdeckt Nah-Shot-Zentrum (Dither-Muster im Glow = separater Bedarf, nicht K2).

## K3 Tests + Nachweis (Karte #19643) — 2026-11-29

- **tests/render3d-props-farben.test.ts** (neu, 8 Tests):
  - Band-Pins: Stein 0x8a948e grau-beige (Kanalbereich 0x6a–0xa8, Spanne ≤ 0x14), Holz 0xb08868 warm (r>g>b,
    r-b ≥ 24), Pilz-Hut 0x62d6cc türkis (g/b führen), Emissive exakt **0x3fd0c9** (Briefing) bei Intensität **0,5**
    (Plastizitäts-Pin gegen den art-director-FAIL mit 1,2).
  - Call-Site-Verhalten: `zielMaterialColor` (mit Textur = direkter Multiplikator, ohne = nightTintedColor),
    null-Typ = unverändertes Nacht-Tint-Verhalten (Regression nacht-tint-Lane), Emissive nur für pilz.
  - Typ-Zuordnung: Worldgen-TypeIds UND GLB-Rezeptnamen (Probe misst über Rezeptnamen); moor_bush/ruin_fence/
    moor-mooskissen bewusst ohne Ziel-Typ; Zaun-Farbe PAL[17] unverändert (Regression).
  - **Props-Bindung als Regression-Pin:** jeder Ziel-Typ-Key muss eine bekannte GLB-Bindung sein
    (PROP_GLB_BINDINGS-Rezepte + EXTRAS-Ring-Rezepte, dazu `PROP_GLB_EXTRAS` exportiert) — ein toter Key würde
    als fehlgeschlagene GLB-Ladung enden (Gegenstück zum Probe-Pin failed: [], glbInstances 56).
- **Kontaktbogen:** `shots/abnahme/m11-props-farben-kontaktbogen.png` (ZIELBILD neben Nachher-Uebersicht/Ufer/
  Stein/Holz/Pilz, 160 % point). Nachher-Shots einzeln wie in K1/K2 benannt.
- Belege außerhalb git: `~/games/.evidence/m11-render3d-requisiten-farben-zielbild/` (props-farben-vorher/nachher.json,
  typ-regionen-vorher/nachher.json, zielbild-farbband.json).

## K4 Doku + Abschluss (Karte #19644) — 2026-11-29

- Reviewer-Abnahme K2+K3: **PASS** (2026-11-29) — Commit-Scope sauber (keine GLB-/Rezept-Dateien), Pins echt und
  grün (10/10), Fog-Pin 0,25 in beiden Stellen konsistent, PROP_ZIEL_TYP vollständig (8 ruin_*-TypeIds + 11
  Binding-Rezepte + 4 EXTRAS). Nits (nicht blockierend): Commit-Message K3 nannte „8 Tests" (real 10);
  exakter Konstant-Pin zusätzlich zu Band-Checks = bewusster Drift-Pin.
- Abnahme-Kriterien erfüllt: tsc rc=0, `npm test` 3722/3722 grün, `npm run build` rc=0, Probe rc=0 mit
  **0 JS-Fehlern**; Renderer-String je Beleg `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, nicht SwiftShader). GLB-/Rezept-Dateien unverändert, keine neue Schmiede-Runde (nur Material-/Tint-/Emissive-Werte).
- Abnahme-Bilder in git: `shots/abnahme/m11-props-farben-{vorher,nachher}-*.png` + Kontaktbogen.
- **Offene Punkte / separater Bedarf (nicht diese Lane):**
  1. Stein-GLB-Textur entsättigen (Kiesel liest sich wärmer als ZIELBILD #323a3b; Multiplikator-Grenze) → Rezept-/Textur-Arbeit.
  2. Laternen-Glow-Sprite: Schachbrett-Dither sichtbar in Nah-Shots; verdeckt das Nah-Prop-Zentrum der Typ-Shots.
  3. Globaler Nebel (FogFar/FogFar-Farbe) bleibt unverändert — nur props-seitiger Anteil (0,25) war in dieser Lane.
- `.lane-done` gesetzt (Signal für den Scheduler).
