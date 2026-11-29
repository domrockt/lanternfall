# Lane m11-assets-mira-albedo — Mira Albedo-Retouch am v5-Sheet (Karte #15916)

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-assets-mira-albedo` (Branch
`m11-assets-mira-albedo`). Owner: asset-smith (Retouch), Kontrolleur: art-director.
Briefing: Backlog-Karte **#15916 (m11-mira-albedo-skin-patch)** — Folge aus `m11-assets-figures-r3`
und Lane `m11-assets-mira-rerender` (Merge 5861731a, K3-Urteil FAIL 3/5).

## Kontext (belegt, nicht neu prüft)

- Haut-FAILs (Salmon-Patches, Sprenkel) sind über 4 Rezept-Varianten (v1–v5) prompt-resistent —
  der Defekt sitzt im Render-/Finish-Pass, nicht im Prompt. Kontrolleur-Entscheidung der Mira-Lane:
  **kein Re-Render, gezielte Albedo-Retouch** (siehe `docs/lanes/m11-assets-mira-rerender.md` K3,
  Zeilen 76–82).
- **Basis ist das v5-Sheet** (Schmiede-Job `20261129-050212-mira-cd18`,
  `~/games/.evidence/m11-assets-mira-rerender/mira_albedo.png`, 2224×2224 RGBA = 8 dirs × 8 frames
  à 278 px) — NICHT das v4-Sheet; v5 ist in allen übrigen Kriterien PASS.
- Retouch-Scope = exakt die 4 im art-director-Urteil benannten Punkte:
  1. Rosa Wangenfleck (diag-Reihe, alle Frames) → Hautbasiston.
  2. Lachsfarbener Streifen über dem Stiefschaft (front + letzte Reihe) → Haut-/Stiefelton.
  3. Braune Kontaminationspixel + graue Rand-Sprenkel auf Handrücken (Side-Reihe) entfernen.
  4. Side-Auge: 1–2 px nachzeichnen, lesbar im 56-px-Sim (Kriterium 2b).
- Alles andere unangetastet (Kriterien 1/2a/3d/4 sind PASS — keine Verbesserungen über das Ziel hinaus).
- Außerhalb des Jobs: Sheet-px-Drift (278 statt 512) ist Lead-/Infra-Hebel
  (`sheet_post.py`/`blender_pixel_sheet.py`, Eskalation läuft bei Vera) — hier nicht gefixt.

## Bind-Pfad (verifiziert, K4-Pflichtpunkt)

- `public/v2/figures/**` existiert auf diesem Stand **nicht** — geladen wird dort nichts.
- Tatsächlicher Stand der Kette: Bosse laden Atlanten aus `public/v2/bosses/<id>/` via
  `loadBossTextures("/v2/bosses/")` (`src/render3d/bosses.ts`); Gegner nutzen den prozeduralen
  Atlas (`src/render3d/sprites.ts`, `makeEnemyAtlas`); der **Spieler** läuft im Render-3D-Pfad
  bisher nur als Anker (`sim.playerX/Z`) ohne Figuren-Sheet.
- Damit gibt es aktuell **keinen Bind-Pfad, der das Figuren-Sheet lädt**. Das retouchierte Sheet
  wird als Mira-Deliverable nach `public/v2/figures/mira/` abgelegt (`mira_albedo.png` + `mira.json`),
  damit die spätere Bind-Lane (billboards.ts/Atlas-Kette, fremde Dateien) es anbinden kann.
  Keine fremden Dateien (billboards.ts/Atlanten) angefasst.

## K1 — Retouch (asset-smith)

(Platzhalter — wird nach Abschluss gefüllt.)

## K2 — Probe/Belege

(Platzhalter.)

## K3 — art-director-Abnahme

(Platzhalter.)

## K4 — Fazit

(Platzhalter.)
