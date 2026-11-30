# Lane m11-sim-kartenrand-oob-e2e

**Auftrag (Dom 17:05Z Punkt 2, P0/P1, verbindlich):** "Kein Out-of-bounds: Held UND
Gegner werden an der Barriere gestoppt (Sim-Kollision = Barriere-Geometrie).
Test: Autoplay/Testheld 10 min an der Kante entlanglaufen -> nie außerhalb, nie
in der Klippe." Diese E2E-Prüfung existierte als dauerhafter Guard NICHT.

Karten: #25492 (K1 E2E-Probe) · #25493 (K2 Guard-Test) · #25494 (K4 Belege).
K3 (Fix) **entfällt** — Verify-first PASS, kein OOB belegt, kein src-Edit nötig.

## K1 — E2E-Probe (scripts/m11-kartenrand-oob-e2e.mjs), PASS

Messaufbau (Muster m11-simsource-clamp-probe.mjs):
- **Phase A (Zahlen):** Probe-Seite mit `createSimBindSource()` — der echte
  Spielerpfad des ?r=three-Spiels (Held über `stepPlayerMovement`, Gegner über
  `stepEnemyMovement`, Spawns über die Bind-Quelle). Testheld = AutoPlay-Bot
  mit **Halt-an-der-Kante-Steuerung** (beyond-edge-**Eingangsposition** je
  Tick: `src.px/py` wird je Tick AUF das Ziel jenseits der Grenze gesetzt,
  nicht akkumulierend gelaufen — geprüft wird, dass die SIM die Ist-Position
  an der Barriere stoppt; Reviewer-Anmerkung präzisiert): 8 Etappen je 4500
  Ticks = 36 000 Ticks
  = **10 min Sim** — 4 Kanten-Etappen (Kommando **beyond** die Sim-Grenze,
  die Sim muss an der Barriere stoppen) + 4 Diagonal-Etappen (Schräglauf in
  jede Ecke hinein). Ist-Position je Tick (Held) bzw. je 30 Ticks (alle
  lebenden Gegner + Bosse); Spawn-Monitor umgezielt `spawnAt`/`spawnBossAt`.
- **Phase B (Sichtbelege):** echte 3D-Szene `?mock=1` + `sight.setPose`
  (Muster m11-simsource-clamp-shots.mjs; in sim=bind greifen die Sight-Hooks
  nicht — der OOB-Beweis ist numerisch aus Phase A). Held an N/O/S/W-Kante im
  Spiel-Kamera-Frame, Barriere sichtbar.

**Ergebnis (Beleg: `~/games/.evidence/m11-sim-kartenrand-oob-e2e/kartenrand-oob-e2e.json`):**

| Signal | Wert |
|---|---|
| Held OOB-Frames | **0 / 36 000 Ticks** |
| Held-Bounds | [10.0, 4086.0] px = **[0.313, 127.688] m** = Sim-Grenze, alle 4 Grenzen exakt berührt |
| Gegner OOB | 0 (157 518 Samples, Bounds [10, 4086] px) |
| Bosse OOB | 0 (600 Samples) |
| Spawn-OOB | 0 / 460 Spawns |
| Renderer (Phase B) | `Mesa Intel(R) Graphics (RPL-S)` — gültig, kein SwiftShader |

Sichtbelege (K4): `shots/abnahme/m11-kartenrand-oob-kante-{o,n,w,s}.png` —
Held steht exakt an der Barriere-Innenkante (127,68 m bzw. 0,32 m), dahinter
Kulisse (Totwald) hinter der Felsmauer. N-Shot zeigt die Barriere am klarsten
(Felsmauer + Laternenlicht); W/S sind nachtseitig dunkel (S-Kante-Optik =
offenes Thema der Lane m11-render3d-kulisse-fix-sued, hier nicht Gegenstand).

## K2 — Guard-Test (tests/kartenrand-oob.test.ts), PASS

Verkürzte, deterministische Variante (1 min Sim, 8 Etappen, gleiche Steuerung
bitgleich zur Probe): 0 OOB-Frames (Held je Tick, Gegner/Bosse gesampelt,
Spawns alle), alle 4 Grenzen exakt berührt, plus Gegenprobe, die belegt, dass
das Steuerungskommando wirklich BEYOND die Grenze liegt (ohne Sim-Clamp wäre
jeder Tick ein OOB-Frame).

**Gates:** `npx vitest run tests/kartenrand-oob.test.ts` 2/2 grün ·
`npx tsc --noEmit` rc=0 · `npm test` **4785/4785** (471 Dateien) ·
`npm run build` rc=0.

## Ergebnis / Bilanz

- **Verify-first PASS:** Der OOB-Schutz ist auf dem Spielerpfad (Held) UND
  Gegnerpfad (Bewegung, Knockback, Spawns, Bosse) über die E2E-Kette belegt
  wirksam. Kein Fix nötig (K3 entfällt), `src/sim/systems-movement.ts` nicht
  angefasst.
- Dauerhafter Guard verankert: der Dom-Test (10 min Kantenlauf) läuft jetzt
  als Probe-Skript (Vollvariante) + Vitest-Guard ( verkürzt, jede Suite).
- Kontext zur Grenze: Sim-Clamp [10, 4086] px = [0.3125, 127.6875] m (SSOT,
  Lane m11-sim-kartenrand-kollision); Barriere-Innenkante = Sim-Grenze
  (Lane m11-render3d-kartenrand-kulisse). Beide Vor-Lanen sind hier eingeflossen.
