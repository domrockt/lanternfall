# Lane m11-assets-zellframing-rest-b — Zell-Framing-Rest B (7 Typen)

Ziel: die letzten 7 Bestands-Gegneratlanten zellrand-frei machen
(`bog_rat`, `witchling`, `crow`, `harpy`, `knight`, `wraith`, `spider`).
Werkzeug: `scripts/m11-enemy-zellframing-rest-b.mjs` (Kopie des erprobten
`m11-wisp-zellbleed-import.mjs`), Modi `--probe` / `--import --margin N` /
`--contacts` / `--runtime`. Nur Pixel-Messung, kein flock.

## K1 Proben-Vorher (#29599)

`node scripts/m11-enemy-zellframing-rest-b.mjs --probe` (rc=2, weil Kontakt > 0):

| Typ | TOP/16 | Soll | BOT/16 | Soll | srcCell | Quell-Zellen mit Kantenkontakt |
|---|---|---|---|---|---|---|
| bog_rat | 14 | 14 | 16 | 16 | 281 | – |
| witchling | 14 | 14 | 13 | 13 | 278 | – |
| crow | 8 | 8 | 8 | 8 | 274 | R4/C6 |
| harpy | 8 | 8 | 7 | 7 | 273 | R4/C6 |
| knight | 8 | 8 | 3 | 3 | 284 | R0/C2 |
| wraith | 7 | 7 | 12 | 12 | 276 | R2/C4 |
| spider | 5 | 5 | 6 | 6 | 298 | – |

Alle 7 Werte reproduzieren die Inventar-Messung aus `requests.md`
(m11-assets-wisp-zellbleed-import) **exakt**, keine Abweichung, nichts gerundet.
Summe: 7/7 Typen mit Zellkontakt, TOP 64, BOT 75 Zellen.

Belege: `~/games/.evidence/m11-assets-zellframing-rest-b/probe-vorher.json`,
Vorher-Atlanten als Kopie `~/games/.evidence/m11-assets-zellframing-rest-b/atlas-vorher/<typ>.png`.

Hinweis Quell-Kontaktbogen: bei crow/harpy (R4/C6), knight (R0/C2) und wraith
(R2/C4) berührt die Figur im 8×8-Forge-Bogen bereits die Quell-Zellkante. Ein
Crop kann nur den sichtbaren Inhalt mit Rand versehen; sollte dort eine
Gliedmasse im Bogen selbst beschnitten sein, ist das ein Befund für den
art-director (kein Re-Forge in dieser Lane).
