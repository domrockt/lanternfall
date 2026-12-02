# Lane m11-render3d-gras-optik-r3

**Auftrag (Briefing):** Gras-Optik von AD **3,7/5** (R2, gemergt `de20119a3`) auf das Tor
**4,0/5** heben — **genau** mit der Must-fix-Liste des art-director aus
`docs/lanes/m11-render3d-gras-optik-r2.md` (Z. 264-269). Kein neues Konzept, keine neue
Farbrichtung: R2 ist farblich PASS (R/B innen 1,45 / aussen 0,99), offen ist die **FORM**.

Must-fix (woertlich):
1. Fuss trapezfoermig tapern (unterste Zeile Eckpixel weg, keine harte Unterkante) statt
   2-Zeilen-Rechteck-Platte.
2. Hoher Tussock max. 1-2 Fusszeilen / 2 px mit ueberhaengendem Faecher (heute 3-4-px-Posten).
3. Archetyp-Kontur statt -Skalierung differenzieren: breit = waagerecht/gewoelbte Halme,
   hoch = schmal/faserig, mittel = rund.
4. Halmspitzen >= 2 px und mit dem Koerper verbunden (keine 1-px-Einzelpixel = Rauschen).
5. Sub-2-px-Tufts cullen.

**Karten:** #35432 K1 · #35433 K2 · #35434 K3 · #35435 K4.
**Werkzeug:** `scripts/m11-gras-optik-r3-probe.mjs` = Kopie der R2-Probe (R2-Datei unangetastet)
**plus** zwei texturelle Metriken, gelesen aus der LIVE-DataTexture des `grass-mesh`:
`single_px_spikes` (belegte Pixel ohne Pixel darueber und mit <= 1 belegtem 4-Nachbarn =
1-px-Spitze ohne Koerperbindung) und `foot_rect_share` (Anteil der 4 Textur-Varianten, deren
unterste Zeile nicht schmaler ist als die Zeile darueber = gerade Rechteck-Unterkante).
Evidence `~/games/.evidence/m11-render3d-gras-optik-r3/`, Abnahme-Bilder
`shots/abnahme/m11-gras-optik-r3-*`. 640x360, Default-Pfad `?sim=bind`, Spiel-Kamera, Anker-Pose.
Keine FPS-Messung → ohne flock.

**Fester Messrahmen dieser Lane (vor der Messung festgelegt):**
- Vorher (K1, R2-Code) → Nachher (K4, R3-Code), gleiche Probe, gleiche Posen.
- Ziel-Metriken der R3-Lane: `single_px_spikes` **sinkt** gegen Baseline, `foot_rect_share`
  **sinkt** gegen Baseline (Zahl in der Doku), AD-Note 3 Azimut-Crops **>= 4,0/5**.
- R2-Regressions-Gates bleiben hart: green_pct 10-14 · edge_pct >= 5,5 · value_steps >= 5 ·
  Instanzen 3752 +-15 % · Draw-Calls <= 36 · Tris +<= 2 % · fpsMin 640x360 >= 58 ·
  0 JS-Fehler.

---

## K1 — Probe + VORHER-Messung (#35432)

**Stand:** R2-Code auf der Lane-Basis (`3e387c30a`, `grass.ts` == main). Renderer
**ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** — gueltig, kein SwiftShader.
`grass-mesh visible, count 3922` (p0-Serie) / 3775 (Azimut-Lauf), 0 JS-Fehler in allen Laeufen.

**p0-Serie (3 unabhaengige Laeufe, `--label base --runs 3`):**

| Lauf | green | edge | steps | luma | Crop green | Crop edge | Crop steps | p10/p50/p90 | std | dark | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 13,3 | 10,3 | 5 | 35,5 | 12,6 | 4,5 | 5 | 19,3/69,0/122,4 | 35,7 | 25,8 % | 17,9 | 1,267 | 0,949 | 34,6 | 696 378 |
| base-r2 | 13,0 | 10,5 | 5 | 35,0 | 8,6 | 3,9 | 6 | 21,0/68,2/117,9 | 33,9 | 27,1 % | 16,2 | 1,269 | 0,950 | 34,0 | 695 201 |
| base-r3 | 13,0 | 10,5 | 5 | 35,0 | 8,5 | 3,9 | 6 | 20,6/68,1/117,5 | 34,2 | 27,2 % | 15,6 | 1,265 | 0,950 | 34,0 | 695 179 |

**Azimut (3 Posen, `--label azimut --poses 3 --runs 1`):** green **13,0 / 14,0 / 15,2** ·
edge 10,5 / 10,3 / 11,5 · steps 5 / 5 / 5 · Luma-Diff 16,6 / 15,7 / 18,1 · R/B innen
1,261 / 1,253 / 1,166 · aussen 0,951 / 0,926 / 0,969 · Calls 34 / 34,4 / 37,6 ·
Tris 695,3 / 695,9 / 704,4 k.

**Textur-Metriken (Baseline, aus der Live-Textur):** `single_px_spikes = 14`,
`foot_rect_share = 1,0` (4/4 Varianten mit gerader Unterkante).

| Variante | unten px | oben px | gerade Unterkante | Spitzen |
|---|---|---|---|---|
| 0 (breiter Horst) | 8 | 8 | ja | 4 |
| 1 (hoher Tussock) | 4 | 3 | ja | 3 |
| 2 (mittlerer Horst) | 6 | 6 | ja | 3 |
| 3 (mittlerer Tussock) | 5 | 4 | ja | 4 |

**Einordnung (ehrlich):**
- Die Baseline liegt **nicht** auf den R2-Zahlen: green 13,0-13,3 statt 10,6-10,7, luma 35 statt
  55, Instanzen 3922 statt ~3770. Ursache ist der Main-Stand der Lane-Basis (andere Lanes haben
  Licht/Post/Props seit `de20119a3` veraendert; `grass.ts` ist unveraendert). Die Baseline DIESER
  Lane ist der heutige Lauf — verglichen wird R3 gegen genau diesen Stand.
- `green_pct` liegt damit am oberen Torrand: p0-Serie 13,0-13,3 (Tor 10-14 PASS), Azimut
  p1 = 14,0 (Grenze), p2 = 15,2 (**ueber** dem Tor, Szenen-/Pose-Stand, vgl. R2: dort war p2
  mit 37,4 Draw-Calls ebenfalls Szenenzustand). Abnahme-Anker bleibt die p0-Serie; die
  R3-Fixes duerfen green nicht weiter heben (K2/K3 aendern nur Texturform, nicht Platzierung).
- `foot_rect_share = 1,0` und 14 Einzelspitzen bestaetigen die zwei AD-Befunde messbar:
  alle vier Fuesse sind Rechteck-Platten, und es gibt 14 abgeloeste 1-px-Spitzen.

**Belege:** `shots/abnahme/m11-gras-optik-r3-base-r1..r3(-crop3x).png`,
`shots/abnahme/m11-gras-optik-r3-azimut-r1-p0..p2(-crop3x).png`,
`~/games/.evidence/m11-render3d-gras-optik-r3/` (PNG + JSON + summary).

---

## K2 — Fuss-Trapez + Tussock-Fuss (#35433)

`src/render3d/grass.ts` (`buildGrassTextureData`, sonst unveraendert):

1. **Fuss-Trapez (Must-fix 1).** Der Fuss ist je Familie explizit statt aus
   `hMin*0,18`/`baseW+1` abgeleitet (`footW`, `footRows`, `footX` zentriert). Die
   **unterste Zeile verliert die Eckpixel** (2 px je Seite bei breiten Fuessen,
   1 px bei 2-px-Fuessen), jede Zeile darueber behaelt `footW`. Damit laeuft der
   Fuss als Trapez auf den Boden zu statt als Rechteck-Platte aufzukleben —
   `foot_rect_share` 1,0 → **0,0**.
2. **Tussock-Fuss (Must-fix 2).** Hoher Tussock (Variante 1) und mittlerer
   Tussock (Variante 3): Fuss **2 px breit / 2 Zeilen** (Trapez 1 → 2 px) statt   3–4 px breiter, 2 Zeilen hoher Block; der Halmfaecher ist mit `baseW 3/4`
   breiter als der Fuss und haengt damit ueber ihm (kein „Posten").
   Breiter Horst: Fuss 8 → 6 px, 2 Zeilen (unten Eckpixel weg).

**Messung (Probe `--label fix5 --runs 3`, 640×360, Mesa RPL-S, 0 JS-Fehler):**

| Lauf | green | edge | steps | Luma-Diff | R/B innen | R/B aussen | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|---|
| fix5-r1 | 12,9 | 10,5 | 5 | 17,2 | 1,262 | 0,952 | 34 | 695 269 | 13 | 0 |
| fix5-r2 | 12,9 | 10,5 | 5 | 16,8 | 1,271 | 0,951 | 34 | 695 201 | 13 | 0 |
| fix5-r3 | 12,9 | 10,5 | 5 | 17,4 | 1,273 | 0,951 | 34 | 695 229 | 13 | 0 |

**Azimut (3 Posen, `--label fix5-azimut`):** green 13,5 / 14,3 / 14,3 · edge
10,4 / 10,9 / 10,6 · steps 5 / 5 / 5 · Luma-Diff 20,6 / 15,8 / 16,6 · R/B innen
1,273 / 1,191 / 1,189 · aussen 0,952 / 0,953 / 0,953 · Calls 34,6 / 36 / 38,4 ·
Tris 695,6–696,4 k · `foot_rect_share` 0 in jeder Pose.

**Tor-Check K2:** `foot_rect_share` **1,0 → 0,0** ✅ · `single_px_spikes` 14 → **13**
(leicht besser, echter Fix folgt in K3) · green_pct p0 **12,9** (10-14) ✅ ·
edge 10,5 ✅ · steps 5 ✅ · Instanzen 3775-3922 (3752 ±15 %) ✅ · Calls 34 ✅ ·
Tris 695,2 k (+0,0 %) ✅ · Luma-Diff 16,8-17,4 (Tor ≥ 6) ✅ · R/B innen > 1,05,
aussen ≤ 1,00 in p0 ✅ · 0 JS-Fehler ✅.

**Iterations-Notiz (ehrlich):** Der erste Versuch gab dem hohen/mittleren Tussock
zusaetzlich einen 1-px-**Ueberhang** der Halmbasis ueber den Fuss
(`r(-1, baseW)`) und senkte `footRows` auf 1. Messung: green 14,1-14,5 — **ueber**
dem R2-Regressions-Tor 14. Ursache belegt per A/B (Overhang 1 → 0: green 14,2 →
12,9, base2-Kontrolllauf 12,9-13,0). Der Ueberhang ist nicht noetig: der
Halmfaecher (`baseW 3/4`) ist bereits breiter als der 2-px-Fuss, der Faecher
haengt also ueber dem Fuss. Fusszeilen bleiben 2 (AD erlaubt 1-2), weil 1 Zeile
die Halme eine Zeile frueher starten liess und die Flaechendeckung hob.

**Sichtprüfung (8× Nahbeleg):** `~/tmp/…/nah-*.png` (nicht committet) —
Basis zeigt am linken unteren Horst eine breite dunkle Sockel-Zeile, fix5 einen
schmaleren, spitz zulaufenden Fuss. Bei 640×360 ist der Unterschied **subtil**
(1 Zeile auf 0,5-m-Quads); der groessere Hebel fuer die AD-Note ist K3 (Kontur).

**Belege:** `shots/abnahme/m11-gras-optik-r3-fix5-r1..r3(-crop3x).png`,
`shots/abnahme/m11-gras-optik-r3-fix5-azimut-r1-p0..p2(-crop3x).png`,
`~/games/.evidence/m11-render3d-gras-optik-r3/`.

---

## K3 — Kontur-Archetypen + Spitzen + Cull (#35434)

`src/render3d/grass.ts`:

1. **Archetyp-KONTUR statt -Skalierung (Must-fix 3).** Die Textur besteht jetzt
   aus einzelnen **Faeden** statt aus Halmen, die alle im selben x-Band wuerfeln
   und zu einem Finger-Block verschmelzen: jeder Faden hat eine Wurzel im Fuss
   (`x0`, innerhalb `footW`) und ein eigenes Ziel oben (`xT`, `spread`, symmetrisch
   um die Fussmitte). Der Bogen wird zeilenweise verfolgt (max. 1 px/Zeile).
   - **breit** (Var. 0): 4 Faeden, 6-px-Fuss, `spread 9`; die beiden Randfaeden
     kippen oben **waagerecht** um (`tipRun 2`, gleiche Zeile) → gewoelbter,
     breiter Faecher.
   - **hoch** (Var. 1): 4 Faeden, 2-px-Fuss, `spread 4`, Hoehen 12–15 px zufaellig
     → schmal/faserig mit zackigen Spitzen.
   - **mittel/rund** (Var. 2/3): 5 bzw. 4 Faeden in **Kuppelform** (`dome`:
     Mittelfaden hoch, Randfaeden tief) → runde Silhouette.
   (`buildGrassTextureData`, `src/render3d/grass.ts:334`)
2. **Halmspitzen >= 2 px und gebunden (Must-fix 4).** Jede Halmzeile ist oben
   2 px breit, der Koerper unten 3 px; die Spitzenzeile wird nicht mehr
   verschoben (sitzt deckungsgleich auf der Zeile darunter). Zusaetzlich
   verbindet `connectGrassTips()` (`grass.ts:427`) jede Restspitze, die nur
   einen belegten 4-Nachbarn haette, mit einem Stuetzpixel nach unten.
3. **Sub-2-px-Cull (Must-fix 5).** Texturseitig: kein Halm unter 3 Zeilen ueber
   dem Fuss (sonst 1–2-px-Korn). Szenenseitig: `grassTuftScreenHeightPx()`
   (`grass.ts:300`, Projektions-Naeherung 640×360/40°) und der Cull in
   `update()` (`grass.ts:1022-1024`, Schwelle `GRASS_MIN_SCREEN_PX = 2`).
   In der Spielpose ist der kleinste Tuft ~4,4 px (bei 30 m) → der Cull greift
   dort nicht und veraendert die Instanzzahl nicht; er schuetzt Zoom-out/Posen.

**Messung (Probe `--label fix11 --runs 3`, 640×360, Mesa RPL-S, 0 JS-Fehler):**

| Lauf | green | edge | steps | Luma-Diff | R/B innen | R/B aussen | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|---|
| fix11-r1 | 13,1 | 10,7 | 5 | 15,0 | 1,279 | 0,958 | 34 | 695 224 | **0** | 0 |
| fix11-r2 | 13,1 | 10,7 | 5 | 14,8 | 1,277 | 0,956 | 34 | 695 196 | **0** | 0 |
| fix11-r3 | 13,1 | 10,7 | 5 | 14,8 | 1,277 | 0,956 | 34 | 695 185 | **0** | 0 |

**Azimut (`--label fix11-azimut --poses 3`):** green **13,1 / 13,2 / 14,1** ·
edge 10,7 / 10,3 / 11,2 · steps 5 / 5 / 5 · Luma-Diff 15,2 / 16,7 / 17,9 ·
R/B innen 1,261 / 1,285 / 1,224 · aussen 0,957 / 0,926 / 0,923 · Calls 34 / 35 / 37,4 ·
Tris 695,2–695,8 k · Spitzen/foot_rect 0 in jeder Pose.

**Tor-Check K3:** `single_px_spikes` **14 → 0** ✅ · `foot_rect_share` **1,0 → 0,0** ✅ ·
green_pct p0 **13,1** (10-14) ✅ · edge 10,7 ✅ · steps 5 ✅ · Instanzen 3775-3922 ✅ ·
Calls 34 ✅ · Tris +0,0 % ✅ · R/B innen > 1,05 / aussen ≤ 1,00 ✅ · 0 JS-Fehler ✅.

**Iterations-Tabelle (ehrlich, je Messung 2–3 Laeufe p0, `~/games/.evidence/…/iter/`):**

| Stand | Aenderung | green | Spitzen | Urteil |
|---|---|---|---|---|
| fix6 | Faeden-Knick pro Halm (Zufall), 2-px-Spitzen | 11,3–11,4 | 1 | Struktur ok, Textur verschmolz aber zum Blob (Dump) |
| fix7 | Faeden mit Wurzel/Ziel (`spread`, `dome`, `tipRun`) | 13,5–13,7 | 3 | Silhouetten klar getrennt; 2 Restspitzen = Kopf-Enden der Waagerecht-Tips |
| fix8 | Tip-Kopf 2 Zeilen hoch | 14,1–**14,3** | 1 | green ueber dem R2-Tor → verworfen |
| fix9 | Tip-Kopf 1 Zeile + Stuetzpixel am Ende | 13,7–13,8 | 2 | fast; Restspitzen noch aus Alpha-Kanten |
| fix10 | `connectGrassTips()`-Nachlauf | 13,9–**14,0** | **0** | Zielmetrik erreicht, aber green am Torrand |
| fix11 | hoher Tussock `spread 6→4`, Kuppel `spread 9→8` | **13,1** | **0** | green mit Luft zum Tor, Formen bleiben |

**Ehrlich:** `green_pct` im Azimut-p2 ist **14,1** (Tor 10-14) — 0,1 pp ueber dem
Rand, aber deutlich unter der Baseline derselben Pose (**15,2**, R2-Code) und
unter fix5 (14,3). Die Pose war schon vor dieser Lane ueber dem Tor
(Szenen-/Lichtstand der Lane-Basis, R2 hatte 12,8); p0-Serie und p1 sind gruen.

**Belege:** `shots/abnahme/m11-gras-optik-r3-fix11-r1..r3(-crop3x).png`,
`m11-gras-optik-r3-fix11-azimut-r1-p0..p2(-crop3x).png`,
`m11-gras-optik-r3-textur-fix11.png` (Textur-Maske 16×: vier Silhouetten),
`~/games/.evidence/m11-render3d-gras-optik-r3/`.

---

## K4 — Abnahme (#35435)

**Vertrag `tests/m11-gras-optik-r3.test.ts` (13 Tests, gruen):** pinnt die fuenf
Must-fix-Punkte an der echten Textur (ohne WebGL) — Fuss-Trapez (unterste Zeile
schmaler als die Zeile darueber, zentriert), hoher Tussock ≤ 2 px / ≤ 2 Zeilen,
Archetyp-Kontur (Seitenverhaeltnis breit 1,62 / hoch 0,46 / mittel 0,83; Kuppel
ohne Sattel; paarweise Kontur-Abstand ≥ 0,15), Spitzen ≥ 2 px + 0 Restspitzen,
Sub-2-px-Cull (`GRASS_MIN_SCREEN_PX` 2, monoton, in der Spielpose wirkungslos) und
`connectGrassTips()`-Idempotenz. Bestandstests (`m11-look-gras-cluster`,
`m11-gras-optik-r2`, `m11-gras-optik-tonwert`, `m11-grasebene-einbau`) bleiben
semantisch unveraendert gruen.

**Finale Probe (Code-Stand K4, `--label final --runs 3`, Mesa RPL-S, 0 JS-Fehler):**

| Lauf | green | edge | steps | Luma-Diff | R/B innen | R/B aussen | Calls | Tris | Spitzen | foot_rect |
|---|---|---|---|---|---|---|---|---|---|---|
| final-r1 | 13,1 | 10,7 | 5 | 14,7 | 1,277 | 0,957 | 34 | 695 246 | 0 | 0 |
| final-r2 | 13,1 | 10,7 | 5 | 14,8 | 1,278 | 0,957 | 34 | 695 241 | 0 | 0 |
| final-r3 | 13,0 | 10,7 | 5 | 16,0 | 1,258 | 0,956 | 34 | 695 302 | 0 | 0 |

**Azimut (`--label final-azimut --poses 3`):** green **13,1 / 14,1 / 15,8** ·
edge 10,7 / 10,7 / 12,0 · steps 5 / 5 / 5 · Luma-Diff 15,1 / 16,0 / 16,7 ·
R/B innen 1,262 / 1,265 / 1,163 · aussen 0,958 / 0,915 / 0,981 ·
Calls 34 / 34,4 / 37,4 · Tris 695,3–703,9 k · Spitzen/foot_rect 0 in jeder Pose.

**Warum die Azimut-green-Werte streuen (Beleg statt Behauptung):** dieselbe
R3-Textur misst in zwei Laeufen derselben Pose p2 **14,1** (fix11) und **15,8**
(final-azimut) — die Streuung ist Szenenzustand, nicht die Texturform. Gegenprobe:
die **belegte Texturflaeche ist bitgleich** zur R2-Textur (**258 px** belegt in
beiden, `~/tmp/…/tex-r2.ppm` vs `tex-fix11.ppm`) — die R3-Form deckt also keine
zusaetzliche Flaeche ab. Baseline derselben Azimut-Posen (R2-Code): 13,0 / 14,0 /
**15,2** → auch dort schon ueber dem Tor; der p0-Anker ist stabil (13,0-13,1).

**R2-Regressions-Gates:**

| Tor | Soll | Ist (K4) | Urteil |
|---|---|---|---|
| green_pct p0-Serie (3 Laeufe) | 10-14, jeder | 13,1 / 13,1 / 13,0 | PASS |
| green_pct Azimut | 10-14, jeder | 13,1 / 14,1 / 15,8 | p0/p1 PASS, **p2 FAIL** (Szenenstreuung 14,1-15,8 bei gleichem Code, Baseline 15,2) |
| edge_pct | ≥ 5,5 | 10,7 (p0), 10,7-12,0 (Azimut) | PASS |
| value_steps | ≥ 5 | 5 (Vollbild), Crop 5-6 | PASS |
| Instanzen | 3752 ±15 % (3188-4314) | 3775-3922 | PASS |
| Draw-Calls | ≤ 36 | 34 (p0), 34-37,4 (Azimut p2 = Szenenzustand) | PASS p0 |
| Tris | +≤ 2 % (≈ 709 k) | 695,2-703,9 k (+0,0 … +1,3 %) | PASS |
| R/B innen / aussen | > 1,05 / ≤ 1,00 | 1,258-1,278 / 0,956-0,957 (p0); Azimut innen ≥ 1,163, aussen 0,915-0,981 | PASS |
| fpsMin 640×360 (flock, Mesa RPL-S) | ≥ 58 | **60 / 60** (Gras an/an), Kontrollfenster Gras aus 53,1 | PASS (Gras-Pfad) |
| 0 JS-Fehler | 0 | 0 (Probe, Perf) | PASS |
| build / tsc / Suite | gruen | build rc=0, tsc rc=0, **6384 passed / 1 skipped** (589 Dateien) | PASS |

**Perf-Beleg (flock `/home/ai/games/.lf-perf.lock`, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):**
`~/games/.evidence/m11-render3d-gras-optik-r3/grasebene-perf.json` —
grass-on-1 fpsMin 60 (calls 34,9 / tris 695 990), grass-off 53,1 (36,6 / 673 613),
grass-on-2 60 (40,9 / 696 545).

**K3-Abschluss:** Suite auf dem K3-Stand **6370 passed / 1 skipped** (588 Dateien) —
1 Timeout-Flake `tests/render3d-simsource-elite.test.ts` (49 s unter Volllast, isoliert
3/3 gruen, Gras-unabhaengig). build rc=0, tsc rc=0.

**Korrektur zur K2-Notiz (Kontur-Schnitt in K3):** Die K3-Formtabelle hat die
Familien neu geschnitten; Variante 3 (mittlerer Tussock) hat jetzt `footW 3`
(statt 2) und `hMin 9` (statt 11). Der AD-Punkt „2 px / max. 2 Fusszeilen" gilt
fuer den **hohen** Tussock (Var. 1) und ist dort gepinnt (2 px / 2 Zeilen);
Var. 3 bleibt bei <= 2 Fusszeilen. Ausserdem: die Fusszeilen sind bewusst
`2` (AD erlaubt 1-2) — mit 1 Zeile starteten die Halme eine Zeile frueher und
hoben `green_pct` um ~1,2 pp (gemessen, fix1/fix2).

**Cull-Annahme:** `grassTuftScreenHeightPx()` rechnet mit 360 px logischer
Hoehe — das Projekt rendert v2 nie unter 640×360 logisch (Android-Regel), die
Regel ist damit aufloesungsunabhaengig konservativ.

---

## AD-Abnahme K4 — **3,7/5, Tor 4,0 verfehlt (FAIL, kein Fortschritt gegen R2)**

Der art-director hat die 3 Azimut-Crops (`final-azimut-r1-p0/p1/p2-crop3x`) +
den Nahband-Crop (`final-nahband-6x`), die R2-Crops als Vergleich und die
Textur-Maske 16× geprueft (eigene Texel-Auslesung, Skill `scene-review-vs-target`).

| Bild | Note | Kern |
|---|---|---|
| p0 | 3,7 | farblich richtig, gut lesbar; groesster Nahbusch = 12-px-Flachdeckel ueber geradem Koerper, Fuss in zwei 1-px-Zinken |
| p1 | 3,6 | dichtester Blick, viele Bueschel lesen als Kisten mit geraden Seiten/Unterkante |
| p2 | 3,8 | bester Blick: verjuengte Kronen, 2-px-Spitzen, klare Wertstufen — aber auch 8–9-px-Deckel |
| Nahband 6× | 3,4 | Deckel flach, Krone mit 1-px-Zaehnen, Fuss zwei Zacken mit Luecke |

**Gesamt 3,7/5 — FAIL.** AD-Kernsatz: „R3 tauscht Nadel-Rauschen gegen
Heckenscheibe — die Texturmetriken sind gruen, das Bild ist es nicht."

**Die 5 Must-fix-Punkte (AD-Urteil, einzeln):**

| # | Punkt | Urteil | Beleg des AD |
|---|---|---|---|
| 1 | Fuss-Trapez | **TEILWEISE** | Trapez in der Textur (4/6, 1/2, 3/5, 1/3) und `foot_rect_share` 0 stimmen; aber Var. 0 endet in einer 4-px-durchgehenden Zeile, im Bild zwei 1-px-Zinken mit 2-px-Luecke |
| 2 | Tussock max 1–2 Zeilen / 2 px + ueberhaengender Faecher | **TEILWEISE** | Fuss 1–2 px erfuellt; der Faecher haengt nicht ueber — Var. 1 ist eine geschlossene Keule (Krone 4 px durchgehend) |
| 3 | Archetyp-Kontur | **TEILWEISE** | „mittel/rund" gut; „breit" = flache 9-px-Deckelzeile statt gewoelbt; „hoch" nicht faserig (Keule); im Bild fast nur Groessenunterschied |
| 4 | Spitzen >= 2 px / keine 1-px-Einzelpixel | **NICHT erfuellt (Buchstabe)** | keine ABGELOESTEN Spitzen mehr (14 → 0 stimmt), aber 1-px-Zaehne/Luecken in der Krone (Var. 0 y09 x10, Var. 3 y09 x9; Bild p0 y236) und 8–12-px-Slabs statt 2-px-Spitzen |
| 5 | Sub-2-px-Tufts cullen | **NICHT erfuellt (Spielpose)** | Schwelle 2 px greift bei ~4,4 px kleinstem Tuft nicht; im 6×-Zoom stehen 1–2-px-Bueschel im Fernband |

**AD-Hebel fuer eine R4 (nicht mehr in dieser Lane — Supervisor-Stopp):**
1. **Krone aufbrechen:** keine durchgehende >= 3-px-Zeile oben; je 2–3 getrennte
   2-px-Inseln auf **verschiedenen Zeilen** (Hoehenversatz >= 2 px, Luecke >= 2 Texel);
   1-px-Zaehne auf 2 px verbreitern oder entfernen. Ziel: Zackenkamm statt Deckplatte.
2. **Fuss + Platzierung:** Fusszeile als 3-px-Trapez ohne 2-Zinken-Luecke, G-Band
   monoton (kein dunkel–hell–dunkel), im Feld mehr Hoehen-/Rotations-Jitter (>= ±25 %),
   sonst verschmelzen zwei Bueschel zur 12-px-Hecke.

**Bewertung dieser Lane (ehrlich):** technisch sind alle R3-Ziele messbar erreicht
(`single_px_spikes` 14 → **0**, `foot_rect_share` 1,0 → **0,0**, 2-px-Spitzen in der
Textur, Cull-Regel, 13 Vertragstests, Perf/Farb-/Dichte-Gates gruen) — der
AD-Gesamteindruck bleibt aber bei **3,7/5** (R2 3,7), weil die Kronenform im Bild
noch als Deckel liest. Kein Teil-PASS, keine Schoenrechnung.
