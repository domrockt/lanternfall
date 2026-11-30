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
