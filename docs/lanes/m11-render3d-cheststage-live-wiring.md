# Lane m11-render3d-cheststage-live-wiring — ChestStage an den Live-Entry binden

Stand: 2026-11-30. Ziel: die Truhe-Bühne (`src/render3d/chest.ts`, Optik aus
m11-render3d-chest-stage/chest-open-moment, art-director 4/5) im LIVE-Game
rendern — bislang ist sie nur an den eigenen Probe-Entry gebunden
(scripts/m11-render3d-cheststage-probe.mjs), nicht an main.ts/world.

FOLGEBEDARF-Quelle: requests.md 30.11 „m11-render3d-hud-native-skalierung |
FOLGEBEDARF render3d"; K4-Beleg der hud-native-Lane
(`~/games/.evidence/m11-render3d-hud-native-skalierung/abnahme-shots.json`,
Renderer Mesa Intel RPL-S, 0 JS-Fehler): `__lf3dSimBind.debugOpenChest()`
feuert die echte fairChestSpawn-/Öffnungs-Kette (chestOpenEvents=1), aber im
Live-Frame ist kein Truhen-Mesh sichtbar. Der Truhe-Shot dort gilt NICHT als
„HUD-Truhe abgenommen" (AD-Hinweis).

Karten: #26718 K1 Vorher-Beleg · #26719 K2 Anbindung · #26720 K3 Test+Probe ·
#26721 K4 Sicht-Beleg/AD/Doku.
Dateien (Disponent): src/render3d/main.ts, src/render3d/chest.ts,
tests/render3d-chest-live-wiring.test.ts, diese Doku,
shots/abnahme/m11-chest-live-*.png.
Belege: `~/games/.evidence/m11-render3d-cheststage-live-wiring/`.

## ERHALT (Tabus)

- `chestRewardTarget`-Bindung aus merge-m11-render3d-main-chest-reward-target
  unangetastet (Rohtext-Pin tests/render3d-main-chest-reward.test.ts bleibt grün).
- chest-open-moment-Optik (chest.ts) nicht umdesignen — nur Anbindung:
  neuer Export `openAt` (Slot an Ereignis-Position öffnen), sonst keine
  Änderung an Rezept/Bake/Shader/Logic.
- simSource.ts, pickups.ts, worldfield.ts: fremd — kein Edit.
- Kein Spieler-Sperren-Verstoß: debugOpenChest bleibt Debug-Inszenierung.

## K1 (#26718) — Vorher-Beleg: Kette feuert, Live-Frame ohne Truhen-Mesh

Probe `scripts/m11-render3d-chest-live-probe.mjs --tag=vorher` (dist-Build,
?sim=bind, 1280x720, Playwright, Renderer-Gate wie hud-native-Lane):

| Tor | Ist |
|---|---|
| rendererString | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader |
| `__lf3dSimBind.debugOpenChest()` | true — chestOpenEvents=1 (echte Kette) |
| ChestStage-Hook `__lf3d.chest` | **null** — Bühne im Live-Entry nicht existent |
| meshPresent | **false** (T refl) |
| JS-Fehler | 0 |
| Shot | `m11-chest-live-vorher-1280x720.png` |

JSON: `~/games/.evidence/m11-render3d-cheststage-live-wiring/chest-live-vorher.json`,
Shot daneben. PASS — deckungsgleich zum K4-Befund der hud-native-Lane.

Befund zur Kette (Quell-Lektüre): die Bind-Quelle (simSource.ts) pusht bei
Boss-Tod/Debug-Spawn nur in den Chest-Director (`chestSpawnEvents` NUR in
stepCombat 3b, Debug-Spawn nur `chestsDroppedCount++`) und bei Öffnung
(`openChestAt`) in den Quellen-Ring + `chestOpenEvents` — eine
Render-Sicht für die Truhe exponiert KEINE der beiden Seiten. Die
Anbindung muss deshalb beide Beleg-Arrays konsumieren (Spawn + Öffnung).

## K2 (#26719) — Anbindung

Geplant/umgesetzt (Muster pickups-live-wiring/bossmirror-live):
- `ChestStage` im Entry (scene, ring: fxRing — der lid-Moment pusht das
  CHEST-Ring-Ereignis in denselben Ring, den die FxLayer je Frame drainiert;
  Push im Frame-Pfad VOR fx.update, kein Push während des Drains).
- Cursor-Konsum der Beleg-Arrays je Frame (0 Allokation): neue
  `chestSpawnEvents` → `chestStage.spawn(pxToM(x), pxToM(y))`; neue
  `chestOpenEvents` → `chestStage.openAt(pxToM(x), pxToM(y))`.
- chest.ts: neuer Export `ChestStageLogic.openAt(xM, zM)` (Slot an der
  Ereignis-Position, Fallback älteste geschlossene) — additive Anbindung,
  Optik unberührt.
- Beleg-Hook `__lf3d.chest` (Muster `__lf3d.fx`/`__lf3dSimBind`).

## K3 (#26720) — Test + Probe

tests/render3d-chest-live-wiring.test.ts: Rohtext-Pin der Frame-Verkabelung
(Muster render3d-main-chest-reward.test.ts) + Consumer-Fixture (Cursor,
Spawn/Öffnung/Position, idempotent). Nachher-Probe `--tag=nachher`: Mesh
present + Position nahe Sim-Event.

## K4 (#26721) — Sicht-Beleg + AD-Abnahme

Vorher/Nachher-Shot im Spielgeschehen, art-director >= 4/5 gegen die
chest-open-moment-Optik.
