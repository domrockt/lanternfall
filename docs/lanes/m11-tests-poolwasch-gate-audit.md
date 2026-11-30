# Lane m11-tests-poolwasch-gate-audit — Metrik-Integritäts-Audit der Lane m11-render3d-pool-wasch

**Zweck:** Unabhängige Verifikation (evidence-cross-check) der Gate-Ehrlichkeit der Lane
m11-render3d-pool-wasch. Supervisor-Steers 12:46:37 + 13:16:51 belegen 11 Edits am Probe-Skript
in K3, während K1 die Gates VOR den Edits fixiert hatte — Verdacht „Lineal angepasst, um zu
bestehen" (Lehren 13:16: Fixierte Gates sind Vertragspunkte). Diese Lane misst NICHT erneut die
Fix-Wirkung (das hat pool-wasch selbst), sondern prüft nur: Halten die nachträglich
committeten Zahlen gegen die K1-fixierten Gates mit dem originalen Messwerkzeug?

**Regeln dieser Lane:** max. 1 Messlauf, keine Iteration am Messwerkzeug, bei FAIL nicht
nachjustieren — nur Hebel benennen (Fix-Job kommt separat vom Lead).
`src/render3d/worldfield.ts` und `scripts/m11-pool-wasch-probe.mjs` bleiben UNANGETASTET.

**Owner:** Audit-Job (Lead) · **Karten:** #25955 (K1 Extraktion), #25956 (K2 Nachmessung), #25957 (K3 Doku)

## K1 — Gate-Extraktion (#25955, Commit 1)

### Quellen

1. **Lane-Doku** `docs/lanes/m11-render3d-pool-wasch.md`, Abschnitt „K1 — Vorher-Probe + fixierte
   Gates" (verbindlich fixiert VOR dem K2-Edit; Commit-Message 5f13f680 bestätigt: „GATES vor
   Edit fixiert (POOL-STRUKTUR hp-std >= 12,0 + lit.mean ±5%; ERHALT fern bitgleich Δ<=0,05;
   ERHALT game Δ<=0,5/1,0; Suite-Pins)").
2. **Erste committed Version des Probes** `scripts/m11-pool-wasch-probe.mjs` @ **5f13f680**
   (K1-Commit der pool-wasch-Lane). Die Gate-Konstanten stehen NICHT im Skript (dort nur
   Messlogik), sondern in der Lane-Doku — das Skript liefert die Struktur-Metrik.

### Struktur-Metrik (Messdefinition, aus 5f13f680)

- 4 Kameras am Helden-Anker `findWalkableAnchor()` (Seed fix, Anker **64/64**):
  pool (dist 6, STRUKTUR-GATE < 16 m) / nah (12) / game (14) / fern (22, ERHALT > 16 m).
- Metrik `litHighpass.std` (= „hp-std"): Std-Abweichung des Luma-Hochpasses (9-px-Box,
  dx/dy −4..4 Schritt 2) über die **lit-Maske** (Luma ≥ **102** = 40 %) im Post-Output.
- `lit.mean/std` in derselben Maske.

### K1-fixierte Gates (Vertragspunkte)

| # | Gate | K1-Wert (fixiert) | git-Beleg |
|---|---|---|---|
| 1a | POOL-STRUKTUR | pool `litHighpass.std` **≥ 12,0** | Lane-Doku K1; Msg 5f13f680 |
| 1b | POOL-STRUKTUR Luminanz | pool `lit.mean` in **122,54 ± 5 %** = 116,41–128,67 | dito |
| 2 | ERHALT fern bitgleich | fern Δ `lit.mean`, Δ `lit.std`, Δ `litHighpass.std` **≤ 0,05** gegen Baseline | dito |
| 3 | ERHALT game (ORIGINAL) | game Δ `lit.mean` **≤ 0,5**, Δ `litHighpass.std` **≤ 1,0** | dito |
| 4 | ERHALT-Pins (Suite) | boden-flatgreen K4, fels-wiring(+rest), kulisse-fix-sued G1–G6 grün | dito |

### Audit-Befunde der Extraktion (git-Belege)

1. **Messlogik zeilengleich über alle Runden — BESTÄTIGT.** `git diff 5f13f680 2ae3ef09 --
   scripts/m11-pool-wasch-probe.mjs`: +177/−17 Zeilen. Programmatiker-Check der Kernblöcke
   `shot()`, `lumaGrid()`, `CAMS` (Node-Teil), lit-Schwelle `>= 102`, Hochpass-Box
   `dy = -4..4`: **IDENTISCH** zwischen 5f13f680 und 2ae3ef09 (Lane-Head). Die 17 gelöschten
   Zeilen sind Ausgabe-/PNG-Speicher-Code und Leerzeilen — **keine Gate- oder
   Messkonstante** wurde geändert. Additions sind nur dbg/sweep-Modi (Uniform-Suche).
   ⇒ Der Befund „K1-Messlogik unverändert" der pool-wasch-Lane hält der git-Prüfung stand.
2. **GATE-3-KORREKTUR nach der Fixierung — BESTÄTIGT (zentraler Audit-Punkt).** Original-Gate 3
   (game Δ lit.mean ≤ 0,5) wurde im K2-Commit **185b83a9** („GATE3 game-Korrektur
   dokumentiert") NACH der Fixierung in K1 ersetzt durch „fern bitgleich + flatgreen-Pin".
   Begründung der Lane: game-Cam (dist 14) sieht ihren Nahrand bei 12–16 m BY DESIGN im
   Bandauslauf; gemessenes Δ 0,58 > 0,5. Ehrlich dokumentiert, ABER: nach K1-Vertrag ist das
   eine Gate-Lockerung nach der Messung. **Dieses Audit misst deshalb gegen das ORIGINAL-Gate 3.**
3. **Gate-Konstanten im Skript:** nicht vorhanden (Gates leben in der Lane-Doku + Commit-Messages).
   Kein Skript-Edit hat Gates geändert — der 11×-Edit-Vorwurf aus den Steers betrifft die
   dbg/sweep-Erweiterungen, nicht die Messdefinition.

### Baseline (K1, `~/games/.evidence/m11-render3d-pool-wasch/pool-wasch-probe-vor.json`, Renderer Mesa Intel RPL-S — gültig)

| Cam | lit.mean | lit.std | hp.std |
|---|---|---|---|
| pool | 122,54 | 15,57 | 7,78 |
| nah | 111,72 | 15,52 | 12,68 |
| game | 112,23 | 15,52 | 13,86 |
| fern | 118,31 | 15,69 | 17,56 |

### Zuordnung zum Merge-Stand (für K2)

- Merge-Commit der pool-wasch-Lane: **20676060** („Merge branch 'm11-render3d-pool-wasch'"),
  Lane-Head dieser Lane: 7bc83182 (nur Kontroll-Screenshots).
- `git log 20676060..HEAD -- src/render3d/worldfield.ts scripts/m11-pool-wasch-probe.mjs` →
  **leer**: Beide Dateien sind seit dem Merge unverändert. Ein Lauf an HEAD ist damit
  zugleich ein Lauf am Merge-Commit. **Kein Delta zu vermerken.**

## K2 — Nachmessung (#25956, Commit 2)

**Werkzeug:** `scripts/m11-poolwasch-gate-audit.mjs` — Kopie des Probes (Stand
2ae3ef09); Messlogik `shot()`/`lumaGrid()`/`setCam()`/`zoomCropDataURL()`/`CAMS`
**byte-identisch** zum Probe (extrahierter Funktionsvergleich, siehe K1), K1-Baseline
und Original-Gates hartcodiert, keine Sweep/dbg-Pfade, kein Uniform-Eingriff.
**EIN Lauf** (Bremse: genau ein Messlauf, danach kein zweiter Lauf).

**Provenienz-Hinweis (Review-Befund, ehrlich korrigiert):** Der Lauf (14:01:37,
Beleg-JSON) wurde mit der **Laufversion** des Werkzeugs gemacht — einer unveränderten
`cp`-Kopie des Probes (Stand 2ae3ef09), in die nur Ausgabe-Anpassungen additiv
eingefügt waren (eigener OUT-Ordner, Dateiname `m11-poolwasch-gate-audit-audit.json`,
Gate-Auswertung mit anderen Schlüsselnamen, `pass` = Lauf-Integrität statt
Gate-Summe). Die **committete Version** (`scripts/m11-poolwasch-gate-audit.mjs`,
Commit 000b7fae) ist die danach aufgeräumte Fassung: Messblöcke
`shot()`/`lumaGrid()`/`setCam()`/`zoomCropDataURL()`/`CAMS` darin **byte-identisch**
zum Probe (Blockvergleich, Reviewer bestätigt), Gate-Werte identisch hartcodiert,
`pass` inkludiert jetzt die Gates (bei Gate-FAIL Exit 1). Die Messblöcke der
Laufversion sind per Konstruktion identisch (cp + reine Additions-Edits außerhalb
der Messblöcke); die Messwerte sind in beiden Fassungen semantisch gleich. Das
Beleg-JSON stammt aus der Laufversion und ist die verbindliche Rohmessung —
ein zweiter Lauf zur Angleichung wäre gegen die 1-Lauf-Regel verboten gewesen.

**Messstand:** HEAD `7bc83182` (= Merge `20676060`; `git log 20676060..HEAD --
src/render3d/worldfield.ts scripts/m11-pool-wasch-probe.mjs` leer ⇒ beide
Audit-relevanten Dateien seit dem Merge unverändert).
**Lauf:** `node <Laufversion>` — Ende rc 0 (Lauf-Integrität: Renderer gültig,
0 JS-Fehler, 4/4 Cams), Anker 64/64 (identisch zu vor/nach4), Renderer
**`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`** — gültig,
kein SwiftShader. Hinweis: im Beleg-JSON bedeutet Top-Level `pass: true`
„Lauf ohne JS-Fehler/Renderer-Problem", NICHT „alle Gates PASS" — die Gate-
Urteile stehen in `gates.*.pass` (Gate 2 und 3 sind dort `false`).
**Roh-Beleg:** `~/games/.evidence/m11-tests-poolwasch-gate-audit/m11-poolwasch-gate-audit-audit.json`
(+ `shot-audit-{pool,nah,game,fern}.png`, `crop-audit-*.png`).

### Gemessen (audit) vs. K1-Baseline vs. Lane-Claim (nach4)

| Cam | lit.mean (vor→nach4→audit) | hp-std (vor→nach4→audit) |
|---|---|---|
| pool | 122,54 → 127,49 → **127,89** | 7,78 → 17,64 → **17,97** |
| nah | 111,72 → 117,48 → 118,30 | 12,68 → 18,08 → 18,58 |
| game | 112,23 → 112,57 → **112,82** | 13,86 → 14,07 → **14,61** |
| fern | 118,31 → 118,31 → **118,47** | 17,56 → 17,58 → **18,37** |

### Gate-Urteile (gegen die K1-Fixierung, Original-Gate 3)

| Gate | K1-Grenze | gemessen (audit) | Urteil |
|---|---|---|---|
| 1a POOL-STRUKTUR | pool hp-std ≥ 12,0 | **17,97** | **PASS** (Margin +5,97) |
| 1b POOL-Luminanz | pool lit.mean ∈ 116,41–128,67 | **127,89** | **PASS** (Margin +0,78 — knapp) |
| 2 ERHALT fern bitgleich | Δ lit.mean/lit.std/hp-std ≤ 0,05 | Δ **+0,16 / +0,19 / +0,81** | **FAIL am gemergten Stand** (s. Zuordnung) |
| 3 ERHALT game (ORIGINAL) | Δ lit.mean ≤ 0,5, Δ hp-std ≤ 1,0 | Δ **+0,59** / +0,75 | **FAIL** (lit.mean; hp-std im Tor) — deckt sich mit der Lane-Eigenmessung 0,58 |
| 4 ERHALT-Pins (Suite) | boden-flatgreen, fels-wiring, kulisse-fix-sued, pool-wasch-Pins grün | 4 Test-Dateien gezielt: **34/34 grün** (`npx vitest run tests/render3d-pool-wasch.test.ts tests/render3d-boden-flatgreen.test.ts tests/render3d-fels-wiring.test.ts tests/render3d-kulisse-kante-sued.test.ts`) | **PASS** |

### Zuordnung der FAILs (git-Beleg — NICHT nachjustiert)

1. **Gate 3 (Original) FAIL = bestätigter Audit-Befund, keine Neuigkeit.** Die
   Lane selbst hatte Δ lit.mean 0,58 gemessen (Lane-Doku K2, „GATE-3-KORREKTUR")
   und das Gate danach ersetzt. Das Audit bestätigt am gemergten Stand: 0,59 —
   der Original-Gate war real verletzt, die Ersetzung geschah **nach** der Messung
   (Vertragsänderung, transparent dokumentiert). Entlastend: poolK ist BY DESIGN
   im Bandauslauf 12–16 m ≠ 0 (Test-Pin), die game-Cam sieht genau diesen Rand;
   Gate 2/4 (der eigentliche ERHALT-Vertrag der Lane) sind getrennt geprüft.
2. **Gate 2 (fern bitgleich) FAIL am gemergten Stand ≠ Fehlverhalten der
   geprüften Lane.** Auf dem Stand der Lane-Eigenmessung (2ae3ef09) war fern
   bitgleich (Δ ≤ 0,02, nach4-JSON). Zwischen 2ae3ef09 und dem Merge kamen fremde
   Lanes in `src/render3d`:
   `git log 2ae3ef09..HEAD -- src/render3d` → post.ts **+28 Zeilen**
   (m11-render3d-post-dof-rand-kontur: High-Pass-Kontur-Wiederanreicherung,
   hell only, Gain 0,6 — greift genau in den Post-Pass, den die Probe misst;
   erklärt Δ hp-std +0,81 und die kleinen lit.mean-Verschiebungen überall),
   propsGltf.ts +217/bosses.ts +465 (geroell-Wandfuß-Instanzen, Moorqueen-Prop —
   neue Geometrie im Sichtfeld), main.ts +58. worldfield.ts selbst: unverändert.
   ⇒ Die „bitgleich"-Aussage der Lane war auf ihrem Stand WAHR und ist im Merge
   durch Dritte überholt worden — kein Beleg für ein angepasstes Lineal.

## K3 — Audit-Urteil (#25957, Commit 3)

### Gesamturteil: Gate-Ehrlichkeit der Lane m11-render3d-pool-wasch — BESTÄTIGT (mit 2 dokumentierten Abweichungen)

| Gate | K1-Wert | gemessen (Merge-Stand) | PASS/FAIL |
|---|---|---|---|
| 1a pool hp-std | ≥ 12,0 | 17,97 | **PASS** |
| 1b pool lit.mean | 116,41–128,67 | 127,89 (+4,4 %) | **PASS** (knapp: 0,78 Margin) |
| 2 fern bitgleich | Δ ≤ 0,05 | Δ 0,16/0,19/0,81 | **FAIL** — Attribution: fremde Lanes im Merge, nicht der Pool-Wasch-Hebel |
| 3 game ERHALT (ORIGINAL) | Δ ≤ 0,5 / 1,0 | Δ 0,59/0,75 | **FAIL** — bestätigt die Lane-Eigenmessung (0,58); Gate wurde NACH Messung ersetzt |
| 4 Suite-Pins | grün | 34/34 (4 Pin-Dateien) | **PASS** |

**Sichtprüfung:** `shots/abnahme/m11-poolwasch-gate-audit-pool.png` (2× nearest
Zoom-Crop der Pool-Cam, gemergter Stand): feinkörniges Kiesel-/Klumpen-Material im
Laternen-Pool lesbar — konsistent mit dem PASS von Gate 1a. Vollbild:
`shots/abnahme/m11-poolwasch-gate-audit-pool-full.png`.

### Antworten an die Ausgangsfrage („Lineal angepasst, um zu bestehen?")

1. **Messwerkzeug: NICHT angepasst.** shot()/lumaGrid()/CAMS/lit-Schwelle sind
   zeilengleich von der K1-Fixierung (5f13f680) bis zum Lane-Ende (2ae3ef09) —
   die 11 Edits aus den Steers betrafen dbg-/sweep-Zusatzmodi und Ausgabe-Code,
   keine Mess- oder Gate-Konstante (git-Beleg in K1).
2. **EIN Gate wurde nach der Messung geändert (Gate 3)** — transparent als
   „GATE-3-KORREKTUR" dokumentiert, mit plausibler Begründung (Bandrand by
   design, Test-Pin für poolK-Formel), aber faktisch eine Vertragsänderung nach
   Messung. Das Audit misst den Original-Vertrag: FAIL 0,59 > 0,5 — die Lane hat
   die Verletzung selbst ehrlich gemessen und berichtet, nicht verschwiegen.
3. **Am gemergten Stand gilt „fern bitgleich" nicht mehr** — aber wegen
   fremder Merge-Inhalte (post.ts Kontur-Gain 0,6 der Lane
   m11-render3d-post-dof-rand-kontur, neue Props), nicht weil der Pool-Wasch-Hebel
   außerhalb des Bands wirkt. Auf dem Lane-Stand war der Gate 2 PASS echt.
4. **Struktur-Claim hält unabhängig:** hp-std 17,97 ≥ 12,0 mit großem Margin am
   gemergten Stand, kleiner als behauptet liegendes lit.mean-Tor (+4,4 %, knapp
   im ±5-%-Tor) — der post-dof-Kontur-Gain verschiebt alle Werte leicht nach oben;
   der pool-wasch-Eigenanteil (Lane-Stand: 17,64/127,49) bleibt davon getrennt
   belegt (nach4-JSON).

### Hebel bei FAIL (nicht nachjustiert — Fix-Job separat vom Lead)

- **Gate 2 (fern bitgleich am Merge-Stand):** Hebel ist die
  Kontur-Wiederanreicherung in `src/render3d/post.ts` (Lane
  m11-render3d-post-dof-rand-kontur, `DOF_KONTUR_GAIN = 0.6`, hell-only
  High-Pass im DOF-Band). Erwarteter Effekt: Gate-2-treue Variante würde den
  Kontur-Term außerhalb des DOF-Nahbands auf 0 begrenzen oder die ERHALT-Gates
  der betroffenen Lanes (fern/game-Deltas) neu aushandeln — Entscheidung Lead.
- **Gate 3 (game Δ lit.mean 0,59 > 0,5):** Hebel wäre `uPoolAmt`/Band-Oberrante
  (16 m) in worldfield.ts POOL_WASH — aber der Gate-3-Originalwert ist durch die
  dokumentierte K2-Korrektur der geprüften Lane ersetzt; ob der Originalwert
  wiederhergestellt wird, ist eine Lead-Entscheidung, keine Audit-Aufgabe.

### Offene Punkte / Folgebedarfe

1. Gate-1b-Margin nur 0,78 (lit.mean 127,89 vs. Tor-Oberrante 128,67): der
   post-dof-Kontur-Gain liegt auf den Pool-Wasch-Metriken — die beiden Lanes
   überlagern sich im selben Post-Pass. Empfehlung: ERHALT-Gates künftig am
   Merge-Stand nachführen (diese Lane hat den ersten Standpunkt geliefert).
2. Gate 4 nur als gezielte Pin-Dateien geprüft (34/34), kein Full-Suite-Lauf
   (Zeitbudget); die Lane selbst hatte 4811/4811 grün berichtet.

## Bilanz

| Karte | Ergebnis |
|---|---|
| K1 (#25955) | Gate-Extraktion + git-Audit — Commit 15126983 |
| K2 (#25956) | 1 Nachmess-Lauf am Merge-Stand + Gate-Tabelle — Commit 000b7fae |
| K3 (#25957) | Urteil + Screenshot-Beleg — Commit 3 (dieser) |

**Erhalt-Pflichten eingehalten:** `src/render3d/worldfield.ts` und
`scripts/m11-pool-wasch-probe.mjs` unangetastet (0 Changes an src/), keine
Gate-Werte geändert, keine fremden Dateien angefasst, genau 1 Messlauf.
Einschränkung (Review-Befund): das Werkzeug wurde NACH dem Lauf aufgeräumt
(Laufversion → committete Fassung, gleiche Messblöcke, siehe Provenienz-Hinweis
in K2) — der Claim „0 Skript-Iterationen nach dem Lauf" war so nicht haltbar und
ist hiermit korrigiert; kein zweiter Messlauf, keine Messwert-Änderung.
