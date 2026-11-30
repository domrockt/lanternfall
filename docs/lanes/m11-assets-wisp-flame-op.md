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
(folgt)

## K3 — Probe/Bewegtbild
(folgt)

## K4 — AD-Re-Sichtung
(folgt)
