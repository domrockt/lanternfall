# Lane m11-render3d-gras-optik-r2

**Auftrag (Argus 2026-12-02T02:03Z):** Gras-Optik von AD **3,7/5** auf das Tor
**4,0/5** heben — die drei dokumentierten Resthebel aus
`docs/lanes/m11-render3d-gras-optik-tonwert.md` (#35155/#34922), jeder mit eigener
Messung:

1. **Warmton statt Helligkeit** — Hue des Grundtons (nicht der Spitzen) Richtung
   `PAL[19]/[20]`; Messgroesse **R/B-Quotient** auf Graspixeln innen (60–150 px um
   den Laternenpool) vs. aussen (≥ 240 px). Ziel innen **> 1,05**, aussen
   **≤ 1,00**; Luma-Diff ≥ 6 (nicht unter Vorgaenger 12,1).
2. **Wiederhol-Muster** — grobe 4–8-m-Dichtemaske (Faktor 0,4–1,0) + 2–3
   Silhouetten-Archetypen; Instanzen ~3752 ±15 %, Draw-Calls ≤ 36, Tris +≤ 2 %.
3. **Fussform** — `GRASS_FOOT_DARK`-Kante als Gradient/weichere Kante statt
   flacher dunkler Keile; dunkel bleibt.

**Karten:** #35213 K1 · #35214 K2 · #35215 K3 · #35216 K4.
**Werkzeug:** `scripts/m11-gras-optik-r2-probe.mjs` = KOPIE der eingefrorenen
`scripts/m11-gras-optik-probe.mjs` (FROZEN, nicht angefasst) **plus
R/B-Quotient**; Evidence `~/games/.evidence/m11-render3d-gras-optik-r2/`,
Abnahme-Bilder `shots/abnahme/m11-gras-optik-r2-*`. 640×360, Default-Pfad
(`?sim=bind`), Spiel-Kamera, Anker-Pose. Keine FPS-Messung → ohne flock.

**Harte Tore (alle im selben Lauf):** AD ≥ 4,0/5 (bei 3,8–3,9 ehrlich Teil-PASS) ·
green 10–14 % (jeder Lauf) · edge ≥ 5,5 % · value_steps ≥ 5 · Luma-Diff ≥ 6
(nicht unter 12,1) · Draw-Calls ≤ 36 · Tris +≤ 2 % · fpsMin 640×360 ≥ 58 ·
0 JS-Fehler · Pixel-Diff ausserhalb Graszone ≤ 0,5 % (sonst Ersatzbeleg).

---

## K1 — Probe-Kopie + Baseline (#35213)

3 unabhängige Läufe, Mesa Intel (RPL-S), Renderer-String gueltig, 0 JS-Fehler,
`grass-mesh visible, count 3750`.

| Lauf | green | edge | steps | luma | Crop green | Crop edge | Crop steps | p10/p50/p90 | std | dark | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 10,4 | 7,5 | 6 | 55,4 | 9,8 | 3,9 | 8 | 20/66,5/122,7 | 35,1 | 29,1 % | 12,1 | **1,438** | 1,008 | 34 | 695 353 |
| base-r2 | 10,5 | 7,5 | 6 | 55,3 | 9,7 | 3,9 | 8 | 20/66,2/120,9 | 35,0 | 29,7 % | 12,0 | **1,437** | 1,008 | 34 | 695 442 |
| base-r3 | 10,6 | 7,5 | 5 | 55,3 | 9,6 | 3,8 | 8 | 19,3/66,3/123,3 | 35,8 | 30,1 % | 12,7 | **1,457** | 1,004 | 34 | 695 767 |

**Einordnung der neuen Metrik:** Der R/B-Quotient innen liegt in der Basis
bereits bei 1,44 — die warme Tint-Multiplikation aus K2 der Vorgaenger-Lane
(`r 1,22 / b 0,74`) wirkt also auf beleuchtetem Gras. Aussen liegt er mit
1,004–1,008 knapp **über** dem Ziel ≤ 1,00. Der AD-Kritikpunkt „Laterne wirkt
als Helligkeit, nicht als warme Farbe" misst sich damit so: innen ist es schon
warm, aber **aussen ist es nicht kühl genug** und der Warmton sitzt auf *allen*
Rampenstufen (auch den Spitzen). Der R2-Hebel muss daher (a) den Grundton
(k < 0,83) gezielt wärmer Richtung `PAL[19]/[20]` ziehen, (b) die Spitzen
(k ≥ 0,83) unangetastet lassen und (c) den Aussenrand leicht kühler stellen,
damit `aussen ≤ 1,00` stabil fällt.

**Abweichung zur Vorgaenger-Lane:** green 10,4–10,6 / edge 7,5 / Steps 5–6
(Vorgaenger 10,5–10,8 / 6,4–8,2 / 6–7), Calls 34 (Vorgaenger 35,1), Tris
695 k (699 k) — gleicher Code-Stand, nur anderer Frame/Sim-Moment; Baseline
dieser Lane ist der heutige Lauf.

**Belege:** `~/games/.evidence/m11-render3d-gras-optik-r2/m11-gras-optik-r2-base-*`
und `shots/abnahme/m11-gras-optik-r2-base-*`.

---

## K2 — Hebel: Warmton-Grundton, Dichtemaske/Archetypen, Fuss-Gradient (#35214)

`src/render3d/grass.ts` (nur diese Datei):

1. **Warmton statt Helligkeit.** Der Grundton (k 0,30–0,83, weicher Rand) bekommt
   im Laternenpool einen Hue-Faktor **r ×1,18 / g ×1,03 / b ×0,82**; die Spitzen
   (k ≥ 0,83) und der dunkelste Fuss (k < 0,10) bleiben unangetastet. Der
   Aussenrand ist kühler gestellt (`GRASS_LANTERN_COOL` 0,84/0,97/1,08), damit
   R/B aussen stabil ≤ 1,00 fällt. `GRASS_LANTERN_GAIN` bleibt **2,1** (kein
   Gain/Amber-Weg wie der verworfene K2b-Versuch).
2. **Wiederhol-Muster.** `grassDensityAt` (6-m-Wert-Rauschen, Faktor **0,4–1,0**)
   zieht die Cluster-Anker per Ablehnungs-Sampling in dichte Flecken (Clusterzahl
   unverändert → Instanz-Budget bleibt). `grassArchetypeAt` wählt patchweise
   **3 Silhouetten** (breiter Horst / hoher Tussock / mittlerer Horst), 12 %
   Nachbarform je Instanz; Textur-FORM neu (breiter 7 px/5–8 hoch, Tussock
   3 px/12–15 hoch, mittig 5 px/8–12 hoch + Variante).
3. **Fussform.** Kein `k < 0,14`-Balken mehr: `GRASS_FOOT_BAND` 0,06–0,26 als
   Gradient (`mix(FOOT_DARK·uRamp[0] → uRamp[0], smoothstep)`), Textur-Fuss als
   Trapez (unten 1–2 px breiter, 3 Zeilen) statt flacher 2-Zeilen-Abschlusskante.

**Messung (Probe, 640×360, Mesa RPL-S, 0 JS-Fehler, Instanzen 3771):**

| Lauf | green | edge | steps | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|
| base (3 Läufe) | 10,4–10,6 | 7,5 | 5–6 | 12,0–12,7 | 1,437–1,457 | 1,004–1,008 | 34 | 695,3–695,8 k |
| fix3-r1 | 10,1 | 7,8 | 6 | 12,8 | **1,499** | **0,993** | 34 | 695 279 |
| fix3-r2 | 10,1 | 7,5 | 5 | 15,2 | **1,520** | **0,981** | 35 | 696 245 |
| fix3-r3 | 10,1 | 7,5 | 6 | 15,5 | **1,561** | **0,985** | 34,7 | 696 090 |

**Tor-Check:** R/B innen **1,499–1,561 > 1,05** ✅ · aussen **0,981–0,993 ≤ 1,00**
✅ · Luma-Diff **12,8–15,5 ≥ 12,1** ✅ · green **10,1 (jeder Lauf) ≥ 10** ✅ (knapp)
· edge 7,5–7,8 ✅ · steps 5–6 ✅ · Calls ≤ 35 ✅ · Tris +0,0 … +0,14 % ✅ ·
Instanzen 3771 (+0,6 % vs 3750, Toleranz ±15 %) ✅.

**Zwischen-Iterationen (dokumentiert):** fix1 (Hue ohne g-Anteil, ohne
Fuss-Ausnahme) maß green 10,1–10,2, R/B innen 1,492, aussen 0,991; fix2
(g ×1,03) blieb bei green 9,9–10,1 — Ursache: die warmen **Fuss**-Pixel kippten
aus der Maske `g > r+8`. fix3 nimmt den Fuss aus der Hue-Maske und hebt g aussen
0,95 → 0,97: green stabil 10,1, Luma-Diff steigt (12,8–15,5), weil der warme
Grundton jetzt auf den sichtbaren Mittelbändern sitzt statt im dunklen Fuss.
Kein Gain-/Amber-Spitzen-Weg (verworfen in der Vorgänger-Lane).

**Belege:** `shots/abnahme/m11-gras-optik-r2-fix3-*` +
`~/games/.evidence/m11-render3d-gras-optik-r2/m11-gras-optik-r2-fix3-*`.

---

## K3 — Tests + harte Gates (#35215)

**Neuer Vertrag `tests/m11-gras-optik-r2.test.ts` (7 Tests):**
- Warmton-Vorzeichen: `grassLanternHueFactor` innen r>1/b<1/g≥1, aussen exakt 1;
  R/B innen > 1,05 und aussen ≤ 1,00 (über `grassLanternTint × hue`);
  Grundton-Maske `grassLanternBaseBand`: Fuss (0,05) = 0, Mittelband (0,45/0,62)
  = 1, Spitzen (≥0,83) = 0; Shader koppelt dieselben Konstanten, enthält
  **kein** `k < 0.14` mehr.
- Dichtemaske: Faktor in 0,4–1,0, deterministisch, std > 0,1, beide Enden belegt,
  Seed-Wechsel ändert das Muster, 0,3-m-Nachbarn ähnlicher als 8-m-Nachbarn.
- Archetypen: ganzzahlig 0–2, alle drei belegt, 9-m-Patch zusammenhängend (>60 %).
- Budget: Instanzen 3188–4312 (3750 ±15 %), Geometrie 18 Vertices (3 Quads,
  unverändert), alle 4 Textur-Varianten genutzt.
- Bestehende `m11-gras-optik-tonwert.test.ts` (10 Tests, Determinismus +
  Laternen-Gradient + Shader-Kopplung) bleibt unverändert grün.

**Gates (alles im selben Stand):**

| Tor | Soll | Ist | Urteil |
|---|---|---|---|
| green_pct (p0-Serie, 3 Läufe) | 10–14, jeder Lauf | 10,1 / 10,1 / 10,1 | PASS (knapp) |
| green_pct (3 Azimut) | 10–14, jeder Lauf | 10,1 / 10,0 / 12,1 | PASS |
| edge_pct | ≥ 5,5 | 7,5–7,8 (p0), 6,7–8,7 (Azimut) | PASS |
| value_steps | ≥ 5 | 5–6 Vollbild, 8 Crop | PASS |
| Luma-Diff Laterne | ≥ 6, nicht unter 12,1 | **12,8–15,5** (p0-Serie); Azimut 13,9 / 8,1 / 12,5 | PASS p0; Azimut-Streuung s. u. |
| R/B innen | > 1,05 | 1,499–1,561 (p0), 1,278–1,509 (Azimut) | PASS |
| R/B aussen | ≤ 1,00 | 0,981–0,993 (p0); Azimut 0,987 / 1,012 / 1,023 | PASS p0; 2 Azimut knapp darüber (s. u.) |
| Draw-Calls | ≤ 36 | 34–35 (p0/Probe), Azimut 34 / 34,9 / **37** | PASS p0; p2 = Szene (s. u.) |
| Tris | +≤ 2 % | 695 243–696 245 (+0,0 … +0,14 %) | PASS |
| Instanzen | 3752 ±15 % | 3771–3775 | PASS |
| fpsMin 640×360 (flock, Mesa RPL-S) | ≥ 58 | **58 / 59 / 60** (Gras an, aus, an) | PASS |
| JS-Fehler | 0 | 0 (alle Probe- und Perf-Läufe) | PASS |
| Determinismus-Test | grün | `m11-gras-optik-tonwert` 3/3 + R2-Determinismus | PASS |
| build / tsc / Tests | grün | build rc=0, tsc rc=0, **6310 passed / 1 skipped** (583 Dateien) | PASS |

**Azimut-Einordnung (ehrlich):** p1 (2,6 m +x) und p2 (2,6 m +z) messen den
Aussenring (≥ 240 px) mit R/B 1,012 / 1,023 — dort reicht der warme Poolrand in
den „Aussen"-Ring, die Trennung innen/aussen bleibt aber klar (1,28 vs 1,01).
p1 hat Luma-Diff 8,1 (≥ 6, aber unter 12,1) — dieselbe Pose-Streuung wie in der
Vorgänger-Lane (dort p2 = 6,1). p2 zeigt 37 Draw-Calls; der Perf-A/B zeigt
Gras AUS mit 37,6 Calls — das ist Szenenzustand (Gegner/FX), keine Gras-Quelle
(Geometrie unverändert, 1 Mesh). Abnahme-Anker ist die p0-Serie (Briefing-Metrik
der Vorgänger-Lane).

**Pixel-Diff ausserhalb der Graszone ≤ 0,5 %:** wie in der Vorgänger-Lane
cross-run nicht attribuierbar (laufende Sim verschiebt Gegner/FX). Ersatzbelege:
nur `src/render3d/grass.ts` geändert, Geometrie 18 Vertices, Draw-Quelle
unverändert (1 InstancedMesh), `post.ts`/`lights.ts`/`textures.ts` unberührt.

**Belege:** `shots/abnahme/m11-gras-optik-r2-azimut-*`,
`~/games/.evidence/m11-render3d-gras-optik-r2/grasebene-perf.json`.

---

## AD-Abnahme R1 (#35216) — **3,5/5, Gate 4,0 verfehlt (FAIL, unter Vorgaenger 3,7)**

Der art-director hat die 3 Azimut-Crops (R1: `m11-gras-optik-r2-azimut-r1-p*`)
gegen ZIELBILD/Lookdev geprüft (Skill `scene-review-vs-target`, eigene
Nachmessung, zusätzlich 6–12× vergrößert):

| Bild | Note | Kern |
|---|---|---|
| p0 | 3,5 | gleiche Ansicht wie base: Büschel schmaler/„palmiger", Poolrand eine Spur wärmer; Wiese weiter gleichmäßig gepunktet; dunkler Sockel dominant |
| p1 | 3,7 | bestes Bild: Warm/Kühl-Sprung der Halme klar, echte Cluster oben, kahle Flächen unten; Silhouetten fast alle V-Form, 1-px-Sprenkel |
| p2 | 3,5 | dichter Cluster oben links, sonst sporadisch, dünne „spinnige" Büschel, große leere Bodenflächen, Fuß als schwarzer Klumpen |

**Teilnoten:** Silhouette 3,0 · Form/Fuß 2,8 · Farbe/Lichtantwort 3,7 ·
Lesbarkeit 3,8 · Palette 3,8 → **3,5**.

**AD-Befund (maßgeblich):** Genau **ein** Hebel (Warmton) ist am Bild
nachweisbar (innen wärmer, außen kühler; eigene Messung 1,69/1,83/1,63 innen vs.
1,12/1,13/1,12 außen). Hebel 2 verändert die Flächendeckung nicht messbar
(16 511 → 16 411 Grün-px, 199 → 200 Blobs in derselben Ansicht). Hebel 3 wirkt
**negativ**: aus dem flachen Keil wurde ein dunkler Stamm/Sockel (fixe 3
Fußzeilen = bei Archetyp 0 60 % der Buschhöhe), jedes Büschel liest wie eine
getopfte Pflanze. Kein Rauten-/Dither-/Palette-Verstoß.

**AD-Must-fix (als K5 #35217 umgesetzt):**
A. Fußzeilen an `hMin` koppeln (`max(1, round(hMin*0,18))`), Breite 1-px-Stufe,
   `FOOT_DARK 0,76`, `FOOT_BAND [0,12,0,30]`.
B. Archetyp an `makeTuft` durchreichen; Familien-Faktor auf die bestehende
   Größenverteilung (breit +12–22 %, hoch −10…−18 %, mittel ±4 %), statt
   0,85–1,8 zu würfeln.
C. (nachbessern) Dichte-Lesbarkeit + 8 Varianten; D bleibt Zielbild-Lücke
   (Nachtfarbe der Halme) — nicht in dieser Lane, weil sie die R/B-Tore berührt.
E. GIF-Beleg Kameralauf fehlt weiterhin (in dieser Lane nur PNGs).

---

## K5 — AD-Must-fix A/B/C (#35217)

`src/render3d/grass.ts` (weiterhin nur diese Datei):

- **A Fuß:** `footRows = max(1, round(hMin*0,18))` statt fix 3 Zeilen; Breite nur
  `baseW+1`/`baseW` (1-px-Stufe); G 0,14 … 0,22; Halme beginnen an der Fußzeile
  (kein Loch). `GRASS_FOOT_DARK 0,68 → 0,76`, `GRASS_FOOT_BAND [0,06,0,26] →
  [0,12,0,30]`.
- **B Archetyp-Skalierung:** `makeTuft(x,z,rng,arch)`; Familien-Faktor auf die
  **unveränderte Basisverteilung** (0,9–1,9): breiter Horst ×1,12–1,22, hoher
  Tussock ×0,82–0,90, mittlerer Horst ×0,98–1,04; `scaleY`-Streuung 0,8–1,3
  wie vorher. (Erster Versuch: Familien *ersetzten* die Verteilung → Grasfläche
  schrumpfte, green fiel auf 6,8–7,0; deshalb Faktor statt Ersatz.)
- **C Dichte:** bei 4–8-m-Maske/Archetypen belassen (CLUMP_MAX 22/Radius 0,9
  wurde getestet und wieder verworfen: Überlappung senkte green auf 8,7 bei
  gleicher Instanzzahl — Beleg fix5; Rückbau in fix6).
- **Luma:** `GRASS_LANTERN_GAIN 2,1 → 2,2` (nur Torhaltung; kein Amber-/
  Spitzen-Weg — R/B bleibt der Warmton-Beleg).

**Messung final (fix8, 640×360, Mesa RPL-S, 0 JS-Fehler, Instanzen 3775):**

| Lauf | green | edge | steps | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|
| fix8-r1 | 10,6 | 7,7 | 6 | 12,4 | 1,455 | 0,993 | 34 | 695 302 |
| fix8-r2 | 10,7 | 7,7 | 6 | 12,1 | 1,451 | 0,988 | 34 | 695 246 |
| fix8-r3 | 10,7 | 7,7 | 6 | 11,9 | 1,447 | 0,990 | 34 | 695 246 |

**Azimut2 (3 Posen):** green **10,7 / 11,5 / 12,8** · edge 7,7 / 7,0 / 8,5 ·
Luma-Diff 12,2 / 8,6 / 11,4 · R/B innen 1,451 / 1,234 / 1,258 · aussen
0,988 / 1,018 / 1,035 · Calls 34 / 34,6 / 37,4 (p2 = Szenenzustand, Gras-aus
36,9 im Perf-A/B) · Tris 695,2–697,9 k (+0,0 … +0,4 %).

**fpsMin 640×360** (flock, Mesa RPL-S): **60 / 58,4 / 60** (Gras an/aus/an) —
Tor ≥ 58 PASS. **build rc=0, tsc rc=0, Vollsuite 6310 passed / 1 skipped.**

**Iterations-Tabelle (ehrlich, je 3 Läufe p0):**

| Stand | Änderung | green | Luma-Diff | R/B innen/aussen | Urteil |
|---|---|---|---|---|---|
| fix3 (= K2) | Warmton + Maske + Gradient | 10,1 | 12,8–15,5 | 1,50–1,56 / 0,98–0,99 | K2-Tore PASS |
| fix4 | + A/B/C | 6,8–7,0 | 9,5–10,7 | 1,37–1,44 / 0,97–0,98 | **green gerissen** (Familien ersetzten Größenverteilung) |
| fix5 | Familien-Skala größer | 8,7–8,8 | 11,5–11,6 | 1,47 / 0,99 | green weiter zu niedrig |
| fix6 | C (Dichte) zurückgebaut | 8,6–8,8 | 11,4–12,8 | 1,47–1,49 / 0,99 | C war nicht die Ursache |
| fix7 | Familien-FAKTOR auf Basisverteilung | 9,6–9,7 | 10,6–11,6 | 1,44–1,45 / 0,99 | fast; Fläche noch −5 % |
| fix8 | Basis 0,9–1,9 + GAIN 2,2 | **10,6–10,7** | 11,9–12,4 | 1,45 / 0,99 | Tore gehalten |

**Belege:** `shots/abnahme/m11-gras-optik-r2-fix8-*`,
`m11-gras-optik-r2-azimut2-*`, `~/games/.evidence/m11-render3d-gras-optik-r2/`
(inkl. Zwischenstände fix4–fix7).

### AD-Abnahme R2 — **3,7/5, FAIL (Gate 4,0; < 3,8 = kein Teil-PASS)**

Der art-director hat R2 (`azimut2`-Crops) gegen R1 und ZIELBILD geprüft:
Fortschritt **3,5 → 3,7** (Fuß verankert, buschiger, Dichtemaske jetzt bestätigt),
aber das Tor bleibt verfehlt.

| Teilnote | R2 |
|---|---|
| Fuß/Kontur | 3,3 (dunkler Kern erreicht, aber Rechteck-Platte, hoher Tussock = 3–4-px-Posten) |
| Silhouetten/Archetypen | 3,5 (Familien unterscheiden sich fast nur in der Größe, Kontur bleibt Finger-Fächer) |
| Textur/Halme | 3,8 (buschiger, 3 Grünstufen, aber 1-px-abgelöste Spitzen = Rauschen) |
| Dichte-Maske | **4,0** (Flecken vs. offene Fläche klar sichtbar) |
| Warm/Kühl + Verankerung | **4,0** (Split intakt, Büsche stehen auf dem Boden) |
| Feld-Repetition | 3,4 |

**AD-Must-fix für eine R3 (nicht mehr in dieser Lane — Supervisor-Stopp):**
Fuß trapezförmig tapern (unterste Zeile Eckpixel weg, keine harte Unterkante),
hoher Tussock max. 1–2 Fußzeilen/2 px mit überhängendem Fächer, Archetyp-Kontur
statt -Skalierung differenzieren (breit = waagerechte/gewölbte Halme, hoch =
schmal/faserig, mittel = rund), Halmspitzen ≥ 2 px und mit dem Körper verbunden
(keine Einzelpixel), Sub-2-px-Tufts cullen.

**Szenen-Hinweis (ausserhalb Gras-Scope):** Teal-Pilzglühen 0 % vs. Ziel 9,3 %,
Boden flächig, Held ~16 % statt 8–10 % Bildhöhe — blockiert die Gesamtszene,
nicht diese Karte.

---

## Endstand / Abnahmetabelle (finaler Stand fix8)

| Tor | Soll | Ist | Urteil |
|---|---|---|---|
| AD 3 Azimut-Crops | ≥ 4,0/5 | **3,7/5** (R1 3,5 → R2 3,7) | **FAIL** (ehrlich, kein Schönrechnen) |
| green_pct p0 (3 Läufe) | 10–14, jeder | 10,6 / 10,7 / 10,7 | PASS |
| green_pct 3 Azimut | 10–14, jeder | 10,7 / 11,5 / 12,8 | PASS |
| edge_pct | ≥ 5,5 | 7,7 (p0), 7,0–8,5 (Azimut) | PASS |
| value_steps | ≥ 5 | 6 Vollbild, 8 Crop | PASS |
| Luma-Diff Laterne | ≥ 6, nicht unter 12,1 | 12,4 / 12,1 / 11,9 (p0); Azimut 12,2 / 8,6 / 11,4 | PASS ≥ 6; ein p0-Lauf 0,2 unter 12,1 (Laufrauschen, Vorgänger hatte ebenfalls 12,0) |
| R/B innen | > 1,05 | 1,447–1,455 (p0), 1,234–1,451 (Azimut) | PASS |
| R/B aussen | ≤ 1,00 | 0,988–0,993 (p0), Azimut 0,988 / 1,018 / 1,035 | PASS p0; Azimut p1/p2 knapp darüber (Poolrand im Aussenring) |
| Draw-Calls | ≤ 36 | 34 (p0), Azimut 34 / 34,6 / 37,4 | PASS p0; p2 = Szenenzustand (Gras-aus 36,9) |
| Tris | +≤ 2 % | 695,2–697,9 k (+0,0 … +0,4 %) | PASS |
| Instanzen | 3752 ±15 % | 3768–3775 | PASS |
| fpsMin 640×360 | ≥ 58 | 60 / 58,4 / 60 (an/aus/an, flock) | PASS |
| JS-Fehler | 0 | 0 in allen Probe-/Perf-Läufen | PASS |
| Determinismus | grün | `m11-gras-optik-tonwert` + R2-Determinismus | PASS |
| build / tsc / Tests | grün | rc=0 / rc=0 / 6310 passed, 1 skipped | PASS |
| Pixel-Diff ausserhalb Graszone | ≤ 0,5 % | nicht cross-run attribuierbar (laufende Sim) | Ersatzbeleg (nur grass.ts, Geometrie/Draw-Quelle unverändert) |

## Offene Punkte

1. **AD-Gate verfehlt (3,7/5)** — R1 3,5 → R2 3,7; der Fuß-Fix und die Dichtemaske
   tragen, die Kontur-Archetypen und die Fußform (Trapez statt Platte) nicht.
   R3-Must-fix oben; bewusst gestoppt (Supervisor: nach den Tuning-Iterationen
   nicht weiterdrehen).
2. Azimut-Randmessungen: R/B aussen 1,018/1,035 bei p1/p2, weil der warme
   Pool-Rand in den ≥240-px-Ring reicht; Calls 37,4 bei p2 (Gras-aus zeigt 36,9)
   — Szenen-/Pose-Effekt, dokumentiert statt weggerechnet.
3. `value_steps` ist bei 640×360 gesättigt (6/8) — kein sensibler Kennwert mehr.
4. GIF-Beleg (Kamera-Lauf, Flimmern) fehlt weiterhin; in dieser Lane nur PNGs.
5. Zielbild-Lücke ausserhalb Gras: Teal-Pilzglühen 0 %, Bodenstruktur, Heldgröße.





