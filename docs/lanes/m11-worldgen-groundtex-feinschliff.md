# Lane m11-worldgen-groundtex-feinschliff

Ziel: Die drei optionalen Nachbesserungen (a)-(c) aus der art-director-Abnahme der
Lane m11-worldgen-groundtex-struktur (PASS — 4/5) umsetzen, ohne die bestätigten
Kriterien zu gefährden. Alle Hebel in `src/worldgen/groundtex.ts` (claim-frei,
groundtex-struktur gemergt). Kein Edit an terrain.ts/WorldField.

Board-Karten: #22890 (K1), #22891 (K2), #22892 (K3), #22893 (K4).

## Instrument

`scripts/m11-groundtex-feinschliff-probe.mjs` — misst die drei Hebel direkt auf den
Textur-Daten (keine flock-Sperre, Standbild; Nah-Cams mit `--shots` via vite +
Playwright, gleiche Kamerapunkte wie die Struktur-Lane). JSON/PNG nach
`~/games/.evidence/m11-worldgen-groundtex-feinschliff/`:

- **Riss-Dichte-Metrik** über die exakte Debug-Maske: Kern-Pixel, Knoten-Anteil
  (5x5-Umgebung zu >= 18/25 Kern = echtes Gewirr; Junction-7 allein verwechselt
  Kreuzungen mit 3-px-Band-Innenpixeln — deshalb beides gemessen), Netzwerk-Verbund.
- **Rand-Gradient**: mittlerer/p90/max Lumasprung über Pfützen-Grenzkanten
  (4-Nachbarn der Debug-Maske).
- **Kachel-Diff je Versatz**: Paar-Diff der Varianten + zusammengesetztes
  2x2-Chunk-Raster (1024 px) mit `groundTileVariant`-Zuteilung; Naht an
  Chunk-Grenzen gegen Kontroll-Diff im Kachel-Inneren.
- `--sweep`: EIN Suchlauf mit festem Limit (12 Kombinationen) über die
  Verzweigungs-Parameter (Tuning = Suchskript, Argus 27.11.).

## Vorher/Nachher (Probe-JSONs, Seed 1234)

| Metrik | Vorher | Nachher (K1/K2/K3) |
|---|---|---|
| (a) Riss-Dichte (Kern-Pixel) | 11 549 | **7 433** (−36 %) |
| (a) Knoten-Anteil (Gewirr) | 0,4438 | **0,2232** (−50 %) |
| (a) Kern-Band (>= 3 Kern-Nachbarn) | 1,0 | 1,0 (2-3 px + Saum ERHALTEN) |
| (a) Netzwerk größte Komponente | 0,903 | **0,913** (verbunden) |
| (b) Rand-Sprung meanStep | 66,17 | **29,21** (−56 %; p90 104 → 49, max 169 → 112) |
| (b) Pfützen-Maske | — | **bytegleich** (Differenz 0 Pixel, Beleg unten) |
| (c) Paar-Diff der Varianten | 0 (exakte Wiederholung) | **21,91** |
| (c) Komposit-Naht (2x2 Chunks) | 20,2/13,9 | 23,9/13,4 <= 2x Kontrolle 13,72 + 4 |
| Erhalt: Neutralität / Makro-Spread / kachelbar / deterministisch | ok | ok (0 / 81,8→81 / ja / ja) |

Akzeptanzgrenzen waren VOR der Messung festgelegt (K1: knot <= 0,3, kernPx
5 500-9 000, wide >= 0,95, largest >= 0,5; K2: meanStep <= 50; K3: Paar-Diff > 0,
Naht <= 2x Kontrolle + 4). Beide Probe-Edit-Iterationen: junction7-Metrik ergänzt
(verwechselte Kreuzungen mit Bandbreite) + `finish()`-Bugfix nach `--shots` —
dokumentiert, nicht Resultat-Politur.

## Umsetzung

- **K1 (#22890, f9cd3214):** Verzweigungsgrad deterministisch je Seed begrenzt:
  globales Zweig-Budget 14 je Kachel, Zweig-Wahrscheinlichkeit 0,06 → 0,02,
  Queue-Tiefe 3 → 2, Sub-Walk-Budget 3x70 → 1x70, Kette 0,8 → 0,7. Parameter aus
  dem EINMALigen Sweep-Lauf (12 Kombinationen, Zielkorridor knot minimal bei
  kernPx 5 500-9 000). Risskerne (Radius 1,0-1,5 = 2-3 px) und 1-px-Saum
  unverändert.
- **K2 (#22891, bc6267b8):** Pfützenrand über ~1-2 px antialiasing: Bandbreite aus
  dem lokalen Gradienten des Pfützen-Rauschs (Minimum gegen flache Stellen),
  smoothstep-Blende zwischen Trockenwert (inkl. Ufer-Saum, ebenfalls weich
  gerampt statt harte Schwelle bei T-0,05) und Pfützenwert; Feinkorn-Dämpfung
  (0,4 → 0,05) läuft jetzt über dieselbe Blende statt hart an der Masken-Grenze.
  Die Pfützen-FORM (Debug-Maske, Schwelle GROUND_PUDDLE_T) ist bytegleich —
  belegt mit Masken-Diff alt/neu = 0 Pixel.
- **K3 (#22892, ce1c04f9):** `GROUND_TILE_VARIANTS = 2` +
  `groundTileVariant(cx, cz, seed)` (deterministische Zuteilung je Chunk-Position).
  Varianten teilen die MAKRO-Felder (Nass-Patches, Pfützen → Naht-Kontinuität an
  Chunk-Grenzen), unterscheiden sich in der MIKRO-Struktur (Risse, Korn,
  Schimmer) → Kachel-Wiederholung gebrochen, wo Varianten wechseln. Variante 0
  bytegleich zur Basis. **Rotation bewusst verworfen:** sie würde das geteilte
  Makro-Feld mitdrehen und die Naht an Chunk-Grenzen brechen (Erhalt
  "Kachelung"); die Varianten erreichen das Ziel ohne diesen Preis.
- **K4 (#22893):** Nah-Cam vor/nach (game-Distanz, Moor-Nacht, Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein
  SwiftShader, 0 JS-Fehler), Abnahme-Bilder, Tests, Doku.

## Belege

- Probe-JSONs/PNGs: `~/games/.evidence/m11-worldgen-groundtex-feinschliff/`
  (`feinschliff-probe-vor/nach-k1/nach-k2/nach-k3/nach.json`, Tex-1x/4x,
  Varianten-PNGs, Nah-Cams vor/nach je Kamerapunkt).
- In git (Abnahme): `shots/abnahme/m11-groundtex-feinschliff-*.png` (vor/nach
  4x-Struktur, Variante 1, Nah-Cam 0/1 vor/nach).
- Tests: `tests/render3d-groundtex-feinschliff.test.ts` — 13 Tests (K1/K2/K3 +
  Erhalt-Pins Neutralität, Makro >= 65, Determinismus); Struktur-Lane-Pins
  (`worldgen-groundtex-struktur.test.ts`, 11) und wiring (6) weiter grün.

## Erhalt-Pflicht (Ok-Liste der Struktur-Lane) — geprüft je Karte

Neutralität (maxDev 0), 2-Skalen-Patches (Makro-Spread 81,8 → 81), Feinkorn
(Struktur-Tests grün), Kachelung (Naht <= Kontrolle, Basis UND jede Variante),
Spiellook-Lesbarkeit (Nah-Cam vor/nah gesichtet: Stimmung/Makro unverändert,
Netzwerke ruhiger, Ränder weicher). art-director-Urteil: siehe unten.

## Abnahme (K4)

- art-director-Urteil: **PASS — 4,0/5** (Erhalt ">= 4/5 bleibt" erfüllt).
  - (a) Riss-Verzweigung: **4,5/5** — "Knäuel aufgelöst zu offenen Schleifen,
    Makro-Layout unangetastet", auslieferungsreif.
  - (b) Pfützenränder: **4,0/5** — Rand-Sprung mehr als halbiert, kein
    Vektor-Strich mehr; kleiner Rest glatter Fadenstrecken bei den RISSEN
    (nicht Pfützenrändern) — nachbessern im nächsten Textur-Touchpass,
    kein Blocker. → Offene Punkte.
  - (c) Kachel-Wiederholung: **3,5/5 vorbehaltlich Wiring** — Variante 1 im
    Bild klar verschieden (Paar-Diff 21,91), aber im Nah-Cam läuft weiter
    Variante 0; endgültige Abnahme erst nach terrain.ts-Wiring (Nah-Cam mit
    gemischten Varianten erneut einreichen; dabei Mikro-Kontrast-
    Unterschied der Varianten im Spielmaßstab prüfen). → Offene Punkte.
  - Erhalt-Kriterien: Neutralität / 2-Skalen-Patches / Feinkorn /
    Spiellook-Lesbarkeit PASS; Kachelung wie oben (Wiring-Vorbehalt).
- `npm run build` rc=0, `npx vitest run` 4322/4322 grün (414 Dateien).

## Offene Punkte

- **(b) Rest-Fadenstrecken der RISSE** (AD 4,0/5, "kein Blocker"): einzelne
  lange, regelmäßig verlaufende Riss-Strecken im 4x-Nachher noch zu glatt —
  Unregelmäßigkeit (Dicke/Verlauf) im nächsten Textur-Touchpass.
- **(c) Endabnahme nach Wiring**: terrain.ts nutzt weiter nur Variante 0 (einzelne
  Textur, alle Chunks) — der Wiederholungs-Effekt im Spiel wirkt erst mit dem
  Wiring (je Chunk `groundTileVariant` + Variante-Textur). Kein Edit in dieser
  Lane (terrain.ts fremd); Anfrage in `~/games/.dispatch/requests.md` eingetragen.
  Bis dahin bleibt die AD-Anmerkung "Kachel-Wiederholung sichtbar" im Spiel
  bestehen (Datenbasis ist fertig und gepinnt). Beim Wiring: Mikro-Kontrast
  Variante 0 ↔ 1 im Spielmaßstab prüfen.
- Probe-Skript-Edit-Iterationen: 2 (+1 Bugfix ohne Messbezug) — Limit eingehalten.
