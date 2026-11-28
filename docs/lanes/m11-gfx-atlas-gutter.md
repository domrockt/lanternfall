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

## K3 — Abdeckung + Duplikate (#15138)

Fix in `src/gfx/atlas.ts` (eigene Datei; `warmup.ts`/`textures*.ts` blieben unangetastet):

1. **Späte heiße Keys:** `buildRuntimeAtlas` abonniert jetzt TextureManager-Event
   `addtexture` und hängt jeden spät erzeugten heißen Key **append-only** an das
   Shelf-Ende an (bestehende Rects bleiben unverändert; Höhenwachstum der Canvas
   zeichnet einmalig aus den gehaltenen Quellen neu). `packAtlas` liefert dafür den
   Shelf-Schreibkopf als `cursor` im Ergebnis zurück (pure, deterministisch;
   `packPages`/Baked-Seiten unverändert).
2. **Duplikat-Dedupe:** pixel-identische Quellen (Inhalts-Hash über die Frame-Region)
   teilen sich eine Atlas-Zelle; Aliase werden auf das Rect ihres kanonischen Frames
   registriert. API (`atlasTextureKey`, `applyTexture`, `currentFrame`, `makeImage`,
   `ATLAS_KEY`) unverändert.

Nachher: Atlas 1024×2799 (11196 KiB RGBA, **−3,3 % trotz +4 Frames**), **494 Frames**.

| Metrik | vorher | nachher |
|---|---|---|
| Bleed-Pixel / Fälle | 0 / 0 | **0 / 0** |
| Coverage | 490/494 | **494/494 (100 %)** |
| Duplikate (Keys/Überlappungen/identische Frames) | 0/0/9 | **0/0/0** |
| Gutter min / Verstöße | 4 px / 0 | 4 px / 0 |
| Atlasgröße | 11576 KiB | 11196 KiB (−3,3 %) |
| Determinismus | – | 2 Läufe byte-identisch (ohne --shot) |

Die 9 ehemals identischen Frames sind keine verlorenen Keys: Alle Keys existieren weiter
(Zell-Aliase), Rendering pixelidentisch (Audit „Inhalts-Differenzen: 0“).

## K4 — Regression + Größe (#15139)

- `npm run build` rc=0 (Vite 767 ms).
- `npx vitest run tests/atlas.test.ts tests/atlas-pack.test.ts tests/loading-warmup.test.ts`
  → **35/35 grün** (Atlas-Tests nur gelesen/ausgeführt, keine Test-Edits).
- Größen-Budget: **−3,3 %** (Budget war ≤ +10 %) — Dedupe überkompensiert die 4 neuen Frames.
- Hinweis für Merge/Board-Hygiene: `tests/atlas.test.ts` liest den alten Beleg
  `shots/m10-atlas-audit.json` (490-Ära, „coverage complete“) als Fixture. Der Test bleibt grün
  (er prüft nur innere Konsistenz des JSON), aber der Beleg ist gegen den Ist-Stand (494 Frames)
  veraltet. Erneuerung gehört dem Owner von `tests/**`/`shots/m10-atlas-audit.json`
  (fremd-claimed) — frischer Report liegt in `~/games/.evidence/m11-gfx-atlas-gutter/after.json`.

## K5 — Fazit (#15140)

Alle drei Lane-Ziele erfüllt und per Audit belegt: vollständige Hot-Sprite-Abdeckung
(100 %), 2-px-Gutter ohne Pixel-Bleed (0 Fremd-Pixel), keine Duplikate (0/0/0). Atlas
trotz +4 Frames 3,3 % kleiner. Offene Punkte: keine für diese Lane; obiger
Fixture-Hinweis (m10-atlas-audit.json) als Bedarf für den Tests-Owner notiert.
