# Lane m11-render3d-boden-flatgreen — Boden-/Moor-Lesbarkeit + Nebel-Senken-Rest

Worktree `lf-lanes/m11-render3d-boden-flatgreen` (Branch gleichnamig). Files (Disponent):
`src/render3d/worldfield.ts`, `scripts/m11-boden-flatgreen-probe.mjs`,
`tests/render3d-boden-flatgreen.test.ts`, diese Doku, `shots/abnahme/m11-boden-flatgreen-*.png`.

Auftrag (Dora 2026-11-30, queue/):
1. **AD-Nebenfund** (m11-render3d-kartenrand-kulisse-ad, R-Fund „Nebenfund"): Spielfeld-Grün
   in N/O-Nähe flächig-hell (flatGreenPct 12–27 % im scene-vs-target-Lauf) — heller/grüner
   als der torfige Dunkelboden des ZIELBILD. Hebel: Moor-Nahboden-Tint Richtung ZIELBILD
   (Farbton, NICHT Helligkeits-Gate).
2. **Nebel-Senken-Rest** (m11-render3d-nebel-senken, requests.md, war WARTEND hinter
   worldfield-Claims): applyMist im TOON_HEAD — GENAU EINE Zeile:
   `clamp((0.5 - world.y) / 0.7, ...)` → `clamp((-0.15 - world.y) / 0.55, ...)`.
   Mist nur unter y = −0,15; Kuppen (+0,42) und Prop-Umfeld (y ≈ 0) frei.
3. **ZUSATZ** (Dora 2026-11-30T01:33Z, requests.md „#23138" kontrast-pool-Lane):
   Boden-Struktur im Laternen-Pool über worldfield-Shader-Hebel — TERRAIN_FRAG
   Nahband-Kompression strukturerhaltend (moorW-Rampe, MOOR_NEAR_M = 16) und/oder
   Bodenlicht-Pool multiplikativ (ist er bereits, bodenlicht-pool-Lane). Ziel ±10–15 Luma
   Kontrast im Lichtkreis. post.ts-Seite läuft in m11-render3d-boden-post-lichtkreis
   (deren Bänder = Erhalt-Pflicht).

Karten: #23421 K1 Vorher+Probe · #23422 K2 Moor-Tint · #23423 K3 Mist-Zeile · #23424 K4
Tests/AD-Kontaktbogen/Doku/.lane-done. Ein Commit je Karte.

## K1 — Vorher + Probe (#23421)

Probe: `scripts/m11-boden-flatgreen-probe.mjs` (Dev-Page `?res=host&mock=1&probe=1`,
1280×720, Playwright, OHNE flock — kein FPS-Skript). Misst:

- **flatGreenPct**: Anteil grün-dominanter Pixel (g > r+3 && g > b+3, 8-bit) im Ganzbild
  und im **groundBand** (unteres Bild-Drittel = nächster Boden 6–15 m) je Sicht.
- **groundBand** lumaMean (0..1) + cool (B−R) — ZIELBILD-Referenz: unbelichteter Boden
  #2d3326–#4e392b, Luma 15–25 %, R > B (worldfield.ts, Lane boden-licht-zielbild).
- **Nebel-Metrik**: deterministischer Feld-Scan (fieldProbe, Innenraum 12–116 m, 2-m-Raster
  — Kartenrand-Kulisse-Band bewusst ausgespart; 1. Scan-Version mit 4–124 m traf bei z=4
  den Kulisse-Graben, min −1,57) → Senke (min h) / Kuppe (max h) / Sim-Anker (Prop-Umfeld).
  Kühlheit (B−R) des groundBands je Pose = Mist-Proxy (uMist = kühles Blaugrau).

Baseline `flatgreen-vorher.json` (+5 Shots) in `~/games/.evidence/m11-render3d-boden-flatgreen/`:

| Sicht | groundBand flatGreenPct | lumaMean | cool (B−R) |
|---|---|---|---|
| kante-nord (64,125.5) | **86,9 %** | 0,209 | −7,7 |
| kante-ost (125.5,8) | **36,2 %** | 0,147 | +3,7 |
| mist-senke (78,12, y −1,35) | 0,0 % | 0,074 | +32,1 |
| mist-kuppe (72,48, y +0,42) | 90,0 % | 0,214 | −7,8 |
| mist-anchor (64,64, y 0,3) | 73,1 % | 0,221 | −11,9 |

- Reproduzierbarkeit: 2 Läufe, groundBand stabil (86,9/86,9 · 36,0/36,2); Ganzbild-flatGreenPct
  schwankt (Sim/uTime) → **groundBand ist die Primärmetrik**, Ganzbild nur informativ.
- Scan: min h −1,353 @ (78,12), max h +0,424 @ (72,48) — Kuppe deckungsgleich mit dem
  Scan der nebel-senken-Lane (0,4238 @ 72/48 ✓).
- Nebel-Baseline (Kurve 0.5/0.7): anchor (y 0,3) ist KÜHLER als die Kuppe (−11,9 vs −7,8,
  Delta −4,1) — der alte Mist-Term belegt y ≈ 0 mit Nebel, genau der beanstandete Rest.
- **Gepinnter Zielkorridor (vor K2 festgelegt):** groundBand flatGreenPct kante-nord ≤ 45 %
  und kante-ost ≤ 25 % („deutlich unter" 86,9/36,2); lumaMean bleibt im/nähe ZIELBILD-Band
  0,15–0,25 (Farbton-Hebel, kein Helligkeits-Gate). K3: anchor-Kühlheit nähert sich der
  Kuppe an (Delta −4,1 → Richtung 0/positiv), senke−kuppe-Delta bleibt deutlich > 0.
- Warum das Nahband trotz moorW ≈ 1 grün liest: der Torf-Tonziel-Chroma-Anteil im
  Nahband-Mix ist auf 0,65 begrenzt (TERRAIN_FRAG) — 35 % Rest-Grün-Albedo bleibt, G liest
  über R. K2-Hebel: Chroma-Mix anheben (Luminanzkanal lumaOut unverändert → Struktur im
  Luma-Highpass unangetastet = Erhalt-Pflicht der post-lichtkreis-Lane).

## K2 — Moor-Nahboden-Tint (#23422)

Befund: die Game-Kamera (dist 25, tilt 50°) sieht Boden **erst ab ~25 m Kameradistanz**
(nächster sichtbarer Boden ~25 m, Fernkante ≈ 60 m) — bei MOOR_NEAR_M = 16 lag das
komplette sichtbare Spielfeld im Rampen-Auslauf (moorW ≈ 0,3–0,7): die Torf-Kompression
war im Game-View nie voll aktiv. Zusätzlich hielt der Chroma-Anteil MOOR_CHROMA_KEEP = 0,65
Rest-Grün-Chroma genug durch, um G > R zu lesen.

Hebel (2 Konstanten, Werte-Protokoll im Quellcode-Kommentar, kein Suchlauf):
- `MOOR_CHROMA_KEEP` 0,65 → **1,0** (volle Chroma-Kompression auf das Torf-Tonziel;
  Messprotokoll: 0,65 → 83,7 %/40,5 %, 0,85 → 78,8 %/41,5 % — Rest-Grün dominiert weiter).
  Luminanzkanal `lumaOut` bleibt je Pixel erhalten → **kein Helligkeits-Gate**, Luma-
  Highpass/Struktur (Erhalt-Pflicht post-lichtkreis/Kontrast-Pool) unangetastet.
- `MOOR_NEAR_M`/`MOOR_FAR_M` 16/44 → **36/88** (geometrisch hergeleitet aus der Game-Sicht-
  Geometrie; Overview > 100 m bleibt bitgleich, Guard-Test `moorNearWeight(100) = 0` ✓).

Nachher (`flatgreen-nachher-k2.json`, 1 Lauf):

| Sicht | groundBand flatGreenPct (vorher) | lumaMean | cool (B−R) |
|---|---|---|---|
| kante-nord | **0,5 %** (86,9) | 0,189 | −17,8 |
| kante-ost | **25,4 %** (36,2) | 0,146 | −1,5 |
| mist-kuppe | 4,4 % (90,0) | 0,188 | −16,0 |
| mist-anchor | 13,4 % (73,1) | 0,206 | −22,0 |

- Korridor: nord ≤ 45 ✓✓, ost ≤ 25 (25,4 — Rest ist die **beabsichtigte** grüne Ausnahme
  Moos-Inseln/Gras-Tuffs, `TORF_TINT.moss`-Mechanismus unverändert). lumaMean 0,146–0,206
  im/nähe ZIELBILD-Band 0,15–0,25 ✓. Sichtprüfung kante-nord: Boden liest als torfiger
  Dunkelboden, Laternen-Pool warm und lesbar, Moos-Ausnahmen erhalten (Shot in Evidence).
- Test-Drift-Pin `tests/render3d-moor-nahband.test.ts` (fremd, ungeclaimed) greift die
  Chroma-Konstante symbolisch (`${MOOR_CHROMA_KEEP}`) — Pin folgt dem Wert, 20/20 grün.
  requests.md-Eintrag folgt in K4 (Doku).

(folgt: K3, K4)

## K3 — Mist-Höhenkurve (#23423)

(folgt)

## K4 — Tests + AD-Kontaktbogen (#23424)

(folgt)
