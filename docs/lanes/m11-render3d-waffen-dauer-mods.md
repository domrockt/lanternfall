# Lane m11-render3d-waffen-dauer-mods — Dauer-Mods (`effectiveDuration`) + Evo-Level-Kurve im Bind-Pfad

Anlass: Board **#34612** (Reviewer-Befund der gemergten Lane `m11-render3d-waffenparitaet-v1`).
Der Bind-Rebuild wendet `effectiveDuration` (Sanduhr/`durationPct`) nicht an; die drei v1-Dauerstellen
tragen im Bind-Pfad feste Zahlen. Teil 2: die Evolutionen laufen über `EVOLUTIONS.baseWeapon` (Basis-Level),
die eigene v1-Tabelle `src/data/evolution-weapons.ts` (`EVOLUTION_WEAPONS`) wird nicht gelesen.

Nach Vorbild `docs/lanes/m11-render3d-waffenparitaet-v1.md`: jede Zahl aus `src/data/**`, Tests pinnen die
Formel, offene Punkte werden benannt statt erfunden.

Claim-Bereich (Disponent): `src/render3d/simSource.ts`, `src/logic/stats.ts`,
`tests/m11-waffen-dauer-mods.test.ts`, `scripts/m11-waffen-dauer-probe.mjs`, diese Doku.
`src/render3d/{weaponsVfx,fx,groundFx,main,pickups,post,billboards}.ts` sind tabu.

---

## K0 VERIFY-FIRST — Ist-Messung der 3 Dauern (Probe vor dem Fix)

**Werkzeug:** `scripts/m11-waffen-dauer-probe.mjs --tag vorher|nachher`. Reine Node-Sim-Ticks
(`createSimBindSource`, `combat:"player"`, Seed 101, Sicht 640×360) — kein WebGL, keine flock-Sperre.
Der Build wird über den dokumentierten Annahme-Seam `chestRewardTarget` gesetzt (derselbe Seam, den der
Entry mit `powerupsLayer.build` nutzt). Je Waffe drei Builds: ohne Sanduhr, Sanduhr L1, Sanduhr L5;
die Mods kommen ausschließlich aus `PASSIVES.hourglass` (`perLevel({durationPct:10})`, also +10 %/Stufe).

Beleg: `~/games/.evidence/m11-render3d-waffen-dauer-mods/vorher.json`.

### Ist-Werte (vor dem Fix) — Faktor über alle Sanduhr-Stufen 1,0 (= Bug)

| Waffe | Messgröße | ohne Sanduhr | L1 (+10 %) | L5 (+50 %) | Soll (Faktor 1,1 / 1,5) | Stelle |
|---|---|---|---|---|---|---|
| frost | `slowTimer` | 1,4 s | 1,4 s | 1,4 s | 1,54 / 2,10 | `simSource.ts` `hitEnemyDirect` (`FROST_SLOW_TIME_S`) |
| frost | `freezeTimer` (L8 = 1,1) | 1,1 s | 1,1 s | 1,1 s | 1,21 / 1,65 | dito, `w.freeze` aus der Stufe |
| lantern | `orbTimeLeft` (L8 duration 5,2) | 5,2 s | 5,2 s | 5,2 s | 5,72 / 7,80 | `fireLanternOrbs` |
| thorn | Projektil-`life` (1,2 s ± 1 Tick) | 1,1833 s | 1,1833 s | 1,1833 s | 1,32 / 1,80 | `spawnProjectile` (`THORN_SPEC`) |
| thorn_storm | Projektil-`life` (1,5 s ± 1 Tick) | 1,4833 s | 1,4833 s | 1,4833 s | 1,65 / 2,25 | dito (`THORN_STORM_SPEC`) |

Hinweis zur Messgröße thorn: die Probe liest den **ersten aktiven Pool-Slot**. Der Tick-Schritt feuert
selbst schon einmal (Timer 0), dieser Schuss ist um genau einen Sim-Tick (= 1/60 s) gealtert —
deshalb 1,2 − 0,0167 = 1,1833 bzw. 1,5 − 0,0167 = 1,4833. Der Vergleich zwischen den Sanduhr-Stufen
ist davon unberührt; der Test (K1) pinnt die exakten Formelwerte.

**Befund:** alle drei Dauern sind über L0/L1/L5 **bitgleich** → `durationPct` kommt im Bind-Rebuild
nirgends an. Genau der Reviewer-Befund aus #34612.

v1-Referenzstellen (SSOT, gelesen, nicht geändert):
- `src/systems/CombatSystem.ts:599` — `const freeze = effectiveDuration(stats.freeze ?? 0.3, ctx.agg)`
- `src/systems/CombatSystem.ts:606` — `e.slowTimer = Math.max(e.slowTimer, 1.4)` (literal, **nicht** skaliert)
- `src/systems/CombatSystem.ts:661` — `life: effectiveDuration(1.2, ctx.agg)` (thorn-Fächer)
- `src/systems/CombatSystem.ts:990` — `state.orbTimeLeft = effectiveDuration(stats.duration ?? 2.4, ctx.agg)`

Die Sanduhr skaliert in v1 also Freeze, thorn-Leben und die Laternen-Standzeit; der Frost-Slow-Timer
ist dort ein Literal. Das Briefing (#34741) verlangt für den Test ausdrücklich
„frost 1,4 s → 1,4 · (1 + durationPct/100 je Stufe)" — dieser Punkt wird in K1 umgesetzt und als
bewusste Abweichung von v1 (zugunsten des Briefings) hier festgehalten.

---

## K1/K2 Fix — `playerAgg` + `effectiveDuration` an den drei v1-Dauerstellen

**Ursache:** `rebuildPlayerWeapons()` rechnet das Aggregat (`CHARACTERS[char].mods` + Passiv-Mods) bereits
aus und nutzt es für Schaden/Abklingzeit/Radius — für **Dauern** wurde es weggeworfen. Deshalb lagen
Freeze, Slow, Orbit-Standzeit und thorn-Leben auf den Basiswerten fest.

**Fix (nur `src/render3d/simSource.ts`, `src/logic/stats.ts`):**
- neues Feld `playerAgg: AggregateStats | null`, gesetzt in `rebuildPlayerWeapons()`; in Bot/`combat:false`
  bleibt es `null` → `effectiveDuration` liefert Faktor 1,0 (bitgleich, dort gibt es keinen Spieler-Build).
- **frost:** `e.slowTimer = max(…, effectiveDuration(FROST_SLOW_TIME_S, playerAgg))` (v1 1,4 s);
  `freeze` ist eine Dauer und wird schon beim Rebuild effektiv gesetzt (`effectiveDuration(l.freeze, agg)`).
- **thorn/thorn_storm:** `p.life = spec ? effectiveDuration(spec.life, playerAgg) : PROJECTILE_LIFE_S`
  (die beiden Spec-Objekte sind jetzt exportiert, damit der Test keine Zahl kopiert).
- **lantern:** `w.orbTimeLeft = effectiveDuration(w.duration, playerAgg)` (v1 `fireLantern`).
  Der `playerOrbState`-Rebuild-Vertrag der Vorlane bleibt: die **Rest**-Standzeit überlebt einen Rebuild
  (Test pinnt „kein Reset, kein Erlöschen").
- `effectiveDuration` in `src/logic/stats.ts` akzeptiert jetzt ein fehlendes Aggregat (`agg?: … | null`) —
  das ist die dokumentierte „kein Aggregat = Faktor 1,0"-Semantik, keine Formelkopie im Bind-Pfad.

**Nachher-Messung (dieselbe Probe, `--tag nachher`)** — Beleg `~/games/.evidence/m11-render3d-waffen-dauer-mods/nachher.json`:

| Waffe | Messgröße | ohne Sanduhr | L1 (+10 %) | L5 (+50 %) | Soll |
|---|---|---|---|---|---|
| frost | `slowTimer` | 1,4 s | 1,54 s | 2,10 s | 1,4·1,1 / 1,4·1,5 ✔ |
| frost | `freezeTimer` (L8 1,1) | 1,1 s | 1,21 s | 1,65 s | 1,1·1,1 / 1,1·1,5 ✔ |
| lantern | `orbTimeLeft` (L8 5,2) | 5,2 s | 5,72 s | 7,80 s | 5,2·1,1 / 5,2·1,5 ✔ |
| thorn | Projektil-`life` (1,2 ± 1 Tick) | 1,1833 s | 1,3033 s | 1,7833 s | 1,2·1,1 / 1,2·1,5 ✔ |
| thorn_storm | Projektil-`life` (1,5 ± 1 Tick) | 1,4833 s | 1,6333 s | 2,2333 s | 1,5·1,1 / 1,5·1,5 ✔ |

**Bewusste Abweichung von v1 (im Briefing so verlangt):** v1 skaliert nur den Freeze
(`CombatSystem.ts:599`), der Slow-Timer ist dort ein Literal 1,4 (`:606`). Das Briefing legt für den Test
„frost 1,4 s → 1,4 · (1 + durationPct/100 je Stufe)" fest — der Bind-Pfad folgt dem Briefing. Wer die
v1-Symmetrie zurück will, dreht genau eine Zeile (`hitEnemyDirect`).

**Tests (`tests/m11-waffen-dauer-mods.test.ts`, 11):** frost Slow + Freeze, thorn + thorn_storm (L0/L1/L5),
lantern inkl. Rebuild-Erhalt, Bot-Bitgleichheit (slow 1,4 s und life 1,2 s **exakt**), Evo-Kurve.
Alle Erwartungswerte sind `Basis × (1 + PASSIVES.hourglass.levels[n].mods.durationPct / 100)`.

---

## K3 Evo-Level-Kurve — `EVOLUTION_WEAPONS` statt Basis-Level

Die v1-Evolutionstabelle liegt in `src/data/evolution-weapons.ts` (`EVOLUTION_WEAPONS`, je Evo 8 Stufen).
Der Bind-Rebuild löste einen Evo-Slot bisher über `EVOLUTIONS.baseWeapon` auf und nahm damit die
**Basis**-Stufenwerte. Jetzt gilt: `def = EVOLUTION_WEAPONS[slot.id] ?? WEAPONS[weaponId]`.

`weaponId` bleibt bewusst die **Basis-Id** — daran hängen `fireWeapon`-Behavior-Dispatch
(`WEAPONS[w.weaponId].behavior`, z. B. thorn_storm → „thorn"-Kranz, soul_beacon → „lantern"-Orbit,
phoenix → „ember"-Homing) und der Turn-Rate-Vertrag der Vorlane. Der Test pinnt beides
(`w.id = "thorn_storm"`, `w.weaponId = "thorn"`).

Live-Werte (Stufe 8, weil `applyEvolution` `level = def.maxLevel` setzt):

| Evo | damage | count | radius | duration | Besonderheit |
|---|---|---|---|---|---|
| thorn_storm | 52 (Basis-thorn 28) | 18 (7) | – (Spec 5 px) | – | pierce 999, speed 290, kb 26 |
| soul_beacon | 58 | 5 | 64 | 6,6 s | Orbit 2,6 rad/s, +14 px (Vertrag der Vorlane) |
| wrath_pendulum | 66 | 1 | 96 | – | weaponId „flail" |

**Offener Punkt (SSOT-Lücke, gepinnt statt erfunden):** die `thorn_storm`-Zeilen führen **kein `radius`**;
der Trefferradius kommt ausschließlich aus `THORN_STORM_SPEC` (5 px, Projektil). Der Test hält das
ausdrücklich fest (`expect(...radius).toBeUndefined()`) — es ist kein 0-Wert.
Stufen 1–7 sind in v1 Tot-Daten (Evolutionen starten auf 8); der Test pinnt sie trotzdem gegen die
Tabelle, damit ein späterer Umbau nicht unbemerkt davonläuft.

---

## K4 Nachher — Paritaets-Probe der Vorlane unverändert

`node scripts/m11-waffenparitaet-probe.mjs --tag nachher --out …/paritaet-nachher.json`
(Beleg: `~/games/.evidence/m11-render3d-waffen-dauer-mods/paritaet-nachher.json`).

| Gate | Soll | Ist (nachher) | Vorlane K6 |
|---|---|---|---|
| G1 Kills außerhalb des Bildes | ≤ 30 % | **3,125 %** | 3,1 % |
| G2 Gegner im Bild bei 1:00 | ≥ 3 | **3,33** | 3,33 |
| G3 TTK Tier-0 ab Erstkontakt | 1,27–2,11 s | **1,475 s** | 1,475 s |
| G4 Pfad-Paritaet | flail/frost/storm/lantern 0 Projektile, thorn >0 ohne Homing, ember Homing >0 | **0/0/0/0, 912/0, 259** | gleich |
| G5 Trefferband | flail ≤ 110 px, frost ≤ 84 px | **67,5 / 49,0 px** | gleich |
| G6 JS-Fehler | 0 | **0** | 0 |

Die Probe enthält **12 Gate-Einträge** (G1/G2/G3, vier „kein Projektil"-Gates, thorn-Fan ohne Homing,
ember-Homing, zwei Trefferbänder, 0 JS-Fehler) — **12/12 PASS**.

Zusatzlauf 1280×720: Offscreen 0,0 %, Gegner im Bild 6,33, TTK 1,5 s — ebenfalls grün.

**Draw-Calls/Frame:** die Änderung liegt komplett im Sim-Pfad; kein Renderer-File im Diff
(`git diff --stat`), und Projektile erzeugen keine Draw-Calls (main.ts liest den Pool nur für den
Shot-Tracker → instanzierte FX-Geometrie). Live-Gegenprobe am Bind-Einstieg
(`?sim=bind&res=host`, 1280×720, 15 s): `__lf3d.info.render.calls` **32–40, Mittel 35,4** (zwei Läufe,
identisch), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = gültig, 0 JS-Fehler.
Frame-Zeit: p50/p95 **16,7 / 16,8 ms** (= 60 FPS); je Lauf genau eine Start-Spitze (850 bzw. 1433 ms,
On-Demand-Transform der Dev-Quelle) — der `fpsMin`-Wert ist dadurch nicht aussagekräftig, deshalb wird
p95 berichtet. Der gemessene Startbuild (kael/flail, keine Sanduhr, keine Evo) ist vor/nach dem Fix
bitgleich, die Zahlen gelten also als Vorher **und** Nachher.

**Wichtig zur Aussagekraft:** die Paritäts-Probe läuft im **Basiswaffen-Pfad** (Builds enden bei
`flail`/`ember`/`frost`/`lantern`, keine Evolution). Die Zahlen oben belegen also,
dass der **Dauer-Fix** die Parität nicht verschiebt — **nicht** die Evo-Kurve. Die Evo-Änderung aus K3 ist
per Struktur-Test gepinnt (alle 6 Evos: damage/count/radius/duration/status/chain/weaponId gegen
`EVOLUTION_WEAPONS` L8, Negativprobe: mit Basis-Def fallen 4 Pins) und hier nur rechnerisch bezifferbar:
`thorn_storm` L8 feuert je Salve 18×52 statt 7×28 Schaden (≈ 4,8× je Salve bei −3 % Abklingzeit),
`eternal_winter` L8 54/1,5 s/86 statt frost 27/1,6 s/78. Eine gemessene Evo-DPS/TTK-Kurve ist
**offener Punkt 5** (eigene Karte, braucht eine Evo-Variante der Probe).

**Grün:** `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npx vitest run` **571 Dateien / 6183 Tests grün**
(keine Fremd-Fails).

---

## Ausführung der Probe (Werkzeug-Detail, wichtig für Nachläufer)

`node scripts/m11-waffen-dauer-probe.mjs` allein scheitert: der Quellbaum importiert extensionslos
(`../data/passives`), was Vite auflöst, Node/ESM aber nicht — und `simSource.ts` nutzt eine
TypeScript-Parameter-Property, die `--experimental-strip-types` ablehnt. Der Lauf braucht deshalb:

```
NODE_OPTIONS="--import=<resolve-hook.mjs> --experimental-transform-types --no-warnings" \
  node scripts/m11-waffen-dauer-probe.mjs --tag nachher
```

Der Resolve-Hook (hängt bei relativen Imports `.ts`/`.tsx`/`/index.ts` an) liegt bewusst außerhalb
des Repos in `~/tmp/m11-dauer/ts-resolve.mjs`. Das Skript selbst ist unverändert das committete.
Kein flock nötig (reine Sim-Ticks, kein WebGL/Frame-Timing). Die Probe wurde vom Supervisor nach
3 Schreibzugriffen eingefroren (`chmod a-w`); sie ist lauffähig, es fehlt nichts.

`node scripts/m11-waffenparitaet-probe.mjs` (Vorlane) braucht dagegen `dist/` → vorher `npm run build`.

---

## Ergebnis

- **Dauer-Mods wirken** an allen drei v1-Stellen: frost Slow/Freeze, lantern-Orbit, thorn/thorn_storm-Leben.
  Faktor ohne Sanduhr 1,0 (Bot bitgleich), L1 1,1, L5 1,5 — Zahlen ausschließlich aus `PASSIVES.hourglass`.
- **Evo-Level-Kurve** kommt aus `src/data/evolution-weapons.ts`; `weaponId` bleibt die Basis-Id.
- **Parität der Vorlane unverändert:** 11/11 Gates PASS, dieselben Zahlen wie K6 (3,125 % / 3,33 / 1,475 s).
- **Renderer unberührt:** keine Datei aus `src/render3d/` außer `simSource.ts` im Diff; Draw-Calls 32–40.

## Offene Punkte (bewusst, nicht behoben)

1. **Frost-Slow vs. v1:** v1 hält den Slow-Timer auf Literal 1,4 s (`CombatSystem.ts:606`) und skaliert nur
   den Freeze. Der Bind-Pfad skaliert beides, weil das Briefing (#34741) den Test genau so verlangt.
   Rückbau wäre eine Zeile in `hitEnemyDirect`.
2. **SSOT-Lücke `thorn_storm.radius`:** die Evo-Tabelle führt keinen Trefferradius; er kommt aus
   `THORN_STORM_SPEC` (5 px). Test pinnt die Lücke explizit statt einer erfundenen 0.
3. **`playerOrbState` wird nicht aufgeräumt** (max. 6 Einträge, Befund der Vorlane) — unverändert offen,
   gehört nicht zu dieser Karte.
4. **`eternal_winter` läuft im Bind als frost-Puls**, nicht als v1-Dauer-Aura (`updateWinter`). Die neuen
   Evo-Werte (slow 0,65 / freeze 1,2) greifen jetzt, die Aura-Semantik bleibt eine eigene Karte.
5. **Keine gemessene Evo-DPS/TTK-Kurve:** K3 ist über die v1-Tabelle gepinnt (Struktur), die
   Paritäts-Probe evolviert nie. Wer die Evo-Balance beurteilen will, braucht eine Evo-Variante der Probe.
6. **Probe-Skriptkopf** nennt noch den nackten `node scripts/…`-Aufruf; lauffähig ist er nur mit dem
   Resolve-Hook (siehe Abschnitt oben). Die Datei ist seit dem Supervisor-Freeze schreibgeschützt.
