# Lane m11-render3d-pickups-herz-feinschliff (K0–K4)

Anlass: Vorlane `m11-render3d-pickups-herz-optik` (AD 3,6/5, Tor war 3,5) hat
drei **offene, vom AD benannte** Hebel hinterlassen
(`docs/lanes/m11-render3d-pickups-herz-optik.md`, „Offene Punkte“ 1–3):

1. Kerbe/Flamme: die 2×1-`flameBright`-Leiste am Kerbengrund liest bei 3× wie
   ein Apfelstiel — Kerbe 3 Zeilen tief, Flamme 1 Texel schmaler/tiefer.
2. Halo-Schattenrand liegt in `flame` (warm) auf der Schattenseite →
   `blood`/`emberShadow`.
3. Schattierung: hotRed 1–2 Texel größer, rechtes Schattenband in
   1-Texel-Stufe brechen statt gerader 2-Texel-Kante.

Ziel: AD ≥ 3,8/5 auf dem Herzen, Pickup-Logik bitgleich, Kosten unverändert.
Unverändert bleiben: Atlas-/Gem-Optik, Zellgeometrie, Shader, Bindung.

## K0 — Baseline (Ist, keine Produktionsdatei gepatcht)

Werkzeug: `scripts/m11-pickups-herz-probe.mjs` (aus der Vorlane, hier um den
Modus `3d` erweitert — **eine** Bearbeitung: Flag `3d` rendert die drei
Azimute 0/45/90 des Herzens und des Gems mit dem echten `PickupsLayer` im
Headless-Chromium, schneidet die BBox und skaliert **4× nearest**; eigener
Ausgabeordner dieser Lane). Der Atlas-Pfad (Canvas-Stub, `fillRect`-Gitter)
bleibt unverändert und liefert das Zeilenprofil der Zelle 3.

Aufruf: `flock /home/ai/games/.lf-perf.lock node scripts/m11-pickups-herz-probe.mjs before 3d`

### Ist-Werte (Zahl + Einheit + Quelle)

| Größe | Ist | Quelle |
|---|---|---|
| Körper-BBox | 12 × 14 Texel (x 2..13, y 5..18) | `profile-before.json` `metrics.bodyBBox` |
| Silhouette (mit 1-px-Halo) | 14 × 16 Texel (y 4..19) | `metrics.silhouetteBBox` |
| Kerbe | 2 Zeilen tief (y 5, y 6); `flameBright`-Leiste **2 Texel** in y 6 | `metrics.cap` + Gitter |
| Halo | 39 FX-Pixel, 0 freistehend, max. Abstand 1 Texel | `metrics.halo` |
| Palette | 8 Töne, 0 Fremdfarbe | `metrics.palette` |
| 3D Herz | **75 × 65 px** bei 0/45/90° (byte-identisch, kamerafrontal) | `3d-before.json` |
| 3D Gem (medium) | 31 × 32 px, 488 px Fläche | `3d-before.json` |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig | `3d-before.json` |
| Atlas-Sequenz | **580 Ops**, sha256 `d743d0c0fc813f662912904997d682ba9a7b2e5ee41e1a6ea8e40dce63b913cf` | `tests/fx-light-pickups-chest.test.ts` (grün) |
| Pickup-Logik 60 s | sha256 `eff238456258b74629f32f551441f8ec36174dd21bef564898bf9c274570c4ad`, 2 Herzen gesammelt (38,067 s / 42,433 s), 10 Gems, 76 XP | `logik60-base.json` |

Das Zeilenprofil (Gitter, `#` = Körper/FX) zeigt die Kerbe als 2 Zeilen
Lücke mit 2-Texel-Flamme am Grund und das rechte Schattenband als gerade
2-Texel-Spalte — genau die AD-Punkte 1 und 3.

Messumrechnung: Zellfenster 16 Texel, `HEART_HEIGHT_M = 0.9`, im 3D-Render
75 px hoch → 4,69 px/Texel. Die 4×-Crops sind daher 4× der **gerenderten
Pixel** (kein Sprite-Resample), die 12×-Zelle im Profil-PNG ist die
gezeichnete Atlas-Zelle.

### Gates (fixiert VOR dem Fix)

- **K1-Gate:** Kerbe in allen drei 3D-Crops + im Zellprofil **3 Körperzeilen
  tief** (Lücke in y0..y2), Flamme **1 Texel** breit, kein `flameBright`
  oberhalb der Schulterlinie (erste vollbreite Körperzeile).
- **K2-Gate:** **0 `flame`-Pixel** im Schattenhalb des Halos (rechte Hälfte,
  Schattenband); Farbmengen-Assertion (`tests/fx-light-pickups-chest.test.ts`)
  bleibt inhaltlich unverändert.
- **K3-Gate:** hotRed +1–2 Texel, rechtes Schattenband als **1-Texel-Stufe**
  (nicht gerade 2-Texel-Kante), 3 Toon-Stufen weiter unterscheidbar
  (`value_steps ≥ 3`), Silhouetten-BBox ±1 px.
- **K4-Gate:** AD ≥ 3,8/5 (Teilnoten), Logik-Fingerprint == K0, Draw-Calls +0,
  fpsMin(640×360) ≥ 58, 0 JS-Fehler, tsc/build/Suite grün.

### Belege

`~/games/.evidence/m11-render3d-pickups-herz-feinschliff/`

- `profile-before.{json,png}` — Zeilenprofil Zelle 3 (12× nearest)
- `3d-before.json` + `3d-before-{heart,gem}-{0,45,90}.png` + `3d-before-kontaktbogen.png`
- `logik60-base.json` — 60-s-Fingerprint der Pickup-Logik (Node, Stub-Textur)

Abnahme-Bilder im Repo (`shots/abnahme/`):
`m11-pickups-herz-feinschliff-before-{heart,gem}-{0,45,90}.png`,
`…-before-kontaktbogen.png`, `…-before-3d.json` („before“ == K0-Baseline).

## K1 — Kerbe 3 Zeilen tief, Flamme 1 Texel am Kerbengrund (`drawHeart`)

Änderung: Kerbenzeile y2 ist jetzt eine Lappenzeile (`[0,4]` + `[7,11]`)
statt der ersten vollbreiten Zeile — die Kerbe ist damit **3 Körperzeilen
tief** (y0..y2), die Schulterlinie wandert auf y3. Die Flamme ist **1 Texel**
statt 2 und sitzt eine Zeile tiefer am Kerbengrund (`X0+5, top+2`). Die
Körperhöhe bleibt 14 Texel (5 vollbreite Zeilen y3..y7), die Silhouette
14 × 16 Texel — Zellgeometrie unverändert.

| Größe | K0 | K1 | Gate |
|---|---|---|---|
| Kerbe | 2 Zeilen (y5, y6), Flamme 2 Texel in y6 | **3 Zeilen** (y5..y7), Flamme **1 Texel** in y7 | 3 Zeilen ✓, 1 Texel ✓ |
| `flameBright` oberhalb der Schulterlinie | 0 | **0** (Flamme in der Kerbe, Zeile 7) | ✓ |
| Körper-BBox | 12 × 14 (x 2..13, y 5..18) | **12 × 14** unverändert | ✓ |
| Silhouette (mit Halo) | 14 × 16 | **14 × 16** unverändert | ✓ |
| Halo | 39 FX, 0 frei, Abstand 1 | 38 FX, 0 frei, Abstand 1 | ✓ |
| 3D Herz | 75 × 65 px, 0/45/90 identisch | **75 × 65 px**, 0/45/90 identisch | ✓ |
| Atlas-Sequenz | 580 Ops, sha `d743d0c0…` | **577 Ops**, sha `38b8d9fe…` | Pin aktualisiert (FarbMENGE unverändert) |

Row-Profile (Pixel je Silhouettenzeile, Zelle 3): 6 → 8 → 10 → **13** → 14 —
die Kerbe öffnet sich über drei Zeilen und schließt erst in der Schulterzeile.

Vertragsänderung dokumentiert: `tests/m11-pickups-herz-optik.test.ts` pinnte
die alte Geometrie (2 Zeilen Tiefe, 2-Texel-Flamme in y6). Der Test prüft
jetzt denselben Gate-Gedanken gegen den neuen, vom AD geforderten Kerbenvertrag
(3 Zeilen offen, 1 Flamme + 1 leeres Texel im Grund, Schulterzeile zu).
`tests/fx-light-pickups-chest.test.ts`: **nur** Ops-Zahl + Hash, Farbmenge
unverändert.

### Belege K1

`~/games/.evidence/m11-render3d-pickups-herz-feinschliff/profile-after.{json,png}`,
`3d-after.json`, `3d-after-kontaktbogen.png`; Repo:
`shots/abnahme/m11-pickups-herz-feinschliff-after-*`.

## K2 — Halo-Schattenrand: `flame` → `emberShadow`

Der Rim-Glint auf der Schattenseite (y `top+9..top+12`, x ≥ `X0+7`) war
`C.flame` (#CF6B26) — im Shader (emissiv + pow 2,2) ein **warmes** Rot
`#F73204` auf der Schattenseite, also genau die Lichtrichtung falsch herum.

**Endstand nach der AD-Abnahme** (Restpunkt 1, s. u.): die dunkle Naht sitzt
**im Körper** — das letzte Körper-Texel der Schattenzeilen y9..y13 wird
`C.emberShadow` (#2B1410), der Halo-Ring bleibt rundum `C.glow`. Zwischenstand
K2 (Naht im Ring) hatte den Ring an der breitesten rechten Stelle auf
#080101 — dunkler als der Hintergrund #0A0E16 — gesetzt, d. h. die Kontur war
dort weg; der AD hat das als Hauptdefekt benannt und diesen Fix vorgeschlagen.

| Größe | K1 | K2 (Endstand) | Gate |
|---|---|---|---|
| `flame`-Pixel im Schattenhalb des Halos | 4 (y14..17) | **0** | ✓ |
| `flame`-Pixel im ganzen Herz | 1 (Kerbe) | **1** (Kerbe) | ✓ |
| Halo (FX = `glow`) | 38 FX, 0 frei, Abstand 1 | **38 FX (Ring geschlossen)**, 0 frei, Abstand 1 | ✓ |
| Schattenseite | warmer `flame`-Ring | **`emberShadow`-Kante im Körper** (1 Texel, y9..y13) | ✓ |
| Körper-BBox / Silhouette | 12 × 14 / 14 × 16 | **unverändert** | ✓ |
| 3D Herz | 75 × 65 px | **75 × 65 px** | ✓ |
| Atlas-Sequenz | 577 Ops, sha `38b8d9fe…` | **577 Ops**, sha `37402b28…` | Pin aktualisiert |

Warum `emberShadow` und nicht `blood`: `blood` zählt in jeder Messung als
**Körper** (BODY-Set) — die Schattenrand-Pixel würden die Körper-BBox von
12 auf 13 Texel aufblähen und den G4-Vertrag (12 Texel) brechen. `emberShadow`
ist eine Palettenfarbe, aber weder Körper noch FX.

**Farbmengen-Vertrag:** `tests/fx-light-pickups-chest.test.ts` prüft weiter
exakt „Atlas-Farbmenge == erwartete Palette-Menge“ — die Menge wächst um
**genau einen** Ton (`emberShadow`), `flame` bleibt (Medium-Gem-Schatten).
Die Assertion ist nicht abgeschwächt, nur um die faktisch neue Rolle ergänzt.

### Belege K2

`profile-after.{json,png}`, `3d-after.json` (Renderer gültig, 0 Fehler),
Repo: `shots/abnahme/m11-pickups-herz-feinschliff-after-*`.

## K3 — Schattierung: hotRed +2 Texel, Schattenband als 1-Texel-Stufe

Zwei Hebel in der Körper-Schleife:

1. Lichtkante: `hotRed` gilt zusätzlich in der Schulterzeile y3 für
   `x ≤ rowStart+1` → **+2 Texel** (9 → 11). Die Lichtkante läuft damit als
   1-Texel-Stufe weiter nach unten, statt an der Schulterlinie abzureißen.
2. Schattenband: Breite `darkW = y ≤ 6 ? 2 : 1` statt konstant 2 →
   die rechte Schattenkante springt in der Körpermitte um **1 Texel** zurück
   (2-Texel-Spalte oben, 1 Texel unten). Vorher lief die Kante als gerade
   2-Texel-Senkrechte durch — der AD las sie als aufgeklebte Platte.

| Größe | K2 | K3 | Gate |
|---|---|---|---|
| `hotRed`-Texel (Körper) | 9 | **11** | +1–2 ✓ |
| rechtes Schattenband | konstant 2 Texel | **2 → 1 Texel** (Stufe bei Körperzeile y7) | 1-Texel-Stufe ✓ |
| Körper-BBox | 12 × 14 | **12 × 14** | ±1 px ✓ |
| Silhouette (mit Halo) | 14 × 16 | **14 × 16** | unverändert ✓ |
| Toon-Stufen im 3D-Crop | 4 (hot/crimson/blood/emberOrange) | **4** (+ Flamme) | ≥ 3 ✓ |
| 3D Herz | 75 × 65 px | **75 × 65 px** | ✓ |
| Atlas-Sequenz | 577 Ops, sha `d1d76442…` | **577 Ops**, sha `4a31e26d…` → nach AD-Restpunkt 1 `37402b28…` | Pin aktualisiert |

Distinkte Farben im 4×-Crop (`convert -format %c -colors 16`): **9**
(Körper: `#4D0306`, `#BF090D`, `#FF2014`, `#9C1603`; Flamme `#FF6207`;
Halo `#FFFF78`, Glint `#FFFFD9`; Hintergrund + Kanten-Pixel).

### Belege K3

`profile-after.{json,png}`, `3d-after.json`, `3d-after-kontaktbogen.png`;
Repo: `shots/abnahme/m11-pickups-herz-feinschliff-after-*`.

## K4 — Tests, Abnahme, Abschluss

`tests/m11-pickups-herz-feinschliff.test.ts` (**9 Tests**) pinnt die drei
Hebel gegen die **gezeichnete** Zelle 3 (Canvas-Stub, wie die Vorlane):

- **K1:** Kerbe in `top`/`top+1` je ≥ 2 leere Texel, Grund `top+2` genau 1
  leeres Texel + genau 1 Flammen-Texel, `top+3` geschlossen; die Flamme hat
  links Körper und steht auf der Schulterzeile (kein freies Texel); 0 Flamme
  in den Lappenzeilen.
- **K2:** 0 `flame` in der rechten Hälfte (Schattenseite) der Zelle, ≥ 2
  `emberShadow`-Nahtpixel im Schattenband `top+9..top+12`, jedes davon
  anliegend an Körperpixel.
- **K3:** hotRed **10** Texel (K0: 8), Schulterzeile beginnt mit 2 × hotRed
  dann crimson; rechtes Schattenband in Körperzeile 2 = 2 × blood, in
  Körperzeile 7 = 1 × blood + crimson (1-Texel-Stufe).
- **BBox:** Körper 12 × 14, Silhouette 14 × 16, 16 gefüllte Zeilen — wie K0.
- **Kosten/Palette:** alle Pixel in `PAL`, nur Körper/FX/`emberShadow`, genau
  5 Atlas-Zellen, Herz ≤ 200 `fillRect`.

### Abnahme-Messungen

| Kriterium | Wert | Beleg |
|---|---|---|
| Pickup-Logik bitgleich zu K0 | sha256 **`eff2384562…` identisch**, 2 Herzen @ 38,067 s / 42,433 s, 10 Gems, 76 XP | `logik60-after.json` vs. `logik60-base.json` |
| Draw-Calls | **1** (Herz und Gem), 2 Dreiecke, **1** Textur — wie Vorlane (1→1) | `drawcalls-after.json` |
| 0 JS-Fehler | Renderer gültig, `errors: []` | `3d-after.json`, `drawcalls-after.json` |
| `npx vitest run` | **576 Dateien / 6226 Tests grün**, 1 skipped | Suite-Lauf 01:44Z |
| `npm run build` / `tsc --noEmit` | rc=0 (nur bekannte Chunk-Size-Warnung) | K1–K3 |
| FPS 640×360 (`npm run perf`, flock) | **60,0** (Burst) / **60,4** (Minute 25), worstFrame 33,4 / 16,8 ms, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | `~/games/.evidence/m11-render3d-pickups-herz-feinschliff/perf-herz-feinschliff.json` |

Ehrliche Anmerkung zum Perf-Harness: `passed:false` kommt **nicht** von den
FPS, sondern von der Enemy-Zahl-Bedingung (`minEnemies` 139 < 500 im Burst,
166 < 300 in Minute 25) — dieselbe Harness-Eigenheit wie in Vorläufen. Die
Änderung ist reine Pixel-Optik in einer Canvas-Textur (kein Spawn-/Sim-Pfad),
sie kann die Gegnerzahl nicht beeinflussen; die Logik-Probe oben belegt
Bitgleichheit.

Heilung: `PickupsLayer.stepSim` liefert die Sammel-Ereignisse als
`heartsCollected`-Zähler (Heilung wendet der Aufrufer in `main.ts` an). Die
Probe pinnt daher Sammel-Zeitpunkte + Zähler als Proxy für die Heilung; der
Zähler ist bitgleich, damit ist auch die Heilungsmenge identisch.

### Vertragsänderungen (dokumentiert)

1. `tests/m11-pickups-herz-optik.test.ts` (Vorlane, war **nicht** im Claim —
   Zeile in `.dispatch/requests.md`): pinnte die alte Kerbe (2 Zeilen,
   2-Texel-Flamme y6). Neu: 3 Zeilen offen, 1 Flamme + 1 leeres Texel im
   Grund, Schulterzeile zu, Flamme y7. Nur diese zwei `it`-Blöcke.
2. `tests/fx-light-pickups-chest.test.ts`: Ops-Zahl/Hash je Karte
   aktualisiert (580 → 577, sha je Stand); **Farbmenge** wächst um genau
   einen Ton (`emberShadow`, K2) — Assertion bleibt scharf.



## AD-Abnahme (art-director, 2026-12-02): **3,8 / 5 PASS** (Tor ≥ 3,8)

Geprüft: `vorher-nachher.png`, `3d-after-heart-{0,45,90}.png`,
`3d-after-kontaktbogen.png`, `3d-before-kontaktbogen.png`, `3d-after-gem-0.png`
(4×-Crops zusätzlich 3× und im Spielmaßstab angesehen). `compare -metric AE`:
0 zwischen den drei Azimuten — Beleg für Invarianz, keine drei Ansichten.

| Kriterium | Note | Kern der Begründung |
|---|---|---|
| Silhouette | **4,0** | Kerbe 3 Zeilen tief, Flamme 1 Texel am Grund — Apfelstiel-Vorwurf erledigt, liest sofort als Herz |
| Toon/Licht | **3,9** | 3 Stufen + warme Mittelkante, Licht klar oben links; Minus: obere Schattenplatte noch 2 Texel |
| Halo/Kontur | **3,0** | Defekt: `emberShadow` im Ring an der breitesten rechten Stelle = #080101 (dunkler als Hintergrund) → Kontur weg |
| Lesbarkeit | **4,3** | bei 75 px sofort als Herz, klar vom Gem trennbar |
| Palette | **4,0** | durchgehend `src/palette.ts`, keine Fremdfarbe |
| **Gesamt** | **3,8** | (4,0+3,9+3,0+4,3+4,0)/5 = 3,84 |

Urteil: **PASS**, alle drei Hebel im Bild belegbar (Flamme `#FF6207` 40→25
Render-px; Halo `#F73204`→dunkel; hotRed 176→221 Render-px, Schattenband 2→1).
Die 3,0 bei der Kontur — nicht die Silhouette — verhindert die 4,0.

### Restpunkt 1 nach AD-Vorschlag umgesetzt (vor dem Abschluss)

`emberShadow` sitzt jetzt **im Körper** (letztes Körper-Texel y9..y13), der
Ring bleibt rundum `glow` → Kontur an der breitesten rechten Stelle wieder
geschlossen (Halo 38 FX-Pixel, Körper 118, 0 freie Blöcke). Neue Belege:
`3d-after.json` (Renderer gültig, 0 Fehler), `shots/abnahme/…-after-*`,
Atlas sha `37402b28…`. Keine zweite AD-Runde (weiches Kriterium wird einmal
entschieden); der AD hat diesen Fix selbst als Soll benannt.

### Offen (nicht blockierend, Folgekarte)

1. Halo-Ring an 45°-Stufen schließen (Diagonale aufnehmen) — Unterkante wirkt
   punktiert; ändert die Silhouetten-BBox (14 → 15/16), also eigener Vertrag.
2. Weiß-Glint (`lanternWhite`, rendert #FFFFD9) auf `lantern`/`flameBright`
   dimmen — hellster Punkt im Sprite ist aktuell der Glint.
3. Die 2→1-Stufe des Schattenbands um eine Zeile versetzen (kein „roter Zahn").
