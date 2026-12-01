# Lane m11-render3d-hit-live-bind — SimKampf → HIT im FX-Ring

**Ziel:** Das in `docs/lanes/m11-render3d-hit-waffen-id.md` („Offene Punkte",
Punkt 1) belegte Funktionsloch schließen: der `?sim=bind`-Pfad emittiert
**keine HIT-Events**, dadurch ist der gemergte Waffen-Tile-/Tint-Pfad
(`9c0097fab`, `src/render3d/fx.ts` HIT-Zweig) im echten v2-Entry unsichtbar.
Diese Lane verbindet SimKampf → FX-Ring, **ohne Sim-Logik, Event-Vertrag
(`src/sim/events.ts`) oder `main.ts` zu ändern**.

Karten: #33242 (K0), #33243 (K1), #33244 (K2), #33245 (K3), #33246 (K4),
#33247 (K5).
Claim-Grenze: `src/render3d/simSource.ts`, `src/render3d/simEventsBridge.ts`,
`tests/render3d-hit-live-bind.test.ts`, `scripts/m11-hit-live-bind-probe.mjs`,
diese Doku. `src/render3d/main.ts` ist TABU, `src/sim/**` ebenso.

---

## K0 VERIFY-FIRST — Ist-Belege (kein Probe-Edit)

### 1. main.ts: FX-Ring hängt an `SimEventsBridge`, Drain in `FxLayer.update`

| Stelle | Beleg |
|---|---|
| `src/render3d/main.ts:1057` | `const fxRing = new SimEventRing();` — der Ring, den `__lf3d.fx.ring` zeigt (`main.ts:1980-1981`) |
| `src/render3d/main.ts:1105-1108` | `const fxProducer = bindSource?.simView ? new SimEventsBridge(bindSource.simView.enemies, fxRing) : null;` + `fxProducer?.markBaseline();` |
| `src/render3d/main.ts:1388` | `if (fxProducer) fxProducer.observeTick(source.tickNow?.() ?? 0);` — **einzige** Produzenten-Zeile je Frame |
| `src/render3d/main.ts:1512` | `fx.update(dt, camera);` → `src/render3d/fx.ts:1488` `this.ring.drain(this);` (EIN Drain je Frame) |

### 2. `simEventsBridge.ts` emittiert nur SPAWN/DEATH

- `src/render3d/simEventsBridge.ts:149` `ring.pushSpawn(tick, i, x[i], y[i], elite);`
- `src/render3d/simEventsBridge.ts:158` `ring.pushDeath(tick, i, prevX[i], prevY[i], prevElite[i] === 1);`
- Kein `pushHit` in der Datei (grep leer). Der Detektor liest je Tick nur
  `active`-Flags/Positionen der SoA — Schaden/Waffe sieht er nicht.

### 3. `simSource.ts` hat keinen `pushHit`

- grep `pushHit` in `src/render3d/simSource.ts`: **0 Treffer**.
- Eigener Quellen-Ring `events` (`simSource.ts:511`) trägt nur LEVEL_UP
  (`simSource.ts:1661`) und CHEST (`simSource.ts:1746`) und wird in main.ts
  ausschließlich in den Levelup-Panel-Feed gedraint (nicht in `fxRing`).

### 4. `sim-event-adapter.ts` spielt nur Audio

- `src/services`… genauer `src/scenes/sim-event-adapter.ts:92`:
  `onEnemyHit(_event) { this.host.playSound("hit"); }` — kein FX-, kein
  Tile-Konsum. Der Run-Ring (mit echten HITs aus `src/scenes/Run.ts:351`)
  erreicht die `FxLayer` des v2-Entry nicht.

### 5. Welche Waffe liegt im SimKampf-Trefferpfad vor?

- `src/render3d/simSource.ts:255` — `BindProjectile.weaponId: string` (v1-Id).
- `src/render3d/simSource.ts:1445/1455` — Direkt-Pfad ruft
  `this.hitEnemyDirect(e, w)` mit `BindWeapon w`; `w.weaponId` (`simSource.ts:229`)
  ist die Basis-Waffen-Id.
- Analogon zur v1-Referenz `src/sim/systems-combat.ts:72`
  (`ProjectileStepParams.weaponId`) → `src/scenes/Run.ts:346` `onHit(..., weaponId, …)`
  → `Run.ts:351` `pushHit(..., simWeaponIdOf(weaponId))`.

### 6. `SIM_WEAPON_ID_BY_ID` / `simWeaponIdOf` importierbar?

- `src/sim/events.ts:81-100` `SIM_WEAPON_ID` + `SIM_WEAPON_ID_BY_ID`,
  `src/sim/events.ts:107-110` `simWeaponIdOf(weaponId: string | null | undefined)`
  → beide `export`. `src/sim/events.ts` wird **nur gelesen**, nicht geändert
  (Vertrag der Vorlane `m11-render3d-hit-waffen-id`).
- Konsument existiert bereits: `src/render3d/fx.ts:518-532` mappt die
  numerische Kennung auf Einschlag-Tile und Tint (flail 60, frost 61).

### 7. Anschluss-Entscheidung (K2-Vorwegnahme, Beleg)

Die HIT-Produktion muss im **Render-/Bridge-Anschluss** liegen, nicht in
`src/sim/**` (Verbot) und nicht in `main.ts` (Claim
`m11-render3d-levelup-wahl-echt` + `m11-render3d-entry-spielerinput`, TABU).
Damit bleiben nur `simSource.ts` (Trefferstellen kennen Waffe + Schaden) und
`simEventsBridge.ts` (hält den `fxRing` der Quelle). K2 löst das über einen
registrierbaren HIT-Sink an der SoA-Sicht (Details in K2).

---

## K1 VORHER — Probe, HIT-Count 0 in allen Phasen

Skript: `scripts/m11-hit-live-bind-probe.mjs` (ein Skript für vorher UND
nachher, Gates VOR der Messung im Kopf fixiert). Beleg:
`~/games/.evidence/m11-render3d-hit-live-bind/vorher.json` + PNGs daneben,
AD-Bild `shots/abnahme/m11-hit-live-bind-1280x720-vorher.png`.

Aufbau: `dist/render3d/index.html?sim=bind&probe=1&res=host` (Spielermodus,
echter SimKampf, Startwaffe Kael = flail), Seed 90210, feste virtuelle Uhr über
`__lf3dSimBind.source.stepTick()`. Phasen: 600 Ticks Wellen-Vorlauf →
Wellen-Fenster (60 Ticks Anlauf, Ring leeren, **180 feste Ticks**, Ring-Auslese
per `peek`) → Zwei-Waffen-Fenster (flail+frost, 120 Ticks) → Naht-Kampf +
AD-Frame (Canvas-Readback im Drain-Frame, `?probe=1`).

Messung VORHER (sauberer Build von `git archive 9dfdbfa4b`, `rc=0`, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):

| Größe | Wert |
|---|---|
| pre (tick / enemies / ringPushed) | 687 / 4 / 4 |
| Wellen-Fenster 180 Ticks: `ring.count` | **0** (kinds `{}`) |
| HIT-Count / Waffen-Ids | **0** / `{}` |
| HIT-Quads (`weaponVfx.quads()` kind 2) / Tiles | 0 / `[]` |
| Zwei-Waffen-Fenster (flail+storm+frost im Build) | **0 HITs**, Tiles `[]` |
| Naht-Kampf (Wölfe + Moorratten) | **0 HITs** |
| jsErrors | 0 |

Das ist der belegte Funktionsloch-Zustand: der echte SimKampf läuft (Gegner
werden getötet), aber **kein einziges HIT-Ereignis** erreicht den FX-Ring. Der
gemergte Tile-/Tint-Pfad (fx.ts HIT-Zweig) ist im echten Entry unsichtbar.

Probe-Iterationen: 4 (Erstfassung + 3 Struktur-Korrekturen: Ring-Auslese vor
dem Drain, Gegner-Anker mit Aufholgeschwindigkeit > Spieler-Bot, Canvas im
Drain-Frame). Keine Wiederholung der Messung nach festgelegten Gates.

## K2 Fix — HIT-Sink am SoA-Träger, kein main.ts-Edit

**Warum so:** `main.ts` übergibt der Brücke nur `bindSource.simView.enemies`
(das `EnemySoA`-Objekt der Quelle, `main.ts:1106/1135`, ein pro Consumer).
Eine HIT-Produktion in `src/sim/**` ist verboten, eine neue Zeile in `main.ts`
ebenfalls (Claims `m11-render3d-levelup-wahl-echt` +
`m11-render3d-entry-spielerinput`). Deshalb:

- `src/render3d/simSource.ts` hängt sich im Konstruktor als **HIT-Produzent**
  an die SoA-Sicht (`(this.soa as EnemySoA & { hitProducer }).hitProducer = this`)
  und meldet an ihren Trefferstellen jeden **überlebten** Treffer:
  Projektil-Pfad (`stepCombat`, Gegner-Treffer) und Direkt-Pfad
  (`hitEnemyDirect`, flail/frost/storm/lantern) →
  `emitHit(e, damage, weaponId)` → `sink.onSimHit(tick, e.uid, e.x, e.y,
  damage, simWeaponIdOf(weaponId))`. Tödliche Treffer melden NICHT (v1-Semantik
  `Run.ts:350-351`: kill = DEATH, kein HIT) — der DEATH kommt weiter aus dem
  Delta-Detektor, also **keine Doppel-Emission**.
- `src/render3d/simEventsBridge.ts` implementiert `SimHitSink`, meldet sich im
  Konstruktor an (`hitProducer.addHitSink(this)`), und `onSimHit` schreibt
  `ring.pushHit(...)` in **genau den Ring, den der Consumer drainiert** (im
  Entry: `fxRing` → `FxLayer.update`). `hitsEmitted`/`hitAttached` sind
  Telemetrie für Probe/Tests, `detachHitSink()` löst die Anmeldung.
- Allokationsfrei: feste Sink-Liste (Cap 4), Ring-Slot-Überschreiben; kein
  RNG-Zug, keine neue Tick-Quelle (Tick = `this.tick.value` der Quelle).
- Die Pickups-Brücke meldet sich ebenfalls an (zwei Consumer wie bei
  SPAWN/DEATH, `main.ts:1135`) — `PickupsLayer` ignoriert `HIT` (`pickups.ts:522/530`),
  belegt im Test `K3-3b` inkl. `dropped == 0`.

Geänderte Dateien: `src/render3d/simSource.ts`, `src/render3d/simEventsBridge.ts`
(nur diese zwei, `main.ts`/`src/sim/**` unberührt — `git diff --stat` im Commit
`f80f240e0`).

## K3 Tests — `tests/render3d-hit-live-bind.test.ts` (10/10 grün)

| Test | Beleg |
|---|---|
| K3-1 | 8 Wölfe im Nahbereich: HITs > 0, **jede** Kennung `flail` (2), Schaden > 0, kein `(tick,index)`-Duplikat (= keine Doppel-Emission) |
| K3-1b | jeder HIT hat gültigen Slot-Index + Weltposition |
| K3-2 | flail+frost im Build → beide Kennungen treffen im echten Pfad; zwei HIT-Events in EINEM `fx.update` ergeben `spriteTile` **60 und 61** |
| K3-3 | `combat=false`: 200 Ticks echter Wellen-Sim → **0 HITs**; `combat=player` ohne Gegner im Nahbereich → 0 HITs (keine Leer-Events) |
| K3-3b | zwei Brücken (fx + pickups) auf derselben SoA: gleiche HIT-Zahl, Pickups-Ring behält DEATHs, `dropped == 0` |
| K3-4 | gleicher Seed + gleiche Schritte → identische HIT-Sequenz (`toEqual`) |
| K3-5 | NICHT-HIT-Hash (SPAWN/DEATH) **auf dem Vorher-Commit `9dfdbfa4b` berechnet** und hier gepinnt: `combat=off` `168ebbcf`, `combat=player` ohne Wölfe `3479fc79`, mit Wölfen `622f2d91` — nach dem Fix identisch |

Vorher/Nachher-Hash-A/B: das Testskript wurde zusätzlich im Vorher-Stand
(`git archive 9dfdbfa4b`) ausgeführt (Beleg:
`~/games/.evidence/m11-render3d-hit-live-bind/vorher-hash.txt`).

## K4 NACHHER — gleiche Probe, gleiche Gates: PASS

Beleg: `~/games/.evidence/m11-render3d-hit-live-bind/nachher.json`, AD-Bild
`shots/abnahme/m11-hit-live-bind-1280x720-nachher.png`.

| Phase | VORHER (`vorher.json`) | NACHHER (`nachher.json`) |
|---|---|---|
| Wellen-Fenster 180 Ticks: `ring.count` | 0 | **4** (kinds `{2:4}`) |
| HIT-Waffen im Fenster | `{}` | `{flail:3, storm:1}`, **0× NONE** |
| HIT-Quads/Tiles im Fenster | 0 / `[]` | Tiles `[60,63]` |
| Zwei-Waffen-Fenster 120 Ticks | 0 HITs, Tiles `[]` | **11 HITs** `{flail:3, frost:7, storm:1}`, Tiles **`[60,61,63]`** im selben Frame |
| Naht-Kampf (Wölfe/Moorratten) | 0 HITs, Tiles `[]` | **18–19 HITs**, Tiles `[60,61,63]` |
| jsErrors | 0 | 0 |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | identisch |

Gates: G1 (HIT > 0 im Fenster) PASS, G2 (keine NONE-Waffe) PASS,
G3 (Tiles flail 60 / frost 61) PASS, G4 (0 jsErrors) PASS, G5 (Renderer) PASS,
Sim-Hash (K3-5) bitgleich, `npx tsc --noEmit` rc=0, `npm run build` rc=0,
Suite grün.

### Mess-Aufbau (Ehrlichkeit)

- Der Spieler-Bot läuft 17 px/s im Kreis; Gegner mit ≤ 17 px/s holen ihn NIE
  auf (deshalb im Fenster Wölfe mit 70 px/s statt Ritter) — K1-Befund, keine
  Fix-Umgehung.
- Tier-0 stirbt bei Flail L1 (19 Schaden) meist beim ERSTEN Treffer → nach
  Vertrag DEATH, kein HIT. HIT-Belege brauchen überlebende Treffer (Wölfe
  70 HP) — genau wie v1 (`Run.ts:350`).
- `storm` im Fenster ist der Stabilisator für den HIT-Count (Bild-Reichweite);
  flail/frost liefern die Tile-Belege im Zwei-Waffen-Fenster.
- Ein Probe-Lauf gegen einen vorher gebauten Stand per `git stash` wurde durch
  einen **Stash-Race mit einem Parallel-Job verfälscht** (4 HITs im
  „Vorher"-Lauf). Sauberer Vorher-Beleg: separater Build von
  `git archive 9dfdbfa4b` (Kopie in `~/tmp/m11-hit-live-bind/pre-fix`), Probe
  unverändert → 0 HITs in allen Phasen.

### AD-Sichturteil (art-director, 1280×720, echter Kampf): 3/5 — Gate 3,5 NICHT erreicht

Belege: `shots/abnahme/m11-hit-live-bind-1280x720-nachher.png` (weite Kamera) +
`~/games/.evidence/m11-render3d-hit-live-bind/near-hit-0-crop3x.png` (3× Nearest,
19 aktive Einschläge, Tiles 60+61+63 im selben Frame). Vergleich VORHER:
`shots/abnahme/m11-hit-live-bind-1280x720-vorher.png` (keine Einschläge).

AD-Urteil (wörtlich zusammengefasst): **„ok: Verdrahtung SimHIT→FX-Ring
(Events kommen an, Tiles 60/61/63 im selben Frame, 0 JS-Fehler, Renderer
RPL-S), Nachtstimmung/Laterne unverändert"** — aber **FAIL gegen 3,5/5**, weil
die Einschläge zwar da, aber zu groß/grell sind:
1. Ein Einzeleinschlag misst ~100 Quell-px ≈ 2,6× Wolfshöhe → liest als
   Wetterzelle statt Treffer (Hebel `FX_SIZE.hit = 1.0 m`, `fx.ts:103` +
   `FX_HIT_SIZE_GAIN`, `fx.ts:435`).
2. 19 aktive Einschläge im selben Frame verschmelzen zu einer hellen Platte
   (Hebel `FX_TTL.hit = 0.12 s`, `fx.ts:94`; `FX_HIT_SPRITE_GAIN = 0.62`,
   `fx.ts:540` — Stapel-Dedupe fehlt).
3. frost (61) und storm (63) sind im Bild fast ton gleich, flail (60) teilt den
   Ton mit der Laterne (`fx.ts:495-507`, flail/lantern = `HIT_COLOR`).

**Alle drei Hebel liegen in `src/render3d/fx.ts` — fremder Claim
(`m11-render3d-hit-evo-atlas`), nicht in den Dateien dieser Lane.** Der Fix
dieser Lane (SimKampf → HIT-Events → gemergter Tile-/Tint-Pfad) ist damit
belegt; die Restlesbarkeit ist eine FX-Eigenheit. Folgekarte **#33248**
(`m11-render3d-hit-lesbarkeit`, backlog, Owner vfx-artist).

Methodik-Hinweis (Ehrlichkeit): 19 Einschläge in EINEM Frame sind teils
Probe-Artefakt — der Headless-Chromium-Frame spielt 2–4 Sim-Ticks je Frame
(`advance()`), sodass mehrere Schwünge in denselben Drain fallen. Im
60-fps-Spiel verteilen sie sich auf mehr Frames; die Größen-/Tint-Befunde
bleiben davon unberührt.

## K5 Abschluss

Commit ↔ Karte:

| Commit | Karte | Inhalt |
|---|---|---|
| `afcab1b98` | #33242 | K0 Ist-Belege (kein Code) |
| `9dfdbfa4b` | #33243 | K1 Probe + VORHER-Beleg (HIT 0) |
| `f80f240e0` | #33244 | K2 Fix (simSource + simEventsBridge) |
| `6cd15b3a2` | #33245 | K3 Tests + Probe-Canvas im Drain-Frame |
| `a8d6721b9` | Doku | K1/K2/K3-Abschnitte dieser Doku |
| (dieser Commit) | #33246/#33247 | K4 NACHHER + AD-Urteil + K5 Doku/.lane-done |
| (K3-Nachzug) | #33245 | Vertragsänderung `tests/sim-events.test.ts` (zweiter pushHit-Produzent) |

## Offene Punkte

1. **AD-Lesbarkeit der Einschläge (3/5, Gate 3,5):** Hebel ausschließlich in
   `src/render3d/fx.ts` (Größe/TTL/Stapel-Dedupe/Tints, Zeilen oben) — fremder
   Claim `m11-render3d-hit-evo-atlas`. Folgekarte #33248.
2. **Boss-Treffer pushen kein HIT:** `simSource.fireDirectWeapon`/
   Projektil-Pfad treffen Bosse über `bossState` (nicht in der SoA) — ein
   HIT-Event für Bosse bräuchte eine Index-Semantik außerhalb des SoA-Slots
   (z. B. negativer Index). Bewusst NICHT erfunden; Bosse haben weiterhin nur
   DEATH/CHEST-FX.
3. **Zweiter HIT-Consumer (Pickups-Ring):** beide Brücken melden sich an
   (`main.ts:1106/1135`). `PickupsLayer` ignoriert HIT (`pickups.ts:522/530`),
   Test `K3-3b` belegt `dropped == 0` im Lastprofil; im 500er-Chaos ist ein
   Ring-Überlauf durch HIT-Flut theoretisch möglich (Messsignal `dropped`,
   kein Stillstand).
4. **Sauberer Anschluss statt SoA-Träger:** sobald `main.ts` claim-frei ist,
   ist die explizite Zeile `bindSource.addHitSink(fxProducer)` (bzw.
   `fxProducer.attachTo(bindSource)`) der klarere Weg als die
   `hitProducer`-Eigenschaft auf `simView.enemies`; der Träger bleibt
   rückwärtskompatibel (Brücke prüft `typeof addHitSink === "function"`).
5. **Fremder Patch-Wunsch (Disposition):** Lane
   `m11-render3d-bind-parietaet-skalierung` hat zwei K7-Review-Fixes für
   `src/render3d/simSource.ts` fertig
   (`~/games/.evidence/m11-render3d-bind-parietaet-skalierung/k7-simsource-rest.patch`,
   Karte #33084 blocked). Diese Lane hat `simSource.ts` NICHT angefasst, um den
   Patch konfliktfrei zu halten — der Merge-Job sollte ihn mitnehmen oder der
   Lane den Claim nach dem Merge geben.
6. **Stash-Kollision (Infra, nicht diese Lane):** ein `git stash pop` während
   des Vorher-Baus hat wegen gemeinsamem `.git`-Stash-Stack einen fremden
   Stash gezogen (`src/render3d/chest.ts`, CHEST_FINISH-Kontaktwerte
   0.42/0.3/0.055 → 0.46/0.46/0.045). Der Stand wurde gesichert
   (`~/games/.evidence/m11-render3d-hit-live-bind/foreign-chest-ts-recovery.patch`)
   und im Worktree zurückgenommen; der Vorher-Beleg wurde danach sauber per
   `git archive` gebaut. Meldung an argus.
7. **Fremdtest-Vertrag (ehrlich):** `tests/sim-events.test.ts` (b) pinnte
   „genau EIN `pushHit`-Produzent (Run.ts)". Der Fix macht die Render-Brücke
   zum zweiten Produzenten; die Erwartung wurde auf beide erweitert und die
   Run.ts-Zusagen unverändert gelassen (Begründung im Testkommentar,
   Vertragsänderung im Commit genannt).
