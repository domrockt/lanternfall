# Lane m11-render3d-powerups-bind — 6 Powerups in den HD-3D-Proto binden

Ziel: Die 6 Powerups (Dom-Zielkern „6 Waffen und 6 Powerups") sind im HD-3D-Proto
noch nicht gebunden. Diese Lane liefert Instanz-Layer + echte Bindung + Aufnahme-
Feedback + Probe/Tests.

## K1 — Befund: Was exponiert die echte Sim für Powerups? (#18384)

Untersucht: `src/sim/state.ts`, `src/sim/view.ts`, `src/sim/events.ts`,
`src/sim/systems-progression.ts`, `src/logic/levelup.ts`, `src/data/passives.ts`,
`src/render3d/simSource.ts`, `src/render3d/simEventsBridge.ts`,
`src/render3d/mockSim.ts`, `src/render3d/pickups.ts`, `src/render3d/hud.ts`.

### 1. SimBindSource/simEventsBridge exponieren KEINE Powerup-Zustände

- `SimBindSource` (src/render3d/simSource.ts) spiegelt: Spieler-Bot, Gegner-SoA,
  Boss-Mirror. **Kein** Build-/Passive-/Powerup-Feld, kein XP/Level.
- `SimEventRing` (src/sim/events.ts) kennt 6 Ereignisse: SPAWN/DEATH/HIT/CHEST/
  BOSS/**LEVEL_UP** (aux = neues Level). Ein LEVEL_UP-Event existiert also als
  Vertrag — aber die Bind-Quelle **emittiert es nie** (kein Kampf, kein XP,
  der Bot läuft nur). `simEventsBridge.ts` enthält kein Powerup-Wort.
- `SimView` (src/sim/view.ts) exponiert nur den Gegner-Kern + Anker/Tick/Alpha.

### 2. Sind Powerups im ?sim=bind-Lauf aktiv? — NEIN

Die Bind-Welt sammelt keine XP und macht keine Level-Ups → es kann niemals ein
Powerup angeboten/angerufen werden. Das HUD (hud.ts) zeigt nur Demo-Daten
(`demoHudCoreState`, passives-Platzhalter). Powerups sind im Proto heute
inhaltsleer — genau die Lücke, die diese Lane schließt.

### 3. Die echte Powerup-Quelle ist die Progressions-API (Sim-Export)

| Export (src/sim/systems-progression.ts) | Bedeutung |
|---|---|
| `ProgressionBuild` | 6+6-Slots-Build (`weapons`/`passives` als `OwnedItem[]`) |
| `addPowerupSlot(passives, id, level?)` | op-für-op zu v1 `LevelUpSystem.addPassive`: unbekannte Id wirft, Level 1..maxLevel geclampt, stiller No-op bei vollem 6er-Satz |
| `applyOfferToBuild(build, offer)` | Dispatch kind "weapon"/"passive" (wie `LevelUpSystem.applyOffer`) |
| `generateOffers(build, rng)` (src/logic/levelup.ts, gleiche Semantik auch in systems-progression) | echte Level-Up-Angebote (6 Powerups + Waffen, maxed nie angeboten) |
| `MAX_PASSIVE_SLOTS = 6` | Slot-Deckel |

Die 6 Powerups: `PASSIVES` in src/data/passives.ts — `boots` (Windstiefel,
iconColor 6), `tome` (Arkanes Buch, 5), `heart` (Eisenherz, 25), `charm`
(Magnetamulett, 20), `whetstone` (Wetzstein, 8), `hourglass` (Sanduhr,
iconColor siehe passives.ts) — je maxLevel 5, `iconColor` = Palette-Index
(v1-UI-Farbton, dieselbe Quelle wie die HUD-Icons).

### 4. Bindungsform der Lane (Mirror-Muster wie pickups.ts K1)

Powerups sind **Build-Zustand ohne Weltposition** (v1: HUD-Icons). Die Ebene
besitzt daher eine eigene `ProgressionBuild`-Instanz und spielt damit DEN
echten Progressions-Kern (keine duplizierte Semantik, kein Claim-Zugriff auf
`src/sim/**` nötig) — wie `PickupsLayer` seine eigene `GemDirectorSoA` besitzt:

```
PowerupLayer (src/render3d/powerups.ts, NEU, eigene Dateien)
  ├─ eigener ProgressionBuild ← addPowerupSlot / applyOfferToBuild (echte API)
  ├─ grantPowerup(id, level)  / applyOffer(offer)  ← Konsum der echten Funktion
  ├─ Welt-Sicht: je GESPEICHERTEM Powerup ein Billboard im Ring um den Spieler
  │   (6 unterscheidbare Silhouetten/Farben, Pixel-gebändert wie Pickups-Atlas)
  └─ Mirror → InstancedMesh (Meter), mesh.count = aktiv, PARK-Slots
```

- 6/6-Typen-Sichtbarkeit im Probe: die Ebene startet mit allen 6 Powerups
  Stufe 1 im Build (echtes `addPowerupSlot` je Typ — kumulativ ⇒ Levels
  ablesbar), Probe fährt sie einzeln.
- `generateOffers` + SeededRng im Probe: echtes Angebotsspiel (applyOfferToBuild)
  als zweiter Belegpfad, dass die Bindung über die echte API läuft.
- LEVEL_UP-Event: konsumierbar, aber ohne Producer im Bind-Lauf — dokumentiert
  als offener Punkt (kein aux für Waffen-Id am Ring, wie weapon-vfx K1).

### Offene Punkte (Bedarf, nicht blockierend)

- Sobald XP/Kampf an den Bind-Pfad geht, sollte SimBindSource LEVEL_UP
  emittieren; die Ebene könnte ihre Grants dann Ereignis-getrieben ziehen
  (heute: Probe/Entry ruft die echten Grants).
- Evo-Hint/Darstellung im HUD (hud.ts, fremder Claim) bleibt unberührt.
