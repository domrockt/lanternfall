# Lane m11-render3d-tuerkis-dichte

Fix-Job zum belegten Gate-FAIL `corridor-3-12` (Vorgänger-Lane m11-render3d-tuerkis-irrlichter,
Merge 6047347f: türkis 0 % → 0,71 %, Korridor 3–12 % offen). Ziel: türkis-Anteil ≥ 3 % im
Korridor 3–12 %, Near-White-Chaos-worst < 4 %. Umfang NUR Dichte/Größe/Farbe der Irrlichter
im Details-Layer (`src/render3d/details.ts`) — türkis Punktlichter (`lights.ts`) sind bewusst
NICHT Teil dieser Lane (wartender Claim, Folge-Karte m11-render3d-pilz-punktlicht).

## Gepinnte Mess-Definition (Vorgänger-Lane K1, unverändert)

- türkis-Pixel = HSV-Hue **165–200°**, Sättigung ≥ 0.25, Value ≥ 50; Anteil Bildfläche in %.
- ZIELBILD-Referenz: **8,39 %**.
- Near-White-Pixel = **min(R, G, B) ≥ 200**; Chaos-worst-Grenze **< 4 %** (über alle Frames).
- Renderer-String-Pflicht: **Mesa Intel(R) Graphics (RPL-S)** (kein SwiftShader).

## Probe

`node scripts/m11-tuerkis-dichte-probe.mjs --label before|after [--gate] [--shots dir]`
(ohne flock — keine FPS-Messung). Frames: game (Zusatz-Blick) → **ground (PRIMÄRER
deterministischer Mess-Frame, Gate)** → overview. Belege:
`~/games/.evidence/m11-render3d-tuerkis-dichte/tuerkis-dichte-{before,after}.json`.

## K1 — Vorher-Messung (#20815)

**Baseline (Ist, gemessen 2026-11-29, Probe `--label before`, Renderer RPL-S, 0 JS-Fehler):**

| Frame | türkis-Anteil | Near-White | Türkis-Mean |
|---|---|---|---|
| game | 0,00 % (9 px) | 2,08 % | `#2f3f40` |
| **ground (Gate-Frame)** | **1,56 %** (14346 px) | 2,29 % | `#31504d` |
| overview | 28,27 % | 2,32 % | `#1f3737` |

- Near-White-Chaos-worst: **2,32 %** < 4 % ✓ (noch keine Gefahr).
- Abweichung zum 0,71-%-Beleg des Vorgänger-Merges: der Weltstand hat sich seit
  6047347f durch parallele Lanes verschoben (u. a. boden-licht/water) — die
  current-Worktree-Baseline ist verbindlich für diese Lane: **ground 1,56 %**.
- overview 28,27 % über Korridor — Gate bleibt bewusst auf dem ground-Frame
  (welt-fest, ZIELBILD-Familie, Vorgänger-Konvention); overview ist Zusatz-Blick.
- Akzeptanzgrenze VOR der Messung festgelegt (Briefing): ground-Korridor 3–12 %,
  Near-White-worst < 4 %. Höchstens eine Wiederholung, dann verbindlich auswerten.

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 #20815 Vorher-Messung | `f5af28cb` | Probe + Baseline ground 1,56 % |
| K2 #20816 Dichte/Größe | `100ebd40` | WISP_COUNT 60→150, Near-Spacing 1.5→1.0, Kante 0.8→1.0·scale, Senken 0.1→0.22, Pilz-Anker (detail_mushlight), alter 30–60-Pin → 100–200 (begründet, requests.md) |
| K3 #20817 Farb-/Helligkeits-Stufen | `fda66f94` | Kern (c.a ≥ 0.75) flächig hell (AN-Stufe, keine Puls-Dimnung), Dither-Hash nur im Übergangsband c.a ∈ [0.50; 0.75), äußerer Halo additiv weich |
| K4 #20818 Test/Doku/Abnahme | (dieser Commit) | tests/render3d-tuerkis-dichte.test.ts (12 Pins) + Abnahme-Shots + `.lane-done` |

## K4 — Abnahme (#20818)

**Finale Gate-Messung** (`--label after --gate`, Renderer **Mesa Intel(R) Graphics (RPL-S)**,
0 JS-Fehler, Beleg `~/games/.evidence/m11-render3d-tuerkis-dichte/tuerkis-dichte-after.json`):

| Frame | Vorher (K1) | Nachher (K4) | Zielband |
|---|---|---|---|
| game | 0,00 % | 3,84 %¹ | Zusatz-Blick |
| **ground (Gate-Frame)** | **1,56 %** | **3,84 %** ✓ | **Korridor 3–12 % PASS** |
| overview | 28,27 % | 28,49 % | Zusatz-Blick |
| Near-White-Chaos-worst | 2,32 % | **2,40 %** ✓ | < 4 % PASS |

¹ game-Frame (Sim-Kamera am wandernden Spieler) trifft die welt-festen Cluster nicht —
bekannter Befund der Vorgänger-Lane; gelöst erst durch die dynamischen Punktlichter
(Folge-Karte m11-render3d-pilz-punktlicht).

**Abnahme-Shots (git):** `shots/abnahme/m11-tuerkis-dichte-after-{ground,overview,game}.png`
(ground = Nahaufnahme/Gate-Frame, overview = Übersicht; Kopien + JSON unter
`~/games/.evidence/m11-render3d-tuerkis-dichte/`).

**Tests:** tests/render3d-tuerkis-dichte.test.ts — 12 Pins (Dichte-Korridor 100–200 +
WISP_COUNT 150 exakt, strukturelle Wasser-Pool-Garantie 105, ≥ 65 % Wasser-Cluster,
Pilz-Anker, Determinismus/Spacing/Kantenfaktor, WISP_FRAG-Source-Pins Kern/Band/Dither,
wispDither-Eigenschaften, Near-White-Sicherheit ≤ 7 Kern-Überlagerungen, Hue-Familie,
gepinnter Band-Check gegen das Probe-JSON inkl. Renderer-String-Pflicht).
render3d-tuerkis-akzente.test.ts 9/9 grün (2 Pins an die neue Spezifikation angehoben —
Begründung oben + requests.md), `npx tsc --noEmit` rc=0, `npm run build` rc=0,
`npm test` 369 Files / 3896 Tests grün.

**Kontrolleure (K4):**
- **art-director: PASS, Note 4,0** (Kriterium „Element im Standbild als Irrlicht erkennbar“
  im Gate-Frame erfüllt; Palette/Hue 5/5, Kern-vs-Halo 4, Platzierung 4, Pixel-Disziplin 4).
  Nicht-blockierende Nachbesser-Empfehlungen vor M11-gate: (1) Halo-Dither-Band auf
  1–2 px Übergang verengen (aktuell ~⅓ Halo-Radius als Flächendither), (2) Spieler-Sicht —
  in after-game.png kein Irrlicht sichtbar; schon abgedeckt durch die dokumentierte
  Folge-Karte m11-render3d-pilz-punktlicht (dynamische Punktlichter am Spieler).
- **reviewer:** siehe Karten-Notiz im Board.

## K2 — Nachher-Messung (#20816)

Probe `--label k2 --gate`, Renderer RPL-S, 0 JS-Fehler, **Gate PASS**:

| Frame | türkis-Anteil (vorher) | türkis-Anteil (nachher) | Near-White |
|---|---|---|---|
| game | 0,00 % | 0,00 %¹ | 2,16 % |
| **ground (Gate-Frame)** | **1,56 %** | **4,47 %** ✓ (Korridor 3–12 %) | 2,39 % |
| overview | 28,27 % | 28,50 % | 2,40 % |

¹ game-Frame (Sim-Kamera am wandernden Spieler) trifft die welt-festen Cluster
nicht — bekannter Befund der Vorgänger-Lane (Offen Punkt 3); gelöst erst durch
die dynamischen Punktlichter (Folge-Karte m11-render3d-pilz-punktlicht).

- Near-White-Chaos-worst: **2,40 %** < 4 % ✓ — Dichte/Größe allein erzeugen kein Ausbrennen.
- Hebel begründet statt Hand-Loop: Zielkorridor vor der Messung fix (3–12 %), EINE
  Verifikationsmessung, kein weiteres Drehen (Mess-Regel Argus).

## K3 — Nachher-Messung (#20817)

**1. Verifikation: Gate FAIL** — ground **2,35 %** < 3 %. Ursache quantifiziert: das
ganzflächige Kanten-Dither killte genau die dimmen Halo-Pixel, die den türkis-Anteil
tragen (gepinnte Zählschwelle: Pixel zählen erst ab `sqrt(a)·vGlow ≥ 0,47` ⇒
a ≥ ~0,22 bei vollem Puls; Keep-Wahrscheinlichkeit = a ⇒ erwarteter Verlust ~50 %).

**Korrektur (letzte Iteration, begründet statt Hand-Loop):** Dither nur noch im
Übergangsband `c.a ∈ [0.50; 0.75)` (unterm Band liegt die Zählschwelle — dort bleibt
der additive Halo weich), Kern unverändert flächig hell. Beide Bandgrenzen sind aus
der Zählschwelle abgeleitet (0.75 = Kern, 0.50 = Mitte des gezählten Bereichs), nicht
gedrehte Stellräder.

**2. Verifikation: Gate PASS** (`--label k3 --gate`, Renderer RPL-S, 0 JS-Fehler):

| Frame | K2 | K3 (nach Fix) | Near-White |
|---|---|---|---|
| game | 0,00 % | 3,71 %¹ | 2,16 % |
| **ground (Gate-Frame)** | 4,47 % | **3,71 %** ✓ (Korridor 3–12 %) | 2,39 % |
| overview | 28,50 % | 28,49 % | 2,40 % |

¹ siehe K2-Fußnote (game-Frame trifft die welt-festen Cluster nicht).
- Near-White-Chaos-worst: **2,40 %** < 4 % ✓ — hellere Kerne (minRGB = 25 bei
  `WISP_TINT_ON`, R-Kanal) erzeugen kein Ausbrennen, auch bei Additiv-Überlagerung.
- K2→K3-Abgabe 4,47 % → 3,71 %: das Übergangsband dithert bewusst einen Teil der
  Halo-Fläche weg (Stufen statt Gradient) und bleibt dennoch sicher über der 3-%-Grenze.
