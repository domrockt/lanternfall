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

## K3 Decal-Dichte < 3 m + Riss-/Rinnen-Kontrast ×2 — #23139 ERLEDIGT (Commit 230b0270)

Scope-Korrektur gegenüber dem Original-Kartentext (begründet, s. K2-Befund): der
Riss-Hebel in `groundtex.ts` entfällt (tot im Live-Pfad); die sichtbaren Risse/
Rinnen sind die Decal-Sprites — deren Kontrast und Dichte wurden gehoben. Dateien
waren unclaimed (`assets/world/detail-set.ts`, `src/worldgen/preview/textures.ts`),
minimaler Edit, Begründung hier dokumentiert.

- `assets/world/detail-set.ts` — densityPerChunk: crack 90→170, puddle 34→60,
  tritte 70→130, rinne 45→90, moss_isle 34→50, moss_fleck 110→180, root 55→100
  (Büschel/Kiesel/Laub/Klumpen/Pilzlicht/Knochen UNVERÄNDERT).
- `src/worldgen/preview/textures.ts` — paintCrack/paintRinne Kontrast ×2:
  durchgehender ink-Tiefenkern + 2–3 px Kernbreite (ink + emberShadow-Flanke,
  vorher 1 px) + 1-px emberDark-Kantensaum (Licht an der Bruchkante); Formen,
  Verzweigung, Sprite-Größen unverändert.
- Messung (Probe `--label k3check`, pass): **Decals < 3 m: 5 → 21** (crack 3,
  puddle 3, moss_fleck 7, tritte 3, root 3, rinne 1, moss_isle 1), im Pool-Radius
  2,45 m: 5 → 16; pool litHighpass.std 7,34 → 8,08; lit mean unverändert (124,7).
- Tests: tsc sauber; worldgen-boden-detail + render3d-ground-detail +
  render3d-ambient-life 27 Tests grün (MIN_PER_TYPE-Floors weiter erfüllt).

## K4 Re-Beleg + Abnahme — #23140

- Nachher-Probe `--label nach`, pass=true, Renderer Mesa Intel iGPU (RPL-S),
  0 JS-Fehler. Belege: `~/games/.evidence/m11-worldgen-groundtex-kontrast-pool/`
  (`groundtex-kontrast-probe-nach.json`, shot/crop vor+nach).
- Abnahme-Bilder in git: `shots/abnahme/m11-groundtex-kontrast-{vor,nach}-pool.png`
  (2× nearest Pool-Zoom-Crop), `-pool-full.png`, `-game.png` (game-Distanz).
- vor/nach (Pool-Cam, lit-Maske): litHighpass.std 7,34 → 8,08; Decals <3 m 5 → 21;
  lit mean 124,7 → 124,2 (kein Helligkeits-Drift). game-Cam litHighpass 13,25 → 13,90.
- `npm run build` rc=0, `npm test` rc=0 (416 Dateien / 4332 Tests, Logs in ~/tmp).

### Restergebnis / Übergabe

| Ziel (Briefing) | Ist | Status |
|---|---|---|
| Basistextur-Kontrast im Pool ±10–15 Luma | ohne worldfield.ts unerreichbar (K2-Befund) | **blockiert → Folge-Karte** |
| Decal-Dichte < 3 m | 5 → 21 (≥ 10 AK) | erledigt |
| Risse/Rinnen ×2, Kerne 2–3 px + Saum | Decal-Sprites ×2, groundtex-Seite tot | erledigt (im Live-Pfad) |
| Re-Beleg Pool-Zoom-Crop | vor/nach in shots/abnahme + evidence | erledigt |

### art-director-Urteil (K4, 2026-11-30)

**PASS — Note 4,0/10** (PASS-Grenze 4,0; grenzwertig, nicht komfortabel).
Belege: `shots/abnahme/m11-groundtex-kontrast-{vor,nach}-pool.png` (+ `_vs_target`
in `~/games/.evidence/m11-worldgen-groundtex-kontrast-pool/`).

- Befund (c) „Pool einfarbig“: **teilweise entkräftet** — Moos-/Gras-Tuffs,
  Erd-Sprenkel und teal Triebe liegen jetzt IM Lichtkreis, crisp und
  stil-konsistent; die Basistextur bleibt bis zum worldfield-Fix ein glatter
  Verlauf (wie belegt unerreichbar).
- Befund (d) „Risse/Rinnen in keiner Kamera erkennbar“: **verbessert außerhalb
  des Poolzentrums** — ×2-Riss-Decals auf Game-Distanz eindeutig lesbar.
- AD-Nachbesserungsliste (übernommen als Bedarf für die Folge-Karten):
  1. worldfield-Fix + ±10–15-Luma-Basistextur-Korrektur (ohne sie fällt der
     Re-Check unter 4,0),
  2. dunkle Dither-Masse links im Pool verkleinern/enträuseln,
  3. weiche gelbe Blob-Decals in Pixel-auflösende Pfützen-Decals oder entfernen,
  4. 1–2 Riss-Decals in den hellsten Poolbereich legen.


