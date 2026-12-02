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
