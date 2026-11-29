# Lane m11-render3d-boss-atlas-rerender — Boss-Atlas-Zellen 96 → 128 px

Stand: 2026-11-29. Briefing: Bedarfsmeldung 13:05Z (`~/games/.dispatch/requests.md`, Lane
m11-render3d-boss-hoehen K4) + verbindliche Render-Entscheidung „native Bildschirmauflösung“
(Wünsche 21:45Z, Redmi Pad 2560×1600) + Wünsche 14:10Z (APK-Größe kein Grund zu kappen;
KTX2/ASTC bleibt VRAM-begründet — hier reicht das Zell-Re-Render).

Board: #21395 (K1 Bedarfsbeleg), #21396 (K2 Forge-Re-Render 128 px), #21397 (K3 CELL_PX+VRAM),
#21398 (K4 Test+Probe). Belege: `~/games/.evidence/m11-render3d-boss-atlas-rerender/`.
**AUSGESCHLOSSEN:** `assets/recipes/bosses/bell_golem.json` — belegt durch
m11-assets-bell-golem-advanced; bell_golem als Folge-Karte nach dessen Merge.

## K1 — Bedarfsbeleg Zell-Faktor (#21395)

Quelle: `~/games/.evidence/m11-render3d-boss-hoehen/soll.json` (viewport 1280×720, medPct =
Bildhöhe-%, dist ~21–25 m, Mesa Intel RPL-S iGPU). Formel: quadHpx = pct/100 × FramebufferH;
Faktor = quadHpx / CELL_PX(96). Beleg: `~/games/.evidence/m11-render3d-boss-atlas-rerender/k1-faktoren.json`.

Abgleich der Formel an der PixelScan-Messung: hollow_king quadHpx gemessen 111,9 px vs. aus
pct 110,3 px (Abweichung 1,6 px) ✓.

| Boss | heightM | pct | 720p quad px | Faktor 720p | Faktor 1080p | Faktor 2560×1600 |
|---|---|---|---|---|---|---|
| bone_lord | 3,0 | 19,14 % | 137,8 | 1,436 | 2,153 | **3,190** |
| pale_shepherd | 2,9 | 18,44 % | 132,8 | 1,383 | 2,075 | **3,073** |
| bell_golem | 2,7 | 16,41 % | 118,2 | 1,231 | 1,846 | **2,735** |
| moor_queen | 2,6 | 16,37 % | 117,9 | 1,228 | 1,842 | **2,728** |
| coven | 2,8 | 15,71 % | 113,1 | 1,178 | 1,767 | **2,618** |
| hollow_king | 3,0 | 15,32 % | 110,3 | 1,149 | 1,724 | **2,553** |

(Kein Faktor ist ganzzahlig → nearest-Vergrößerung erzeugt Pixelgrößenvarianz.)

**Tor: bei 2560×1600 Faktor > 1,5× für ≥ 1 Boss → Re-Render Pflicht. Max-Faktor 3,19×
(bone_lord), alle 6 Bosse > 2,5× → PASS.** Schon bei 720p liegt der Faktor bei 1,15–1,44×
(Bedarfsmeldung: „97–132 px … 1,0–1,4×“ — gleiche Größenordnung), mit der native-Auflösung-
Entscheidung 21:45Z klar über der Re-Render-Schwelle. Re-Render 128 px/8×8 = Pflicht.

Ziel-Faktoren mit CELL_PX 128: 720p 0,86–1,08×, 2560×1600 1,91–2,39× (die 1600p-Vergrößerung
bleibt nicht-ganzzahlig, ist aber eine reine nearest-Hochskalierung des 128-px-Sheets —
Pixelgrößenvarianz halbiert sich gegenüber 96 px und die Zelle ist kein Flimmern-Engpass mehr).
