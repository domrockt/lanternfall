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
| K2 #20816 Dichte/Größe | — | WISP_COUNT 60→150, Near-Spacing 1.5→1.0, Kante 0.8→1.0·scale, Senken 0.1→0.22, Pilz-Anker (detail_mushlight), alter 30–60-Pin → 100–200 (begründet, requests.md) |
| K3 #20817 Farb-/Helligkeits-Stufen | — | — |
| K4 #20818 Test/Doku/Abnahme | — | — |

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
