# Lane m11-look-lut-reaktivierung — Hebel 3, zweite Chance auf neuer Basis

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skills `hd2d-look-ladder`, `vorbild-zuerst`), Messen mit `python3 ~/games/.tools/lookmetrics.py`.
Vorbild-Bild dieser Bewertung: `~/games/.lookdev/shots/lookdev-stage3.png` (LUT-Stand, NICHT das KI-Zielbild).

**Anlass:** K4 der Lane `m11-look-paletten-lut` hat den LUT-Bau als technisch abnehmbar
belegt, aber AD nur 2,0/2,5 erreicht — die **Basis** war zu hell/flach (Luma 52,5, flat_run 45,2 %).
Empfehlung: Default `?lut=0`, Reaktivierung sobald Hebel 1 (Lichtung/Relief) und Hebel 2
(Toon-Lichtbänder) die Basis auf Luma ~33-39 mit Relief bringen. Beide Hebel sind inzwischen
gemergt; diese Lane prüft die Reaktivierung, **ohne** am LUT, an der Palette oder an `post.ts` zu drehen.

---

## K0 — Basis-Check (Verify-first, Produktionsdateien unberührt)

### Belege, dass Hebel 1 und 2 in der Basis stecken

```
$ git log --oneline HEAD | grep -i "lichtung\|toon"
72dd85bd7 Merge branch 'm11-look-toon-lichtbaender-rest'
70b82638c Merge branch 'm11-look-lichtung-komposition-r2'
61d6fd67b merge-merge-m11-look-lichtung-komposition-r2: Kontroll-Screenshots (fast-path)
```

Beide Merges sind Vorfahren von HEAD (`git merge-base --is-ancestor 61d6fd67b HEAD` = 0,
`72dd85bd7` = 0). Der Anti-Hunger-Fall des Briefings (Merge fehlt) ist damit nicht eingetreten.

### Messaufbau (fixiert VOR der Messung)

| Punkt | Festlegung |
|---|---|
| Echter Pfad | `src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1` (`+&lut=0`) |
| Auflösung | 1280×720 (`setResolution(1280,720)`), Welt-Canvas ohne HUD/DOM (Statuszeile + Overlay-Canvas aus) |
| Seeds | 90210 (Repo-Default), 90211, 90212 — `simSource.ts` nur im Browser per Route-Interception gepatcht |
| Frame | Echtzeit-rAF bis `simSource.animTime()` ≥ 14 s; Determinismus-Nachweis separat in K1 (900 synthetische Frames, Diff 0,00 %) |
| Metrik | `python3 ~/games/.tools/lookmetrics.py` (unverändert) |
| Probe | `scripts/m11-look-lut-probe.mjs` (Werkzeug der Palette-Lane, unverändert) |
| Belege | `~/games/.evidence/m11-look-lut-reaktivierung/lut0-seed*.png`, `base-lut0-seed90210*.png` |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader ✓ |
| JS-Fehler | 0 in allen 3 Läufen |

### Ist-Zahlen Basis `?lut=0` (3 Seeds, Welt ohne HUD)

| Seed | palette_pct | luma_mean | flat_run_pct | value_steps | edge_pct | warm_pct | green_pct |
|---|---|---|---|---|---|---|---|
| 90210 | 0,0 | 33,0 | 0,0 | 5 | 7,7 | 2,7 | 12,6 |
| 90211 | 0,0 | 33,4 | 0,0 | 5 | 8,0 | 2,5 | 13,7 |
| 90212 | 0,0 | 33,4 | 0,0 | 5 | 8,1 | 2,5 | 13,7 |

`drawCalls` 39 (Echtzeit-Frame), `enemyCount` 1024, `jsMs.avg` ≈ 1,6 ms.

**Band-Check des Briefings:** Luma 30–48 → **33,0–33,4 PASS** (vor Hebel 1/2: 56,2 / mit LUT 52,5).
Relief „flat_run deutlich unter 45" → **0,0 PASS** (vorher mit LUT 45,2; ohne LUT 0,0 bei edge 1,2 —
jetzt edge 7,7–8,1, d. h. die Fläche hat echte Kanten statt Sticker-Details).
`value_steps` 5 (≥ 4). Die Basis ist damit im Korridor → **LUT darf geprüft werden, ohne an ihm zu drehen.**

Hinweis: `warm_pct` liegt auf der Basis bei 2,5–2,7 (unter dem Gate 4–12) — das warme Band
entsteht erst durch den LUT (K1) bzw. den Laternenpool; kein Defekt der Basis.

---

## K1 — A/B `?lut=0` vs `?lut=1` auf derselben Basis

### Deterministischer Frame (Pixel-Diff)

Werkzeug: `~/tmp/lut-ab.mjs` (Wegwerf-Messung der Lane `m11-look-lut-default-aus`, nicht im Repo;
synthetische rAF-/`performance.now`-Uhr, **900 Frames** je Ladung → identische Sim-Kette).
`scripts/m11-look-lut-probe.mjs` reicht für den Diff **nicht**: zwei Echtzeit-Ladungen treffen
verschiedene Sim-Zustände (12,85 % Diff bei identischer Optik, Messung der Vor-Lane).

| Paar | diffuse Pixel | Anteil | max Kanal-Diff |
|---|---|---|---|
| default vs. default (Determinismus-Kontrolle) | 0 / 921 600 | **0,00 %** | 0 |
| default (ohne Query) vs. `?lut=0` | 0 / 921 600 | **0,00 %** | 0 |
| **`?lut=0` vs. `?lut=1`** | 921 587 / 921 600 | **99,9986 %** | 183 |

Alle vier Ladungen: `animTime` 15,00 s, `enemyCount` 1024, `drawCalls` **37**, 0 JS-Fehler,
`rendererValid` true. `__lf3dPost.lutOn` = 0/0/0/1. **Default ist `?lut=0` (bitgleich), `?lut=1` ist der Opt-in.**

### lookmetrics (3 Seeds, Welt ohne HUD, 1280×720)

| Metrik | `?lut=0` (3 Seeds) | `?lut=1` (3 Seeds) | Lookdev Stufe 3 | Gate | Urteil |
|---|---|---|---|---|---|
| `palette_pct` | 0,0 | **100,0** | 100,0 | 100 | **PASS** |
| `luma_mean` | 33,0–33,4 | **34,2–34,3** | 32,5 | 30–48 | **PASS** |
| `value_steps` | 5 | **5** | 3 | ≥ 4 | **PASS** |
| `warm_pct` | 2,5–2,7 | **6,4–6,5** | 7,7 | 4–12 | **PASS** |
| `flat_run_pct` | 0,0 | **14,2–14,8** | 3,2 | ≤ 15 | **PASS** (Rest = Matsch-Lichtung) |
| `edge_pct` | 7,7–8,1 | **9,1–9,2** | 4,2 | — | mehr Kanten (Hebel 1) |
| `green_pct` | 12,6–13,7 | **45,0–45,4** | 38,5 | — | Moosfläche liest grün |
| `focal_ratio` | 1,41–1,49 | **1,20–1,21** | 1,21 | — | trifft das Vorbild exakt |
| Rot-Anteil (lockere Maske) | 0,19 % | **1,53 %** | — | ≥ Vorher − 2 pp | **PASS** (LUT macht Rot erst rot) |
| Draw-Calls | 37 | **37** | — | +0 | **PASS** |
| JS-Fehler | 0 | **0** | — | 0 | **PASS** |

Dither bleibt 0,01 (`LUT_DITHER`, unverändert) → kein 4×4-Gitter (AD-Befund R1 der Palette-Lane war 0,03);
im deterministischen Frame visuell geprüft, keine Rasterstruktur.

**Befund K1:** Auf der neuen Basis liefert derselbe LUT-Bau **alle** Zahlen-Gates des Briefings
(palette 100, Luma 34, value_steps 5, warm 6,5, flat_run 14,5 ≤ 15) — genau wie die K4-Übergabe
der Palette-Lane es vorhergesagt hat. Die Luma-Kluft von 52,5 → 34,2 kommt allein aus Hebel 1/2.

### Kontaktbogen (VORHER | NACHHER | Vorbild)

`shots/abnahme/m11-look-lut-reaktivierung-ab.png` — `?lut=0` (luma 33,4 / flat 0,0),
`?lut=1` (34,2 / 15,1), Vorbild Lookdev Stufe 3 (32,5 / 3,2), je 640×360 aus dem 1280×720-Beleg.
Sichtbefund: `?lut=1` übernimmt die Vorbild-Palette (dunkles Moosgrün ringsum, Rost-Lichtung,
blau-graue Requisiten), `?lut=0` bleibt entsättigt/graubraun mit 0 % Palettentreue.
Die Lichtung ist mit LUT die einzige große Fläche (daher flat_run 14,5); sie ist im Vorbild
ebenfalls als Rost-Fläche angelegt — Bewertung liegt bei K2 (art-director).

---

## K3 — Technik-Gates (Tablet-Profil, FPS unter der Mess-Sperre)

Messaufbau: `scripts/m11-perf-endgame-burst-probe.mjs` (Werkzeug der Lane
`m11-perf-endgame-burst-budget`, unverändert bis auf den LUT-Query im Probe-Browser,
Kopie `~/tmp/m11-look-lut-reaktivierung/perf-burst.mjs`, kein Repo-Werkzeug):
2560×1600 (Tablet-native), Phasen quiet / m25 / 500-Gegner-Burst, 8 s je Phase,
`flock /home/ai/games/.lf-perf.lock`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

| Lauf | quiet fpsMin/avg | m25 fpsMin/avg | burst fpsMin/avg | calls quiet/m25/burst |
|---|---|---|---|---|
| `?lut=0` (Lauf 1) | 14,5 / 23,1 | 15,2 / 31,9 | 12,3 / 16,6 | 37 / 41 / 42 |
| `?lut=1` | 14,8 / 27,2 | **36,5** / 39,1 | **37,4** / 38,3 | 36 / 40,2 / 40,6 |
| `?lut=0` (Wiederholung) | 4,6 / 32,8 | **37,1** / 39,3 | **35,9** / 38,3 | 36 / 40,1 / 40,4 |

**Einordnung (ehrlich):** Lauf 1 mit `?lut=0` ist ein Ausreißer (m25 15,2 fpsMin bei
39,3 fpsAvg in der Wiederholung; die quiet-`fpsMin`-Treffer 14,5/14,8/4,6 sind
Start-Ruckler der ersten Sekunde). Der belastbare Vergleich ist Lauf 3 gegen `?lut=1`:
m25 **37,1 vs. 36,5** (Δ −0,6), burst **35,9 vs. 37,4** (Δ +1,5 zugunsten LUT).
Beides innerhalb der Toleranz „höchstens 2 unter `?lut=0`" → **PASS**; ein Effekt des
LUT ist im Rahmen des Rauschens nicht messbar (der LUT ist EIN zusätzlicher Textur-Lookup
im bestehenden Composite-Pass, kein zusätzlicher Pass).

**Draw-Calls:** 36/40,1/40,4 (`?lut=0`) vs. 36/40,2/40,6 (`?lut=1`) → **+0** (Δ < 1, Rauschen).

**Build/Tests:**
- `npm run build` → rc=0 (enthält `tsc --noEmit`), 17 Prop-GLBs kopiert.
- `npx tsc --noEmit` → rc=0.
- `npm test` → **584 Dateien / 6 338 Tests grün, 1 skipped**, 78,6 s.
- 0 JS-Fehler in allen Probe-Läufen (lookmetrics-Probe und Perf-Probe).

**Dither/Gitter:** `LUT_DITHER` bleibt 0,01 (nicht angefasst). 4×-Nearest-Crop einer
flachen Moos-/Lichtungsfläche (`~/tmp/m11-look-lut-reaktivierung/crop4x.png` aus
`ab-lut1-world.png`, 160×120 @ 400 %): kein 4×4-Gitter, nur das vorhandene Bildrauschen.

**Rot:** Blut-Band-Pixel im deterministischen Weltbild (ohne sichtbare Gegner)
**39 px = 0,0042 %** (Palette-Lane: 0,029 % auf ihrem Frame) — Rot bleibt rot,
Rot-Anteil der lockeren Maske steigt von 0,19 % auf 1,53 % (Gate: ≥ Vorher − 2 pp).

---

## Player-View-Check (APK)

Der APK-Default ist v1 (Phaser); der Paletten-LUT liegt hinter `?r=three` und damit
hinter der v2-Umschaltung. Für diese Lane gilt der Briefing-Satz:
**„nicht anwendbar, Gate-Entscheidung M11"** — der Hebel ist im ausgelieferten
Phaser-Pfad nicht erreichbar, ein Geräte-Screenshot des APK würde den LUT-Stand nicht zeigen.

---

## K2 — AD-Urteil (art-director, `scene-review-vs-target`, Vorbild Lookdev Stufe 3)

**Note: 3/5 — FAIL.** Der AD hat den Kontaktbogen, beide 1280×720-Vollbilder und
die Seeds 90211/90212 angesehen und gegen `~/games/.lookdev/shots/lookdev-stage3.png`
gehalten (nicht gegen das KI-Zielbild).

| Kriterium | Note | Beleg des AD |
|---|---|---|
| Größe/Komposition | 4 | Held ≈ 60 px ≈ 8,3 % der Bildhöhe; `focal_ratio` 1,20–1,21 = Vorbild 1,21 |
| Licht | 3 | Laternenpool vorhanden, aber überhell: heller Rost `#7a331a` 14.004 px (1,5 %) vs. Vorbild 4.552 px (0,5 %) = ×3,1; dunkle Stufe `#2b1410` 12.189 px (1,3 %) vs. 69.388 px (7,5 %) = ÷5,7 |
| Farbe/Palette | 3 | `palette_pct` 100 = Vorbild 100 (Pluspunkt, `?lut=0` = 0). Aber Verteilung kippt: `#3d5a38` marsh 4,8 % vs. 0,19 % (×26), `#22382a` mossDark 6,1 % vs. 16,9 % (÷2,8) |
| Stimmung | 3 | Nacht bleibt (luma 34,2 vs. 32,5; warm 6,4 vs. 7,7), Boden liest grüne Fläche statt dunkles Moor; `flat_run_pct` 14,2–14,8 vs. 3,2 |
| **Detail/Rauschen/Kontur** | **2** | 542 flache 8×8-Blöcke (15,1 %) vs. Vorbild 117 (3,2 %): Pool zerfällt in konzentrische Platten mit rohen Treppenrändern; 1-px-Konfetti **im** Pool (Zeilenscan y=380/420: 22/27 % grüne Pixel vs. 2/3 % im Vorbild; im Hero-Kasten 3.351 px `#3d5a38` zwischen 8.957 px `#7a331a`) |
| Lesbarkeit/Rot | 3 | Held und Requisiten klar, Vordergrund/Hintergrund über Vignette getrennt, Pool-Hue bleibt rostrot; Gegner im Abnahmeframe nicht eindeutig ansprechbar (in beiden A/B-Frames, also nicht LUT-bedingt) |
| Animation | n/a | Einzelframe, A/B derselbe Frame (900 Frames/15 s, Seed 90210); 37/37 Draw-Calls, 0 JS-Fehler |

**AD zur Streitfrage „roter Teppich":** Er kippt nicht über die Flächengröße, sondern
über Helligkeit/Flachheit — die helle Roststufe ist ×3 überrepräsentiert, die dunkle
Maroon-Stufe ÷5,7 unterrepräsentiert, der Pool ist zu 15 % flache Platte und mit
grünem 1-px-Konfetti durchsetzt. Vorbild III hat Rost, aber als dunkel-maroon
gesprenkelte Fläche, nicht als helle glatte Orange-Scheibe.
Kein 4×4-Gitter (Dither 0,01) — der sichtbare Defekt ist Einzelpixel-Rauschen.

### Entscheidung (Briefing K2, FAIL-Zweig)

**Default bleibt `?lut=0`.** `resolveLutEnabled` bleibt unverändert (verlangt `lut=1`);
LUT, Palette, `post.ts` und Basis-Helligkeit werden in dieser Lane nicht angefasst.
Der LUT-Bau selbst ist nicht der Fehler — die drei Gates `palette_pct`, `luma`, `warm`
sind grün, `flat_run` liegt mit 14,2–14,8 knapp unter der 15-%-Grenze, die Note fällt
über Pool-Fläche (15,1 % flach), fehlende Maroon-Stufe und das grüne Konfetti im Pool.

### Hebelliste für den Lead (Datei:Zeile, belegt)

1. **Dither/Grain snappt im Warm-Pool auf Grün** — `src/render3d/post.ts:1310`
   (`hash12` → `uGrain`) und `:1322-1324` (`bayer4` + `lutSnap`): Dither nur zwischen
   benachbarten Warm-Tönen zulassen, Grain im Pool dämpfen. Claim: Palette-/post-Lane.
   Erwartung: das 1-px-Konfetti (22/27 % grüne Pixel im Pool) verschwindet.
2. **Lichtpool-Quelle zu glatt** — `src/render3d/materials.ts:85` (`lanternBandTerm`)
   mit `TOON_BAND_THRESHOLDS` (`:56`): 32-Texel-Mottling, damit die Quantisierung
   organische Flecken statt konzentrischer Platten erzeugt. Claim: `env-artist`.
3. **Gras zu hell** — `src/render3d/grass.ts:199-200` (Rampe `marsh`/`marshLight`):
   Quellhelligkeit runter; `#3d5a38` ist mit 4,8 % ×26 über dem Vorbild (0,19 %).
   Claim: Gras-Lane (`m11-render3d-gras-optik-tonwert`-Familie).
4. **Fehlende dunkle Torf-/Maroon-Palettenfarbe** — `src/palette.ts:36-45`: zwischen
   `emberDark` (`0x4d2214`, Index 15) und `bloodNight` (`0x3d1220`, Index 23) gibt es
   keinen dunklen Welt-Ton; ohne ihn hält der Pool die Maroon-Stufe nicht. Claim: Palette-Lane.
5. **Gegner im Abnahmeframe nicht ansprechbar** — unabhängig vom LUT (beide A/B-Bilder),
   gehört in eine Scene-/Spawn-Karte, nicht in diese Lane.
6. **Veralteter Kommentar** — `src/render3d/post.ts:1375` sagt „Default an, ?lut=0 = A/B",
   der Code defaultet aus. Keine Optik-Wirkung; beim nächsten `post.ts`-Job richtigstellen
   (in dieser Lane ist `post.ts` tabu).

**Empfehlung an den Lead:** LUT-Flip erst nach Hebel 1 (Pool-Mottling/Dither im Pool)
und Hebel 3 (dunkle Palette-Stufe) neu bewerten. Die A/B-Messung dieser Lane
(`~/games/.evidence/m11-look-lut-reaktivierung/`, 37/37 Draw-Calls, derselbe Frame)
ist die Baseline dafür; es ist **keine** neuer LUT-Bau nötig.

---

## K4 — Abnahme, Entscheidung, offene Punkte

### Gates des Briefings (messbar)

| Gate | Soll | Ist (`?lut=1`) | Urteil |
|---|---|---|---|
| `palette_pct` | 100 | 100,0 (3 Seeds) | **PASS** |
| `value_steps` | ≥ 4 | 5 | **PASS** |
| `luma_mean` | 30–48 | 34,2–34,3 | **PASS** |
| `warm_pct` | 4–12 | 6,4–6,5 | **PASS** |
| `flat_run_pct` | ≤ 15 | 14,2–14,8 | **PASS** (knapp; Vorbild 3,2) |
| Kein 4×4-Gitter (Dither 0,01) | sichtbar keins | 4×-Crop geprüft, nur Bildrauschen | **PASS** |
| Rot bleibt rot (Rot-Anteil ≥ Vorher − 2 pp) | ≥ −2 pp | 0,19 % → 1,53 % (+1,34 pp); Blut-Band 39 px = 0,0042 % | **PASS** |
| Draw-Calls | +0 | 37/37 (A/B), Tablet 36/40,1/40,4 vs. 36/40,2/40,6 | **PASS** |
| fpsMin Tablet | ≤ 2 unter `?lut=0` | m25 36,5 vs. 37,1; burst 37,4 vs. 35,9 | **PASS** |
| 0 JS-Fehler | 0 | 0 in allen Proben | **PASS** |
| build / tsc / Tests | grün | rc=0 / rc=0 / 6 338 grün (1 skipped) | **PASS** |
| **AD-Urteil** | **≥ 4/5** | **3/5 FAIL** | **FAIL** |

### Entscheidung

**Default bleibt `?lut=0`** (Ist-Stand unverändert; `resolveLutEnabled` verlangt `lut=1`).
Kein Code-, Palette- oder `post.ts`-Eingriff in dieser Lane. Der LUT-Bau ist auf der neuen
Basis messbar richtig (alle Zahlen-Gates grün, `focal_ratio` 1,21 = Vorbild), aber der
AD verweigert die Freigabe wegen Pool-Fläche (15,1 % flache 8×8-Blöcke vs. 3,2 %),
fehlender dunkler Maroon-Stufe (÷5,7) und grünem 1-px-Konfetti im Lichtpool.
Die Hebelliste mit `Datei:Zeile` steht in K2 — sie liegt außerhalb dieser Lane
(post.ts, materials.ts, grass.ts, palette.ts).

### Vorher/Nachher in einer Zeile

`?lut=0` luma 33,4 / palette 0 / flat 0,0 / warm 2,5 → `?lut=1` luma 34,2 / palette 100 /
flat 15,1 / warm 6,6; Pixel-Diff 99,9986 % auf demselben 900-Frame-Zustand,
Determinismus-Kontrolle 0,00 %, 37/37 Draw-Calls, 0 JS-Fehler.

### Offene Punkte

1. AD-Hebel 1 (Dither/Grain im Pool) und 3 (dunkle Palette-Stufe) — K2-Hebelliste, fremde Claims.
2. Veralteter `post.ts:1375`-Kommentar („Default an") — beim nächsten `post.ts`-Job.
3. Gegner-Lesbarkeit im Abnahmeframe (beide A/B-Bilder) — Scene-/Spawn-Karte, nicht LUT.
4. Der LUT-Bleibt über `?lut=1` erreichbar; ein Flip ist reine Vertragsänderung
   (`resolveLutEnabled` + die Pins in `tests/m11-look-lut-default-aus.test.ts`),
   sobald der AD ≥ 4/5 gibt.

### Belege (außerhalb git)

`~/games/.evidence/m11-look-lut-reaktivierung/`: `ab-*.png` + `ab.json` (deterministischer
A/B, 900 Frames), `lut0-seed*/lut1-seed*` (3 Seeds, lookmetrics), `perf/m11-perf-endgame-burst-lut{0,0b,1}.json`
(Tablet 2560×1600), `base-lut0-seed90210*.png`. In git: `shots/abnahme/m11-look-lut-reaktivierung-ab.png`.
