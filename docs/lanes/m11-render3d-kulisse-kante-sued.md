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

## Run 2 (2026-11-30, abgebrochen auf Supervisor-Weisung — Abschlussbudget)

**Stand: Baseline gemessen, Code-Fixes NICHT umgesetzt.** Der Supervisor hat die Lane
bei laufender Arbeit beendet (Abschlussbudget, Datei-Claims blockieren andere Jobs).
Der Start-Blocker (Merge m11-render3d-bodenlicht-pool) war weiterhin NICHT gelandet
(Watcher 40 min, 01:02–01:43Z); auf Dispatcher-Weisung ("offene Karten fertigstellen")
wurde trotzdem gearbeitet.

### Was erreicht ist

1. **Probe-Skript gebaut + Baseline gelaufen** (scripts/m11-kulisse-kante-sued-probe.mjs,
   1 Edit-Iteration + 1 Neufassung): echte Dev-Page (?res=host&mock=1&probe=1) via
   Vite-Middleware + Playwright; Kamera-Replik exakt nach main.ts CAM_SETUP.game
   (dist 25/tilt 50/fov 25/lift 0.6, Texel-Snap, heightNearest, Rechts-Vektor wie
   THREE.Matrix4.lookAt) — main.ts unangetastet (Claim). 6 Gates G1–G6 fixiert VOR der
   Messung. Belege: ~/games/.evidence/m11-render3d-kulisse-kante-sued/vorher-probe.json
   + vorher-kante-{sued,ost,west,nord}.png + vorher-overview.png. Renderer "Mesa Intel(R)
   Graphics (RPL-S)" (gültig, kein SwiftShader).
2. **Baseline-Zahlen (Vorher, alle 6 Gates FAIL — bestätigt die AD-Rückgabe):**
   | Gate | Ist | Tor |
   |---|---|---|
   | G1 faceGradient (S) | **−0.02** (flach/invertiert) | ≥ 0.12 |
   | G2 lipKante (S) | **0.02** (keine Kante) | ≥ 0.08 |
   | G3 silhouette (S) | darkFrac 1.0, colStd **0.016** (homogen dunkel, keine Struktur) | colStd ≥ 0.02 |
   | G4 wetBand (Overview) | **0.00** | ≥ 0.04 |
   | G5 wallGradient O/W | O **−0.06**, W **−0.09** (nach oben dunkler — Slab-Look) | ≥ +0.10 |
   | G6 backdrop (Overview) | W-Paar delta **−0.008** (kein Kontrast) | ≥ 0.06 |
3. **Zwei Root-Cause-Funde für R3 (NEU, aus der Kamera-/Geometrie-Rechnung):**
   - **W- und S-Backdrop stehen 128 m zu weit weg:** buildBarrierGeometry nutzt für ALLE
     vier Seiten `bgIn = F + CROWN + BACKDROP_GAP_M = 135.6` — korrekt nur für N/O
     (Kartengrenze bei F=128); für W/S (Kartengrenze bei 0) müsste es
     `-(CROWN + BACKDROP_GAP_M) = -7.6` sein. Das W/S-Jenseits-Band ist heute also
     fast im Vollen Nebel/unbekannt — Fix: W auf −7.6 stellen; S bewusst AUF 135.6
     LASSEN (ein nahes S-Backdrop würde aus der Süd-Game-Kamera mit seinen Kronen-
     Oberseiten ein dunkles Band ÜBER den Lip legen und den Kartenstreifen verdecken —
     Rechnung in der Probe-Doku; der Süden bekommt stattdessen eigene Moor-Bäume).
   - **Backdrop-Kronen sind aus der Game-Kamera (tilt 50°) geometrisch unsichtbar:**
     der Strahl über die Kronen-Sichtlinie (Wandkrone ≤ 5.06 m) trifft das Backdrop-
     Band oberhalb des Frame-Oberrands; nur die untere Backdrop-Front (y ≤ ~1.75 bei
     N) steht im Frame. R3-Pixel-Evidenz deshalb NUR über die Übersicht (G6-Scan über
     alle vier Seiten, nur im-Frame-Punkte zählen).
4. **R1b-Konzept steht:** Süd-Moor-Bäume (Totwald im Moorwasser) als eigene, nach Süden
   gerichtete Quads auf dem Außenboden, Band z ∈ [−5, −3], Kronen-Welthöhe ≤ 5.0 m
   (L3-Sicherheitsabstand: Sichtlinie von der Süd-Kamera zur Helden-Kopf-Höhe am Lip
   bleibt ≥ ~1 m frei — nachgerechnet; Probe-Rechteck x∈[61,67], z=−4 misst sie).
   Außerdem: Tint-Band je Ecke (barrierQuad auf Corner-Tints erweitern) Fuß ~0.3 →
   Kronennähe ~0.7 + dunkle Lip-Bande 0.42–0.6 (~0.2); Nassband Süd-Boden z∈[−3,0].

### Offene Karten (für den Nachfolge-Job, Reihenfolge verbindlich)

- **K1 (R1, P0):** barrierQuad Corner-Tints; S-Face-Gradient (Fuß ~0.3/Krone ~0.7) +
  Lip-Bande; Süd-Moor-Bäume (oben); Nassband. Gates G1/G2/G3/G4 nach PRÜF-Fixlauf.
- **K2 (R2, P1):** wall(): Segmentbreiten je Segment hashen (1.2–2.8 m statt 2 m Rhythmus),
  Vertikal-Gradient je Face (Fuß dunkler ×0.75, oben ×1.1 — G5 ist heute INVERTIERT,
  deshalb zuerst Shading-Hebel, dann Silhouetten), Krone leicht abgesetzt (Versatz).
- **K3 (R3, P2):** W-Backdrop auf −7.6 (S bleibt fern — siehe oben), Backdrop-Tint
  0.38+0.14h → 0.24+0.10h; G6 über Overview-Scan.
- **K4:** Nachher-Probe (alle Gates), tests/render3d-kulisse-kante-sued.test.ts (Gates +
  Baum-Band-L3-Pin + Backdrop-Positionen), Kontaktbogen je Kante vor/nach in
  shots/abnahme/, art-director ≥ 4/5, .lane-done.
- Probe-Grenzen dokumentiert: G3-messrecht darkFrac 1.0 im Vorher (Region ist im
  Vorher schon dunkel — colStd ist die tragende Metrik); overview-Frames werden via
  Scan gemessen, Out-of-Frame-Punkte werden ehrlich verworfen (JSON).

Hinweis an Disponent: worldfield.ts-Claim behalten; der Nachfolge-Job kann direkt mit
K1 starten (Probe + Baseline liegen fertig in .evidence).
