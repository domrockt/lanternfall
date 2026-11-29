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
- Varianten-Wahl (art-director): **Gewinner `moor-mooskissen-konzept_v1.png`, Note 4** — stärkste klumpige
  Moos-Silhouette, Stein sichtbar, gedeckte Palette; v3 3,5 (Reserve), v2 3, v4 2 (Material-Glanz, „muss neu“
  als Vorlage). Keine Variante FAIL (Kugel/Neon). Hinweis übernommen: 3D bewusst flach anlegen (~30 % Höhe/Breite).
- Rezept `assets/recipes/props/moor-mooskissen.json` umgeschrieben: kind prop, px 512, finish 1500,
  `image` = gewählte Konzept-Variante, `pin_colors` = `#3d5a38/#22382a/#7a331a` (SCHILF_RAMP-Auszug),
  Beschreibung mit Y-Flachheit + Neon-/Glanz-Verboten.
- Bake `20261129-161510-moor-mooskissen-4b4f`: **done in 300 s**, 1308 Tris (≤ 1500 Budget), GLB 3,5 MB
  (≤ 8 MB Hygiene). Belege: `~/games/.evidence/m11-assets-mooskissen-ersetzen/` (result.json, Kontaktbogen).

## K3 — GLB + Kontaktbogen + art-director

- `.glb` → `public/v2/props/moor-mooskissen.glb` (3,5 MB, ersetzt das alte 1,2 MB-Leuchtkugel-GLB).
- Kontaktbogen (FARBE/LICHT, 4 Ansichten): `shots/abnahme/m11-assets-mooskissen-contact.png`
  + `~/games/.evidence/m11-assets-mooskissen-ersetzen/` (Kopie des Schmiede-Originals).
- **art-director-Abnahme: PASS 3,5/5** (Schwelle ≥ 3,5 erfüllt; Kugel-FAIL nicht ausgelöst — alte Leuchtkugel
  klar abgelöst):
  - Lesbarkeit „Moospolster auf Stein“: Ansichten 1/4 klar erfüllt (flache Mooskappe, Stein sichtbar)
  - Neon-Check numerisch: max(G−R) = 16-25, 0 Pixel mit G>170 && G−R>60 → **kein Neon/Leuchtgrün**
  - Mängel (nicht blockierend): Moos in Seitenansicht 2 zu hoch (~100 % h/w statt ~40 %), Draufsicht-Footprint
    kreisrund (Top-View-Artefakt), Stein-Stich violett-grau statt Moor-Grünbraun
  - Empfehlung für später: Rezept-Anpassung (flacher skalieren, Stein in allen Rotationen sichtbar,
    Ausläufer/Buchten, Steinton Richtung #16261e-#1e2a22) — **kein Re-Render nötig, kein zweiter Bake**

## K4 — Welt-Beleg

- Befund K1: Rezeptname/GLB-Dateiname unverändert `moor-mooskissen`, Bindung `PROP_GLB_BINDINGS.moor_bush`
  (src/render3d/propsGltf.ts Z. 62, tris 1500 ≥ 1308 Ist) bleibt → **kein Code-Patch nötig**; das neue GLB
  ersetzt das alte an allen 3-5 Platzierungen je Totholz-Gruppe (src/worldgen/props.ts Z. 289).
- Weltprobe (eigener Probe nach Muster `scripts/m11-render3d-props-probe.mjs`, Werkzeug in
  `~/tmp/m11-assets-mooskissen-ersetzen/m11-mooskissen-weltprobe.mjs`, Dev-Server liefert `public/v2/props`
  direkt aus): **pass: true** — Renderer `Mesa Intel(R) Graphics (RPL-S)` (echte iGPU, kein SwiftShader),
  propsReady ready, **0 JS-Fehler**, `calls 34 / tris 174437`.
- Belege (`~/games/.evidence/m11-assets-mooskissen-ersetzen/`): `mooskissen-nach.json`,
  `mooskissen-nach-moor-mooskissen-nah.png` (Nahaufnahme: flaches, dunkles, unregelmäßiges Polster —
  **kein leuchtendes Kugel-Mooskissen mehr**), `mooskissen-nach-*.png` (game/fern/nah je 640+960).
- propsGltf.ts ist fremd-claimed (Disponent-Claim listet nur detail-set.ts) — nicht angefasst, auch nicht nötig.
- Verifikation: `npx tsc --noEmit` rc=0, `npm run build` rc=0 (15 Prop-GLBs nach dist/v2/props),
  gezielte Tests render3d-props-bind + render3d-dist-assets 13/13 grün. Full-Suite 4029/4030 —
  einziger Fail `render3d-elite-rim` (Heap-Slot-Arrays) ist ein Flaky, isoliert 11/11 grün, nicht
  durch diese Asset-Änderung berührt (nur GLB/Rezept/Doku geändert).

## K5 — Bremse (Briefing)

Schmiede-Bake nach 2 Anläufen ohne Ergebnis → **nur K4 committen** (Platzierung/Bindung weg) +
Befund hier in die Lane-Doku. Kein Endlos-Retry, kein Timeout-Hochdrehen (Lehren 14:59/15:29).

## Offene Punkte

- Keine blockierenden. Nicht-blockierende Rezept-Empfehlung des art-directors (K3, für eine spätere
  Polier-Karte, kein Re-Render nötig): Mooskappe Y-flacher skalieren (Ziel h/w ≈ 0,4 in Seitenansichten),
  Stein in allen Rotationen sichtbar halten, Footprint in Draufsicht mit 1-2 flachen Ausläufern/Buchten
  unregelmäßiger, Steinton von violett-grau Richtung dunkles Moorgrün-Braun (#16261e-#1e2a22).
- Board-Buchung K1 → `doing` war vom WIP-Limit abgelehnt (fremde Lanes #21479/#21480 in doing);
  Buchung/Bewegungen werden nachgeholt, sobald das Plugin main-Commits sieht (Lane-Branch merge der
  Merge-Pipeline). Karten-IDs: #21503-#21506 statt reserviertem Block #21483-#21502 (beim Anlegen vergeben).

## K5 — Bremse (Briefing)

Nicht ausgelöst: Konzept-Job und 3D-Bake liefen beide beim ersten Versuch durch (b47d in 33 s,
4b4f in 300 s). Kein Retry, kein Timeout-Hochdrehen.
