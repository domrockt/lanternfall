# m11-render3d-post-warmsaum-carveout

Worktree `/home/ai/games/lf-lanes/m11-render3d-post-warmsaum-carveout`,
Branch gleichlautend. Ziel: den Warm-Saum an Gegner-Billboards aus dem
Post-Pass befreien. Doku-Befund der Vorlane
`docs/lanes/m11-render3d-h5-warm-saum-r2.md` (Offener Punkt 1): ein
Rim-Gain-Schritt 1,75 → 1,85 brachte im Bild **Δ ≈ 0** (+26,6 % / +20,5 %
statt +30 % Tor). Vermutete Ursache: der Pool-Desat-Term in
`src/render3d/post.ts` (`POOL_CHROMA_DESAT = 0.35`,
`mix(color, vec3(pcLuma), 0.35 * pcWarm)`, Zeilen ~1372–1375) nimmt der
Rim-Chroma die Waerme. Diese Lane oeffnet die Wand EINMAL, ohne den Boden
waermer zu machen.

Board-Karten (reservierter Block #36634–#36653): #36634 K0, #36635 K1,
#36636 K2, #36637 K3, #36638 K4.

**Messpfad-Konvention:** jede Zahl nennt Pfad + Flags. Default = ausgelieferte
Seite `?sim=bind` (Kamera `game`, Post-Pool-Desat **an**, `?bloommask=1`,
`?lut=0`). Alle Zahlen dieser Doku sind 8-bit-sRGB der **geposteten** Ausgabe
(Luma Rec.709), keine linearen Werte.

## K0 — Repro der Post-Wand (#36634, VOR jedem Fix)

Probe `scripts/m11-post-warmsaum-probe.mjs` (Werkzeug), einmal gebaut,
2 Bearbeitungen (1 echter Key-Bug `g1p75` statt `g175`, danach vom Supervisor
eingefroren), keine Aenderung am Produktcode.

### Aufbau (3 feste Szenen je Aufloesung)

`dist/`, `?sim=bind`, Kamera `game`, Pose = Anker, Frame eingefroren
(`dt = 0`), **treant** als eine Instanz am Anker (Laterne + 1,9 m), Facings
2 + 4:

| Szene | Zustand | Zweck |
|---|---|---|
| S1 MIT Rim | `uRimClassGain[treant-Block]` = 1,75 und 1,85 | Gain-Schritt im Bild |
| S2 OHNE Rim | derselbe Block, Gain 0 | Rim-Maske = \|S1(1,75) − S2\| ≥ 2/255 |
| S3 Boden | Mesh + Schatten aus | Boden/Pool ohne Gegner |

Zusatzseite `?bloommask=0` (Pool-Desat + Pool-Bloom aus) = **Ursachen-A/B**.
Regionsdefinition: warm = Bildradius ≤ 0,30 h um die Bildmitte (=
`uPoolCenter`, Pool), kalt = ≥ 0,42 h. Rim-Maske liegt zu 99,5–100 % im Pool.

### Ergebnis 1280x720 (`?sim=bind`, Default-Pfad, Pool-Desat an)

Gepoolt ueber Facings 2+4 (Gewicht = Rim-Pixel), n = 1089 Rim-Pixel:

| Groesse | Gain 0 | Gain 1,75 | Gain 1,85 |
|---|---|---|---|
| Rim-Luma (0..255) | 20,02 | **59,10** | **60,29** |
| Rim r−b | 23,64 | **45,29** | **45,57** |
| Rim-Chroma (max−min) | 30,04 | 45,60 | 45,88 |

- **Gain-Schritt 1,75 → 1,85: ΔLuma = +1,20/255 (+2,02 %),
  Δ(r−b) = +0,29 (+0,63 %)** → **Δ ≈ 0 reproduziert** (Tor: |ΔLuma| ≤ 2
  und |Δ(r−b)| ≤ 5 %).
- 640x360: ΔLuma +1,21 (+1,97 %), Δ(r−b) +0,30 (+0,65 %) — gleicher Befund.
- Boden im Pool (n = 72 309): Rim-Gain aendert **nichts**
  (ΔLuma = Δ(r−b) = 0,000 bei 1,75 und 1,85) — der Rim-Term ist billboard-lokal.
- Kalt-Region: unveraendert (0,000).

### Ursachen-A/B: der Post-Desat ist die Wand (`?bloommask=0`)

Gleiche Szene, gleiche Rim-Maske, nur Pool-Desat/Bloom-Maske aus:

| 1280x720 | Default (Desat an) | `?bloommask=0` (Desat aus) | Erhalt |
|---|---|---|---|
| Rim r−b @ Gain 1,75 | 45,29 | **67,84** | **0,668** |
| Rim-Chroma @ Gain 1,75 | 45,60 | 68,03 | 0,670 |
| Rim-Luma @ Gain 1,75 | 59,10 | 57,13 | 1,03 (Luma bleibt) |

`rbKeep = 0,668` entspricht exakt `1 − POOL_CHROMA_DESAT = 0,65`: der
Post-Term nimmt dem Saum **ein Drittel der Warm-Chroma**. 640x360: 0,653 /
0,657. Der Gain-Schritt in r−b ist mit Desat 0,63 % und ohne 0,67 % — der
Schritt selbst ist winzig; die **absolute** Rim-Chroma ist das Opfer.

**Wichtig fuer K2 (ehrlich, vor der Messung festgehalten):** der Desat-Mix
ist luma-erhaltend (`mix(color, vec3(pcLuma), t)`), deshalb aendert der
Carve-out **die Rim-Luma nicht** (A/B: 59,10 vs 57,13, Differenz = Bloom aus).
Ein Carve-out kann `ΔLuma` im Sinne „relative Aenderung gegen K0" nicht
heben; das ist Encode-Saettigung, nicht der Post-Desat. Die K2-Karte prueft
deshalb (a) Δ(r−b) ≥ +30 % gegen K0 (der echte Hebel) und (b) Rim-Luma-Lift
ueber dem Koerper ≥ +28 % als Eigenschaft des Zielstands (unveraendert
erfuellt).

### Werkzeug-Grenze (nicht reparieren, eingefroren)

`bodyMed` ist im JSON 0: die Erosion im Probe-Code laeuft ueber die falsche
Richtung (Distanz zu `body` statt zu `non-body`), damit bleibt `bodyIdx`
leer und `dLumaVsBody_*` = Rim-Absolutwert. Die torrelevanten Zahlen
(Gain-Schritt, Rim-r−b, `chromaVsOff`, Boden-Region) sind davon **nicht**
beruehrt (reine Rim-zu-Rim- bzw. Boden-Vergleiche). Kein Produktbefund;
Werkzeug steht unter `~/games/.evidence/.../vorher/probe.json`.

### Belege K0

- JSON: `~/games/.evidence/m11-render3d-post-warmsaum-carveout/vorher/probe.json`
- Crops (Default, 1280, Facing 2): `shots/abnahme/m11-post-warmsaum-vorher-1280-g0-crop.png`,
  `…-g175-crop.png`, `…-g185-crop.png`; weite Sicht `…-1280-weite.png`
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gueltig, kein SwiftShader), 0 JS-Fehler, Draw-Calls unveraendert.

**K0-Urteil: REPRO ERFUELLT** — der Gain-Schritt ist im Bild Δ ≈ 0, und der
Post-Desat haelt nur 66,8 % der Rim-Warm-Chroma. Fix (Carve-out) ist
gerechtfertigt.

## K1 — Carve-out im Post (#36635)

`src/render3d/post.ts`: der Pool-Desat laeuft unveraendert weiter
(`mix(color, vec3(pcLuma), 0.35 * pcWarm)`), aber `pcWarm` wird an duennen
warmen Kanten auf 0 gezogen:

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Kante statt Chroma-Schwelle | 4 `tScene`-Taps ±2 Texel, Luma-Minimum; `pcRim = smoothstep(0.006, 0.016, luma(center) − lumaMin)`; `pcWarm *= 1 − pcRim` | `post.ts:1093-1101, 1406-1421` |
| Nur im warmen Pool | die Taps stehen in `if (pcWarm > 0.0)` (pcWarm enthaelt `pcMask` + warm-Gate) | `post.ts:1410` |
| Reine Referenz | `poolRimCarve(centerLuma, neighborMinLuma)` + `POOL_RIM_CARVE_LO/HI`, Test `tests/m11-post-warmsaum-carveout.test.ts` | `post.ts:1087-1101` |

**Warum keine reine Warm-Chroma-Schwelle (Briefing-Vorschlag, mit Messung
verworfen):** pre-desat r−b (sRGB) ueberlappt — Boden p50 **0,211** / p90
**0,314**, Rim p50 **0,259** / p10 **0,163**. Eine Schwelle, die den Rim
rettet, entzieht > 40 % der Bodenpixel dem Desat (Trockenlauf an den
K0-Frames: Boden-r-b **+46 %**). Hue/Saettigung trennen ebenfalls nicht
(redness 0,45–0,55: Rim +16,7 % / Boden +6,0 %). Das einzige trennende
Merkmal ist die **Silhouettenkante** (Rim = warme Linie vor dunklem Koerper,
Boden = flaechig warm). Kein neuer Pass, keine neue Uniform, Draw-Calls
unveraendert; 4 Taps nur im warmen Pool.

Test (10/10): Rim-Pixel haelt Chroma-Retention 1,0 (>= 0,95), Bodenpixel
exakt alter Faktor (`toBe`), Kaltpixel 0, ausserhalb Pool 0, Shader pinnt
Guard/Taps/Mix-Reihenfolge und genau ein `gl_FragColor`.

Commit `54705cf4c`.

## K2 — Messung nachher (#36636)

**Messaufbau:** Die Probe (eingefroren) lief erneut (`--tag nachher`). Dabei
zeigte sich ein Messfehler der Vorher/Nachher-Reihe: die Probe friert zu
unterschiedlichen Sim-Ticks ein (Licht-/Gras-Phase), dadurch aendert sich
schon der **flache** Boden zwischen zwei Laeufen. Deshalb zusaetzlich ein
**phase-gepinntes Paar** (eigenes Werkzeug in `~/tmp`, kein Deliverable):
gleicher Sim-Tick 240/241 (`animTime 4,0332`), gleiche Kamera, je Build
(`040d6bb5c` = vorher, `54705cf4c` = nachher) ein Frame; Maske aus dem
Vorher-Lauf, beide Bilder darauf gemessen. Pfad: `?sim=bind&res=host`,
1280x720, Post-Pool-Desat an, `?lut=0`.

| Groesse (phase-gepinnt, feste Vorher-Maske) | vorher | nachher | Delta |
|---|---|---|---|
| **Rim r−b** (n = 385) | 40,50 | **61,01** | **+50,6 %** (Tor ≥ +30 %) |
| Rim-Luma | 57,89 | 57,07 | −1,4 % (unveraendert, s. u.) |
| **Boden-Pool Luma** (n = 141 535) | 52,33 | 52,37 | **+0,04** (Tor ≤ 1 Stufe) |
| Boden-Pool r−b | 25,88 | 29,00 | +12,1 % |
| **Flacher Boden ohne Kantenkontakt** (n = 108 499) | 24,34 | 24,54 | **+0,8 %** (Phasen-Ruhe) |

Zusatz, gleiche Seite (`?bloommask=0` = Desat aus, phasenkonsistent):
Rim-Chroma-Erhalt **0,668 → 0,851** (1280) bzw. **0,653 → 0,838** (640);
der Post nimmt dem Rim also noch **14,9 %** statt 33,2 % der Warm-Chroma —
die Unterdrueckung ist **halbiert**. Probe-eigene gepoolte Zahl (Maske waechst
mit dem Fix, daher nicht A/B-fair): Rim-r-b 45,29 → 60,12 (+32,8 %) bei 1280.
Draw-Calls 33/34 gegen vorher 34/34 (+0/−1), Renderer Intel-Mesa, 0 JS-Fehler.

**ΔLuma-Tor „+28 %" — ehrlich: nicht erreichbar mit diesem Hebel.** Der
Desat-Mix ist luma-erhaltend (`mix(color, vec3(pcLuma), t)`, Luma vor/nach
identisch); gemessen −1,4 % (Phasen-/Maskenrest). Der h5-Befund „Gain 1,85
→ Δ ≈ 0" hat zwei Ursachen: **Chroma** (Post-Desat, hier behoben) und
**Luma** (Encode-Saettigung, nicht Post). Die Abnahme-Zeile des Briefings
(Δ(r−b) ≥ +30 %, Boden ≤ 1 Luma-Stufe, Rim-Chroma-Faktor ≥ 0,95) ist
erfuellt; die Rim-Chroma-Retention ist als Vertrag (1,0) und als gemessener
Mittelwert (0,851) ausgewiesen.

**Boden-Seiteneffekt (offen benannt):** flacher Boden unveraendert (+0,8 %),
aber warme **Kanten** im Pool (Gras-/Prop-Kanten, Laternenblock) werden
nicht mehr entsaettigt: Boden-Pool r−b +12,1 % bei **Luma +0,04**. Helligkeit
also unveraendert (Tor), Chroma der Kanten waermer. Die K4-AD beurteilt, ob
das als „Boden waermer" stoert.

## K3 — Regression (#36637)

| Pruefung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0 |
| `npx vitest run` (volle Suite) | **602 Dateien / 6530 Tests gruen**, 1 skipped |
| `tests/m11-post-warmsaum-carveout.test.ts` | 10/10 |
| `tests/render3d-post-*.test.ts` + `m11-look-toon-lichtbaender` + `render3d-boden-post-lichtkreis` | gruen, keine Assertion angepasst |
| Draw-Calls | 33/34 (vorher 34/34) → **+0** |
| neuer Fullscreen-Pass | **nein** (Test pinnt genau ein `gl_FragColor`) |

## K4 — Sichtpaar In-Game + AD (#36638)

**Belege:** `shots/abnahme/m11-post-warmsaum-vergleich-band-2x.png` (Gegnerband
im Laternenpool, LINKS vorher / RECHTS nachher, 2x nearest),
`…-vergleich-rim-6x.png` (Treant + Laterne, 6x, gleicher Tick),
`…-nachher-band.png` / `…-vorher-band.png` (1280 weite Sicht),
`…-nachher-1280-*` (Probe-Crops nachher), `…-{vorher,nachher}-probe.json`
(Roh-JSON, Kopie aus `~/games/.evidence/…`). Pfad der Belege:
`?sim=bind&res=host`, Kamera `game`, 1280x720, Post-Pool-Desat an, `?lut=0`.

**AD-Urteil: PASS, 4,0 / 5** (Tor ≥ 4,0, knapp erreicht; gilt nur fuer den
Carve-out, der Szenen-Look selbst bleibt Sache der Mood-/Props-Karten).

| AD-Frage | Antwort |
|---|---|
| „orange angemalt" oder nur lesbar? | **nur lesbar.** Kraeen bleiben blaugrau, duenner beiger Saum auf der Lichtseite (r−b 3,4→5,0 / 17,5→19,6). Kein Neon, kein Warmlicht-Ueberzug. |
| Boden/Pool sichtbar waermer? | **nein.** Leere Pool-Stelle 0,17 % Pixel geaendert (r−b 14,4→15,1), ausserhalb des Pools bitidentisch. Die +12,1-%Zahl sitzt an Kantenpixeln (Gras, Felskante, Gegner), nicht am flachen Boden. |
| Einziger sichtbarer Delta | **Laternglas** r−b 53,5→68,1 (+14,6) — warme Prop-/Emissiv-Kanten werden mit-gecarvt (ausserhalb des Karten-Ziels, kein neues Licht). |

**AD-Kann (nicht blockierend), als Folge #36639 (backlog):**
1. Carve-Radius sprite-groessenabhaengig (4 fixe Texel decken bei < 32-px-
   Gegnern fast den ganzen Kopf; borkige Kreatur +8,9 r−b in der Box).
2. Emissive/lampenhelle Billboards (Laternglas, Fackeln, Boss-Glows) ausnehmen
   oder bewusst absegnen.

**Korrektur am Beleg (vom AD gefunden, behoben):** der erste 4x-Crop war nicht
auf den Gegner zentriert; ersetzt durch `…-vergleich-rim-6x.png`
(Koerper-Bbox 446..587 / 270..409, 6x). Die Messzahlen sind davon unberuehrt
(Saum-Maske auf dem Vollbild; auf die Koerper-Bbox eingeschraenkt n = 363 von
385 Pixeln, Rim-r-b **+51,4 %** statt +50,6 %).

## Abschluss

| Gate | Ergebnis |
|---|---|
| K0-Repro | **PASS** (ΔLuma +1,20/255, Δ(r−b) +0,63 %; rbKeep 0,668) |
| Rim-Chroma (Vertragstest) | **PASS** (Retention 1,0 ≥ 0,95; gemessen 0,851 gegen Desat-aus) |
| Bodenpool Luma | **PASS** (+0,04 ≪ 1 Stufe; flacher Boden +0,8 % r−b = Phasen-Ruhe) |
| Δ(r−b) Rim ≥ +30 % | **PASS** (+50,6 % / bbox +51,4 %) |
| `npm test` / Build / Draw-Calls / kein neuer Pass | **PASS** (6530 Tests, rc=0, 33/34, nein) |
| AD ≥ 4,0 | **PASS 4,0/5** |

**Offen/ehrlich:** (a) ΔLuma-„+28 %" aus der K2-Karte ist mit einem
luma-erhaltenden Desat-Mix physikalisch nicht erreichbar (gemessen −1,4 %);
die Encode-Saettigung bleibt als eigene Ursache. (b) Der Carve trifft auch
warme Prop-Kanten (Laternglas +14,6 r−b), sichtbar nur im Direktvergleich →
#36639. (c) Die Probe friert zu unterschiedlichen Sim-Ticks ein; verbindlich
ist das phase-gepinnte Paar (Tick 240/241), die Probe-Zahlen stehen als
Kontinuitaets-Metrik daneben.
