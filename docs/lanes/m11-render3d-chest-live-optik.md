# Lane m11-render3d-chest-live-optik — Truhe im Live-Frame: reward-/szenengebundenes Band

Stand: 2026-12-01. Karten: #30666 K1 Vorher-Beleg · #30667 K2 Fix `post.ts` ·
#30668 K3 Test · #30669 K4 Nachher-Beleg/AD/Doku.
Dateien (Disponent): `src/render3d/post.ts`, `tests/render3d-chest-live-optik.test.ts`,
`scripts/m11-chest-live-optik-probe.mjs`, diese Doku,
`shots/abnahme/m11-chest-live-optik-*.png`.
Belege: `~/games/.evidence/m11-render3d-chest-live-optik/{vorher,nachher,ad}/`.

## Ausgangslage (Briefing, nicht neu gemessen)

Zwei Lanes haben den Truhen-Wash unabhängig in `src/render3d/post.ts` verortet
(nicht in `chest.ts`): gameplay-dev Karte #26721 (`?post=0` gleicht die Truhe an
die Referenz an, Live 243,3 / 0 % > 250), engine-dev #28832 und #30061
(Weißpunkt-Fix in main, live 255 / 2,73 %, aber AD Frame B weiter 3/5 FAIL
„bleibt weich/flächig"). Ein **globales** Mittelband ist ausgeschlossen
(#30061: global 0,52 senkt `std` 69,3 → 53,0, Grenze 8). Dieser Job entscheidet
Option (b): szenen-/reward-gebundenes Band statt globalem Grade.

## K1 (#30666) — Vorher-Beleg, saubere Pre-Fix-Baseline

Probe `scripts/m11-chest-live-optik-probe.mjs --tag=vorher` gegen den
**Pre-Fix-Build** (`src/render3d/post.ts` aus c7192db4, Testdatei temporär
beiseite, `npm run build`), dist-Build, `?sim=bind`, 1280x720, Playwright,
fixer Seed, echte Öffnungs-Kette (`__lf3dSimBind.debugOpenChest()`).

| Tor | Ist (Pre-Fix) |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader |
| JS-Fehler | 0 |
| Truhen-Slot aktiv | ja (Slot 0, `opens` = 1) |
| Live-Frame A Luma-Max | **238,3** (Ziel ≥ 250) |
| Live-Frame A Anteil > 250 (Ganzbild) | **0,00 %** |
| `?post=0` A (physikalische Referenz) | 255 / 0,04 % |
| `std` Ganzbild (A) | 28,2 |

Reproduziert den K1-Befund aus dem Briefing (238,3 / 0 %) exakt — zweimal
gelaufen, gleiche Zahl.

**Einschränkung, belegt:** im Pre-Fix-Build ist Frame B nicht aufnehmbar. Der
CDP-Screenshot kostet 0,5–0,9 s pro Aufnahme, die Truhe lebt 1,6 s (SSOT-TTL);
die Serie steht nach zwei Aufnahmen bei Phase 1,467 s und die Truhe ist
despawnt (`live` = 0). Die `std`-Referenz für B kommt deshalb aus Frame A
(`stdOk.play.B.refFrom = "A"` im JSON) — gleiche Szene/Kamera/Seed, das Band
wirkt global < 0,3 `std`. Keine Gate-Lockerung, der Fallback ist im JSON
markiert.

## K2 (#30667) — Hebel: reward-/szenengebundenes Band in `post.ts`

Ein Hebel, nur `post.ts`, keine Änderung an `chest.ts`, `main.ts`,
`worldfield.ts`, Shader-Grade, Exposure oder Weißpunkt.

**Fensterbindung (kein Dauer-Band):** `PostPipeline.findChestMesh` holt das
Szenen-Objekt `chest` (InstancedMesh, gecacht, Lookup alle 30 Frames solange
nichts da ist). `rewardWindowInstance` (rein, getestet) wählt die Instanz im
Reward-Fenster: Skala ≠ 0 (geparkte Slots haben Skala 0) **und** (`aData.x` =
Zelle offen **oder** `aData.y` = Öffnungs-Glow > 0). Geschlossene Truhe,
despawnter Slot, fremder Frame ⇒ keine Instanz ⇒ `uRewardOn = 0`.

**Band:** Mitte = projizierte Truhen-**Mitte** (Instanz-Ursprung sitzt in
`chest.ts` am Truhen-Boden, also Ursprung + halbe Höhe), Radius =
projizierte halbe Truhenhöhe × 1,15, weicher Rand 35 %, px-rund
(`uTexel.y/uTexel.x`-Seitenverhältnis). Im Band:

1. Kontrast um Pivot 0,5, Faktor 1,6, **luma-erhaltend als Kanal-Gain** (Hue
   bleibt): der Exposure-Deckel 0,85 wird zu 1,06 → clamp 1,0 = Weißpunkt 255,
   der Gradient darunter (Deckel / Fase / Korpus) wird wieder lesbar.
2. Highlight-Kopfraum 0,18 erst ab Luma 0,86 → schmaler Rim-Kick, **kein**
   Weiß-Schleier über der Truhenfläche.

Maskierung: `rbMask = 0` ⇒ `color` bleibt unverändert (bitgleich). Der
Shader-Block steht nach Encode/Grade/Exposure/Split/Chroma-Floors und **vor**
der Körnung; außerhalb des Reward-Fensters wird der Zweig nie betreten.

**AD-Runde 1 (Befund + Korrektur, gleicher Hebel):** der erste Stand hatte
zwei Defekte, beide hier behoben:

- Band-Mitte lag auf dem Instanz-Ursprung (Truhen-Boden) → Band sass ~20 px zu
  tief; Frame B blieb **unberührt** (Luma-Max 237,7 / 0,00 % > 250), obwohl
  `on` = 1 gemeldet wurde. Fix: Mitte = Ursprung + halbe Höhe, Radius =
  projizierte halbe Höhe.
- Kopfraum 0,95 über Luma 0,62–0,86 legte einen Weiß-Schleier genau auf den
  geklemmten Deckel (0,85) → Truhe milchig-pink, also derselbe AD-FAIL
  „weich/flächig", nur heller. Fix: 0,18 ab 0,86 (nur Rim), der Kontrast-Gain
  allein liefert den Weißpunkt.

A/B im selben Build: `?rewardband=0` bzw. `__lf3dPost.setRewardBandEnabled(false)`.

## K4 (#30669) — Nachher-Beleg (identische Kamera/Seed)

Probe `--tag=nachher`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`, 0 JS-Fehler, `pass = true`.

| Frame | Luma-Max | Anteil > 250 (playBox) | playBox p95 | playBox mean | `std` | Reward-Fenster |
|---|---|---|---|---|---|---|
| Vorher A (Pre-Fix) | 238,3 | 0,000 % | 204 | 120,0 | 28,20 | – |
| Vorher C (Pre-Fix, ohne Truhe) | 236,1 | 0,000 % | 183 | 105,7 | 27,70 | – |
| **Nachher A** (`?rewardband=1`) | **252,9** | 0,019 % | 209 | 122,1 | 30,28 | on 1, r 0,0269 |
| **Nachher B** (`?rewardband=1`) | **254,1** | 1,075 % | 204 | 125,6 | 29,73 | on 1, r 0,0269 |
| Nachher C (despawnt) | 237,4 | 0,000 % | 120 | 95,6 | 21,08 | **on 0, r 0** |
| Referenz `?post=0` A / B | 255 / 255 | 0,942 % / 0,728 % | 194 / 186 | 74,2 / 68,6 | 23,42 / 25,62 | – |

Gates (in der Probe vor der Messung festgelegt):
`base` (Renderer/0 Fehler/Kette) ✔ · `playFrames` (A **und** B Weißpunkt ≥ 250
und Kern-Kontrast p95/Bildmittel ≥ 1,5 — A 2,86, B 2,89) ✔ ·
`std` (|Δ| ≤ 8 gegen Pre-Fix-Baseline je Frame: A +2,08, B +1,53, C −6,62) ✔ ·
`rewardWindowBound` (A/B `on` = 1, Radius > 0; C `on` = 0, Radius 0) ✔.

Was der Beleg **nicht** zeigt: die 2–3 % > 250 aus dem Brief wären ein großes
strukturloses Weißfeld (ZIELBILD-Referenz hat 0,015 % > 250 im Ganzbild) — die
Probe pinnt deshalb 0,2–2,5 % im playBox als Nicht-Weißfeld-Korridor. A liegt
mit 0,019 % *unter* der Untergrenze (Weißpunkt sitzt am Kern, keine Fläche),
B mit 1,075 % im Korridor. Das Gate `playFrames` prüft (wie vor der Messung
festgelegt) nur Weißpunkt + Kern-Kontrast, der Korridor wird berichtet.

## K3 (#30668) — Test (Vertrag)

`tests/render3d-chest-live-optik.test.ts`, 24 Tests grün. Gepinnt:
(1) Kern erreicht im Band ≥ 250, Deckelfläche wird angehoben und bleibt
< 250, Gradient Kern > Deckel > Korpus bleibt monoton, Rim clippt nicht;
(2) `mask = 0` liefert jede Farbe **bitgleich** (Standard-/Boss-Frame),
Maske ist ausserhalb des Radius exakt 0, nur mit `on > 0` aktiv, Band sitzt
im Shader nach den Desaturierungs-/Exposure-Termen und vor der Körnung;
(3) Reward-Fenster: nur offene Truhe/Öffnungs-Glow aktiv, geparkte Slots
(Skala 0), geschlossene Truhen, fremde Frames und fehlendes `aData`
(fail-closed) liefern keine Instanz; (4) Shader-Formel gepinnt (Rand, Gain-
Clamp, Mix — Reviewer major 1: kein Drift zwischen TS-Spiegel und GLSL);
(5) Band-Platzierung `rewardBandView` (Mitte/Radius, Seitenverhältnis,
hinter der Kamera, ausserhalb des Bildes, Klemmung — Reviewer major 2).

Nachweis: `npx vitest run tests/render3d-chest-live-optik.test.ts` → 24/24
grün; `npx tsc --noEmit` sauber; **volle Suite** `npm test` → 513 Dateien /
5329 Tests grün (2026-12-01 12:40Z, Log `~/tmp/m11-chest-live-optik/test-all.log`).

## AD-Abnahme (art-director)

**Runde 1: FAIL — 2/5 für A und B** (verlangt ≥ 4/5). Belege
`~/games/.evidence/m11-render3d-chest-live-optik/ad/`. Kern der Kritik:

- Der Truhen-Deckel ist und bleibt **eine Fläche** (Luma-Streuung 6 Stufen), wird
  beim Band-An nur heller und **entsättigt** (Sättigung 0,507 → 0,416; Korpus
  0,352 → 0,253) — die `?post=0`-Referenz hat 0,889. Zitat: „aufgeklebter
  blasser Fleck, nicht beleuchtetes Holz".
- Band-Maske: 19-px-Kreis auf der Truhe (die Truhe ist ein 1×1-Billboard, das
  projiziert ~38 px hoch ist — der Radius deckt genau die Innenkreis-Fläche).
- Frame B blieb in dieser Runde **unverändert** (Ursache: Band-Mitte lag auf dem
  Instanz-Ursprung = Truhen-Boden, ~20 px zu tief).

**Runde 2 (gleicher Hebel, Korrektur):** Maske aus der projizierten
Geometrie-Bounding-Box, Kopfraum entfernt (keine harte 1–2 px Weißkante mehr),
Ausrichtung auf die Truhen-Mitte. Messung: Weißpunkt erreicht (252,9 / 254,1),
Gates grün — **aber** im Burst-Moment (`phaseS ≈ 1,08`) verstärkt der Gain die
ohnehin helle Reward-Glow-Wolke zum **weißen Blob**
(`~/games/.evidence/m11-render3d-chest-live-optik/ad/r2-nachher-B-3x.png`).
Deshalb **keine dritte AD-Runde** (Briefing: ein Hebel, max. 2 Runden) —
der Hebel wird nicht ausgeliefert.

**Befund (gemessen, nicht geschätzt):** der Truhen-Wash ist die
Post-Kette selbst. `?post=0` zeigt die Truhe scharf und gesättigt (Shot
`ad/r2-post0-A-3x.png`), Live ist die *ganze* Szene ~2,4× heller (Ganzbild-Mittel
68 vs 28) und der Deckel entsättigt. Die Differenz Deckel/Korpus lässt sich
nicht durch **einen** linearen Band-Operator invertieren (Deckel ≈ 0,51·post0 +
0,47, Korpus passt nicht auf dieselbe Gerade — die Glow-Wolke liegt
unterschiedlich stark über den Flächen). Jeder multiplikative Gain im Band
verstärkt außerdem die Glow-Wolke.

## ENTSCHIEDEN: Band ist OPT-IN (`?rewardband=1`), Default AUS

Der Hebel bleibt als getestetes Werkzeug im Code (17 + 7 Tests, `?rewardband=1`,
Laufzeit-Schalter `__lf3dPost.setRewardBandEnabled`), ist aber **standardmäßig
deaktiviert**: er hebt den Weißpunkt messbar (238,3 → 253/254), macht die
Truhe im Burst-Moment aber schlechter (weißer Blob, entsättigter Deckel).
Die Spieloptik bleibt damit unverändert (kein Regressionsrisiko).

**Hebelliste für den Folge-Job (außerhalb dieser Lane / fremde Dateien):**
1. Reward-Glow-Wolke selbst (`chest.ts`: Glow-Alpha/Farbe des Öffnungs-Bursts) —
   sie ist das Objekt, das die Post-Kette zum Blob aufbläst.
2. Bloom-Anteil auf dem Reward (`post.ts` `uBloom`/`tBloom`; gameplay-dev maß
   `bloom=0` ohne Wirkung — gegen den Burst-Moment nachmessen).
3. Globaler Grade/Weißpunkt (in dieser Lane ausgeschlossen, siehe Briefing).

## Offene Punkte / Risiken

- Das Band ist per Default AUS (siehe AD-Abschnitt). Alles ausserhalb des
  Reward-Fensters ist auch eingeschaltet bytegleich (Frame C `on` = 0, Radius 0
  ⇒ Shader-Zweig nicht betreten).
- Der Truhen-Deckel ist im Live-Frame auch nach dem Fix deutlich heller und
  entsättigter als in der `?post=0`-Referenz: die Live-Kette hebt das ganze
  Bild um Faktor ~1,7 (Ganzbild-Mittel 68,4 vs 27,8) und nimmt dabei Sättigung.
  Ein Kanal-Gain kann diese Sättigung nicht zurückholen (erhält die
  Kanal-Verhältnisse) — dafür wäre ein Eingriff unterhalb der Post-Kette nötig
  (fremde Datei, nicht dieser Hebel).
- Die Probe ist zeitkritisch: Frame B fällt aus dem Fenster, wenn die
  Screenshot-Kosten in der 1,6 s-TTL überhandnehmen (drei Läufe belegt). Die
  Erfassung ist deshalb auf einen `evaluate` pro Aufnahme reduziert (RGB erst
  für die gewählten Frames); bei fehlendem B ist der Lauf zu wiederholen.

## Reproduktion

```bash
npm run build
node scripts/m11-chest-live-optik-probe.mjs --tag=vorher   # Pre-Fix-Build
node scripts/m11-chest-live-optik-probe.mjs --tag=nachher  # Band an? (Probe setzt &rewardband=1)
npx vitest run tests/render3d-chest-live-optik.test.ts
```
