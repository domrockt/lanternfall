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

## K2 — Instanz-Layer (#18385)

`src/render3d/powerups.ts` (NEU): ein InstancedMesh (1 Draw Call, Kapazität
6 Slots), prozeduraler Atlas 1 Reihe × 6 Zellen à 32² (Nearest, nur
Palette-Farben): boots (Stiefelpaar), tome (Buch mit Runenband), heart
(Eisenherz mit Knochen-Rand — bewusst OHNE Glow-Ring, damit es nicht mit dem
Lanternen-Herz-Pickup verwechselt wird), charm (Amulett mit Kette/Öse),
whetstone (schräge Platte + Funke), hourglass (Sanduhr mit Sandkern).
Orbit: Radius 1.1 m um den Spieler, Slot-Reihenfolge = Build-Reihenfolge,
Bob 8 Frames à 8 fps (Pickups-Muster), PARK-Slots, `mesh.count` = aktiv.

## K3 — Bindung an die echte Quelle (#18386)

Die Ebene besitzt einen eigenen `ProgressionBuild` und ändert ihn NUR über
die echten Progressions-Exporte: `grantPowerup(id, level)` konsumiert
`addPowerupSlot` (unbekannte Id wirft die API-Meldung, Level-Clamp
1..maxLevel, stiller No-op bei vollem 6er-Satz für NEUE Powerups; Erhöhen
eines gehaltenen Powerups geht), `applyOffer(offer)` konsumiert
`applyOfferToBuild` (nur passive Angebote = Grant; Waffenangebote ändern nur
den Build). Telemetrie `grantsTotal`. Fremde Dateien (simSource.ts,
pickups.ts, main.ts, fx.ts) NICHT angerührt. Tests: 14
(tests/render3d-powerups.test.ts — API-Verträge, Orbit-Geometrie, Park-Slots,
6/6-Zellen-Unterscheidbarkeit).

## K4 — Aufnahme-Feedback (#18387)

Aufnahme spawnt einen Expanding-Ring (Atlas-Zelle 6, candleWhite, emissive)
am Aufnahmeort im EIGENEN Layer: wächst 0.25 → ~0.9 m über 0.4 s, Verlöschen
quantisiert über 3 Toon-Stufen (`instAlpha`, kein fraktales Alpha —
Pixel-Disziplin), Pop-Puffer Kapazität 8 (ältester wird verschoben),
`stepSim(dt)` deterministisch ohne RNG, keine Allokation im Hot Path.

## K5 — Probe + Shots + Befunde (#18388)

`scripts/m11-render3d-powerups-probe.mjs` (eigener rolldown-Entry, Chrome
headless, iGPU): Grants über die echte API, Solo-Shot je Typ (6/6), Gruppen-
Orbit, Pop-Momente. Tore (probe.json, alle PASS): 0 JS-Fehler, gültiger
Renderer (`Mesa Intel(R) Graphics (RPL-S)` — kein SwiftShader), je Typ 1
Instanz mit korrekter Atlas-Zelle, Orbit 6 Instanzen/6 Zellen/0 Pops, Pop
sichtbar + läuft ab, ≤ 3 Draw-Calls (Layer = 1 Draw Call, 2 im Solo).

Belege: `~/games/.evidence/m11-render3d-powerups-bind/` (probe.json + PNGs),
Abnahme-Bilder auch in `shots/abnahme/powerups-probe-*.png` (9 Stück).

### Befunde beim Probe (dokumentiert, nicht verschwiegen)

1. **Toon-Helligkeit:** `pow(c.rgb, 2.2)` kollabiert die dunkle Fog-Familie
   (blueGrey/fogBlue, die iconColor von boots/tome) zu Near-Black — die
   Billboards waren vor dem Nachthimmel unsichtbar. Fix: je Typ die
   nächsthellere Palette-Rampe (boots paleMist/candleWhite/fog, tome bone/
   boneLight/nightSlate, whetstone marshLight/paleMist/mossDark) + Toon-Basis
   0.8 statt 0.55 (kleine Sammel-Objekte, Beleg diag-Pixel-Messung). Die
   Silhouetten tragen die Unterscheidung; `iconColor` bleibt SSOT des
   HUD-Icons (fremder Claim, unverändert). art-director-Prüfung folgt.
2. **Terrain-Höhe:** `heightNearest` liefert am Spawn ~1.5 m — die Billboards
   hängen korrekt über dem Terrain; ein höhenblinder Probe-Kamera-Blick
   filmt sie vorbei. Probe filmt jetzt höhenbewusst (heightNearest-Import).
3. **Port-Kollision:** der Probe-Port-Bereich 5900–6100 kollidiert mit
   Parallel-Lanes (m11-render3d-atlas-humanoid-classes) → Port 7400+
   gewählt. Probe-Iterationen über dem 2er-Soll: 4 Root-cause-Fixes
   (Port, Pop-Timing, Pop-Reset, Kamerahöhe) + 1 Farb-Fix — jeder mit
   Beleg, kein Werte-Tuning-Loop.

### Burst-FPS

Keine FPS-Messung nötig/freiwillig verzichtet (Mess-Sperre unberührt): die
Ebene fügt GENAU 1 Draw Call hinzu (InstancedMesh, ≤ 14 Instanzen, ein
128-px-Atlas) — draw-Calls-Tor im Probe: ≤ 3 total. Kein allokiertes Objekt
im Frame-Pfad (Scratch-Matrizen, in-place aData).

### Offene Punkte

- Grants sind probe-/entry-getrieben (Bind-Lauf hat kein XP); Anbindung an
  LEVEL_UP-Ereignisse folgt, wenn SimBindSource sie emittiert (K1).
- Pop-Ring ist ein Billboard (+z) — beim seitlichen Vorbeilauf dünner
  sichtbar; ggf. später Boden-Ribbon (eigene Karte, kein Blocker).

### art-director Runde 1 — FAIL (Note 2,5) → Fixes

Befunde: (1) Solo-Framing zielte auf festen Winkel 0, während die Orbit-Zeit
die Billboards weiterdreht → whetstone/hourglass-Solos nicht lieferbar;
(2) heller Spieler-Marker-Monolith dominierte jeden Shot und verdeckte den
Pop; (3) charm/hourglass teilten die Amber-Rampe; (4) boots/whetstone
Silhouetten zu klumpig. Fixes (commit nach diesem Absatz): Solo-Kamera zielt
auf die reale Billboard-Matrix-Position (`aimAtInstance`), Marker klein +
dunkel (0x1e2a3a, 0.14×0.34), hourglass → helle Glasfolie (glow/
lanternWhite) mit karmesinem Sand + nightSlate-Rahmen, boots mit
Schaftrand/Sohle/Trennlücke (ink), whetstone als Stein-auf-Ständer mit Griff.
Probe erneut PASS (alle Tore), 14/14 Tests.

### art-director Runde 2 — PASS (Gesamt ≈ 4,0)

K1 6/6 solo sichtbar+unterscheidbar: 4 · K2 Orbit-Gruppe: 4 · K3 Palette/
Grid/Toon: 4 · K4 Lesbarkeit klein auf dunklem Grund: 4 · K5 Aufnahme-Pop: 4.
Alle Runde-1-FAIL-Punkte nachweislich behoben, Freigabe erteilt. Optional,
nicht blockierend: pop-mid-Framing (Sprite oben angeschnitten — Probe-Beleg,
im Spiel unkritisch), whetstone langfristig 1–2 px mehr Kontrast Stein/Ständer.

## Lane-Bilanz

- 5 Karten (#18384–#18388), 7 Commits (0fdf0973, d12c0039, ac1d2bd8, 227d6ac4,
  ad307297, da9aba41 + .lane-done), je Karte ein Commit.
- Tests: 14 eigene (tests/render3d-powerups.test.ts), Build grün; 2 fremde
  Flakes unter Parallel-Last (separation-crowd Timing, elite-rim Heap-Toleranz)
  solo je grün — keine Berührung meinerseits.
- Zielkern-Beitrag: 6/6 Powerups im HD-3D-Proto gebunden (Dom-Zielkern
  „6 Waffen und 6 Powerups") — größte offene Bindungs-Lücke geschlossen.
