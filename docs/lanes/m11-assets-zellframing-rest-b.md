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

## K2 Import je Typ (#29600)

`node scripts/m11-enemy-zellframing-rest-b.mjs --import --margin 4` (rc=0).
Je Typ: gemeinsame Union-Bbox über die 16 genutzten Zellen (Zeilen [0,2,4],
Spalten [0,2,4,6]) + 4 px Rand-Inset, quadratisches Fenster, LANCZOS 1:1 auf
96 px je Zelle. Quelle = vorhandener 8×8-Kontaktbogen (`quelle.doneDir`),
kein Re-Forge; Atlas-Layout 384²/4×4, framesSource/dirsSource/Spiegel-Vertrag
und `worldHeightM` unverändert.

| Typ | srcCell | Fenster (side@x,y) | sha256_16 nachher | TOP/16 | BOT/16 |
|---|---|---|---|---|---|
| bog_rat | 281 | 286@-2,2 | 11e88da81b098241 | 0 | 0 |
| witchling | 278 | 293@-6,-10 | bfcde4c19770d165 | 0 | 0 |
| crow | 274 | 298@-11,-11 | 8a24f302149a86ff | 0 | 0 |
| harpy | 273 | 296@-11,-10 | f423bcd12161f31d | 0 | 0 |
| knight | 284 | 308@-11,-18 | 15b30eea02892c27 | 0 | 0 |
| wraith | 276 | 299@-10,-10 | 28eaabd35dfdd9b1 | 0 | 0 |
| spider | 298 | 304@-2,-2 | c2474106f6c9f2c9 | 0 | 0 |

Folge der größeren Union-Fenster: die Figur steht etwas kleiner in der Zelle
(transparente Fläche vorher → nachher: bog_rat 61 691 → 46 810 opake Pixel,
spider 54 277 → 41 423; das ist der Preis für den Rand). `worldHeightM` bleibt
gleich, d. h. im Spiel wird die Figur ~12–18 % kleiner dargestellt als vorher —
bewusst, weil vorher Gliedmaßen an der Zellkante abgeschnitten waren.

`sheet.json` ergänzt nur `zellframing` (Lane, Fenster, Rand, Vorher-Werte) und
einen Satz in `herleitung`; Layout-Felder unverändert.

## K3 Verifikation (#29601)

- Nachher-Probe (`--probe --tag nachher --soll ziel`): **0/16 TOP und 0/16 BOT
  bei 7/7 Typen**, Summe 0/7 Typen mit Kontakt (rc=0).
  Beleg: `~/games/.evidence/m11-assets-zellframing-rest-b/probe-nachher.json`.
- Mindest-Rand je Zelle (alle 4 Seiten, alpha ≥ 8): 3 px bei 6 Typen, 4 px bei
  spider — Testpin ≥ 2 px.
- `tests/render3d-zellframing-rest-b.test.ts`: 35 Tests grün (Format 384²/4×4,
  0 Kantenpixel, Rand ≥ 2 px, Layout-/Anker-Pins inkl. `worldHeightM`,
  Quelle, Spiegel-Vertrag Zeile 3 = Spiegel von Zeile 1).
- `npx tsc --noEmit` rc=0; `npm test` **500 Dateien / 5096 Tests grün**;
  `npm run build` rc=0.
- Runtime-Beleg am dist (`--runtime`): Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein
  SwiftShader), alle 7 Atlanten über `/v2/enemies/<typ>/atlas.png` als 384²
  geladen, **0 JS-Fehler**.
  Beleg: `~/games/.evidence/m11-assets-zellframing-rest-b/runtime.json`.

## K4 Sicht + Doku (#29602)

**Kontaktbogen vorher/nachher** (4× Nearest, 7 Typen, Reihen 0 = Front):
`shots/abnahme/m11-zellframing-rest-b-kontaktbogen.png`.
Rohbild aus `node scripts/m11-enemy-zellframing-rest-b.mjs --contacts`
(3488×3034 erst nach dem Labeln); Labels mit
`convert <roh> -background '#121018' -gravity West -splice 320x0 -gravity North -splice 0x90
 -gravity NorthWest -font /usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf
 -pointsize 46 -fill '#f0e8d8' -draw "text …"`.
Linke Spalte = VORHER (Alt-Atlas, 64 TOP/75 BOT Zellen mit Kantenkontakt),
rechte Spalte = NACHHER (0/0). Im Vorher-Bild sind Kopf (bog_rat, witchling,
knight), Flügel (crow, harpy) und Körper (wraith, spider) an der Zellkante
abgeschnitten; nachher steht jede Figur vollständig mit Rand in der Zelle.

**In-Game-Beleg** `shots/abnahme/m11-zellframing-rest-b-ingame.png`
(neuer Modus `--ingame` im Lane-Skript): echter Renderer, Closeup-Kamera,
7 Typen als gepinnte Billboard-Instanzen (`__lf3dBillboards.setInstanceOverride`,
Reihen vor der Kamera), Sim-Zeit eingefroren. Renderer-String
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein
SwiftShader), **7/7 Typen im Frustum**, **0 JS-Fehler**.
Beleg: `~/games/.evidence/m11-assets-zellframing-rest-b/ingame.json`.
Im Bild sichtbar und vollständig: knight (links), wraith (Mitte oben),
witchling (Mitte), harpy (rechts), spider (unten Mitte), crow (klein, Mitte),
bog_rat (klein, links unten) — keine angeschnittenen Gliedmaßen.

**art-director: PASS, 4/5** (eigene, strengere Zählung alpha > 0, nicht ≥ 8):
in allen 384 Zellen der 7 Atlanten kein einziger Pixel an einer Zellkante;
Skalierung je Typ gleichmäßig (Frontzeilen-Ratios 0,81–0,88 → kein
Frame-zu-Frame-Zittern). Noten je Typ 4/5.

Vom AD benannte, ehrlich dokumentierte Grenzen (kein Blocker, Ziel der Lane
war 0 Zellkontakt + unverändertes Layout):
1. **Figuren kleiner:** 74–90 % der alten Höhe (harpy 77 %, crow 74 %,
   knight 82 %, witchling 85 %, spider 88 %, bog_rat 90 %, wraith 83 %) — der
   Preis für den Rand; crow/harpy sind auf Distanz nur noch als Silhouette
   lesbar. Ein Re-Forge (größer gerenderte Quelle) wäre der einzige echte
   Hebel, ist aber nicht Teil dieser Lane.
2. **Basis-Lift:** der Anker liegt an der Zellunterseite, der Mindest-Rand
   unten ist 3–4 px → die unterste Fußzeile steht 3–4 px (≈4 % der Zellhöhe)
   über der Zellbasis. Der Median-Bot-Rand ist größer (6–13 px), weil er über
   alle Frames des Laufzyklus gemessen ist (Beine heben). Eine Verschiebung
   des Fensters nach unten würde den 0-Kontakt wieder aufheben (unterste
   Zeile läuft aus der Zelle), deshalb bewusst NICHT gemacht.
3. **4/7 Quellen mit `srcEdgeTouch`** (crow/harpy r4/c6, knight r0/c2,
   wraith r2/c4): dort berührt die Figur schon im 8×8-Forge-Bogen die
   Quell-Zellkante; diese 1 px fehlen weiterhin (nur nicht mehr am
   Atlas-Rand). Re-Forge-Thema, in `sheet.json` als `srcEdgeTouch` geführt.



