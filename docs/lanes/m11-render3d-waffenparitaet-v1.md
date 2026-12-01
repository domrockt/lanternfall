# Lane m11-render3d-waffenparitaet-v1 — GAME.md-Parität für alle 6 Waffen (3D-Bind-Pfad)

Auftrag (Claude 2026-12-01T17:1xZ, Frage an Dom: (B)): Jede der 6 Waffen verhält sich im
Default-Build (`?sim=bind`, Spielermodus) wie ihre v1-Definition in `src/data/weapons.ts` +
`CombatSystem` (v1). Keine neuen Zahlen; Abweichungen nur, wo der 3D-Pfad sie technisch braucht,
und dann hier begründet.

Sichtfeld-/Spawn-Bindung, Eingabe, HUD: **fremde Lanes**. Diese Lane ändert nur
`src/render3d/simSource.ts`, `src/render3d/weaponsVfx.ts` (eigene Claims), den Test
`tests/render3d-waffenparitaet-v1.test.ts` und die Probe `scripts/m11-waffenparitaet-probe.mjs`.

---

## K0 VERIFY-FIRST (Ist-Stand + festgeschriebene Gates)

**Werkzeug:** `scripts/m11-waffenparitaet-probe.mjs --tag vorher|nachher`
(3 Seeds 101/202/404, 2:00, Sichtfeld 640×360 und 1280×720, Modus `player`; zusätzlich ein
Abdeckungslauf mit allen 6 Waffen auf L4 über 60 s, damit auch thorn/storm je Waffe gemessen
werden — im realistischen Level-up-Build fehlen sie je nach Seed).
Vorher-JSON: `~/games/.evidence/m11-render3d-waffenparitaet-v1/vorher.json`.

Messung je Waffe (ohne Eingriff in den Spielcode, nur Beobachtung):
- `projectiles`/`homingProjectiles` an `spawnProjectile` gewrappt (Homing = Projektil startet mit Ziel-Anker),
- `directHits`/`directKills` an `hitEnemyDirect` gewrappt (Nahbereich/Puls),
- Treffer-Distanz ab Spieler (Mittel/Max) aus `emitHit` → belegt Nahbereich vs. Flugbahn,
- Kills = uid verschwindet ohne `removeAt` (Recycling zählt nicht), Zuordnung über den letzten
  gemeldeten Treffer; ohne Treffer „unknown" (Ein-Schuss-Kills ohne HIT-Meldung).

### Befund: der Briefing-Anlass (70,6 % Offscreen) ist am Startbuild bereits behoben

Die Lane `m11-render3d-entry-sicht-dichte` (Merge `73dcbb9d`, in main) hat flail/frost/storm/lantern
im Spielermodus schon auf Direkt-Treffer umgestellt. Der Default-Startbuild (Kael/flail + Level-ups)
misst deshalb **0,0 % Kills außerhalb des Bildes** und **3,33 Gegner im Bild bei 1:00** (Soll 3) —
nicht mehr die 70,6 % aus dem Anlass.

### Befund: der Paritätsfehler steckt in den Waffen, die erst später im Build landen

Abdeckungslauf (alle 6 Waffen L4, 60 s, 640×360, 3 Seeds): **68,2 % der Kills außerhalb des Bildes**,
**0 Gegner im Bild bei 1:00**. Ursache ist messbar je Waffe:

| Waffe | Pfad im Bind-Default (Ist) | Beleg (3 Seeds, 640×360) | v1-SSOT (`weapons.ts` + `CombatSystem`) | Lücke |
|---|---|---|---|---|
| flail | Direkt, Halbebene um den Spieler | 0 Projektile, 40 Direkttreffer, Distanz Ø 65,5 / max 67,5 px | Sektor ±`halfArc = π/2.2` (~82°) in Blickrichtung, `radius` 56–94, Knockback | **Sektor ist 180° statt ±82°** |
| frost | Direkt, Kreis um den Spieler | 0 Projektile, 28 Direkttreffer, max 48,9 px | Kreis `radius`+Gegnerradius, `slow`, `slowTimer 1,4 s`, `freeze` | slowTimer 1,0 s statt 1,4 s (Freeze-Dauer ohne Dauer-Mods) |
| thorn | **Homing-Projektil** | 80 Projektile, **80 mit Homing**, Trefferdistanz Ø 288,8 px | Fächer 0,85 rad in Blickrichtung, kein Homing, `speed`/`pierce`/`life 1,2 s` | **komplett falsch (Briefing-Kern)** |
| storm | Direkt, `count` nächste Gegner, Reichweite = halbe Bilddiagonale | 0 Projektile, 70 Direkttreffer, Distanz Ø 339,5 px | Box `|dx|<290 & |dy|<190`, **Zufallsziel**, ab L4 Kettenblitz (Sprung 110 px, 0,75× Schaden) | **kein Kettenblitz, falsche Zielbox/-wahl** |
| lantern | Direkt, einmaliger Radius-Puls | 33 Direkttreffer, max 47,9 px | kreisende Lichter: Orbit-Radius/Dauer aus SSOT, Treffer `e.radius+9`, Gegner-Cooldown 0,3 s | **kein Orbit** |
| ember | Homing-Projektil | 81 Projektile, 81 Homing, Distanz Ø 197 / max 357,6 px | Homing, Zielwahl im sichtbaren Bereich | Zielwahl ohne **+10 % Rand** |

### Gates (VOR dem Fix in der Probe festgeschrieben, im Nachher-Lauf unverändert)

| Gate | Soll | Referenz | Ist (K0) |
|---|---|---|---|
| G1 Kills außerhalb des Bildes | ≤ 30 % | 70,6 % (Lane entry-spielerkampf K4/K5a) | **0,0 %** PASS |
| G2 Gegner im Bild bei 1:00 | ≥ 3 (Mittel 3 Seeds) | 0,15 (dito) | **3,33** PASS |
| G3 TTK Tier-0 ab Erstkontakt | 1,27–2,11 s (±25 % von 1,69 s) | Lead-Entscheidung #32688 (ab Erstkontakt, nicht ab Spawn) | **2,317 s** FAIL (leicht) |
| G4 Pfad-Parität | flail/frost/storm/lantern 0 Projektile; thorn Projektile > 0 **ohne** Homing; ember Homing > 0 | `weapons.ts` (`speed` nur ember/thorn) | thorn **80/80 Homing** FAIL, Rest PASS |
| G5 Trefferband | flail max ≤ 110 px, frost max ≤ 84 px | `weapons.ts` L8 radius 94 / 78 | 67,5 / 48,9 PASS |
| G6 JS-Fehler | 0 | – | 0 PASS |
| G7 build/tsc/Suite, 30-min-Guard, AD ≥ 4/5 | rc=0 / grün / AD ≥ 4 | – | offen (K4/K5) |

TTK ab Spawn bleibt Struktur (Ring 351 px + Nahkampf-Radius): K0 misst je Seed 4,41 / 22,0 / 11,45 s —
das ist die Anlaufzeit, nicht der Kampf. Deshalb gilt G3 wie von Argus entschieden ab Erstkontakt.

**Konsequenz für K1–K3:** Die Nahbereichs-Grundform existiert; offen sind die echten
Charakter-Merkmale (flail-Sektorbreite, frost-Slow-Dauer, thorn-Fächer ohne Homing, storm-Kettenblitz,
lantern-Orbit, ember-Rand). Genau das ist der Paritätsrest.

---

## K1 flail + frost (Commit dd5776942)

- **flail:** Treffer-Test war eine **Halbebene** (`dot >= 0`, ±90°), v1 ist ein Sektor
  ±`halfArc` mit `halfArc = Math.PI / 2.2` (≈81,8°) um die Blickachse; ab `count >= 2`
  (v1 L5 „beidseitig") kommt der gespiegelte Bogen (`lookAngle + π`) dazu. Neue Kopie
  `flailHitsArc()` + `angleDiffRad()` (v1-Hilfe aus `CombatSystem.ts`). Radius bleibt aus
  `weapons.ts` (56→94), Knockback unverändert v1-Formel.
- **frost:** Slow-Dauer war 1,0 s, v1 `fireFrost` setzt `slowTimer = 1,4`. Jetzt
  `FROST_SLOW_TIME_S = 1.4`; Freeze kommt unverändert aus der Stufe.
- Tests (5): 60° trifft / 87° nicht (alte Halbebene hätte getroffen), 170° nur mit
  `count>=2`, SSOT-Radien (flail 56, frost L1 38), Slow 1,4 s, Puls ohne Projektil.

## K2 thorn + storm + lantern (Commit folgt)

- **thorn** (der eigentliche Paritätsfehler aus K0: 80/80 Projektile mit Homing, Ø 288,8 px):
  eigener Pfad `fireThornFan()` — `count` Dornen als Fächer über **0,85 rad** in
  Blickrichtung, **kein** Homing-Ziel, Leben **1,2 s**, Trefferradius **4 px**
  (alle drei Zahlen aus `CombatSystem.fireThorn`), Pierce aus `weapons.ts`.
  `spawnProjectile()` bekam dafür eine Spezifikation (Homing/Leben/Radius) statt fester
  Bind-Interim-Werte.
- **storm:** `fireStorm()` ersetzt die „nächste N Gegner im Umkreis der halben Bilddiagonale"-
  Variante: Zielbox **|dx| < 290, |dy| < 190** (v1), Zielwahl **ein `combatRng`-Zug je
  Blitz** (v1 `rng.pick`, deterministisch über den eigenen Kampf-Strom), **Kettenblitz**
  ab Stufe 4 (`chain`, Sprung ≤ 110 px, 0,75× Schaden, max. 8 Sprünge, gerundet wie v1).
  *Dokumentierte Abweichung:* v1 fällt ohne Gegner im Bild auf ALLE Gegner zurück —
  das würde Offscreen-Kills erzeugen (Gate ≤ 30 %), deshalb feuert der Blitz dann nicht
  (Timer bleibt 0, Retry nächster Tick).
- **lantern:** `fireLanternOrbs()` + `stepLanternOrbits()` — die Waffe zündet `count`
  kreisende Lichter (Orbit-Radius aus der Stufe, Standzeit `duration`), Treffer im
  9-px-Umkreis eines Lichts, je Gegner höchstens alle **0,3 s** (v1 `orbHitAt`),
  Winkelgeschwindigkeit **2,1 rad/s** (v1 `updateOrbs`). Vorher war es ein einmaliger
  Radius-Puls um den Spieler. Orbit-Zustand überlebt einen Build-Rebuild
  (`playerOrbState` je Slot-Id, wie v1 `WeaponState`).
- `BindWeapon` führt jetzt `chain`, `duration`, `orbTimeLeft`, `orbDamage`, `orbRadius`,
  `orbHits` (Map, v1-Form). Bot-/`combat:false`-Pfad liest keines dieser Felder → bitgleich.
- Tests (7): Fächer (3 Dornen, 0,85 rad, kein Ziel-Anker, Leben 1,2 s, r 4, Gegner im Rücken
  unverletzt), L8 7 Dornen/Pierce 4, storm Zielbox + Kette (2 Treffer, außerhalb der Box
  unverletzt), storm ohne Box-Ziel = 0 Schüsse, storm count 2, lantern Ring-Treffer +
  Zentrum unverletzt, lantern 0,3-s-Cooldown.

---

## K4 NACHHER + Pins (gleiche Probe, gleiche Gates)

Nachher-JSON: `~/games/.evidence/m11-render3d-waffenparitaet-v1/nachher.json`
(`node scripts/m11-waffenparitaet-probe.mjs --tag nachher`). **Messfehler vorher behoben:**
der erste Nachher-Lauf zeigte thorn „912/96 Homing" — die Ursache war der Probe-Wrapper, der
die neuen Argumente von `spawnProjectile` (`spec`, `aimMargin`) verschluckte und damit einen
anderen Pfad maß als das Spiel. Wrapper reicht jetzt alle Argumente durch (eigener Commit);
die K0-Zahlen sind davon unberührt (dort war thorn ohnehin der Homing-Pfad).

| Gate | Soll | Vorher (K0) | Nachher | Urteil |
|---|---|---|---|---|
| G1 Kills außerhalb des Bildes (640×360, 3 Seeds) | ≤ 30 % | 0,0 % (Startbuild) / 68,2 % (6-Waffen-Build) | **3,1 %** | **PASS** |
| G2 Gegner im Bild bei 1:00 (Mittel) | ≥ 3 | 3,33 | **3,33** | **PASS** |
| G3 TTK Tier-0 ab Erstkontakt | 1,27–2,11 s | 2,317 s (FAIL) | **1,475 s** | **PASS** |
| G4 flail/frost/storm/lantern Projektile | 0 | 0 | **0/0/0/0** | **PASS** |
| G4 thorn Projektile > 0, Homing 0 | 0 Homing | 80/80 Homing | **912 Projektile / 0 Homing** | **PASS** |
| G4 ember Homing | > 0 | 121 | **130** (87 im 640er, 95 im 1280er Lauf) | **PASS** |
| G5 Trefferband flail / frost | ≤ 110 / ≤ 84 px | 67,5 / 48,9 | **67,5 / 49,0** | **PASS** |
| G6 JS-Fehler | 0 | 0 | **0** | **PASS** |
| G7 tsc / build / Suite | rc=0 / rc=0 / grün | – | **rc=0 / rc=0 / 560 Dateien, 6059 Tests** | **PASS** |

TTK ab Spawn bleibt Struktur (Ring 351 px + Nahkampf): 4,53 / 22,7 / 12,3 s je Seed — nicht das
Gate (Lead-Entscheidung #32688: ab Erstkontakt).

### Was der Nachher-Lauf zusätzlich zeigt (ehrlich)

- **1280×720:** 0,0 % Offscreen-Kills, 6,33 Gegner im Bild bei 1:00, TTK 1,50 s — dieselben
  Gates grün, kein JS-Fehler.
- **Abdeckungslauf (alle 6 Waffen L4, 60 s): 58,3 % Offscreen-Kills, 0 Gegner bei 1:00.**
  Das ist keine Gate-Verletzung (Gate = Startbuild/Entry), aber der ehrliche Rest: sobald die
  Reichweiten-Waffen im Build sind, töten sie am Bildrand — ember 4/4 Kills außerhalb
  (Zielwahl +10 % Rand, wie von Claude gefordert), storm 27/47 (v1-Zielbox ist 290×190 und
  damit 10 px HÖHER als das halbe 640×360-Bild), thorn-Fächer trifft in diesem Build kaum
  (0 Kills bei 912 Schüssen, weil storm/ember vorher töten). Das ist die von Claude
  zurückgestellte Frage (A) „Spawnring knapp außerhalb des Bildes" — kein Fix in dieser Lane.
- **Draw-Calls:** die Sim-Änderung erzeugt keine Draw-Calls; der Live-Pfad spawnt Schuss-Sprites
  ausschließlich aus dem Projektil-Pool, also WENIGER als vorher. Im Belegframe 1280×720:
  `calls 35 tris 79562` (Debug-Zeile im Shot), Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

### Offener Hebel (fremde Datei, belegt + beantragt)

`feedLiveWeaponVfx()` in `src/render3d/main.ts` spawnt Schuss-Sprites NUR aus dem
Projektil-Pool (`weaponShotTracker.detect(projectilePool)`). flail/frost/storm/lantern erzeugen
seit der Parität keine Projektile mehr → **für 4 von 6 Waffen gibt es im Live-Build keinen
Schuss-Effekt**, nur die (je Waffe eigenen) Treffer-Einschläge. `main.ts` ist in dieser Lane
fremd geclaimt; der 6-Zeilen-Bedarf (simSource-Fire-Ring → `fx.spawnWeaponFx`) steht in
`/home/ai/games/.dispatch/requests.md`. Belegbilder:
`shots/abnahme/m11-waffenparitaet-1280x720.png`, `…-640x360.png`.
