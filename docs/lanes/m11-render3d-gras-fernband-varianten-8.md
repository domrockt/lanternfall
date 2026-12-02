# Lane m11-render3d-gras-fernband-varianten-8

**Auftrag (Briefing):** Fernband-Wiederholung der Gras-Silhouetten brechen —
`GRASS_VARIANTS` 4 → 8 (eigene Silhouetten statt neues Asset). Belegt als naechster
echter Hebel von `m11-render3d-gras-kronen-r4` (AD 4,0, „Fernband-Wiederholung der
8 Silhouetten noch erkennbar"). Startbedingung: `merge-m11-render3d-gras-kronen-r4`
ist auf main (`a988573a9`), Worktree-Basis enthaelt die R4-Kronenform.

**Karten:** #36488 K0 · #36489 K1 · #36490 K2 · #36491 K3.

**Probe:** `scripts/m11-gras-fernband-probe.mjs` — Messdefinitionen von
`m11-gras-optik-r3-probe.mjs` uebernommen (green/edge/value_steps, Spitzen,
foot_rect_share, Draw-Calls/Tris, Renderer-Guard), NEU die Wiederholungs-Kennzahlen:

| Kennzahl | Definition (vor der Messung fixiert) | besser = |
|---|---|---|
| `near_repeat` (**primaer**) | Anteil der Gras-Instanzen im Fernring 6–30 m um den Spieler, deren naechster Nachbar < 0,9 m dieselbe Silhouette traegt (`aVariant` + Shader-Spiegelbit) | niedriger |
| `acf_rep` (sekundaer, Briefing-ACF) | Mittel der positiven Hochpass-ACF r(d), d = 2..32, horizontal+vertikal, Grasband Bildzeilen 75–210; Signal = Luma − 7×7-Boxmittel auf Gras-Pixeln (`g > r+8 && g > b+4`) | niedriger |
| `acf_peak` / `@lag` | hoechster r(d) fuer d = 4..32 (Periode der Wiederholung) | niedriger |
| `variant_hist` | Verteilung der `aVariant`-Indizes im Fernring | 0..7 gleichverteilt |

**Pfad/Flags:** Default-Pfad `src/render3d/index.html?sim=bind` (= ausgelieferter
v2/Three-Stand; `?r=three` ist der gleichwertige Haupt-Entry-Pfad), Spiel-Kamera,
Pose p0 (Spawn-Anker). Renderer in allen Laeufen:
**ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** — gueltig, kein
SwiftShader. 0 JS-Fehler.

**Belege:** `~/games/.evidence/m11-render3d-gras-fernband-varianten-8/`
(`m11-gras-fernband-8-before-*-summary.json`, Bilder + JSON je Lauf, `perf-before/`).

---

## K0 — Baseline VOR Code (#36488)

Stand: main-Basis (R4-Kronenform, `GRASS_VARIANTS = 4`, Atlas 64×16 px = 4 KB).

**p0-Serie (`--label before --runs 3`, 640×360):**

| Lauf | green | edge | steps | Luma | `acf_rep` | `acf_peak`@lag | `near_repeat` | Instanzen Fernring | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|
| before-r1 | 12,3 | 10,8 | 5 | 35,1 | 0,0635 | 0,1587@5px | 30,97 % | 2415 | 33,6 | 410 919 |
| before-r2 | 11,5 | 11,3 | 5 | 35,1 | 0,0515 | 0,1363@6px | 30,75 % | 2413 | 33,5 | 410 789 |
| before-r3 | 11,6 | 11,3 | 5 | 35,1 | 0,0580 | 0,1691@6px | 30,87 % | 2416 | 33,5 | 410 671 |
| **Mittel** | **11,8** | **11,1** | **5** | **35,1** | **0,0577** | – | **30,86 %** | 2415 | 33,5 | 410 793 |

`variant_hist` Fernring (r3): `0:626 1:943 2:507 3:340` — NICHT gleichverteilt,
weil die Zuteilung patchweise ueber 3 Archetypen laeuft (R2-Erbe). Genau das ist
der Grund fuer die hohe Nachbar-Wiederholung: 30,9 % statt der 1/8 = 12,5 %, die
bei freier Wahl zu erwarten waeren.

**Textur:** 4 Varianten, `single_px_spikes = 0`, `foot_rect_share = 0`,
kleinste paarweise Silhouetten-Differenz 30 px, Atlas 64×16, 4096 Byte.

**fpsMin-Baseline** (`flock /home/ai/games/.lf-perf.lock`,
`m11-grasebene-einbau-perf.mjs --seconds 6`, Mesa RPL-S):
grass-on **59,0 / 58,0**, grass-off 55,1 (Kontrollfenster), avg 59,6–59,8,
0 JS-Fehler. JSON: `perf-before/grasebene-perf.json`.

**Wiederholungs-Befund:** Die ACF ist mit ±10 % von Lauf zu Lauf verrauscht
(0,0515…0,0635) und ihr Peak liegt bei 5–6 px = Halmgroesse, also innerhalb einer
Silhouette — sie misst Formglattheit, nicht die Wiederholung ueber die Flaeche.
Deshalb ist `near_repeat` die primaere, stabile Kennzahl (Streuung < 0,5 %);
`acf_rep` bleibt als Briefing-Kennzahl im Beleg und muss ebenfalls sinken.

---

## K1 — 8 Varianten (#36489)

**Produkt-Hebel:**
- `src/render3d/grass.ts:34` `GRASS_VARIANTS = 4 → 8`.
- `GRASS_FORMS` (Z. 348 ff.) um 4 eigene Kronenformen erweitert — Signaturen
  (Halmanzahl / Wurzeln / Spitzen / oberste Zeile / Fussbreite) alle verschieden:
  - Var. 4 breite Schale: 3 Halme, breitester Fuss (6 px), Mitte 2 px ueber den Raendern.
  - Var. 5 hoher Faserbusch: 3 Faeden, zwei teilen die Wurzel, Spitzen weit gestreut.
  - Var. 6 schmale Gabel: nur 2 breite Halme als weites V.
  - Var. 7 asymmetrischer Dreizack: links flach, rechts hoch (kein Spiegel von Var. 4).
- Shader-Atlas (`grass.ts:777`, `vUv = (uu + aVariant) * 1/GRASS_VARIANTS`) —
  vorher hart `1/4`; Atlasbreite war schon `GRASS_TEXTURE_PX * GRASS_VARIANTS`.
- Zuteilung (`grass.ts:1072 ff.`): `variant = grassHash(1/8-m-Zelle, Seed) % 8` —
  deterministisch, gleichverteilt; die Groessen-Familie bleibt ueber
  `GRASS_TUFT_SCALE`/Archetyp erhalten. Die alte patchweise 3-Archetyp-Zuteilung
  war die Ursache der 30,9 % Nachbar-Wiederholung (Var. 0/1 zu 88 % identisch).
- Shader-Spiegelung bleibt: 8 Texturen × 2 = **16 Silhouetten**, 0 neue Draw-Calls.

**Vertrag angehoben (Begruendung im Commit 447de1dec):** `tests/m11-gras-optik-r2.test.ts`
pinnte hart `variants.size === 4` (R2-Stand). Neues Soll ist „alle `GRASS_VARIANTS`
genutzt" (8) — Kernaussage (keine tote Atlas-Spalte) unveraendert. Datei ist nicht
mein Claim; Anfrage-Zeile in `/home/ai/games/.dispatch/requests.md` (09:50Z).
**Kein anderes R2-Gate geaendert.**

## K2 — Tests (#36490)

`tests/m11-gras-optik-r3.test.ts`: Spitzen-Gate prueft jetzt alle `GRASS_VARIANTS`
(vorher `[0,1,2,3]`), neu:
- Form-Signatur je Variante eindeutig (keine 2x-Kopie),
- paarweise Alpha-Maske-Differenz >= 6 px (Gate: > 0),
- 2–4 Halme, Fuss <= 6 px, `hMin >= footRows+3`, `hMax <= 13` fuer alle 8,
- Feld-Zuteilung deterministisch (gleicher Seed = gleiche `aVariant`-Reihe) und
  je Variante 0,7–1,3 × 1/8 (Gleichverteilung).
R3-Kern-Gates (`single_px_spikes = 0`, `foot_rect_share = 0`, `value_steps >= 5`,
G-Band monoton, 2-Zeilen-Faecher) unveraendert. **Vollsuite 6506 Tests gruen,
`npx tsc --noEmit` und `npm run build` gruen.**

---

## K3 — Nachmessung (#36491)

Gleiche Probe, gleiche Pfade/Flags, gleiche Posen wie K0 (kein Skript-Tuning; die
Probe ist nach 2 Edits eingefroren — Supervisor-Steer 09:2xZ). Renderer in allen
Laeufen **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)**, 0 JS-Fehler.

**640×360, p0, 3 Laeufe:**

| Lauf | green | edge | steps | `acf_rep` | `acf_peak`@lag | `near_repeat` | Instanzen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|
| after-r1 | 11,2 | 11,0 | 5 | 0,0540 | 0,1596@5px | 6,32 % | 2414 | 33,5 | 410 904 |
| after-r2 | 11,2 | 11,1 | 5 | 0,0514 | 0,1506@4px | 6,32 % | 2412 | 33,5 | 411 270 |
| after-r3 | 11,2 | 11,1 | 5 | 0,0514 | 0,1467@5px | 6,54 % | 2414 | 33,5 | 411 017 |
| **Mittel** | **11,2** | **11,1** | **5** | **0,0523** | – | **6,39 %** | 2413 | 33,5 | 411 064 |

**Vorher/Nachher (Mittel aus je 3 Laeufen):**

| Kennzahl | K0 (4 Varianten) | K3 (8 Varianten) | Delta | Gate | Urteil |
|---|---|---|---|---|---|
| `near_repeat` (primaer) | **30,86 %** | **6,39 %** | **−79 %** | strikt besser | **PASS** |
| `acf_rep` (Briefing-ACF) | 0,0577 | 0,0523 | −9,4 % (Lauf-Streuung ±10 %) | strikt besser | PASS, aber im Rauschen |
| `variant_hist` | 626/943/507/340 (nicht uniform) | 305/314/320/303/304/280/294/293 | 0..7 gleichverteilt | gleichverteilt | **PASS** |
| green_pct | 11,8 | 11,2 | −0,6 | 10–14 | **PASS** |
| edge_pct | 11,1 | 11,1 | 0 | nicht schlechter | PASS |
| value_steps | 5 | 5 | 0 | >= 5 | **PASS** |
| `single_px_spikes` | 0 | 0 | 0 | = 0 | **PASS** |
| `foot_rect_share` | 0 | 0 | 0 | = 0 | **PASS** |
| Draw-Calls | 33,5 | 33,5 | 0 | +0 | **PASS** |
| Tris | 410 793 | 411 064 | +0,07 % | <= +2 % | **PASS** |
| Textur | 64×16 = 4 096 B | 128×16 = 8 192 B | +4 096 B | <= +16 KB | **PASS** |
| Varianten | 4 | 8 (kleinste paarweise Masken-Differenz 17 px) | +4 | 8, alle verschieden | **PASS** |

**1280×720 Spielerblick (2 Laeufe, `?sim=bind`):** green 12,5 / 12,2 · edge 11,0 ·
steps 5 · `near_repeat` 6,61 / 6,53 % · Calls 34,0 / 33,5 · Tris 411 408 / 410 674.
(Ein 1280-Summary-Pfad der Probe kollidiert mit dem 640-Namen — der 1280-Lauf
ueberschrieb einmal `…-after-summary.json`; die 640-Summary wurde aus den
intakten Einzel-JSONs rekonstruiert, die 1280-Summary liegt als
`…-after-1280x720-summary.json` daneben. Kein Messwert verloren.)

**fpsMin** (`flock /home/ai/games/.lf-perf.lock`, `m11-grasebene-einbau-perf.mjs
--seconds 6`, Mesa RPL-S): before grass-on **59,0 / 58,0** (off 55,1);
after grass-on **60,0 / 60,0** (off 57,1). Nicht schlechter. 0 JS-Fehler.

**Ehrliche Einordnung:** Der direkte Wiederholungs-Messer (`near_repeat`, Anteil
der Instanzen mit identischer Silhouette beim naechsten Nachbarn) faellt von 30,9 %
auf 6,4 % — das ist der harte, stabile Beleg (Streuung < 0,4 %). Die Hochpass-ACF
sinkt im Mittel ebenfalls (0,0577 → 0,0523), aber ihre Lauf-Streuung ist ±10 % und
ihr Peak sitzt bei 4–6 px = Halmgroesse; sie misst Formglattheit INNERHALB einer
Silhouette, nicht die Wiederholung ueber die Flaeche. Der ACF-Rueckgang ist daher
nicht vom Rauschen trennbar — die Wirkung ist am Nachbar-Messer belegt, nicht an
der ACF. Kein Wert wurde per Hand nachjustiert; die ACF-Zahlen sind unveraendert
aus derselben Probe.

**Belege:** `~/games/.evidence/m11-render3d-gras-fernband-varianten-8/`
(`…-before-summary.json`, `…-after-summary.json` (640), `…-after-1280x720-summary.json`,
`perf-before/`, `perf-after/`), Abnahme-Bilder in `shots/abnahme/m11-gras-fernband-8-*`.

---

## AD-Abnahme (art-director, Gras-Spielerblick)

**Urteil: PASS — AD 4,0/5 (knapp)**, Tor 4,0 erfuellt; „muss neu: nichts".
Bewertete Bilder: `shots/abnahme/m11-gras-fernband-8-before-crop3x.png`,
`…-after-crop3x.png` (3×-Crop, mittleres+fernes Band), `…-after-640.png`,
`…-after-1280x720.png` (1280×720, 1280×720 px verifiziert) und
`…-after-1280x720-crop2x.png`. Pfad `src/render3d/index.html?sim=bind`, Pose p0.

| Bild | Note | Kern |
|---|---|---|
| before/after-Crop 640 | 4,0 | identische Forken-Motive im VORHER-Bild weg; NACHHER gemischt |
| 1280×720 Spielerblick | 4,0 | Feld organischer; Rest-Wiederholung in zwei Ecken |
| 1280×720 Crop (Nahband) | 4,0 | R4-Kronenlook erhalten, keine Fuss-/Naht-Artefakte, kein Dither |

**AD-Befunde, ehrlich uebernommen:**
1. **Metrik gesaettigt:** `near_repeat` 6,4 % ist der statistische Boden von
   8 Varianten × 2 Spiegel (1/16 = 6,25 %) — mehr Varianten koennen diese Zahl
   nicht weiter senken. Zusatz: Variante 0 ist fast symmetrisch (Spiegel-IoU 0,714),
   effektiv also ~15 statt 16 Silhouetten bei 5–8 px Bildhoehe.
2. **Mehr 1–2-px-Flecken im Fernband:** die hohen schmalen Formen (Var. 1/5)
   zerfallen bei 6–20 m auf 1–2 px pro Halm; Komponenten <= 2 px im 640×120-Band
   146 → 184 (+26 %), <= 4 px 227 → 258 (+14 %). Gruenflaeche praktisch gleich.
   Kein Texturfehler (`spikes 0`, `foot_rect 0` bestaetigt) — Preis der Entkopplung.
3. **Rest-Wiederholung** unten/oben links im 1280-Bild: 2–3 gleiche breite Schalen
   in Reihe. Ursache ist der Cluster-/Platzierungs-Rhythmus, nicht die
   Silhouettenzahl — die Band-ACF bewegt sich dort kaum (Peak 0,335 → 0,296).
4. **Zwillinge im Cluster:** Bueschel eines Clusters (0,1–0,2 m Abstand) koennen
   dieselbe 1/8-m-Hash-Zelle treffen. **Getestet und verworfen:** Salz-Raster auf
   1/16 m aendert `near_repeat` 6,4 → 7,3 %, green 11,2 → 10,8 (kein Gewinn,
   Messreihe im Beleg); das gemessene 1/8-m-Salz bleibt. Offener Hebel fuer eine
   Folgelane (Salz aus Tuft-Index), zusammen mit Flip-/Tint-Entkopplung
   (`grass.ts:800/811`: gespiegelte Halme sind systematisch 0–6 % heller).

**Naechste Hebel (AD, falls > 4,0 gewollt):** (1) Kohaerenz statt globaler
Uniform — pro 2–3-m-Patch 2 von 8 Silhouetten mit Jitter; (2) Fern-LOD ab ~20 m
nur kompakte Formen (0/4); (3) erst danach mehr Varianten. Keiner davon ist Teil
dieser Lane — Karte #36491 schliesst mit PASS 4,0.

**Offene Punkte / nicht blockierend:** Fernband-Nadelflecken (Befund 2),
Cluster-Rhythmus (Befund 3), Zwillinge/Flip-Tint-Kopplung (Befund 4).
