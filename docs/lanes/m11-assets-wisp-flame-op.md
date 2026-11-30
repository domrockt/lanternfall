# Lane m11-assets-wisp-flame-op — Sprite-Backing-OP „Flammen-OP" wisp (AD-FAIL K3 #26165)

Ziel: AD-FAIL-Defekt der Lane m11-assets-gegner-nachbesserung-w2 (K3, Karte #26165) mit dem
von der Lane selbst gelieferten arbeitsfähigen Alternativ-Hebel beheben (BEFUND/ANGEBOT 16:2xZ):
Forge-Schmiede-Hebel läuft nicht (leglose Formen scheitern am Rig, wisp-ee4a NOT_ANIMATED) —
KEIN dritter Blind-Bake. Stattdessen Sprite-Backing-OP „Flammen-OP" auf der f83d-Albedo:
Beine/Füße komplett entfernt, Unterseite = elliptischer Taper + 3 Flammenzungen,
Geister-RGB unter alpha<8 genullt (beseitigt auch die AD-Kontur-Spekken-Ursache).
Rezept-Wortwahl-Runde ausdrücklich OUT (w2-Lane-Verbot), kein Forge-Job.

Karten: #26582 (K1 Import), #26583 (K2 Binden+Tests), #26584 (K3 Probe/Bewegtbild),
#26585 (K4 AD-Re-Sichtung). Reservierter Block #26582–#26601.

## K1 — Import fixierte Albedo + 384²-Atlas (md5-Nachweis)

Quellen (Evidence-Dir `~/games/.evidence/m11-assets-gegner-nachbesserung-w2/wisp-flame-op/`):
- `wisp_albedo_flame.png` 2232² RGBA — fixierte Albedo (wisp-flame-fix.py, Iteration 3 FINAL)
- `atlas_w2_flame-op.png` 384² RGBA — import-fertiger 384²-Atlas
- `wisp-flame-fix.py` — OP-Skript (Beleg im selben Evidence-Dir)
- `import-w2.py` — dokumentiertes Import-Skript (w2-Lane K2; liegt in
  `~/tmp/m11-assets-gegner-nachbesserung-w2/import-w2.py`, Beleg im Evidence-Dir der w2-Lane)

Vorgehen:
1. Fixierte Albedo + Atlas nach `~/games/.assetforge/done/20261130-151029-wisp-f83d/` kopiert —
   **nicht-destruktiv** unter neuen Namen (`wisp_albedo_flame.png`, `atlas_w2_flame-op.png`);
   Original `wisp_albedo.png` (422218 B, 15:21) unangetastet, damit die w2-Doku reproduzierbar bleibt.
2. Import-Skript unverändert in der Logik; nur die REPO-Konstante auf diesen Worktree
   umgezeigt (Kopie `~/tmp/m11-assets-wisp-flame-op/import-w2.py`), da das Original fest ins
   w2-Repo schreibt:
   `python3 import-w2.py --types wisp --src wisp=/home/ai/games/.assetforge/done/20261130-151029-wisp-f83d/wisp_albedo_flame.png`
   → `ok wisp: public/v2/enemies/wisp/atlas.png (384, 384) <- 20261130-151029-wisp-f83d`

### md5-Nachweis

| Datei | md5 |
|---|---|
| Evidence-Atlas `atlas_w2_flame-op.png` | `d403b5f361000e4f19a50f90f63b243d` |
| Import-Ergebnis `public/v2/enemies/wisp/atlas.png` | `d403b5f361000e4f19a50f90f63b243d` |
| Evidence-Albedo `wisp_albedo_flame.png` | `a753ef9bbd9e4d1a82818be871011af6` |
| F83d-Kopie `…/wisp-f83d/wisp_albedo_flame.png` | `a753ef9bbd9e4d1a82818be871011af6` |

→ Import reproduziert den fixierten Atlas **bit-exakt**. `sheet.json.quelle.sha256_16`
ist jetzt `5473a86dd6c65049` (flame-Albedo), Zell-Zuordnung unverändert
(cellPx 96, 4×4, framesSource [0,2,4,6], dirsSource [0,2,4,mirror(2)]).

## K2 — Binden + Test-Pins

`tests/render3d-wisp-flame-op.test.ts` (NEU, 5 Pins, 5/5 grün, tsc rc=0):
1. atlas.png 384² RGBA + md5 bit-exakt dem Evidence-Atlas gleich (`d403b5f361000e4f19a50f90f63b243d`).
2. sheet.json: cellPx 96, 4×4, framesSource [0,2,4,6], dirsSource [0,2,4,mirror(2)] — Zell-Zuordnung
   unverändert; quelle.doneDir f83d, sha256_16 = Flame-Albedo (`5473a86dd6c65049`).
3. Fuß-Pixel-Check auf Quell-Atlas: in den untersten 8 opaken Zeilen je Zelle liegt jeder opake
   Pixel im zentralen 50 %-Band der Figuren-BBox (Taper/Zungen zentral, Beine/Füße seitlich) —
   0 Verstöße in allen 16 Zellen.
4. Detektor-Sanity: die UNBEHANDELTE f83d-Albedo verletzt Pin 3 in 5/8 Zellen der Reihe 0
   (Beleg, dass der Check den Ursprungs-Defekt wirklich erkennt).
5. Geister-RGB: Flame-Albedo hat unter alpha<8 zu 100 % RGB=0 (4 216 656 Pixel geprüft).

## K3 — Probe/Bewegtbild (#26584)

`scripts/m11-wisp-flame-op-probe.mjs` (NEU), pass=true, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader), 0 JS-Fehler.

**Bewegtbild-Beleg (AD-Ebene):** `shots/abnahme/m11-wisp-flame-op-flame-0..3.png` — die 4
Hover-Frames der Richtung S aus dem gebundenen Laufzeitpfad /v2/enemies/wisp/atlas.png
(nearest 4×). Hover-/Schwebe-Pose sichtbar, kein Bein-/Fuß-Rest, Unterseite = elliptischer
Taper + Flammenzungen. Frames differieren (flameDiffs 27,7/53,6/67,9 — Hover-Animation lebt).
GIF: `~/games/.evidence/m11-assets-wisp-flame-op/m11-wisp-flame-op-flame-hover.gif`.

### Befund Binding-Gap (wichtig, ehrlich)

Der render3d-Billboard der Rezept-Klasse `wisp` wird **prozedural** aus
`assets/recipes/enemies/wisp-prop.json` gebacken (`billboards.ts` bindet nur die 16
SHEET_CLASSES via `loadSheetCanvas`; Rezept-Klassen laufen über `bakeClassCanvas`).
Der importierte Flame-Atlas (`public/v2/enemies/wisp/atlas.png`) ist damit aktuell
**Deliverable/AD-Ebene** (gleiche Kette wie die Vorgänger-Lanes: Kontaktbögen
`m11-gegner-luecken-wisp.png`, `m11-gegner-nachbesser-w2-wisp.png` sind Zell-Sichtungen),
aber **nicht im Spiel-Billboard gebunden**. Spiel-Frame-Tick-Sequenz (force-block wisp-Block 8,
closeup) zeigt den prozeduralen Gold/Schwarz-Wisp:
`~/games/.evidence/m11-assets-wisp-flame-op/game-frame/` + Zell-Truth des Runtime-Blocks:
`shots/abnahme/m11-wisp-flame-op-zelltruth-block8.png`. Bindungs-Bedarf (fremde Datei
billboards.ts) als eine Zeile in `~/games/.dispatch/requests.md` gemeldet — kein Selbst-Eingriff.

Probe-JSON: `~/games/.evidence/m11-assets-wisp-flame-op/probe.json` (Renderer-String,
flameDiffs, frameDiffs, Gates).

## K4 — AD-Re-Sichtung
(folgt)
