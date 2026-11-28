# Lane m11-gfx-atlas-gutter — Atlas-Güte hart machen

Worktree: `/home/ai/games/lf-lanes/m11-gfx-atlas-gutter`, Branch `m11-gfx-atlas-gutter`.
Auftrag: Alt-Backlog „m10-gfx-atlas“ als Fix-Lane: vollständige Hot-Sprite-Abdeckung,
2-px-Gutter ohne Pixel-Bleed, keine Duplikate. Hebel: `src/gfx/atlas.ts`,
`src/gfx/bakeAtlas.ts`, eigenes Audit `scripts/m11-atlas-gutter-audit.mjs`.

## Werkzeug

`scripts/m11-atlas-gutter-audit.mjs` (Playwright, bootet das echte Spiel, rendert den echten
Runtime-Atlas, ~30 s/Lauf, deterministisches JSON ohne Zeitstempel):

- **Bleed:** je Frame die Rand-Pixel im 2-px-Ring außerhalb der Zelle — ok ist transparent
  ODER pixelidentischer Replika-Pixel der eigenen geklemmten Kante; alles andere ist ein
  Bleed-Pixel. Zusätzlich: jeder Frame-Inhalts-Pixel muss pixelidentisch zur Quelle sein.
- **Coverage:** jeder heiße Key (ATLAS_PREFIXES ohne DENY, plus Enemy-/Boss-Frame-Listen
  aus gen-enemies/gen-bosses + data/enemies/bosses) muss Atlas-Frame sein.
- **Duplikate:** doppelte Frame-Keys, überlappende Zellen (Zell-Aliase mit exakt gleichem
  Rect zählen nicht), pixel-identische Frames an verschiedenen Rects.
- Belege: `~/games/.evidence/m11-gfx-atlas-gutter/` (`before.json`, `after.json`,
  `zoom-critical.png` — 4x-Zoom des Frames mit den meisten opaken Randpixeln).

## K1 — Audit-Skript + Ist-Stand (#15136, Commit 261b5276)

Ist (vor Fix): Atlas `runtime_atlas` 1024×2894 (11576 KiB RGBA), **490 Frames**.

| Metrik | Ist |
|---|---|
| Bleed-Pixel / -Fälle | **0 / 0** (m10-atlas-gaps-Fix: GUTTER 2 + PAD 1 ist gelandet) |
| Gutter min | 4 px, 0 Verstöße |
| Coverage | **490/494 (99,2 %)** — fehlen `enemy_shot_hd_bone/fire/shadow/spit` |
| Duplikate | **9 identische Frames** (`fx_ash==fx_ash_2`, `fx_orb==fx_orb_2`, `fx_evo_death_thunder_seal*` …), 0 doppelte Keys, 0 Überlappungen |

Befund-Ursachen:
1. **Coverage-Loch:** `warmHdShotTextures` läuft im Warmup (`src/gfx/warmup.ts`, fremd-claimed)
   als Task NACH `buildRuntimeAtlas` — die 4 HD-Schuss-Texturen werden nach dem Packen erzeugt
   und landen nie im Atlas.
2. **Duplikate:** pixel-identische Quell-Frames (fx-Animationen mit identischen Frames, erzeugt
   in `gen-fx.ts`) belegen je eine eigene Atlas-Zelle.

## K2 — Gutter/Bleed (#15137)

Vorher/Nachher: **0 → 0 Bleed-Pixel**. Der m10-atlas-gaps-Fix (2 px Gutter, 1 px exklusives
Padding je Zelle, Shelf-Packung `x += cellW + GUTTER`, `y += rowH + GUTTER`) ist bereits auf
main; pixelgenauer Audit-Lauf bestätigt 0 Fremd-Pixel in 490 × ~4 Ring-Pixeln. **Keine
Konstanten-Änderung nötig**, keine Ratespiele. [Supervisor-Steer 28.11. bestätigt: kein
Konstanten-Tuning, ein Audit-Lauf zur Verifikation genügt.]

