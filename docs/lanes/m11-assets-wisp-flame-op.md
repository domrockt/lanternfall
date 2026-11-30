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
   Präzisierung (AD-Re-Sichtung): das gilt für die **2232²-Albedo**; der Import-Downsample
   (LANCZOS) erzeugt im 384²-Atlas einen neuen 1–2 px-Kontur-Fringe (3 337 Sub-Alpha-RGB-Pixel,
   alle ≤ 3 px an der Silhouette, 0 isolierte Specken) — im Spiel unsichtbar
   (Alpha-Test discard < 0,5, NearestFilter, billboards.ts).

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

## K4 — AD-Re-Sichtung (#26585)

art-director-Subagent, Sichtung aller 16 Zellen (2× nearest) + 4 Hover-Frames (4× nearest) +
8×-Unterseiten-Crops gegen die Vorher-Belege (`m11-gegner-luecken-wisp.png`,
`m11-gegner-nachbesser-w2-wisp.png`):

**Urteil: PASS — Note 4/5, „muss neu: nichts".** Abnahmekriterium >= 4/5 erfüllt.

| Musspunkt | Urteil |
|---|---|
| 1. Kein Bein-/Fuß-Rest (Bewegtbild + alle 16 Zellen) | PASS — keine Laufbeine/Zehen/Fuß-Pixel; Unterseiten-Tuft zentral (kongruent mit K2-Pin 3) |
| 2. Unterseite = schwebende Flamme (Taper + Zungen), Schwebe-Pose | PASS — Seiten-/Rückansicht eindeutig Flammenenschweif, kein Bodenkontakt |
| 3. Kontur ohne Specken | PASS — 0 isolierte Specken; Fringe nur 1–2 px an der Silhouette, im Spiel unsichtbar (Alpha-Test) |
| 4. Identität Irrlicht/Geist (kein erdgebundener Gnom) | PASS — schwebender Teardrop-Geist mit Flammenhaube |

Restpunkte (nicht blockierend, dokumentiert):
1. **Zell-Framing-Clipping:** 13/16 Zellen berühren mit der Flammenhaube die Zell-Oberkante —
   Vorher-ATLAS-identisch (13/16 TOP, 10/16 BOT), also KEINE Regression der Flammen-OP, sondern
   separates Framing-Problem des 96er-Zell-Imports. Als Bedarf in `~/games/.dispatch/requests.md`
   gemeldet (eigene Karte).
2. Frontaler Zungen-Tuft klein/symmetrisch — in Nahaufnahme leicht fußverdächtig; optionaler
   1 px asymmetrischer Zungen-Flick AUF DER ALBEDO (kein Forge-Re-Render), falls eine Folgelane
   die Lesbarkeit weiter schärfen will.
3. Erhaltener Arm mit Finger-Nubs liest sich als Schweb-Geste (AD: stilistisch okay).

Fix-Iterationshebel bleibt die Albedo/Import-Kette (kein Forge-Re-Render) — hier nicht nötig
(„muss neu: nichts"), Lane damit abgeschlossen.
