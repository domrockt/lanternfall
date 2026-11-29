# Lane m11-assets-mooskissen-ersetzen

Dom, „Wünsche von Dom.md“ 16:30Z: das Mooskissen ist der **einzige Ausreißer der Asset-Galerie** —
„sieht irgendwie sinnlos aus“: eine leuchtend grüne Kugel ohne Lesbarkeit. Auftrag: ersetzen, Konzept zuerst.

## Karten (Board)

Briefing nannte den reservierten Block #21483-#21502 — beim Anlegen waren diese IDs bereits vergeben
(konkurrierende Lanes), die Lane-Karten sind daher **#21503-#21506** (K1-K4). K5 ist die Bremse aus dem
Briefing (2 Fehlanläufe der Schmiede → nur K4 committen), keine eigene Karte.

## K1 — Konzept (schriftlich, VOR dem Bau)

**Motiv:** flaches, unregelmäßiges **Moospolster**, das über einen teilsichtbaren **Stein** (Findling)
bzw. eine flache Wurzel wächst — eine Bodendeko, kein freistehender Körper.

**Form (Silhouette):**
- niedrig und flach: Höhe ≈ 25-35 % der Breite (Hügel, keine Halbkugel), breiteste Stelle unten
- unregelmäßiger, gebrochener Umriss: der Polster wächst über die Steinkante herüber, 1-2 Kanten/Beulen,
  flach gezogene Ausläufer am Boden — aus keinem Blickwinkel als Kugel/Ball lesbar
- Stein unten sichtbar (gnehmt/eckig, dunkelgrau-braun), Moos überzieht die Oberseite und eine Seite

**Farbe (Referenz-Rampe aus `assets/world/detail-set.ts`, `SCHILF_RAMP`):**
| Anteil | Farbe | Palette |
|---|---|---|
| 38 % Hauptton | `0x3d5a38` | PAL[30] marsh — gedecktes Moor-Olivgrün |
| 22 % | `0x22382a` | PAL[29] mossDark — dunkles Moosgrün |
| 22 % | `0x7a331a` | PAL[16] emberBrown — brauner Trocken-Anteil (Vertrocknetes) |
| 18 % | `0x16261e` | PAL[28] mossNight — dunkle Basis/Schatten |

- gedecktes Moosgrün in 3 Werten (Licht/Mittel/Schatten), plus braune Trockenflecken
- **verboten:** Neon-/Leuchtgrün, gesättigtes Signalgrün, selbstleuchtende Flächen, Regenbogen-Sprenkel

**Lesbarkeit:** auf einen Blick als „Moospolster auf einem Stein“ erkennbar (Abnahme-Kriterium K3,
Note ≥ 3,5; Kugel/Leuchtkugel = FAIL). Textur ruhig grob/klumpig (Moos-Textur), keine Glättung.

**Technik:** Rezept `assets/recipes/props/moor-mooskissen.json`, `kind: prop`, `px: 512`, `finish: 1500`
(tris-Budget wie bisher gebunden in `PROP_GLB_BINDINGS`).

### Befund Binde-/Platzierungs-Orte (K1-Recherche statt detail-set.ts)
- `src/render3d/detail-set.ts` **existiert nicht** (Briefing-Annahme). Gemeint/fundiert:
  - Farb-Rampe: `assets/world/detail-set.ts` (`SCHILF_RAMP`, Z. 114-118)
  - GLB-Bindung: `src/render3d/propsGltf.ts` Z. 62 `moor_bush → moor-mooskissen (tris 1500)`
  - Platzierung: `src/worldgen/props.ts` Z. 289 (`moor_bush`, 3-5 je Totholz-Gruppe)
  - Low-Poly-Fallback: `src/render3d/props.ts` Z. 419 (`bush()`, PAL[29] mossDark)
- Rezeptname/Dateiname bleibt `moor-mooskissen` → kein Code-Patch nötig, das neue GLB ersetzt das alte.

## K2 — Rezept + Schmiede-Bake

- Konzept-Job (Dom-Standard „Konzept zuerst“): `20261129-154750-moor-mooskissen-konzept-b47d`
  (kind: picture, 4 Varianten, 33 s). Belege: `~/games/.evidence/m11-assets-mooskissen-ersetzen/konzept-b47d/`
- Varianten-Wahl: art-director (Urteil hier eingetragen, sobald abgeschlossen)
- 3D-Bake: Rezept mit `image`-Verweis auf die gewählte Variante (kommt)

## K3 — GLB + Kontaktbogen + art-director

(kommt)

## K4 — Welt-Beleg

(kommt)

## K5 — Bremse (Briefing)

Schmiede-Bake nach 2 Anläufen ohne Ergebnis → **nur K4 committen** (Platzierung/Bindung weg) +
Befund hier in die Lane-Doku. Kein Endlos-Retry, kein Timeout-Hochdrehen (Lehren 14:59/15:29).

## Offene Punkte

- Board-Buchung K1 → `doing` wurde vom WIP-Limit abgelehnt (fremde Lanes #21479/#21480 in doing);
  nachholen, sobald frei.
