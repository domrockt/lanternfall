# Lane m11-render3d-weapon-vfx-bind

Waffen-Schuss- und Evo-Signatur-FX im HD-2D-3D-Proto sichtbar machen (6 Waffen + 6
Evolutionen). Dateien (Disponent): `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`scripts/m11-render3d-weaponvfx-probe.mjs`, `tests/render3d-weapon-vfx.test.ts`,
diese Doku, `shots/m11-render3d-weapon-vfx-*`, `.lane-done`.

## Karten

| Karte | Titel | Status |
|---|---|---|
| #17703 | K1 Befund Ring/Bind-Exporte je Waffe | done |
| #17704 | K2 weaponsVfx.ts Plan (12 Ids) | review |
| #17705 | K3 fx.ts konsumiert Waffen-Plan | review |
| #17706 | K4 TTL/Despawn + Determinismus | review |
| #17707 | K5 Probe + Test 12/12 + Sicht | doing |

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

## K2 — weaponsVfx.ts (Karte #17704, Commit 334474eb)

`src/render3d/weaponsVfx.ts` (NEU): Plan-Tabelle für alle 12 Ids, abgeleitet aus den
2D-Signatur-Daten (SSOT, kein Klon):

- Basis-Waffen (`WEAPON_SHOT_SIGNATURES`): Farbton = `core` (ember 17 emberOrange,
  frost 5, flail 11 boneLight, storm 7, thorn 31 marshLight, lantern 20 amber);
  Größe = `pxToM(24 + max(w,h))` (ember ≈ 0,97 m … flail ≈ 1,09 m); TTL = Vertragswert
  0,14 s (2D-Daten tragen keine Projektil-Laufzeit); Intensität 0,7; Höhe 0,9 m.
- Evolutionen (`EVOLUTION_SIGNATURES`): Farbton = `palette[0]` (wie `lodSignatureView`);
  TTL = `deathLifetime` (das Nachglühen IST die Signatur); Größe = gebackene
  Zielgröße via `pxToM` (phoenix/eternal_winter/thorn_storm 128 px = 4 m,
  wrath_pendulum/thunder_seal/soul_beacon 96 px = 3 m — Treukonversion 32 Texel/m);
  Intensität 0,75; Höhe 0,7 m; `shape` aus den 2D-Daten.
- Near-White-Hebel: effektiver Max-Kanal = Kernfarbe × Intensität ≤ 0,76 (getestet),
  nie > 1.0; `gen-fx.ts` importiert Phaser nur typweise → bundle-sicher.
- art-director Runde 1 (Trennbarkeit): frost mischt 50 % boneLight (11) in den
  Kern — `WEAPON_VFX_CORE_MIX` (K5, dokumentiert; alle anderen Ids reiner SSOT-Kern).

## K3 — fx.ts konsumiert den Plan (Karte #17705, Commit 38dd5206)

`FxLayer.spawnWeaponFx(plan, x, z, seedSalt)` — ERWEITERUNG, kein Umbau:

- schreibt über den BESTEHENEN writeQuad-Pfad in die Billboard-Gruppe (eine
  Attribut-Gruppe, ein Draw-Call; Budget §10 bleibt),
- Signatur-Kinds (`WEAPON_FX_KIND.signature` = 101) verlöschen linear über
  `deathLifetime`, Shots nutzen die Blitz-Rampe (1 − age01²),
- allokationsfrei: Scratch-Triple statt `[r,g,b]` je Spawn, Slot-Objekte aus dem
  Konstruktor, Flacker-Phase aus `seedSalt` über die goldene-Schnitt-Formel,
- Ring bleibt unberührt (plan-getrieben, K1-Befund: der Ring trägt keine Waffen-Id;
  Anschluss an den Live-Pfad über `main.ts` = Folge-Karte des main.ts-Owners).

## K4 — TTL/Despawn + Determinismus (Karte #17706, Commit e6a339bc)

- 0 Leichen-Quads: nach `plan.ttl + eps` ist für alle 12 Ids kein Slot aktiv;
  Pool-Identität bleibt (FX_QUAD_CAPACITY, Slot-Objekte werden nie neu angelegt).
- Determinismus: fixer SeedSalt-Muster → bitgleiche Instanz-Arrays (pos/col/meta)
  und bitgleiche Slot-Stände über zwei Läufe.

## K5 — Probe + Test + Sicht (Karte #17707)

**Test** `tests/render3d-weapon-vfx.test.ts`: 11 Tests grün — 12/12 Ids erzeugen
Quads mit Plan-Farbe/-Größe/-TTL/-Höhe, Near-White-Vertrag (≤ 0,76), Ring unberührt,
0 Leichen, bitgleicher Determinismus, Struktur-Guards (fx.ts erweitert, nicht umgebaut;
weaponsVfx importiert nie phaser/three). Full-Suite: 3223/3224 bestanden — der eine
Fehler (`tests/sim-parity-guard.test.ts`, ENOENT-Race im 30-s-Subprocess-Lauf) ist
flaky und lane-fremd: Rerun isoliert = grün, meine Änderungen berühren nur
`src/render3d/fx.ts` + `weaponsVfx.ts`. Build (`npm run build`) grün.

**Probe** `scripts/m11-render3d-weaponvfx-probe.mjs` (Muster fx-probe; Mess-Logik-Iterationen:
Steady-JS-Fenster mit 8 Warmup-Frames nach den Screenshot-Pausen — GC-Ausreißer sind
nicht Layer-Kosten; Inhalts-Iterationen nach art-director Runde 1: Signatur-Shot bei
~0,2 s, GL-Dither deaktiviert):
Szenario = 12 Waffen-Schuss-Quads (6 Basis-Waffen × 2 Punkte) + Evo-Signatur phoenix.
Belege: `~/games/.evidence/m11-render3d-weapon-vfx-bind/weaponvfx-probe.json`,
`weaponvfx-salve.png`, `weaponvfx-signature.png`. Alle Tore PASS:

| Tor | Wert | Grenz |
|---|---|---|
| Draw-Calls-Delta (peak − before) | 1 | ≤ 2 |
| Dreiecke-Delta im Peak | 26 (13 Quads × 2) | ≤ 26 |
| fx-JS max (Steady, 120 Frames) | 0,10 ms | ≤ 0,5 ms |
| Frame-JS max (Steady) | 0,30 ms | ≤ 5 ms |
| Near-White-Anteil Peak-Frame | 0 px / 921600 = 0,000 % | ≤ 4,16 % |
| WebGL-Renderer | Mesa Intel(R) Graphics (RPL-S) | kein SwiftShader |

Abnahme-Shots in git: `shots/abnahme/m11-render3d-weapon-vfx-salve.png`,
`shots/abnahme/m11-render3d-weapon-vfx-signature.png`.

**art-director-Sicht** (2 Runden):

- Runde 1: **FAIL (Ø 3,8)** — (1) frost (paleMist) und storm (fog) beide entsättigt
  blaugrau, nicht trennbar; (2) Schachbrett-Dither im hellen Glow-Kern; (3)
  Phoenix-Fade linear, Kern verliert zu früh an Helligkeit. Positiv: Near-White 0 px,
  TTL-Trennung, weicher Falloff.
- Nachbesserung: frost mischt 50 % boneLight in den Kern (`WEAPON_VFX_CORE_MIX`),
  Dither-Ursache = GL-Dither-State des ANGLE-Kontexts → im Probe-Kontext
  `gl.disable(gl.DITHER)` (kontextweiter State; Hinweis für den main.ts-Owner),
  Signatur-Rampe `sqrt(1 − age01)`.
- Runde 2: **PASS (Ø 4,0)** — Noten 4/4/4/4/4. Alle drei FAIL-Punkte nachweislich
  behoben (frost/storm im Bild trennbar, Dither unter Wahrnehmungsschwelle,
  Phoenix-Kern hält amber). Zwei nicht-blockierende Beobachtungspunkte:
  ① frost (≈ 0xB4BFBA) rückt durch den Core-Mix näher an flail (boneLight) — im
  Spielkontext mit 2D-SSOT-Kernen trennbar halten; ② `gl.disable(gl.DITHER)` muss
  der main.ts-Owner für den echten Renderkontext übernehmen (eine Zeile), sonst
  kehrt das Artefakt im Spiel zurück — **steht in den Grenzen/offen Punkten und in
  der Board-Notiz zu #17707 als Übergabe an die main.ts-Folge-Karte.**

## Grenzen / offene Punkte

- Der Live-Pfad (echte Schüsse im Spiel) braucht den Anschluss in `main.ts`
  (fremder Claim): `new FxLayer(...)` existiert dort noch nicht; die Spawn-API ist
  plan-getrieben (`weaponVfxPlan(id)` + `fx.spawnWeaponFx(...)`), bis die Sim
  waffen-bezogene Events trägt (K1-Befund).
- **GL-Dither:** das Schachbrett in sanften additiven Gradienten kommt vom
  kontextweiten GL-Dither-State (ANGLE, 8-bit-Target). Der Probe deaktiviert es
  (`gl.disable(gl.DITHER)`); der main.ts-Owner sollte dasselbe im Live-Renderer
  tun (eine Zeile, Folge-Karte).
- Form der Evo-Signaturen ist im 3D-Glow planar (Farbe/Größe/Dauer) — keine Sprite-
  Frames wie in 2D; `shape` ist als Plan-Attribut erhalten (Tests/Probe).
- `tests/sim-parity-guard.test.ts` ist flaky (Subprocess-Race, lane-fremd).
