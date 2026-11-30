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

siehe unten (nachgetragen).

## K3 (#26700): Suite + `.lane-done`

siehe unten (nachgetragen).
