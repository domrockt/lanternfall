# Lane m11-render3d-weapon-vfx-bind

Waffen-Schuss- und Evo-Signatur-FX im HD-2D-3D-Proto sichtbar machen (6 Waffen + 6
Evolutionen). Dateien (Disponent): `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`scripts/m11-render3d-weaponvfx-probe.mjs`, `tests/render3d-weapon-vfx.test.ts`,
diese Doku, `shots/m11-render3d-weapon-vfx-*`, `.lane-done`.

## Karten

| Karte | Titel | Status |
|---|---|---|
| #17703 | K1 Befund Ring/Bind-Exporte je Waffe | doing |
| #17704 | K2 weaponsVfx.ts Plan (12 Ids) | backlog |
| #17705 | K3 fx.ts konsumiert Waffen-Plan | backlog |
| #17706 | K4 TTL/Despawn + Determinismus | backlog |
| #17707 | K5 Probe + Test 12/12 + Sicht | backlog |

## K1 — Befund (Karte #17703)

Frage: Was exponieren `SimEventRing` (src/sim/events.ts) / `SimEventsBridge`
(src/render3d/simEventsBridge.ts) für Schüsse (Projektil-Spawn / Treffer je Waffen-Id)?

Befund (geprüft an Quelltext, Beleg-Zeilen):

1. **Der Ring trägt KEINE Waffen-Id.** `SimEvent` hat nur `kind/tick/index/x/y/aux`
   (events.ts:72–84); `pushHit(tick, index, x, y, damage)` (events.ts:178) legt `aux`
   = Schaden ab. Es gibt keinen Waffen-/Projektil-Typ und kein Projektil-Spawn-Ereignis
   (Arten: SPAWN/DEATH/HIT/CHEST/BOSS/LEVEL_UP, events.ts:53–66).
2. **Die 3D-Bind-Quelle produziert heute GAR KEINE HIT-Events.** `SimEventsBridge`
   (simEventsBridge.ts:116–157) emittiert nur SPAWN/DEATH per Delta-Detektor über die
   EnemySoA-Sicht. `pushHit` wird repo-weit nur von `src/scenes/Run.ts:351` (2D-Pfad)
   gerufen. `simSource.ts` (3D-Quelle) bindet Wellen + Bewegung, keinen Kampf.
3. **Konsequenz:** Per-Event Waffen-Farbton kann aus dem Ring nicht kommen. Die Bindung
   wird deshalb über die **bestehenden Exporte** der 2D-Signaturdaten gelöst — KEIN
   Zugriff auf `src/sim/**` (kein Bedarfsmeldungs-Antrag nötig, Vertrag bleibt unberührt):
   - `WEAPON_SHOT_SIGNATURES` (src/gfx/gen-fx.ts:2306): 6 Basis-Waffen mit Kern-Paletten-
     index (`core`) + Sprite-Größe (w/h) — ember 17, frost 5, flail 11, storm 7,
     thorn 31, lantern 20.
   - `EVOLUTION_SIGNATURES` (src/gfx/gen-fx.ts:868): 6 Evo-Signaturen mit
     `palette[0]` als Identitätston + `hitLifetime`/`deathLifetime` — phoenix 20,
     wrath_pendulum 21, eternal_winter 9, thorn_storm 30, thunder_seal 12, soul_beacon 11.
   - `gen-fx.ts` importiert Phaser nur als Typ (gen-fx.ts:8) → Import in render3d ist
     bundle-sicher (type-only, zur Laufzeit nur PAL + Daten).
4. **Anschlusspunkt für den Live-Pfad (Folge-Karte, NICHT diese Lane):** `main.ts`
   (fremder Claim) instanziiert später die Waffen-FX wie den `FxLayer`; bis die Sim
   Waffen-Events trägt, ist die Spawn-API von fx.ts plan-getrieben (`weaponVfxPlan(id)` +
   `spawnWeaponFx`), nicht ring-getrieben. Befund und Anschlusspunkt stehen im Dateikopf.

Kein Claim-Zugriff auf `src/sim/**`, `main.ts`, `billboards.ts`, `sprites.ts`, `hud.ts`,
`bosses.ts`, `simSource.ts`, `lights.ts`, `materials.ts`, `props.ts`.
