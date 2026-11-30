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

> **Überholt durch „K4 Versuch 2" unten:** Die Zuordnung „Optik = chest.ts"
> war falsch (Referenz ohne Post vs. Live mit Post verglichen). Der Wash kommt
> aus dem Post-Composite; Hebel ist `src/render3d/post.ts` / Bodenpool, nicht
> chest.ts. Dieser Abschnitt bleibt als damaliger Stand stehen.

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

## K4 Versuch 2 (30.11. 23:0xZ) — Attribution: Wash kommt aus dem Post-Pass, nicht aus chest.ts

Fortsetzungs-Job, Auftrag „offene Karten fertigstellen und abnehmen". Kein
Code-, kein Optik- und kein Shot-Tuning — nur Ursachen-Beleg + AD-Re-Sichtung.

**Befund:** Das von AD mit 4/5 abgenommene Referenzbild
(`shots/abnahme/m11-render3d-chest-stage-open-pulse.png`) stammt aus dem
Probe-Entry `scripts/m11-render3d-cheststage-probe.mjs` — der rendert **ohne
PostPipeline** (nur `renderer.render`). Der Live-Frame läuft durch
`src/render3d/post.ts`. Damit war der bisherige AD-Vergleich „Referenz ohne
Post" gegen „Live mit Post" nicht like-for-like; die Zuordnung „chest.ts-Optik"
aus dem ersten AD-Urteil ist damit widerlegt.

Gleiche K2-Anbindung, gleiche Debug-Kette, gleiche Closeup-Kamera, nur
Post-Override (je 1 Lauf, Belege `~/games/.evidence/m11-render3d-cheststage-live-wiring/`):

| Frame | Luma-Max | Pixel > 250 | Mittel-Luma | Renderer | 0 JS-Fehler |
|---|---|---|---|---|---|
| Referenz (Probe-Entry, ohne Post) | 255 | 4,21 % | 42,2 | — | ja |
| Live, Post an (Abnahme B) | 243,3 | **0,00 %** | 119,7 | Mesa Intel RPL-S | ja |
| Live `?bloom=0` | 243,2 | 0,00 % | 116,4 | Mesa Intel RPL-S | ja |
| Live `?dof=0` | 243,3 | 0,00 % | 124,0 | Mesa Intel RPL-S | ja |
| Live `?post=0` (C) | 255 | 2,19 % | 86,1 | Mesa Intel RPL-S | ja |

- Bloom und DoF sind **einzeln nicht** die Ursache (Max bleibt 243,2/243,3;
  weiter 0 % > 250) — erst `?post=0` gibt 255 / 2,19 % zurück. Deckel und
  Mittel-Lift sitzen im Composite-Rest des Post-Passes (Grade/Encode/Exposure/
  Split-Tone). Der Nacht-Exposure-Faktor (`NIGHT_EXPOSURE 0,85`, post.ts/
  daynight.ts) und der Grade kappen den Weißpunkt empirisch bei 243,3
  (kein Pixel > 250 im ganzen Frame); ein 255-Kern wie in der post-freien
  Referenz ist im Live-Nachtframe strukturell nicht erreichbar. Damit ist auch
  ADs Messung „Glow-Kern Max 181" erklärt, ohne dass chest.ts etwas falsch macht.
- Belege: `chest-live-attrib-dof0.json` + `m11-chest-live-attrib-dof0-*.png`
  (neu, Script `~/tmp/m11-render3d-cheststage-live-wiring/attrib-shot.mjs`),
  `chest-live-closeup*.json/png` (Bloom-0/post-0), Vergleichsbogen
  `k4-attribution/k4-attribution-sheet.png` + `k4-attribution-crops-2x.png`.

**art-director-Re-Sichtung (Versuch 2, Kontrolleur, unabhängig):**
- Truhe in C gegen Referenz A: **4/5 — PASS**, keine chest-eigenen Mängel.
  Geometrie/Deckelband/Korpus/Trennleiste/Schloss/Glow-Kern wie A; SD auf der
  Körperfläche 49,8 (A 14,6) = eher mehr Struktur.
- B↔C: „eindeutig globaler Post-Pass, nicht die Truhe": Truhen-Körperfläche
  B rgb 215,6/194,3/163,4 vs C 212,6/178,0/130,4 → **Rot gleich, Grün +16,
  Blau +33** (Ziehen auf ein Creme = Veil), SD 49,8 → 18,0; Bodenpatch ohne
  Truhe mean 86,0 vs 64,6; lila Distanzstein +50 Luma. Bloom-Halos liegen auf
  Gras/Stein/Schattenrändern, nicht nur am Glow-Kern.
- B als Abnahme-Frame: **FAIL 3/5 bleibt** (Bildmittel 119,7, große
  strukturlose helle Bodenfläche, Schloss/Trennleiste im Frame nicht
  ablesbar, Nacht-/Moor-Stimmung gekippt). Fix gehört in `src/render3d/post.ts`
  (fremder Claim), kein Shot-Tuning an B.

**Folge:** Die früher notierte Folge-Karte `m11-render3d-chest-live-optik`
(chest.ts-Optik) hat den **falschen Hebel**; Korrektur mit Messwerten in
`~/games/.dispatch/requests.md` (30.11. 23:1xZ): Post-Composite/
Nacht-Exposure (Highlight-Deckel ≥ 250 für Emissiv-Kerne) und/oder
Laternen-Pool im Boden (worldfield/lights) — jeweils fremd.

## Abschluss Versuch 2 (30.11. 23:2xZ) — MIT .lane-done

`main` enthält die Truhe weiterhin nicht (`git show main:src/render3d/main.ts |
grep -c ChestStage` = 0, Stand main fee2c48b; Branch 17 Commits davor). Der
Kern der Lane (K1–K3: Truhe im Live-Frame sichtbar, Mesh present, Position
bitgleich, Tests/Pins grün) ist fertig und muss gemergt werden; K4 bleibt als
einzige offene Karte **blocked** auf dem fremden Post-/Licht-Hebel — deshalb
endet die Lane in diesem Versuch MIT `.lane-done` (ehrliche Zusammenfassung,
analog #23702), damit die Anbindung nicht dauerhaft im Worktree liegt.

Verifikation: `npx vitest run tests/render3d-chest-live-wiring.test.ts
tests/render3d-chest-stage.test.ts tests/render3d-main-chest-reward.test.ts`
→ siehe Commit; `git status` sauber.

## Offene Punkte

- K4 (#26721) blocked: Abnahme-Frame B FAIL 3/5 — Ursache belegt im
  Post-Composite/Nacht-Exposure (`post.ts`, fremder Claim) bzw. im hellen
  Laternen-Bodenpool (worldfield/lights). Truhen-Substanz selbst per AD 4/5
  (Frame C, `?post=0`). Nach dem Post-/Pool-Fix: Live-Frame neu rendern +
  AD-Re-Abnahme. Kein weiterer Shot-/Optik-Loop in dieser Lane.
- Kern-Abnahme der Lane (Truhe im Live-Frame, Test + Probe) ist belegt:
  K1–K3 in `review`, warten auf Merge.
- chestRewardTarget-Bindung bitgleich (Rohtext-Pin grün), Optik
  (Rezept/Bake/Shader) unberührt, simSource.ts/pickups.ts/worldfield.ts
  nicht angerührt.

## Merge in main (2026-11-30, Versuch 2)

- Rebase auf main (a6ca6c69) vor dem Merge; board.json-Konflikte je Schritt
  gegen main aufgelöst (Karten danach neu angelegt), build + Suite 5040/5040 grün.
- Merge-Commit `7aab9fa6` (--no-ff), `.lane-done` in `cfe3535c` entfernt.
- Lane-Karten neu auf main: #28628-#28630 (K1–K3, done) und #28631 (K4, blocked,
  Post-/Pool-Hebel, Folge-Job m11-render3d-chest-live-optik).
- Merge-Kontrolle: `shots/merge-m11-render3d-cheststage-live-wiring-check-960.png`
  und `-check-1280.png` (Viewport 960x540/1280x720, ?debug=1, Renderer Mesa,
  0 JS-Fehler) — Spielfeld vollständig gerendert (Terrain, Wasser, Requisiten,
  Held, HUD), kein schwarzes Spielfeld.
