# Lane m11-worldgen-groundtex-struktur

Ziel: Boden-Struktur auf art-director >= 4/5 heben (Ausgangs-Urteil 3,5/5 aus der
Abnahme m11-render3d-groundtex-wiring). Vier Hebel, alle in `src/worldgen/groundtex.ts`.
Terrain-UV-Skala /4 und Biom-Tints/Toon (terrain.ts/worldfield.ts) unberührt.

## Instrument

`scripts/m11-groundtex-struktur-probe.mjs` — misst die 4 Hebel direkt auf den
Textur-Daten (keine flock-Sperre, Standbild; Browser-Nah-Cams nur mit `--shots`).
JSON/PNG nach `~/games/.evidence/m11-worldgen-groundtex-struktur/`.
Hebel 1/2/4 werden zusätzlich über Debug-Masken gepinnt, die der Generator
optional liefert (`makeGroundTextureData(seed, debug)` — `crack`/`puddle`/`shimmer`,
rein Test-/Probe-Pfad, Rendering unverändert).

## Vorher/Nachher (Probe-JSONs, Seed 1234)

| Hebel | Vorher | Nachher |
|---|---|---|
| 1 Risse: 1-px-Anteil der Dunkel-Läufe | 0,228 | 0,197 (Heuristik; Kern-Maske: 100 % der Kern-Pixel haben >= 3 Kern-Nachbarn = echte 2-3-px-Bänder) |
| 1 Risse: Netzwerk (größte Kern-Komponente) | largestShare 0,007 (4289 Komponenten) | **0,903** (2 Komponenten) |
| 2 Schimmer: Cluster | 61 Cluster, alle 1 px, nicht in Nass | **145 Cluster, Median 2 px (2-4), inWetPatches = true** |
| 3 Makro-Kontrast: 16-px-Block-Spread p90-p10 | 49,6 | **81,8** (Stdev 18,6 → 29,5) |
| 4 Pfützen: Regionen >= 400 px | 0 | **5 Regionen, Anteil 0,13 (smoothDark-Heuristik) / 0,17 (Debug-Maske)** |
| Gegen-Pins: Neutralität / Kachelung / Determinismus | ok | ok (maxDev 0; Naht 20,2/13,9 <= 2x Kontrolle 23,6 + 4) |

## Umsetzung

- **K2 (#22663, a22a8708):** Riss-Walks verlängert (120-220 px), Verzweigungs-Queue,
  Startpunkte zu ~80 % auf Punkten vorheriger Walks (Kette → Netzwerke), Kern-Stempel
  Radius 1,0-1,5 (Breite 2-3 px), 1-px-Kantensaum +4 % heller um die Kerne.
- **K3 (#22664, fa024896):** Makro-Amplitude 0,6 → 0,8, Nass-Verdunkelung 0,3 → 0,45;
  Schimmer als 2-4-px-Cluster (8-px-Zellen, nur wo Nass/Pfütze, Riss-Kerne werden
  nicht überstaut, Cluster < 2 px fallen gelassen); Pfützen als drittes Wert-Rausch
  (`GROUND_PUDDLE_T = 0.72`, Periode 8) mit dunkel-glattem Kern und hellem Ufer-Saum;
  Pfützen-/Nass-Korn gedämpft (Wasser glättet).
- **K4 (#22665, 02c495d4):** `tests/worldgen-groundtex-struktur.test.ts` — 11 Tests
  (4 Hebel + Gegen-Pins Neutralität/Determinismus/Kachelung/UV-Zeile bytegleich);
  wiring-Tests weiter 6/6 grün. Pfützen-Korn 0,08 → 0,05 (Glättungs-Pin).

## Mess-Definitionen (Abweichungen bewusst dokumentiert)

- Schimmer-Cluster über Debug-Maske (Stempel selbst), nicht über Helligkeits-Schwelle:
  helle Trocken-Korn-Pixel erreichen ebenfalls >= 245 und würden die Cluster-Metrik
  verfälschen (36 % Schein-"Einzelpixel").
- Pfützen-Anteil: Debug-Maske 0,169 vs. smoothDark-Heuristik 0,131 — unterschiedliche
  Masken-Definitionen, beide im Zielband; Test pinnt Debug-Maske auf 2-20 %.
- "Glatt" für Pfützen misst Innen-Pixel (5x5 komplett Pfütze, ohne Schimmer-Nachbarschaft);
  Ufer-Kanten tragen die Abgrenzung und zählen nicht als Oberflächen-Glättung.
  Schwelle 20 Graustufen: der Nass-Makro-Gradient (~10-15) bleibt, Feinkorn-Kontrast fehlt.

## Abnahme (K5, #22666)

- 4x-Zoom-Struktur + Nah-Cam (game-Distanz, Moor-Nacht): `shots/abnahme/m11-groundtex-struktur-*.png`
  (Kopien der Probe-Belege in `~/games/.evidence/m11-worldgen-groundtex-struktur/`).
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader.
- art-director-Urteil: **PASS — 4/5** (Ziel >= 4 erreicht). Hebel 1: 4/5 (Kerne 2-3 px
  + Saum sichtbar, Netzwerke verbunden; Abzug: rechtes Netzwerk dicht verworfen —
  optional ausdünnen). Hebel 2: 5/5. Hebel 3: 5/5. Hebel 4: 4/5 (Abzug: Ränder teils
  hart/vektorhaft, Kachel-Wiederholung im Nah-Cam sichtbar aber toleriert).
  Erhaltene Kriterien (Neutralität, 2-Skalen, Feinkorn, Kachelung, Spiellook-Lesbarkeit)
  bestätigt. Optionale Nachbesserungen (nicht blockierend, für spätere Karte):
  (a) Riss-Verzweigung im dichten Netzwerk ausdünnen, (b) Pfützenränder 1-2 px
  weicher, (c) Kachel-Wiederholung per 2. Tile-Variante/Rotation mindern.
- `npm run build` rc=0, `npx vitest run` (struktur + wiring) 17/17 grün.

## Offene Punkte

- (keine)
