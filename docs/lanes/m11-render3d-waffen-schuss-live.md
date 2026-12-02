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

