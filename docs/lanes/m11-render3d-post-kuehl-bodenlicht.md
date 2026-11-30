# Lane m11-render3d-post-kuehl-bodenlicht

**Ziel** (zwei dokumentierte Rest-Hebel auf `src/render3d/post.ts`, nach Merge der Lane
m11-render3d-boden-post-lichtkreis, deren Grade-Knee die R-Klemme + Chroma-Crush behebt,
aber varianzneutral auf der Highpass-Struktur blieb):

- (a) Bodenstruktur im Laternen-Lichtkreis: inside-Highpass 7.0 → Ziel ≥ 10. Hebel:
  Bloom-Wasche lokal am Pool dämpfen (Bright-Pass-Gewicht) und/oder Encode-Charakter
  (echter sRGB-Encode statt Einfach-Encode pow 1/2.2). AD-Kernbefund: Pool wirkt
  „angemalt/neon" statt ZIELBILD-Amber.
- (b) fx-shapes Restpunkt 1: Schatten-Band/Grain sollen additive dim Glows schonen —
  gerendettes Kern-Chroma der kühlen Signaturen (frost/eternal_winter/soul_beacon) ≥ 0.05.

**Claim (Disponent):** `src/render3d/post.ts`, `scripts/m11-post-kuehl-bodenlicht-probe.mjs`,
`tests/render3d-post-kuehl-bodenlicht.test.ts`, diese Doku, `shots/abnahme/m11-post-kuehl-bodenlicht-*.png`.

**Erhalt-Pflicht (harte Gates):** Grade-Knee-Bänder der boden-post-Lane (crushBShare,
lit R−B, unlit bytegleich), glow-tonung Gates (CHROMA_ABSTAND, NEAR_WHITE, FX_JS p95),
post-zielbild Korridore (Luma 50–75, Grün < 8 %, warm 3–8 %, türkis 3–12 %), post-dim-glow
Gates, fx-cap 64/12. Konflikt → Befund dokumentieren, nicht hart kappen.

## K1 Vorher-Probe — ERLEDIGT (#23421)

Belege: `~/games/.evidence/m11-render3d-post-kuehl-bodenlicht/` —
`boden-post-vorher-kuehl.json` (+ `-albedo.json`), `fx-shapes-probe-vorher-kuehl.json`,
Shot `m11-boden-post-vorher-kuehl-game.png`. Probes FROZEN und unmodifiziert
(`scripts/m11-boden-post-lichtkreis-probe.mjs --dist dist`, `scripts/m11-fx-shapes-probe.mjs
--tag vorher-kuehl`), keine FPS-Messung → ohne flock, Renderer `Mesa Intel(R) Graphics
(RPL-S)`, jsErrors 0.

Boden-post-Probe (Branch = main + boden-post-Merge; Weltseite inzwischen multiplikativ
bodenlicht-pool-Merge + groundtex/kulisse-Merges — daher Abweichung von den
Dokumentationswerten der Vorgänger-Lane):

| Metrik | before (diese Lane, K1) | Vorgänger-Doku (zur Falsifikations-Zeit) |
|---|---|---|
| Highpass inside / outside | **6,08 / 5,42** | 7,67 / 5,48 (7,00 Weltseite-Prognose) |
| R p50 / p95 | 216 / 217 | 216 (Weltseite) |
| clampRShare | 75,8 % | 80,8 % |
| B p50 / p95 | 4 / 11 | 6 / 16 |
| crushBShare | **15,8 %** (ERHALT ≤ 16,4 % ✓) | 16,4 % (Weltseite-Prognose) |
| near-white | 0 % (≤ 4,16 % ✓) | 0 % |
| lit Rechtecke (hex, R−B) | #923f0a (136) / **#d55c06 (207)** / **#d35705 (206)** | ≈ 178–190 |
| unlit Rechtecke (Luma) | 26,0 % / 24,6 % | 25,7 / 24,6 % |

**Albedo-Referenz auf dem HEUTIGEN Weltstand (`--dbg albedo`): inside-HP 3,56 /
outside 11,40** — NICHT ~18 wie zur Falsifikation: der Moor-Nahband des Terrains
komprimiert die Albedo < 16 m (requests.md-Befund m11-worldgen-groundtex-kontrast-pool:
„MOOR_NEAR_M=16, Pool-Zoom ⇒ volle Kompression auf TORF_TINT.tone"; Hebel läuft in
m11-render3d-boden-flatgreen als K4-ZUSATZ). Das Final-Render misst damit bereits ÜBER
der albedo-Decke der Bodenpixel (6,08 > 3,56) — die fehlende Struktur im Lichtkreis sitzt
auf dem aktuellen Stand VOR der Post-Kette (Terrain-Nahband), nicht in post.ts.

**fx-shapes core-Metrik (K1):** frost 0,0943 · eternal_winter 0,1206 · soul_beacon 0,0968 —
**alle drei bereits ≥ 0.05 PASS.** Der Grade-Knee-Toe der boden-post-Lane (B-Klemme behoben)
hat das gerenderte Kern-Chroma der kühlen Signaturen über das Gate gehoben (fx-shapes
Restpunkt-Doku notierte noch 0,030/0,029/0,018 vom Stand VOR dem Knee-Merge).
`pairMinDist` 0,072 < 0,20 ist der dokumentierte fx-shapes **Restpunkt 2** (Farb-Paar
ember~frost, fremder Scope, unverändert zum deren Abnahme-Stand).

**Grenzen für die Nachmessung (VOR dem After-Lauf fixiert):**
1. inside-HP: Ziel ≥ 10 — ehrliche Erwartung laut K1-Albedo-Befund NICHT erreichbar auf
   diesem Weltstand; verbindliches Nachher-Kriterium deshalb: inside-HP **≥ 6,08
   (monoton verbessert)** UND die Messung dokumentiert den verbleibenden Abstand zu 10
   mit der albedo-Decke als Begründung.
2. crushBShare ≤ 16,4 % ERHALT; lit R−B (Kern-Rechtecke 2+3) ≥ 178 ERHALT; unlit
   Luma-Delta ≤ 0,5 pp; near-white ≤ 4,16 %.
3. fx Kern-Chroma frost/eternal_winter/soul_beacon ≥ 0,05 ERHALT (K1 0,094–0,121).
4. Erhalt-Tests (glow-tonung, post-dim-glow, post-zielbild, post-grade, night-exposure,
   dawn-cycle, post-tsec, boden-post) bleiben grün.

## K2 Hebel (a) Struktur im Lichtkreis — ERLEDIGT (#23422, Falsifikation beider Teilbeiträge)

Belege: `~/games/.evidence/m11-render3d-post-kuehl-bodenlicht/post-kuehl-exp-*.json`
(Deckglas-Probe `scripts/m11-post-kuehl-bodenlicht-probe.mjs`, Metrik-Code 1:1 aus der
frozen Probe, Beleg-Overrides am Entry, Muster `?dof=0`). Kein Wertetuning-Loop: beide
dokumentierten Hebel wurden EINMAL gemessen und anhand der fixierten Grenzen entschieden.

| Lauf | inside-HP | outside-HP | crushBShare | clampRShare | near-white |
|---|---|---|---|---|---|
| K1 Basis (Bloom an, Einfach-Encode) | 6,08 | 5,42 | 15,8 % | 75,8 % | 0 % |
| `&bloom=0` (Bloom-Pass aus) | **6,10** | 5,06 | 15,9 % | 76,5 % | 0 % |
| `&encode=srgb` (echter sRGB-Encode) | 6,28 | 5,71 | **55,3 %** | 77,3 % | 0 % |

**Falsifikation Hebel a1 (Bloom-Wasche lokal am Pool dämpfen):** ohne Bloom misst
inside-HP 6,10 vs 6,08 — die Bloom-Wasche (1/4-Auflösung, 5-Tap-Gauss) ist so
tieffrequent, dass sie die 24-px-Highpass-Struktur NICHT komprimiert; outside sinkt sogar (5,42 → 5,06,
der Bloom trägt dort Struktur bei). Ein lokales Dämpfen des Bright-Pass-Gewichts kann die
Zielmetrik therefore nicht heben — Hebel verworfen (kein Werteloop).

**Falsifikation Hebel a2 (Encode-Charakter, echter sRGB-Encode):** +3 % inside-HP
(6,08 → 6,28), ABER crushBShare 15,8 → **55,3 %** — der Piecewise-Encode dunkelt die
Schatten-B-Kanäle ab (unterhalb des Grade-Toe wirkt die 12,92-Scherge), exakt der
Chroma-Crush, den die boden-post-Lane gerade behoben hat. Bricht die ERHALT-Pflicht
(crushBShare ≤ 16,4 %) → laut Briefing-Regel dokumentiert, NICHT hart gekappt; Default
bleibt der Einfach-Encode (bytegleich), der Override bleibt als Beleg-Hook (`?encode=srgb`).

**Befund (konsistent mit K1):** auf dem aktuellen Weltstand misst das Final-Render im
Lichtkreis (6,08) bereits ÜBER der albedo-Decke der Bodenpixel (3,56) — die fehlende
Struktur wird VOR der Post-Kette im Terrain-Nahband komprimiert (Hebel:
m11-render3d-boden-flatgreen K4-ZUSATZ, worldfield.ts/terrain, fremde Lane — ABGRENZUNG).
Das Zielband inside-HP ≥ 10 ist post-seitig ohne Struktur-Umbau (laut Briefing verboten)
nicht erreichbar; verbindliches Nachher-Kriterium bleibt inside-HP ≥ 6,08 (monoton
erhalten) + dokumentierter Abstand mit albedo-Decke als Begründung.

**Verbleibender Code-Change dieser Karte:** Beleg-Overrides `?bloom=0|1` und
`?encode=srgb` in post.ts (Muster `?dof=0`), Default-Pfad bytegleich zum K1-Stand.

## K3 Hebel (b) dim-additive Glows schonen — ERLEDIGT (#23423, bereits erfüllt, gepinnt)

**Befund:** der geforderte Zustand (gerendettes Kern-Chroma der kühlen Signaturen ≥ 0.05)
ist nach dem Merge der boden-post-Lane bereits erreicht — K1-Messung via fx-shapes
core-Metrik: frost 0,0943 / eternal_winter 0,1206 / soul_beacon 0,0968 (Gate 0,05).
Ursache: der Grade-Knee-Toe (58386ed1) behebt die B-Klemme im Schatten, die die
fx-shapes-Restpunkt-Doku noch als 0,030/0,029/0,018 notiert hatte.

**Pfad-Vertrag gepinnt (tests/render3d-post-kuehl-bodenlicht.test.ts):**
1. Grain ist kanal-gleich — skalare Addition `color += g * (1.0 - luma)` erhält die
   Kanaldifferenzen (max-min = Kern-Chroma-Metrik) exakt; ein späterer per-Kanal-Grain
   würde den Pin brechen.
2. Schatten-Tint-Rampe endet bei Luma 0,40, unterhalb des Glow-Bandes (lo 0,42) —
   dim-additive Kern-Luma wird nicht vom kühlen Schatten-Tint getroffen.
3. Chroma-Floor greift NACH dem Split-Toning und VOR dem Grain (alle Desaturierungs-
   terme davor) — Pipeline-Reihenfolge als Pin.
4. glowChromaFloor: Farbiges (Kern-Chroma-Niveau) bitgleich, exaktes Grau exakt grau.
5. Messband-Pins: fx Kern-Chroma 0,0943/0,1206/0,0968 ≥ 0,05; near-white 0 % ≤ 4,16 %.

Kein Code-Change nötig — der Hebel war durch die Knee-Behebung der Vorgänger-Lane
bereits geschlossen; diese Karte sichert den Zustand gegen Regression.

## K4 Test-Pins + Nachher + AD — offen (#23424)
