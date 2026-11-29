# Lane m11-render3d-simsource-levelup — Level-Up-Ereignisse an den Bind-Pfad

Quelle: offene Punkte der fertig gemergten Lane `m11-render3d-powerups-bind`
(docs/lanes/m11-render3d-powerups-bind.md, „Offene Punkte“): SimBindSource soll
LEVEL_UP emittieren; die Powerup-Ebene zieht ihre Grants dann ereignis-getrieben,
statt dass Probe/Entry die echten Grants aufrufen. Verhalten (welche Grants, wie
viele) bleibt bitgleich zum bisherigen Pfad — nur der Weg dahin ändert sich.

## Verdrahtungsweg — Vorher/Nachher

### Vorher (m11-render3d-powerups-bind)

```
Probe/Entry (extern)
  └─ ruft ECHTE Grants direkt:
     layer.grantPowerup(id, level)   ← addPowerupSlot
     layer.applyOffer(offer)         ← applyOfferToBuild
SimBindSource: kein Level-/XP-Zustand, keine LEVEL_UP-Emission
  (Bind-Welt sammelt kein XP — Ereignisvertrag existierte, Producer fehlte)
```

### Nachher (diese Lane)

```
SimBindSource (src/render3d/simSource.ts)
  ├─ grantXp(amount) — echte applyXp-SSOT (systems-waves), kein RNG-Verbrauch
  ├─ je gewonnener Stufe GENAU EIN LEVEL_UP in eigenen Ring `events`
  │   (SimEventRing, Kapazität 16; Tick-Stempel = Sim-Tick, aux = neues Level)
  └─ Interim bis Kampf am Bind-Pfad: Probe/Debug füttert grantXp; der Kampf-
      Adapter nutzt später denselben Emit-Pfad aus stepTick (Vertrag unverändert)
        │  drain je Tick (SimEventRing-Vertrag, oldest→newest)
        ▼
PowerupsLayer (src/render3d/powerups.ts) implements SimEventHandler
  ├─ onSimEvent: nur LEVEL_UP → consumeLevelUp()
  ├─ consumeLevelUp: generateOffers (echte Angebotslogik, 3 Optionen)
  │   + erstes Angebot via applyOffer — op-für-op zu applyOneLevelUp
  │   (Bot-/autoplay-Referenzpfad „wähle das erste Angebot“)
  ├─ Angebots-RNG: SeededRng(POWERUP_OFFER_SEED=4711), injizierbar
  │   (PowerupsLayerOptions.offerSeed) — gleicher Seed + gleiche Event-Folge
  │   = bitgleiche Grants zum Direktpfad
  └─ kein Doppel-Grant: je Event genau ein Grant-Versuch; leere Angebotsmenge
      (alles maxed) = stiller No-op; Nicht-LEVEL_UP-Arten werden ignoriert
      (Fx-Ebene ist Consumer von SPAWN/DEATH/HIT/CHEST/BOSS — getrennte Ringe)
```

## K1 — LEVEL_UP-Emission (#18801, Commit e0ab2296)

`SimBindSource`: eigener `events: SimEventRing(SIM_LEVELUP_EVENT_CAPACITY=16)`,
`grantXp(amount)` über die echte `applyXp`-SSOT, je Stufe ein
`pushLevelUp(tick, level)` (tick-genau: Stempel = `this.tick.value`, keine
Wanduhr), Telemetrie `levelUpsEmitted`, Getter `level`/`xp`.
`pendingLevelUps` bleibt 0 — die Quelle legt Level-Ups SOFORT als Events ab.
Kein RNG-Verbrauch: der Wellen-Strom bleibt bitgleich (Test belegt).

## K2 — Grants ereignis-getrieben (#18802, Commit 1ac045ea)

`PowerupsLayer implements SimEventHandler`: `onSimEvent` (nur LEVEL_UP),
`consumeLevelUp()` = `generateOffers` + erstes Angebot via bestehendes
`applyOffer` (Pop/Telemetrie unverändert). `POWERUP_OFFER_SEED = 4711` als
Default, `offerSeed` injizierbar. `levelUpsConsumed`-Telemetrie.

## K3 — Test (#18803, Commit 75be93ac)

`tests/simsource-levelup.test.ts`, 11 Tests, alle grün:

- LEVEL_UP tick-genau: Stempel = Sim-Tick des XP-Moments, aux = neues Level.
- Mehrfach-Level in EINEM Aufruf → ein Event je Stufe, alle im selben Tick.
- Bitgleichheit Grant-Menge/IDs (passives UND weapons) vs. `applyOneLevelUp`-
  Direktpfad über 4 Seeds (90210, 1, 777, 424242), 6 XP-Runden mit
  abwechselnd 1/2 Stufen.
- Kein Doppel-Grant: 2 Events im selben Tick → genau 2 Grants; erneuter Drain
  des leeren Rings ändert nichts; SPAWN/HIT/BOSS-Events ziehen keinen Grant.
- Kein RNG-Verbrauch: Gegner-Spawns/Positionen bitgleich mit/ohne XP-Hook.

## K4 — Probe (#18804)

`scripts/m11-simsource-levelup-probe.mjs` (Node, ohne Browser, ohne flock —
reine Sim-/Progressions-Logik, vite ssrLoadModule, Muster simelite-Probe):
6 Runden à 300 Ticks im echten Bind-Pfad (Seed 90210), Runde 4 = 2 Stufen auf
einmal (Mehrfach-Ereignis im selben Tick), Ring-Drain je Tick in den Layer,
Gegenprobe `applyOneLevelUp` mit gleichem Seed.

Ergebnis (JSON-Beleg: `~/games/.evidence/m11-render3d-simsource-levelup/probe.json`):

- 7 Level-Ups (Level 1→8), 7 Events, 7 Grants gezogen, grantsTotal 5
  (2 Angebote waren Waffen — nur Build-Änderung, korrekt ohne Pop).
- Alle Tore PASS: Bitgleichheit passives+weapons zum Direktpfad,
  levelUpsConsumed === levelUpsEmitted, ring.dropped === 0, Ring nach Drain
  leer, 0 JS-Fehler.
- Keine Verhaltensänderung der Powerup-Wirkung: dieselbe Progressions-Kette
  (addPowerupSlot/applyOfferToBuild/generateOffers), nur der Weg dahin ist
  ereignis-getrieben.

## Reviewer-Runde 1 — PASS (2026-11-29)

Review des Gesamt-Diffs (436bb508..0173b001) durch den Kontrolleur: PASS.
Eigene Nachmessung bestätigt Lane-Doku-Zahlen (tsc rc=0, 25/25 eigene Tests,
Probe PASS, Bitgleichheit op-für-op zu applyOneLevelUp belegt, src/sim/**
unberührt, Import-Guard ok). Review-Fixes (#18803, Commit 06624e7f):
Default-Seed-Test ergänzt, schiefen Test-Kommentar korrigiert — 12/12 grün.

### Hinweise für Anschluss-Karten (keine Blocker)

1. **Kampf-/XP-Adapter (spätere Lane):** `grantXp` ist der EINZIGE XP-Zulauf —
   je Stufe genau ein Event; die Ebene zieht je Event genau einen Grant-Versuch
   (`consumeLevelUp` konsumiert bei jedem Aufruf RNG). Manuelle Zusatz-Aufrufe
   von `consumeLevelUp()` außerhalb des Event-Pfads entkoppeln den RNG-Strom
   von den Events — bitte vermeiden (Vertrag: 1 Event ↔ 1 consumeLevelUp).
2. **Entry-Bind-Karte (main.ts, fremder Claim):** Verdrahtungstor: `events
   .drain(powerupsLayer)` JE Tick (oder je Frame direkt nach `advance`) +
   Watch auf `events.dropped` (Ring-Kapazität 16; Überlauf verwirft älteste
   Level-Up-Events).  .lane-done-Zusammenfassung siehe Worktree-Wurzel.

## Offene Punkte / Grenzen

- Kampf/XP ist weiter nicht am Bind-Pfad: `grantXp` ist der deterministische
  Hook (Probe/Debug); sobald die Kampf-Lane an den Bind-Pfad geht, füttert sie
  denselben Emit-Pfad aus stepTick (Gem-/Kill-Momente) — Ring-/Tick-Vertrag
  bleibt unverändert.
- `tests/render3d-sim-bind.test.ts` und `src/sim/**` blieben unberührt (nicht
  im Claim, laufende sim-Lane); deshalb eigener Testdatei-Name.
- main.ts (fremder Claim) wurde nicht angerichtet: der Layer ist im Spiel-Entry
  noch nicht instanziert — Anschluss (Layer + `events.drain(layer)` je Frame)
  folgt in der Entry-Bind-Karte, der Vertrag ist ab K2 stabil.

## Build/Test-Stand (K4, 2026-11-29)

- `npm run build` grün (9 Prop-GLBs, nur Chunk-Größen-Warnung wie gehabt).
- `npm test`: 3553/3555 grün; 2 Fremd-Fails, beide ohne Beteiligung dieser
  Lane: `tests/bog-rat-toad-proc.test.ts` (Dreiecksbudget toad-Rezept — failt
  identisch mit `git stash`, also ohne meine Änderungen; Asset-Rezept, fremder
  Bereich) und `tests/sim-parity-guard.test.ts` (Parallel-Last-Flake, solo
  grün — Muster wie in docs/lanes/m11-render3d-powerups-bind.md dokumentiert).
- Eigene Tests: 11/11 (tests/simsource-levelup.test.ts) + 14/14
  (tests/render3d-powerups.test.ts, unverändert grün).
