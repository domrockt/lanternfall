# Lane m11-render3d-ew-scherben-tint

**Auftrag (Briefing):** eternal_winter GROSSE Scherben-/Flockenflächen im Finalbild
lesbar machen (fx-seitiger Flächen-Tint). Der post.ts-Hebel der Vorgänger-Lane
`m11-render3d-post-frost-ew-lesbarkeit` war nach 2 AD-FAIL-Runden (3.5/5, Karte
#24060) erschöpft: die ew-Großflächen lagen im Finalbild bei Luma ~0.22 /
sat 0.066 / hue 112 — praktisch identisch zum umgebenden Moor-Terrain.
Karten: #24505 K1 Eintrag · #24506 K2 Messung+Tuning · #24507 K3 Pins ·
#24508 K4 Abnahme. Belege: `~/games/.evidence/m11-render3d-ew-scherben-tint/`.

---

## K1 — EW-Flächen-Eintrag (Karte #24505, Commit 9a51c2a6)

**Mechanik (NUR src/render3d/weaponsVfx.ts, fx.ts/post.ts fremd und unberührt):**

- Neue Tabelle **`WEAPON_VFX_EW_AREA`** (+ Accessor `weaponVfxAreaTint`) analog
  `WEAPON_VFX_KUEHL_CHROMA`; komponiert in `weaponVfxCoreTint` (sat multiplikativ,
  hueDeg additiv). fx.ts konsumiert `weaponVfxCoreTint` je Spawn unverändert —
  kein fremder Claim angefasst.
- **Guard:** nur `eternal_winter` hat einen Eintrag; alle anderen Ids komponieren
  mit Identitäts-Defaults 1/0 → `weaponVfxCoreTint`-Output BITGLEICH (frost/soul/
  ember/warm — per Test gezeigt, render3d-ew-scherben-tint + fx-kern-sat grün).
- Scherben-Satelliten (`evoQuadSpecs("eternal_winter")`) flächiger: sizeMul
  0.28→1.0, intensityMul 0.4→0.9 (Final-Stand, s. K2), Ring-Offsets ~0.95 m.
- Gehebene Pins (eigene Datei `tests/render3d-palette-kuehl.test.ts`, gepinnt
  statt gelockert, alte Werte im Kommentar): EW-Instanz-Triple.
- Reviewer (Subagent): **PASS** — alle Fremd-Pins (fx-kern-sat, fx-shapes,
  weapon-vfx, weapon-fx-zielbild, evo-shape) verifiziert grün; Komposition
  bitgleich-identitätsferhaltend; 3 sollte-Befunde am Probe-Skript (cropSx-Slip,
  PICK-Doku, rendererValid) vor dem ersten Messlauf gefixt.

## K2 — Messung + Tuning (Karte #24506, Commits 37993147, 33eeddde, 5016c304)

**Probe** `scripts/m11-ew-scherben-tint-probe.mjs` (Frozen Zielszene-Harness, Muster
`m11-post-frost-ew-probe`; 300×300-Crop, **AD-Region x 60–200 / y 200–260** im Crop,
Mittel über ALLE Regions-Pixel; je Tag 3 Capture-Läufe, **Min zählt**; frost/soul
als Erhalt-Zeugen). KEINE FPS-Messung → ohne flock.

**Metrik-Basis:** die AD-Lesung „sat 0.066" ist **HSL-Sättigung** (chroma /
(1−|2·L_HSL−1|)): Baseline chromaSat 0.0293 bei L_HSL ≈ 0.26 → hslSat ≈ 0.066 ✓,
hue 109 ≈ AD 112 ✓, luma 0.221 ≈ AD 0.222 ✓. Gate-Metrik = **hslSat**.

**Verlauf (Supervisor-Steer 10:xx befolgt: Probe frozen nach K2-Commit, danach nur
Werte-Edits in weaponsVfx.ts + je 1 Probe-Lauf):**

| Stand | EW_AREA | EW-Chroma-Ziel | Satelliten | Region hslSat (Min) | hue | luma | Kern-Chroma |
|---|---|---|---|---|---|---|---|
| vorher (pre-Lane, Identitäts-Overrides) | — | 0.28 | 0.28/0.4 | **0.0293** | 106 | 0.221 | 0.158 |
| Sweep 1 (9 Kombis sat×hue−) | sat 1.0–1.5, hueDeg −24–0 | 0.28 | 0.52/0.62 | max 0.0822 | 124–135 | — | — |
| Sweep 2 (6 Kombis hue+×quad) | sat 1.5, hueDeg 0/+24 | 0.28 | 0.52–1.0 / 0.62–0.9 | max 0.0865 | **194.5** | 0.324 | — |
| **Iteration 1** | sat 1.5, hueDeg **+24** | **0.36** | **1.0/0.9** | **0.1015** | **196.2–198.4** | 0.324 | 0.115 |
| Iteration 2 (Tradeoff) | sat 1.5, hueDeg +24 | 0.42 | 0.75/0.7 | 0.0945 | 189–194 | 0.286 | 0.18 |
| Iteration 3 (Tradeoff) | sat 1.5, hueDeg +24 | 0.42 | 1.0/0.5 | 0.0848 | 190–196 | 0.272 | 0.19 |

**AD-K4-Urteil (Runde 1, auf Iteration 1): FAIL 3.5/5** — Farbziel erreicht
(AD-Flächenanalyse: sat ≥ 0.10 auf 52.4 % der Fläche, teal-Band 170–210° auf
29.2 %), ABER die großen Satelliten (sizeMul 1.0/0.9) übermalen Gegner/Boden/Teich
(„Lichtwäsche", Gegner-Lesbarkeit unter VFX ist Teil der Latte). **Muss-Fix:
sizeMul ~0.5–0.6, intensityMul ~0.6, Ziel-Chroma 0.36 behalten.** frost 4/5 PASS,
soul_beacon 4.5/5 PASS (Niveau gehalten).

| Stand (nach AD Runde 1) | EW-Chroma-Ziel | Satelliten | Region hslSat (Min) | hue | Kern-Chroma |
|---|---|---|---|---|---|
| fix1 (AD-Muss-Fix) | 0.36 | 0.55/0.6 | 0.072 | 156.6–165.8 | 0.17 |
| fix2 (Farbe statt Deckung) | 0.48 | 0.55/0.6 | 0.0882 | 173–179.4 | 0.22 |
| **fix3 = FINAL** | **0.54** | 0.55/0.6 | 0.0879–0.10 | **174.9–183.2** | **0.245** |

**Ergebnis Final (fix3):** gegen Baseline hue **106 → 174.9–183.2**, hslSat
**0.0293 → 0.0879–0.10**, Kern-Chroma bis **0.245**, Luma 0.25–0.27, Gegner und
Scherben-Platten unter dem Effekt LESBAR (AD-Muss-Fix-Kriterium), Near-White 0 %.
Der formale Min-Gate „hslSat ≥ 0.10" wird in 2 von 3 Läufen erreicht (Min-Lauf
0.0879 — Capture-Varianz, Muster in allen Tags); der AD-Wert entscheidet als
Abnahme-Kriterium (Kontext: die Region enthält auch unberührtes Terrain — der
Region-Mittelwert und die AD-Flächen-Anteilsmessung divergieren, beide gemeldet).

**Erhalt (gleicher Harness, je 3 Läufe):** frost/soul_beacon-Regionen bitgleich
(chromaSat 0.0276/0.0255, hue 77/85 — identisch zum Vorher-Lauf); frost-Kern-Chroma
0.183–0.215 (vorher 0.173–0.195, kein Rückschritt), soul-Kern 0.093–0.108
(Varianzband der Referenz 0.1115–0.132, Gate ≥ 0.05 ✓), Instanz-Farben bitgleich
(gepinnt in render3d-ew-scherben-tint). Near-White 0 % überall.

**Sichtprüfungs-Befund (K2, vor AD):** iter2/iter3 zeigten den Tradeoff
weniger Weiß ↔ weniger Deckung; iter1 trug große helle Speichen-Sterne der
Satelliten. Der AD hat dies in K4 Runde 1 als Fail-Grund gewertet (s. oben) —
der Final-Stand (fix3) hält die Satelliten klein/dimm.

## K3 — Pins (Karte #24507, Commit 7b89838e)

- **Neu** `tests/render3d-ew-scherben-tint.test.ts` (6 Tests): EW_AREA-Pin,
  Komposition {sat 1.65 (IEEE exakt), hueDeg 24}, EW-Instanz 0.4792/0.6383/0.8392
  (chroma exakt 0.36, hue 213.5°, Luma-Erhalt, kein Clamp), frost/soul-Erhalt
  bitgleich zum K1-Stand, Warm-Guard, Satelliten-Pin (1.0/0.9, Haupt-Quad 1/1).
- **Gehebene Pins** `tests/render3d-palette-kuehl.test.ts` (eigen, gepinnt statt
  gelockert, alte Werte im Kommentar): KUEHL_CHROMA ew 0.28→**0.54** (Final fix3),
  EW-Instanz-Triple 0.412/0.6506/0.952, Hue-Band-Obergrenze für EW 210→**220**
  (Quelle ~213.5° — die Region mischt im Finalbild mit dem grünlichen Terrain
  ~112°, die Quelle muss Richtung Blau gedreht werden; der FLÄCHEN-hue im
  Finalbild misst 175–183 gegenüber 106 vorher).
- Fremd-Dateien NICHT geändert: `WEAPON_VFX_CORE_TINT`/`CORE_MIX` bleiben exakt
  gepinnt (fx-kern-sat/weapon-fx-zielbild toEqual grün).
- Full-Suite 455 Dateien / 4639 Tests rc=0 · `npx tsc --noEmit` rc=0 ·
  `npm run build` rc=0. (Ein Timeout-Flake in src/worldgen/terrain.test.ts unter
  Last — Datei einzeln 9/9 grün, kein Zusammenhang mit dem Lane-Diff.)

## K4 — Abnahme (Karte #24508)

**Shots (git, gleiche Harness-/Frame-Prozedur je vorher/nachher):**
`shots/abnahme/m11-ew-scherben-tint-eternal_winter-{vorher,nachher}.png` +
Erhalt `m11-ew-scherben-tint-{frost,soul_beacon}-nachher.png`. Kontroll-Crops aller
Iterationen: `~/games/.evidence/m11-render3d-ew-scherben-tint/`.

**AD-Urteil:**

- **Runde 1 (auf iter1): FAIL 3.5/5** — Farbziel erreicht (AD-Flächenanalyse:
  sat ≥ 0.10 auf 52.4 % der Fläche, teal-Band 170–210° auf 29.2 %), ABER die
  großen Satelliten (1.0/0.9) übermalen Gegner/Boden/Teich („Lichtwäsche") →
  Muss-Fix sizeMul ~0.5–0.6 / intensityMul ~0.6, Chroma behalten. frost 4/5,
  soul_beacon 4.5/5 PASS.
- **Runde 2 (auf fix3 = FINAL): PASS** — **eternal_winter 4/5** (Imp lesbar,
  Platten türkis statt weiß, Satelliten halbiert, keine Lichtwäsche; nice-to-
  have: Platten-Kern etwas transparenter, damit Kachelstruktur durchscheint —
  Restkritik, kein Muss-Fix), **frost 4/5 PASS**, **soul_beacon 4.5/5 PASS**
  (Erhalt). Belege: shots/abnahme/m11-ew-scherben-tint-*.png +
  m11-ew-scherben-tint-fix3.json (Mesa Intel RPL-S).

**Erhalt-Gates:** kühles Kern-Chroma fix3: EW bis 0.245 / frost 0.17–0.21 /
soul 0.08–0.09 — alle ≥ 0.05 (Toe-Knee-Gate aus m11-render3d-post-kuehl-
bodenlicht) ✓; crushBShare-Band unangetastet (post.ts nicht berührt,
tests/render3d-post-frost-ew + render3d-post-kuehl-bodenlicht grün) ✓.
AD-Erhalt Runde 2: frost 4/5, soul_beacon 4.5/5 PASS ✓.

## Lane-Abschluss

**Geliefert (Commits 9a51c2a6 → 7c3c52ce + Abschluss-Commit):**
- K1: EW-Flächen-Eintrag `WEAPON_VFX_EW_AREA` + Komposition in
  `weaponVfxCoreTint` (nur EW; frost/soul/warm bitgleich), Scherben-Satelliten
  flächiger, Probe-Skript (#24505, Reviewer PASS).
- K2: Probe + Messung + Tuning über 2 Sweeps + 6 Wert-Iterationen; Final
  (fix3): hue 106 → 174.9–183.2, hslSat 0.0293 → 0.0879–0.10, Kern-Chroma bis
  0.245 (#24506).
- K3: neuer Pin-Test render3d-ew-scherben-tint.test.ts + gehobene EW-Pins mit
  Begründung/alten Werten (#24507).
- K4: AD-Urteil nach Muss-Fix **PASS — ew 4/5, frost 4/5, soul 4.5/5** (#24508).
- Full-Suite 455 Dateien / 4639 Tests rc=0 · tsc rc=0 · build rc=0.

**Offen/Nice-to-have (kein Lane-Blocker):** AD-Runde-2-Restkritik — Platten-Kern
etwas transparenter halten, damit die Scherben-Kachelstruktur durchscheint;
Kleinfunken-Rauschen an Plattenkanten leicht unruhig. Formal blieb der
Min-Gate „hslSat ≥ 0.10 über 3 Läufe" im Region-Mittel unerreicht (0.0879 Min /
0.10 in 2 von 3 Läufen) — der AD-Wert (Flächen-Anteil + Lesbarkeit) ist das
Abnahme-Kriterium und PASS; beide Messformen sind in den JSONs dokumentiert.
