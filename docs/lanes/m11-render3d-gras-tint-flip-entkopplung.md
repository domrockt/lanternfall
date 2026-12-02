# Lane m11-render3d-gras-tint-flip-entkopplung

**Auftrag (Briefing):** Belegter Resthebel aus `m11-render3d-gras-fernband-varianten-8`,
AD-Befund 4: „gespiegelte Halme sind systematisch 0–6 % heller“. Ursache in
`src/render3d/grass.ts:800/802/815` — das Spiegel-Bit ist `flipU = step(0.5, ph)`
und **dieselbe** Instanz-Hash-Zahl `ph` ist `vTint`. Damit liegt jeder gespiegelte
Halm in der oberen Tint-Hälfte (0,5…1) und jeder ungespiegelte in der unteren
(0…0,5) → Tint korreliert 1:1 mit der Spiegelung. Fix: Tint entkoppeln;
`flipU`/`aVariant` bleiben bitgleich.

**Karten:** #36788 K0 · #36789 K1 · #36790 K2 · #36791 K3.

## Messdefinition (VOR jeder Messung fixiert, 2026-12-02)

**Probe:** `scripts/m11-gras-tint-flip-probe.mjs`, Pfad
`src/render3d/index.html?sim=bind&post=0` für die Metrik (roher
Shader-Ausgang — dort sitzt der Tint-Term; Bloom/Tonemap würden ihn
verwaschen) und `?sim=bind` (Default mit Post) für die Sicht-Belege der
Abnahme. Spiel-Kamera, Pose p0 (Spawn-Anker), Viewports **1280×720 und
640×360**, rAF-Timestamp eingefroren (Sim/Wind stehen, derselbe Frame
reproduzierbar), HUD-Statustext vor den Belegen versteckt.

**Klassifikation aus dem Shader (nicht aus JS):** derselbe Frame wird ein
zweites Mal gerendert; ein Probe-Patch (nur im Page-Speicher) gibt
`vec4(flipU, vTint, 0.5, 1)` aus, Alpha-Test bleibt, alle anderen
Szenenobjekte sind ausgeblendet. Jedes Gras-Pixel kennt damit sein echtes
`flipU` und seinen Tint. (Grund: der GLSL-Hash
`fract(sin(dot(origin.xz, …))·43758.5453)` ist mit JS-Doubles **nicht**
reproduzierbar — Float32-Argumentfehler kippen `fract` fast vollständig; ein
JS-Nachbau klassifiziert zufällig. K0-Befund, erster Messversuch verworfen.)

**Kennzahl `dluma`** (gepaart, bias-kontrolliert): derselbe Frame wird
zusätzlich mit `vTint` im Fragment auf 0,5 gepinnt gerendert (nur
Page-Speicher); per Gras-Pixel `r = luma_real / luma_const`, Mittel je
Flip-Gruppe. Räumliche Beleuchtung, `aTone`, `aVariant` kürzen sich im Paar
heraus; übrig bleibt der Tint-Faktor `(0,94 + 0,12·t)/0,94`.
`dluma = mean(r1)/mean(r0) − 1`. Der rohe Gruppen-Luma-Vergleich
(`dluma_raw`) steht nur als Nebenwert im Beleg — er schwankte in K0 zwischen
−4,4 % und +6,3 % und ist als Messgröße unbrauchbar.

| Gate | Grenze | Begründung |
|---|---|---|
| Repro (K0) | `abs(dluma) >= 1,0 %` in mind. einem Viewport | AD-Befund 0–6 %; darunter kein belegter Hebel → Karte ohne Fix schließen |
| Fix (K2) | `abs(dluma) <= 1,0 %` in **beiden** Viewports | Tint-Effekt ±6 % aus, Restrauschen ≤ 1 % |
| Determinismus | 2 × derselbe Frame: max. Kanaldifferenz ≤ 1/255 (Hash + Diff im Beleg) | ANGLE-Intel rundet einzelne Pixel um 1/255; exakte Pixelgleichheit ist auf dieser GPU nicht erreichbar (K0-Befund) |
| Feld-Varianz | Nachher/Vorher 0,90 … 1,10 (Mittel je Viewport) | Tint-Verteilung bleibt U(0,1) (Mischung zweier Hälften = uniform) |
| `near_repeat` | Vorher = Nachher (bitgleiche `aVariant`-Zuteilung); Pin-Lane-Wert 6,39 % gilt für deren Variante+Flip-Metrik | aVariant/flipU werden nicht angefasst |
| Draw-Calls | +0 | reine Shader-Konstante |
| Renderer | Mesa/ANGLE Intel (kein SwiftShader) | sonst Beleg ungültig |
| JS-Fehler | 0 | – |

**Mechanik-Beleg:** die Shader-Maske liefert je Gras-Pixel `flipU` und `vTint`;
gemeldet werden `mean_tint(flip=1)` vs. `mean_tint(flip=0)`. Vorher erwartet:
0,75 vs. 0,25; nachher beide ≈ 0,50.

**Belege:** `~/games/.evidence/m11-render3d-gras-tint-flip-entkopplung/`,
Abnahme-Bilder in `shots/abnahme/m11-gras-tint-flip-*`.

---

## K0 — Repro + Baseline (#36788)

**Vorher-Messung (4 Läufe: 640×360 und 1280×720, je r1/r2), Pfad
`?sim=bind&post=0`, Pose p0, Renderer in allen Läufen
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler,
Draw-Calls 28,2 (post=0):**

| Viewport | Lauf | `dluma` (gepaart) | `dluma_raw` | `mean_tint f0/f1` | Feld-Luma-Var | `near_repeat` (aVariant) |
|---|---|---|---|---|---|---|
| 640×360 | r1 | **+5,665 %** | +1,549 % | 0,2567 / 0,7626 | 496,3 | 15,25 % |
| 640×360 | r2 | **+5,629 %** | +2,094 % | 0,2565 / 0,7624 | 493,1 | 15,26 % |
| 1280×720 | r1 | **+5,703 %** | +2,412 % | 0,2555 / 0,7618 | 472,6 | 14,79 % |
| 1280×720 | r2 | **+5,635 %** | +4,158 % | 0,2580 / 0,7617 | 543,5 | 15,39 % |
| **Mittel** | – | **+5,658 %** | – | ≈0,257 / 0,762 | – | – |

`near_repeat` hier **variant-only** (gleiche `aVariant` beim nächsten Nachbarn,
6–30 m) — die Pin-Lane zählte `aVariant`+JS-Flip; deren Flip-Anteil war ein
JS-Nachbau des GLSL-Hashs und damit zufällig (s. Werkzeug-Befund). Für das
Gate zählt: die Zahl muss vor/nach **identisch** sein (aVariant/flipU
unangetastet).

**Werkzeug-Befunde (selbst freigegeben nach `common.md`
„Werkzeug-Defekt vs. Probe-Tuning", Gates unverändert):**
1. **JS-Nachbau des GLSL-Hashs ist falsch.** `fract(sin(dot(origin.xz, …))·43758.5453)`
   ist in Float32 so argumentempfindlich, dass JS-Doubles eine *andere*
   Zufallszahl liefern. Der erste Lauf klassifizierte dadurch zufällig
   (Analytik zeigte 0,27/0,75, Pixel-Effekt ~0). Fix: Flip und Tint kommen
   jetzt aus einem Probe-Render des Shaders selbst (`vec4(flipU, vTint, 0.5, 1)`,
   Alpha-Test bleibt, restliche Szene ausgeblendet).
2. **Roher Gruppen-Luma-Vergleich ist unbrauchbar:** dieselben Bilder ergeben
   je nach Masken-Schwelle +2,91 % (thr 1), +0,22 % (thr 3), −1,56 % (thr 8),
   +1,01 % (thr 20); räumliche Beleuchtung und Selektion dominieren. Fix:
   gepaarter Kontrollframe mit `vTint = 0,5` (nur Page-Speicher), `dluma` aus
   dem Pixelverhältnis real/kontroll.
3. **Determinismus:** zwei Frames unter eingefrorenem rAF-Timestamp sind bis
   auf 54–778 Pixel (0,02–0,08 %) mit **max. Kanaldifferenz 1/255** gleich
   (ANGLE-Rundung; ein Lauf exakt 0). Hash beider Frames + Diff-Zahl im Beleg.

**Ergebnis:** Repro belegt — gespiegelte Halme sind **+5,66 % heller**
(Streuung 0,07 pp über 4 Läufe), exakt der aus dem Code erwartete
Tint-Faktor `(0,94+0,12·0,762)/(0,94+0,12·0,257) = 1,062`. Karte #36788
damit abgeschlossen, Fix wird gebaut. Gate bleibt `|dluma| ≤ 1,0 %`.

---

## K1 — Fix: Tint vom Spiegel-Bit entkoppeln (#36789)

**Produkt-Hebel (`src/render3d/grass.ts`):**
- Neu `GRASS_TINT_MIX = 7.919` + reine Funktion
  `grassTintFromPh(ph) = fract(ph · 7.919)` (exportiert, testbar).
- VERT: `vTint = ph;` → `vTint = fract(ph * 7.919);`.
- **Unverändert:** `ph` (Windphase), `float flipU = step(0.5, ph);`,
  `uu = mix(uv.x, 1.0 - uv.x, flipU)`, Atlas-UV (`(uu + aVariant) * 1/8`),
  Wind-Amplitude, `aVariant`-Zuteilung, Geometrie, Material-Uniforms.

**Warum `fract(ph·k)` statt eines zweiten `sin`-Hashs:** `fract(ph·7,919)`
läuft je Flip-Hälfte (ph < 0,5 / ≥ 0,5) rund vier Mal durch 0..1 und ist dort
uniform — die Gleichverteilung gilt damit **unabhängig** von der
Float32-Quantisierung des Shader-Hashs (K0-Befund: JS-Doubles reproduzieren
`fract(sin(...)·43758)` nicht; ein zweiter Hash hätte dieselbe
Nicht-Reproduzierbarkeit in den Test getragen). Kosten: eine Multiplikation,
kein neuer Draw-Call, kein neues Attribut.

**Messung nach dem Fix** (gleiche Probe, gleiche Pfade/Flags/Pose; 4 Läufe):

| Viewport | Lauf | `dluma` vorher | `dluma` nachher | `mean_tint f0/f1` nachher |
|---|---|---|---|---|
| 640×360 | r1 | +5,665 % | **+0,116 %** | 0,4996 / 0,5240 |
| 640×360 | r2 | +5,629 % | **+0,112 %** | 0,4990 / 0,5233 |
| 1280×720 | r1 | +5,703 % | **+0,115 %** | 0,5029 / 0,5245 |
| 1280×720 | r2 | +5,635 % | **+0,112 %** | 0,5031 / 0,5243 |

→ `|dluma| ≤ 1,0 %` in beiden Viewports (**PASS**, Rest 0,11 %).

---

## K2 — Gates (#36790)

**Test `tests/m11-gras-tint-flip.test.ts`** (neu, 7 Tests):
- `grassTintFromPh`: 0..1, deterministisch, `ph + k/7,919`-Muster.
- Determinismus per Seed: gleicher Seed = gleiche Tint-Reihe, anderer Seed ≠.
- beide Tint-Hälften 45–55 % (Gleichverteilung ±5 %).
- Unabhängigkeit vom Flip-Bit: `|mean(tint | ph<0,5) − mean(tint | ph≥0,5)| < 0,02`
  und jeweils 45–55 % Tint unter 0,5 (vorher wäre `lowShare(ph≥0,5) ≈ 0`).
- Shader-Vertrag: `float flipU = step(0.5, ph);`, `uu = mix(uv.x, 1.0-uv.x, flipU)`
  und Windphase unverändert; `vTint = fract(ph * 7.919);`, kein `vTint = ph;`;
  Fragment genau **ein** `vTint`-Term `(0.94 + 0.12 * vTint)`.

**Gate-Tabelle (Vorher/Nachher im selben Protokoll, 4 Läufe je Stand):**

| Gate | Vorher | Nachher | Urteil |
|---|---|---|---|
| `dluma` 640 | +5,629 / +5,665 % | **+0,112 / +0,116 %** | **PASS** (≤1 %) |
| `dluma` 1280 | +5,635 / +5,703 % | **+0,112 / +0,115 %** | **PASS** (≤1 %) |
| Feld-Luma-Varianz 640 (Mittel) | 494,7 | 493,8 (−0,2 %) | **PASS** (±10 %) |
| Feld-Luma-Varianz 1280 (Mittel) | 508,0 (Läufe 472,6/543,5) | 472,1 (477,9/466,2) | **PASS** (±10 %, −7,1 %) |
| `near_repeat` (aVariant, 6–30 m) | 0,1479…0,1539 | 0,1496…0,1544 | **PASS** (gleiche Streubreite; aVariant/flipU bitgleich) |
| Draw-Calls | 28,2 | 28,2 | **PASS** (+0) |
| JS-Fehler | 0 | 0 | **PASS** |
| Renderer | ANGLE Mesa Intel RPL-S | ANGLE Mesa Intel RPL-S | **PASS** (kein SwiftShader) |
| Determinismus | 54–778 px, max 1/255 | 640: 0 px; 1280: 1–2 px, max 1/255 | PASS bis ANGLE-Rundung (s. Definition) |
| `tsc --noEmit` / `npm run build` | – | rc 0 | **PASS** |
| Volle Suite | – | 604 Dateien, 6544 Tests grün (1 skipped) | **PASS** |
| Fremder Pin `tests/m11-gras-optik-r2.test.ts` | grün | **grün ohne Edit** | **PASS** |

Hinweis `near_repeat`: Der Pin-Wert 6,39 % der Fernband-Lane zählte
`aVariant` **und** einen JS-Nachbau des Shader-Flips; da der JS-Nachbau
zufällig klassifiziert (K0), ist die Zahl nicht 1:1 vergleichbar. Diese Lane
misst variant-only und vergleicht Vorher/Nachher identisch — die Zuteilung
ist unverändert (Test pinnt `flipU`/UV).

---

## K3 — Sicht + Abnahme (#36791)

**A/B aus DEMSELBEN eingefrorenen Frame** (Pfad `src/render3d/index.html?sim=bind`,
Default mit Post, Spiel-Kamera, Pose p0): „after" = Branch-Stand,
„before" = nur im Page-Speicher zurückgepatcht auf die alte Kopplung
`vTint = ph`. Kein Cross-Run-Vergleich, damit Rauschen aus Sim/Props
ausgeschlossen ist.

**Bilder in `shots/abnahme/`:**
- `m11-gras-tint-flip-before-640-post4x-crop.png` / `…-after-640-post4x-crop.png`
  (640×360 nativ, 400×170-Fenster mittleres+fernes Band, 4× nearest, **Default mit Post**)
- `m11-gras-tint-flip-before-1280-post2x-crop.png` / `…-after-1280-post2x-crop.png`
  (1280×720, 2× nearest, Default mit Post)
- `m11-gras-tint-flip-before-640-post0-4x-crop.png` / `…-after-640-post0-4x-crop.png`
  (AD-Nachbesserung: derselbe Frame **ohne Post**, dort ist der Tint-Term
  sichtbar; Pfad `?sim=bind&post=0`)
- Volle Frames: `~/games/.evidence/m11-render3d-gras-tint-flip-entkopplung/abnahme/`
  bzw. `…/abnahme-post0/`

**Same-Frame vs. Cross-Run (sauber getrennt):** Die A/B-Crops der Sicht sind
**derselbe eingefrorene Frame** (nur `vTint` im Page-Speicher umgestellt;
Nicht-Gras-Bereiche bitstabil). Die Messzahlen `+5,66 % → +0,11 %` stammen aus
**getrennten Probe-Läufen** (4 Läufe je Stand, Frame-Drift 54–778 px mit max.
1/255, s. K2).

**Eigene Sicht (ehrlich):** Moor-Nacht-Spielerblick von oben, Laterne links mit
warmem Pool, Held mittig, Wurzel-/Stein-Requisiten, Grasbüschel im Vorder- und
Mittelband, zwei Gegner-Silhouetten. Vorher/Nachher sind im Default-Pfad global
praktisch identisch (die Wirkung ist pro Halm ~6 %, die Post-Pipeline drückt sie
unter ein Helligkeitslevel); im `post=0`-Paar sieht man die Halme der gespiegelten
Hälfte sichtbar gleichmäßiger verteilt. Keine neue Fleckigkeit, keine Nähte,
Kronenform und Fernband-Mischung unverändert.

**AD-Abnahme (art-director): PASS, 4,3/5** (Gate ≥ 4,0). Zitat:
„VORHER und NACHHER sind global optisch praktisch identisch — der Unterschied
liegt ausschließlich auf Halmen (max. Δ 11/255, außerhalb der Grünmaske max.
3/255). […] `mean_tint` je Flip-Klasse vorher **0,2567 / 0,7626** (perfekt am
Flip-Bit klebend) → nachher **0,4996 / 0,5240**. […] Keine neue Fleckigkeit:
Hochfrequenzenergie vorher 2,6195 → nachher 2,6129; alle Differenzpixel
innerhalb der Grünmaske, 0 außerhalb; Boden/Weg/Props/Laterne/Held exakt
schwarz im 18×-Diff. […] Kronenlook unverändert, Fernband-Mischung unverändert
(`near_repeat` gleiche Streubreite)." Bewertet: 640er 4×-Crops (Post + post=0)
und 1280er 2×-Crop, Pfad `src/render3d/index.html?sim=bind` bzw. `&post=0`,
Pose p0, Renderer ANGLE Mesa Intel RPL-S. „muss neu: nichts".

**Offene Punkte (nicht blockierend, andere Karten):**
- AD-Nebenbefund: Laternen-Sockel liest als gestapelte Platten/Rauten;
  Fernband-Boden hat ein gleichmäßiges Sprenkelmuster → Grafik-Todo, nicht
  diese Lane.
- Aus Befund 2/3 der Vorgänger-Lane bleiben **Cluster-Rhythmus** und
  **Fernband-Nadelflecken** ausdrücklich offen (nicht Teil dieses Hebel-Fixes).
- `post=0` ist nur der Mess-/Belegpfad (dort sitzt der Tint-Term); der
  ausgelieferte Default ist `?sim=bind` mit Post — beide sind oben belegt.
