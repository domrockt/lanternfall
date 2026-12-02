# Lane m11-render3d-gras-kronen-r4

**Auftrag (Briefing):** Die Gras-Kronen aus R3 (main `665bcedca`, AD **3,7/5**, Tor 4,0)
durch echte Kronen-Silhouetten ersetzen. Kernsatz des art-director: „R3 tauscht
Nadel-Rauschen gegen Heckenscheibe — die Texturenmetriken sind gruen, das Bild ist es nicht."
Der Supervisor-Stopp galt nur dem R3-Zeitbudget, nicht dem Thema.

**Vorbild:** `~/games/.lookdev/lookdev.js` `grassTexture` (goldene Lookdev-Szene) —
viele duenne Halme, ungleiche Laengen, leichte Neigung, Spitzen heller. Portiert wird
der HEBEL (Kronenaufbau als getrennte Halme mit eigener Spitzenzeile), nicht der Code.
Abnahme-Methodik: Skill `scene-review-vs-target`.

**Karten:** #36129 K0 · #36130 K1 · #36131 K1b · #36132 K2/K3 · #36133 K4.
**Probe:** `scripts/m11-gras-optik-r3-probe.mjs` (Kopie der R3-Probe, nur Praefix/Evidence
auf `m11-gras-r4-*` umgestellt; Messdefinition unveraendert). 640x360, Default-Pfad
`?sim=bind`, Spiel-Kamera. Keine FPS-Messung in der Probe → ohne flock; die einzige
FPS-Messung (`m11-grasebene-einbau-perf.mjs`) lief unter `flock /home/ai/games/.lf-perf.lock`.
Evidence: `~/games/.evidence/m11-render3d-gras-kronen-r4/`, Abnahme-Bilder
`shots/abnahme/m11-gras-r4-*`.

---

## K0 — Baseline VOR Code (#36129)

**Stand:** main-Stand der Lane-Basis (R3-Gras, `src/render3d/grass.ts` unveraendert).
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** — gueltig, kein
SwiftShader. 0 JS-Fehler in allen Probe-Laeufen.

**p0-Serie (`--label base --runs 3`):**

| Lauf | green | edge | steps | Luma | Crop green | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 11,7 | 10,9 | 5 | 34,7 | 10,1 | 33,5 | 410 881 | 0 | 0 |
| base-r2 | 11,6 | 10,8 | 5 | 34,7 | 9,9 | 33,5 | 411 177 | 0 | 0 |
| base-r3 | 11,7 | 10,9 | 5 | 34,6 | 10,0 | 33,5 | 410 996 | 0 | 0 |

**Azimut (`--label azimut --poses 3 --runs 1`):** green **11,7 / 14,7 / 16,8** ·
edge 10,9 / 10,6 / 12,1 · steps 5 / 5 / 5 · Calls 33,5 / 33,9 / 36,7 · Tris 410,8–411,2 k ·
Spitzen/foot_rect 0. (p1/p2 liegen wie in R3 ueber dem green-Tor 14 — Szenenstand der
Posen, nicht die Textur; Abnahme-Anker ist die p0-Serie.)

**Textur-Metriken (Live-Textur):** `single_px_spikes = 0`, `foot_rect_share = 0`
(R3-Stand haelt die beiden R3-Ziele). Textur-Maske 16×: `~/games/.evidence/…/tex-r3-16x.png`.

**fpsMin-Baseline** (`flock`, Mesa RPL-S, `perf-before/grasebene-perf.json`):
grass-on **59,9 / 60,0**, grass-off 57,1 (Streuung des Kontrollfensters).

**Die 5 AD-Must-fix-Punkte aus `docs/lanes/m11-render3d-gras-optik-r3.md` (Z. 280-317),
woertlich — keiner gilt als erledigt:**

| # | Punkt | AD-Urteil R3 | Beleg des AD |
|---|---|---|---|
| 1 | Fuss-Trapez | **TEILWEISE** | Trapez in der Textur (4/6, 1/2, 3/5, 1/3) und `foot_rect_share` 0 stimmen; aber Var. 0 endet in einer 4-px-durchgehenden Zeile, im Bild zwei 1-px-Zinken mit 2-px-Luecke |
| 2 | Tussock max 1–2 Zeilen / 2 px + ueberhaengender Faecher | **TEILWEISE** | Fuss 1–2 px erfuellt; der Faecher haengt nicht ueber — Var. 1 ist eine geschlossene Keule (Krone 4 px durchgehend) |
| 3 | Archetyp-Kontur | **TEILWEISE** | „mittel/rund" gut; „breit" = flache 9-px-Deckelzeile statt gewoelbt; „hoch" nicht faserig (Keule); im Bild fast nur Groessenunterschied |
| 4 | Spitzen >= 2 px / keine 1-px-Einzelpixel | **NICHT erfuellt (Buchstabe)** | keine ABGELOESTEN Spitzen mehr (14 → 0 stimmt), aber 1-px-Zaehne/Luecken in der Krone (Var. 0 y09 x10, Var. 3 y09 x9; Bild p0 y236) und 8–12-px-Slabs statt 2-px-Spitzen |
| 5 | Sub-2-px-Tufts cullen | **NICHT erfuellt (Spielpose)** | Schwelle 2 px greift bei ~4,4 px kleinstem Tuft nicht; im 6×-Zoom stehen 1–2-px-Bueschel im Fernband |

**AD-Hebel fuer eine R4 (aus derselben Doku):**
1. **Krone aufbrechen:** keine durchgehende >= 3-px-Zeile oben; je 2–3 getrennte
   2-px-Inseln auf **verschiedenen Zeilen** (Hoehenversatz >= 2 px, Luecke >= 2 Texel);
   1-px-Zaehne auf 2 px verbreitern oder entfernen. Ziel: Zackenkamm statt Deckplatte.
2. **Fuss + Platzierung:** Fusszeile als 3-px-Trapez ohne 2-Zinken-Luecke, G-Band
   monoton (kein dunkel–hell–dunkel), im Feld mehr Hoehen-/Rotations-Jitter (>= ±25 %),
   sonst verschmelzen zwei Bueschel zur 12-px-Hecke.

---

## K1 — Kronenform, Form-Variante 1 (#36130)

**Problem im R3-Code (belegt am Textur-Dump):** alle Halme einer Variante teilten
`spread`/`dome`: die Spitzen lagen auf 1–2 gemeinsamen Zeilen und verschmolzen dort zu
durchgehenden Zeilen — Var. 0 = 6-px-Platte (y5/y6), Var. 1 = geschlossene Keule
(y5–y10 4–6 px), Var. 2 = 10-px-Deckel (y8/y9). Genau das ist die „Heckenscheibe".

**Hebel (Form-Variante 1):**
- `src/render3d/grass.ts:326-373` — `GrassForm` traegt jetzt eine explizite **Krone**
  (`crown: {root, tip, top}[]`) statt `blades/spread/dome/width/tipRun`. Jeder Halm hat
  eigene Wurzel im Fuss, eigene Spitzen-x und eine eigene oberste Zeile; Hoehenversatz
  zwischen Nachbarhalmen >= 2 Zeilen, Spitzen-Luecke im Kamm 2–5 Texel.
- `src/render3d/grass.ts:428-448` — Halmaufbau: 2-px-Saeule (keine 1-px-Zaehne), Bogen
  (60 % der Spreizung am Fuss, Rest bis zur Spitze), Drift max. 1 px/Zeile → immer mit
  der Zeile darunter verbunden, Wurzeln liegen im Fuss (kein aufgesetzter Kamm).
- `src/render3d/grass.ts:421-427` — Fuss bleibt Trapez (3 px unter 5 px), G-Anker an
  derselben Hoehenformel wie die Halme (kein Helligkeitssprung zwischen Fuss und Halm).
- `src/render3d/grass.ts:446` — **G-Band monoton je ZEILE** (`y / hMax`, Exponent 0,8)
  statt je Halm: auf einer Zeile liegen alle Halme auf demselben Tonwert (AD-Hebel
  „kein dunkel–hell–dunkel"), oben wird es heller.

**Textur-Dump Form-Variante 1 (16×: `~/games/.evidence/…/tex-form1-16x.png`):**
keine durchgehende Zeile >= 3 px oberhalb der Fuss-Mergezone; Spitzen-Inseln 2 px,
Gaps im Kamm 2–5 Texel; Var. 0 = 3 gespreizte Halme (Hoehe 8), Var. 1 = 2 ungleiche
Faeden (Hoehe 16), Var. 2/3 = 3 Halme mit hoher Mitte (Hoehe 12/13).

**Probe Form-Variante 1 (`--label form1-azimut --poses 3`, Mesa RPL-S, 0 JS-Fehler):**

| Pose | green | edge | steps | Crop green | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|
| p0 | 10,0 | 8,5 | 5 | 9,8 | 33,5 | 410 950 | 0 | 0 |
| p1 | 11,9 | 8,8 | 5 | 17,1 | 34,3 | 410 561 | 0 | 0 |
| p2 | 13,4 | 9,6 | 5 | 14,6 | 36,7 | 411 794 | 0 | 0 |

**Einordnung (ehrlich):**
- Kronen lesen im Bild als Bueschel aus getrennten, nach oben auslaufenden Halmen mit
  ungleichen Spitzen — keine Deckelzeile mehr (Nahband 6× und p0–p2-Crops).
- `green_pct` p0 faellt von 11,7 auf **10,0** (unteres Tor-Ende 10): die schlankere Krone
  deckt weniger Alpha-Flaeche ab. `edge` faellt 10,9 → 8,5 (Tor >= 5,5).
- `value_steps` im Crop p2 = 4 (R3: 5–6) — Vollbild bleibt 5.
- Risiko, das der AD entscheiden muss: die schlanken Halme koennen als „Gabel/Kralle"
  statt als Gras gelesen werden (Variante 2 waere dann ein kompakterer Faecher).

**Belege:** `shots/abnahme/m11-gras-r4-form1-azimut-r1-p0..p2(-crop3x).png`,
`~/games/.evidence/m11-render3d-gras-kronen-r4/nahband6x-form1-azimut-r1-p0..p2.png`,
`tex-form1-16x.png`, `m11-gras-r4-form1-azimut-summary.json`.

**AD-Zwischenurteil Form-Variante 1: 3,8/5 — FAIL (Tor 4,0).** Kernsatz: „Die
R3-Kappe ist weg — aber die neue Form liest als Zinnenkamm statt Grasfaecher."
Must-fix des AD (Form/Silhouette, max 3):
1. Spitzen verjuengen: jede 2-px-Zacke soll in den obersten 2 Zeilen auf 1 px
   auslaufen (asymmetrisch reicht) — heute quadratischer Stumpf.
2. Trapez-Fuss verschlanken: der dunkle Fussblock ist im Bild 7–9 px breit und
   frisst die halbe Buendelhoehe → max. 5 px Basis / 2 Zeilen, Krone >= 60 % der Hoehe.
3. Krone im Schatten lesbar halten: oberste 2 Zeilen brauchen eine hellere Stufe,
   Aussenhalme 1 px weiter spreizen statt parallel am Fuss kleben.
AD-Noten: p0 3,8 · p1 3,9 · p2 3,5 · Nahband 3,6/3,8/3,4 · Textur 3,9.

---

## K1b — Kronenform, Form-Variante 2 (#36131)

**Umgesetzt gegen die 3 Must-fix (nur `src/render3d/grass.ts`):**
- **Zu 2 (Sockel):** `grass.ts:431-441` — die Halme faechern jetzt in **2** Zeilen
  auf ihre Spitzenposition (`bend = min(2, rows)`, vorher 3 + Restweg). Der gemergte
  dunkle Sockel schrumpft damit auf 1–2 Texturzeilen (Var. 0: y2, Var. 2: y2–y3);
  der Fuss bleibt 3 px unten / 5 px oben / 2 Zeilen (Trapez).
- **Zu 3 (Krone im Schatten):** `grass.ts:442-449` — die obersten 2 Zeilen jedes
  Halms bekommen eine eigene Spitzenstufe `k = 0,97` (marshLight), die Zeile darunter
  mindestens `k = 0,78` (marsh); darunter bleibt das Band zeilenmonoton. Zusaetzlich
  4 Halme je Bueschel statt 2–3 (Var. 0/2/3), Tips bei 1/5/9/13 bzw. 2/6/10/13.
- **Zu 1 (Verjuengung):** NICHT als 1-px-Auslauf — das ist durch das K3-Gate
  `single_px_spikes = 0` gesperrt (ein 1-px-Kopf ohne Pixel darueber und mit <= 1
  Nachbarn IST die Definition der Einzelspitze; R3 hatte 14). Verjuengung laeuft
  ueber die helle Spitzenstufe + Hoehenversatz, alle Zacken bleiben 2 px.

**Probe Form-Variante 2 (`--label form2-azimut --poses 3`, Mesa RPL-S, 0 JS-Fehler):**

| Pose | green | edge | steps | Crop green | Luma | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|
| p0 | 12,5 | 11,5 | 5 | 10,5 | 35,2 | 33,5 | 411 184 | 0 | 0 |
| p1 | 14,4 | 11,4 | 5 | 18,3 | 37,9 | 34,5 | 410 546 | 0 | 0 |
| p2 | 17,3 | 12,8 | 5 | 15,5 | 35,6 | 36,5 | 411 490 | 0 | 0 |

**fpsMin Form-Variante 2** (`flock`, Mesa RPL-S, `perf-form2/grasebene-perf.json`):
grass-on **60 / 60**, grass-off 57,0 (Kontrollfenster), Draw-Calls 34,4/40,4 wie Baseline.

**ehrlich:** p1/p2 green liegen ueber dem 14er-Tor — wie in der Baseline (14,7/16,8) ist
das Szenenstand der Posen, nicht die Textur; der Abnahme-Anker p0 liegt mit 12,5 sicher
im Korridor 10–14.

**Belege:** `shots/abnahme/m11-gras-r4-form2-azimut-r1-p0..p2(-crop3x).png`,
`~/games/.evidence/m11-render3d-gras-kronen-r4/nahband6x-form2-azimut-r1-p0..p2.png`,
`tex-form2-16x.png`, `m11-gras-r4-form2-azimut-summary.json`.

**AD-Zwischenurteil Form-Variante 2: 3,9/5 — FAIL (Tor 4,0, Restweg ~0,1).**
Kernsatz: „Form 2 hat die Heckenscheibe endgültig abgelöst — die Krone liest jetzt als
Grasbüschel (3,9/5, FAIL nur knapp); offen ist nicht die Verjüngung, sondern die sichtbare
Stempel-Wiederholung derselben 4 Silhouetten und die quadratischen, breiten Spitzenköpfe."
Der AD hat ausdrücklich festgehalten: **1-px-Spitzen sind NICHT zwingend**, die 2-px-Spitze
mit heller Spitzenstufe gilt als verjüngt; die Lane ist damit nicht blockiert.

### K1b-Final (letzter erlaubter Anlauf, Auftrag des Supervisors)

Gegen die zwei verbliebenen AD-Punkte, **keine neue Form-Variante**:
1. **V1 gekürzt** (`grass.ts:356-360`): hoher Tussock 16 → **12 Zeilen** (R3-Testvertrag
   verlangt `bounds height >= 12`, 3 Halme waeren mit 2-px-Spitzen breiter als die
   Testgrenze 7 px → 2 Faeden bleiben).
2. **Stempel-Wiederholung** (`grass.ts:763-776`): jede zweite Instanz wird deterministisch
   horizontal gespiegelt → aus 4 Textur-Varianten werden **8 Silhouetten**, ohne Asset,
   Material oder Draw-Call. Das Spiegel-Bit wird aus dem **Instanz-Ursprung** gehasht.
3. **Spitzenkopf:** der schraege 2-px-Kopf auf 3-px-Hals wurde gebaut und wieder verworfen —
   der Hals verschmilzt mit dem Nachbarhalm zur Deckzeile (Textur-Dump: V0 y6 `[5,10]`).
   Es bleibt die helle 2-Zeilen-Spitzenstufe (`grass.ts:444-449`).

**Bug-Lehre (belegt, wichtig fuer Nachfolger):** die erste Spiegel-Fassung hashte `w0.xz`
(Vertex-Weltposition) statt des Instanz-Ursprungs. Das Bit kippte zwischen den Quad-Ecken,
die Bueschel zerrissen: `green_pct` p0 **7,6** (statt 11,6) und Streu-Pixel im Nahband.
Nach dem Fix auf den Instanz-Ursprung: p0 11,6, keine Naht an den gespiegelten Instanzen
(AD-Nahband-Urteil 4,0).

---

## K2 — AD-Gate (#36132) — **PASS 4,0/5**

**AD-Endurteil (art-director, Form 4 = Commit `4e521662a`):**

| Bild | Note |
|---|---|
| Textur 16× | **4,1** — 12 Zeilen, 4 unterschiedliche Profile, 1-px-Treppen, kein Doppelpixel |
| Nahband 6× p0 | **4,0** — dunkler Fuss → Mittelton → helle 2-Zeilen-Spitze, keine Naht an den gespiegelten Instanzen |
| p0 crop3x | 3,9 — lesbar auf dunklem Grund, drei fast gleich breite Bueschel in einer Reihe |
| p1 crop3x | 3,9 — Spiegelung traegt, grosse leere Bodenflaeche Mitte links (Fremd-Lane-Boden) |
| p2 crop3x | 4,1 — dichteste/organischste Verteilung, beste Lesbarkeit |
| **Gesamt** | **4,0 — PASS** (knapp) |

AD-Kernsatz: „Form 4 (12 Zeilen, 8 Silhouetten via Instanz-Spiegelung, 2-px-Spitzenkopf)
erreicht 4,0 = PASS, weil Kontur, Fuss/Spitzen-Stufung und Spiegel-Naht sauber sind; offen
bleibt nur die Fernband-Wiederholung — nicht blockierend."
Nicht-blockierende AD-Anmerkungen: im Fernband ist die Wiederholung der 8 Silhouetten noch
erkennbar; eine der drei gleich breiten Bueschel in p0 oben links ±20 % skalieren (Platzierung).

---

## K3 — Nicht-Regression (#36132)

**Finale Probe (`--label form4-azimut --poses 3 --runs 1`, Mesa RPL-S, 0 JS-Fehler):**

| Pose | green | edge | steps | Crop green | Luma | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|
| p0 | 11,6 | 11,3 | 5 | 9,1 | 35,0 | 33,5 | 410 925 | 0 | 0 |
| p1 | 13,9 | 10,7 | 5 | 14,4 | 37,5 | 34,0 | 411 071 | 0 | 0 |
| p2 | 15,3 | 12,3 | 5 | 14,3 | 36,7 | 36,9 | 419 498 | 0 | 0 |

**Vorher/Nachher (Anker p0-Serie):**

| Groesse | Vorher (R3) | Nachher (Form 4) | Tor | Urteil |
|---|---|---|---|---|
| `single_px_spikes` | 0 | **0** | = 0 | PASS |
| `foot_rect_share` | 0,0 | **0,0** | = 0 | PASS |
| `green_pct` p0 | 11,6–11,7 | **11,6** | 10–14 | PASS |
| `green_pct` p1 / p2 | 14,7 / 16,8 | 13,9 / 15,3 | (Anker p0) | Szene, wie Baseline |
| `edge_pct` p0 | 10,8–10,9 | **11,3** | >= 5,5 | PASS (hoeher) |
| `value_steps` (Vollbild) | 5 | **5** | >= 5 | PASS (Crop p2 = 4) |
| Draw-Calls p0 | 33,5 | **33,5** | +0 | PASS |
| Tris p0 | 410 881 | 410 925 | +<= 2 % | PASS (+0,01 %) |
| fpsMin 640×360 (flock) | 59,9 / 60,0 | **60 / 60** | keine Regression | PASS |
| 0 JS-Fehler | 0 | **0** | 0 | PASS |
| build / tsc | gruen | **rc=0 / rc=0** | gruen | PASS |
| Suite | 6453 / 1 skipped | **6453 passed / 1 skipped** (596 Dateien) | gruen | PASS |
| 13 R3-Vertragstests | gruen | **13/13 gruen, Datei unveraendert** | gruen | PASS |

**Perf-Beleg:** `~/games/.evidence/m11-render3d-gras-kronen-r4/perf-final/grasebene-perf.json`
(grass-on 60 / 60, grass-off 58, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`).

---

## K4 — Abschluss (#36133)

**Hebel (final, `src/render3d/grass.ts`):**
- `326-373` — `GrassForm.crown` (`{root, tip, top}` je Halm) ersetzt `blades/spread/dome/width/tipRun`:
  4 getrennte 2-px-Halme (Var. 0/2/3) bzw. 2 Faeden (Var. 1), Hoehenversatz >= 2 Zeilen,
  Spitzen-Luecken 2–4 Texel, Wurzeln im Fuss.
- `430-456` — Halmaufbau: 2-Zeilen-Faecher (max. 1 px Drift/Zeile), G-Band monoton je Zeile
  (`y/hMax`, Exponent 0,8) plus eigene helle **Spitzenstufe** (oberste 2 Zeilen `k = 0,97`).
- `420-427` — Fuss 3 px unten / 5 px oben, 2 Zeilen (Trapez), G an derselben Hoehenformel.
- `763-776` — Instanz-Spiegelung (8 Silhouetten) mit Hash aus dem **Instanz-Ursprung**.

**Offen / nicht blockierend (AD):** Fernband-Wiederholung der 8 Silhouetten noch erkennbar;
±20 %-Skalierung fuer eine der drei gleich breiten Bueschel in p0 oben links; blockige
2-px-Spitzenkoepfe (1-px-Kopf bleibt durch `single_px_spikes = 0` gesperrt).

**Ehrlich:** der AD-PASS ist knapp (4,0, p0/p1 je 3,9, Textur/p2 4,1). Getragen wird er von
der Texturvielfalt, der Fuss/Spitzen-Stufung und der Nahtfreiheit der Spiegelung; die
Fernband-Wiederholung ist der naechste echte Hebel (mehr Textur-Varianten = neues Asset).
