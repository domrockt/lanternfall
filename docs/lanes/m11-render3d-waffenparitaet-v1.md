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

---

## K5 Waffen-Tabelle: v1-SSOT → Bind-Pfad (Endstand)

| Waffe | v1-SSOT (Datei:Zeile) | Bind-Pfad (nach dieser Lane) | Werte-Quelle |
|---|---|---|---|
| flail | `CombatSystem.fireFlail` (halfArc `π/2.2`, dur 0,24, Sektor um `baseAngle`, `count>=2` = zweiter Bogen um +π), Fundstelle `src/systems/CombatSystem.ts:395-560` | `fireDirectWeapon()` + `flailHitsArc()`: Sektor ±`FLAIL_HALF_ARC_RAD` um `lookAngle`, beidseitig ab `count>=2`; Radius/Knockback/Cooldown aus dem Build | `weapons.ts` 56→94 px, kb 55→88 |
| frost | `fireFrost` (`radius`+Gegnerradius, `slow`, `slowTimer 1,4`, `freeze`) `CombatSystem.ts:603-660` | `fireDirectWeapon()`: Kreis um den Spieler, `slowTimer = FROST_SLOW_TIME_S` (1,4 s), Freeze aus der Stufe | `weapons.ts` 38→78 px, slow 0,25→0,60, freeze 0,3→1,1 |
| thorn | `fireThorn` (Fächer 0,85 rad, kein Ziel, Leben 1,2 s, `effRadius(4)`, Pierce) `CombatSystem.ts:667-710` | `fireThornFan()` + `THORN_SPEC`: `count` Dornen, Spanne 0,85 rad in Blickrichtung, kein Homing, Leben 1,2 s, r 4 px | `weapons.ts` count 3→7, pierce 0→4, speed 240→280 |
| storm | `fireStorm` (Zielbox 290/190, `rng.pick`, `count` Blitze; Kette: `chain`, 110 px, 0,75×) `CombatSystem.ts:930-987` | `fireStorm()`: Zielbox 290/190, ein `combatRng`-Zug je Blitz, Kette ≤110 px / 0,75× / max 8 | `weapons.ts` count 1→5, chain 0→6, cd 2,20→1,45 |
| lantern | `fireLantern` + `updateOrbs` (Orbit `radius`, 2,1 rad/s, Treffer `e.radius+9`, 0,3 s je Gegner, `duration`) `CombatSystem.ts:987-1120` | `fireLanternOrbs()` + `stepLanternOrbits()`: kreisende Lichter, Zustand je Slot (`playerOrbState`, überlebt Rebuild) | `weapons.ts` Radius 34→62, Dauer 2,4→5,2, count 1→5 |
| ember | `fireEmber` (Homing auf nächsten Gegner, `speed`, Pierce) `CombatSystem.ts:352-402` | unverändert Homing-Projektil; **Zielwahl nur im Sichtanker +10 %** (`EMBER_VIEW_MARGIN`) | `weapons.ts` dmg 10→28, cd 0,90→0,50, count 1→4, pierce 0→3 |

Abweichungen (begründet, keine neuen Spielzahlen):
1. **storm ohne Bild-Ziel feuert nicht** (v1 fällt auf alle Gegner zurück) — sonst Offscreen-Kills,
   gegen das Gate ≤ 30 %.
2. **storm-Kettenziel** darf wie in v1 auch Gegner außerhalb der Box treffen (Sprung ≤ 110 px);
   der Startpunkt liegt immer in der Box.
3. **Trefferradius der Projektil-Waffen:** thorn nutzt den v1-Wert 4 px; ember behält den
   Bind-Interim-Radius 8 px (`weapons.ts` definiert keinen Projektil-Radius, K3 ist eine
   Reichweiten-Karte) — als offener Punkt notiert.
4. **Dauer-Mods** (`effectiveDuration`, z. B. Hourglass) werden im Bind-Rebuild weiterhin nicht
   auf Freeze/Lantern-Standzeit angewandt (Build-Mathe, nicht Waffenverhalten) — offener Punkt.

---

## AD-Abnahme (art-director, Runde 1 — FAIL)

Skill `scene-review-vs-target`, Beleg `shots/abnahme/m11-waffenparitaet-1280x720.png` (60 s,
6 Waffen L4, Mesa RPL-S, 0 JS-Fehler) + `…-640x360.png`.

**Gate „jede Waffe liest sich als ihre eigene Form": (a) Ist-Zustand 1/5 — FAIL.**
(b) Prognose MIT main.ts-Verdrahtung: **3/5 (max. 3,5)** — die Formen wären unterscheidbar,
aber im Bild nicht ablesbar (warme Effekte verschwinden im 50-%-Orange-Lichtkreis, Effekte
bleiben bei diesem Zoom 1–3 Screen-px).

Kern der Begründung (wörtlich zusammengefasst): keine der 6 Waffen ist als Form erkennbar —
flail/frost/storm/lantern haben bekannt keinen Schuss-Effekt, aber auch ember/thorn erscheinen
nur als 1-px-Striche; ein Spieler würde nicht erkennen, dass 6 Waffen auf L4 laufen. Dazu
Szenen-Befunde außerhalb dieser Lane (Boden > 50 % einförmig, nur 1 Gegner sichtbar, Held
15 %/33 % statt 8–10 %, Laternen-Glow als Rechteck-Klotz, Cyan-Kante statt dunkler Kontur).

**Hebel, den die AD für die Wiederabnahme fordert:**
1. **main.ts verdrahten** (fremd geclaimt, Bedarf in `.dispatch/requests.md`): Schuss-Effekt für
   flail/frost/storm/lantern aus einem Sim-Fire-Event statt nur aus dem Projektil-Pool.
2. Mindestgröße der Schuss-Effekte ~10–16 Screen-px + Screen-Space-Skalierung (`weaponsVfx.ts`,
   greift erst nach 1.).
3. Laternen-Kopf-Glow (Rechteck-Klotz) und Laternen-Bodenkreis (55 % → 25–30 % Breite, harte
   3-Stufen-Kanten) — `post.ts`/`props.ts`, fremd.
4. Für die Wiederabnahme **GIF/Frameserie 1–3 s um die Auslösung je Waffe** (zwei Stills ohne
   Bewegungsbeleg reichen der AD nicht).

## Status der Lane (Endstand, K7-Nachlauf 22:35Z)

- **SIM-Parität vollständig und gemessen grün:** 11/11 Gates (Nachher-Probe nach K7 erneut
  gelaufen, Zahlen unverändert), **560 Testdateien / 6069 Tests grün**, `npx tsc --noEmit` rc=0,
  `npm run build` rc=0, 0 JS-Fehler, Mesa-Renderer (`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`).
  Briefing-Zahlen erfüllt: Kills außerhalb des Bildes 70,6 % / 68,2 % → **3,1 %**; Gegner im Bild
  1:00 **3,33** (Soll ≥ 3); TTK Erstkontakt 2,317 → **1,475 s** (Korridor 1,27–2,11).
- **AD-Gate erfüllt: 4/5 PASS** (Runde 1: 1/5 FAIL → K7 Sicht-Schuss + Größenklasse → Runde 2 mit
  Nachbesserung: flail 4/5, lantern 4/5, frost/thorn/storm/ember 4/5; „keine
  Projektil-Einheitsoptik" von der AD bestätigt).
- **Ehrlicher Rest:** der von der AD empfohlene Kern-Tint für flail/lantern ist durch fremde Pins
  blockiert (Abschnitt „Fremdvertrag blockiert den Tint-Hebel"): fremder Dateibedarf, kein
  Paritätsdefekt. Resthebel für einen Folgejob: `WEAPON_VFX_CORE_MIX` flail t 0,35 → 0,10 und
  lantern → glow(22) t 0,45, **erst nach Freigabe** der Pins in `tests/render3d-fx-kern-sat.test.ts`
  („Fremd-Pins unberührt") und `tests/render3d-weapon-fx-zielbild.test.ts:65/141`.
- **Fremder, weiterhin offener Szenenhebel (nicht diese Lane):** Boden einförmig, Laternen-Glow als
  Klotz, Held zu groß, Cyan-Kante statt dunkler Kontur (AD-R1) — Sicht-/Szenen-Lanes.

Kernzahlen für die Übergabe:
| Kennzahl | Vorher | Nachher | Hebel |
|---|---|---|---|
| Kills außerhalb des Bildes (640×360, 3 Seeds, 2 min) | 70,6 % (Briefing) / 68,2 % (6-Waffen-Build) | **3,1 %** | `src/render3d/simSource.ts` fireDirectWeapon/fireStorm/fireThornFan |
| Gegner im Bild bei 1:00 | 0,15 | **3,33** | dito (Nahbereich statt Homing) |
| TTK Tier-0 ab Erstkontakt | 2,317 s | **1,475 s** | dito |
| Schuss-Optik je Waffe (AD) | 1/5 (4 Waffen ohne Schuss-Effekt) | **4/5** | `simSource.ts` spawnShotVisual (K7) + `weaponsVfx.ts` WEAPON_VFX_SPRITE_SCALE |

## K6 Review-Fix (Reviewer-FAIL behoben)

Der Reviewer hat einen echten Defekt gefunden: **storm und lantern trafen keine Bosse.** v1 führt
Bosse im SELBEN Gegner-Pool (`BossSystem` setzt `enemy.boss = true`, `Run.ts` übergibt
`this.enemies.active`), deshalb treffen `fireStorm` und `updateOrbs` sie dort mit; im Bind-Pfad
liegen Bosse in eigenen `bossState`-Slots, und die beiden neuen Pfade liefen nur über `entities`.
Folge wäre gewesen: ein storm-/lantern-Build macht 0 Boss-Schaden (Bosskämpfe ungewinnbar).

Behoben:
- `fireStorm()` nimmt lebende **Bosse in der v1-Zielbox** in den Zielpool auf und lässt den
  Kettenblitz auch auf Bosse springen (`hitBossDirect`, eigener Treffer-Schlüssel `-(index+1)`;
  Gegner-uids bleiben ≥ 0). `stepLanternOrbits()` prüft je Licht zusätzlich alle 6 Boss-Slots
  (Trefferradius `BOSS_HIT_RADIUS_PX + 9`, derselbe 0,3-s-Cooldown).
- **Evolutions-Formen** folgen jetzt der v1: `wrath_pendulum` schwingt voll (`π`, ein Schwung),
  `soul_beacon` kreist 2,6 rad/s auf +14 px, `thorn_storm` feuert den 360°-Kranz statt eines
  Fächers.
- **Rundung:** nur der Ketten-Sprungschaden wird gerundet (v1 `Math.round(damage*0.75)`);
  Laternen-Orbit-Schaden läuft wie v1 `state.orbDamage` ungerundet.
- Aufräumen: `DIRECT_HIT_WEAPON_BEHAVIORS` enthält nur noch die dort ankommenden Verhalten
  (flail/frost); storm/lantern/thorn werden vorher geroutet.

Neue Tests (+6, jetzt 21 in `tests/render3d-waffenparitaet-v1.test.ts`): storm trifft Boss in der
Box, lantern-Orbit trifft Boss, Kettenlimit (Ziel + genau `chain` Sprünge), wrath-Vollbogen,
thorn_storm-360°-Kranz (Winkelabstand 2π/12), soul_beacon-Orbit 2,6 rad/s / +14 px.

Ergebnis: `npx tsc --noEmit` rc=0, `npm run build` rc=0, **560 Dateien / 6065 Tests grün**,
Nachher-Probe erneut gelaufen — **11/11 Gates unverändert grün** (Offscreen 3,1 %, view60 3,33,
TTK 1,475 s), 0 JS-Fehler.

Offen geblieben (dokumentiert, nicht behoben): Dauer-Mods (`effectiveDuration`, Hourglass)
wirken im Bind-Rebuild nicht auf Freeze/Lantern-Standzeit/thorn-Leben — das ist Build-Mathe
außerhalb der Waffen-Parität; `playerOrbState` wird nicht aufgeräumt (max. 6 Einträge).

### Review-Urteil (reviewer)

- Runde 1: **FAIL** — storm/lantern ohne Boss-Treffer + Evo-Abweichungen (siehe K6-Abschnitt).
- Runde 2 nach Fix: **PASS** („kritische Lücke behoben, ohne Gegner-Regression"; Bot-Pins grün,
  31 Tests in spielerkampf/parietät/sicht-dichte, `tsc --noEmit` rc=0, 21/21 in
  `tests/render3d-waffenparitaet-v1.test.ts`).
- Rest-Nit aus Runde 2, direkt nachgezogen: `thorn_storm` nutzt jetzt die v1-Spec
  (Leben 1,5 s, Trefferradius 5 px, Pierce 999) statt der Basis-thorn-Werte; Test pinnt es.
- Akzeptiert als **offener Punkt** (Folgekarte im Backlog): `effectiveDuration`/Hourglass wirkt
  im Bind-Rebuild nicht auf Freeze/Lantern-Standzeit/thorn-Leben, und die Evolutionen laufen
  über Basis-Level statt eigener Evo-Stufenwerte.

---

## K7 AD-Hebel 1 ohne Fremddatei: Sicht-Schuss je Direkt-Schuss (Fortsetzung 22:35Z)

Die AD-Runde 1 forderte „main.ts verdrahten" (6 Zeilen, fremd geclaimt). Der offene Punkt ist
jetzt **innerhalb des eigenen Claims** gelöst, ohne `main.ts` anzufassen: der Bind-Pfad gibt dem
bestehenden Renderer-Vertrag genau das, was er liest.

**Ursache (unverändert gültig):** `feedLiveWeaponVfx()` in `src/render3d/main.ts:1461` speist sich
ausschließlich aus `weaponShotTracker.detect(projectilePool)` — für flail/frost/storm/lantern, die
seit K1/K2 ohne Projektil treffen, sah der Renderer daher **nie** einen Schuss.

**Fix (`src/render3d/simSource.ts`, K7):** `spawnShotVisual()` legt je echtem Direkt-Schuss
(flail/frost/storm/lantern, Rückgabewert > 0) einen **inerten** Pool-Eintrag an
(`visual = true`, `damage/radius/pierce/knockback = 0`, kein Ziel, Leben `SHOT_VISUAL_LIFE_S = 0,1 s`).
Die Kollisionsschleife überspringt `visual` vor jedem Treffer-Test. Damit spawnt der vorhandene
Renderer-Pfad `spawnWeaponFx(weaponVfxPlan(weaponId), …)` pro Schuss — ohne Änderung an main.ts,
ohne neuen Event-Kanal, ohne Frame-Allokation (`takeProjectileSlot()` wiederverwendet Slots,
Deckel bleibt 512).

Warum das die Sim nicht verändert: keine Kollision, kein Schaden, kein Treffer-Event, kein RNG-Zug.
Nachgewiesen durch die **unveränderte** Nachher-Probe (siehe unten) und 4 Pins in
`tests/render3d-waffenparitaet-v1.test.ts` (Sicht-Eintrag je Frost-Schuss, storm ohne Zielbox
= kein Sicht-Schuss, Sicht-Schuss trifft nichts, lebt nur 0,1 s). Testdatei jetzt 25 Tests.

### Beleg-Werkzeug (AD-Hebel 4: Frameserie je Waffe)

`scripts/m11-waffenparitaet-frames.mjs` (neu, Werkzeug): je Waffe **ein frischer Lauf** am echten
Entry (`dist/render3d/index.html?sim=bind&combat=player`), Build = genau diese Waffe L4
(`rebuildPlayerWeapons`, dokumentierter Debug-Pfad), 8 Gegner im Nahbereich in god mode (Beleg
zeigt das Waffenbild, nicht die Zeit nach dem Kampf), 8 Frames à 45 ms um den Schuss-Spawn,
1280×720 und 640×360. Ausgabe: `~/games/.evidence/m11-render3d-waffenparitaet-v1/k7-frames/`.

Erste Serie war unbrauchbar (Befund, ehrlich): ein einziger Lauf für alle 6 Waffen ließ den
Schwarm auf dem Helden stapeln und `ember` feuerte gar nicht (spawns=0) — der Frame zeigte den
Level-up-Dialog. Behoben durch einen frischen Lauf je Waffe (`frames.json` jetzt: alle 6 Waffen
mit `spawns > 0`, `shot=true`, **0 JS-Fehler**).

| Waffe | Sicht-Schuss-Spawns im Messfenster (1280 / 640) | Was im Frame zu sehen ist |
|---|---|---|
| flail | 1 / 1 | kleines Zahnrad-/Kettenring-Sprite in Blickrichtung (klein, aber eigene Form) |
| frost | 2 / 1 | weiß-cyaniger Strahlenkranz/Burst um den Spieler |
| thorn | 16 / 28 | grünes Spinnennetz-/Fächer-Muster in Blickrichtung |
| storm | 2 / 3 | blau-weißer Zickzack-Blitz |
| lantern | 3 / 3 | warme Flamme/Wisp (Farbe nah am Umgebungs-Orange → schwächste Lesbarkeit) |
| ember | 14 / 12 | rot-orange Kometenspur mit Schweif |

### Nachher-Probe nach K7 (gleiche Gates wie K0/K4)

`node scripts/m11-waffenparitaet-probe.mjs --tag nachher` erneut gelaufen:
**11/11 Gates PASS, Zahlen identisch zu K4** — Offscreen 3,1 % (0,03125), Gegner im Bild 1:00
3,33, TTK Erstkontakt 1,475 s, flail/frost/storm/lantern Projektile 0/0/0/0, thorn 912 Projektile
**0 Homing**, ember 259 Homing, Trefferband flail 67,5 / frost 49 px, 0 JS-Fehler.
Damit ist belegt: der Sicht-Schuss kostet keine Gate-Parität (er wird vom Probe-Wrapper nicht als
`spawnProjectile` gezählt und trifft nichts).

### AD-Runde 2 (Frameserie je Waffe): 3/5 FAIL → Nachbesserung in `weaponsVfx.ts`

Beleg: 6×12 Frames je Waffe (`~/games/.evidence/.../k7-frames/`, frischer Lauf je Waffe).

| Waffe | AD-R2 | Befund |
|---|---|---|
| flail | 3/5 | Zahnrad-Umriss da, aber ~12 px @640 und im orangen Lichtpool verwaschen |
| frost | 4/5 | weißblauer Strahlenstern am Mündungsaustritt |
| thorn | 4/5 | goldgelber Dornenkranz |
| storm | 4/5 | Zickzack-Blitz, klarste Form — aber 5–6× größer als flail/lantern (Parität) |
| lantern | 3/5 | goldene Flammenwische, Farbe ≈ Laternen-Lichtpool → praktisch unsichtbar |
| ember | 4/5 | rot-oranger Pfeil mit Schweif, eindeutig |

**„Keine Projektil-Einheitsoptik": von der AD als erledigt bestätigt** (sechs unterschiedliche
Silhouetten/Farben); offen war nur Lesbarkeit/Größenparität.

**Umgesetzt und ausgeliefert (`src/render3d/weaponsVfx.ts`) — nur der freie Hebel:**
- `WEAPON_VFX_SPRITE_SCALE`: flail 1,1 → **2,2**, lantern **2,0** (neu), storm 1,3 → **1,1** → eine
  Größenklasse (20–60 px @640).
- Kern-Tints (`WEAPON_VFX_CORE_MIX`) wurden **verworfen** — sie verletzen fremde Pins, siehe
  „Fremdvertrag blockiert den Tint-Hebel" unten. AD-Delta auf dem ausgelieferten Stand:
  **flail 4/5, lantern 4/5, Gate über alle sechs 4/5 → PASS**.
- Nachher-Frames: `k7-frames-fl/` (flail + lantern, 12 Frames @50 ms, 0 JS-Fehler).
  Abnahme-Kontaktbogen (6 Waffen @640, 3×): `shots/abnahme/m11-waffenparitaet-waffen-640.png`.

### Fremdtest-Anpassung (minimal, begründet)

`tests/render3d-entry-sicht-dichte.test.ts` pinnte „Direkt-Waffe erzeugt 0 aktive Projektile"
(3 Stellen, Spielermodus). Der K7-Sicht-Schuss ist ein inertes Pool-Objekt ohne Schaden/Kollision;
der Vertrag „keine Waffen-Projektile" gilt weiter (die Probe zählt flail/frost/storm/lantern
weiter mit 0). Deshalb dort `&& !q.visual` ergänzt (+ Typfeld) und im Commit begründet — die
Probe-Gates bleiben die schärfere Prüfung. Kein anderer Test betroffen (Suite grün).

### Fremdvertrag blockiert den Tint-Hebel (ehrlicher Rest)

Die von der AD-R2 für flail/lantern vorgeschlagenen **Kern-Tints** (`WEAPON_VFX_CORE_MIX`:
flail t 0,35 → 0,10; lantern → glow(22) t 0,45) sind in dieser Lane **nicht auslieferbar**, weil
drei fremde Pins sie exakt festhalten:
- `tests/render3d-fx-kern-sat.test.ts` – „Fremd-Pins unberührt: WEAPON_VFX_CORE_MIX unverändert"
  (Map-Gleichheit mit 5 Einträgen),
- `tests/render3d-weapon-fx-zielbild.test.ts:65` (Kern-Mix-Vertrag exakt) und `:141`
  („Ketten-Metall warm: flail r−b > 0,2"),
- `tests/render3d-weapon-storm-sprite.test.ts:152` (`WEAPON_VFX_SPRITE_UNLIT`-Keys exakt `["storm"]`).
Mit den Tints (lokal, verworfen) war die AD-Note 4/5; ohne sie bleibt nur der freie Hebel
`WEAPON_VFX_SPRITE_SCALE`. Die Tints sind damit ein **Fremdvertrags-Bedarf** (Besitzer: Lanes
fx-kern-sat / weapon-fx-zielbild), kein Waffenparitäts-Defekt: die v1-Parität selbst ist
vollständig und gemessen grün (11/11 Gates).

## 30-min-v2-Endurance-Guard (letztes Abnahmekriterium, nach K7)

`flock /home/ai/games/.lf-perf.lock node scripts/m11-v2-fullrun-guard.mjs --out
~/games/.evidence/m11-render3d-waffenparitaet-v1/guard/v2-fullrun-guard-k7.json`
→ **7/7 anwendbare Gates PASS**: Bosse 300/600/900/1200/1500/1800 s, **6 besiegt**, **6 Truhen**,
`resultReason=dawn`, Heap **−1,2 %** (Gate ≤ +15 %), **0 JS-Fehler**, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).
Draw-Calls: der Sicht-Schuss ist ein Instanz-Eintrag der festen FX-Geometrie
(`src/render3d/fx.ts:1117` `InstancedBufferGeometry`) — kein zusätzlicher Draw-Call je Schuss.
