# Lane m11-render3d-entry-sicht-dichte

**Status (01.12.): Teilstand committet, KEIN `.lane-done`** — 5 von 7 Gates
grün, TTK- und AD-Gate rot (Begründung + Rechnung unten, Hebel für die
Folgekarte #32219).

**Ziel (Dom):** „Die Grafiken sind mehr oder weniger nur Platzhalter, also
Gegner und Zauber" + 01.12. 10:44Z: „wenig Gegner, Test-Charakter zu schnell".
Die Vorgänger-Lane `m11-render3d-entry-spielerkampf` (main `73dcbb9d`) hat den
Spieler-Build im 3D-Entry fertiggestellt und zwei **Code-Ursachen** belegt,
warum trotzdem kaum Gegner im Bild stehen:

1. **Waffenmodell des Bind-Pfads:** JEDE Waffe wurde als Homing-Projektil
   gefeuert (`radius` = Trefferradius, Reichweite = `life` 2 s × `speed`
   190–280 px/s = 380–560 px). Der v1-Kettenflegel ist aber ein
   **Nahkampf-Halbkreis** (Radius 56 um den Spieler) — im Bind-Pfad wurde
   daraus ein Geschoss mit 56 px Trefferradius und 440 px Reichweite, das am
   380-px-Spawnring, also **außerhalb des Bildes** tötete.
2. **Spawn-Ring vs. Sichtfeld:** `SPAWN_RING_RADIUS_PX = 380` war größer als
   die halbe Bilddiagonale bei 640×360 (367 px) — Gegner materialisierten
   grundsätzlich knapp außerhalb.

**Nicht Ziel dieser Lane:** Kamera/Sichtfeld, Gegner-Billboard-Optik
(Atlas/Rim, fremde Claims), Held-Rendering, v1-Balance-Daten
(`src/data/weapons.ts` nur gelesen), Spieler-Input.

## Messwerkzeug (K1, `scripts/m11-entry-sicht-dichte-probe.mjs`)

Ein Skript für Vorher und Nachher, headless **ohne WebGL** (direkte
`createSimBindSource`, Tick für Tick; keine flock-Sperre nötig) plus optionaler
Sicht-Shot-Phase aus `dist/render3d` (echter Renderer).

- 3 Seeds (101/202/404) × Modi `bot | off | player` × Sichtfelder
  **640×360** und **1280×720** (Sichtfeld per `setGameView(vw,vh,1)` VOR dem
  Bau der Quelle — dieselbe Live-Bindung wie `main.ts`), Fenster **0:00–3:00**.
- Kennzahlen: Ø Gegner im Bild (1-s-Samples), Offscreen-Kill-Anteil, TTK
  Tier-0 (ab Spawn), Kills/min, Treffer bis Tod, JS-Fehler, Bot-Fingerprint.
- Kill = uid verschwindet ohne `removeAt` (Cap-Recycling wird per Monkeypatch
  ausgeschlossen). **Offscreen = relativ zur Spielerposition im TODES-Tick**
  (erste Fassung verglich mit der Endposition des Laufs und meldete dadurch
  ~90 % „offscreen" für alle Modi — Fehler gefixt, Vorher-Messung gegen den
  K1-Commit `754f3fbe` neu gefahren).
- Sicht-Shots: Sim per `stepTick` auf 1:00/3:00 vorspulen, Level-up-Panel via
  `__lf3d.levelup.pick(0)` schließen, XP-Grant für die 2 Renderframes stumm
  schalten (sonst legt der rAF-Loop ein neues Panel ins Bild), 1280×720.

## K1 — VORHER (Commit `754f3fbe`, **vor** jedem Fix)

Beleg: `~/games/.evidence/m11-render3d-entry-sicht-dichte/vorher.json`
(3 Seeds gepoolt, `player` = `combat:"player"`, Entry-Default seit
`73dcbb9d`).

| Lauf (640×360) | Waffen Start | Kills/min | TTK Tier-0 | Ø Gegner im Bild | bei 1:00 / 2:00 / 3:00 | Kills außerhalb | Treffer bis Tod |
|---|---|---|---|---|---|---|---|
| **player** | **1** (flail L1) | **26,4** | **1,62 s** | **0,13** | 1 / 1 / 1 (Σ 3 Seeds) | **72,7 %** | 1,48 |
| bot (Guard) | 6 | 24,1 | 0,88 s | 0,03 | 0 / 0 / 0 | 81,6 % | 1,00 |
| off (kein Kampf) | 0 | 0 | – | 28,29 | 53 / 43 / 56 | – | – |

Je Seed (player): Kills 79/79/80, TTK 1,37/2,08/1,46 s, Ø im Bild
0,12/0,16/0,11, außerhalb 74,7/72,2/71,3 %.

1280×720 (player): Ø im Bild 1,07, außerhalb 7,1 % — im breiteren Rechteck ist
der alte 380-px-Ring teilweise im Bild, das Kernproblem bleibt (640×360).

Sicht-Shots des alten Stands:
`~/games/.evidence/m11-render3d-entry-sicht-dichte/m11-entry-sicht-dichte-spieler-1m-vorher.png`
und `-3m-vorher.png` (nach der Messung neu aus dem K1-Commit gebaut; beide
0 Gegner im Bild, 3:00: 8 Gegner leben, 0 im Bild).

## K2 — Waffenmodell je Waffe (`src/render3d/simSource.ts`, Commit `e362ee7c`)

Nur im Modus **`combatMode === "player"`**. Kriterium ist die **v1-Definition**
(`src/data/weapons.ts`): Waffen **ohne `speed`** sind keine Geschosse, sondern
wirken um den Spieler / im Bild — sie treffen jetzt direkt:

| Waffe | v1-`behavior` | Bind-Verhalten neu | Radius/Reichweite |
|---|---|---|---|
| flail (Kettenflegel) | `flail` | Halbkreis in Laufrichtung, `count>=2` = beidseitig (v1 L5) | Stufenradius 56–94 px |
| frost (Frostnova) | `frost` | Puls im Kreis, Slow/Freeze aus der Stufe | 38–78 px |
| storm (Sturmrune) | `storm` | Blitz auf die `count` nächsten Gegner **im Bild** | halbe Bilddiagonale |
| lantern (Geisterlaterne) | `lantern` | Orbit-Radius um den Spieler | 34–62 px |
| ember, thorn | `ember`/`thorn` (mit `speed`) | **unverändert Projektil** | – |

Schaden/Cooldown/Trefferzahl kommen unverändert aus derselben v1-Stufe
(`weaponLevel` → `effectiveDamage/Cooldown/Radius`), kein Balance-Touch,
`src/data/weapons.ts` nur gelesen. Direkttreffer laufen über denselben
Treffer-Pfad wie Projektile (`damageFor`-Crit-Roll, `projectileKnockback`,
Slow/Freeze); Bosse werden im Radius mitgetroffen (außer storm).
Nicht portiert (dokumentiert): Storm-Ketten-Sprünge der v1-Daten und die
Laternen-Orbit-Animation (nur Radius-Treffer).

**Bot und `combat:false` sind bitgleich** — der Code-Pfad ist auf
`combatMode === "player"` gegated; Beleg siehe K4 (Fingerprints).

## K3 — Spawn-Ring an das Sichtfeld (Commit `99b853ca`)

```ts
spawnRingRadiusPx() = min(380, hypot(GAME_WIDTH/2, GAME_HEIGHT/2) - 16)
```

- Sichtfeld ist **ohne `main.ts`-Change** erreichbar: `GAME_WIDTH/GAME_HEIGHT`
  sind `let`-Bindings in `src/config.ts`, gesetzt via `setGameView()` — die
  Bind-Quelle liest sie live bei jedem Spawn.
- 640×360 → **351 px** (statt 380, halbe Diagonale 367 px): Ring liegt knapp
  HINTER dem Bildrand (kein Aufpoppen im Bild), Gegner sind aber ~30 px näher.
- 1280×720 → 380 px (Obergrenze greift).
- **Geltung:** nur Spielermodus. Bot/`combat:false` behalten 380 px, weil deren
  Spawn-Folge und Endpositionen gepinnt sind (`tests/render3d-simsource-elite.test.ts`,
  `tests/render3d-boss-sim-bind.test.ts`, v1-Fullrun-Guard) — sonst wäre die
  geforderte Bot-Bitgleichheit gebrochen.
- Zusätzlich (K3-Ziel „keine Waffe darf offscreen töten"): Projektile im
  Spielermodus zielen nur auf Gegner **im Sichtfeld-Anker** (`enemyInView`,
  |dx| ≤ GAME_WIDTH/2, |dy| ≤ GAME_HEIGHT/2). ember/thorn bleiben Projektile.

## K4 — NACHHER + Gates

Belege: `~/games/.evidence/m11-render3d-entry-sicht-dichte/nachher.json`,
Abnahme-Bilder `shots/abnahme/m11-entry-sicht-dichte-spieler-1m.png` und
`-3m.png` (echter Entry `?sim=bind`, 1280×720,
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` — kein SwiftShader).

### Nachher (3 Seeds gepoolt)

| Lauf (640×360) | Waffen Start | Kills/min | TTK Tier-0 | Ø Gegner im Bild | bei 1:00 / 2:00 / 3:00 | Kills außerhalb | Treffer bis Tod |
|---|---|---|---|---|---|---|---|
| **player** | 1 | **17,9** | **7,58 s** | **4,18** | 3 / 4 / 12 (Σ 3 Seeds) | **2,5 %** | 1,69 |
| bot (Guard) | 6 | 24,1 | 0,88 s | 0,03 | 0 / 0 / 0 | 81,6 % | 1,00 |
| off | 0 | 0 | – | 28,29 | – | – | – |

Je Seed (player 640): Kills 68/42/51, Kills/min 22,7/14,0/17,0, Ø im Bild
0,81/5,53/6,19, bei 3:00 1/3/8, außerhalb 5,9/0,0/0,0 %, TTK
3,78/21,99/10,52 s.

1280×720 (player): Kills/min 18,3, Ø im Bild 9,97, bei 3:00 Σ 40, außerhalb
0,0 %, TTK 6,12 s.

### Kills je Minute (alle Kills / davon außerhalb des Bildes)

| Fenster | Vorher | Nachher |
|---|---|---|
| 0:00–1:00 | 64 Kills / **43 offscreen (67 %)** | 43 / **0 (0 %)** |
| 1:00–2:00 | 79 / **58 (73 %)** | 53 / **0 (0 %)** |
| 2:00–3:00 | 95 / **72 (76 %)** | 65 / **4 (6 %)** |

### Gates (vor der Messung festgeschrieben)
| Gate | Soll | Ist (640×360, player, 3 Seeds) | Urteil |
|---|---|---|---|
| Offscreen-Kill-Anteil | < 40 % (vorher 72,7 %) | **2,5 %** | **PASS** |
| Ø Gegner im Bild | ≥ 2,0 (vorher 0,13) | **4,18** (Faktor 32) | **PASS** |
| Gegner bei 3:00 | ≥ 3 | **Σ 12** (1/3/8 je Seed) | **PASS** |
| TTK Tier-0 | 1,2–2,2 s | **7,58 s** | **FAIL** |
| Kills/min | ≥ 15 | **17,9** (je Seed 22,7/14,0/17,0) | **PASS** (Seed 202 einzeln 14,0) |
| JS-Fehler | 0 | **0** | **PASS** |
| tsc / build / Suite | rc=0 / rc=0 / grün | **rc=0 / rc=0 / 524 Dateien, 5540 Tests** | **PASS** |
| AD auf dem 3:00-Shot | ≥ 3,5/5, Held + ≥ 3 Gegner | **2,0 / 5**, 0 Gegner im Frame | **FAIL** |

### Warum das TTK-Gate mit der K3-Formel nicht erreichbar ist (Messung + Rechnung)

Kills passieren jetzt per Definition **um den Spieler** (Nahkampf/Puls/Orbit)
bzw. im Bild. TTK ab Spawn ist damit die **Anlaufzeit** des Gegners:

- Ring 351 px (Streuung 0,9–1,1 → 316–386), flail L1 Radius 56 (+ Gegnerradius
  ≈ 62), schnellster Tier-0 = `crow` 52 px/s, Spieler-Roam 64 × 0,6 = 38,4 px/s.
- Bestfall (Gegner läuft frontal entgegen): (351 − 62) / (52 + 38,4) = **3,2 s**.
- Gemessen p10 der Tier-0-TTK: 2,07 / 3,92 / 3,77 s — der Median (3,8–22 s)
  wird von Nachzüglern dominiert, die der Roam-Bot erst beim nächsten Bogen
  einholt.

Die Obergrenze 2,2 s liegt damit **unter der physikalischen Untergrenze** des
Rings von 351 px. Sie wäre nur mit einem deutlich kleineren Ring (≈ 220 px,
dann Popp-in im Bild — Widerspruch zu K3) oder schnelleren Gegnern erreichbar.
Der Vorher-Wert 1,62 s entstand, weil Projektile am Ring töteten — genau der
Fehler, den diese Lane entfernt.

### Bot-Bitgleichheit (Vorher↔Nachher, gleiche Seeds/Modi)

Fingerprint = FNV-1a über Tick/px/py + je Gegner uid/defIndex/x/y/hp.

| Sichtfeld | Modus | Fingerprints vorher → nachher | Urteil |
|---|---|---|---|
| 640×360 | bot | f735f7c9, ca34fd6a, e6611fa2 → identisch | **bitgleich** |
| 640×360 | off | c1c53693, 03a70fe0, 494a9235 → identisch | **bitgleich** |
| 1280×720 | bot/off | identisch | **bitgleich** |

Kills/TTK/Ø im Bild der Bot-Zeile sind in beiden Messungen exakt gleich
(217 Kills, 0,88 s, 0,03) — der Guard-Pfad ist unberührt.

## AD-Abnahme (art-director, 3:00-Shot)

**Gesamtnote 3:00-Shot: 2 / 5 — FAIL** (1:00-Shot ebenfalls 2/5).

| Kriterium | Note | Kern der Begründung |
|---|---|---|
| Held sichtbar | 4 | zentral + freigestellt, aber eingefrorene Pose (1m/3m identisch), Laterne = Weichzeichner-Block, keine Waffe |
| Gegner-Silhouetten lesbar | 2 | 2 Wölfe mit heller Rim-Kontur erkennbar, aber Rechteck-Torso/Steckbeine; von 6 gemessenen Gegnern im 1:00-Shot nur 2 sichtbar |
| Gegnerdichte im Shot | 0–1 | 3:00-Frame: **0 Gegner** (`enemiesInView: 0`, 19 leben) |
| Licht/Stimmung | 2 | ein weicher Orange-Pool (warm 19,6 % vs. Ziel 4,6 %), teal 0 % (Ziel 9,3 %), kein Mondlicht |
| Boden/Props | 2 | > 50 % strukturlose Fläche, Grasbüschel auf schwarzen Rechteckplatten, Teiche als harte schwarze Ellipsen |
| Waffen-/Trefferfeedback | 1 | nicht vorhanden (keine Gegner in Reichweite) |
| Größen vs. ZIELBILD | 2 | Held 16–19 % der Bildhöhe (Zielband 8–10 %), Wolf-Höhe 7,6 % im Band |
| Render-/Stilkonsistenz | 2 | Held bilinear hochskaliert, Props hart pixelig — zwei Pixelgrößen im Bild |
| HUD/Spieler-Sicht | 1 | kein HUD im „Spieler"-Shot |

AD-Urteil: „Held + mind. 3 Gegner sichtbar" **FAIL** (Held ja, Gegner 0);
„AD ≥ 3,5/5" **FAIL** (2,0). Der Offscreen-Fix (72,7 % → 2,5 %) wird als
echter Fortschritt anerkannt, ist im 3:00-Bild aber nicht als Gewinn sichtbar.

**Korrekturen zu AD-Nebenbefunden (geprüft):**

- „VORHER-Baseline fehlt": Der AD-Lauf sah den überschriebenen Evidence-Shot.
  Die Vorher-Bilder wurden danach aus dem K1-Commit neu gebaut und liegen als
  `…-spieler-1m-vorher.png` / `…-3m-vorher.png` im Evidence-Ordner (vorher:
  8 Gegner leben, 0 im Bild).
- „Shot-Seed ≠ Mess-Seed": korrekt und wichtig — der Entry hat den festen Seed
  `SIM_BIND_SEED = 90210` (kein Seed-Parameter in `main.ts`), die Probe misst
  101/202/404. Die Ø-4,18-Zahl beschreibt die Seeds der Probe, nicht den
  3:00-Frame des Entry-Seeds (dort 0 im Bild).
- „Dichte kam aus Überleben, nicht aus Dichte": teilweise richtig und in der
  Tabelle sichtbar — Kills/min 26,4 → 17,9 und `aliveAtEnd` steigt
  (18/44/35). Das Gate fordert ≥ 15 Kills/min (erfüllt), aber der
  Dichte-Gewinn ist eine Mischung aus „mehr Gegner überleben im Feld" und
  „Kills passieren im Bild". Die harte Konsequenz (Kill-Rate sinkt) ist der
  Preis des Waffenmodells und gehört in die Folgeentscheidung.

## Grenzen / Hebel (für die Folgekarte, in dieser Lane NICHT angefasst)

1. **TTK/Dichte am 3:00-Moment:** Ring-Untergrenze ist der Sichtfeldrand
   (`simSource.ts` `spawnRingRadiusPx()`). Hebel A: Rand vergrößern
   (351 → 247, dann TTK ≈ 2,0 s, dafür Popp-in am Bildrand — Entscheidung
   Lead/Dom, K3-Konflikt). Hebel B: Roam-Tempo im Spielermodus senken
   (`BOT_SPEED_PX`, nur `combatMode === "player"`), damit der Schwarm
   aufschließt (Dom: „Test-Charakter zu schnell") — eigener Feel-Hebel.
   Hebel C (Mess-Vertrag): TTK von *Erstkontakt → Tod* statt *Spawn → Tod*
   bewerten; die Spawn-TTK misst bei Nahkampf nur die Anlaufzeit (gemessene
   Treffer bis Tod 1,69, flail-Cooldown 1,1 s ⇒ ~1–2 s echte Kampfzeit).
2. **3:00-Frame des Entry-Seeds (90210) leer, obwohl Ø 4,18 im Bild:** der
   Schwarm läuft hinter dem Roam-Bot; bei 1:00 stehen 6 Gegner im Bild
   (Abnahme-Bild), bei 3:00 0. Seed-Streuung der Probe: 1/3/8 bei 3:00.
   Hebel: Ring/Tempo (siehe 1) oder Sichtfeld größer (Kamera, fremd).
3. **4 von 6 „im Bild" gemessenen Gegnern sind im Render unsichtbar** (AD):
   Frustum-/Depth-Cull oder schwarz-auf-braun — `src/render3d/billboards.ts`
   / `eliteRim.ts` (fremde Claims). Solange das offen ist, ist jede
   Dichte-Zahl nur die halbe Wahrheit.
4. **Gegner-Billboards** (Atlas/Rim/Lesbarkeit) sind weiter der AD-Kritikpunkt
   aus `m11-render3d-entry-spielerkampf` — fremde Dateien, hier nicht angefasst.
5. **Storm-Kette / Laternen-Orbit-Animation** fehlen im Bind-Interim (nur
   Radius-Treffer bzw. `count` Blitze) — bei Bedarf eigene Karte.
6. `SPAWN_RING_RADIUS_MAX_PX = 380` gilt weiter für Bot/Guard-Pfade; eine
   spätere Angleichung braucht eine Rebaseline der gepinnten Spawn-Folge.
7. **Kill-Rate-Kosten:** Kills/min 26,4 → 17,9 (Gate ≥ 15 erfüllt, Seed 202
   einzeln 14,0) — bei einer Ring-/Tempo-Änderung mitmessen.

## Ergebnis der Lane

**Kein `.lane-done`.** Zwei Gates sind rot:

1. **TTK** — mit der vorgeschriebenen Ringformel (351 px) und Nahkampf-Reichweite
   (56 px) ist die Untergrenze ≈ 3,2 s; das Gate verlangt ≤ 2,2 s (Rechnung +
   Messung oben). Der Vorher-Wert 1,62 s war ein Artefakt des Fehlers, den
   diese Lane entfernt.
2. **AD 3:00-Shot** — 2/5, 0 Gegner im Frame (Entry-Seed 90210 ist an dieser
   Stelle ein Tiefpunkt des Schwarm-Zyklus; Ø über 3 Seeds 4,18, bei 1:00
   stehen 6 im Bild).

Geliefert und belegt: Waffenmodell je Waffe (kein 440-px-Homing für
Nahkampf/Puls/Orbit/Blitz), sichtfeldgebundener Spawn-Ring im Spielermodus,
Projektil-Ziel nur im Bild — Offscreen-Kills 72,7 % → 2,5 %, Ø Gegner im Bild
0,13 → 4,18 (Faktor 32), Bot/off bitgleich. Entscheidung über Ring-Rand bzw.
TTK-Metrik und die Gegner-Sichtbarkeit (4 von 6 „im Bild" unsichtbar) liegt
beim Lead.

## Belege / Commits

- K1 `754f3fbe` — Vorher-Probe + Werkzeug
- K2 `e362ee7c` — Waffenmodell je Waffe
- K3 `99b853ca` — Sichtfeld-Ring + Projektil-Ziel im Bild + Probe-Metrik-Fix
- Evidence: `~/games/.evidence/m11-render3d-entry-sicht-dichte/{vorher,nachher}.json`
  + `m11-entry-sicht-dichte-spieler-{1m,3m}.png`
- Tests: `tests/render3d-entry-sicht-dichte.test.ts` (9 Tests), Suite 524
  Dateien / 5540 Tests grün, `tsc` rc=0, `npm run build` rc=0.
