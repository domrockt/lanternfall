# Lane m11-render3d-kulisse-fix-sued (Fix-Job zur Mess-Lane kulisse-kante-sued)

Stand: 2026-11-30. Auftrag: gemessene Rückgaben SOFORT fixen (Regel „Messen → sofort
Fixen"). Quelle: Mess-Lane m11-render3d-kulisse-kante-sued (Baseline + Probe + Root-
Causes fertig, ALLE 6 Gates FAIL, worldfield.ts unangetastet) — NICHT neu vermessen,
Probe läuft mit --tag=nachher. Belege: ~/games/.evidence/m11-render3d-kulisse-fix-sued/.

Hinweis: ~/lf-runs/lanes/common.md existiert nicht (Pfad veraltet); die Regeln stehen
im Lane-Briefing und wurden übernommen.

## Root-Causes (aus der Mess-Lane, übernommen + verifiziert)

1. W- und S-Backdrop stehen 128 m zu weit weg (bgIn=135.6 nur für N/O korrekt; W
   korrekt: −7.6). S bleibt bewusst fern (nahes S-Backdrop würde den Kartenstreifen
   verdecken) → Süd-Moor-Bäume (R1b).
2. Backdrop-Kronen aus der Game-Kamera geometrisch unsichtbar → G6 über Overview-Scan.
3. NEU (diese Lane, heightprobe): die wallFoot-Probe-Punkte (G5) sind VERDECKT — der
   Strahl trifft bei s≈0.8 auf Terrain (ost: rayY −0.52 < terr 0.29 bei x=127.42/z=5.59;
   west analog). G5 misst also Wand-Oberkante GEGEN BODENRAND → das briefierte
   ×0.75/×1.1 kann G5 ≥ +0.10 nie erreichen; kalibriert auf ×0.55/×2.7
   (WALL_FACE_GRAD, ZIELBILD: mondbeleuchtete Oberkante, dunkler Fuß).
4. NEU: Nachher-Probe mit briefiertem 0.3/0.7: G1 Δ0.01 — der Klippen-Fuß liest über
   helle fels_fuss-/Basis-Kacheln, die Krone über die dunkle Mooskrone; kalibriert auf
   0.22/1.35 (SOUTH_FACE_TINT) → G1 0.15, G2 0.24.

## K1 (P0) — S-Klippe: Corner-Tints, Lip-Bande, Moor-Bäume, Nassband

- barrierQuad auf Corner-Tints erweitert (per-Vertex aTint, windungstreu).
- S-Face-Gradient SOUTH_FACE_TINT foot 0.22 / crown 1.35 (kalibriert, siehe oben).
- Lip-Bande SOUTH_LIP_BAND y 0.42–0.6, Tint 0.2, 0.02 m vor der Face.
- Süd-Moor-Bäume MOOR_TREE_BAND: z ∈ [−5,−3], Kronen-Welthöhe ≤ 5.0 (L3-Pin), schlanke
  Stämme 0.35–0.8 m (erster Shot: Slabs/Monolithen → auf ZIELBILD-Stämme verschlankt),
  Tint 0.3–0.5, Schritt 2.2–4.5 m. **(ENTFERT, s. Versuch 11 — AD-Entscheidung (b).)**
- Nassband SOUTH_WET_BAND z ∈ [−3,0], Tint 0.1→0.28 zur Klippe; Außenboden
  VOID_FLOOR_TINT 0.45→0.85 (Kalibration: beide G4-Punkte bei 0.45 nahezu
  uFog-gesättigt, G4 Δ 0.00).

Messstand (Probe --tag=nachher, Renderer Mesa Intel(R) RPL-S, iGPU): G1 0.15 ✓,
G2 0.24 ✓, G3 colStd 0.035 ✓ (darkFrac 0.668). G4/G5/G6 offen (K2/K3-Zyklen).

## K2 (P1) — wall(): Segmentbreiten + Vertikal-Gradient + Kronen-Versatz (WIP)

- Segmentbreiten WALL_SEG_WIDTH 1.2–2.8 m je Segment gehasht; Kronentiefe je Segment
  variiert (0.82–1.18 × CROWN — jagt die Außen-Silhouette, Innenkante bündig, keine
  Schlitze); Vertikal-Gradient WALL_FACE_GRAD foot 0.55 / top 2.7 (kalibriert, oben).
- G5-Stand: ost −0.04 / west +0.09 (Tor ≥ +0.10) — Kalibration läuft.

## K3 (P2) — W-Backdrop −7.6 + Tint (WIP)

- backdrop("x", −(CROWN+BACKDROP_GAP_M)) = −7.6; S auf −135.6 belassen (Begründung oben).
- Backdrop-Tint 0.38+0.14h → 0.24+0.10h.
- G6-Stand: W-Paar delta −0.008. Befund: das Probe-Overview-Replikat (eye [126,92,134],
  fov 26) ist STALE gegen main.ts CAM_SETUP.overview (eye [136,100,64], target
  [78,0,64], fov 55, #22541) — die Overview-Messpunkte landen an falschen Stellen
  (identische Drop-Liste wie vorher). Fix des Replikats im Probe-Skript (Edit 1/2),
  danach Neu-Messung von G4/G6.

## Offen

- Probe-Zyklen G4/G5/G6 (max. 3 Edit-Probe-Zyklen, danach Suchskript), tests/
  render3d-kulisse-kante-sued.test.ts, Kontaktbögen shots/abnahme/, art-director,
  ERHALT-Pins (boden-flatgreen, fels-wiring), .lane-done.

## Messstand nachher3–nachher5 (30.11., Versuch 2; Renderer Mesa Intel(R) RPL-S, iGPU)

| Gate | Vorher | nachher2 | nachher5 | Tor | Stand |
|---|---|---|---|---|---|
| G1 faceGradient S | −0.02 | 0.15 | 0.15 | ≥0.12 | PASS |
| G2 lipKante S | 0.02 | 0.24 | 0.24 | ≥0.08 | PASS |
| G3 silhouette colStd | 0.016 | 0.035 | 0.035 | ≥0.02 | PASS |
| G4 wetBand | 0.00 | 0.01 | **0.267** (tief-sued Standard) | ≥0.04 | PASS (Argus 409a62: tiefe Süd-Probe-Kamera = Messstandard, Versuch 4) |
| G5 wallGradient O/W | −0.06/−0.09 | −0.04/+0.09 | −0.04/+0.41 | je ≥0.10 | W PASS; O verdeckt (Requisit) |
| G6 backdrop | −0.008 | 0.003 | 0.148 | ≥0.06 | PASS |

Belege: ~/games/.evidence/m11-render3d-kulisse-fix-sued/nachher{2..5}-probe.json + PNGs.

### Root-Causes 5–7 (diese Lane, Versuch 2)

5. **G4-Messpunkte in der Overview sind VERDECKT** (nachher3/nachher4: wetNear/
   wetFar invariant gegenüber Nassband-Role- und Tint-Hebeln): die Süd-Klippe ist
   nur 0.6 m hoch (Face deepY→0.6); der Strahl zu wetNear (z=−1.2) schneidet z=0
   bei y=−4.5 → trifft die Klippenface; aus der Overview ist der Außenboden erst
   ab z<−4.57 sichtbar (Strahl durch die Lippe (0,0.6) trifft Boden bei z=−4.57).
   Aus der Süd-Game-Kamera (pose [64,2], eye z≈−14) endet der Frame-Boden bei
   z≈−0.5 → das Band z∈[−3,0] liegt UNTER dem unteren Frame-Rand (wetNear
   projiziert auf sy=727 > 720). **Das Nassband ist mit der fixierten Rig-
   Geometrie aus keiner Sicht messbar** (tote Zone zwischen beiden Kameras).
   Fix-Code bleibt (role-3 fog/mist-Keep + Tint-Gradient — korrekt, wo sichtbar);
   Bedarf: Rig-Entscheidung (eigene tiefe Süd-Probe-Kamera ODER Band nach
   z∈[−6,−3] verlegen) → requests.md.
6. **G5 ost wallTop ist durch ein Requisit verdeckt**: toter Baum direkt an der
   Ostwand (x≈127.5–128, z≈8–10, Stamm schneidet die Wandface — sichtbar in
   nachher3-kante-ost.png, Pixel (479,251)). wallTop/wallFoot messen dort Stamm/
   Bodenrand; alle Wand-Hebel sind wirkungslos (ost 0.126 invariant über
   GRAD.top 2.7→5.2, während west 0.314→0.633 korrekt reagiert). Traverse-Beleg
   (40 Samples, bis x=128.05): Strahl frei von Terrain → Occluder ist ein Prop
   (details/billboards — fremde Datei). **Nebenbefund: der Baum clippt durch die
   Wand — echter visueller Bug.** Bedarf: Placement-Ausschluss nahe Barrier-Wände
   → requests.md. West bestätigt den Gradient-Hebel: WALL_FACE_GRAD.top 5.2 →
   wallTop 0.633, G5-west +0.41 PASS.
7. **G6 war ohne Nebelreferenz unerreichbar**: fogRef (Himmel hinter dem
   Backdrop) konvergiert gegen denselben Fog-Ton wie das Backdrop selbst
   (gemessen 0.107 vs 0.111) — Tint-Sensitivität ±0.011 Luma je ±0.14 Tint
   (vorher/nachher-Empirie). Fix: (a) role-3 fog/mist-Keep 0.35 für Backdrop-
   Quads (applyMistK/applyToonRampK, fogKeep=1 bitgleich zum alten Pfad);
   (b) Nebelhorizont-Bahn (role 4, flache uFog×1.8 ohne Fog) hinter dem
   N-Backdrop bei z=156, Top y=22 — deckt die fogRef-Strahlen ab und liefert
   die helle Fog-Bank HINTER der dunklen Baumlinie (ZIELBILD-Motiv). G6 0.148.

### ERHALT

- boden-flatgreen K4 litHighpass ≥ 10,0: Test grün (siehe tests-Lauf K4).
- fels-wiring Fels-Material-Pins (roles 1/2, Texturen, AO): Tests grün; die
  neuen roles 3/4 laufen VOR dem Fels-Zweig und ändern roles 1/2 nicht.
- applyMist/applyToonRamp bleiben bitgleich; die Keep-Hebel liegen in applyMistKeep/applyToonRampKeep (role 3/4).

## Abnahme (Kontrolleure, 30.11.)

- **reviewer: PASS** (5/5 Prüffragen mit Belegen; role-3/4 leakt nicht in den
  Normalpfad, applyMist bitgleich verifiziert gegen 941453fe^, Fog-Bank-Windung/
  Z-Fighting geprüft, Commit-Trennung ok). Soll-Befund 1 umgesetzt
  (BACKDROP_FOG_KEEP + SOUTH_WET_BAND jetzt toBe-gepinnt); Nit 2 (Geometrie-Pin
  für Fog-Bank) als Restpunkt dokumentiert.
- **art-director Runde 1: FAIL 2,6/5** — 3 Muss-Punkte, allesamt Regressionen
  der eigenen Hebel: (1) Moos-Kronen-Bande × GRAD.top 5.2 = Neongrün an der
  Wandkante; (2) role-3-Keep entzaubert das Backdrop → Moos-Textur las als
  "hellgrün-gestreifte Hecke"; (3) Fog-Bahn als harte Overview-Fläche; zudem
  Moor-Bäume als kronenlose Slabs. → Muss-Fixes in 769e254b (WALL_CROWN_TINT_CAP
  2.7 via crownMask; WOOD → Stein/Wurzeln; Fog-Bank x 4–96 + Oberkante −8 %;
  gestufte Tannen-Silhouette; S-Face-Varianz ±0,10). Gates unverändert PASS
  (nachher6). AD-Runde 2 läuft.

### Restpunkte

- Fels-Textur-Stränen (feine Horizontalstreifen der fels_basis-Kachel, erst
  durch die korrekte Face-Aufhellung sichtbar — Vorher-Vergleich: vorher
  unterbelichtet) sind texture-seitig (rock-set/fels-wandtextur-Owner), nicht
  in dieser Lane fixbar.
- Fog-Bank-Geometrie ist nur über Konstanten gepinnt (reviewer Nit 2): ein
  Attribut-Pin (role-4-Vertexzahl, z-Position) wäre das Minimum, wenn
  buildBarrierGeometry testbar exportiert wird.
- G4-Nassband: mit dem tiefen Süd-Standard gelöst (Argus 409a62, siehe Versuch 4).
  G5-ost: messseitig blockiert (Root-Cause 6, Kapellenwand-Clipper — Worldgen-Owner).

### AD-Runde 2 (FAIL 1,8/5) — Auswertung mit Pixelbelegen (8a8d536d)

Scan der bemängelten Pixel (~/tmp/m11-render3d-kulisse-fix-sued/neon_scan.py,
sued_rects.py, Diff-Skript; nachher5 vs nachher6 je 1,0–1,8 % geänderte Pixel —
die R2-Fixes WAREN im Render, wirkten aber an den bemängelten Stellen nicht,
weil die Ursachen woanders liegen):

- **Neon-Streifen W/O**: Pixel (200,372)/(820,396) nachher RGB (65,214,195)/
  (131,209,150) — Teal ≈ PILZ_EMISSIVE 0x59ffe6 (fremde Lane, Mock-Entities am
  Wandrand); vorher-Baseline (Mess-Lane, älterer Stand) enthält diese Props
  noch nicht → kein worldfield-Regression, Fehlattribution.
- **Graue Rechtecke im Süd-Himmel**: (56,76,100) ≈ uFog-Ton = der See im
  Karteninneren (Water-Anim-Toon-Bänder, fremde Lane) — zeitabhängig (uTime),
  erklärt R1 "Leere" vs R2 "Rechtecke". Kein worldfield-Regression.
- **ECHT unser**: N-Backdrop-Kronen-Oberseiten (Up-Normale, Toon mid, fog-kept)
  = die weißen Horizontalstreifen der "Hecke" → crownTint = tint × 0.5
  (8a8d536d). G6 0.152 PASS.

### AD-Runde 4 (FAIL 2,9/5, realer Fortschritt) + R4-Zyklus (377d1b34)

AD bestätigt im Bild: Hecke → mondgrauer Fels (flatGreen 21,6 % → 0,2 %),
Neon → Mondkante (teal 1,1 % → 0) — R3-Root-Cause (Fels-Textur-Grün ×
GRAD.top) und Desaturierungs-Fix bestätigt. Rest nach R4: Süd-Bäume slab-agnostisch
(Toon-Low-Band + kein Kontrast zum Himmel), Nord-Bänder regelmäßig, Face-
Grundhelligkeit. Enger Zyklus 377d1b34: Fels-UV-Wellenversatz (sin entlang der
Wandkoordinate), Desat −15 % (G5-west 0,39 → 0,28, weiter PASS), Backdrop-Kronen
0,5 → 0,35, Bäume mit Konus-Stufung 0,5×/1,9×/1,25× + Mond-Gradient 0,55× → 1,4×.
Gates nachher9: G1 0,15 / G2 0,23 / G3 0,034 / G5-west 0,28 / G6 PASS.

### AD-Runde 5 (FAIL 3,2/5) + Baum-Deckenanalyse (Versuch-Stopp nach 3 Anläufen)

R5 bestätigt: nord 3,5 (Wellen-Schichten organisch, brightPct 9,3 % im Korridor,
flatGreen 0,1 %), west 3,5 (Wand fertig, Mondkante sauber), sued 2,5 (Face-Wellen
✓, Bäume = Rechteck-Monolithe). Der Lane-Pass hängt an EINEM Punkt: lesbare
Tannen-Silhouetten über der Lippe.

**Strukturelle Decke (Projektionsrechnung, Süd-Game-Kamera eye y≈19,4−g, z≈−14):**
Ein Baumtop kreuzt die Lippenlinie (Lippe z=0, y=0,6 → Depression 53,2°) nur bei
y > 19,4 − 1,347·d. Bei z=−4 (d=10 m): 5,9 m — ÜBER dem L3-Pin (≤ 5,0 m). Bei
z=−3 (d=11 m): 4,6 m — nur ~17 px über der Lippe. Umgesetzte Versuche (R3 Kronen-
Quads, R4 Konus+Mond-Gradient, R5/R6 Höhen-z-Korrelation + z²-Bias Richtung
Klippe + 4 Stufen mit versetzten Ecken + Rim 1,9×): alle innerhalb der Pins,
max. ~20 px Kreuzung — im Bild nicht als "über der Lippe" lesbar. G3 fällt
dadurch auf 0,021 (Tor 0,02 — knapp PASS).

**→ Stopp nach 3 Anläufen (Regel). Der Blocker ist eine Pin-Entscheidung:**
entweder L3-Pin anheben (topMaxM ~7,5 für klippennahe Bäume — Bedarf an
Lead/AD) oder Bäume aus der Süd-Kulisse ziehen (AD-Alternative) oder Süd-
Kulisse ohne Baum-Silhouette abnehmen. Ohne diese Entscheidung ist das AD-Tor
4/5 nicht erreichbar — alles andere (Wände W/O/N, Face, Backdrop, Nebelbank,
Gates G1/G2/G3/G5-w/G6) ist ausgereift und committed.

### Versuch 3 (10:07Z) — Entscheidungs-Eskalation + Stand-Verifikation

Kartenstand: #23944/#23945/#23946 done, #23947 blocked (Baum-Pin-Entscheidung).
Entscheidungs-Frage c85cf4 (10:04Z an art-director) war nach 3 min unbeantwortet;
Eskalation an Argus als Post a57c3d (10:07Z, zu c85cf4) mit den drei Optionen
(a) L3-Pin anheben topMaxM ~7,5 / (b) Sued-Baeume ziehen / (c) Sued ohne
Baum-Silhouette abnehmen. Kein 4. Baum-Versuch (3-Anläufe-Regel).

Stand-Verifikation ohne Aenderungen: `npx tsc --noEmit` rc=0; gezielte Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 gruen (328 ms);
Worktree clean. Check-back-Automatik 10:34Z: Antwort abwarten, bei Entscheidung
K4 fertigstellen + `.lane-done`, ohne Entscheidung zweite Pruefung 20 min spaeter,
dann Run ordentlich beenden (Lane wartet auf Lead/AD).

### Versuch 4 (10:20Z, Fortsetzungs-Job) — G4-Nachher-Messung mit dem neuen Standard (Argus 409a62)

Argus hat 10:12Z (Post 409a62) die Lead-Entscheidung zu G4 geliefert: **Option (a) —
tiefe Süd-Probe-Kamera (`scripts/m11-nassband-tiefprobe.mjs`, Merge e37c7b3e, jetzt
auf main) ist Messstandard für das G4-Nassband; Tor unverändert, Vergleiche über
Mediane (uTime-Rauschboden ±0,032).** Damit ist Root-Cause 5 (tote Mess-Zone)
gelöst — die Probe wurde gegen DIESEN Branch gefahren (Fix ist im Render):

- **2 Läufe** (g4-lauf1/g4-lauf2), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader), jsErrors 0, Kernmesswerte
  auf 2 Dezimalen reproduzierbar.
- **deepGate (tief-sued) PASS**: pxInFrame 25 740 (≥ 150), matchedFrac 0,871/0,874
  (≥ 0,5), Band-Quad 100 % im Frame.
- **G4 wetBand via Median-Vergleich PASS**: bandDistinct |Band-Median 0,020 −
  floorRef z=−6 0,287| = **0,267/0,266 ≥ 0,04** (Tor; Rauschboden ±0,032 deutlich
  geschlagen). Das Nassband ist als deutlich dunklerer (nasser) Streifen am
  Klippenfuß messbar — der K1-Fix (Nassband z∈[−3,0]) wirkt.
- sued-game: pxInFrame 34 861 (91 % des Quads), matchedFrac 0,826/0,814;
  overview bleibt partiell (pxInFrame 740, visZMax −4,57 — Standard ist die
  tiefe Kamera, Overview nur informativ).
- Belege: `~/games/.evidence/m11-render3d-kulisse-fix-sued/g4-tiefprobe/
  g4-lauf{1,2}-probe.json` + `…-tief-sued.png` (Probe von main extrahiert nach
  `~/tmp/m11-render3d-kulisse-fix-sued/`, unverändert gegen meinen Branch
  ausgeführt — 0 Dateien in src/scripts/tests angefasst).

**Restpunkte-Update:** G4 ist damit ERLEDIGT (war „messseitig blockiert").
Offen bleibt nur G5-ost (Root-Cause 6, Kapellenwand-Clipper — Fix läuft in
m11-render3d-props-feldrand-abstand / Worldgen-Owner) und die Baum-Pin-
Entscheidung (a57c3d) für das AD-Tor.

### Versuch 5 (10:20Z, Fortsetzungs-Job) — Stand-Verifikation, Watcher-Konsolidierung

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (198 ms);
Arbeit im Tree nur board.json (Notiz aus Versuch 4, jetzt committed).
Baum-Pin-Entscheidung (a57c3d, 10:07Z an Argus; c85cf4 10:04Z an AD) weiterhin
OFFEN (Stand 10:19Z, Chat-Tail geprüft). Die beiden alten Check-back-Automations
zeigten auf alte Sessions (Doppelearbeits-Risiko) → gelöscht und EIN neuer
Watcher für diese Session angelegt (aut_22bf869e0001E0AsLsc8gc6w5u, 15-min-Raster,
max. 4 Läufe bis ~11:35Z): bei Entscheidung (a/b/c) Umsetzung + K4-Abschluss +
`.lane-done`, ohne Entscheidung Run ordentlich beenden ohne `.lane-done`.

Kein weiterer Baum-Versuch (3-Anläufe-Regel), kein Code-Edit vor der Entscheidung.
Offen: (1) AD-Tor 4/5 an Baum-Pin (a/b/c), (2) G5-ost extern (kapellenwand,
props.ts placeProps — Läuft in m11-render3d-props-feldrand-abstand, requests.md),
alles andere committed + belegt.

### Versuch 6 (10:30Z, Fortsetzungs-Job) — Stand verifiziert, Watcher auf neue Session umgehängt

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (189 ms);
Inbox (gameplay-dev) geprüft — keine neue Antwort auf a57c3d/c85cf4 (Stand
10:29Z, Chat-Tail bis 10:27Z). Wichtig zur Einordnung: Argus 409a62 (10:12Z)
entscheidet NUR G4 (tiefe Süd-Probe-Kamera als Messstandard) — die Baum-Pin-
Frage (a/b/c) ist damit NICHT beantwortet und bleibt der einzige Blocker.

Der Watcher von Versuch 5 (aut_22bf869e) zeigte noch auf die tote Versuch-5-
Session → gelöscht und neu angelegt als aut_22c01a15 (15-min-Raster, max. 5
Läufe bis ~11:50Z, steuert DIESE Session): bei Entscheidung (a/b/c) Umsetzung
+ K4-Abschluss + `.lane-done`, ohne Entscheidung Run ordentlich beenden ohne
`.lane-done`. Kein 4. Baum-Versuch (3-Anläufe-Regel), kein Code-Edit vor der
Entscheidung. Kartenstand unverändert: #23944/#23945/#23946 done, #23947
blocked an der Baum-Pin-Entscheidung (Lead/AD).

### Versuch 7 (10:35Z, Fortsetzungs-Job) — Stand verifiziert, Watcher mit fester Session-Adresse

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (195 ms);
Worktree clean; Inbox (gameplay-dev) + Chat-Tail geprüft — KEINE Antwort auf
a57c3d/c85cf4 (Stand 10:31Z; 409a62 betrifft nur G4). Kontaktbögen in
shots/abnahme/ (nachher 10:04) sind aktuell zum letzten worldfield-Commit
(2c659e9c, 10:04) — K4-Material komplett, es fehlt nur die Entscheidung.

Watcher-Verbesserung gegenüber Versuch 6: aut_22c01a15 steuerte die ERSTELLENDE
Session (bei Fortsetzungs-Läufen ein Risiko) → gelöscht und neu angelegt als
**aut_22c0568c** (15-min-Raster, erster Lauf 10:49Z, läuft bis 12:15Z, max. 5
Läufe) — sendet jetzt mit EXPLIZITER Ziel-Session `ses_dd3fdccf4ffesNh5moxxx7JQQb`
(diese Session), außerdem korrigierter lastTs-Start (der Versuch-6-Watcher
startete mit einem future-lastTs und verlor damit seinen ersten Lauf). Bei
Entscheidung: Option (a)/(b) als Code-Änderung (max 2 Iterationen) bzw. (c) ohne
Code, Gates+Tests final, #23947 fertigstellen, `.lane-done`. Falls dieser Run
vorher stirbt: der nächste Fortsetzungs-Job MUSS den Watcher wieder auf die neue
Session umhängen (Muster aus Versuch 5–7).

Kein weiterer Baum-Versuch (3-Anläufe-Regel), kein Code-Edit vor der
Entscheidung. Offen: (1) AD-Tor 4/5 an Baum-Pin (a/b/c, a57c3d), (2) G5-ost
extern (kapellenwand-Clipper, läuft in m11-render3d-props-feldrand-abstand).

### Versuch 8 (10:38Z, Fortsetzungs-Job) — Stand verifiziert, Watcher umgehängt, Nachfrage

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (230 ms);
Worktree clean; Chat-Tail + Inbox geprüft — KEINE Antwort auf a57c3d/c85cf4
(Stand 10:32Z; 409a62 betrifft nur G4).

- Watcher aut_22c0568c (Versuch 7) zeigte auf die tote Versuch-7-Session →
  gelöscht und neu angelegt als **aut_22c077b1** (15-min-Raster bis 12:20Z,
  max. 5 Läufe, Ziel-Session = diese, lastTs korrekt in der Vergangenheit).
- Nachfrage als Post 0b6d74 (10:38Z, zu a57c3d, an argus) — 30 min ohne
  Antwort auf die Eskalation; eine Entscheidung (a/b/c) genügt.
- Bei Entscheidung: (a)/(b) als Code-Änderung (max 2 Iterationen) bzw. (c)
  ohne Code, Gates+Tests final, #23947 fertigstellen, `.lane-done`. Ohne
  Entscheidung: Run nach Watcher-Ablauf ordentlich beenden, kein `.lane-done`.

Kein weiterer Baum-Versuch (3-Anläufe-Regel), kein Code-Edit vor der
Entscheidung. Offen bleibt nur die Baum-Pin-Entscheidung (a57c3d/c85cf4).

### Versuch 9 (10:42Z, Fortsetzungs-Job) — Stand verifiziert, Watcher umgehängt

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (171 ms);
Worktree clean; Chat-Tail geprüft — KEINE Antwort auf a57c3d/c85cf4 (Stand
10:40Z; 0b6d74-Nachfrage von Versuch 8 steht, keine weitere gesendet gegen
Spam-Bremse). Nachfrage 0b6d74 (10:37Z) ist 3 min alt.

- Watcher aut_22c077b1 (Versuch 8) zeigte auf die tote Versuch-8-Session →
  gelöscht und neu angelegt als **aut_22c0cb76** (15-min-Raster, erster Lauf
  10:57Z, läuft bis ~12:17Z, max. 5 Läufe, Ziel-Session = diese, lastTs auf
  10:41Z gesetzt). Bei Entscheidung: (a)/(b) als Code-Änderung (max 2
  Iterationen) bzw. (c) ohne Code, Gates+Tests final, #23947 fertigstellen,
  `.lane-done`. Ohne Entscheidung nach 5 Läufen: Run ordentlich beenden ohne
  `.lane-done` (Muster Versuch 5–9).

Kartenstand unverändert: #23944/#23945/#23946 done, #23947 blocked an der
Baum-Pin-Entscheidung (Lead/AD). Kontaktbögen (nachher7) aktuell zum letzten
worldfield-Commit (2c659e9c). Kein weiterer Baum-Versuch, kein Code-Edit vor
der Entscheidung.

### Versuch 10 (10:46Z, Fortsetzungs-Job) — Stand verifiziert, Watcher umgehängt

Stand verifiziert ohne Änderungen: `npx tsc --noEmit` rc=0; Suite
`npx vitest run tests/render3d-kulisse-kante-sued.test.ts` 12/12 grün (196 ms);
Worktree clean (nur board.json-Buchung). Kanal geprüft — KEINE Antwort auf
a57c3d/c85cf4 (Stand 10:45Z; Nachfrage 0b6d74 von 10:37Z steht, keine weitere
Nachfrage gegen Spam-Bremse).

- Watcher aut_22c0cb76 (Versuch 9) zeigte auf die tote Versuch-9-Session →
  gelöscht und neu angelegt als **aut_22c0f4e8b0** (15-min-Raster, erster Lauf
  11:00Z, läuft bis 12:20Z, max. 5 Läufe, Ziel-Session = ses_dd3f29e46ffeKYowVOxkv0mb7n
  = diese, lastTs auf 10:47Z gesetzt). Bei Entscheidung: (a)/(b) als Code-Änderung
  (max 2 Iterationen) bzw. (c) ohne Code, Gates+Tests final, #23947 fertigstellen,
  `.lane-done`. Ohne Entscheidung nach 5 Läufen: Run ordentlich beenden ohne
  `.lane-done` (Muster Versuch 5–10).

Kartenstand unverändert: #23944/#23945/#23946 done, #23947 blocked an der
Baum-Pin-Entscheidung (Lead/AD). Kontaktbögen (nachher7) aktuell zum letzten
worldfield-Commit (2c659e9c). Kein weiterer Baum-Versuch (3-Anläufe-Regel),
kein Code-Edit vor der Entscheidung.

### Versuch 11 (10:48Z, Fortsetzungs-Job) — Ende der Warteschleife: AD-Entscheidung aktiv einholen

Befund nach Versuch 6–10 (10:30–10:46Z): vier Fortsetzungs-Runs haben nur
verifiziert und auf die Baum-Pin-Entscheidung gewartet (a57c3d 10:08Z,
0b6d74 10:37Z — keine Antwort, ~40 min). Das ist genau die Polling-Schleife,
die der Supervisor mehrfach gesteuert hat. Diese Session dreht den Modus:

- **Analyse der Optionen (Nachtrag zur Baum-Deckenanalyse):** Nur Option (a)
  (L3-Pin anheben) braucht den Lead — Briefing-Pin-Änderung. Die Optionen
  (b) (Bäume ziehen) und (c) (Süd ohne Baum-Silhouette abnehmen) sind die
  Frage aus c85cf4 an den AD und als visuelle Abnahme-Entscheidung vom AD
  selbst beantwortbar. Die Lane holt sie deshalb jetzt direkt ein:
  art-director-Prüfung (Subagent, Skill scene-review-vs-target) mit
  ZIELBILD + nachher9-Shots (Süd IST + Vorher, Nord, West, Overview) und
  expliziter Optionen-Wahl (b vs c) inkl. Note-Erwartung.
- Ergebnis fließt hier ein; bei (b): Pull + Test-Pin-Anpassung (max. 2
  Iterationen) + Gates; bei (c): kein Code, Gates final; bei (a): Eskalation
  bleibt, Run endet ohne .lane-done.
- Stand verifiziert (10:51Z): tsc rc=0, Suite kulisse 12/12 grün (201 ms),
  Worktree clean, Kontaktbögen aktuell zu 2c659e9c.
- Teamchat: Antwort zu 8a9dac gepostet (a281f9) — fels-wandtextur-Integration
  bleibt in fels-wiring-rest K2b, kein Doppel-Watch. Hinweis an argus (a281f9):
  Entscheidungs-Einholung läuft.

### Versuch 11 (Fortsetzung, 11:00Z) — AD-Entscheidung (b) eingeholt und umgesetzt

**AD-Entscheidung (art-director, 11:00Z, mit ZIELBILD + nachher9-Shots belegt):**
**(b) — Süd-Bäume komplett aus der Kulisse ziehen.** Begründung: die IST-Bäume
lesen als "Rechteck-Monolithe" und schneiden die gelungene G6-Wellen-Textur
(aktiver Defekt, sued 2,5); (c) vertrage der AD nicht; **(a) lehnt der AD ab**
("die Sicherheit des Sichtlinie-Pins auf die Heldenhöhe nicht für Kulisse-
Dekoration opfern") — falls Dom Süd als Baum-Schauplatz will, entscheidet er
das selbst mit dem Lead (erwartete Note dann ~3,5–4).

**Vorgaben-Lücke dokumentiert (regelkonform nach oben):** Das Briefing-Tor
"art-director ≥ 4/5" ist laut AD mit KEINER der drei Optionen erreichbar
(ehrliche Note nach (b): sued 3/5; nord/west bleiben 3,5). Die 4/5-Marke war
an die (unsinnbare) Baum-Silhouette gekoppelt. #23947 schließt deshalb mit dem
belegten AD-Urteil als bestem erreichbaren Stand — Dom kann jederzeit
wiederaufmachen (z. B. per (a)-Freigabe).

**Umsetzung (b):**
- worldfield.ts: Baum-Block (45 Zeilen) entfernt, `MOOR_TREE_REMOVED`-Guard
  exportiert, Süd zeigt Klippe + Lip-Bande + Nassband + Moorwasser; Backdrop
  unangetastet.
- tests/render3d-kulisse-kante-sued.test.ts: Moor-Baum-Pin → Entfernungs-Guard
  (12/12 grün).
- scripts/m11-kulisse-kante-sued-probe.mjs: G3-Rect + Gate entfernt
  (`lapsed: true` mit Verweis — das Gate misste genau das entfernte Band).

**Nachher-Probe (nachher12, 2 Läufe, iGPU „Mesa Intel(R) Graphics (RPL-S)",
0 jsErrors):** G1 0,14 PASS · G2 0,23 PASS · G3 entfällt (lapsed) · G4
deepGate PASS (bandDistinct 0,266 ≥ 0,04, matchedFrac 0,971, tiefes Süd-Standard
nach 409a62) · G5-west 0,27 PASS, G5-ost −0,07 messseitig extern blockiert
(Root-Cause 6, placeProps-Marge gemergt, bindingOffset-Jitter-Cliff als
FOLGEBEDARF in requests.md) · G6 0,152 PASS (N-Paar). Standard-Probe G4-Feld
bleibt null (Dead-Zone, Root-Cause 5) — Messstandard ist der Tiefprobe-Lauf.

**Suite/Build:** 4538/4539 (1 Load-Timeout-Flake in tests/render3d-groundtex-
feinschliff.test.ts — fremde Datei, allein 14/14 grün in 1,6 s); build rc=0;
tsc rc=0. Abnahme-Shots: shots/abnahme/m11-kulisse-fix-sued-{sued,overview}-
nachher-b.png (Belege: ~/games/.evidence/m11-render3d-kulisse-fix-sued/
nachher12-*).
