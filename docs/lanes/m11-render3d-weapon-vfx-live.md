# Lane m11-render3d-weapon-vfx-live

Ziel (Brief): die gemalten Waffen-/Evolutions-Effekt-Sprites im ECHTEN
Game-Entry (`dist/render3d/index.html?sim=bind`, `src/render3d/main.ts`)
live machen. Vorher waren `spawnWeaponFx(`/`weaponVfxPlan(` nur in
`src/render3d/zielszene.ts` verdrahtet — main.ts instanziierte die FxLayer,
rief aber nie `spawnWeaponFx` (0 Treffer).

Dateien (Disponent): `src/render3d/main.ts`,
`tests/render3d-weapon-vfx-live.test.ts`,
`scripts/m11-weapon-vfx-live-probe.mjs`, diese Doku,
`shots/abnahme/m11-weapon-vfx-live-*.png`.
Tabu (nur lesen): `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`src/render3d/zielszene.ts`, `src/sim/**`, `src/render3d/simSource.ts`.

## Karten

| Karte | Titel | Status |
|---|---|---|
| #30036 | K1 Verify/Anschlussplan Waffenfeuer im echten Entry | doing |
| #30037 | K2 Fix in main.ts (spawnWeaponFx am Waffen-Pfad) | doing |
| #30038 | K3 Test-Pin Live-Waffen-VFX | backlog |
| #30039 | K4 Beleg + nachher2 + AD-Abnahme | backlog |

## K1 — Befund: welcher Pfad liefert Waffenfeuer? (Karte #30036)

Geprüft am Quelltext (main.ts, simEventsBridge.ts, simSource.ts,
src/sim/events.ts, src/sim/view.ts):

| Frage | Befund | Quelle |
|---|---|---|
| Ruft main.ts `spawnWeaponFx`/`weaponVfxPlan`? | NEIN (0 Treffer) | grep main.ts (Brief, main 264ea9b1) |
| Trägt der SimEventRing eine Waffen-Id? | NEIN — `SimEvent` = kind/tick/index/x/y/aux | src/sim/events.ts:72–84 |
| Emittiert die 3D-Brücke HIT? | NEIN — nur SPAWN/DEATH (Delta-Detektor) | simEventsBridge.ts:116–157 |
| Wo entsteht Waffenfeuer? | `spawnProjectile(w, angle, …)` im privaten Projektilsatz, `weaponId` = Basis-Waffe | simSource.ts:1135–1165 |
| Ist Waffenfeuer im Entry standardmäßig aktiv? | NEIN — `bindCombatEnabled=false`, `enableBindCombat()` ist Opt-in | simSource.ts:106–111 |
| Öffentliche Hooks je Waffe/Evo? | keine Schuss-Hooks; nur `evolutionsAccepted`/Chest-Events | simSource.ts:520–522, 555–561 |

**Ist-Messung (ableitbar, wie im Brief erlaubt):** `?sim=bind` ohne Combat
feuert keine Waffe → Projektilsatz leer, FxLayer ohne Waffen-Quads,
`spawnWeaponFx`-Aufrufe = 0. Zusätzlich bestätigt durch den K1-Hinweis der
Probe `m11-fx-strichel-probe.mjs` („der ECHTE Spiel-Entry spawnt KEINE
Waffen-Shots“). Konsequenz: Es gibt keinen Waffen-Event; die einzige
beobachtbare Feuer-Quelle ist der Projektilsatz der Bind-Quelle
(Delta-Detektor, Muster SimEventsBridge) + der Combat-Opt-in.

## K2 — Fix in main.ts (Karte #30037)

1. **Combat-Opt-in im Boot:** `if (simBind) enableBindCombat();` vor
   `createSimBindSource()` — ohne Combat feuert keine Waffe, dann gäbe es
   kein echtes Waffenfeuer (K1). Kein src-Edit an simSource (Export nur
   aufgerufen). Mock-Pfad unverändert.
2. **`WeaponShotTracker`** (exportiert, pure): Delta-Detektor über den
   Projektilsatz — ein Slot, der inaktiv→aktiv wechselt, ist ein neuer Schuss
   (Projektile leben ~2 s, kein Slot-Reuse je Frame). Erster Sample =
   Baseline (kein Burst beim Bind). Allokationsfrei (prev-Uint8Array,
   vorallokierte out-Objekte).
3. **Frame-Verdrahtung:** `feedLiveWeaponVfx()` VOR `fx.update(dt, camera)`;
   je neuem Schuss `fx.spawnWeaponFx(weaponVfxPlan(weaponId), pxToM(x),
   pxToM(y), slot + 1)` (Muster zielszene.ts:648–650; Seed-Salt
   deterministisch aus dem Projektilslot). `FX_MULTI_QUAD` bleibt der
   Vertrag von fx.ts (nicht dupliziert).
4. **Flag:** `?fx=0` → 0 Spawns (`FX_WEAPON_ENABLED`). Default an.
5. **Beleg-Hook:** `__lf3d.weaponVfx.{enabled,spawns,skipped,projectiles,
   resetCounters}` für die Probe.

Der Zugriff auf den Projektilsatz ist NUR LESEND über eine strukturelle
Teilmenge (`WeaponProjectileView`); fehlt der Pool (Mock), bleibt der Pfad
aus. Begründung: der Sim-Vertrag exponiert kein Waffen-Event, ein Edit an
simSource.ts/SIM ist laut Brief tabu.

## K3 — Test-Pin (Karte #30038)

`tests/render3d-weapon-vfx-live.test.ts`: Delta-Detektor (Baseline/neu/
Reaktivierung/ohne Events), Determinismus zweier Läufe, echter
Combat-Sim-Pfad ≥ 1 Schuss, Verkabelungs-Wächter (main.ts-Quelltext inkl.
`?fx=0` und Combat-Opt-in).

## K4 — Beleg (Karte #30039)

Offen: Probe `scripts/m11-weapon-vfx-live-probe.mjs` (echter Entry) +
`m11-fx-strichel-probe.mjs --tag nachher2`, Shots 960/1280,
art-director-Sichtung, Mess-Tabelle hier.

## Offene Punkte

- Evolutions-Signaturen (persistente Evo-Sprites) sind weiterhin nur in der
  Zielszene (m25) sichtbar; der Live-Pfad zeigt die **Schuss**-Signaturen
  aus echten Projektilen (Projektil trägt die Basis-Waffen-Id, nicht die
  Evo-Id). Evo-live wäre eine Folge-Karte (Projektil um Evo-Id erweitern →
  simSource-Claim nötig).
