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

## K2 — art-director-Abnahme (Karte #18643) — FAIL (2 Runden, verbindlich)

Beide Runden: 5 Shots (1280×720 nativ), 2× nearest + Detail-Crops, Gegenvergleich
mit den Vorabnahme-R2-Shots. Urteile vollständig im Subagenten-Verlauf; hier die
verbindliche Runde-2-Tabelle (Runde 1 in Klammern):

| Shot | Note R2 (R1) | PASS/FAIL | Befund (R2) |
|---|---|---|---|
| gameentry (Pflicht) | **2** (2) | FAIL | Held nicht lesbar (Lichtpool verdeckt, Dither-Schachbrett + Treppenstufen-Kante); Boden Taggrün |
| nah | **3** (2) | FAIL | Muss 5 verifiziert: Boss-Blockade weg, Spieler über Laterne/Lichtpool lokalisierbar, Zaun-Prop lesbar; Held-Sprite selbst unsichtbar (Muss 2), Boden Taggrün (Muss 1) |
| uebersicht | **3** (3) | FAIL | Nacht ok, Props lesbar aber entfärbt blassgrau (Muss 3); < 10 Gegner erkennbar trotz 1024 (Muss 4) |
| ufer | **3** (3) | FAIL | Torbogen-Fix hält ✓; Props entfärbt (Muss 3), Gegner nicht erkennbar (Muss 4), Wasser strukturlos |
| kontakt | **3** (3) | FAIL | ≥ 3 Gegnertypen lesbar ✓ (bone-minsize nah wirkt); Boden Taggrün (Muss 1), Spieler im Kampf nicht sichtbar |

**Gesamturteil: FAIL** (K1 verlangt ≥ 4 je Shot; bester Wert 3). 2 Runden verbraucht,
3-FAIL-Regel: keine 3. Runde.

**Lane-eigener Muss 5 (Probe-Skript) = umgesetzt und verifiziert:** Boss-Debug-Spawns
[0,1,3] erfolgen jetzt NACH dem nah-Shot; nah 2 → 3. Das ist die einzige messbare
Verbesserung — die vier bildwirksamen Mängel betreffen Spielcode, den diese Lane
nicht ändern darf.

### Fix-Empfehlungen für separate Fix-Jobs (Lead/Dora legt an — KEIN zweiter Abnahme-Job)

| Muss | Datei | Hebel | Erwarteter Gewinn |
|---|---|---|---|
| 1 Taggrün → Moor-Nacht (gameentry/nah/kontakt) | `src/render3d/terrain.ts` (BIOME_TINTS, PAL[30]/[31] marsh, Z. 50–51) + Biom-Splat; `src/render3d/lights.ts` (Hemisphere-Sky-/Boden-Tints, Z. 228–230) | Dunklere, entsättigte, kühle Moor-Tints (×~0,6 Helligkeit) statt hellem marshLight | gameentry/nah/kontakt auf 4; Nacht-Lesbarkeit in allen Nah-Shots |
| 2 Held vs. Lichtpool (gameentry/nah) | `src/render3d/lights.ts` (Player-Light-Pool: Radius, Innen-Alpha, Dither-Stufen) + Render-Order gegenüber `src/render3d/hero.ts` | Pool kleiner/weicher, Held-Billboard über dem Decal | Held-Silhouette lesbar → Pflicht-Shot gameentry erfüllbar |
| 3 Prop-Entfärbung (uebersicht/ufer) | `src/render3d/props.ts` / `propsGltf.ts` (Material-Ambient/Nebel-Anteil der GLB-Props, Laterne-Akzente wirken lassen) | dunkle Grundtönung + warme Lichtseite behalten | Props lesen sich als Nacht-Objekte |
| 4 bone-minsize an Kameradistanz (uebersicht/ufer) | `src/render3d/billboards.ts` (min. Screen-Größe an Kameradistanz koppeln) | Gegner auch in Weit-Shots ≥ ~2–3 px | „1024 Gegner" im Bild glaubwürdig |

Nach Umsetzung der Fix-Jobs: erneute Folgeabnahme mit frischen Shots (Kriterium
≥ 4 je Shot bleibt bestehen).

## K3 — Regressionstests (Karte #18644) — GRÜN

- `npx tsc --noEmit`: rc=0 ✓ (Log `~/tmp/m11-scene-folgeabnahme-tsc.log`)
- Test-Suite: **327 Dateien / 3509 Tests grün, 64 s** ✓ — in EINEM Lauf, keine
  Last-Flakes aufgetreten, kein Isolations-Nachfahren nötig
  (Log `~/tmp/m11-scene-folgeabnahme-vitest-full.log`)
- `tests/render3d-scene-abnahme.test.ts`: 6/6 grün ✓ (isoliert 447 ms:
  Nacht-Lichter an, Gegner-Instanzen > 0, Requisiten-Instanzen > 0,
  GLB-Bindungen, Boss-Atlanten im Repo)
- Probe-Läufe rc=0 in beiden Runden (run1/run2), 0 JS-Fehler im Spiel-Entry.

## Belege

- `~/games/.evidence/m11-scene-folgeabnahme/folgeabnahme.json` (Probe-JSON:
  Metriken, Renderer-String, Atlas-/Props-/Boss-Status, 0 errors)
- `~/games/.evidence/m11-scene-folgeabnahme/probe-run1.log`
- `shots/abnahme/m11-scene-folgeabnahme-*.png` (in git, explizit added)

## Bilanz

**K1 (#18642):** Probe-Skript + 5 Shots geliefert, Probe rc=0 in beiden Runden,
harte Messkriterien erfüllt (siehe K1-Tabelle). Commits a737ad61, 201c7a0a.
**K2 (#18643):** art-director Runde 1 FAIL (2/2/3/3/3), lane-eigener Muss 5 umgesetzt
(Boss-Spawn nach nah), Runde 2 verbindlich FAIL (2/3/3/3/3). Befunde + Fix-Empfehlungen
siehe K2 — die Fix-Jobs (Muss 1–4, Spielcode) werden von Lead/Dora separat angelegt;
danach erneute Folgeabnahme mit frischen Shots. Commits 6fc1bbc8, 5ed13dc7.
**K3 (#18644):** tsc rc=0, Suite 327/3509 grün (ein Lauf, keine Flakes),
render3d-scene-abnahme-Test 6/6. Commit 1b774314.
**K4 (#18645):** diese Doku + .lane-done.

**Regel Messen→sofort Fixen angewandt:** Abnahme endet FAIL < 4 an allen 5 Shots →
konkrete Fix-Empfehlungen (Datei, Hebel, erwarteter Gewinn) in K2 dokumentiert;
KEIN zweiter Abnahme-/Mess-Job durch diese Lane. Diese Lane hat keinen Spielcode
geändert (nur Probe-Skript, Shots, Doku).

## Offene Punkte / Übergaben

1. Fix-Job Muss 1 (Bodenton Moor-Nacht, terrain.ts/lights.ts) — schwerster Mangel,
   begrenzt gameentry/nah/kontakt.
2. Fix-Job Muss 2 (Held vs. Lichtpool, lights.ts/hero.ts Render-Order) — Pflicht-Shot
   gameentry bleibt ohne lesbaren Held unbestanden.
3. Fix-Job Muss 3 (Prop-Entfärbung, props.ts/propsGltf.ts) — uebersicht/ufer.
4. Fix-Job Muss 4 (bone-minsize an Kameradistanz, billboards.ts) — uebersicht/ufer.
5. Nach den Fix-Jobs: erneute Folgeabnahme (≥ 4 je Shot, frische Shots) — als
   Bedarf beim Lead gemeldet, NICHT von dieser Lane (3-FAIL-Regel/kein Doppelbau).
6. Positiv verifiziert auf gemergtem main: Torbogen sichtbar (ufer), Laterne +
   Lichtpool am Spieler, bone-minsize wirkt nah (kontakt: ≥ 3 Typen lesbar),
   Atlas 30 echte Typen / Props 56 GLB-Instanzen 0 failed, HUD-Timer sichtbar.
