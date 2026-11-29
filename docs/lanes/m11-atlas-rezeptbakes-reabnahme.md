# Lane m11-atlas-rezeptbakes-reabnahme — Rezept-Fixes + formale art-director Re-Abnahme der 14 Rezept-Bakes

**Auftrag:** Offener Punkt aus `docs/lanes/m11-render3d-atlas-humanoid-classes.md` Z.192–198
(Erstabnahme FAIL 16/30; alle 16 Humanoid-Sheets PASS, Maengel nur bei den 14 Rezept-Bakes;
Bake-Framing-Wurzel dort bereits gefixt und alle 14 Blöcke neu gebacken): die benannten
Rezept-Maengel fixen, die Framing NICHT lösen kann (centipede-Segmentkette, witchling/
voidcaller-Farbtrennung, slime/mudling/toad-Kanten), betroffene Blöcke neu backen und die
FORMALE art-director Re-Abnahme aller 14 Rezept-Bakes führen (Note ≥ 4/5 je Typ, max. 2 Runden).

**Board-Karten:** #18506 K1 (Rezept-Fixes + Forge-Jobs) · #18507 K2 (Re-Bake + Kontakt-Shots) ·
#18508 K3 (formale Re-Abnahme) · #18509 K4 (Lane-Doku + Abschluss) — siehe .opencode/board.json.

**Evidence:** `~/games/.evidence/m11-atlas-rezeptbakes-reabnahme/`
**Vorher-Belege (Erstabnahme/Nachbesserung):** `~/games/.evidence/m11-render3d-atlas-humanoid-classes/`
(`k5-kontakt-block*.png` = Erstabnahme-Stand, `k5r2-kontakt-block*.png` = nach Framing-Fix)

## K1 — Rezept-Fixes (#18506)

Nur Rezepte geändert (`assets/recipes/enemies/`); `TYPE_CLASS_IDS`/`SHEET_CLASSES` (SSOT)
unangetastet; Animations-Pivots/-Phasen unverändert (Pins grün: tests/render3d-atlas-humanoid +
humanoid-r2, 60/60).

| Typ | Mangel (Erstabnahme) | Fix (Rezept-Ebene) |
|---|---|---|
| centipede | Segmentkette unlesbar (lose blasse Klumpen, 0.06-Lücken je Segment) | Segment-z-Tiefe 0.2→0.28, Kopf 0.24→0.3 → 0.02-Überlappung = geschlossene Kette; Tonrhythmus candleWhite (Kopf) + boneLight/bone je Segment; Segmente 0.34 breit (Kopf 0.3) → Front-/Rückansicht zeigt die Kette hinter dem Kopf |
| slime | Kanten (Sockel+Mitte verschmolzen) | Stufen fogBlue/blueGrey/paleMist (vorher fogBlue/fogBlue/blueGrey) — 3 klare Stufenkanten, Glanzkuppe |
| mudling | Kanten | Stufen mossNight/marsh/mossDark (vorher marsh/marsh/mossDark) — dunkler Bodenkontakt, bleibt erdiger als slime |
| toad | Kanten (helles Vollband auf Kopfhöhe las wie ein Leuchtband, Augen wie Lampen auf der Kopfplatte) | Maulband als schmale Lippe [0.4,0.07,0.1] unten VORN an der Kopfunterkante; Kopf eine Stufe heller (marsh) → klare Kopf-/Body-Kante; Augen als dunkle mossNight-Höhle + kleine Glow-Pupille an der Gesichtsfront; Warzen auf den Rücken |
| voidcaller | mit witchling verwechselbar (beide violett/blaugrau, amber-Akzente) | Rezept auf near-black midnight slate + ember-orange Sigil umschrieben; Forge-Re-Render (Job `20261129-081012-voidcaller-8c6b`, done 274 s) |

**Forge-Grenze + Retouch:** Der Forge-Palette-Snap hat „near-black" auf dieselbe blueGrey-Rampe
gesnappt wie witchling (100 % palettennahe Pixel; Robe-Rampe fog/fogBlue/blueGrey/nightSlate/
mist — Histogramm-Analyse in Evidence). Re-Prompten ist der dokumentiert unzuverlässige Hebel
(Vault: Speckle/Hut-Priors prompt-resistent). Deshalb deterministische **Paletten-Retouch** auf
dem Kontaktbogen: exakte Palettenfarben-Remap fog→nightSlate, fogBlue→nightMid, blueGrey→night,
nightSlate→nightDeep, mist→fog (25 % der Pixel, Haut/Sigil/Kontur unangetastet; Skript-Ablage
`~/tmp/m11-atlas-rezeptbakes-reabnahme/retouch_voidcaller.py`, Resultat
`~/games/.evidence/m11-atlas-rezeptbakes-reabnahme/voidcaller-r2/voidcaller_contact_night.png`).
Keine Form-/Pixel-Erfindung — nur Tonwertverschiebung innerhalb der Spielpalette.

**Sheet-Ableitung voidcaller (public/v2/enemies/voidcaller/atlas.png + sheet.json):** 512²,
4×4 Zellen à 128 px; Kontakt (8×8, 837-px-Zellen, Alpha) → 48-px-Inset-Crop → BILINEAR
(Mitchell-Approx) → 128 px. **Ableitungsparameter gegen Bestand validiert** (Diff-Test gegen
die 15 vorhandenen Atlanten): Kontakt-Zeilen **0/1/2** = S/W/N, Reihe 3 = gespiegelte Zeile 1
(nicht 0/2/4, wie die alte sheet.json-Kommentierung „dirsSource [0,2,4]" suggerierte — die
Alt-Atlanten sind mit Zeilen 0/1/2 abgeleitet; Rest-Diff 8–45/255 = Downsampling-Drift,
semantisch identisch). Skript `~/tmp/m11-atlas-rezeptbakes-reabnahme/derive_sheet.py`,
Validierungsbeleg `~/tmp/m11-atlas-rezeptbakes-reabnahme/witchling-vergleich.png`.

**Dateibereich-Hinweis (Disponent):** `public/v2/enemies/voidcaller/*` lag außerhalb der
Lane-Claims (war aber von keinem Job geclaimt); Bedarf vorab in
`/home/ai/games/.dispatch/requests.md` eingetragen. Grund: ohne neue Ableitung wäre die
Rezept-Änderung wirkungslos (K4 verlangt Vorher/Nachher je geändertem Typ).

## K2 — Re-Bake + Kontakt-Shots (#18507)

- Rezept-Blöcke werden zur Laufzeit gebacken (`bakeClassCells`, Framing aus realer Part-BBox —
  Stand der Vorgänger-Lane, unverändert): nach Rezept-Fix + `npm run build` (rc=0) backt der
  kombinierte Atlas automatisch neu.
- **Probe-Skript** `scripts/m11-atlas-reabnahme-probe.mjs` (Muster des Vorgänger-Probes):
  je Block ein In-Game-Shot (`--force-block N`, frische Seite, Shot bei ~2,1 s wie k5/k5r2 —
  sight-Szenen-Kamera fliegt weiter, spätere Shots verdecken die Szene mit der Laterne) +
  **Zell-Truth** (512²-Block aus dem CPU-Atlas-Canvas, nearest 2× → 1024²) als kamerafreier
  Urteils-Beleg. Renderer-Vertrag je Lauf im Evidence-JSON (Mesa Intel(R) Graphics (RPL-S),
  kein SwiftShader; keine FPS-Zählung → kein flock).
- Belege: `shots/abnahme/m11-atlas-reabnahme-block{0..13,20,29}-force-block{N}.png` (in git),
  `~/games/.evidence/m11-atlas-rezeptbakes-reabnahme/zelltruth-block*.png` + `probe-blocks-*.json`.
- 0 JS-Fehler außer den vorbestehenden Asset-404s (bekannt, Vorgänger-Probe identisch).

## K3 — Formale art-director Re-Abnahme (#18508)

**Urteilstabelle Runde 1 (2026-11-29):** TODO art-director

## K4 — Doku + Abschluss (#18509)

TODO (Vorher/Nachher-Bilder je geändertem Typ, Abschlussurteil, offene Punkte).
