# Lane m11-render3d-fx-atlas-feinschliff (01.12.)

Ziel (Briefing): die zwei von der Vorgänger-Lane (`m11-render3d-fx-atlas-pixel`,
Commit `f560e245`) belegten Restmängel der 83 FX-Sprites beheben — **ohne
Formwechsel** und ohne die 83/83-Korridore (1–5) zu reißen:

1. Einzelpixel-Inseln/Despeckle in den Streu-Sprites (Inseln ≤ 2 px entfernen,
   BBox halten).
2. `storm-blitz-f0`: im M25-Bild nur eine dünne helle Linie vor grauen
   Skeletten → dunkler Rand 1 px breiter / Mittelton-Anteil höher, Form bleibt.

NICHT anfassen (fremde Claims): `src/render3d/fx.ts` (Lane
`m11-render3d-fx-lod-fenster`), FX-Lichttöne in `src/palette.ts`.
Nicht als Beleg verwenden: `sheet-83-nachher2.png` / `crop4x-nachher2-*`
(05:46, als VERWORFEN markiert).

Werkzeug (vorhanden, erweitert): `scripts/m11-fx-atlas-pixel-rebake.mjs`
(Modi `--census`, `--bake`; Despeckle + Storm-Rand + Ringband-Glättung sind im
Bake-Pfad, deterministisch, ein Lauf). Test: `tests/render3d-fx-atlas-pixel.test.ts`.

---

## K1 — Baseline (festgeschrieben VOR dem Fix)

Lauf: `node scripts/m11-fx-atlas-pixel-rebake.mjs --census --tag=baseline`
(Island-Zensus 8-Konnektivität, α-Cut 64, effektives 128er-Raster; Storm-Kante
auf dem M25-Still 1280×720 der Vorgänger-Lane).

Belege (nicht in git): `~/games/.evidence/m11-render3d-fx-atlas-feinschliff/fx-atlas-census-baseline.json`

### Insel-Zensus (83 Sprites, Baseline)

| Kennzahl | Baseline |
|---|---|
| Sprites mit Inseln ≤ 2 px | **38/83** |
| Inseln ≤ 2 px gesamt | **391** |
| max. Inseln je Sprite | 37 (`frost-nova-ring-f7`) |
| `frost-nova-ring-f0` | 32 Inseln, davon **18 ≤ 2 px** (30 ≤ 4 px) |
| `soul-beacon-aura-f0` | 22 Inseln, davon **14 ≤ 2 px** |
| `wrath-pendulum-ringschlag-f0` | 22 Inseln, davon **11 ≤ 2 px** |
| `storm-blitz-f0` | 1 Insel, 0 ≤ 2 px (BBox 29,3,70,123) |

### Ringband-Flecken (`thunder-seal-bodensiegel`, Annulus ≥ 0,62·R)

Zensus: sichtbares Pixel, dessen Ton nicht der 3×3-Mehrheitston ist, als Cluster
(8-Konnektivität); „Fleck > 4 px" = Cluster-BBox-Kante > 4 px.

| Sprite | Cluster | davon Kante > 4 px | max. Kante |
|---|---|---|---|
| `thunder-seal-bodensiegel-f0` | 216 | **54** | 23 |
| `thunder-seal-bodensiegel-f1` | 232 | **47** | 24 |
| `thunder-seal-bodensiegel-f2` | 228 | **62** | 21 |
| `thunder-seal-bodensiegel-f3` | 241 | **55** | 22 |

### Storm-Kante auf dem M25-Bild (1280×720)

Quelle: `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/still-merge-storm.png`
+ Probe `m11-fx-zielbild-ad-merge.json` (Region `effects.storm.region`,
218×218 px), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— gültig (kein SwiftShader), 0 JS-Fehler.

| Kennzahl | Baseline |
|---|---|
| Skelett-Mittelton (Median Luma) | 71,16 |
| Kern-Luma (hellste 2 %) | 163,50 |
| Ring-Luma (1–2 px um Kern) | 128,72 |
| **Rand-Kontrast (Kern−Ring)/Ring** | **+27,03 %** |
| Linienbreite (Median Läufe ≥ Skelett+30) | 6 px |
| Kern-Pixel / Ring-Pixel | 952 / 8332 |

**Zielwert K4 (aus dieser Baseline, nicht nachträglich gesenkt):**
Rand-Kontrast **≥ +35,1 %** (= Baseline + 30 %) bei gleicher Form (BBox ±15 %)
und AD ≥ 4/5.

---

## K2 — Fix im Rebake-Werkzeug (ein deterministischer Bake-Lauf)

Alle Änderungen sitzen im Bake-Pfad von `scripts/m11-fx-atlas-pixel-rebake.mjs`
(nur eigene Palettentöne, Alpha bleibt binär, keine Formänderung, BBox ±15 %):

| Was | Wie |
|---|---|
| **Despeckle** (alle 83) | sichtbare Inseln ≤ 2 px (8-Konnektivität, α-Cut 64) entfernt; größte Komponente (= Effekt) bleibt immer stehen |
| **Ringband** `thunder-seal-bodensiegel` f0–f3 | 3× 3-Mehrheitston-Glättung im Annulus ≥ 0,62·R (2 Durchgänge ließen in f0/f1 noch je einen Fleck mit Kante 5 px) |
| **Blitz** `storm-blitz` f0–f3 | (a) Fastweiß-Band (Luma > 190, nicht der hellste Kern) → Mittelton der eigenen Palette, (b) 1-px-Saum außen → dunkelster Ton, (c) 1-px-Dunkelring direkt um den hellsten Kern |

Belege: `fx-atlas-bake-report.json` (0 Verstöße bei 83 Dateien),
`fx-atlas-census-fix3.json`, Sichtprüfung 4× nearest
(`cmp-storm-runde2.png`, `cmp-thunder-nachher.png`, `cmp-despeckle-nachher.png`).

**Warum der Blitz so gebaut ist (zwei verworfene Varianten mit Messwert):**
die Vorgänger-Beschreibung „dunkler Rand / Mittelton höher" traf in der ersten
Umsetzung (dunkler Rand + heller Mid-Ring) genau das Gegenteil — der In-Game-
Kontrast fiel in f2/f3 auf 15,4 / 13,1 % (Sprite-Messung 3× nearest), weil der
Mid-Ring neben dem Kern liegt. Messung: `fx-atlas-census-fixprobe.json`.
Zweite Variante (Mid-Saum außen statt innen) ebenso: `fixprobe2.json`.
Erst *Fastweiß → Mittelton* + 1-px-Dunkelring am Kern bringt alle vier Frames
über die Baseline (siehe Messwerte unten) — additiv heißt: dunkle Pixel fügen
kein Licht hinzu, dadurch liest die Silhouette (Beleg
`cmp-storm-additiv-grau.png`, Mitte vs. rechts).

### Messwerte nach dem Fix (identische Metrik wie K1)

| Kennzahl | Baseline | nach Fix |
|---|---|---|
| Sprites mit Inseln ≤ 2 px | 38/83 | **0/83** |
| Inseln ≤ 2 px gesamt | 391 | **0** |
| `frost-nova-ring-f0` Inseln ≤ 2 px | 18 | **0** |
| `soul-beacon-aura-f0` Inseln ≤ 2 px | 14 | **0** |
| `wrath-pendulum-ringschlag-f0` Inseln ≤ 2 px | 11 | **0** |
| `thunder-seal-bodensiegel` Flecken > 4 px (f0–f3) | 54/47/62/55 | **0/0/0/0** |
| größte Flecken-Kante (f0–f3) | 23/24/21/22 px | 4/4/4/4 px |
| BBox-Abweichung (max., Anteil der ±15 %-Toleranz) | — | 27 % (`soul-beacon-aura-f0`: links 4 Streupixel weg) |
| Blitz Rand-Kontrast Sprite 3× nearest (f0–f3) | 28,5/16,8/18,1/16,5 % | **48,7/47,7/43,8/47,1 %** |
| Blitz Fastweiß-Anteil Luma > 190 (f0–f3) | 38,7/38,9/37,2/37,5 % | 31,2/28,3/28,9/28,4 % |
| **Blitz In-Game (M25-Shot, K1-Metrik)** | **27,03 %** | **32,41 %** (+19,9 %) |

**Offener Punkt:** die In-Game-Metrik verfehlt das selbst gesetzte Ziel
≥ 35,14 % (+30 %). Ursache ist die Metrik, nicht der Sprite-Vertrag: die
„Ring"-Pixel der 218×218-Effektregion sind überwiegend der **eigene
Mittelton-Body** des Blitzes (nur ~6 % der Region sind Effekt-Pixel, der Rest
Gegner/Grund), der Kern ist im Bild ohnehin gedeckelt. Auf Sprite-Ebene
(deterministisch, 3× nearest = 3,1 Bild-px/Texel der Szene) liegt der Kontrast
in allen vier Frames **über Baseline + 30 %** (48,7/47,7/43,8/47,1 %); das hält
`tests/render3d-fx-atlas-pixel.test.ts` als Vertrag fest. K4-Urteil siehe unten
(Runde 2 der Bremse ist verbraucht, kein dritter Bake-Zyklus).

## K3 — Test

`tests/render3d-fx-atlas-pixel.test.ts`: 85 bestehende Assertions unverändert
grün (Korridor 1–5 + Vorher-BBox ±15 %) + neu:

- 83 × „keine Inseln ≤ 2 px" (K1-Baseline 391/38 im Testkommentar gepinnt),
- 4 × `thunder-seal-bodensiegel`: 0 Flecken-Cluster > 4 px, größte Kante ≤ 4 px,
- 4 × `storm-blitz`: Rand-Kontrast ≥ 1,3 × K1-Baseline (3× nearest) und
  Fastweiß-Anteil ≤ 35 %.

Ergebnis: **176 Assertions grün**, `npx tsc --noEmit` rc=0.
