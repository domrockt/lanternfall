# Lane m11-worldgen-groundtex-kontrast-pool — Boden-Kontrast im Laternen-Pool

Briefing: Folge-Karte zu docs/lanes/m11-world-boden-detail.md „Offener Punkt 0“
(art-director-FAIL Note 3,5, Karte #22096): Basistextur-Kontrast im angeleuchteten
Pool (Ziel ±10–15 Luma), Decal-Dichte < 3 m um den Spieler, Risse/Rinnen sichtbar
(Kontrast ×2), Re-Beleg mit Pool-Zoom-Crop. Karten #23137–#23140.

## Abhängigkeiten (aus dem Briefing, beides echte Code-Abhängigkeiten)

1. **Haupt-Hebel Lantern-Pool-Waschung (`src/render3d/worldfield.ts`, fremd):**
   der Bodenlicht-Pool wirkt aktuell additiv (`ramp + lant·GAIN`, siehe Kommentar
   ab Z. 159 in worldfield.ts) und komprimiert Textur-Struktur im Lit-Zentrum.
   Der multiplikative Hebel ist Punkt 1 der Offenen Punkte von m11-world-boden-detail
   und gehört NICHT in diese Lane (worldfield.ts ist an
   m11-render3d-kulisse-kante-sued geclaimed, siehe .dispatch/claims.json).
   Diese Lane hebt daher die Albedo-Kontraste in `groundtex.ts` — der additive
   Term komprimiert relative Kontraste, absolute Luma-Deltas skalieren aber
   weiter mit der Textur-Amplitude. Der AD-Zielwert ist an der eigenen Probe
   belegt; bleibt der Pool visuell zu flach, ist der multiplikative Wasch-Hebel
   die nächste Folge-Karte (Bedarf ist hier dokumentiert).
2. **Serialisierung `src/worldgen/groundtex.ts` gegen m11-worldgen-groundtex-feinschliff:**
   diese Lane editiert groundtex.ts (#23138, #23139). Eine spätere Lane
   m11-worldgen-groundtex-feinschliff muss auf dem Stand dieser Lane aufsetzen
   (Merge-Reihenfolge), damit keine konfligierenden Textur-Edits entstehen.

## Mess-Instrument

`scripts/m11-groundtex-kontrast-probe.mjs` (2 Edit-Iterationen: Debug-Masken
vorbelegt, Highpass-Metrik ergänzt — danach frozen). Messwerte:

- **Pool-Zoom-Cam** (game-Stil, dist 6 am Helden-Anker `findWalkableAnchor()`):
  Bild liegt fast ganz im Lichtkreis (LANTERN_GROUND_RADIUS_M = 2,45 m).
- **lit-Maske** = Luma ≥ 102/255 (40 %, Gate-Maß der boden-licht-Lane);
  `litHighpass` = Std nach 8-px-Box-Tiefpass innerhalb der lit-Maske
  (Muster boden-detail-Probe) — trennt Textur-Struktur vom radialen
  Falloff-Gradienten.
- **Decal-Dichte < 3 m**: deterministische Platzierung (`placeDetails(FIELD,
  1234, MOOR_DETAILS)`), flache Boden-Decals, Anzahl im 3-m- bzw. 2,45-m-Radius.
- **Riss-Kontrast**: groundtex-Debug-Maske, Kern-Luma vs. Nachbarschafts-Ring
  (4–6 px), Ratio.
- Keine flock-Sperre (Standbild, keine Sim-Last — Muster m11-boden-detail-probe).
- Renderer-Pflicht: Mesa Intel iGPU (RPL-S), SwiftShader = ungültig.

## K1 Vorher-Baseline — #23137

Lauf `--label vor`, pass=true, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
Belege: `~/games/.evidence/m11-worldgen-groundtex-kontrast-pool/`
(`groundtex-kontrast-probe-vor.json`, `shot-vor-{pool,game}.png`,
`crop-vor-{pool,game}.png`).

| Metrik | Vorher |
|---|---|
| pool lit mean / std / spread (p95−p5) | 124,67 / 15,65 / 44,03 |
| pool litHighpass std | **7,34** |
| game lit spread / litHighpass std | 28,91 / 13,25 |
| Decals < 3 m (flache Boden-Decals) | **5** (rinne 1, moss_isle 2, puddle 1, tritte 1, **crack 0**) |
| Decals < 2,45 m (Pool) | 5 |
| Riss-Kontrast-Ratio (Ring/Kern) | **1,888** (Kern 81,8, Ring 154,5) |
| Textur-Makro p05/p50/p95 (ohne Riss) | 77 / 139 / 193 (Spread 116) |
| Pfützen-Anteil / Schimmer-px | 16,93 % / 202 |

### K2 — BLOCKED (Fremd-Claim, Architektur-Befund belegt)

Der K2-Edit (Makro-Slope 0,8 → 1,2, Nass-Verdunkelung 0,45 → 0,62 in groundtex.ts)
wurde gemessen und **zurückgerollt**: litHighpass.std exakt 7,34 → 7,34, lit-mean
bitgleich (`groundtex-kontrast-probe-k2check.json`). Ursache, zwei unabhängige
Befunde:

1. **groundtex.ts ist im Live-Pfad tot:** WorldField baut die Boden-Kacheln aus
   `makeGroundTiles()` (`src/worldgen/preview/textures.ts`, 128-px-Palette-Kacheln
   uT0–uT5 + Splat-Gewichte); `groundtex.ts` speist nur `makeGroundTexture` in
   `src/render3d/terrain.ts` (TerrainRing, im Live-Scene ungenutzt — die
   K3-Korrektur der boden-detail-Lane wiringte am falschen Pfad).
2. **Moor-Nahband-Kompression löscht jede Textur-Struktur < 16 m:** im
   TERRAIN_FRAG (worldfield.ts) gilt bei `moorW = 1` (`MOOR_NEAR_M = 16`):
   `lumaK = 1` ⇒ `albedo = vec3(lumaTgt) + (moorTarget − vec3(lumaTgt))·0,65` —
   konstant, unabhängig vom gesampelten Texturwert. Pool-Zoom-Cam (dist 6) und
   game-Cam (dist 14) liegen komplett < 16 m ⇒ jeder Hebel auf
   Boden-Kachel-/groundtex-Kontrast bleibt im Pool unsichtbar. Genau die
   Briefing-Abhängigkeit (1): „ohne ihn stirbt jede Textur-Kontrast-Erhöhung
   im Multiply“ — der multiplikative/strukturerhaltende Hebel liegt in
   `worldfield.ts` (geclaimed: m11-render3d-kulisse-kante-sued).

Maßnahmen: Anfrage in `.dispatch/requests.md` (2026-11-30, Karte #23138),
teamchat an argus (id 59bee0), Karte #23138 → blocked. Die ±10–15-Luma-Zielband-
Messung bleibt als Akzeptanz definiert (vorher-Baseline gemessen) und wird mit
dem worldfield-Fix nachgeholt — Folge-Karte.

### Akzeptanzgrenzen (VOR dem Fix festgelegt)

- **K2:** pool `litHighpass.std` ≥ 10,0 (Vorher 7,34) — ±10–15 Luma Patch-Amplitude
  im Lichtkreis; Neutralität/2-Skalen/Feinkorn/Kachelung bleiben (Ok-Liste
  groundtex-struktur-Abnahme). Höchstens eine Wiederholungsmessung.
- **K3:** Decals < 3 m ≥ 10 (Vorher 5), Riss-Ratio ≥ 3,4 (≈ ×2 Vorher-Delta,
  Kern rutscht unter das Basis-Boden 0,30 — Risskerne 2–3 px + 1-px-Saum bleiben).
- **K4:** art-director ≥ 4/5 im Pool-Zoom-Crop vor/nach.
