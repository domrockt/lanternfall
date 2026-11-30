# Lane m11-render3d-geroell-wandfuss — Geröll-Props an echten Wandfuß (K3 aus fels-wiring-rest)

**Auftrag:** Die Übergangs-Ring-Einträge `geroell-steine`/`geroell-platte` in `PROP_GLB_EXTRAS`
(src/render3d/propsGltf.ts) werden durch die ECHTE Wandfuß-Platzierung ersetzt. Vertrag:
teamchat 3d80dc/70da0c (Lane m11-render3d-geroell-bindung); Bedarf: requests.md 30.11,
Abschnitt m11-render3d-fels-wiring-rest (K3 #25145, dort an fremdem Claim blockiert).
Dom 17:05Z + 00:00Z (Kartenrand): „Fuß: Geröll-Props + dunkler Kontakt-Schatten am Wandfuß,
keine harte Kante zum Boden."

**Dateien (Disponent):** src/render3d/propsGltf.ts, scripts/m11-geroell-wandfuss-probe.mjs,
tests/render3d-geroell-wandfuss.test.ts, docs/lanes/m11-render3d-geroell-wandfuss.md,
shots/abnahme/m11-geroell-wandfuss-*.png. worldfield.ts bleibt LESEND (fremd-claimed).

**Karten:** #25552 K1 Ist-Befund · #25553 K2 Wandfuß-Platzierung · #25554 K3 Kontakt-Schatten ·
#25555 K4 Probe + Tests · #25556 K5 Abnahme (AD ≥ 4/5).

## Wand-/Klippen-Geometrie (K1, nur lesend aus worldfield.ts)

- Felsmauern (worldfield.ts `wall()`, Zeile ~1296): N z=F (outward +z), O x=F (+x), W x=0 (−x);
  Innenfläche EXAKT an der Kartengrenze (BARRIER_FACE_M = 128 = FIELD_M), Krone 3,2–5,5 m
  (barrierTopM), Segmentbreite 1,2–2,8 m (WALL_SEG_WIDTH).
- Südklippe (worldfield.ts ~1379): Steilface bei z=0 von deepY (−6,5) bis 0,6, Normale −z
  (sichtbar von der Süd-Game-Kamera), Lip-Bande y 0,42–0,6 (kulisse-fix-sued).
- Wandfuß = Innenkante der Wand an der Kartengrenze. Der Wandfuß-AO-Band-Pfad der
  fels-wiring-Lane sampelt Terrain-Kontakt 1,2 m innerhalb der Wand (`groundContact`,
  heightNearest = dieselbe Höhen-SSOT).

## K1 Ist-Befund (#25552)

- Bindungen `moor_geroell_steine`/`-platte` (966/994 Tris) sind als PROP_GLB_BINDINGS
  vorhanden; Instanzen kommen NUR aus den Übergangs-Ring-Extras (rMin 6–40 m um den
  Anker, Seeds 905/906) — kein einziger Stein am Wandfuß.
- Empirische Kanten-Begehung (Scratch-Vitest, 30.11.): walkable-Anteil im 0,5–3-m-Band
  vor der Wand: N 244/244, O 244/244, W 96/244, S 84/244 (W/S: Wasserlachen am Rand) —
  Wandfuß-Platzierung mit walkableAt-Filter ist auf allen 4 Seiten > 0 erreichbar.
- Probe (`scripts/m11-geroell-wandfuss-probe.mjs --label vorher`):
  ~/games/.evidence/m11-render3d-geroell-wandfuss/geroell-wandfuss-vorher.json

## Design-Entscheidung Wandfuß-Band vs. Feldrand-Marge (Owner, 30.11.)

Die 1,5-m-Feldrand-Marge (PROP_FELDRAND_MARGE_M) schützt Props davor, in/über Barrier-Wänden
zu klemmen. Die Wandfuß-Platzierung ist der bewusste GEGENTEIL-Auftrag (Dom: Kontakt am Fuß,
„keine harte Kante"): ein Stein mit ≤ 1 m Abstand zur Wandflucht liegt zwangsläufig im
1,5-m-Randband. Vertrag daher für die 2 Wandfuß-Typen:

- **Eigene Wand (senkrecht):** Band d ∈ [0.3, 1.0] m INNEN vor der Wandflucht — Abstand
  Wandfuß ≤ 1,0 m (Probe-Tor), nie jenseits der Flucht (kein Wand-Penetrations-Zentrum).
- **3 andere Kanten + Wandenden (längs):** Marge 1,5 m UNVERÄNDERT — Positionen längs der
  Wand in [MARGE, FIELD_M − MARGE]; kein Prop überschreitet eine der 3 fremden Kanten.
- Erhalt: die Marge-SSOT bleibt importiert/re-exportiert; `placeInstances` (Ring-Extras
  Baum/Pfahl/Obelisk/Torbogen) bytegleich unverändert — der feldrand-Test der Vorgänger-Lane
  bleibt grün, OHNE fremden Pin anzurühren.
- Determinismus: Muster placeInstances (hashR über guard/seed, feste Kandidatenreihenfolge),
  UNABHÄNGIG vom Anker (feldweit, Wiederaufbau-identisch).

## K2 Wandfuß-Platzierung (#25553)

- `PROP_WANDFUSS_*`-Konstanten + `placeWallFootSide(side, …)`: je Seite Cluster (2–3) mit
  2–3 Steinen, Band d ∈ [0.3, 1.0], längs [1.5, 126.5], walkableAt-Filter, Höhe via
  heightNearest (vorhandener Höhen-Pfad).
- EXTRAS-Einträge geroell-steine/-platte behalten Name/Rezept/Seed (Preload-Vertrag 17 GLBs,
  ladezeit-v2-Pin unangetastet) und werden über `wandfuss: true` an der Ring-Erzeugung
  VORBEIGELEITET (Ring-Erzeugung ersetzt, Rezeptliste/Preload bleibt).

## K3 Kontakt-Schatten (#25554)

- Vorhandenes Muster: Bake-Split `shadow: true` → castShadow-Mesh, Mondlicht
  (DirectionalLight castShadow, BasicShadowMap) wirft harte Pixel-Schatten.
- Änderung: `geroell-platte` shadow false → true (0,4-m-Regel des RINGS gilt hier nicht —
  Dom will dunklen Kontakt am Fuß); steine bleibt true. Plus Welt-AO-Band am Wandfuß
  (worldfield, K2b fels-wiring) unangetastet.

## K4 Probe + Tests (#25555)

- tests/render3d-geroell-wandfuss.test.ts: Determinismus (3 Seeds), Pins: > 0 je Wandseite,
  Wandfuß-Abstand ≤ 1,0 m, Marge an 3 fremden Kanten, walkableAt, EXTRAS-/Binding-Erhalt.
- Probe `--label nachher`: Tore wie oben + Renderer-String (SwiftShader = FAIL) + 0 JS-Fehler.

## K5 Abnahme (#25556)

- shots/abnahme/m11-geroell-wandfuss-{nord,ost,sued}.png (Spiel-Kamera, Posen anCluster nahe
  Wandmitte) + AD-Urteil gegen ZIELBILD (Fuß wirkt eingebettet, keine harte Kante) ≥ 4/5.
- Beleg: Probe nachher PASS (Evidenz geroell-wandfuss-nachher.json): steine 24×,
  platte 16×, Wandseiten 10/10/10/10, Wandfuß-Abstand 0.3–1.0 m, 0 fremd-Marge-
  Verstöße, 0 außerhalb, Renderer Mesa Intel RPL-S, 0 JS-Fehler.

## Karten-Protokoll (Ausführung 2026-11-30)

### K1 (#25552, Commit 5f83c667)
Probe `--label vorher` (Evidenz): Ring-Extras steine 6×/platte 4×, Wandfuß-
Abstand 25.6–55.7 m — die Lücke ist belegt; literale Marge 0 Verstöße.

### K2 (#25553, Commit 00145f16)
- `placeWallFootSide(side, seed, clusters, perCluster, rMin, rMax)` +
  `placeWallFootInstances` (4 Seiten feste Reihenfolge) in propsGltf.ts;
  `PROP_WANDFUSS_BAND_M {min 0.3, max 1.0}`, `PROP_WANDFUSS_CLUSTER_SPREAD_M`.
- EXTRAS-Einträge behalten Name/Seed (Preload 17 GLBs, ladezeit-v2-Pin grün)
  und tragen `wandfuss: true, clusters, perCluster` — der Build-Loop leitet
  sie an der Ring-Erzeugung vorbei. Anker-unabhängig (feldweit deterministisch).
- Instanz-Fenster status.instances: 64 für wandfuss (Probe braucht alle),
  24 für Ring-Extras unverändert.
- Gezielte Pins (6 Dateien/41 Tests) grün; tsc rc=0.

### K3 (#25554, Commit b5f7634a)
geroell-platte shadow false→true; steine bleibt true. Shadow-Split-Pin der
propsgltf-instancing-Lane 5→6 castende Extras MIT Owner-Begründung angehoben
(Dom: dunkler Kontakt-Schatten für beide Wandfuß-Typen; 0,7-m-Ring-Regel gilt
am Wandfuß nicht). Gruppierung unverändert: weiterhin 2 Shadow-Gruppen,
Draw-Vertrag ≤ 12 grün.

### K4 (#25555, Commit 07832c27)
- tests/render3d-geroell-wandfuss.test.ts: 9 Pins, alle grün (Determinismus 3
  Seeds, > 0 je Wandseite, Band, Marge 3 fremde Kanten, walkableAt, Erhalt
  EXTRAS/Bindings/Sides).
- Fremde Pin-Anhebung #2: tests/render3d-props-distanz-cull.test.ts pinnte per
  Quelltext-Muster die Übergangs-Ring-Zeilen (6/4, rMin 6–40, platte ohne
  Schatten) — der Ring ist das von dieser Lane ersetzte Übergangsverhalten
  (fels-wiring K3-Handover); Pin prüft jetzt den Wandfuß-Vertrag über die
  exportierte PROP_GLB_EXTRAS-Liste, Begründung im Test.
- Probe nachher: PASS (Zahlen oben). Suite 471 Dateien / 4798 Tests grün.

### K5 (#25556, Commit 1ee045d9)
- Abnahme-Shots nord/ost/sued (Spiel-Kamera an steine-Cluster nahe Wandmitte)
  + overview in git; vorher-Shots nur im Evidenz-Verzeichnis.
- Probe-Fund (dokumentiert, 2 Probe-Iterationen verbraucht): `sight.setPose`
  ist Mock-Debug-Verhalten (main.ts ~578) — bei `?sim=bind` wird die Pose
  ignoriert, die Shots zeigten den Spawn-Anker. Fix: Mock-Seite
  (`?mock=1&probe=1`, Muster fels-wiring-Probe) + sued-Pose 2 m nördlich des
  Steins (Kamera vor der Klippenflucht, Muster fels-sued [64, 2]).
- Build rc=0 (dist kopiert 17 Prop-GLBs inkl. geroell).

### AD-Runde 1 — FAIL 3.5/5 (30.11.) und R2-Fixes (Commit d81ae78f)

AD-Urteil R1: Kontakt-Schatten ✓, harte Kante gebrochen ✓, ABER Geröll
einwertig schwarz + Nord/Ost zu dünn + unklarer Blob über der Nordmauer.
Umsetzung R2:

- **Fix 2 (wichtigster) — Lichtantwort:** Ursachenkette gemessen: (a) Schmiede-
  Albedo `retopo_albedo` mean 64–79/255, Lichtfacetten ~0.7 sRGB, Kluft-Inseln
  near-black; (b) Vertex-Multiplikator ≤ 1 kann die Nacht-Ambient
  (applyPropsNightAmbient) nicht kompensieren — Shot-Messung Steine 35 vs.
  Boden 50 sRGB. Hebel deshalb die MATERIAL-Farbe der geroell-only Shadow-
  Gruppe (Atlas 1, Keys exakt steine+platte): `PROP_GEROELL_LICHT`
  {r 3.2, g 3.5, b 3.9} (R1 1.9/2.1/2.4 → gemessen nur 45; R2 ×1.7 → 49–71).
  Fail-safe: greift nur, wenn die Gruppen-Keys genau die 2 Geröll-Typen sind.
- **Fix 1 — Dichte:** steine 4 Cluster × 3, platte 3 × 2 je Wandseite
  (72 Instanzen, 18 je Seite), Größenmix 0.6–1.35, Grab-Tiefe 0–0.15 m
  (`PROP_WANDFUSS_SCALE`/`PROP_WANDFUSS_SINK_M`, „teils halb vergraben").
- **Fix 3 — Blob nord:** war die eigene Schwarz-Silhouette des Clusters vor
  der hellen Mauer — mit Fix 2 als Fels lesbar (kein Fremd-Objekt).
- Reviewer-Should übernommen: Hash-Strides benannt
  (WANDFUSS_GUARD_MAX/SLOT_STRIDE/CLUSTER_STRIDE, kollisionsfrei), count-
  Kommentar korrigiert (Legacy, im wandfuss-Pfad ungenutzt).
- Test-Pins aktualisiert (10 Tests grün): Dichte-Kopplung dokumentiert,
  Größen-/Grab-Mix, PROP_GEROELL_LICHT.
- Beobachtung dokumentiert (kein Fix): sued-Cluster neben Leucht-Pilz/Wisp-
  Lichtern reagieren verstärkt (Material-Faktor × Punktlicht) — AD-Frage in
  R2 explizit vorgelegt.

## Offene Punkte

- AD-Urteil R2 (#25556, 30.11.): **PASS 4/5** — nord/ost/sued je 4 (Cluster lesbar,
  Facetten + Kluften, Kontakt-Schatten, kein Schwarz-Blob; sued-Punktlicht-Antwort
  legitim, Struktur bleibt), overview 3.5 (zu dunkel für Detailaussage, kein
  Kriterium). Side-by-Sides: ~/games/.evidence/m11-render3d-geroell-wandfuss/
  (*_vs_target.png, 6 MB — bewusst nicht in git).
- Nachbessern (NICHT blockierend, spätere Karten, AD-R2): (1) Süd-Faktor 3.9 lässt
  das Pilzlicht-Highlight nahe ans Clipping rücken — bei weiteren Licht-Boosts
  PROP_GEROELL_LICHT nicht erhöhen; (2) O/W-Mauerfläche wirkt ausgewaschen hell
  (Grenze zur Kulisse-/Wall-Lane, als Bedarf dort melden).
- Lane abgeschlossen: K1–K5 done, .lane-done gesetzt.
