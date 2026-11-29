# Lane m11-scene-folgeabnahme — Folgeabnahme 3D-Szene auf gemergtem main (2026-11-29)

Owner: coder (Abnahme-Job, keine Spielcode-Änderung). Kontrolle: art-director (harte
v2-Kriterien, ≥ 4/5 je Shot), Nachabnahme-Regel Lead 2026-11-27 (Merge nach wartender
Abnahme → eigene Nachabnahme).
Karten: #18642 (K1), #18643 (K2), #18644 (K3), #18645 (K4). Ausgegeben aus dem
reservierten Block #18602–#18621 (Disponent); Board-Vergabe läuft global, faktische
IDs #18642–#18645.

## Anlass / Vorbedingungen

Die Vorabnahme (m11-render3d-scene-abnahme, art-director Runde 2 PASS qualifiziert,
Noten 3,5/3/3/3,5) forderte eine **Folgeabnahme nach Merge** von hero-billboard +
player-light + bone-minsize + atlas-humanoid-classes. Alle vier Vorbedingungen sind
in main gemergt (77fcfa9d, 85a50600, ebfd3daf, c938a314), dazu scene-abnahme und
propsgltf-ruinen. Kein Doppelbau: kein anderer Folgeabnahme-Job vorhanden
(Disponent-Lauf 07:4xZ geprüft).

## K1 — Probe + Shots (Karte #18642)

Skript `scripts/m11-scene-folgeabnahme-probe.mjs` (Muster m11-render3d-scene-probe.mjs,
1:1 übernommen; Unterschiede: 5. Shot „kontakt", nearBlackPct-Metrik, Output-Pfade).
ECHTER Game-Entry `render3d/index.html?res=host&sim=bind` (Seed 90210), native
1280×720 1:1. Shots: `shots/abnahme/m11-scene-folgeabnahme-{gameentry,nah,
uebersicht,ufer,kontakt}.png`. Kontakt-Shot: Game-Kamera am Sim-Spieler nach 45 s
Echtzeit-Settle — die gebundene Sim konvergiert Gegner von selbst auf den Spieler
(kein Spawn-Hook im render3d-Entry; Spielcode-Änderung in dieser Lane verboten).

**Probe-Lauf 1 (rc=0, Beleg `~/games/.evidence/m11-scene-folgeabnahme/folgeabnahme.json`
+ probe-run1.log):**

| Shot | lumaMean | nearBlackPct | nearWhitePct | Michelson |
|---|---|---|---|---|
| gameentry | **53,32** | 0,57 | 0,12 | 0,6874 |
| nah | 60,44 | 3,89 | 0,49 | 0,9901 |
| uebersicht | 44,96 | 0,25 | 0,02 | 0,5117 |
| ufer | 34,12 | 0,28 | 0,02 | 0,7493 |
| kontakt | 53,26 | 2,05 | 0,19 | 0,8942 |

Harte Kriterien (K2-Messanteil):
- **Renderer-String: „ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)"**
  — iGPU gültig, kein SwiftShader ✓
- **0 JS-Fehler** (pageerror/console-error im JSON `errors: []`) ✓
- gameentry lumaMean 53,32 ≤ 110 ✓ (Bezug Vorabnahme R2: 63,65 — jetzt dunkler)
- nearBlackPct ≤ 3,89 % überall; schwarze Flächen nicht messbar auffällig,
  Sichtprüfung durch art-director ✓/✗
- Timer sichtbar (HUD „00:02/00:55"-Anzeige in allen Shots), Gegner sichtbar ✓
- Szenen-Zustand: Atlas `baked: true, real: [30 Typen], fallback: []`; Props
  56 GLB-Instanzen, `failed: []` (fallback nur ruin_fence, wie Vorabnahme);
  Billboard-Instanzen 1024; Bosse 3 gespawnt (Slots 0/1/3), sichtbar.

## K2 — art-director-Abnahme (Karte #18643) — LÄUFT

Runde 1 angefragt (5 Shots, Note ≥ 4 je Shot; max. 2 Runden, 3-FAIL-Regel =
keine 3. Runde). Urteil wird hier eingetragen.

## K3 — Regressionstests (Karte #18644) — GRÜN

- `npx tsc --noEmit`: rc=0 ✓ (Log `~/tmp/m11-scene-folgeabnahme-tsc.log`)
- Test-Suite: **327 Dateien / 3509 Tests grün, 64 s, keine Flakes** ✓
  (Log `~/tmp/m11-scene-folgeabnahme-vitest-full.log`)
- `tests/render3d-scene-abnahme.test.ts`: 6/6 grün ✓ (isoliert 447 ms)

## Belege

- `~/games/.evidence/m11-scene-folgeabnahme/folgeabnahme.json` (Probe-JSON:
  Metriken, Renderer-String, Atlas-/Props-/Boss-Status, 0 errors)
- `~/games/.evidence/m11-scene-folgeabnahme/probe-run1.log`
- `shots/abnahme/m11-scene-folgeabnahme-*.png` (in git, explizit added)

## Offene Punkte

- (wird nach art-director-Urteil ergänzt)
