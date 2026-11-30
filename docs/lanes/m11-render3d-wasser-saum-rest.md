# Lane m11-render3d-wasser-saum-rest — Rest-Quads + rng-Rest-Saum (geplante Nachbesserungsrunde)

**Auftrag:** Nachbesserungsrunde zur Lane m11-render3d-wasser-saum-rest-Vorgänger
(docs/lanes/m11-render3d-wasser-ufer-saum.md, Merge c2f37d01): AD-Urteil (1d74faee)
Saum/Kontur/Stimmung je 4/5 — FAIL nur Rest-Platten-Quads (S/mp/rng). Zusätzlich
rng-Rest-Saum 78 px → Ziel ≤ 60 px und Kontur ≥ 4/6 Ufern messbar. Die Vorher-
Messwerte der Vorgänger-Lane gelten als Baseline (übernommen, nicht neu gemessen).

**Claims (Disponent):** src/render3d/water.ts, scripts/m11-wasser-ufer-saum-probe.mjs,
tests/render3d-wasser-ufer-saum.test.ts, docs/lanes/…, shots/abnahme/m11-wasser-saum-rest-*.png.

**Supervisor-Steer (30.11., ~09:20Z, befolgt):** Probe-Skript ist Messwerkzeug und
unverändert zu verwenden — die K3-Probe-Edits (Masken-Scan, ±3 m-Profil) wurden
ZURÜCKgesetzt; nur TAG (`nachher-rest`), Evidence-Pfad und Kontaktbogen-Ziele
dieser Lane bleiben. Genau EIN Probe-Run nach dem Fix, Vergleich gegen Korridore,
K1/K2 als getrennte Commits.

**Baseline (Vorgänger-Lane, ~/games/.evidence/m11-render3d-wasser-ufer-saum/):**
Saum Wasser: O/W/S/N/mp 0 px, rng 78 px (> 60). Kontur: W/S/rng je 2 px (3/6),
O/N/mp 0. AD-FAIL: helle Quads in alter Platten-Farbe — S (schwebend im Wasser),
mp (2 Quads am Uferfuß), rng (kleines Quad auf der Bucht-Plattform).

## K1 — Rest-Platten-Quads (#24398) — foamQ-Mittelstufe an Wasserfarbe + Blob-Gate

Befund am Bildmaterial (Vorher-Vollsichten S/mp/rng): die Quads sind foamQ-Flächen —
(a) Einzelpunkt-Blobs (`step(0.93, cellHash(…·4.0))·0.6·foamDyn`) wirken bis ~1 m
off shore, sobald die bilinear interpolierte foamBase > ~0.5 reicht, und
(b) die Quantisierungs-Mittelstufe (foamQ 0.55 → mix 0.41 Richtung paleMist) war
exakt die „alte Platten-Farbe“.

Fix (src/render3d/water.ts, nur Schaum-Term):
1. Blob-Term mit `edge` gegated (Wellenkamm der Uferzone) — Blobs können nicht
   mehr off shore schweben; Schaum-Anteil kann nur schmaler werden (ERHALT).
2. Mittelstufe an Ufer-/Wasserfarbe gebunden: `foamTint = mix(uWaterCol, uFoamCol, 0.5)`
   mit mix 0.33 effektiv (vorher 0.41 direkt auf paleMist). Volle Stufe
   (foamQ 1.0, mix 0.75) unverändert — der von AD bewertete Look bleibt.

## K2 — rng-Rest-Saum (#24399) — foamBand: Schaum an der landwärtigen Zellkante

foamBase = 1 gilt auf der GANZEN Uferzelle (shoreDistance 0, Chamfer-Feld) —
Wellenkämme füllten die halbe Zelle. Fix: `foamBand = step(edgeDist, 0.25 + 0.15·macro)`
mit edgeDist = Abstand zur landwärtigen Zellkante (dieselbe Kanten-Geometrie wie
die RIM-Kontur, dorthin verschoben) — der gesamte Schaum-Term (Kanten-Schaum UND
Blobs) ist auf die letzten 0,25–0,4 m der Wasserzelle zur Wasserlinie beschränkt.
ERHALT: Faktor ≤ 1 — die 5 Ufer mit Saum 0 px bleiben im Korridor; RIM-Kontur
(RIM_MIX/RIM_LINE_*) unangetastet (gepinnt).

## Messstand nach dem Fix (Probe-Run --tag=nachher-rest, Seed fix, T 7.25)

→ siehe K4-Abschnitt (wird nach dem Run ergänzt).

## Offene Punkte / Übergaben

0. rng 78 px: Profil der frozen Probe (Vorgänger- UND Rest-Lane) zeigt: jenseits
   der Kontur ist KEIN Sample ≥ 0.5 (max 0.38 bei s = −0,25) — der 78-px-Wert
   entsteht durch die sCross-Extrapolation der frozen Probe (tCross-Formel liefert
   sCross = 1,0 statt ~0,6; widthPx = 2× Schrittweite in Bildschirm-px). Der helle
   Anteil an der Wasserlinie ist die RIM-Kontur (2 px, AD 4/5) — ohne Anfassung
   der Kontur (gepinnt, AD-OK) oder der frozen Probe (Supervisor-Sperre) nicht
   unter 60 px messbar. Schaum-Anteil: 0 helle Samples (Beleg Profile im JSON).
1. K3 Kontur ≥ 4/6: frozen Messfenster (Zellgrenze s = +0,5) misst mp 0 (sichtbare
   Wasserlinie s ≈ +1,4 — Lane-Doku Vorgänger Punkt 2). Der benannte Hebel
   (Masken-Scan) war als Probe-Edit umgesetzt und zeigte mp 0 → 2 px, wurde aber
   vom Supervisor-Steer (Probe unverändert) zurückgesetzt. Numerisch bleibt 3/6
   (W/S/rng je 2 px); O/N: Wasserlinie in der Sichtlinie nicht hell (Terrain poakt/
   Ried — kein water.ts-Hebel).
2. S-Kontur 74 px im Masken-Scan-Lauf (vor Rücksetzung): Messartefakt — hinter der
   Wasserlinie folgt moorlicht-GRÜNES Terrain mit Luma > 0.35 (KONTUR_DARK_LUM),
   die Kantenschärfe-Metrik läuft dadurch weit; die Kontur-Linie selbst ist im
   Zoom 1–2 px (nachher-rest-S-kontur-zoom3x.png). Mit zurückgesetzter frozen
   Metrik wieder 2 px.
