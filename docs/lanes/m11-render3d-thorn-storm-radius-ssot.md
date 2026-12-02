# Lane m11-render3d-thorn-storm-radius-ssot — Trefferradius als SSOT (Evo-Tabelle)

Anlass: Offener Punkt 2 der gemergten Lane `docs/lanes/m11-render3d-waffen-dauer-mods.md`.
`src/data/evolution-weapons.ts` fuehrt fuer `thorn_storm` (Stufen 1–8) **keinen Trefferradius**;
der Sim-Pfad zieht ihn aus dem Literal `THORN_STORM_SPEC.radius = 5`
(`src/render3d/simSource.ts:271`) — eine zweite, ungetestete Wahrheit. Jede spaetere
Evo-Tuning-Aenderung (Radius-Upgrades, Item-Skalierung) laeuft still an der Tabelle vorbei.

Claim-Bereich (Disponent): `src/data/evolution-weapons.ts`, `src/render3d/simSource.ts`,
`tests/thorn-storm-radius-ssot.test.ts`, `scripts/m11-thorn-radius-probe.mjs`, diese Doku, `.lane-done`.

---

## K0 VERIFY-FIRST — Ist-Radius je Stufe + Baseline-Probe

**Werkzeug:** `scripts/m11-thorn-radius-probe.mjs --tag vorher|nachher`. Reine Node-Sim-Ticks
(`createSimBindSource(101, {combat:"player"})`, Default-Charakter `kael`, keine Passives),
10 Sim-Sekunden = 600 Ticks à 1/60 s, `thorn_storm` auf L8, 12 stehende Gegner (`bogzombie`,
HP gepinnt) im Ring bei 56 px. Gezaehlt werden die ueberlebten Treffer ueber den HIT-Sink
(`addHitSink` → `onSimHit`) — dieselbe Zahl, die der Fx-Pfad konsumiert. Kein WebGL, keine
flock-Sperre.
Beleg: `~/games/.evidence/m11-render3d-thorn-storm-radius-ssot/vorher.json`.

> Node 22.14 loest die extensionlosen TS-Imports in `src/**` nicht auf; das Skript buendelt sich
> deshalb beim ersten Aufruf mit `rolldown` (vite 8) nach
> `~/tmp/m11-render3d-thorn-storm-radius-ssot/thorn-radius-probe.bundle.mjs` und startet den
> Bundel-Lauf. Aufruf bleibt `node scripts/m11-thorn-radius-probe.mjs --tag vorher`.

### Ist-Radius je `thorn_storm`-Stufe (vor dem Fix)

| Stufe | damage | cooldown | count | pierce | speed | knockback | **radius** |
|---|---|---|---|---|---|---|---|
| 1 | 26 | 0,9 | 10 | 999 | 250 | 18 | — (kein Feld) |
| 2 | 29 | 0,86 | 11 | 999 | 255 | 19 | — |
| 3 | 32 | 0,82 | 12 | 999 | 260 | 20 | — |
| 4 | 35 | 0,78 | 13 | 999 | 265 | 21 | — |
| 5 | 38 | 0,74 | 14 | 999 | 270 | 22 | — |
| 6 | 42 | 0,70 | 15 | 999 | 275 | 23 | — |
| 7 | 46 | 0,66 | 16 | 999 | 280 | 24 | — |
| 8 | 52 | 0,60 | 18 | 999 | 290 | 26 | — |

Quelle: `src/data/evolution-weapons.ts:89-97` (`thorn_storm.levels`), Spalte `radius` in **keiner**
Zeile. Der effektive Trefferradius kommt aus `THORN_STORM_SPEC.radius = 5`
(`src/render3d/simSource.ts:268-272`), gesetzt in `spawnProjectile` (`simSource.ts:2234`
`p.radius = spec ? spec.radius : w.radius`) via `fireThornFan` (`simSource.ts:2059`). Konstante
ueber alle Stufen: **5 px**.

### Weitere Fundstellen (Ist)

| Stelle | Wert | Befund |
|---|---|---|
| `simSource.ts:271` | `THORN_STORM_SPEC.radius: 5` | zweite Wahrheit, ungetestet |
| `simSource.ts:261` | `THORN_SPEC.radius: THORN_PROJECTILE_RADIUS_PX` (= 4, `:246`) | Basis-`thorn` — Spec-Literal |
| `simSource.ts:197` | `PROJECTILE_RADIUS_PX = 8` | Default fuer Waffen **ohne** `radius` |
| `simSource.ts:1576` | `radius: effectiveRadius(l.radius ?? 8, agg)` | `w.radius` = was die Tabelle hergibt |
| `simSource.ts:2234` | `p.radius = spec ? spec.radius : w.radius` | thorn/thorn_storm umgehen `w.radius` |

**Die Luecke ist messbar:** `w.radius` ist fuer `thorn_storm` heute 8 (Default, weil kein
Tabellenfeld), das Projektil trifft aber mit `spec.radius` 5. Mit Hourglass L5 (`areaPct` 50 %)
steigt `w.radius` auf 12 — der **Trefferradius bleibt 5**. Item-Flaechenboni erreichen den
thorn_storm-Treffer also gar nicht.

### Baseline (10 s, Default-Pfad, vor dem Fix) — `vorher.json`

| Variante | hits | hits/s | `p.radius` (Treffer) | `w.radius` (Tabelle) |
|---|---|---|---|---|
| Default (kael, keine Passives) | **125** | 12,5 | 5 | 8 |
| Hourglass L5 (+50 % Flaeche) | **125** | 12,5 | 5 | 12 |

Determinismus: Lauf 1 = 125, Lauf 2 = 125 (`determinism.equal = true`).
Hinweis: der Default-Pfad hat `areaPct = 0` (kael hat keinen Flaechen-Mod) — deshalb bleibt der
Projektil-Radius nach dem Umbau bei 5 und die Trefferzahl muss **exakt 125** bleiben (Bitgleich-Pin).
Die Hourglass-Zeile ist der Beleg der SSOT-Luecke, nicht das Paritaets-Kriterium.
