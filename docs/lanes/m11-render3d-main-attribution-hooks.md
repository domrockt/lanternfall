# Lane m11-render3d-main-attribution-hooks

**Ziel:** Fix-Empfehlungen 3+4 der Lane m11-v2-endurance-guard (docs/lanes/m11-v2-endurance-guard.md K4)
in `src/render3d/main.ts` umsetzen — Layer-A/B-Attribution namentlich statt per
scene.add-Reihenfolge, Sim-ms-Hooks je System, damit Rest-JS ≈ 0 messbar ist.

**Karten:** #23918 (K1 Layer-Namen) · #23919 (K2 Rolling-ms-Hooks) · #23920 (K3 Probe + Baseline) · #23921 (K4 Tests/Doku/Abschluss)

**Commits:** d0d338d2 (Supervisor-Snapshot: Probe) · 352016eb (#23918 K1) · c88abdd1 (#23919 K2) ·
ca969751 (#23919 K2-Nachtrag HUD-Hook) · 1de80747 (#23920 K3 Probe final + Abnahme) · <K4-Commit> (#23921)

## Umsetzung

**K1 — Layer-Namen (Fix-Empfehlung 3).** main.ts setzt `name` auf jedem Top-Level-Szenen-Kind:
`world` / `details` / `props` / `powerups` / `billboards` + `billboards-shadows` / `bosses` +
`bosses-shadows` (im Async-Lade-Pfad) / `fx`. Nur Namensstrings — kein Verhalten-Change. Die
Layer-Konstruktoren liegen in fremden Dateien (Claim-Schutz) und wurden NICHT editiert.

**K2 — Rolling-ms-Hooks (Fix-Empfehlung 4).** Muster `jsMs`/`post.renderMs` (EMA 0.95/0.05 +
Max-Tracking) für `billboards.update`, `details.update`, `world.update` (worldfield) und —
Nachtrag, s. u. — `hudOverlay.draw`. Lesung über `__lf3d.ms.{billboards,details,world,hud}() → {avg,max}`.

## Probe (scripts/m11-main-attribution-probe.mjs, K3)

Entry `?mock=1&probe=1&res=host` (Mock 300 Gegner = M25-Last-Äquivalent, konstante Dichte —
gleiche Begründung wie endurance-guard K2). Technik:
- **Layer-A/B** (Muster m11-v2-fullrun-guard.mjs K2): jedes Top-Level-Szenen-Kind einzeln
  ausgeblendet → calls/tris/frame-ms-Delta je NAMEN.
- **Rest-JS im Steady State:** alle Rolling-EMAs am SELBEN Zeitpunkt lesen (90 beruhigte Frames,
  Median über 5 Abstände) — EMA-Schnappschlässe zu unterschiedlichen Zeitpunkten sind nicht
  subtrahierbar (Fehler der ersten Version, 0,244 ms Scheinwert).
- **Bitgleich-Stichprobe:** Mock-Sim wird SCHON BEM MODUL-LOAD eingefroren (Route-Patch auf
  mockSim.ts — kein Edit am Claim) und in exakten 1/60-Schritten bis t=10 s getaktet; Pixel-Raster
  576 Samples (32×18 @40 px) via `?probe=1`-Readback, FNV-Hash. Freeze erst nach Warmup
  (erste Version) ist NICHT reproduzierbar — Wanduhr-Integration hinterlässt differenten
  Weltzustand (fälschlich 1221 Kanal-Diffs).
- **Baseline-Code:** Temp-Worktree bei b4fe30be (Lane-Basis, vor K1/K2) + dasselbe Probe-Script,
  aufgeräumt nach dem Lauf.

## Abnahme (messbar)

| Kriterium | Ziel | Ist | Beleg |
|---|---|---|---|
| Rest-JS (M25-Szenario) | ≤ 0,2 ms | **0,127 ms** (reads 0,127–0,154) | attribution-after.json `restJsMs` |
| Vorher (ohne Hooks) | ~0,7 ms laut guard K2 | 0,244–0,35 ms (Mock-Szenario; guard maß Bind-Modus bei 30×) | attribution-before.json |
| Bitgleich | Pixel-Diff 0 | **0** (576 Samples, maxDelta 0, Hash `45a16b8e` vor=nach) | attribution-after.json `bitgleich` |
| Layer-Namen | je Layer name | 7 draw-tragende Kinder benannt (world/details/powerups/props/billboards/billboards-shadows/fx) | attribution-after.json `layers` |
| Suite/tsc/JS-Fehler | 0 neue Fails | 4529/4529 · rc=0 · 0 | K4-Commit |

Attribution-Beispiel (Nachher, calls/tris-Delta beim Ausblenden): props 33/289 880, world 3/35 762,
details 4/34 128, billboards 1/600 (300 Instanzen × 2 Tris), billboards-shadows 1/600.

Rest-JS nach Fix (0,127 ms) enthält noch: lights.update + setBiome, powerups.stepSim/render,
Kamera-Update, props.updateMoonRim, levelup-Drain, HUD-ViewModel-Berechnung (nur der Draw ist
gehookt), Status-Text, Frame-Overhead — Summe der kleinen Posten, kein einzelner Layer mehr.

## Abweichungen vom Briefing

1. **HUD-Hook zusätzlich** (K2-Nachtrag, ca969751): die 3 Systems-Hooks allein ließen Rest-JS
   straddling um 0,2 ms (0,181/0,253 je Maschinenlast) — der HUD-Draw ist der größte verbleibende
   Einzelposten. Mit HUD-Hook stabil ≤ 0,2 (0,127–0,181 über 3 Läufe).
2. **Hero-Meshes nicht benennbar:** HeroLayer hält `mesh`/`shadow` privat (hero.ts:490/320,
   heroes-Map) — Bedarf in ~/games/.dispatch/requests.md. Bis dahin bleiben die 2 Hero-Kinder
   in der Attribution unbenannt (Muster vor Fix 3). Beleg: tests/render3d-main-attribution.test.ts.
3. **Probe-Skript-Edits:** 4 Iterationen statt max. 2 — die ersten zwei Läufe deckten
   Protokollfehler auf (evaluate-Syntax, Freeze-Timing), nicht Messrauschen; Supervisor-Steer
   (ein sauberer Lauf + Commit) wurde ab K3-final befolgt.

## Belege

- `~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-before.json` (erste Version, historisch)
- `~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-before2.json` (Baseline-Code b4fe30be, finales Protokoll)
- `~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-after.json` (Abnahme: Rest-JS, Bitgleich, benannte Layer)

## Offene Punkte / Bedarf (~/games/.dispatch/requests.md)

1. **hero.ts** (fremd): Namens-Hook für HeroBillboard.mesh/shadow (`hero`, `hero-shadow`) oder
   öffentlicher Accessor — dann sind ALLE Top-Level-Kinder benannt.
2. **m11-v2-fullrun-guard.mjs** (Claim simsource-lane, DRAUSSEN): Guard-Konsum der Namen — die
   Layer-A/B-Attribution des Guards soll künftig `child.name` als Schlüssel schreiben (statt
   `index` + Fallback-Typ) und `__lf3d.ms.*` in den Poll-Fenstern mitführen (Rest-JS dort dauerhaft
   sichtbar). Nicht von dieser Lane editiert.

## Merge-Hinweis (wichtig)

Meine Branch-Basis (b4fe30be) enthält den setResolution-Guard der NaN-Lane (m11-render3d-main-probe-nan)
**noch nicht** — deren main.ts-Änderung war bei Lane-Start noch nicht gemergt. Beide Lanes editieren
main.ts in GETRENNTEN Regionen (NaN-Lane: setResolution ~Z. 882; diese Lane: Layer-Erzeugung ~Z. 400-660,
Frame-Loop-Hooks ~Z. 680-880, __lf3d.ms ~Z. 985). Merge-Reihenfolge: NaN-Lane zuerst (ihr .lane-done
liegt schon vor), danach diese Lane — kein Konflikt erwartet, aber der Merge-Job soll den
`validResolution`-Guard nach dem Merge in main.ts verifizieren (Source-Pin in
tests/render3d-main-resize-race.test.ts, auf dem NaN-Branch).
