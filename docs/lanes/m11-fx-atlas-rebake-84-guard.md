# Lane m11-fx-atlas-rebake-84-guard

Worktree `/home/ai/games/lf-lanes/m11-fx-atlas-rebake-84-guard` (Branch gleichen
Namens). Anlass: `docs/lanes/m11-render3d-hit-evo-atlas.md` „Offene Punkte“ 3 —
`scripts/m11-fx-atlas-pixel-rebake.mjs` erwartet hart **83** Quelldateien,
seit `lantern-einschlag-f0.png` sind es **84**. Der Pfad „voller Rebake aus
einem Quell-Snapshot“ war damit nicht reproduzierbar.

Belege liegen unter `~/games/.evidence/m11-fx-atlas-rebake-84-guard/`
(nicht in git), Zwischenstände unter
`~/tmp/m11-fx-atlas-rebake-84-guard/`.

Bereich dieser Lane: `scripts/m11-fx-atlas-pixel-rebake.mjs`,
`tests/m11-fx-atlas-rebake-count.test.ts`, diese Doku, `.lane-done`.
`public/v2/fx/**`, `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`src/render3d/groundFx.ts` bleiben unangetastet (Tabu/Queue-Claim).

---

## K0 — IST-Beleg (Karte #33838)

Reproduktion auf einem Snapshot der 84 Live-Dateien
(`~/tmp/m11-fx-atlas-rebake-84-guard/k0-src`, 1:1-Kopie von `public/v2/fx/`,
alle 128×128 RGBA8):

```
$ node scripts/m11-fx-atlas-pixel-rebake.mjs --bake \
    --src=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-src \
    --dst=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-dst
Error: erwartet 83 Sprites in .../k0-src, gefunden 84
    at file:///…/scripts/m11-fx-atlas-pixel-rebake.mjs:1193:34
rc=1
```
Log: `~/games/.evidence/m11-fx-atlas-rebake-84-guard/k0-84.log`.
Zielordner `k0-dst` existiert danach **nicht** — es wird vor jedem Schreiben
abgebrochen; der Abbruch liegt an der Zahl, nicht am Artwork
(`scripts/m11-fx-atlas-pixel-rebake.mjs:1193`).

Kontrolllauf mit denselben Dateien **ohne** `lantern-einschlag-f0.png`
(83 Stück, derselbe Snapshot, gleiche 128er-Quellen):

```
$ node scripts/m11-fx-atlas-pixel-rebake.mjs --bake \
    --src=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-src83 --dst=…/k0-dst83
bake: 83 Dateien → …/k0-dst83
Verstoesse: 0
rc=0
```
Log: `…/k0-83.log`. Belegt: die einzige Ursache ist die harte Zahl; mit 83
läuft der volle Bake inkl. Vertragsprüfung fehlerfrei durch (0 Verstöße).

### Dateibestand und Atlas-Slots (83 + 1 = 84)

`public/v2/fx/`: **84** PNGs. Davon sind **69** Frames im Runtime-Atlas
gebunden (`FX_SPRITE_ATLAS_TILES × FX_SPRITE_ATLAS_ROWS = 8×10 = 80` Slots,
`src/render3d/fx.ts:212-236`):

| Quelle der Zuordnung | Frames |
|---|---|
| `WEAPON_VFX_SPRITES` (12 Signatur-Flipbooks, `src/render3d/weaponsVfx.ts:419`) | 59 |
| `FX_HIT_IMPACT_BASES` (5 Basis-Einschläge, `src/render3d/fx.ts:276`) | 5 |
| `FX_HIT_IMPACT_EVO_BASES` (5 Evo-/Lantern-Einschläge, `src/render3d/fx.ts:289`) | 5 |
| **Summe Atlas-Tiles** | **69** (11 Slots frei) |

Die übrigen **15** Dateien haben (noch) keinen Slot und sind in
`docs/lanes/m11-render3d-fx-atlas-pixel.md:161` als ungebundene
Zweit-/Satelliten-Art dokumentiert:

`flail-schwung-f0..f5` (6), `lantern-orbit-aura-f0..f5` (6),
`eternal-winter-eisspitzen-f0`, `soul-beacon-aura-f0`,
`thunder-seal-kettenblitz-f0`.

Zählprobe (kein Produktcode, `~/tmp/…/k0-classify.mjs`): 84 Dateien,
69 gebundene Namen, 15 ungebunden, 0 gebundene Namen ohne Datei.

Beleg-Integrität (sha256 der Logs, 6c109efed-Stand):
    381db42c461dbbaab6b6047057a420916173f17ee7b2ce3287c5774246aa91aa  k0-84.log
    f8dc532bd83767cd1c6b908c1a001424982fc696b1f59f386085a9198ff5ad6c  k0-83.log
