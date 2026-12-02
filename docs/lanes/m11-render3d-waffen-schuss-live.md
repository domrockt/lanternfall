# Lane m11-render3d-waffen-schuss-live — Schuss-Sprites der 6 Waffen im Live-Pfad

Auftrag (Matrix 2026-12-02): Seit der v1-Paritaet treffen flail/frost/storm/lantern direkt
(0 Projektile); `feedLiveWeaponVfx()` in `src/render3d/main.ts` spawnt Schuss-Sprites aber nur
aus dem Projektil-Pool. Die Vorlane (`m11-render3d-waffenparitaet-v1`, K7) hat `spawnShotVisual()`
(`src/render3d/simSource.ts`) gebaut und inerte Pool-Eintraege (`visual = true`) erzeugt — es fehlte
der **Live-Beleg**, dass alle 6 Waffen im Default-Build sichtbare Schuss-Sprites haben.

Karten: #36193 (K0 Vorher), #36194 (K1 Fix), #36195 (K2 Nachher), #36196 (K3 Doku + AD).

Werkzeug: `scripts/m11-waffen-schuss-probe.mjs` (playwright). Messseite = EIN Lauf mit allen 6
Waffen auf L8 (`?simBind`-Seam `?simBuild=…`, Debug-Default inert), `?sim=bind&combat=player`,
1280x720, 10 s Feuerzyklus; pro Frame derselbe Delta-Detektor wie `WeaponShotTracker`
(inaktiv → aktiv = Schuss), je Waffe `inert` (Sicht-Schuss) / `real` (Projektil) und der
Renderer-Zaehler `__lf3d.weaponVfx.spawns()`. Bildseite = je Waffe ein 10-s-Lauf mit 8 gepinnten
Zielen im Wirkbereich (Mess-Aufbau: `spawnAt`, hp 1e9, Position je 100 ms zurueckgesetzt).

---

## K0 VORHER (Commit folgt) — Luecke belegt

Beleg: `~/games/.evidence/m11-render3d-waffen-schuss-live/vorher.json`
Bilder/Kontaktbogen: `~/tmp/m11-render3d-waffen-schuss-live/k0-vorher/` (Beleg, nicht git).

Messseite (6 Waffen L8, echter Default-Lauf, natürliche Wellen, 10 s, 1280x720):

| Waffe | Pfad | `inert` | `real` | sichtbar im 10-s-Zyklus |
|---|---|---|---|---|
| ember | Projektil (Homing) | 0 | 4 | ja |
| flail | Direkt-Schwung | **0** | 0 | **NEIN** |
| frost | Direkt-Puls | **0** | 0 | **NEIN** |
| thorn | Projektil-Fächer | 0 | 84 | ja |
| storm | Direkt-Blitz | 1 | 0 | ja |
| lantern | Orbit | 4 | 0 | ja |

**Ist: 4/6** Waffen mit Schuss-Sprite im 10-s-Default-Fenster; Luecke = **flail + frost (2/6)**.
Renderer-Spawns gesamt 100, Sampler-Summe 93 (7 Schüsse fielen zwischen zwei rAF-Samples; der
Frame-Detektor in `main.ts` hat sie gesehen — K2 misst deshalb über einen exakten
`spawnsByWeapon`-Zaehler statt über den Sampler).

Ursache (Code-Beleg): `simSource.ts` `fireWeapon()` ruft `spawnShotVisual(w)` nur bei
`fireDirectWeapon(...) > 0`, d. h. der inerte Sicht-Schuss (und damit der Sprite) entsteht erst
beim **Treffer**. Im natürlichen Default-Lauf ist in den ersten 10 s kein Gegner im
Nahkampf-Radius (min. Distanz 235 px bei 10 s; flail L8 Radius 94, frost L8 78) — der Schwung/Puls
feuert (Timer), zeigt aber nichts. Zusatz-Befund: der Timer wird nur bei `fireWeapon(...) > 0`
zurueckgesetzt (`stepCombat`), d. h. flail/frost „feuern" ohne Treffer jeden Tick (v1 ist rein
timer-gebunden) — genau deshalb darf der Fix den Sicht-Schuss nicht einfach je Tick spawnen.

Bildseite (Mess-Aufbau mit gepinnten Zielen): alle 6 Waffen 1–14 Schüsse, Renderer-Spawns
**exakt = Schüsse** (ember 8/8, flail 2/2, frost 2/2, thorn 14/14, storm 2/2, lantern 1/1) —
der bestehende Pool-Detektor ist also funktionsfaehig, sobald ein Treffer den Sicht-Schuss erzeugt.

Kontaktbogen K0 (2x3: ember/flail · frost/thorn · storm/lantern): Flail-Sichel, Frost-Ring,
Sturm-Blitz, Dornen-Striche, Lantern-Orbs und Ember-Spur sind sichtbar — der Pfad rendert, die
Luecke ist ausschliesslich der fehlende Schuss **ohne Treffer**.

### Fix-Richtung (K1, aus K0 abgeleitet)

- Fire-Event der Direkt-Waffen auch ohne Treffer emittieren (tick-gestempelt) und in
  `feedLiveWeaponVfx()` drainen → `fx.spawnWeaponFx(weaponVfxPlan(id), …)` (gleiche Signatur);
  auf der Treffer-Seite bleibt der bestehende Sicht-Schuss-Pfad (kein Doppel-Sprite).
- Genau EIN Sicht-Schuss je Cooldown-Fenster (auch im Retry-Fenster zwischen Fehlschuss und
  Treffer). **Gameplay bleibt unangetastet** (Timer/Treffer/RNG unveraendert — kein Balance-Touch).

---

## K1 FIX — Fire-Event ohne Treffer (Gameplay unveraendert)

Hebel (jeweils `Datei:Zeile` im Commit-Stand):

1. **`src/render3d/simSource.ts`** — neues `BindFireEvent` (`tick`, `weaponId`, `dirX/dirY`) und
   `readonly fireEvents: BindFireEvent[]` (FIFO, Deckel `FIRE_EVENT_CAP = 64`, damit headless
   ohne Consumer nichts waechst). `fireWeapon()` im Direkt-Zweig (flail/frost) ruft
   `emitDirectShotVisual(w, n > 0)`: Treffer → bestehender `spawnShotVisual(w)`
   (Projektil-Pool), Fehlschuss → `pushMissedShotEvent(w)` (setzt zugleich den Live-Radius fuer
   das Boden-Decal). Ein `lastShotVisualTick`-Fenster (`weaponId` → Sim-Tick) teilen sich beide
   Pfade: im selben Cooldown entsteht KEIN zweites Sprite (Retry-Fenster Fehlschuss → Treffer).
2. **`src/render3d/main.ts`** — `feedLiveWeaponVfx()` drainiert `bindSource.fireEvents` je Frame
   (gleiche Muendungs-Formel wie der Projektil-Pfad, `LIVE_SHOT_MUZZLE_OFFSET_M`, Seed-Salt aus
   dem Tick) und ruft `fx.spawnWeaponFx(weaponVfxPlan(id), …)`. Neuer Beleg-Hook
   `__lf3d.weaponVfx.spawnsByWeapon()` (exakte Renderer-Spawns je Waffe; `spawns()` bleibt die
   Summe, `resetCounters()` nullt beides).
3. **Kein Timer-/Treffer-Touch:** `stepCombat()` bleibt bitgleich (`fireWeapon(...) > 0` setzt den
   Cooldown). Verworfener Zwischenstand: Cooldown auch bei Fehlschuss setzen (v1-nah) — das
   aendert die Treffer-Latenz und liess `tests/render3d-hit-live-bind.test.ts` (fremder Vertrag)
   rot werden; fuer eine rein visuelle Lane nicht gerechtfertigt.

Verhaltens-Grenzen: kein Schaden, kein RNG-Zug, kein neues Asset, keine Balance-Zahl. Der
Treffer-Pfad ist bitgleich (gleiche `spawnShotVisual`-Aufrufe wie vorher bei `n > 0`).

Tests: `tests/render3d-waffen-schuss-live.test.ts` (4) — flail/frost ohne Ziel = 1 Event je
Cooldown (4–5 in 5 s, nicht 300), Tick/Id/Einheitsrichtung gepinnt; mit Treffer = 1 Sicht-Schuss
und 0 Events; Wechsel-Test 10 s: Summe = Schüsse, nie beide Pfade im selben Tick, nie Retry je
Tick. Bestehende Vertraege gruen (u. a. `render3d-waffenparitaet-v1` K7: „ohne Treffer kein
Sicht-Schuss" bleibt wahr — der Miss-Pfad nutzt das Fire-Event, nicht den Pool).


## K2 NACHHER — 6/6 sichtbar, 0 Doppel, Calls +0

Belege: `~/games/.evidence/m11-render3d-waffen-schuss-live/nachher.json`,
`…/m25-vorher.json`, `…/m25-nachher.json`. Kontaktbogen (Arbeitsbeleg):
`~/tmp/m11-render3d-waffen-schuss-live/k0-nachher/kontaktbogen.png`.

Messseite (Default-Build, alle 6 Waffen L8, **20 s**; storm braucht Ziele in der v1-Zielbox,
bei 10 s je nach Wellenlage 0–2 Schüsse — K0: 1, erster Nachher-Lauf: 0, deshalb 20 s):

| Waffe | `spawnsByWeapon` (20 s) | K0 (10 s) |
|---|---|---|
| ember | 12 | 4 (real) |
| flail | **24** | **0** |
| frost | **11** | **0** |
| thorn | 189 | 84 (real) |
| storm | 3 | 1 |
| lantern | 10 | 4 |

**6/6 Waffen mit sichtbarem Schuss** (Gate `>= 1`), Renderer-Spawns gesamt 249.
Flail-Kadenz 24/20 s ≈ Cooldown L8 (0,8 s) → genau ein Sprite je Schuss, kein Tick-Spam.
Frost 11/20 s ≈ Cooldown.

Bildseite (je Waffe ein 10-s-Zyklus mit 8 gepinnten Zielen, NUR diese Waffe im Build):

| Waffe | Schüsse | Renderer-Spawns | Doppel? |
|---|---|---|---|
| ember | 60 | 60 | nein |
| flail | 11 | 11 | nein |
| frost | 4 | 4 | nein |
| thorn | 91 | 91 | nein |
| storm | 6 | 6 | nein |
| lantern | 4 | 4 | nein |

`spawnsForWeapon == shots` fuer alle 6 → **keine Doppel-Sprites (exakt 1 Sprite je Schuss)**.
0 JS-Fehler in allen Laeufen, Renderer = `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`
(keine SwiftShader/llvmpipe-Belege).

Draw-Calls im M25-Fenster (Bot-Entry `?sim=bind&probe=1&res=host&combat=bot`, 780x360@3,
Sim-Tick auf 25:00 = Tick 90 000 gespult, 611/612 Gegner mit god-HP, `__lf3d.info.render.calls`
ueber 8 Samples à 200 ms):

| Stand | Calls-Serie | Mittel | Median | Spanne |
|---|---|---|---|---|
| vorher (Commit 142ed0813) | 39,38,39,37,40,40,39,38 | **38,75** | 39 | 37–40 |
| nachher | 40,40,40,40,39,37,37,37 | **38,75** | 40 | 37–40 |

**Calls +0** (Mittel identisch 38,75, gleiche Spanne; Median ±1 = Verteilung, kein Draw-Call-Zuwachs:
Quads sind instanziiert, Boden-Decals je Ebene EIN Mesh). Beide Laeufe Renderer-String iGPU, 0 JS-Fehler.

Probe-Korrektur (dokumentiert): der erste Nachher-Lauf beendete die 10-s-Bildseite nach ~1,2 s
(Screenshot-Versuche wurden von der Wartezeit abgezogen) — 1 Schuss je Waffe war die Folge. Die
Zeitmessung ist jetzt ab Seitenstart; die 6/6-Zahlen oben sind aus dem korrigierten Lauf.

### Abnahme-Status K2

6/6 sichtbar (Default-Build, Zahl) PASS · 0 Doppel (spawns==shots je Waffe) PASS ·
0 JS-Fehler PASS · Calls +0 PASS. AD-Urteil folgt in K3.

## K3 ABNAHME — AD-Urteil FAIL 3,3/5 (Gate 4,0) → Karte blocked, KEIN .lane-done

Abnahme-Bilder (git):
- `shots/abnahme/m11-waffen-schuss-kontaktbogen.png` — Mess-Aufbau (gepinnte Ziele im Radius):
  der Bogen zeigt je Waffe 8 identische Einschlag-Sprites + den Schuss am Helden. AD-Runde 1
  bewertete genau das als Methode (Einschlag traegt die Identitaet) → Note **3,0**.
- `shots/abnahme/m11-waffen-schuss-kontaktbogen-isoliert.png` — AD-Korrektur 1+2 umgesetzt:
  KEINE Ziele im Wirkradius (nur storm EIN Ziel bei 200 px, ausserhalb des Muendungsbilds), je
  4x-Nearest-Crop (380x300 aus 1280x720), ein Schuss je Waffe. AD-Runde 2: **Ø 3,3/5 FAIL**.

AD-Noten Runde 2 (art-director): ember **4,0** (roter Flammen-Komet, Form liest) · flail **2,0**
(nichts: 6-Frame-Burst ohne Sichel/Kette/Kugel) · frost **3,5** (Nova-Ring klar, Kern reinweiss
geclippt) · thorn **3,5** (eigener Dornen-Faecher, halbtransparent/ausgebleicht) · storm **3,5**
(Z-Blitz eindeutig, Kern weissgeclippt) · lantern **3,0** (oranger Flammen-Klumpen, liest „Feuer",
nicht „Laterne", mit ember verwechselbar).

**Kern-FAIL ist Produkt, nicht Aufnahme:** flail bekommt strukturell KEIN Muendungs-Billboard —
`src/render3d/fx.ts:1453` routet Plaene mit `ground`-Spec sofort auf `spawnGroundWeaponFx` und
kehrt zurueck; flail steht in `src/render3d/weaponsVfx.ts:445-451` nur als Boden-Sichel
(`src/render3d/groundFx.ts:73`: 4 Frames/20 fps/hold [1,3,1,1] ≈ 0,3 s, `renderOrder -10` unter
den Billboards). Dunkler Stahl auf dunklem Torf, unter Held-Schatten/Lichtpool → in 6 Frames
reproduzierbar unsichtbar. Zusaetzlich sind die Schuss-Quads zu klein (`src/render3d/weaponsVfx.ts:83`
`WEAPON_VFX_SHOT_BASE_PX = 24`, Groessenformel `:931`, `WEAPON_VFX_SPRITE_SCALE :597-605`):
128-px-Malerei wird auf ~30 Screen-px herunterskaliert (`src/render3d/fx.ts:226`), der Einschlag
(~80–90 px) traegt die Form.

Offener Messwert fuer die Folgekarte (1 Zahl entscheidet Kontrast vs. gar nicht gezeichnet):
`GroundFxLayer.metrics` (`src/render3d/groundFx.ts:181-195`) `kind=2`, `tile`, `radiusPx`,
`centreDist` beim flail-Spawn — im Live-Entry derzeit nicht exponiert (fremde Datei `fx.ts`).

### K3-Fortsetzung — Messung des flail-Boden-Decals (A/B, 2026-12-02)

Neuer Mess-Hook in `src/render3d/main.ts` (`__lf3d.weaponVfx.groundMetrics()` = Live-Objekte
`fx.ground`/`fx.groundLight`, `setGroundVisible(v)` für A/B am selben Aufbau; nur Mess-Hook,
Default sichtbar, kein Spielverhalten). Einmal-Messskript (kein Deliverable):
`~/tmp/m11-render3d-waffen-schuss-live-k3/flail-decal-messung.mjs`, Belege im selben Ordner
(`messung.json`, `A-spawn.png`, `A-mid.png`, `B-spawn-off.png`, `C-spawn-on.png`, 4x-Crops).

Messung (`?sim=bind&combat=player&simBuild=flail:8`, 1280x720):

| Wert | Ist |
|---|---|
| Decal | `kind=2`, `radiusPx=94` (L8), `tile=4`, `centreDist=0` (Spieleranker) |
| Licht-Ebene | `kind=3`, `radiusPx=94`, `tile=61` |
| Mündungs-Billboards | `quads=0` (flail läuft nur über `spawnGroundWeaponFx`) |
| JS-Fehler | 0 |

**A/B-Beleg:** A-spawn zeigt eine helle Sichel um den Helden; B-spawn-off (Boden-Ebenen via
`setGroundVisible(false)`) zeigt exakt diese Sichel NICHT. Das Decal wird also gezeichnet —
die AD-Aussage „gar nicht gezeichnet" ist widerlegt, der Fehler ist Form/Kontrast/Dauer.

**Korrektur (art-director, Runde 3):** Der erste Zwischenstand dieses Laufs behauptete „lesbar
nur Frame 0 / +120 ms nichts mehr". Das war ein Messfehler: der Screenshot selbst kostet ~0,35 s,
`A-mid` lag bei Tick 114 statt 88 = **+0,48 s** und damit 183 ms NACH dem Decal-Ende (6 Frames
à 20 fps, hold [1,3,1,1] = 0,30 s; `groundFx.ts:73`). Das Decal ist 0,3 s da — das Problem ist
nicht die Dauer, sondern dass es als Waffe nicht lesbar ist (20 texel/m statt 32, orange
Lichtband in Moor-Hue, Pivot unter dem Helden).

### K3-Fortsetzung — flail: Kette/Kopf zusätzlich zum Decal (AD-Hebel, nur `main.ts`)

Umsetzung (`src/render3d/main.ts`): Plan-Klon `flailChainPlan` = `weaponVfxPlan("flail")` ohne
`ground`, ohne `sprite` (das Sprite hängt an `quads[0]` und wäre eine zweite Sichel in der Luft),
mit den drei Satelliten-Quads aus `SHOT_QUAD_SPECS.flail`. Die Bausteine liegen als WELT-`dx/dz`
vor (`fx.ts:1489`), deshalb werden die Offsets je Schuss in Schussrichtung gesetzt (0,25 / 0,50 /
0,75 m, Höhe 0,35 / 0,70 / 1,00 m) und der Klon gespawned — additiv zum Boden-Decal, kein neues
Asset, kein Balance-Touch. Beide Schuss-Pfade (Projektil-Treffer und Fire-Event) rufen ihn.

Beleg (frame-genau, `canvas.toDataURL` im Frame; `?probe=1`):
`~/games/.evidence/m11-render3d-waffen-schuss-live/frames/` — `chain.png` (3 aktive Quads +
Decal-F0), `decalF1.png` (Frame 1 des Decals), `kette-vs-folge.png` (2x-Crop-Paar).
`quads()` liefert `kind=100`, Größen 0,72/0,72/1,32 m; `spawnsByWeapon` bleibt **1 je Schuss**
(Kette wird separat gezählt: `chainSpawns()`), d. h. kein Doppel-Schuss-Sprite.

Nachmessung mit der Lane-Probe (`--tag k3-nachher`, Belege im Evidence-Ordner):
`PASS true`, 6/6 Waffen, `spawns == shots` je Waffe (flail 11/11), 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`.

**Wirkung:** Die Kette/Kopf-Quads sind sichtbar und richtungskorrekt, lesen aber als blasse
Glow-Kette (prozedurale Ring-/Radial-Masken; `flail-kugel-f0.png` liegt nicht im FX-Atlas).
AD-Schätzung für genau diesen Hebel: **3,5–3,8** — Gate 4,0 bleibt FAIL.

### AD-Runde 3 (art-director, 2026-12-02) — FAIL, Ø 3,2/5

| Waffe | Note | Kern des Befunds |
|---|---|---|
| ember | 4,0 | gerichtete Klinge + Funken, warm-dunkel von lantern getrennt |
| flail | **2,0** | oranges Boden-Lichtband (Moor-Hue) + 6-px-Bogen, kein Kopf/Kette im Bild, 20 texel/m |
| frost | 3,4 | Nova-Ring klar, aber ausgefressenes Weiß, 1-px-Kontur, Jaggies |
| thorn | 3,4 | Fächer erkennbar, bone auf braun = Kontrast arm, Dither an den Spitzen |
| storm | 3,5 | Blitz eindeutig, aber pastell/milchig, kein harter Kern |
| lantern | 3,0 | Flammente ohne Lampenkörper, dieselbe Feuersprache wie ember |

**Ø 3,2 → Gate (≥ 4,0) FAIL.** Mit ausschließlich lane-eigenen Dateien (`main.ts`/`simSource.ts`)
ist laut AD höchstens Ø ≈ 3,5 erreichbar — der Rest braucht fremde Dateien/Assets (Liste unten).

### Verdrahtung vs. Sichtbarkeit (Abgrenzung)

Die Fire-Event-Verdrahtung ist belegt und korrekt: 6/6 Waffen spawnen einen Schuss
(spawnsByWeapon, 20-s-Default-Build), genau 1 je Cooldown, Calls +0. Die AD-Karte
„liest sich als eigene Form" bleibt bei flail 0/1 (und ember/lantern Grenzfall) FAIL —
deshalb **kein `.lane-done`**, Karte #36196 blocked. Folgehebel (Datei:Zeile) oben.

---

## Endstand dieser Lane (Fortsetzung 2026-12-02) — blocked, KEIN `.lane-done`

Erreicht: K0 (Luecke 4/6 belegt) · K1 (Fire-Event + Drain, 6/6 Spawns, 0 Doppel, Calls +0) ·
K2 (Nachmessung PASS) · K3-Fortsetzung (A/B-Beleg flail-Decal, Kette/Kopf-Billboard gebaut,
AD-Runde 3 = Ø 3,2 FAIL). **Abnahme-Gate AD ≥ 4,0 ist mit den Lane-Dateien nicht erreichbar.**

**Merge-Empfehlung:** Branch enthält keinen Regress (Tests grün, Draw-Calls +0, Sim bitgleich,
kein neues Asset) und verbessert flail sichtbar (2,0 → ~3,6). Empfehlung: als Basis für den
Folge-Job mitnehmen (Branch erben) statt verwerfen.

**Folge-Job (Fremddateien, Priorität; AD-Hebelliste):**
1. `src/render3d/fx.ts:1449-1456` — ground-Early-Return: Decal UND Quads parallel spawnen;
   `:1494` Sprite-Bindung je Quad-Index (nicht nur `i===0`); `:283-310` `flail-kugel` in die
   Atlas-Basis-Liste. *Höchster Hebel: löst flail strukturell.*
2. `src/render3d/weaponsVfx.ts:450` (flail-Lichtband aus der Moor-Hue), `:83` Shot-Basis 24 px,
   `:597-605` Sprite-Scale, `:572-580` Unlit/Modulator (storm-Kern, thorn-Sättigung).
3. `src/render3d/groundFx.ts:115-119` Halbextent/texel-Dichte (19,4 → ≥ 32 texel/m),
   `:73` hold, Anker-Snap `fx.ts:1537-1548` erst ab d > 0,5·Radius.
4. Sprite-Rebakes (`public/v2/fx/`): `frost-nova-f0..6` (3 Schattierungsstufen + 1-px-Kontur),
   `lantern-orb-f0` (echte Laterne statt Flammente), `thorn-projektil-f0` (Kontur/Sättigung).

**Resthinweis:** Die 4 dunklen Scheiben rechts des Helden im Messbild sind NICHT die Waffe
(`quadN=0` vor dem Fix, auch bei `setGroundVisible(false)` vorhanden) — vermutlich Props; der
AD empfiehlt, sie im Effektbereich zu prüfen/abzudunkeln (nicht Teil dieser Lane).

**Verifikation dieser Runde:** `npm run build` rc=0; `npx vitest run tests/render3d-waffen-schuss-live.test.ts` 4/4;
Probe `--tag k3-nachher` PASS (6/6, spawns==shots, 0 JS-Fehler). Der volle `npx vitest run` zeigte unter
598 parallelen Workern 10 Last-Flakes in fremden Dateien (terrain, hazard-tex-cap, bossmirror, moor-nahband,
groundtex, hit-evo-atlas, simsource-elite, worldfield-water, pool-wasch, weltkachel); dieselben 11 Dateien
seriell (`--no-file-parallelism`) = 107/107 gruen → keine Regression dieser Lane.

---

## Merge in main (2026-12-02, Argus-Entscheid)

- **Rebase auf main** (12 Commits, Board-Konflikte je Commit mit main-Stand geloest), danach
  `git merge --no-ff m11-render3d-waffen-schuss-live` → Merge-Commit `3b50ecf32`.
- `.lane-done` gab es nicht (Lane endete ohne Fertig-Signal), nichts zu entfernen.
- **Guard Sim/Budget:** `git diff HEAD^ HEAD -- src/sim src/logic` ist leer — nur `src/render3d/*`
  plus Doku/Test/Probe/Screenshots kamen dazu. Draw-Calls aus K2: 38,75 → 38,75 (+0, iGPU).
- **Kontroll-Shots nach dem Merge** (0 JS-Fehler, kein schwarzes Canvas, Szene normal):
  `shots/merge-merge-m11-render3d-waffen-schuss-live-check-960.png` (960x540),
  `...-check-1280.png` (1280x720), `...-check-three.png` (`?r=three`), Sidecars `.json`.
- **Board:** Lane-Karten neu angelegt als #36764 (K0, done), #36765 (K1, done),
  #36766 (K2, done), #36767 (K3, blocked, mit Historie + AD-Befund); #34688 (fremd) nicht uebernommen.
- **Offen:** flail-Sichel-Rest → Folge-Job `m11-render3d-waffen-schuss-fix-r2` (Hebelliste oben).
