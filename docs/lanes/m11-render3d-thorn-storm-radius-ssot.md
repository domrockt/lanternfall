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

---

## K1 Datentabelle — radius je Stufe + Guard

`src/data/evolution-weapons.ts`:
- `thorn_storm` Stufen 1–8: `radius: 5` ergaenzt (übrige Werte byte-gleich, Diff-Review: nur
  `radius`-Felder + Kommentar).
- `phoenix` Stufen 1–8: `radius: 8` ergaenzt — **deklarativ, bitgleich**: `spawnProjectile`
  nahm fuer phoenix (Spec `undefined`) bisher `w.radius`, und `w.radius` war der Default
  `PROJECTILE_RADIUS_PX = 8` (`simSource.ts:197`), weil die Tabelle kein Feld hatte. Der explizite
  Wert 8 ist genau dieser Default (`effectiveRadius(8) = 8` ohne areaPct) und macht die stille
  Default-Wahrheit sichtbar. Kein Verhalten geaendert.
- `thorn` (Basis) bleibt ohne Radius: `src/data/weapons.ts` ist nicht Claim dieser Lane; der
  v1-Wert 4 liegt weiter in `THORN_SPEC` (`simSource.ts:261`). Als Rest dokumentiert (K3).

**Guard (`tests/thorn-storm-radius-ssot.test.ts`, 4 Tests):** jede `implemented` Evolution mit
Projektil-Basiswaffe (`ember`/`thorn` — die Behaviors, die in `spawnProjectile` muenden) muss auf
**jeder** Stufe `radius > 0` fuehren; Selbstschutz `toEqual(["phoenix","thorn_storm"])`, damit der
Guard nicht leer laeuft. Dazu: thorn_storm = 5 je Stufe, phoenix = 8 je Stufe, Basis-thorn
unberuehrt.

**Vertragsaenderung (begruendet):** `tests/m11-waffen-dauer-mods.test.ts` pinnte die Luecke
ausdruecklich (`OFFENER PUNKT (SSOT-Luecke) … radius toBeUndefined()`). Genau diesen Vertrag
schliesst diese Lane; der Test wurde minimal auf das neue Soll umgestellt (`radius === 5` je Stufe).
Der alte Vertrag stammt aus `docs/lanes/m11-render3d-waffen-dauer-mods.md` (Offener Punkt 2 =
Auftrag dieser Lane). Alle 10 Tests der Datei bleiben gruen.

---

## K2 Sim liest SSOT — `w.radius` statt Spec-Literal

**Aenderung (`src/render3d/simSource.ts`):**
- `THORN_STORM_SPEC` traegt nur noch Flugdaten (`homing: false`, `life: 1.5`) — `radius: 5` ist weg.
- `spawnProjectile`-Spec-Typ: `radius` optional; `p.radius = spec?.radius ?? w.radius`.
  - thorn_storm: kein Spec-Radius → **`w.radius`** = `effectiveRadius(Tabellenradius, agg)`.
  - thorn (Basis): `spec.radius = 4` unveraendert (Tabelle ausserhalb des Claims).
  - ember/phoenix: keine Spec → `w.radius` (unveraendert).
- `grep -c "radius: 5" src/render3d/simSource.ts` = **0** (auch im Kommentar vermieden).

**Nachher-Probe (`nachher.json`, gleiche 10 s, gleicher Aufbau):**

| Variante | hits vorher | hits nachher | `p.radius` vorher | `p.radius` nachher | `w.radius` vorher | `w.radius` nachher |
|---|---|---|---|---|---|---|
| Default (kael, keine Passives) | **125** | **125** | 5 | 5 | 8 | **5** |
| Hourglass L5 (+50 % Flaeche) | 125 | **150** | 5 | **7,5** | 12 | 7,5 |

Determinismus nachher: 125 / 125 (`equal = true`).

**Bewertung:**
- Default-Pfad **bitgleich** (125 Treffer exakt, `p.radius` 5) — Paritaets-Kriterium erfuellt.
- `w.radius` springt sichtbar von 8 (falscher Default) auf 5 (Tabellenwert). Das Projektil benutzte
  schon vorher 5; nur die abgeleitete Groesse ist jetzt korrekt.
- Hourglass L5 aendert sich **absichtlich** (125 → 150): vorher erreichte der Flaechen-Bonus den
  thorn_storm-Trefferradius gar nicht (Spec-Literal). Genau diese stille Umgehung der Tabelle ist
  der Lane-Anlass; der Flaechen-Mod wirkt jetzt wie bei jeder anderen Waffe. Der Default-Pfad (die
  Abnahme-Basis) ist davon nicht betroffen.

---

## K3 Test + Abnahme

`tests/thorn-storm-radius-ssot.test.ts` — **7 Tests, gruen**:
1. Guard: jede `implemented` Projektil-Evo (ember/thorn-Basis) fuehrt `radius > 0` auf jeder Stufe
   (Selbstschutz: Menge ist genau `["phoenix","thorn_storm"]`).
2. `thorn_storm` fuehrt 5 px in allen 8 Stufen.
3. `phoenix` fuehrt 8 px in allen 8 Stufen (deklarativ, bitgleich).
4. Basis-`thorn` bleibt ohne Tabellenradius (`src/data/weapons.ts` nicht Claim).
5. Paritaetsaufbau 1:1 zur Probe: `w.radius = p.radius = Tabellenradius` (Default kael).
6. **10-s-Trefferzahl `=== 125`** — exakt die K0-Baseline, keine Toleranz.
7. `THORN_STORM_SPEC` traegt kein `radius`-Feld mehr (keine zweite Wahrheit); `THORN_SPEC.radius = 4`
   (Basis) gepinnt.

Der Paritaets-Test laeuft in ~0,3 s (Node-Sim-Ticks, kein Browser/flock).

**Zweite Vertragsanpassung (begruendet):** `tests/render3d-waffenparitaet-v1.test.ts` baute ein
synthetisches thorn_storm-Schwert mit `radius: 8` und erwartete den Spec-Radius 5. Nach K2 gilt
`p.radius = w.radius`; das Test-Schwert traegt jetzt den Tabellenwert **5** — die Zusicherung
(`q.radius === 5`, v1 fireThornStorm) bleibt unveraendert. 25/25 Tests der Datei gruen.
Beide Fremddateien sind Testdateien; Produktionscode ausserhalb des Claims wurde **nicht** angefasst.

### Abnahme-Tabelle (Briefing)

| Kriterium | Beleg | Status |
|---|---|---|
| 10-s-Probe Trefferzahl/Treffer-pro-Sekunde exakt wie K0 | `vorher.json` 125 / 12,5 s; `nachher.json` 125 / 12,5 s (Default); Test `=== 125` | **PASS** |
| `grep -c "radius: 5" src/render3d/simSource.ts` = 0 (thorn-Pfad) | `grep -c` = 0 (auch Kommentar ohne Literal) | **PASS** |
| Guard rot, wenn Evo-Stufe ohne Radius dazukommt | Guard-Test 1 (Selbstschutz + je Stufe) | **PASS** |
| Draw-Calls/FPS unveraendert (kein Render-Eingriff) | Diff enthaelt keine Renderdatei (`weaponsVfx/fx/billboards/post/main` unberuehrt); Sim-Radius ist kein Draw-Call-Treiber | **PASS (nicht neu gemessen, kein Renderpfad im Diff)** |
| build/tsc/volle Testsuite gruen | `npm run build` rc=0; `npx vitest run` 578 Dateien, 6258 Tests gruen, 1 skipped | **PASS** |
| Keine Datei ausserhalb `area` geaendert | 2 Testdateien (Contract-Update oben) + Claim-Dateien; kein Produktions-Fremdcode | **PASS (begruendet)** |
| `evolution-weapons.ts`-Werte ausser `radius` unangetastet | Diff: 16 Zeilen, je `radius`-Feld + 3 Kommentarzeilen | **PASS** |

### Offene Punkte (bewusst, nicht erfunden)

- **Basis-`thorn`:** Trefferradius 4 px liegt weiter in `THORN_SPEC` (`simSource.ts:261`), weil die
  Basis-Tabelle `src/data/weapons.ts` nicht Claim dieser Lane ist. Soll derselbe SSOT-Weg dort
  laufen → Folgekarte mit `src/data/weapons.ts` im Claim (dann `THORN_SPEC.radius` entfernen).
- **Hourglass/Aria-Flaechenboni:** wirken jetzt auf den thorn_storm-Trefferradius (125 → 150 Treffer
  in der Probe). Das ist die gewollte Folge der SSOT-Anbindung, keine Regression des Default-Pfads;
  Balance-Auswirkung ist klein (nur Builds mit areaPct > 0) und nicht neu getunt.
- **Probe-Werkzeug eingefroren:** `scripts/m11-thorn-radius-probe.mjs` ist nach der 2-Edit-Regel
  schreibgeschuetzt (Supervisor). Es laeuft unveraendert; kein weiterer Tuning-Bedarf.
