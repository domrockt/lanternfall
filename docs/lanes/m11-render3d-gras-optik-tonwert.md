# Lane m11-render3d-gras-optik-tonwert

**Auftrag:** Die Gras-Ebene (seit 00:51Z im Default-Pfad, `src/render3d/grass.ts`)
vom art-director-Urteil **3,5/5 (Untergrenze)** hochziehen. Befund der Vorgaenger-Lane
(`docs/lanes/m11-render3d-grasebene-einbau.md`, offener Punkt 3 / Karte #34792):
das Gras liest als **flaechiger gruener Teppich**, ist zwei Stufen zu hell/kuehl und
wird im Laternenpool nicht warm. Hebel ausschliesslich in `grass.ts` (Tonwert-/
Varianten-Streuung + Lichtantwort der Instanzen); `post.ts` und Kontur/Bloom
ausdruecklich **nicht** angefasst.

**Karten:** #34917 K0 · #34918 K1 · #34919 K2 · #34920 K3 · #34921 K4.
**Werkzeug:** `scripts/m11-gras-optik-probe.mjs` (nach 6 Edits vom Supervisor
eingefroren, laeuft unveraendert weiter). 640×360, echter Default-Pfad
(`?sim=bind`, Gras aus `main.ts`), Spiel-Kamera, Anker-Pose; pro Lauf PNG +
3×-Nearest-Crop der Graszone (320×180 @ +160+95 → 960×540). Metriken:
`green_pct/edge_pct/value_steps/luma_mean` (Vollbild + Crop, `lookmetrics.py`),
Laternen-Gradient (gruene Pixel 60–150 px vs ≥ 240 px um den warmen Pool),
Draw-Calls/Tris (`renderer.info`, 60-Frame-Mittel). Keine FPS-Messung → ohne flock.

---

## K0 — Baseline (#34917, Commit d4d036edd)

3 unabhaengige Laeufe (eigener Seiten-Load), Mesa Intel (RPL-S), 0 JS-Fehler,
`grass-mesh visible, count 3752`.

| Lauf | green_pct | edge_pct | luma_mean | value_steps | Crop green | Crop edge | Crop steps | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 11,6 | 8,0 | 55,6 | 7 | 10,2 | 4,0 | 8 | 35,1 | 699 327 |
| base-r2 | 11,6 | 7,9 | 55,5 | 7 | 10,0 | 3,9 | 8 | 35,0 | 699 514 |
| base-r3 | 11,7 | 8,0 | 55,5 | 6 | 10,1 | 3,9 | 8 | 35,0 | 699 545 |

Crop-Tonwert-Spreizung: p10/p50/p90 = **24/58/101**, std 29,2–29,7,
Anteil dunkler Gras-Pixel (luma < 40) **25,2 %**. Laternen-Diff (Luma
Laternenzone − Aussenrand) **7,1 / 7,4 / 7,6**.

**Reproduktion des Vorgaengers:** bei 1280×720 (gleiche Pose, `--vw 1280 --vh 720`)
green **12,2** / edge **7,6** / luma **55,9** / steps **7** — deckt die Vorgaenger-Werte
(12,0–12,3 / 7,2 / 55,9 / 6–7). Bei 640×360 liegt green 0,4–0,6 pp tiefer
(11,6–11,7) und edge 0,7–0,8 pp hoeher; Ursache ist der native Renderpfad, nicht
die Szene. Beides ist als Baseline dokumentiert, Messkriterium der Folgekarten ist
der 640×360-Lauf.

**Befund zum K2-Tor:** die Luma-Differenz Laterne/Aussen war **schon vor dem Fix
7,1–7,6** (Gate ≥ 6). Das Gate war also vorbestanden; K2 musste deutlich mehr
liefern (Ziel: ≥ 10) und zusaetzlich den warmen Farbton.

---

## K1 — Tonwert-Streuung (#34918, Commit 9191c7302)

`grass.ts`:
- neues Instanz-Attribut `aTone` (0..1) aus `grassToneAt(x,z,seed)` — Hash der
  Weltzelle (1/8 m), kein `Math.random`; Multiplikator `grassToneScale` = 0,85–1,18.
- **fuenfte, dunklere Tonstufe**: Halm-Fuss `k < 0,14` → `uRamp[0] × 0,68`
  (`GRASS_FOOT_DARK`); Rampen-Baender von 0,18/0,45/0,80 auf 0,14/0,36/0,56/0,83
  geschoben (nur die obersten 17 % bleiben `marshLight`) — die AD-Kritik
  „zwei Stufen zu hell" wird an der Rampe selbst adressiert.
- Shader-Konstanten werden per Template aus den TS-Konstanten erzeugt (SSOT).

| Lauf | green_pct | edge_pct | luma | steps | Crop steps | Crop p10/p50/p90 | std | dark |
|---|---|---|---|---|---|---|---|---|
| base (vorher) | 11,6–11,7 | 7,9–8,0 | 55,5 | 6–7 | 8 | 24/58/101 | 29,2–29,7 | 25,2 % |
| k1-r1 | 10,5 | 8,2 | 55,0 | 6 | 8 | 20/59/104 | 30,5 | 27,8 % |
| k1-r2 | 10,8 | 8,2 | 55,0 | 6 | 8 | 20/59/104 | 31,0 | 28,2 % |

**Gate:** `value_steps` im Crop **8 ≥ 5** ✅, `green_pct` **10,5–10,8 ≥ 10** ✅,
Draw-Calls 35, Tris +0,05 %.

**Ehrliche Einordnung:** `value_steps`/std sind bei 640×360 schon in der Baseline
gesaettigt (8 / ~29) — der Kennwert bewegt sich kaum. Der belegbare Effekt ist die
**dunklere Fuss-Stufe + breitere Spreizung** (dark-Anteil 25,2 → 28 %, p10 24 → 20)
und das Sichtbild im Crop; die AD-Note ist der eigentliche Massstab. Der erste
Versuch (TONE_MIN 0,80 / FOOT 0,62 / Baender 0,16/0,38/0,58/0,84) drueckte green
auf 9,2–10,1 → nach einer Messung auf 0,85/0,68/0,14/0,36/0,56/0,83 korrigiert
(green 10,5–10,8). Keine weiteren Tonwert-Zyklen (Supervisor-Steer).

---

## K2 — Lichtantwort der Laterne (#34919, Commit 8ec960582)

Nur Fragment-Shader (kein Draw-Call, kein zweites Material):
- Ring-Grenzen von 0,05/0,20/0,42 auf **0,03/0,12/0,30** (`GRASS_LANTERN_BANDS`) —
  vorher traf nur der innerste Bodenring, das Gras blieb kuehl.
- Helligkeit innen `mix(1,0 → 2,1)` statt 1,6; Farbton aussen
  **kuehl/dunkler (0,86/0,94/1,05)**, innen **warm/heller (1,22/1,02/0,74)**.
- Numerischer Zwilling `grassLanternZone/LightFactor/Tint` im TS + Test pinnt das
  Vorzeichen; der Shader interpoliert dieselben Konstanten.

| Lauf | Luma innen | Luma aussen | **Diff** | Crop p50/p90 |
|---|---|---|---|---|
| base | 61,0–61,4 | 53,7–53,9 | 7,1–7,6 | 58/101 |
| k2-r1 | 64,0 | 51,9 | **12,1** | 67/124 |
| k2-r2 | 64,6 | 52,0 | **12,6** | 68/124 |

**Gate:** Luma-Differenz **12,1–12,6 ≥ 6** ✅ (Vorgaenger 7,1–7,6). green
10,4–10,5 %, calls 35, Tris −0,05 %.

**Zweite Quelle fuer „warm innen / kuehl aussen"** (RGB-Mittel, gruene Pixel,
base-r1 → k3-r1): Rot-Blau-Abstand innen 13,7 → **14,4**, aussen 6,4 → **0,4** —
die Trennung warm/kuehl waechst von 7,3 auf **14,0**.

---

## K3 — Wind/Hoehe je Cluster (#34920, Commit 9c34aac59)

- neues Attribut `aSway` (0..1) aus `grassSwayAt`; Vertex skaliert die
  Sway-Amplitude mit 0,55–1,45 (`GRASS_SWAY_MIN/MAX`).
- Halmhoehe je Cluster: `grassHeightAt` (Zelle 1/2 m) → Faktor 0,90–1,10 auf
  `scaleY` (deterministisch, Teil der Instanz-Matrix).
- Keine neuen Instanzen/Geometrie — nur Attribute.

| Lauf | green_pct | edge_pct | Luma-Diff | Calls | Tris |
|---|---|---|---|---|---|
| base | 11,6–11,7 | 7,9–8,0 | 7,1–7,6 | 35,0 | 699 327–699 545 |
| k3-r1 | 10,5 | 7,5 | 12,6 | 35,1 | 699 110 |
| k3-r2 | 10,6 | 7,6 | 12,2 | 35,1 | 699 358 |

**Gate:** Draw-Calls **35,1 (base 35,0; +0 im Rahmen der 60-Frame-Mittel-Rundung)**,
Tris **−0,03 … +0,0 % (Toleranz +2 %)** ✅, Instanzen 3752 unveraendert.

---

## K4 — Test + Abnahme (#34921)

**Test** `tests/m11-gras-optik-tonwert.test.ts` (10 Tests, gruen): Determinismus
(zwei Bauten → identische `instanceMatrix` + `aTone`/`aSway`/`aVariant`; erneutes
`update()` identisch; Seed-Wechsel aendert die Streuung), Streuungs-Grenzen
(Ton/Sway/Hoehe in ihren Grenzen, std > 0,2, beide Enden belegt, Hoehen-Spreizung
> 30 % bei quadratischer XZ-Skalierung), Laternen-Gradient-Vorzeichen (Zone
monoton fallend, am Radius 0; Licht innen > aussen; Rot innen > Blau, Blau aussen
> Rot) und Shader-/Zwilling-Kopplung ueber die exportierten Konstanten.

**fpsMin 640×360** (`scripts/m11-grasebene-einbau-perf.mjs`, unter
`flock /home/ai/games/.lf-perf.lock`, Mesa Intel RPL-S, 0 JS-Fehler):

| Fenster | fpsMin | fpsAvg | Calls | Tris |
|---|---|---|---|---|
| Gras AN (1) | **60,0** | 60,2 | 35,8 | 699 561 |
| Gras AUS | 59,0 | 59,9 | 38,7 | 676 353 |
| Gras AN (2) | **59,0** | 59,9 | 36,5 | 698 289 |

**Tor fpsMin ≥ 58:** PASS (59–60).

**3 Azimut-Crops** (`--poses 3`, gleiche Spiel-Kamera, Anker + 2,6 m x/+2,6 m z):
green 9,9 / 10,8 / 12,2 %, edge 7,0 / 6,4 / 6,5 %, value_steps 6 / 5 / 7,
Laternen-Diff 13,3 / 10,1 / 6,1.

**Abnahmetabelle:**

| Tor | Soll | Ist | Urteil |
|---|---|---|---|
| green_pct | 10–14 %, nicht unter K0 (11,6) | 10,5–10,8 (K1–K3), Azimut 9,9/10,8/12,2 | **TEIL-PASS** — Korridor 10–14 in 5 von 6 Laeufen, aber unter K0 und ein Lauf 9,9 |
| edge_pct | ≥ 5,5 % | 6,4–8,2 % | **PASS** |
| value_steps | ≥ 5 | Crop 7–8 | **PASS** (Befund: Kennwert bei 640 gesaettigt, s. K1) |
| Luma-Gradient Laterne/Aussen | ≥ 6 | 12,1–12,6 (base 7,1–7,6) | **PASS** |
| Draw-Calls | K0 ± 0 | 35,1 vs 35,0 | **PASS** |
| Tris | +≤ 2 % | −0,03 … +0,0 % | **PASS** |
| fpsMin 640×360 | ≥ 58 | 59–60 | **PASS** |
| JS-Fehler | 0 | 0 (alle Laeufe) | **PASS** |
| build / tsc / Tests | gruen | build rc=0, tsc rc=0, 6227/6228 (1 skipped) | **PASS** |
| Pixel-Diff ausserhalb Graszone | ≤ 0,5 % | **nicht messbar** (s. u.) | Ersatzbeleg |
| art-director 3 Azimut-Crops | ≥ 3,8/5 | **3,7/5 — Teil-PASS (Gate verfehlt)** | **Teil-PASS**, s. AD-Abschnitt |

---

## AD-Abnahme (art-director, R1, 3 Azimut-Crops)

**Gesamt 3,7/5 — Teil-PASS, Gate 3,8 verfehlt.** (Wie im Briefing vorgesehen bei
3,5–3,7 ehrlich als Teil-PASS dokumentiert, nicht schoengerechnet.) Geprueft wurden
die drei 3×-Crops + Zusatzzoom, VORHER-Crop, gestapelter Vergleich, voller Frame,
ZIELBILD und Lookdev-`stage6` (Skill `scene-review-vs-target`).

| Crop | Note | Kern |
|---|---|---|
| p0 Anker | 3,7 | Horste lesen erstmals als Gras (dunkler Fuss, 4 Werte, spitze Silhouette); hellste Horste am Poolrand bleiben Limette |
| p1 Flaechenblick | 3,6 | gleich grosse, gleichmaessig gesetzte Horste = Punktmuster; warme Antwort am schwaechsten (nur ueber Luma) |
| p2 Top-Down | 3,7 | bester Azimut: Horste links vom Helden oliv/warm; Laternen-Diff hier nur 6,1 |

**Von 3,5 auf 3,7:** der „flache Teppich" ist auf Cluster-Ebene behoben (dunkler
Fuss), die zwei Farb-Klagen („zu hell/kuehl", „Pool nicht warm") nur halb —
die Laterne wirkt als Helligkeit, nicht als warme Farbe.

**Verworfener Zwischenversuch (dokumentiert, nicht schoengerechnet):** AD-Hebel
„Gain 2,1 → 1,4–1,5 + Amber-Tint aufs obere Band" wurde gebaut und gemessen:
`GRASS_LANTERN_GAIN 1,5`, Amber-Mix 0,35 auf `k > 0,45`. Ergebnis (Probe k2b-r1):
Crop-green **6,7 %** (Amber-Tips fallen aus der Gruen-Klassifikation), Laternen-
Luma-Diff **1,9** — **beide Abnahmetore gerissen**. Der Versuch wurde revertiert
(Code = K3-Stand); Belege: `~/games/.evidence/m11-render3d-gras-optik-tonwert/
m11-gras-optik-k2b-summary.json`. Lehre: warmer Farbton an der Spitze und die
Tore `green_pct ≥ 10` (absolute Gruenschwelle) + `Luma-Diff ≥ 6` beissen sich;
der naechste Versuch muss den Warmton messbar machen, ohne die Gruen-Maske zu
verlassen (z. B. nur Grundton-Hue Richtung 28/29, Spitzen unveraendert).

**Resthebel (AD, als Folgekarte #34922 in backlog):**
1. Warmton statt Helligkeit (Gain runter, Hue der Spitze Richtung `PAL[19]/[20]`)
   — mit R/B-Quotient auf beleuchtetem Gras gemessen, nicht Luma.
2. Wiederhol-Muster: 8/m², clump 4–16 → Punktmuster; grobe 4–8-m-Dichtemaske
   (0,4–1,0) + 2–3 Silhouetten-Archetypen.
3. Fussform: `GRASS_FOOT_DARK 0,68` bei `k < 0,14` ergibt im 9×-Zoom flache dunkle
   Balken (p1 Mitte) — Fuss nach unten 1 px breiter, keine horizontale Abschlussreihe.
4. Laternen-Metrik sampelt Gras 60–150 px (eher Aussenband) und misst nur Luma,
   nicht den Farbton (auch fuer p2: Diff 6,1).
5. Sway (0,55–1,45) ist nur per Code/Test belegt, kein Frame-Beleg (GIF fehlt).

**Pixel-Diff ausserhalb der Graszone — Befund:** Cross-Run nicht attribuierbar.
Zwei Laeufe desselben Builds unterscheiden sich durch die laufende Sim bereits um
~47 % der Pixel (Gegner/FX-Positionen), die Vollbild-Luma bleibt aber praktisch
gleich (52,3 vs 52,5) — es gibt keinen globalen Helligkeits-/AE-Shift. Ersatzbelege:
nur `src/render3d/grass.ts` geaendert, Draw-Calls/Tris identisch, Post-Pfad
(`post.ts`) unberuehrt.

**Offene Punkte:**
1. **AD-Gate verfehlt (3,7 statt 3,8)** — Teil-PASS, Resthebel in #34922. Die
   zwei Farb-Klagen des AD sind nur halb geloest; der „Teppich" ist auf
   Cluster-Ebene weg.
2. `green_pct` liegt nach der Abdunklung ~1 pp unter K0 (10,5 vs 11,6), und ein
   Azimut-Lauf (p0) misst **9,9** — damit ist das Briefing-Tor „nicht unter K0
   (11,6)" **nicht** erfuellt und der Korridor 10–14 in 5 von 6 Laeufen. Das ist
   teils Klassifikations-Artefakt (absolute Schwelle `g > r+8` faellt bei dunklen
   Halmen aus), teils echte Abdunklung. Wenn das naechste AD-Urteil „zu dunkel"
   sagt, ist der Hebel `GRASS_TONE_MIN` (0,85) bzw. `GRASS_FOOT_DARK` (0,68).
3. `value_steps` ist bei 640×360 als Tor gesaettigt (Baseline 8) — fuer weitere
   Tonwert-Arbeit ein Crop-/Histogramm-Mass (p10/p90, dark-Anteil) verwenden.
4. Messwerkzeug `scripts/m11-gras-optik-probe.mjs` ist vom Supervisor eingefroren
   (6 Edits); es misst Laternen-Gradient und Crop-Spreizung, aber keinen
   In-Run-A/B-Pixeldiff (Gras an/aus am selben Frame) und keinen Farbton (R/B)
   auf beleuchtetem Gras.
