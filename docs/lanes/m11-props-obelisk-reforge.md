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
| 1 | 20261129-033630-ruinen-obelisk-2bc4 | submitted 03:36Z | — | — | — |

## Belege

- `~/games/.evidence/m11-props-obelisk-reforge/` (Kontaktbogen, Zoom Sockel, result.json, Messwerte)
- Abnahme-Bild: `shots/abnahme/…` (nur das geprüfte Endbild im git)
