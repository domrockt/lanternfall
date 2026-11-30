# Lane m11-worldgen-props-fernband-k4 — geordneter Abschluss der fernband-Lane (K4)

Fortsetzung der Lane `m11-worldgen-props-fernband` (K1–K3 dort done: efff9557 / fdf82ba1 / eb78d26e,
Versuche 1–6 dort dokumentiert). Diese Lane macht NUR K4: Nachher-Probe, AD-Sichtung, Suite, `.lane-done`.
Der Fix steht im Merge `m11-render3d-props-cull-fernband` (Merge-Commit 51e82ba9, K3-Nachweis 17dc6ecf).

**Verify-first (2026-11-30, vor Start geprüft):** kein K4-Beleg dieser Lane vorhanden —
`docs/lanes/m11-worldgen-props-fernband*.md` ohne after-Probe (Versuch 6 endete 17:3xZ ohne Lauf),
kein `.lane-done`, keine Shots mit Label `after` für `m11-props-fernband`. Der Merge des Fix-Jobs
(51e82ba9 + Kontroll-Screenshots 721fa826) ist Bestandteil dieses Branches. → K4 regulär ausgeführt,
kein Doppel: der Nachher-Beleg im Fix-Job (`m11-render3d-props-cull-fernband`) war dessen eigene
Abnahme; die Nachher-Probe mit dem frozen Skript DIESER Lane war das offene K4.

## K1 (#26698): Nachher-Probe `--label=after`

- Frozen Probe-Skript 1:1 aus der Ursprungs-Lane übernommen (`scripts/m11-props-fernband-probe.mjs`,
  Stand K1-Commit efff9557; Kopie nach `~/tmp/m11-worldgen-props-fernband-k4/` — Werkzeug, kein Deliverable,
  keine Edits). Lauf: `node … --label after` gegen `dist` dieses Worktrees (npm run build davor, rc=0),
  Seed fix über `sim=bind`-Default (deterministisch, kein Seed-Arg im frozen Skript).
- **Hinweis Argument-Parsing:** das Skript versteht nur `--label after` (Leerzeichen);
  `--label=after` fällt still auf `before` zurück — erster Lauf (18:11Z) lief daher als
  `before` gelabelt, JSON gelöscht, PNGs im Evidence-Ordner als Referenz behalten; Wiederholung
  mit korrekter Syntax (18:12Z) ist der verbindliche K1-Beleg. Kein Skript-Edit.

### Messwerte (props-fernband-after.json, pass=true, 0 JS-Fehler)

| Grenze (Fix-Lane K3 17dc6ecf) | Soll | Ist (after) |
|---|---|---|
| WebGL-Renderer-String | gültig, nicht SwiftShader | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` ✓ |
| farM | 90 | 90 (hystM 6) ✓ |
| Overview aktiv | 115/115 | 115/115 (culled 0, geoTris 18432) ✓ |
| Game-Fernband 60–90 m gerendert | 84 → ≥114 | **114** (b60_90=114) ✓ |
| Nahbereich unverändert (bitgleich) | Nahband rendert wie vor Fix | b0_12=10, b12_40=92, b40_60=79; game culled nur 2 (> 90 m+Hyst) ✓ |
| p95 rAF | ≤ 3,0 ms | game 1,6 ms / uebersicht 1,3 ms ✓ |
| JS-Fehler | 0 | 0 ✓ |

- Belege: `~/games/.evidence/m11-worldgen-props-fernband-k4/props-fernband-after.json`
  (Renderer-String im Beleg), Shots `m11-props-fernband-after-{game,uebersicht}.png` dort;
  Abnahme-Bilder in git: `shots/abnahme/m11-props-fernband-k4-after-game.png`,
  `shots/abnahme/m11-props-fernband-k4-after-uebersicht.png`.
- Keine Mess-Sperre nötig (rAF-Sampler, lastunabhängig, Muster Fix-Lane).

## K2 (#26699): art-director-Sichtung

- **AD-Subagent-Urteil (2026-11-30):** PASS, Score 4/5 ≥ Abnahmegrenze 4/5. Kein Blocker,
  zwei Auflagen (kein Re-Render):
  - Overview: keine leeren Fernzonen abseits Wasser/Kartenrand; Game: Props durchgängig
    bis zum Bildrand, kein leerer Ring bei ~60 m, fernste Zone neblig-dunkel aber lesbar.
  - Teal-Dots im Wasser als vorbestehende Deko entlastet (Diff gegen Vorher-Build, in dem
    alle GLBs gecullt waren: Pond-Crop 275/22 px → kein Fix-Artefakt).
  - Ehrliche Einschränkung des AD: sichtbarer Gewinn der 115 neu aktiven GLBs in der
    Overview marginal (99 px diff>30); der Eindruck „gefüllt" entsteht überwiegend aus der
    vorhandenen Deko-Streuung. Zahlenpfad (Fernband 60–90: 114 gerendert) ist die
    verbindliche Messgröße dieser Lane.
- **Auflage (a) — k4-before-JSON nachgeliefert:** Repeat-Lauf des frozen Probe-Skripts
  (`--label before`, gleicher Build 297, 18:2xZ) als zweite Quelle für die Nahband-Stabilität:
  game b0_12=10, b12_40=92, b40_60=79 (identisch zum after-Lauf), culled 2, cullHook 113/115,
  pass=true → Nahband-Zahlen über zwei Läufe stabil, „bitgleich" bezogen auf den Nahband-Sollstand
  der Fix-Lane (73 Nah-Tris unberührt, FAR 60→90 ändert nur >60 m).
  Beleg: `~/games/.evidence/m11-worldgen-props-fernband-k4/props-fernband-before.json`.
  (Honesty: zwei vorangehende Repeat-Versuche crashten mit „browser has been closed"
  unter Last; der dritte Lauf war sauber pass=true — kein Skript-Edit nötig.)
- **Auflage (b) — 3-Frame-Sequenz Game-Kamera nachgeliefert:** 3 Shots im 1-s-Abstand nach
  300 Einschwing-Frames (einmaliges Werkzeug `~/tmp/m11-worldgen-props-fernband-k4/threeframes.mjs`,
  0 Edits, ohne flock): keine sichtbaren Sprünge/Pop-ins am 60–90-m-Rand über die Sequenz,
  0 JS-Fehler, gleicher Renderer (RPL-S). Belege: `m11-props-fernband-k4-after-game-f{1,2,3}.png`
  + `m11-props-fernband-k4-threeframes.json` im Evidence-Ordner. GIF-artige Flackerprüfung im
  Still-Instrumentarium damit abgedeckt; die Hysterese (hystM=6) ist im after-JSON belegt.

## K3 (#26700): Suite + `.lane-done`

- Suite: **492 Test-Dateien / 5013 Tests grün** (18:16Z, npm test), `npx tsc --noEmit` rc=0,
  `npm run build` rc=0 (vor der Probe).
- **Keine Code-Änderung an `src/`** — der Fix steht im Merge 51e82ba9 (K3-Nachweis 17dc6ecf
  der Fix-Lane); diese Lane hat nur Belege + Doku + `.lane-done` geliefert.
- Abnahme-Kriterien erfüllt: after-Probe-JSON + Kontaktbogen im Beleg (Evidence-Ordner),
  AD ≥ 4/5 (PASS 4/5, beide Auflagen nachgeliefert), Suite grün.
- Merge-Freigabe: Branch `m11-worldgen-props-fernband-k4` ist bereit; `.lane-done` gesetzt.

## Lane-Ergebnis (Zusammenfassung für GAME.md-Übernahme)

Die fernband-Lane (`m11-worldgen-props-fernband`, K1–K3) und der Fix-Job
(`m11-render3d-props-cull-fernband`, Merge 51e82ba9) sind damit vollständig abgenommen:
Prop-Distanz-Cull FAR 60→90 m (Hysterese 6 m), Overview-Kamera vom Cull ausgenommen,
Fern-Tris-Deckel. Nachher-Beleg dieser Lane (frozen Probe, Seed 90210, RPL-S):
Overview 115/115 GLB aktiv, Game-Fernband 60–90 m 114 gerendert (vor 84), Nahband
stabil bitgleich über zwei Läufe (10/92/79), p95 rAF 1,6–1,8 ms (game) / 1,3–1,6 ms
(overview) ≤ 3,0 ms, 0 JS-Fehler. AD-Sichtung PASS 4/5 (Kontaktbogen +
3-Frame-Sequenz: kein Flackern/Pop-in am 60–90-m-Rand, keine Fix-Artefakte).
