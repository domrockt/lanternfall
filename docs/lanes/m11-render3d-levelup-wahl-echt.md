# Lane m11-render3d-levelup-wahl-echt — die Level-up-WAHL muss den Build bestimmen

Worktree/Branch: `m11-render3d-levelup-wahl-echt`. Karten #33039–#33045.
Ziel (Dom): Spieler wählt (Tastatur UND Maus/Touch) und GENAU das gewählte Angebot landet im Build;
Bot-/Auto-Pfad bleibt bitgleich.

## K0 — VERIFY-FIRST (Befund, vor jeder Code-Änderung)

Basis: `dist`-Build des Lanes-HEADs, Entry `?sim=bind` (Spielermodus), Probe
`scripts/m11-levelup-wahl-echt-probe.mjs before`.
Beleg: `~/games/.evidence/m11-render3d-levelup-wahl-echt/before.json`.

### Zwei Angebots-Quellen (belegt, nicht vermutet)

| Quelle | Code | RNG/Seed | Angebote |
|---|---|---|---|
| Panel (Anzeige) | `src/render3d/hud.ts:1044-1062` `LevelupPanelFeed.fields` | `new SeededRng(levelupOfferSeed(level))` | deterministisch aus dem **Level** |
| Grant (Build) | `src/render3d/powerups.ts:555-560` `PowerupsLayer.consumeLevelUp` | `this.rng` (`PowerupsLayerOptions.offerSeed`, Default `POWERUP_OFFER_SEED`) | eigener Strom, zählt Ereignisse |

Sie sind **nicht** identisch — Messung (Lvl 2, `before.json`):

- Panel bot `[Glutfunke(ember L3), Kettenflegel(flail L3), Eisenherz(heart L1)]`,
  der Grant im selben Moment schrieb `flail 1 → 2` in den Build, also **nicht** das
  angezeigte Angebot 0 (`flail 3`).
- Lvl 3: Panel `[ember 3, flail 3, heart 1]`, Grant schrieb `ember 1 → 2`.
- Taste `1`/`2` (bzw. Maus-Klick) änderte den Build **nicht** (`added: []`):
  `pick()` schließt nur (`hud.ts:1065`), der Grant lief schon im LEVEL_UP-Ereignis.

### Panel pausiert die Welt nicht (Ist)

`grantAtEvent: true` in allen drei Level-Ups; Tick-Delta bei offenem Panel
**17 / 37 / 37 Ticks** (600 ms Sample) — die Gegner laufen weiter.
Maus-Pick: Klick auf die Kartenmitte wird von keinem Handler konsumiert; das Panel
schloss erst durch den 20-s-Timeout (`closedAfterMs: 19005`) **ohne** Build-Änderung.

### Probe-Gates `before` (Baseline)

```
picksApplied            false   (gewaehlt 0/1/2 → Build unveraendert)
noGrantBeforeChoice     false   (Grant laeuft im Ereignis, nicht nach der Wahl)
worldPausedWhileOpen    false   (17/37/37 Ticks bei offenem Panel)
mousePick               true*   (*Panel schloss, aber erst per 20-s-Timeout, ohne Grant)
keyboardPick            true*   (*dito: schliesst, ohne Grant)
```

### Abgeleiteter Vertrag dieser Lane

1. **Eine Angebots-SSOT**: die beim Öffnen gecachten Panel-`offers` sind die Wahl —
   der Grant wendet `offers[i]` an, kein zweiter RNG-Zug im Spielermodus.
2. Spielermodus: Welt steht, solange das Panel offen ist; Panel-Uhr (Timeout 20 s)
   läuft auf der Render-Uhr weiter (sonst friert der Timeout mit der Sim ein).
3. Maus/Touch wählt über `levelupCardIndexAt` (reine Geometrie, gleiche Konstanten
   wie das gerenderte Panel).
4. Bot/`combatMode !== "player"`: Sofort-Grant von Angebot 0 über den bisherigen
   `consumeLevelUp()`-Pfad — unverändert, bitgleich.
