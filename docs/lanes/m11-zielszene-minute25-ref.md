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
  (belegt durch m11-render3d-weapon-fx-zielbild). Persistenz: die 6 Signaturen werden
  JEDE Frame neu gespawnt (age-Reset vor `fx.update()` ⇒ konstanter Glow, frozen Szene).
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
- Läufe run1 + run2: **rc=0, 0 JS-Fehler, 300 gerendert, 6/6 Evo sichtbar**,
  Inventar + Evo-Sichtbarkeit über die Läufe bitgleich (Luma schwankt erwartbar
  99,70 ↔ 99,82 durch uTime-Flackern in Echtzeit — Layout/Counter sind seed-fest).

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

## Ist-Befunde (Baseline, NICHT im Korridor — bewusst IST-Stand)

1. **Evo-Glow-Überlagerung:** die 6 additiven Glow-Quads (3–4 m Kantenlänge aus
   `WEAPON_VFX_EVO_SIZE_PX`) bei Radius 2,6–3,4 m überlagern zu einem gemeinsamen
   White-out links des Helden (~25 % Bildfläche) — die einzelnen Signaturen sind
   geometrisch sichtbar (6/6 Frustum-Treffer), aber visuell nicht trennbar. Genau
   hier setzen die Lesbarkeits-Karten an (Hebel: FX-Größen/Staffelung/Trennbarkeit).
2. **Held-Figur** weiterhin nicht verdrahtet (nur Laterne/Licht — wie die Referenz-Szene;
   hero.ts fremd geclaimed).
3. **Luma-Mittel** 99,8 (1280×720) / 101,8 (2560×1600) — deutlich über dem
   Zielbild-Korridor 50–75 der 15er-Szene, Hauptanteil Evo-Glow-White-out.

## Grenzen / Offene Punkte

- Die Evo-Signaturen nutzen den bestehenden Quad-Glow-Pfad (radiale Billboard-Glows);
  die 2D-SignaturFORM (shape) steuert nur TTL-Rampe — Form-Darstellung ist Folge-Karte.
- Kein FPS-/Zeit-Claim: die Probe misst Darstellung (Counter/Luma), keine Echtzeit
  (dafür perf-Karten unter `flock /home/ai/games/.lf-perf.lock`).
