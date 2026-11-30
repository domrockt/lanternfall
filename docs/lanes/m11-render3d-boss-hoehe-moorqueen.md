# Lane m11-render3d-boss-hoehe-moorqueen

Bedarf (requests.md, Eintrag `[m11-render3d-zielgroesse-klassen]` 2026-11-29): Band-Regel
Dom/Wünsche 12:15Z — Bosse 2,4–3,0 m und ≥ 15 % Bildhöhe @ dist 25;
gemessen (pixelScan, `~/games/.evidence/m11-render3d-boss-hoehen/soll.json`):
moor_queen 10,72 % bei 1,75 m → ≥ 15 % braucht h ≥ 2,47 m. Vorgesehener Fix:
`WORLD_HEIGHT_M.moor_queen 1.75 → 2.5` (Kamera-Distanz NICHT ändern, Urteil
Lane m11-render3d-kamera-zielbild: dist ≤ 17,7 kollidiert mit Sichtfeld 18–22 m).

Karten: #22994 (K1 Belege) · #22995 (K2 Fix) · #22996 (K3 Nachher/Abnahme).

## Zentraler Befund: Fix ist bereits gemerged

Der briefingte Ein-Zeilen-Fix ist **bereits umgesetzt und gemerged** — durch die
Lane `m11-render3d-zielgroesse-klassen`, Karte #20776 (K2), Merge **10d4fa72**
(„Zielgroessen-Klassen K1-K4 … moor_queen 2,5 m nach Band-Regel Wuensche 12:15Z“,
Merge-Freigabe Lead 2026-11-29T14:46Z; Review-Karten #21083–#21086 via
Merge-Commit 44020b0d). Diese Lane wurde aus derselben requests.md-Bedarfsmeldung
geschnitten, nachdem der Bedarf dort auf `WARTEND` stand — die kollidierende
Claim-Annahme („bosses.ts claim-belegt durch m11-render3d-boss-atlas-rerender“)
traf zum Merge-Zeitpunkt nicht mehr zu.

**Entscheidung (kein Duplikat-Edit):** `src/render3d/bosses.ts` trägt den Wert
bereits exakt wie gebrieft (`moor_queen: 2.5,` Z. 91, Kommentar Z. 82–87 mit
Band-Regel, Messung und Referenz bell_golem). Eine erneute Änderung wäre ein
No-op; diese Lane liefert daher frische, unabhängige Vorher/Nachher-Belege im
eigenen Harness und verifiziert Test-Pins, Build und Abnahme. Keine Zeile Code
geändert, keine Kamera-Distanz angefasst, keine anderen Bosse berührt.

## K1 — Belege sichern (#22994)

Alle Mess-JSONs/PNGs außerhalb des Repos: `~/games/.evidence/m11-boss-hoehe-moorqueen/`
(eigener Lane-Ordner).

- **Vorher-Beleg (Bedarf):** `~/games/.evidence/m11-render3d-boss-hoehen/soll.json`
  (pixelScan 10,72 % @ dist 25, h 1,75) — referenziert.
- **Frischer Vorher-Re-Render im eigenen Harness:** zur Ehrenrettung des Vorher-Zustands
  wurde der Wert temporär auf 1,75 zurückgesetzt (Probe-Run), **sofort revertd**
  (`git checkout -- src/render3d/bosses.ts`, Verifikation grep 2.5 — Worktree sauber):
  `before.json` misst **moor_queen 10,72 % @ 25,00 m** (1280×720) — deckungsgleich
  mit der Bedarfsmeldung. Shot `before-bosse-1280x720.png`.
- **Nachher:** `nachher.json` + `nachher-bosse-1280x720.png` (siehe K3).
- Probe: `scripts/m11-boss-hoehen-probe.mjs` (bestehend, unverändert übernommen),
  Entry `src/render3d/index.html?sim=bind&res=host&probe=1`, beide Runs
  `rendererValid=true`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S)…)`
  (kein SwiftShader), 0 JS-Fehler, PASS=true.

## K2 — Fix prüfen (#22995)

- `src/render3d/bosses.ts` Z. 91: `moor_queen: 2.5` — **bereits gemerged** (oben),
  Kommentar mit Band-Regel Dom/Wünsche 12:15Z + Messbeleg vorhanden. Kein Edit.
- **Test-Pins verifiziert (gepinnt, nicht gelockert):**
  - `tests/render3d-zielgroesse-klassen.test.ts` Z. 165–166: Pin
    `expect(WORLD_HEIGHT_M.moor_queen).toBe(2.5)` (Kommentar „Band-Fenster-Fix #20776“).
  - `tests/render3d-kamera-zielbild.test.ts` Z. 136–145: Pin `toBe(2.5)` +
    Band-Urteil ≥ 15 % (fracPct über echte Kameraprojektion).
  - Kein Test pinnt 1,75 — kein Test-Edit nötig, keine area-Erweiterung.
- Zielkarten-Tests grün (4 Dateien, 39 Tests): zielgroesse-klassen,
  kamera-zielbild, boss-sim-bind, boss-stage.

## K3 — Nachher/Abnahme (#22996)

**Nachher-Messung (`nachher.json`, 1280×720, Renderer Mesa Intel RPL-S, 0 Fehler):**

| Boss | heightM | Bildhöhe @ dist | Band 2,4–3,0 m / ≥ 15 % |
|---|---|---|---|
| **moor_queen** | **2,50** | **15,69 % @ 25,00 m** | **✓ (vorher 10,72 % @ 1,75 m)** |
| bell_golem | 2,70 | 16,66 % @ 25,51 m | ✓ unverändert |
| bone_lord | 3,00 | 19,14 % @ 25,00 m | ✓ unverändert |
| pale_shepherd | 2,90 | 18,37 % @ 25,16 m | ✓ unverändert |
| coven | 2,80 | 16,67 % @ 23,24 m | ✓ unverändert |
| hollow_king | 3,00 | 18,15 % @ 22,75 m | ✓ unverändert |

- moor_queen 15,69 % @ 25,00 m ≥ 15 ✓ — Kreuzquelle: `~/games/.evidence/m11-render3d-zielgroesse-klassen/after-k2.json`
  misst 15,69 % (Referenzebene) / 15,66 % roh @ 25,3 m — deckungsgleich.
- Abnahme-Shot (in git): `shots/abnahme/m11-boss-hoehe-moorqueen-nachher.png`
  (harness shot, MOORKÖNIGIN-Banner + Boss-Klassen sichtbar).
- `npm run build` rc=0 · `npx tsc --noEmit` rc=0 · `npm test` rc=0 (416 Dateien).
- Kamera-Distanz unverändert; keine anderen Bosse angefasst.

## Offene Punkte

- Keine. Der Bedarf aus requests.md `[m11-render3d-zielgroesse-klassen]` ist durch
  Merge 10d4fa72 erfüllt; diese Lane dokumentiert das mit frischen Belegen und
  schließt die Bedarfsmeldung ab (Hinweis für den Disponenten: Doppel-Lane zur
  selben Meldung — Bedarf nach Merge nicht erneut schneiden).
