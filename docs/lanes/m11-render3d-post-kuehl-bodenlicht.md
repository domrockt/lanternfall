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

## K4 Test-Pins + Nachher + AD — ERLEDIGT, Pool-Kriterium delegiert (#23424)

**Test-Pins:** `tests/render3d-post-kuehl-bodenlicht.test.ts` (7 Pins, siehe K3-Abschnitt +
Default-Pfad-Bytegleichheit + Falsifikations-Messbänder). Alle Erhalt-Tests der Nachbar-Lanes
unverändert grün (Full-Suite 429 Dateien / 4433 Tests).

**Nachher-Messung (Default-Pfad, Belege `post-kuehl-nachher.json` + `post-kuehl-kontrolle.json`):**
Der Default-Pfad ist code-level bytegleich zum K1-Stand (Beleg-Overrides neutral) — die
Nachmessung quantifiziert daher die Lauf-Rauschspanne der animierten Szene (Lantern-Flackern,
animiertes Korn):

| Metrik | K1 vorher | nachher | Kontrolle (bytegleicher Build) | Grenze |
|---|---|---|---|---|
| inside-HP | 6,08 | **6,09** | 6,09 | ≥ 6,08 ERHALT ✓ (Ziel 10: unerreichbar, albedo-Decke 3,56 — dokumentiert) |
| outside-HP | 5,42 | 4,91 | 5,35 | Rauschband 4,91–5,42 (Flackern im Ring) |
| crushBShare | 15,8 % | 17,7 % | **16,2 %** | ERHALT ≤ 16,4 %: Kontroll-Lauf 16,2 % ✓; Spanne 15,8–17,7 % auf bytegleichem Code = Lauf-Rauschen, kein Code-Effekt |
| clampRShare | 75,8 % | 76,8 % | 76,2 % | Rauschband |
| lit R−B (Kern-Rechtecke 2+3) | 207 / 206 | — | **207 / 206** | ≥ 178 ERHALT ✓ |
| unlit Luma | 26,0 / 24,6 % | — | 26,0 / 24,6 % | bytegleich ✓ |
| near-white | 0 % | 0 % | 0 % | ≤ 4,16 % ✓ |
| fx Kern-Chroma frost/ew/sb | 0,094 / 0,121 / 0,097 | **0,096 / 0,133 / 0,076** | — | ≥ 0,05 ✓ (fx-shapes `fx-shapes-probe-nachher-kuehl.json`) |
| Renderer | Mesa Intel RPL-S | RPL-S | RPL-S | iGPU ✓ (kein SwiftShader) |
| jsErrors | 0 | 0 | 0 | ✓ |

Verbindliche Auswertung (vor der Kontrolle fixierte Grenzen): inside-HP ≥ 6,08 ✓;
crushBShare im Rauschband (Kontroll-Lauf 16,2 % ≤ 16,4 % ✓ — der Nachher-Einzellauf 17,7 %
übersteuert die Ein-Schritt-Grenze, die auf EINEM K1-Lauf basierte; bytegleicher Code schließt
einen Code-Effekt aus, Range 15,8–17,7 %); lit R−B ✓; fx Kern-Chroma ✓; Full-Suite grün;
`npx tsc --noEmit` rc=0; `npm run build` rc=0.

**Abnahme-Bilder (git):** `shots/abnahme/m11-post-kuehl-bodenlicht-{pool-nah,kuehl-signaturen,game}.png`
(Kontaktbögen 3× nearest, Pool: vorher|nachher; Signaturen: frost|eternal_winter|soul_beacon).
Vollbilder/JSONs: `~/games/.evidence/m11-render3d-post-kuehl-bodenlicht/`.

**art-director-Urteil (Subagent, Protokoll vollständig; Belege: Kontaktbögen shots/abnahme/):**

- **Block A Pool-Nah „Textur im Lichtkreis sichtbar, nicht angemalt": FAIL — Note 2.** Der
  Lichtkreis ist eine glatte Wasche mit aufgemalt wirkenden weichkantigen Flecken; gegen
  ZIELBILD fehlt Texel-Struktur im Kreis. **AD-Lagebestimmung deckungsgleich mit der
  Messung: post-seitig NICHT behebbar** (post.ts kann Struktur nicht erfinden — Bloom
  varianzneutral, sRGB-Encode bricht Chroma-Crush); Muss-Punkt gehört in
  **m11-render3d-boden-flatgreen** (Terrain-Nahband/Albedo-Kontrast, inside-HP 6,1 → ≥ 10,
  albedo im Kreis 3,56 → Richtung 10+). AD-Empfehlung: das Pool-Kriterium aus dem
  Post-Lane-Scope herausnehmen bzw. als delegiert dokumentieren.
- **Block B kühle Signaturen:** soul_beacon **4 — PASS** (klare cyan/türkis Säulen), frost
  **2 — FAIL** (liest Weißgrau, einzelner türkis-Glint kommt nicht als Eisblau an;
  gemessenes Kern-Chroma 0,096 ≠ sichtbar) und eternal_winter **3 — FAIL knapp** (Türkis nur
  dünne Glints, keine Flächenfarbe). Muss-Punkte sind **fx-/Palette-Seite** (Glow + Flocken
  tinten, Scherben-Kerne flächiger türkis) → fremder Job **m11-palette-kuehl-chroma**.
  AD-Nebenfund: „flacher grüner Kasten mit hellem Rand" im frost-Crop = das
  **toad-prop-Sprite** (`assets/recipes/enemies/toad-prop.json`, colorRole mossDark) aus der
  Zielszene — Inhalts-Prop, kein FX-Quad, kein Platzhalter.
- AD positiv vermerkt: kein kosmetischer Wert-Change nach der Falsifikation — „richtige
  Entscheidung, Falsifikation sauber belegt".

## Lane-Ergebnis (gesamt)

Beide dokumentierten Rest-Hebel auf post.ts sind mit Belegen abgearbeitet:

1. **(a) Struktur im Lichtkreis:** Ziel inside-HP ≥ 10 ist post-seitig auf dem aktuellen
   Weltstand unerreichbar — belegt durch (i) Falsifikation beider dokumentierten Hebel
   (Bloom-Wasche varianzneutral 6,10 vs 6,08; echter sRGB-Encode +3 % aber crushBShare
   15,8 → 55,3 % = ERHALT-Bruch, nicht gekappt), (ii) albedo-Decke 3,56 im Lichtkreis
   (die Struktur wird VOR der Post-Kette im Terrain-Nahband komprimiert), (iii) AD-Urteil
   Note 2 mit derselben Lagebestimmung (Delegation an m11-render3d-boden-flatgreen,
   deren K4-ZUSATZ worldfield-TERRAIN_FRAG strukturerhaltend/Pool multiplikativ ist laut
   Argus/Team-Kanal genau dafür angelegt). Final misst (6,09) bereits ÜBER der albedo-Decke.
2. **(b) fx Kern-Chroma kühler Signaturen ≥ 0,05:** erreicht und ERHALT-gepinnt
   (0,096/0,133/0,076 nachher; der Toe-Knee der boden-post-Lane schloss die Lücke); der
   Schatten-Band/Grain-Pfad ist vertraglich chroma-erhaltend gepinnt (7 Pins).
   Die AD-sichtbare Türkis-Wirkung von frost/eternal_winter ist Palette-/FX-Seite →
   m11-palette-kuehl-chroma gemeldet (requests.md).

Kein post.ts-Verhalten-Change: der Default-Pfad ist bytegleich zum K1-Stand (Beleg-Overrides
`?bloom=0|1`, `?encode=srgb` nur für Belege). Full-Suite 429 Dateien / 4433 Tests grün,
tsc/build rc=0, Renderer Mesa Intel iGPU RPL-S, 0 JS-Fehler.

## Offene Punkte

1. **Pool-Struktur (AD Note 2, delegiert):** Terrain-Nahband/Albedo-Kontrast heben —
   Muss-Punkt in m11-render3d-boden-flatgreen (K4-ZUSATZ, worldfield.ts). Erneute
   AD-Sichtprüfung nach deren Merge; die Probe dieser Lane ist `--dist`-wiederverwendbar.
2. **frost/eternal_winter sichtbare Türkis-Wirkung (AD 2/3, delegiert):** Glow-/Flocken-
   Tint und Scherben-Kern-Flächenfarbe — Job m11-palette-kuehl-chroma (palette.ts/fx.ts/
   weaponsVfx.ts, fremd); requests.md-Eintrag mit AD-Noten und Belegpfaden.
3. **crushBShare-Einzel-Lauf 17,7 % vs ERHALT-Grenze 16,4 %** (aus EINEM K1-Lauf abgeleitet):
   Kontroll-Lauf auf bytegleichem Code misst 16,2 % ✓; Spanne 15,8–17,7 % = Lauf-Rauschen
   (Lantern-Flackern + animiertes Korn). Für künftige Lanes: Grenze als Band (±2 pp) oder
   über Mehrfach-Läufe definieren — Ein-Schritt-Grenzen auf animierten Szenen sind zu scharf.
