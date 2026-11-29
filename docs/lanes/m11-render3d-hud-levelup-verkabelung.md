# Lane m11-render3d-hud-levelup-verkabelung — Level-up-Panel an die echte Sim-Quelle

**Ziel:** K1-Nachzug der Lane m11-render3d-hud-levelup-panel (deren Rezeptur:
docs/lanes/m11-render3d-hud-levelup-panel.md, Abschnitt „Verkabelung“; Anfrage
.dispatch/requests.md Z.25). Das Level-up-Panel im v2-HUD liest seine Zustandsquelle
nicht mehr aus dem Demo-Raster, sondern aus dem **echten Sim-Event-Ring** der
Bind-Quelle (`bindSource.events`, Kapazität `SIM_LEVELUP_EVENT_CAPACITY` = 16).

## Umsetzung (Basis: main nach merge-m11-render3d-hud-levelup-panel, Commit 2e658bc7)

`src/render3d/main.ts` — bewusst winzig gehalten (Verkabelung + Gate + Probe-Hook):

1. **Quelle:** nach dem `hudSource`-Block wird ein `LevelupPanelFeed` erzeugt und
   NUR bei gebundener Sim (`if (bindSource)`, Praxis mocksim-Gate) gesetzt:
   `setLevelupPanelSource(() => levelupFeed.fields(sim.time, LEVELUP_BIND_WEAPONS,
   LEVELUP_BIND_PASSIVES))`. Ohne Bindung (`?mock=1`) bleibt `levelupPanelSource`
   null → Default-`demoLevelupPanelSource` (Demo-Pfad hinter dem Debug-Gate).
2. **Drain:** im Frame-Loop, VOR dem HUD-Update:
   `bindSource?.events.drain(levelupFeed)` — EIN drain je Frame (Vertrag
   src/sim/events.ts: kein Push während des Drains; die Bind-Quelle pusht in
   stepTick/grantXp). Getrennt vom Fx-Ring (fxRing drainiert in fx.update).
3. **Ownership:** die Bind-Welt vergibt noch keine Grants — der `ProgressionBuild`
   liegt im `PowerupsLayer` (src/render3d/powerups.ts), der bisher nur im Probe-Entry
   läuft (offener Punkt m11-render3d-powerups-bind). Ehrlicher Ist-Stand: leere
   Besitz-Arrays (Modul-level, keine Frame-Allokation); `generateOffers` liefert
   daraus die Neuwaffen-Kandidaten der Run-Logik.
4. **Probe-Hook:** `__lf3d.grantXp(amount)` / `__lf3d.level` exponiert (Muster
   `bosses.spawn` — Debug-Inszenierung für Probe/Abnahme, kein Spielverhalten).

## Test (tests/render3d-hud-levelup-panel.test.ts, 21 bestehende + 5 neue = 26/26 grün)

- Echte Kette: `createSimBindSource().grantXp(9)` (xpToNext(1)=9 → genau Level 2,
  GENAU EIN LEVEL_UP-Event) → `events.drain(feed)` → `feed.fields` — Panel-Offers,
  **2 Läufe bitgleich**.
- Offers == `generateOffers([], [], SeededRng(levelupOfferSeed(2)))` (Run-Logik,
  deterministisch) und **≠ Demo-Angebote** (kein Demo-Muster).
- main.ts-Rohtext-Pins: Feed-Quelle, drain vor dem HUD-Update, Gate
  (`setLevelupPanelSource` nur im `if (bindSource)`-Zweig), Probe-Hook.

Gesamt: `npm test` 379 Dateien / 3998 Tests grün, `tsc --noEmit` rc=0,
`npm run build` rc=0.

## Probe (scripts/m11-hud-levelup-probe.mjs, rc=0 im 1. Lauf, 1 Edit-Iteration)

URL jetzt `render3d/index.html?sim=bind`; nach dem Boot deterministisch
`__lf3d.grantXp(9)` (Level 2) und das Panel muss **< 10 s** nach dem Grant
erscheinen (Demo-Raster läge bei t ≥ 20 s → Beleg „ereignis-getrieben“).

| Format | Renderer | Panel nach Grant | Überlappungen | fraktionale Glyphen | JS-Fehler |
|---|---|---|---|---|---|
| 1280×720 | ANGLE, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2 | **18 ms** | 0 | 0 | 0 |
| 2560×1600 | ANGLE, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2 | **15 ms** | 0 | 0 | 0 |

- JSON: `~/games/.evidence/m11-render3d-hud-levelup-verkabelung/hud-levelup-probe.json`
- Abnahme-Shots (in git): `shots/abnahme/m11-hud-levelup-1280x720.png`,
  `…-2560x1600.png` + Panel-Krops 4x nearest
  (`…-1280x720-panel-4x.png`, `…-2560x1600-panel-4x.png`)
- Sichtprüfung: Panel zeigt die echten Run-Logik-Angebote
  (Kettenflegel / Magnetamulett / Arkanes Buch, alle „NEU“ — NICHT das Demo-Muster
  Ember/Frost/Boots/Tome), Karte 0 golden fokussiert (v1-Vertrag), Dim-Scrim 0,86.

## Offene Punkte / Folge-Karten

1. **hint-0/hint-1** (Evolutionspfad-Zeilen) sind NICHT Teil dieser Karte (Briefing
   Punkt 4) — hängen an `evolutionReadyList` aus dem Run-Zustand, Folge-Karte nach
   der Verkabelung.
2. **Ownership-Anschluss:** sobald der PowerupsLayer mit seinem ProgressionBuild in
   main.ts liegt (m11-render3d-powerups-bind), sollten `LEVELUP_BIND_WEAPONS/PASSIVES`
   durch `powerupsLayer.build.weapons/.passives` ersetzt werden — die Panel-Quelle
   (Closure) und der Drain-Pfad bleiben unverändert.
3. Die LV-Zeile im HUD-Kern stammt weiterhin aus `demoHudCoreState` (Demo-Timer) —
   die echte XP-/Level-Anzeige im HUD-Kern ist ein eigener Bind-Schritt (m11-render3d-hud-bind),
   nicht Teil dieser Karte.
