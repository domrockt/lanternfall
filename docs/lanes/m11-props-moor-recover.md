# Lane m11-props-moor-recover — Moor-Deko-Ersatz als Einzel-Props

Owner: env-artist (Theo). Kontrolleur: art-director. Board: #15812 K1 · #15813 K2 Rezepte+Submit · #15814 K3 Belege · #15815 K4 Abnahme · #15816 K5 Gegenprobe 24/24.

## Auftrag (Disponent-Entscheid 2026-11-28T23:1xZ)

Bedarfsmeldung m11-props-recipes: Set-Job `20261128-223354-moor-set-deko-3194` (9 Moor-Deko-Objekte, `kind:"set"`) schlug im Concept/Modell-Schritt mit AssetFurnace-Run-Error fehl — 9 von 24 Pflicht-Objekten unbelegt. Ersatz als **EINZEL-Props** (`kind:"prop"`), NICHT als Set: die Set-Fähigkeit des Workers ist ungeklärt, Lane-Regel „kein zweiter Set-Submit" bleibt stehen.

## K1 — Objektliste (9 fehlende Moor-Deko-Objekte, aus moor-set-deko.json übernommen)

| # | Rezept (neu) | Objekt | Kategorie §7.2 | finish |
|---|--------------|--------|----------------|--------|
| 1 | moor-mooskiesel | Runder Moos-Kiesel | Steine | 1500 |
| 2 | moor-schilf | Schilfbüschel, dicke hellgrüne Halme | Büsche | 1500 |
| 3 | moor-torfhuegel | Kuppelförmiger dunkelbrauner Torfhügel | Steine/Gelände | 1500 |
| 4 | moor-wurzel | Dicker knorriger gedrehter Baumwurzelstock | Bäume/Totholz | 1500 |
| 5 | moor-totholzast | Kurzer Totholz-Stamm mit hellem Moos oben | Totholz | 1500 |
| 6 | moor-knochen | Einzelner blasser Elfenbein-Knochen, flach liegend | Deko | 1500 |
| 7 | moor-mooskissen | Weiches rundes Mooskissen | Büsche | 1500 |
| 8 | moor-leuchtpilz | Kleiner Pilz, dicker heller Stiel, leuchtender Teal-Violett-Hut | Pilze | 1500 |
| 9 | moor-steinhaufen | Kleiner Haufen gerundeter grauer Steine | Steine | 1500 |

### Abgleich gegen die 15 erfolgreichen Objekte (keine Doppel-Produktion)

Erfolgreich (Lane-Doku `docs/lanes/m11-props-recipes.md`, Bilanz 15/24):
- Singles (6): moor-laternenpfahl (55c9, PASS), moor-baum-totholz (v2 1779, PASS), moor-findling (5876/d2b6, FAIL), ruinen-grab (2982, PASS), ruinen-torbogen (v2 dd1a, PASS), ruinen-obelisk (v2 c3b4, FAIL).
- Set ruinen-set-steine v2 (1261, 9 Objekte optisch PASS, Budget-Caveat): Säulenschaft, Quaderstein, Bogenfragment, Wandstück, Säulenteil, Postament, Bodenplatte, Schutthaufen, Ziegelhaufen.

Abgleich: **0 Überschneidungen** — alle 9 Moor-Objekte oben sind Neuproduktion, die 9 Set-Steine sind Ruinen-Kategorie (§7.2), getrennte Namensräume (moor-* vs ruinen-*). Keine Doppel-Produktion. ✅

Ergebnis K1: 9 Rezept-Namen fixiert (Tabelle oben). Die verdächtige „leuchtend"-Beschreibung aus dem Set wird je Objekt mitgeführt (Leuchtpilz als eigenes Prop — der Einzel-Prop-Pfad hat in der Vorgänger-Lane funktioniert).
