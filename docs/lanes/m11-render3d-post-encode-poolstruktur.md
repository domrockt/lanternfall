# Lane m11-render3d-post-encode-poolstruktur

**Ziel** (offener Rest der Lane m11-render3d-boden-post-lichtkreis, requests.md 2026-11-30):
der Grade-Knee sitzt (crushBShare 64,6 → 6,7 %, R p50 217 → 216, Belege
`~/games/.evidence/m11-render3d-boden-post-lichtkreis/`), aber die Highpass-Struktur der
Bodentextur im Laternen-Pool ist varianzneutral geblieben (7,00 → 6,96; Zielband ≥ 10).
Dokumentierte Rest-Hebel: (1) Einfach-Encode heller Linearwerte (Kompressor ~0,5 bei Luma
0,85), (2) weiche Bloom-Wasche über dem Lantern-Pool. AD-Kernbefund: Pool-Struktur
„angemalt/neon" statt ZIELBILD-Amber. Diese Lane misst UND behebt beide Hebel.

**Claim (Disponent):** `src/render3d/post.ts`, `scripts/m11-post-encode-probe.mjs`,
`tests/render3d-post-encode.test.ts`, diese Doku, `shots/abnahme/m11-post-encode-*.png`.

**Erhalt-Pflicht (Gates fremder Lanes, NICHT gelockert):**
Grade-Knee-Bänder der boden-post-Lane (crushBShare im Baseline-Band, R p50 ~216–217),
Glow-/Tonungs-Gates (glow-tonung, post-zielbild), Kuehle Kern-Chroma ≥ 0,05 gerendert
(Toe-Knee der post-kuehl-Lane), unlit-Rechtecke bytegleich, near-white ≤ 4,16 %,
worldfield.ts ausdrücklich draußen (läuft im merge-boden-flatgreen).

**Messbasis:** frozen boden-post-Probe WIEDERVERWENDET (`scripts/m11-boden-post-lichtkreis-probe.mjs
--dist dist`, Anchor 639/378, Disk 85, Ring 207–338, Luma-Band-Maske 55–200) + eigene
Probe `scripts/m11-post-encode-probe.mjs` (gleicher Anchor + gleiche Highpass-Definition,
dazu Encode-Kompressor-Tabelle und Masken-Pixel-Diff). Zweite Station (Pool-Zoom dist 6):
frozen `scripts/m11-groundtex-kontrast-probe.mjs` (`litHighpass` der Pool-Zoom-Cam,
Muster der Lane m11-worldgen-groundtex-kontrast-pool). Keine FPS-Messung → ohne flock.
Belege: `~/games/.evidence/m11-render3d-post-encode-poolstruktur/`.

**Messvarianz (wichtig für alle Band-Vergleiche):** das Lantern-Flicker (7 Hz, sim-
zeitgebunden, ±16 % Lichtintensität) macht outside-Highpass runspezifisch (gleicher Code
gemessen: outside 5,69 / 6,97 / 6,79 — ±10 %), inside ist stabil (6,45–6,74). Band-
Vergleiche therefore NUR zwischen benachbarten Runs mit identischem Harness (A/B im
selben Probe-Aufruf-Paar), nie gegen historische Einzelmessungen.

## K1 Vorher-Baseline — ERLEDIGT (#23763)

Belege: `~/games/.evidence/m11-render3d-post-encode-poolstruktur/` —
`boden-post-vorher-encode.json` (frozen Probe, game-cam), `groundtex-kontrast-probe-vor-encode.json`
(Pool-Zoom dist 6), beide pass=true, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

| Metrik | Station A (game-cam, frozen Probe) | Station B (Pool-Zoom dist 6, groundtex-Probe) |
|---|---|---|
| Highpass inside / outside | **6,74 / 5,69** | pool litHighpass std **7,7** (game litHighpass 13,39) |
| R p50 / p95 | 217 / 217 (clampRShare 86,8 %) | — |
| crushBShare | 3,9 % | — |
| near-white | 0 % (≤ 4,16 % ✓) | — |
| lit Rechtecke | #93450c / #d7670a (R−B 205) / #d65f06 | — |
| unlit Rechtecke (Luma) | 21,3 % / 21,5 % (bytegleich-Basis) | — |

R p50 liegt wieder bei 217 (nicht 216): die flatgreen-Weltseite hat den Boden im Kern
heller gemacht — der Grade-Knee-Ausgang liegt am Cap 1,0 × 0,85 × 255 = 216,75 → 217.
Das Erhalt-Band „R p50 ~216" liest sich damit als „Knee-Cap-Ausgang, kein harter Grade-
Clamp über 217"; crushBShare 3,9 % ist deutlich unter dem ~7 %-Band.

## K2 Encode: echter sRGB-Encode für helle Linearwerte — ERLEDIGT (#23764)

**Implementierung (`src/render3d/post.ts`):** HYBRID-Encode — unter `ENCODE_SRGB_LO = 0,5`
(Linear) bleibt der Einfach-Encode pow 1/2.2 bitgleich, ab der Schwelle greift die echte
sRGB-Piecewise-Kurve (IEC 61966-2-1). Begründung der Abweichung von „global sRGB":
die kuehl-Falsifikation a2 hat gemessen, dass GLOBALER sRGB-Encode die toe-Nahen
Dunkelwerte senkt (12,92-Segment unter pow-Kurve) und crushBShare 15,8 → 55,3 % bricht
(ERHALT-Bruch). Der helle Zweig ändert Dunkelwerte nie. Vorher-Override `?encode=pow`
(Muster `?dof=0`) ersetzt das alte `?encode=srgb`.

**Encode-Kennzahlen (Kompressor-Faktor je Luma-Stufe, Probe-JSON `encodeKompressor`,
Spiegel `encodeKompressor()` in post.ts):**

| Luma (linear) | pow 1/2.2 | sRGB-Piecewise |
|---|---|---|
| 0,10 | 1,598 | 1,687 |
| 0,30 | 0,877 | 0,887 |
| 0,50 | 0,663 | 0,659 |
| 0,70 | 0,552 | 0,541 |
| **0,85** | **0,497** | **0,483** |
| 0,95 | 0,467 | 0,453 |
| 1,05 | 0,443 | 0,427 |

**Befund (ehrlich): der Encode-Hebel ist als Struktur-Hebel FALSIFIZIERT.** Die sRGB-
Piecewise ist bei hellen Luma-Stufen sogar MINIMAL kompressiver als pow 1/2.2 (0,483 vs
0,497 bei 0,85) — der dokumentierte „Kompressor ~0,5" ist keine Besonderheit des
Einfach-Encodes, sondern die physikalische Eigenschaft JEDES wahrnehmbar normierten
Encodes bei hoher Luma. A/B-Messung (benachbarte Runs, gleicher Harness, Belege
`post-encode-vor-encode-pow.json` vs `post-encode-nach-encode-srgb.json`): inside-HP
6,45 → 6,45 (varianzneutral), outside 6,97 → 6,79 (−2,6 %, im ±5 %-Erhalt), crushBShare
4,0 → 3,7 %, near-white 0 %, unlit-Rechtecke bytegleich (#383729/#383829 identisch),
lit ±1/255 (#d7670a → #d7660a). Supervisor-Abbruchkriterium (~20 min ohne messbare
Highpass-Veränderung) damit GREIFT: Encode-Hebel als zweifelhaft/neutral markiert,
Implementierung bleibt (Briefing-mandated, Erhalt geprüft, kein Schaden), Struktur-
Hoffnung liegt auf K3 (Bloom-Maske).

**Fremde Datei (Anfrage notiert in `/home/ai/games/.dispatch/requests.md`):**
`tests/render3d-post-kuehl-bodenlicht.test.ts` Pin „Default bleibt Einfach-Encode"
(a1) musste auf den Hybrid-Encode aktualisiert werden — der Pin dokumentiert den Stand
VOR dieser Lane; die Messband-Pins (a2) sind unverändert. Begründung in dieser Doku.

## K3 Bloom lokal am Pool dämpfen (maskenbasiert) — ERLEDIGT (#23765)

**Implementierung (`src/render3d/post.ts`):** das Bloom-Additiv im Composite wird
innerhalb des Bodenlicht-Pools maskenbasiert gedämpft — `bloomAdd *= mix(1.0,
BLOOM_POOL_KEEP, poolMask)` mit radialem smoothstep-Fade; NUR der Bloom-Term, Szene/DoF/
Grade unberührt. Radius an den Bodenlicht-Pool gekoppelt: `BLOOM_POOL_R = 85/720` (frozen
Anker 85 px ≈ LANTERN_GROUND_RADIUS_M 2,45 m in der game-Kamera), Fade [0,75·R, 1,15·R],
KEEP = 0,4 (Werte EINMAL festgelegt, kein Suchlauf). Außerhalb `BLOOM_POOL_R_OUT` ist die
Maske exakt 0 → bitgleich (TS-Spiegel `bloomPoolMask()` gepinnt). Pool-Zentrum default
(0,5 / 0,5) UV — Approximation für den Kamera-Follow (frozen Anker 0,499/0,525), Doc-Kommentar
in post.ts. Runtime-Schalter `setBloomPoolMaskEnabled()` / `?bloommask=0` (Muster `?dof=0`).

**Messung (A/B, benachbarte Runs, encode=pow konstant):** inside-HP 6,46 → 6,43
(varianzneutral), outside 6,47 → 6,16 (Band), crushBShare/clampRShare unverändert.
**Pixel-Diff-Nachweis (`post-encode-maskdiff.json`, `--maskdiff bloommask=0`):**
inside-Disk meanDiff 0,53 = exakt der Rauschuntergrund desselben Laufs (A vs A-Wiederholung:
0,53) — der Masken-Effekt liegt UNTER der Flicker-/Sim-Drift-Rauschschwelle; outside-Ring
ist durch wandernde Mock-Gegner dominiert (maxDiff 94–95 in BEIDEN Paaren = Gegner-Bewegung,
nicht Maske).

**Befund (ehrlich): auch der Bloom-Hebel ist auf der Highpass-Metrik varianzneutral.**
Konsistent mit der kuehl-Falsifikation a1 (bloom=0: 6,10 vs 6,08 — jetzt auf dem
heutigen Weltstand bestätigt). Mechanistische Erklärung: der Bright-Pass-Threshold
0,72 greift auf LINEAREN RT-Werten — die Bodenpixel des Pools liegen mit Luma ≈ 0,49
(R lin 0,75 / G lin 0,42 / B lin 0,15) UNTER dem Threshold; die „Wasche" im Pool ist
der in der Szene additive Glow-Sprite (nicht der Bloom-Pass) — die Bloom-Maske kann
dahin nicht greifen. Die Maske bleibt implementiert (briefing-konform, Erhalt geprüft,
Schalter für Qualitätsstufen), liefert aber keinen Struktur-Gewinn.

**Station B (Pool-Zoom dist 6, frozen groundtex-Probe, Final-Stand nach K2+K3):**
pool litHighpass 7,7 → 7,7 (unverändert, Zielband ≥ 10 nicht erreicht).

## Zwischenbefund Struktur (K3, verbindlich — kein weiteres Werteloop)

Beide dokumentierten Rest-Hebel (Encode heller Linearwerte, Bloom-Wasche) sind
implementiert UND mit A/B-Beleg als varianzneutral falsifiziert: inside-HP bleibt
6,43–6,46 (Baseline 6,74 ± Flicker-Varianz), Zielband ≥ 10 mit diesen Hebeln
unerreichbar. Die tatsächlichen Kompressoren der Pool-Struktur sind:

1. **8-bit-Linear-SceneRT + Knee-Cap:** R p50/p95 = 217 = Grade-Knee-Ausgangs-Cap
   (1,0 × 0,85 × 255), clampRShare 86,8 % — die R-Varianz stirbt an der RT-Klemme
   (Hebel: HalfFloat-SceneRT = Pipeline-Umbau, laut Vorgänger-Lane verboten, hier
   NICHT angefasst) und an der Knee-Schulter (Steigung 0,29 — fremdes Gate der
   boden-post-Lane, Erhalt-Pflicht).
2. **Terrain-Albedo-Nahband** (Weltseite, worldfield/groundtex-Kette — ausdrücklich
   draußen; der Merge-Job misst die endgültige Weltseite).

Bedarf als eine Zeile in `/home/ai/games/.dispatch/requests.md` gemeldet.

## K4 Tests — ERLEDIGT (#23766)

`tests/render3d-post-encode.test.ts`, 10 Pins, alle grün: Hybrid-Encode-Vertrag (pow
unter ENCODE_SRGB_LO=0,5 bitgleich, sRGB-Piecewise darüber, Kompressor-Messband:
pow 0,497 > srgb 0,483 bei Luma 0,85 — Falsifizierungs-Pin), Maske-Grenzen (1 im
Kern, exakt 0 außerhalb BLOOM_POOL_R_OUT = bitgleich, C0 an beiden Fade-Enden,
monotone, Schalter aus → 0), Radius-Kopplung (BLOOM_POOL_R = 85/720, IN/OUT = 0,75/1,15×),
Uniform-Verdrahtung + setBloomPoolMaskEnabled, Erhalt-Pins (GRADE_KNEE_HI/LO/XMIN/XMAX +
gradeKnee-Spiegel, GLOW_CHROMA_BAND/RESTORE/FLOOR, SPLIT-Tints luminanz-neutral,
uBloom 0.9, Bright-Threshold 0.72, Körnung kanal-gleich).

**Fremde Pin-Anpassungen (K2, beide in requests.md notiert):**
`tests/render3d-post-kuehl-bodenlicht.test.ts` (a1 „Default bleibt Einfach-Encode" →
Hybrid-Vertrag) und `tests/render3d-glow-tonung.test.ts` (Encode-Literale in der
Reihenfolge-Prüfung; Reihenfolge selbst unverändert). Messband-Pins beider Lanes
unverändert.

## K5 Abnahme — ERLEDIGT (#23767)

- **Kontaktbogen (git):** `shots/abnahme/m11-post-encode-vorher-game.png` /
  `m11-post-encode-nachher-game.png` (nativ 1280×720, ?mock=1, game-Kamera;
  vorher = `?encode=pow&bloommask=0`, nachher = Default). Pool-Zoom-Crop 3x:
  `~/games/.evidence/m11-render3d-post-encode-poolstruktur/ad-kontaktbogen-vor-nach.png`.
- **Eigene Sichtprüfung** (vor AD-Termin): vorher|nachher praktisch identisch —
  flache neon-orange Kernplatte bleibt, deckt sich mit der Messung (beide Hebel
  varianzneutral).
- **AD-Urteil (art-director-Termin, Beleg Kontaktbogen + Subagent-Protokoll):
  FAIL — Note 2/5 am Pool-Struktur-Punkt** (AK „≥ 4/5" nicht erfüllt, ehrlich
  dokumentiert):
  - Textur im Lichtkreis Note 2: nur am Pool-Rand Sprenkel lesbar, Kern bleibt
    glatte Orange-Gradient-Platte (Vorgänger-Befund unverändert).
  - Ton Note 2: hochgesättigtes Neon-Orange (AD-Messung warmPct 42,9 % vs Ziel
    4,6 %, Sättigung 0,64 vs 0,37, Luma 82 vs 65) statt ZIELBILD-Amber.
  - Vorher/Nachher ehrlich „visuell identisch bis auf marginal hellere Rand-
    Aureole" — deckt sich mit der A/B-Messung (6,45 → 6,44).
  - AD-Konsequenz: Encode-/Masken-Implementierung als solche ok („A/B sauber,
    ehrlich unverändert"), aber die Platte entsteht NICHT beim Encode/Post —
    Boden-Licht-Shader (Pool-Farbe entschärfen Richtung Amber, Ground-Albedo/
    Textur-Anteil im Lichtkreis erhöhen) = Weltseite, nicht post. Deckt sich
    mit dem Bedarf-Eintrag (HalfFloat-RT oder multiplikative Weltseite).
- **Erhalt-Nachmessung (Final-Stand K2+K3, `post-encode-nach-final.json`):**
  crushBShare 4,0 %, near-white 0 %, unlit bytegleich (#383729/#383829), lit
  #d7670a/#d65f06 (R−B ≥ 200), outside-HP im Flicker-Band der Baseline.
- **Suite:** `npm test` 4513/4514 grün — 1 FAIL =
  `tests/render3d-groundtex-chunkvariant.test.ts` (TestTimeoutError 5 s unter
  Volllast; einzeln grün 10/10, kein post-Bezug — Fremd-Flake der groundtex-Lane
  unter Parallel-Lane-Last, hier NICHT behoben, deren Scope). `npx tsc --noEmit`
  rc=0, `npm run build` grün, Probe-Läufe 0 JS-Fehler (7 Läufe, Renderer
  Mesa Intel RPL-S, SwiftShader-frei).
- **ABNAHME-Kriterium Highpass ≥ 10 auf 2 Stationen: NICHT erreicht — ehrliche
  Dokumentation:** beide briefed Hebel sind mit A/B-Beleg varianzneutral
  (K2/K3-Befunde). inside-HP 6,43–6,46 (game-cam) / litHighpass 7,7 (Pool-Zoom).
  Die verbleibenden Kompressoren (8-bit-Linear-SceneRT + Knee-Cap 217, Knee-Schulter-
  Steigung 0,29, Terrain-Albedo-Nahband) liegen außerhalb der erlaubten Hebel —
  Bedarf unten.

**Bedarf (requests.md gemeldet):** Struktur im Laternen-Pool braucht post-seitig
entweder (a) HalfFloat-SceneRT (hebt die 8-bit-Linear-Quantisierung/Klemme an
R≈217, Pipeline-Änderung mit Mobile-Bandwidth-Kosten — Android-Doku beachten)
oder (b) die multiplikative Weltseiten-Kette (worldfield/groundtex, läuft im
merge-boden-flatgreen bzw. deren Folge-Lanes). Beide outside der erlaubten Hebel
dieser Lane.

## Lane-Ergebnis (gesamt)

Beide briefed Hebel implementiert, gemessen und mit A/B-Beleg als varianzneutral
FALSIFIZIERT (Encode-Kompressor-Tabelle: sRGB bei Luma 0,85 = 0,483 vs pow 0,497 —
minimal KOMPRESSIVER; Bloom-Maske unter Rauschschwelle, weil der Bright-Pass-
Threshold 0,72 über der linearen Pool-Luma 0,49 liegt und die „Wasche" ein
In-Scene-Glow-Sprite ist). Erhalt vollständig: crushBShare 3,9–4,2 % (Band ~7 %),
unlit bytegleich, near-white 0 %, lit-Korridore ±1/255, alle Glow-/Tonungs-Gates
grün, kühle Kern-Chroma unberührt (fx-shapes ≥ 0,05 Stand der kuehl-Lane).
Zielband inside-HP ≥ 10 ehrlich als mit diesen Hebeln unerreichbar dokumentiert;
Zielbild-Amber-Defekt („angemalt/neon") bleibt offen und braucht HalfFloat-RT oder
die Weltseiten-Kette.
