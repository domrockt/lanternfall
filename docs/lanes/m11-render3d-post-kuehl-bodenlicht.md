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

## K2 Hebel (a) Struktur im Lichtkreis — in Arbeit (#23422)

Teilbeiträge werden einzeln gemessen (Bloom-Wasche, Encode-Charakter).

## K3 Hebel (b) dim-additive Glows schonen — offen (#23423)

## K4 Test-Pins + Nachher + AD — offen (#23424)
