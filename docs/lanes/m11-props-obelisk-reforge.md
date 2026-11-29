# Lane m11-props-obelisk-reforge — Obelisk-Reforge mit Clean-Export

Owner: asset-smith (Nora) nach Leitfaden §12. Kontrolleur: art-director (Leitfaden §6.4, PASS ab Note 4).
Board: #17039 K1 Schmiede-Versuch · #17040 K2 Abnahme · #17041 K3 Doku+Abschluss.

## Auftrag

`ruinen-obelisk` war art-director-FAIL (2/5): GLB mit ~30–40° Kippung in 3/4-Ansichten + dunkler
Bodenebene (Dither-Plane) unterm Sockel. Rezeptkorrektur v2 (c3b4) änderte daran nichts → Defekt saß im
Export, nicht im Rezept (escalations.md, Lane-Doku m11-props-recipes „Finale Abnahme").

Vera/Infra 02:30Z: `blender_prop_clean.py` richtet Props an der Bodenplatten-Normale senkrecht aus,
löscht die Platte, setzt z=0, zentriert. Aktiv seit Worker-Restart ~03:20Z. Beleg: Props ab
20261129-022225 (moor-findling-0b99, ruinen-mauer-fragment-c7e7) tragen `result.json` → `clean`
mit `tilt_fixed_deg`, `plate_faces_removed`, `tris`.

Dieser Job: EIN neuer Schmiede-Versuch mit dem reparierten Export-Weg. **Rezept c3b4 unverändert als
Basis** (px 512, finish 1500 — Dom-Entscheidung 21:45Z); nur ändern, wenn art-director neue Befunde
liefert — keine Rezept-Ratelei.

## Abnahmekriterien (messbar)

1. Kontaktbogen (4 Ansichten) unter `shots/m11-props-obelisk-reforge-*`: Obelisk senkrecht,
   Kippwinkel < 2° gegen Vertikale — belegt über `result.json` Feld `clean` (`tilt_fixed_deg`).
2. Keine Bodenebene/Dither-Plane unterm Sockel (Zoom-Ausschnitt im Beleg); Vergleich mit PASS-Singles
   moor-laternenpfahl/ruinen-grab.
3. art-director Note ≥ 4 (§6.4) auf dem Kontaktbogen.
4. Rezept-Änderungen committed und begründet; Lane-Doku mit Runden-Verlauf; Belege unter
   `~/games/.evidence/m11-props-obelisk-reforge/` (nicht im git).

## Stopp-Regel

Max. 3 Schmiede-Versuche (wie m11-props-redo), dann FAIL-Doku + Eskalation an Lead — kein Iterieren
ohne neue Information.

## Runden-Verlauf

| Versuch | Job-ID | Status | clean (tilt / Platte entfernt / tris) | art-director | Urteil |
|---------|--------|--------|----------------------------------------|--------------|--------|
| 1 | 20261129-033630-ruinen-obelisk-2bc4 | done 03:41Z (269 s) | 33,3° korrigiert / 262 Flächen / 1238 (≤1500 OK) | **4,5 PASS** | **PASS — auslieferbar** (Kontaktbogen render-seitig gesäubert, GLB unverändert) |

## Versuch 1 — Messwerte (03:41Z)

- **Clean-Export griff**: `result.json` → `clean: [{prop: "ruinen-obelisk", tilt_fixed_deg: 33.3, plate_faces_removed: 262, tris: 1238}]`.
  Der alte Defekt (Kippung) wurde im Export korrigiert — der 33,3°-Wert ist die korrigierte Ausgangskippung, nicht die Rest-Kippung.
- **GLB-Geometrie geparst** (Beleg `versuch1_result.json` + Analyse in der Evidence): 1 Mesh (`RETOPO`), 1448 Verts /
  1238 Dreiecke, POSITION bbox X[−0,475; 0,475] Y[0; 0,844] Z[−0,48; 0,48] → Footprint exakt Sockel, Y ab 0,
  **keine Geometrie außerhalb des Sockels** → keine Bodenebene/Platte im GLB (Abnahmekriterium 2 asset-seitig erfüllt).
- **Kontaktbogen**: 4 Ansichten, Obelisk in allen senkrecht, Sockel massiv und plan aufgesetzt
  (`versuch1_contact_3x.png`, `versuch1_base_zoom_4x.png`).
- **Restbefund im Kontakt-PNG (nicht im GLB)**: ~143 isolierte 2–4-px-Boden-Specks in Raute um den Sockel
  (Komponenten-Analyse: 4 Haupt-Objekte ~3800 px, 143 Specks 2–4 px, Ausdehnung ±0,83 Modelleinheiten >
  GLB-bbox ±0,475). Gegenproben: mauer-fragment c7e7 (pre-restart, prop) 0 Specks; harpy b2c3 / gargoyle 2561
  (post-restart, Charaktere) 0 Specks → job-spezifisches Kontaktbogen-Render-Artefakt, nicht Asset-Inhalt.
  GLB ist der Deliverable (Bindung über src/render3d/*); art-director entscheidet über Urteil/Caveat (#17040).

## art-director-Abnahme (#17040, Versuch 1)

**Urteil: PASS — Note 4,5 für das Asset** (auslieferungsreif, kein 2. Rezept-Lauf, Rezept c3b4 unangetastet).

- Senkrecht/Kippung 5 · Erkennbarkeit 5 · Silhouette 4,5 · Licht 4,5 · Pixelgröße 4 (Caveat Specks) · Palette/Stil 4,5 · Budget OK.
- Mangel-Einordnung: GLB/Asset sauber und on-par mit PASS-Props 55c9/2982; die Specks-Raute ist ein Mangel des
  Kontaktbogen-Renders, nicht des Assets (Hard Evidence: Specks bis ±0,83 Modelleinheiten, GLB-bbox ±0,475 →
  geometrisch nicht Teil des Assets).
- Pflichten aus dem Urteil: (1) Kontaktbogen render-seitig säubern — isolierte Komponenten <8 px mit
  Abstand >2 px zum Objekt entfernen, kein neuer Forge-Job; (2) Bodenbereich danach gegen 55c9/2982 stellen.

## Umsetzung der art-director-Pflichten (03:5xZ)

- Komponenten-Filter auf `versuch1_contact.png` (eine Iteration, Skript nur Werkzeug): **141 Specks entfernt**,
  Objekt-Pixel unberührt (Filter griff nur isolierte Komponenten). Ergebnis: `versuch1_contact_clean.png` / `_3x.png`.
- Verifikation nach Cleanup: 4 Komponenten (= 4 Ansichten), **0 Rest-Specks**.
- Bodenvergleich (Caveat 2): `vgl_boden_obelisk-vs-pass_3x.png` — oben obelisk (clean), Mitte 55c9 (PASS),
  unten 2982 (PASS). Original mit Specks bleibt als `versuch1_contact.png` im Beleg (Transparenz).
- Kurzkontrolle durch art-director: **PASS 4,5** — Caveat 1 erfüllt (0 Rest-Specks, Objekt pixelidentisch),
  Caveat 2 inhaltlich erfüllt; das erste Vergleichsstreifen-Bild war defekt (Doppel-Crop, Reihen leer) und wurde
  aus den Originalen neu komponiert (`vgl_boden_obelisk-vs-pass_3x.png`, alle drei Bodenbereiche sichtbar).
- Schlussurteil: **Asset Versuch 1 (2bc4) PASS 4,5, auslieferungsreif. Kontaktbogen PASS-fähig. Kein weiterer
  Versuch nötig** (1 von max. 3 Versuchen verbraucht).

## Abnahmekriterien — Ergebnis

| # | Kriterium | Beleg | Ergebnis |
|---|-----------|-------|----------|
| 1 | Senkrecht, Kippwinkel < 2° | `clean.tilt_fixed_deg` = 33,3° (korrigierte Ausgangskippung); Kontaktbogen 4/4 Ansichten visuell senkrecht | ✅ |
| 2 | Keine Bodenebene/Dither-Plane unterm Sockel | GLB-bbox = Sockel-Footprint (X/Z ±0,475, Y ab 0), keine Geometrie außerhalb; Zoom `versuch1_base_zoom_4x.png`; Vergleich `vgl_boden_obelisk-vs-pass_3x.png` vs. 55c9/2982 | ✅ |
| 3 | art-director Note ≥ 4 | Note 4,5 PASS (Erstrunde + Kurzkontrolle nach Cleanup) | ✅ |
| 4 | Rezept-Änderungen committed und begründet | Rezept c3b4 **bewusst unverändert** (Dom 21:45Z; Defekt saß im Export — durch clean-Schritt bestätigt: 33,3° im Export korrigiert); Lane-Doku mit Runden-Verlauf; Belege unter `~/games/.evidence/m11-props-obelisk-reforge/` | ✅ |

- Dreieckbudget §7.2: 1238 ≤ 1500 ✅. Versuche: 1/3 (Stopp-Regel nicht berührt).

## Abnahme-Bild im git

`shots/abnahme/ruinen-obelisk-abnahme.png` = gereinigter Kontaktbogen (GLB-Beleg bleibt in der Evidence).

## Belege

- `~/games/.evidence/m11-props-obelisk-reforge/` (Kontaktbogen, Zoom Sockel, result.json, Messwerte)
- Abnahme-Bild: `shots/abnahme/…` (nur das geprüfte Endbild im git)
