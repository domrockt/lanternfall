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

| Frame | Luma-Max | Anteil > 250 (playBox) | Anteil > 250 (Ganzbild) | playBox p95 | playBox mean | `std` | Reward-Fenster |
|---|---|---|---|---|---|---|---|
| Vorher A (Pre-Fix) | 238,3 | 0,000 % | 0,00 % | 204 | 120,0 | 28,20 | – |
| Vorher C (Pre-Fix, ohne Truhe) | 236,1 | 0,000 % | 0,00 % | 183 | 105,7 | 27,70 | – |
| **Nachher A** (Truhen-Frame) | **253,0** | 0,017 % | 0,00 % | 209 | 121,8 | 28,82 | on 1, r 0,0269 |
| **Nachher B** (Frame B) | **254,1** | 1,347 % | 0,05 % | 207 | 121,9 | 28,48 | on 1, r 0,0269 |
| Nachher C (despawnt) | 238,3 | 0,000 % | 0,00 % | 120 | 96,5 | 21,55 | **on 0, r 0** |
| Referenz `?post=0` B | 255,0 | 0,839 % | 0,04 % | 154 | 71,9 | 24,64 | – |

Gates (in der Probe vor der Messung festgelegt):
`base` (Renderer/0 Fehler/Kette) ✔ · `playFrames` (A **und** B Weißpunkt ≥ 250
und Kern-Kontrast p95/Bildmittel ≥ 1,5 — A 3,01, B 2,96) ✔ ·
`std` (|Δ| ≤ 8 gegen Pre-Fix-Baseline je Frame: A +0,62, B +0,28, C −6,15) ✔ ·
`rewardWindowBound` (A/B `on` = 1, Radius > 0; C `on` = 0, Radius 0) ✔.

Was der Beleg **nicht** zeigt: die 2–3 % > 250 aus dem Brief wären ein großes
strukturloses Weißfeld (ZIELBILD-Referenz hat 0,015 % > 250 im Ganzbild) — die
Probe pinnt deshalb 0,2–2,5 % im playBox als Nicht-Weißfeld-Korridor; A liegt
mit 0,017 % *unter* der Untergrenze, d. h. der Weißpunkt sitzt am Kern und
nicht als Fläche. Frame B liegt mit 1,347 % im Korridor.

## K3 (#30668) — Test (Vertrag)

`tests/render3d-chest-live-optik.test.ts`, 17 Tests grün. Gepinnt:
(1) Kern erreicht im Band ≥ 250, Deckelfläche wird angehoben und bleibt
< 250, Gradient Kern > Deckel > Korpus bleibt monoton, Rim clippt nicht;
(2) `mask = 0` liefert jede Farbe **bitgleich** (Standard-/Boss-Frame),
Maske ist ausserhalb des Radius exakt 0, nur mit `on > 0` aktiv, Band sitzt
im Shader nach den Desaturierungs-/Exposure-Termen und vor der Körnung;
(3) Reward-Fenster: nur offene Truhe/Öffnungs-Glow aktiv, geparkte Slots
(Skala 0), geschlossene Truhen und fremde Frames liefern keine Instanz.

Nachweis: `npx vitest run tests/render3d-chest-live-optik.test.ts` → 17/17
grün; `npx tsc --noEmit` sauber; **volle Suite** `npm test` → 513 Dateien /
5329 Tests grün (2026-12-01 12:40Z, Log `~/tmp/m11-chest-live-optik/test-all.log`).

## AD-Abnahme

(siehe Nachtrag unten — Runde 1 nach dem Fix)

## Offene Punkte / Risiken

- Das Band hellt **nur** den Bereich um die Truhe auf (playBox-Mittel +1,8 von
  120,0 auf 121,8). Alles ausserhalb des Reward-Fensters ist bytegleich
  (Frame C `on` = 0, Radius 0 ⇒ Shader-Zweig nicht betreten).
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
node scripts/m11-chest-live-optik-probe.mjs --tag=nachher  # aktueller Stand
npx vitest run tests/render3d-chest-live-optik.test.ts
```
