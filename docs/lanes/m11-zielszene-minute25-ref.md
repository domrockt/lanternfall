# Lane m11-zielszene-minute25-ref

**Ziel:** Die feste Ziel-Szene (Lane m11-zielszene-harness) um eine **Minute-25-Dichte-Variante**
erweitern — 300 Gegner, 6 Evo-Signaturen sichtbar, gegen das Referenzbild
`Wissen/zielbild/REF-minute25.png` (worst 25. Minute). Das ist die reproduzierbare
Messgrundlage für alle kommenden Lesbarkeits-Karten (Grafik-Todo P-Zeilen zu
Effekten/Evolutionen unter Last): jede spätere Karte misst gegen DIESELBE Szene.

**Board-Karten:** #20974 (K1 Szene), #20975 (K2 Probe), #20976 (K3 Test), #20977 (K4 Abschluss).
**Commits:** 367bb7e6 (K1), f0fd95fd (K3), e6d4af95 (K2), K4 (dieser Commit).

## K1 — Szenen-Modus „m25“ (src/render3d/zielszene.ts)

- Neuer Modus neben der Referenz-Szene: `?zielszene=m25` / `createZielszeneRenderer("m25")`.
- `ZIELSZENE_M25_ENEMY_COUNT = 300`, Radius-Regel wie die 15er-Szene (Kreis um den Helden +
  Seed-Jitter + Walkable-Nudge in 0,5-m-Schritten): Radius 4,0 m ± 1,5 m Jitter.
- Deterministisch aus `ZIELSZENE_SEED` abgeleitet: Gegner-RNG = `mulberry32(90211 ^ 0x4d25)`
  (`ZIELSZENE_M25_SEED_SALT`); Held/Vignette/Teich/Pilzgruppe werden 1:1 aus
  `buildZielszeneLayout()` übernommen (dieselbe Welt, keine Verschiebung).
- 6 Evo-Signaturen an FESTEN Positionen (Fächer rechts des Helden, Winkel −60…+60°,
  Radius 2,6/3,4 m): Ids aus dem BESTEHENDEN weaponsVfx-Vertrag abgeleitet
  (`WEAPON_VFX_IDS` gefiltert auf `evolution=true` → phoenix, wrath_pendulum,
  eternal_winter, thorn_storm, thunder_seal, soul_beacon). Konsumiert wird nur
  `weaponVfxPlan()` + `FxLayer.spawnWeaponFx()` — **fx.ts/weaponsVfx.ts NICHT editiert**
  (belegt durch m11-render3d-weapon-fx-zielbild). Persistenz: TTL-gegate Spawns —
  jede Signatur wird erst wieder gespawnt, wenn ihre EIGENE TTL (deathLifetime)
  abgelaufen ist; sie verlischt linear über die TTL und glüht beim Respawn wieder
  auf (Reviewer-Fix, siehe Ist-Befunde).
- **Rückwärts-Pflicht erfüllt:** bestehende Szene/Exporte bitgleich unangetastet —
  `buildZielszeneLayout()`/`createZielszeneSource()` unverändert, FX-Ebene nur im
  m25-Modus, `?zielszene=1` verhält sich exakt wie vorher
  (tests/render3d-zielszene.test.ts 12/12 grün, gepinnt).

## K2 — Probe (scripts/m11-zielszene-m25-probe.mjs)

- Headless-iGPU-Render (Muster m11-zielszene-probe.mjs, Route-Interception von main.ts —
  kein Edit am fremden Claim) in **1280×720 und 2560×1600**; PNG + JSON je Auflösung.
- JSON: `enemyRenderedCount` (Billboard mesh.count), Sichtbarkeits-Zähler je Evo-Signatur
  (Frustum-Test am Effekt-Zentrum, via `__lf3dz.evoVisibility`), Luma-Mittel
  (`computeZielszeneMetrics` — dieselbe Definition wie der gepinnte Test).
- **Kontaktbogen** gegen `Wissen/zielbild/REF-minute25.png` (REF | 1280×720 | 2560×1600).
- Renderer-Pflicht: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  kein SwiftShader (Beleg im JSON).
- Läufe run1 + run2 (vor Reviewer-Fix) und fix1 + fix2 (nach Fix): **rc=0, 0 JS-Fehler,
  300 gerendert, 6/6 Evo sichtbar**, Inventar + Evo-Sichtbarkeit über die Läufe bitgleich
  (Luma schwankt erwartbar ±0,5 durch uTime-Flackern in Echtzeit — Layout/Counter sind
  seed-fest). Baseline-Bezug: **fix2** (nach dem Reviewer-Fix).

## K3 — Gepinnter Test (tests/zielszene-m25.test.ts, 10/10 grün)

- 2 Läufe `buildZielszeneM25Layout()` bitgleich (Instanzzahl + Positionen).
- 300 Gegner, echte Atlas-Typen skeleton/bat/ghoul (ENEMY_LIST-defIndex), Radius-Korridor.
- 6 Evo-Ids aus dem weaponsVfx-SSOT, feste Positionen (Radius + Winkel gepinnt),
  FX_QUAD_CAPACITY ≥ 6.
- Rückwärts-Pflicht: `buildZielszeneLayout()` bitgleich + Basis (hero/vignette/pond/
  mushrooms) 1:1 identisch zur m25-Ableitung; Referenz-Source-Label-Vertrag unverändert.
- Full-Suite: **372 Dateien / 3913 Tests grün**, `npx tsc --noEmit` rc=0,
  `npm run build` rc=0 (einmal je Karte vor Commit).

## K4 — Baseline + Belege

- Baseline-JSON: `docs/lanes/m11-zielszene-minute25-ref-baseline.json` (Referenz für
  Folge-Karten Lesbarkeit unter Last).
- Belege (Mess-JSONs/PNGs, außerhalb des Repos):
  `~/games/.evidence/m11-zielszene-minute25-ref/` — `zielszene-m25-run{1,2}.json`,
  `-1280x720.png`, `-2560x1600.png`, `-kontaktbogen.png`.
- Abnahme-Shots (im Repo): `shots/abnahme/m11-zielszene-m25-{1280x720,2560x1600,kontaktbogen}.png`.

## Ist-Befunde (Baseline, fix2 — NICHT im Korridor, bewusst IST-Stand)

1. **Reviewer-Fix (TTL-gegate Spawn):** der erste Stand spawnte jede Evo-Signatur
   JEDE Frame — `spawnWeaponFx` belegt jeweils den NÄCHSTEN Quad-Slot (Cursor-Rotation),
   jede Signatur lag dadurch ~21× additiv im 128er-Slot-Puffer ⇒ künstliches White-out
   (~25 % Bildfläche), Luma 99,8. Nach Fix (Respawn erst nach eigener TTL): lineare
   Einzel-Glows, **Luma 74,4 (1280×720) / 73,2 (2560×1600) — jetzt im Zielbild-Korridor
   50–75**. Lehre für Folge-Karten: Overdraw-Stapelung auf Mobile-GPUs ist der dominante
   Hebel, nicht die Glow-Größe.
2. **Trennbarkeit der Evo-Signaturen:** die 6 Signaturen sind geometrisch sichtbar
   (6/6 Frustum-Treffer) und überlagern nach dem Fix nur noch gering — die pulsierende
   Einzel-Trennbarkeit (2D-`shape` bleibt planar) ist der Hebel der Lesbarkeits-Karten.
3. **Held-Figur** weiterhin nicht verdrahtet (nur Laterne/Licht — wie die Referenz-Szene;
   hero.ts fremd geclaimed).

## Grenzen / Offene Punkte

- Die Evo-Signaturen nutzen den bestehenden Quad-Glow-Pfad (radiale Billboard-Glows);
  die 2D-SignaturFORM (shape) steuert nur TTL-Rampe — Form-Darstellung ist Folge-Karte.
- Kein FPS-/Zeit-Claim: die Probe misst Darstellung (Counter/Luma), keine Echtzeit
  (dafür perf-Karten unter `flock /home/ai/games/.lf-perf.lock`).
