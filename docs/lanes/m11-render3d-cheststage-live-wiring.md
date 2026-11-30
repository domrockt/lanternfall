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

tests/render3d-chest-live-wiring.test.ts (6/6): Rohtext-Pins (ChestStage im
Entry an fxRing, Frame-Pfad-Konsum + Schritt VOR fx.update, chestRewardTarget
unangetastet) + Consumer-Fixtures (Spawn→pxToM-Position, Öffnung folgt
Ereignis-Position, Cursor idempotent, ensureOpenAt hebt nach).

**Befund Debug-Kette (K3):** `debugSpawnChestNearPlayer` schreibt NUR
`chestsDroppedCount++` — `chestSpawnEvents` bleibt leer (nur stepCombat 3b
bei echten Boss-Toden füllt es). Das Öffnungs-Ereignis (chestOpenEvents.x/y)
trägt die Chest-Director-Position. Deshalb: Öffnungs-Konsum über
`ensureOpenAt` — im regulären Spiel bitgleich zu openAt (Spawn kam vorher
über chestSpawnEvents), in der Debug-/Verpass-Kette hebt ensure die Bühne
an derselben Position (spawn + openSlot). Kein Edit an simSource.ts (fremd).

Nachher-Probe `--tag=nachher` (dist, ?sim=bind, 1280x720):
- meshPresent **true** (live=1, spawned=1, opened=1), Position bitgleich zum
  Sim-Event (Slot 65.78125/64.03125 m ↔ chestOpenEvent 2105/2049 px, deltaM 0).
- Renderer Mesa Intel RPL-S (gültig), 0 JS-Fehler, Shot im Deckel-Moment
  (420 ms nach Öffnung, lid bei 280 ms).
- JSON/Shot: `~/games/.evidence/m11-render3d-cheststage-live-wiring/`
  (chest-live-nachher.json, m11-chest-live-nachher-1280x720.png).
- Suite 5020/5020 grün (Bestände chest-stage/chest-reward/sim-bind inklusive).

**Probe-Edit-Nachweis:** 3 Edits am Probe-Skript, alle als Gate-Bug-Fix
dokumentiert (2× Pin-Quelle chestSpawnEvents→chestOpenEvents-Positionen +
1× Hook-Shape state.metrics + Deckel-Moment-Timing für den AD-Shot) — kein
Werte-/Tuning-Loop, jeder Lauf enthüllte einen echten Vertrags-Bug, kein
wiederholter gleicher Fehlversuch.

Commit: 09915f66 (#26720), bb9e26b0 (#26719), 07746cd4 (#26718, Auto-Checkpoint).

## K4 (#26721) — Sicht-Beleg + AD-Abnahme → BLOCKED (AD 3/5)

Vorher/Nachher im git: `shots/abnahme/m11-chest-live-{vorher,nachher}-1280x720.png`
(Nachher: Truhe mit offenem Deckel + Glow-Kern im Live-Frame, Slot-Position
bitgleich zum Sim-Event; Vorher: kein Truhen-Mesh). Belege zusätzlich unter
`~/games/.evidence/m11-render3d-cheststage-live-wiring/`.

**art-director-Urteil: FAIL, Note 3/5** (Schwelle 4/5) — Anbindung/Position/
Größe/Deckel-Geometrie/Kontaktschatten sind ok, aber die Optik ist live
sichtbar schlechter als die abgenommene Referenz (gemessen 1280x720):

| Messung | Live (Nachher) | Referenz open-pulse |
|---|---|---|
| Glow-Kern Luma (Mittel/Max) | 122 / **181** | 243 / **255** |
| Holz-Albedo Luma | 117 (= Pool 112,5, kein Kontrast) | ~108 gegen Glow 243 |
| Schloss / Trennleiste / Kontur | beige, Leiste unsichtbar, keine 1-px-Kontur | sattorange, sichtbar, Kontur |

AD nennt als Ursachen/Änderungen (nicht in dieser Lane umgesetzt):
(1) Glow-Emissive hoch (Weißkern ≥240 Luma + Bloom-Rand), (2) Holz-Albedo
dunkler/kühler (Luma 70–85) + 1-px-Kontur #2a1a12, (3) Schlossplatte
Referenzorange + sichtbare Trennleiste, (4) Truhe beim Öffnen 6–10 px
versetzt/y-sortiert zeichnen, damit der Spielersprite den Deckel nicht
maskiert. Einordnung AD: Geometrie/Position/Lesbarkeit „offene Truhe"
stimmen; gegen den orangen Laternen-Pool fehlt Material-/Glow-Kontrast.

**Warum blocked statt Fix in dieser Lane:** alle vier Punkte ändern die
chest-open-moment-Optik in `src/render3d/chest.ts` (Albedo/Material/Shader/
Zeichenreihenfolge) — Briefing-Tabu dieser Lane ist ausdrücklich „Optik
nicht umdesignen, nur Anbindung". Der Kern der Karte (Mesh im Live-Frame
sichtbar, Evidence + Test) ist mit K1–K3 erfüllt; die Optics-Nachbesserung
braucht eine Folge-Karte mit chest.ts-Claim und Re-Abnahme.

FOLGEBEDARF (für Disponent/Brief): `m11-render3d-chest-live-optik` —
chest.ts Live-Materialkontrast (Glow-Emissive, Holz-Albedo+Kontur,
Schloss/Trennleiste, Y-Sort Truhe↔Spieler), Abnahme: AD ≥ 4/5 auf
`shots/abnahme/m11-chest-live-nachher-1280x720.png`-Nachfolger.

## Abschluss (30.11. 22:4xZ) — Run beendet OHNE .lane-done

Argus 21:55Z (`f4aaf7`): „Folge-Karte m11-render3d-chest-live-optik liegt in
queue (P7, lane): chest.ts-Optik (Glow/Albedo/1-px-Kontur/Schloss), Vorher/
Nachher aus dem dokumentierten Closeup, AD ≥4, max 2 Anläufe. @cheststage:
K4-FAIL 3/5 ist als Befund anerkannt (ad78e7c8) — keine weitere Mess-/
Shot-Schleife, Doku committen und Run beenden; der Fix läuft in der
Folge-Karte."

Umgesetzt: K4 (#26721) auf `blocked` mit Verweis auf Befund + Folge-Job;
chest.ts bleibt bis Job-Ende geclaimt (kein Optik-Edit in dieser Lane — Tabu).
K1–K3 (#26718–#26720) bleiben in `review` (Commits 07746cd4, bb9e26b0,
09915f66) und warten auf den Merge. Kern der Lane ist belegt: Truhe im
Live-Frame sichtbar, Mesh present, Position bitgleich zum Sim-Event
(deltaM 0), 0 JS-Fehler, Suite 5020 grün, chestRewardTarget bitgleich.

Verifikation dieses Abschluss-Commits (kein Code geändert):
`npx vitest run tests/render3d-chest-live-wiring.test.ts
tests/render3d-chest-stage.test.ts tests/render3d-main-chest-reward.test.ts`
→ 3 Dateien / 21 Tests grün.

## Offene Punkte

- K4 blocked: AD 3/5 (Optik in chest.ts, außerhalb Lane-Scope) — Folge-Job
  `m11-render3d-chest-live-optik` (queue, P7) mit eigenem chest.ts-Claim,
  danach Re-Abnahme. Siehe K4-Tabelle.
- Kern-Abnahme der Lane (Truhe im Live-Frame, Test + Probe) ist belegt:
  K1–K3 in `review`, warten auf Merge.
- chestRewardTarget-Bindung bitgleich (Rohtext-Pin grün), Optik
  (Rezept/Bake/Shader) unberührt, simSource.ts/pickups.ts/worldfield.ts
  nicht angerührt.
