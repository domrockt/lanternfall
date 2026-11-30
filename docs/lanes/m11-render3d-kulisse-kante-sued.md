# Lane m11-render3d-kulisse-kante-sued (Rückgabeliste R1–R3, AD-Abnahme kartenrand-kulisse)

Stand: 2026-11-30. Auftrag: Rückgabeliste R1–R3 der art-director-Abnahme
m11-render3d-kartenrand-kulisse-ad (GESAMTURTEIL FAIL 3,2/5 < Latte 4; Belege + Hebel:
docs/lanes/m11-render3d-kartenrand-kulisse-ad.md, K3-Tabelle; Mess-JSONs in
~/games/.evidence/m11-render3d-kartenrand-kulisse-ad/). Alle drei Hebel liegen in
src/render3d/worldfield.ts (S-Face/Klippe, Kronen-/Face-Segmente, Jenseits-Band).

## Status: WARTEJOB (Run 1, 2026-11-30)

Start-Bedingung NICHT erfüllt: der Merge **merge-m11-render3d-bodenlicht-pool** war beim
Start und nach > 570 s Warteprüfung (nicht-blockierend, 1 Hintergrund-Check + Endcheck)
**nicht auf main gelandet** — währenddessen sind andere Merges gelaufen
(hero-gameentry-bind). Lane m11-render3d-bodenlicht-pool ist selbst fertig
(.lane-done, Commit bf4c5188), ihr Merge-Job steht aber noch aus.

Briefing-Regel: „Start erst sinnvoll, wenn AUCH deren Merge gelandet ist — falls bei
Start der Merge noch wartet: als Wartejob liegen lassen, kein Blockier-Wait."
→ Run sauber beendet, KEINE Code-Änderungen, KEIN .lane-done. Der Job muss nach dem
Merge-Landing neu angesetzt werden.

## Vorbereitung (nur Lesen, kein Commit von Code) — Stand für Run 2

Reihenfolge und Hebel sind fix (AD-K3-Tabelle, je 1 Karte/Commit):

1. **R1 (P0) S-Klippe ohne Kulisse/Tiefe** — `src/render3d/worldfield.ts`, Südklippe
   (buildBarrierGeometry, S-Face-Block ~Z. 945–952):
   - (a) Face-Shading-Kontrast: Tint-Band 0,42–0,58 auseinanderziehen (Kronennähe ~0,7,
     Fuß ~0,3, per-Vertex-Gradient statt Segment-Flat-Tint), Lip-Kante dunkel absetzen
     (dünnes dunkles Band unter y=0,6).
   - (b) Totwald-Silhouette hinter der S-Klippe sichtbar machen: Süd-Backdrop steht heute
     bei z = −(F + CROWN + BACKDROP_GAP_M) = −135,6 m und ist vom Süd-Game-Camera-Punkt
     (z ≈ −16, dist 25 / tilt 50 / fov 25) HINTER der Kamera bzw. im Distanznebel
     (`dist/200`) geschluckt. Hebel: Süd-Backdrop eigenes, NÄHERES Gap (~10–14 m, Bäume
     7–12 m stehen dann auf dem Außenboden vor der Klippenface; Sichtlinien-Check
     L3-Blickwinkel: Tree-Tops ≤ 5,5 m < Sichtlinie zur Heldenhöhe ~7,5 m bei z=−10 →
     Held bleibt sichtbar, AD-L3-PASS bleibt erhalten) und/oder Tint stärker.
   - (c) optional Moorwasser-Glanz am Klippenfuß: Süd-Außenboden-Band näher zur Klippe
     dunkler (nass) + hash-Varianz, damit die Fläche unter dem Lip Tiefe liest.
   - Vorher-Referenz: shots/abnahme/m11-kartenrandkulisse-ad-inspektion-kante-sued-
     aufgehellt.png (flache graubraune Plane unter dem Lip).
2. **R2 (P1) O/W-Wände als Slabs/Stufen** — `wall()` in buildBarrierGeometry: 2-m-
   Segmentierung variieren (Breite/Versatz je Segment via hashR, Höhen schon gehasht),
   per-Segment-Flat-Tint → Vertikal-Gradient + UV-Versatz je Segment, horizontale
   Bänderung brechen; Ziel: N-Look (4/5) auf O/W. Belege: kante-ost/kante-west der
   AD-Lane.
3. **R3 (P2) Totwald-Silhouette hinter der Krone** — Backdrop-Tint 0,38–0,52 dunkler/
   gesättigter (Ziel ~0,22–0,34) und/oder BACKDROP_GAP_M näher an die Krone; Ziel:
   geschlossener dunkler Waldrand wie im ZIELBILD-Horizont (Overview/Nord/Ost).
4. **Negativ-Check + Messung**: Probe scripts/m11-kulisse-kante-sued-probe.mjs misst
   Tint-Bänder/Silhouetten-Kontrast je Kante (Vorher/Nachher, JSON nach
   ~/games/.evidence/m11-render3d-kulisse-kante-sued/), tests/
   render3d-kulisse-kante-sued.test.ts pinnt die Hebel. Boden-/Lantern-Pools und
   Lichtkreis UNVERÄNDERT (Abgrenzung zur bodenlicht-pool-Lane!), Kachel/Naht-Kontrolle.

## Render-/Beleg-Harness (Recherche-Ergebnis Run 1)

- AD-Kanten-Shots entstanden über Dev-Page `render3d/index.html?res=host&mock=1` mit
  Game-Kamera (CAM_SETUP.game: dist 25, tilt 50°, fov 25, lift 0.6) + mock setPose an
  der jeweiligen Kante; Übersicht über `?res=host&sim=bind`. Beleg-JSON:
  ~/games/.evidence/m11-render3d-kartenrand-kulisse/nachher/probe.json (Renderer iGPU
  „Mesa Intel(R) Graphics (RPL-S)" — gültig, kein SwiftShader).
- Probe-Harness-Muster (Vite middlewareMode + Playwright, Determinismus 2× toDataURL,
  Renderer-String-Pflicht): scripts/m11-ufer-saum-terrain-probe.mjs.
- Bekannter, NICHT meiner Störfeuer: WebGLProgram-Fehler `vWorld : undeclared
  identifier` in lights.ts patchFireflyReaction (fremder Claim, dokumentiert in
  .dispatch/requests.md, glow-tonung 2026-11-29) — erscheint als console-Error in
  Proben, ist von dieser Lane unabhängig und verfälscht Messungen nicht (Beleg
  glow-tonung-vorher).

## Abnahme (offen)

- art-director-Kontaktbogen je Kante (S/O/W + Overview) vor/nach, Ziel Gesamturteil
  ≥ 4/5 auf den Rückgabepunkten (team-channel an art-director).
- Probe-JSON mit Zahlen; Tests grün; Doku, .lane-done — alles offen bis Run 2.
