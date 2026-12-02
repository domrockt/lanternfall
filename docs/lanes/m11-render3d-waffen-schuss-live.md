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
120 ms nach dem Spawn (A-mid) ist praktisch nichts mehr sichtbar: lesbar ist nur Frame 0
(weiße Glas-Sichel ohne Flegelkopf/Kette), danach fällt das Decal unter den Bodenkontrast.
Damit ist der AD-Befund „Dunkler Stahl auf dunklem Torf" als **Lesbarkeitsfenster ≈ 1 Frame**
praezisiert (nicht als fehlender Draw).

### Verdrahtung vs. Sichtbarkeit (Abgrenzung)

Die Fire-Event-Verdrahtung ist belegt und korrekt: 6/6 Waffen spawnen einen Schuss
(spawnsByWeapon, 20-s-Default-Build), genau 1 je Cooldown, Calls +0. Die AD-Karte
„liest sich als eigene Form" bleibt bei flail 0/1 (und ember/lantern Grenzfall) FAIL —
deshalb **kein `.lane-done`**, Karte #36196 blocked. Folgehebel (Datei:Zeile) oben.
