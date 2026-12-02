# Lane m11-assets-moor-queen-bake-v25-ad — Re-Urteil des Nach-Budget-Bakes (v20/v21/v25)

Stand: 2026-12-02. Branch `m11-assets-moor-queen-bake-v25-ad`, Worktree
`/home/ai/games/lf-lanes/m11-assets-moor-queen-bake-v25-ad`. Karten #37064–#37068.
Vorgeschichte (Bake, Vertrag, Merge): `docs/lanes/m11-assets-moor-queen-bruecke.md`.
Belege: `~/games/.evidence/m11-assets-moor-queen-bake-v25-ad/`.

**Auftrag:** den bereits gebauten Nach-Budget-Stand **sichten, rebasen und AD-urteilen** —
nicht neu erfinden. Kein Re-Bake ohne konkreten AD-Defekt mit Datei:Zeile.

## K0 — Ist-Stand auf main (Karte #37064)

- main enthält den Nach-Budget-Stand **schon**: Rest-Merge `d1aee86f4` (10:33Z) hat die
  Rebase-Kette `c9eefa2c9 → a1da5370f → 200cf89fb → 402104aed` gemergt.
  Die im Briefing genannten Lane-SHAs (`3f7bc6ec3`, `caab4ae01`, `b831d0342`, `47e883780`)
  sind die **Vor-Rebase**-SHAs und daher keine main-Vorfahren; ihre Rebase-Pendants sind es
  (`git merge-base --is-ancestor 402104aed main` → **rc=0**, ebenso c9eefa2c9/a1da5370f/200cf89fb).
- Ausgelieferter Atlas: `public/v2/bosses/moor_queen/atlas.png`, **sha256
  `d209dffe64c797c4…9c4e41fc`** (81 442 B, 1024²), md5 `66ecd6bcb95c8d0ab5b6c927c78747c5`
  — identisch mit dem Test-Pin `tests/m11-boss-gesichter.test.ts:129` (+ Zelle
  `bosses.ts`-Manifest `source: forge`, cellPx 128, 8×8, framesPerDir 8).
- `src/render3d/bosses.ts` führt **beides**: die `FORGE_JOBS`-Zeile `moor_queen`
  (Close-Merge) **und** `LINEAR_ALBEDO_BOSSES = {"moor_queen"}` (`bosses.ts:55`,
  `atlas.colorSpace = THREE.NoColorSpace` in `bosses.ts:933`) → der Shader dekodiert selbst,
  keine doppelte Gamma-Dekodierung.
- **Live-Shots** (Pfad/Flags: Default-3D `?r=three&sim=bind&probe=1`, Boss-Slot 0 per
  `__lf3d.bosses.spawn(0)`, 2,5 s Wartezeit, Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler):
  - `ingame-moor-queen-960x540.png` md5 `cd7edefd3f063a8bcde73e4f84cc4c11`
  - `ingame-moor-queen-1280x720.png` md5 `c9ef6d492ae775285e0df1d0532caf43`
  - 4×-nearest-Crops: `ingame-moor-queen-960-crop4x.png` (`37ad0306…`),
    `ingame-moor-queen-1280-crop4x.png` (`31f51324…`)
  - isolierter Boss-Layer (bootBossesProbe, gleicher Shader/Licht): `visual-v25-crop3x.png`
    (`e007e89b…`; Quelle `~/games/.evidence/m11-assets-moor-queen-bruecke/v25-main-visual-moor_queen-1280x720.png`)
- **Render-Pfad-Hinweis (wichtig für jedes AD-Urteil):** im **Default**-Pfad rendert
  moor_queen als Billboard aus diesem Atlas. Der GLB-Prop-Pfad (`MoorQueenPropLayer`) ist
  nur über `?propProbe=moor-queen` (`src/render3d/main.ts:2585`) erreichbar und hat keine
  Spiel-Aufrufstelle. Belegt über `performance.getEntriesByType("resource")` im Lauf:
  geladen werden `…/v2/bosses/moor_queen/boss.json`, **`…/atlas.png`**, `…/atlas_normal.png`
  — kein `bridge.json`, kein `moor-queen/model.glb`. Das gezeigte Live-Bild ist also der
  ausgelieferte v25-Atlas; die blau-graue Anmutung im Spiel kommt aus dem Mondlicht der
  Szene (grüne Moos-Albedo unter blauem Nachtlicht), nicht aus einem anderen Asset.

## K1 — Rebase/Vertrag (Karte #37065)

Der Rebase ist durch den Rest-Merge erledigt; auf dem Lane-Branch war nichts nachzuziehen
(`git diff main m11-assets-moor-queen-bake-v25-ad` leer außer Board). Stattdessen verifiziert:

- `npx tsc --noEmit` rc=0; `npm run build` rc=0 (982 ms, 17 Prop-GLBs nach `dist/v2/props`).
- Volle Suite: **605 Dateien / 6 556 Tests grün, 1 skipped, 0 fail** (54,3 s).
- **Keine Testabschwächung:** einziger geänderter Test-Wert ist der Atlas-sha256-Pin
  (`tests/m11-boss-gesichter.test.ts:129`, Pflege nach Atlas-Tausch); Assertions/Schwellen
  unverändert.

## K2 — Probe (Karte #37066)

Ein Lauf mit hartem Timeout (Log `~/tmp/m11-assets-moor-queen-bake-v25-ad/probe-v25-main.log`):

`timeout 400 node scripts/m11-moor-queen-bruecke-probe.mjs --label v25-main --out ~/games/.evidence/m11-assets-moor-queen-bake-v25-ad/v25-main.json`

| Viewport | Pfad/Flags | quadHpx | Faktor/Zelle(128) | Soll | Δ |
|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` | 114,3 | **0,893×** | 0,893 | 0,000 |
| 2560×1600 | `?sim=bind&res=native&probe=1` | 253,8 | **1,983×** | 1,982 | 0,001 |

`pass=true`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(SwiftShader-frei), **0 JS-Fehler** (Game- und Visual-Pass).

Geometrie/Frames, unabhängig aus dem gelieferten Atlas nachgemessen
(`~/tmp/…/atlas-metrics.mjs`, Werkzeug nicht committet):

- **64/64 distinkte Zellen** (sha256 je 128er-Zelle), Inhalt median 99 px hoch.
- **Kopffreiheit 14 px** (min. Top-Gap über alle 8 Richtungen); Bake-Gate-Spread **3 px**
  (Körperband). Strenge Voll-Zell-BBox: Spread 5–8 px, weil der Hop den Inhalt um **8 px**
  hebt (`hopLuftFrame4` = 8 px Bodenluft, Gate ≥ 4) — Translation, kein Scale.
- **Speckle** (opak mit 4 transparenten 4-Nachbarn): 27 gesamt, max 3 pro Zelle
  (v8 hatte 5,8–7,5 % Einzelpixel-Inseln).

## Bake-Stände v21 / v25 (Doku-Nachtrag, weil v25 in der Lane fehlte)

### v21 (`caab4ae01`) — Sockelschnitt 3 % über `BASE_BAND`

Nach v20 blieb beim Hop ein **grüner Saum** unter der Figur (Schnitt genau auf `BASE_BAND`,
die mitwandernde Clipping-Ebene legte eine 1-px-Mooszeile frei). v21 schneidet **3 % über
`BASE_BAND`** in den Körper (`scripts/m11-moor-queen-bruecke-bake.mjs`, Sockel-/Fit-Block).

- Atlas 85 165 → **81 536 B**, Emissive 7 413 → 7 625 B, Normal 152 050 → 140 216 B.
- Geometrie-Gate: **Spread 3 px / Kopffreiheit 14 px**; Probe **0,893× / 1,982×**, 0 JS-Fehler.
- Beleg d0-Zeile: `row-d0-v21`, in `~/games/.evidence/m11-assets-moor-queen-bruecke/`.
- Test-Pin nur nachgezogen (Hash), keine Assertion-Änderung.

### v25 (`b831d0342`) — AD-Hebel 1: Zonen-Recolor + Rauschfilter

1. **Robe nur Moos 29/30/31 im Verhältnis 20:50:30** (statt drei Quantil-Stufen aus dem
   Modell-Shading) — ein Material, drei Werte, kein Knochen-/Mondlicht-Ton im Rumpf.
2. **Mondlicht 10/11 nur im Gesicht**, dazu **2 Augen** (1×2 px Ink) + **1 px Lichtkante**
   darüber (AD: „Gesicht ohne Augen = kein Fokus"). Krone Gold 18–20 nur in der Kronen-Zone.
3. **Speckfilter** gegen 1-px-Komponenten (2 Durchläufe, < 2 opake 8-Nachbarn) +
   Sockelschnitt 3 % über `BASE_BAND` (aus v21).

- Atlas **81 442 B** (Emissive 7 481 B, Normal 140 216 B), Inhaltshöhe Median 99 px,
  Frame-Gate min. Nachbar-Diff **741 px** (≥ 400), Probe **0,893× / 1,982×**, 0 JS-Fehler.
- Pin: `tests/m11-boss-gesichter.test.ts:129` = `d209dffe…4c4e41fc`.
- **In der Lane ohne AD-Urteil** — genau dafür existiert dieser Job.

### `47e883780` / `402104aed` — Vertrag

`FORGE_JOBS`-Zeile `moor_queen` **plus** `LINEAR_ALBEDO_BOSSES` (nur moor_queen); Test-Hash
auf den gelieferten Atlas, 49/49 Vertragstests grün. Der Atlas ist palettentreu; der
Boss-Shader dekodiert selbst (kein sRGB-Doppel-Decode).
