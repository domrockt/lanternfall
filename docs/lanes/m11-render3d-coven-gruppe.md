# Lane m11-render3d-coven-gruppe (Grafik-Todo v2, Zeile 2.6)

Ziel: Coven-Boss (Priesterin + 2 Akolythen) als **Gruppe** im echten Renderer
messen und belegte Mängel an der Gruppen-/Platzierung in `src/render3d/bosses.ts`
fixen. Kein Re-Forge, keine Rezept-Änderung, keine `main.ts`-Änderung.

Karten: #28178 (K1 Vorher) · #28179 (K2 Fix) · #28180 (K3 Pins) ·
#28181 (K4 Nachher + AD) · #28182 (K5 Doku + .lane-done).

## Messaufbau

`scripts/m11-coven-gruppe-probe.mjs` startet Vite + Chromium (ANGLE/EGL, iGPU),
baut die echte Szene (`WorldField` + `LightsRig`) und `CovenGroupLayer`
(drei Forge-Billboards aus `public/v2/bosses/coven/composition.json`
`forgeParts`). Zwei Kameras:

- `game`: `CAM_SETUP.game` (dist 25, tilt 50°, fov 25, lift 0,6) — Texel-Snap wie
  `bootBossStageProbe`, Werte nur gelesen.
- `closeup`: Sicht-Closeup auf die Priesterin (alle drei im Bild).

Masken = Pixel-Diff des Einzelfiguren-Frames gegen die leere Szene (Schatten aus)
→ echte Alpha-Silhouette. Je Figur: Bildposition, Silhouetten-Breite/-Höhe
(Bildhöhen-%), Weltmaß, Facing, Bodenkontakt (Fußlinie vs. Kontaktschatten).
Je Paar: gemeinsame Pixel (Interpenetration) und minimale sichtbare
Silhouetten-Lücke über alle gemeinsamen Zeilen.

Band (Dom 12:15Z, im Skript als `BAND` fixiert): Weltmaß 2,4–3,0 m,
≥ 15 % Bildhöhe bei Game-Kamera, Silhouetten-Lücke ≥ 8 px @1280, Überdeckung 0.

## K1 Vorher (Baseline, vor jeder Änderung)

Beleg: `~/games/.evidence/m11-render3d-coven-gruppe/vorher.json` +
`gruppe-vorher-game-1280x720.png` / `-closeup-`. Renderer:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein
SwiftShader). 0 JS-Fehler, Gruppe 3/3 geladen, keine Fallbacks.

Ist-Werte der Gruppen-Parameter (`COVEN_GROUP` vor Fix, = composition.json-Ziel):
spread 1,6 m · depth 0,3 m · facing alle 0 · Höhen 3,0 / 1,8 / 1,8 m.

Game-Kamera (1280×720):

| Figur | Silhouette h | Bildhöhe | Weltmaß | centerX | Fuß-Y | Fuß↔Schatten |
|---|---|---|---|---|---|---|
| priesterin | 130 px | 18,1 % | 3,0 m | 640,0 | 379 | −5,2 px |
| akolyth1 | 73 px | **10,1 %** | **1,8 m** | 744,0 | 365 | −5,7 px |
| akolyth2 | 70 px | **9,7 %** | **1,8 m** | 529,5 | 364 | −4,3 px |

Paare (Game): priesterin/akolyth1 Lücke 13 px · priesterin/akolyth2 **8 px** ·
akolyth1/akolyth2 137 px · Überdeckung 0 überall. Bodenkontakt: `groundDelta`
= 0,000 bei allen (Fuß auf Gelände), Fußlinie 4–6 px über dem Schattenzentrum
(Schatten liegt perspektivisch hinter den Füßen — erwartet, kein Fehler).

Closeup: 535/287/334 px, Lücken 85/42/369 px, Überdeckung 0.

### Belegte Mängel (K1-Urteil)

1. **Akolythen verletzen das Größenband**: 1,8 m < 2,4 m und 9,7–10,1 % < 15 %
   Bildhöhe (4 von 20 Checks FAIL, `pass=false`). → K2.
2. **Silhouetten-Lücke priesterin/akolyth2 = exakt 8 px**: besteht die
   Mindestgrenze ohne Reserve; jede Verbreiterung der Figuren (Höhen-Fix
   skaliert die Silhouette mit) kippt das Paar unter 8 px bzw. in Überdeckung.
   → K2 muss den seitlichen Abstand mit anheben.
3. Kein Mangel belegt bei Facing (alle 0 = Front zum Spieler, konsistent),
   Bodenkontakt (`groundDelta` 0, Schatten sichtbar) und Interpenetration
   (Überdeckung 0 in beiden Kameras).

Grenzen damit VOR dem Fix fixiert: Akolythen-Weltmaß ≥ 2,4 m **und** ≥ 15 %
Bildhöhe bei Game-Kamera; Lücke jedes Paars ≥ 8 px mit Reserve; Überdeckung 0;
Priesterin bleibt dominant (3,0 m, größte Silhouette); Bodenkontakt unverändert 0.

## K2 Fix (belegt, nur Gruppen-/Platzierungs-Parameter)

`COVEN_GROUP` in `src/render3d/bosses.ts` (Subjekt-Sheets, Rezepte,
`composition.json` und die BellGolem-/MoorQueen-Layer unberührt):

| Parameter | vorher | nachher | Grund (K1-Beleg) |
|---|---|---|---|
| `spreadM` | 1,60 m | **2,60 m** | Lücke priesterin/akolyth2 exakt 8 px; höhere Silhouetten brauchen Reserve; AD-R1: die im Sheet gebackene Laterne des linken Akolythen hing in der 16-px-Lücke |
| `heightsM.akolyth1/2` | 1,80 m | **2,75 m** | Band 2,4–3,0 m und ≥ 15 % Bildhöhe (1,8 m → nur ~10 %) |
| `heightsM.priesterin` | 3,00 m | 3,00 m | dominant (18,1 % vs 15,8/15,3 %) |
| `facing` | 0/0/0 | 0/0/0 | kein Messbefund für Drehung → kein Blind-Tuning |
| `footPadFrac` (neu) | – | 2/128 · 4/128 · 3/128 | Sheet-Alpha-Rand unter den Füßen (gemessen dir 0, Minimum über 8 Frames); sonst schwebt die Figur über dem Kontaktschatten (8,7 px > 8-px-Grenze) |

`footPadFrac` verschiebt die Plane-Geometrie um den leeren Rand nach unten
(Ursprung = sichtbare Füße), `mesh.position.y` bleibt exakt auf dem Gelände
(`groundDelta` 0). Frames mit mehr Rand heben die Füße = Laufzyklus, kein Fehler.

### Nachher-Probe (Game-Kamera, 1280×720)

Größenband und Trennung: **15/15 Checks PASS**, Renderer RPL-S, 0 JS-Fehler,
3/3 Figuren geladen, keine Fallbacks. Beleg:
`~/games/.evidence/m11-render3d-coven-gruppe/nachher.json`.

| Figur | Silhouette h | Bildhöhe | Weltmaß | Lücke min. zu Priesterin | Überdeckung |
|---|---|---|---|---|---|
| priesterin | 130 px | 18,1 % | 3,00 m | – | – |
| akolyth1 | 114 px | 15,8 % | 2,75 m | 33 px | 0 px |
| akolyth2 | 110 px | 15,3 % | 2,75 m | 51 px | 0 px |

akolyth1/akolyth2: Lücke 231 px, Überdeckung 0. `feetVsShadow` jetzt bei allen
Figuren ≤ 8 px (priesterin −3,2, akolyth1 −5,3, akolyth2 −4,0). Closeup
(K4-Framing, alle drei voll im Bild): 441/385/405 px, Lücken 133/147/585 px,
Überdeckung 0.

## K3 Pins (`tests/render3d-coven-gruppe.test.ts`, 13 Tests)

- 3 Rollen in fester Reihenfolge, `covenRoleOf`-Mapping, Ablehnung von Fremd-IDs.
- Platzierung: `spreadM` 2,0–3,0 m, `depthM` 0,3 m, Akolyth-Offsets ±spread/
  +depth, Seitenabstand ≥ 4 m; Höhen je Rolle im Band 2,4–3,0 m mit
  Bildhöhen-Reserve (`h·43,3 px/m ≥ 108 px`); Priesterin 3,0 m dominant.
- Facing: gültiger Oktant, alle 0 (Front) — Drehung ohne Messbefund verboten.
- `minGapPx` 8, `shadowScaleFrac` 0,55, `groundLiftM` 0, `footPadFrac`-Werte und
  Absenkung < 0,1 m.
- `composition.json`: genau 3 gültige forgeParts, 8×8 @128 px, eigener Atlas je
  Rolle; `parseCovenForgeParts` verwirft 2 Teile, 4 Teile, kaputtes `rect`,
  `heightM` 0.
- Erhalt: BellGolem `SWAY_RAD` 0,07, `CLAPPER_Z_M` 0,32,
  `CLAPPER_EMISSIVE_COLOR` 0xffb84d; MoorQueen Prop-URL/Höhe, Glut 0x59ffe6,
  Hover 0,15 / Sway 0,035 / Yaw 0,12.

Ergebnis: 13/13 neu grün; volle Suite 496 Dateien / 5041 Tests grün; `tsc` rc=0;
die Bestands-Pins `render3d-bellgolem-kloeppel`, `moorkoenig-prop`,
`render3d-boss-spawn-intro`, `bosses-v2-integrate` (46 Tests) unverändert grün.

### Hinweis zum Produktionspfad (ehrlich, außerhalb dieser Lane)

Der live gerenderte Boss-Layer (`BossBillboardLayer`) zeichnet coven weiterhin
über `composition.parts` (1 v1-Frame) — die drei Forge-Billboards
(`forgeParts`) + `COVEN_GROUP` sind der Renderer-Referenzpfad dieser Lane und
werden erst mit dem Integrations-Job „forgeParts aktivieren“ (Befund B-C1,
`m11-bosses-v2-integrate`) in den Live-Pfad gehängt. Das ist laut Briefing
nicht Teil dieser Lane (keine `main.ts`-Änderung, nur Gruppen-Parameter) und
wird hier nur benannt, damit die Abnahme nicht mehr verspricht als sie zeigt:
die Komposition ist im echten Szenen-Kontext (WorldField + LightsRig + echte
Game-Kamera + Boss-Shader) gemessen und für den Integrations-Job gepinnt.

## K4 Nachher-Probe + AD-Sichtprüfung

Probe (`--tag nachher`, R2-Stand): **15/15 Checks PASS**, Renderer RPL-S,
0 JS-Fehler. Abnahme-Shots in `shots/abnahme/`
(`m11-coven-gruppe-nachher-game-1280x720.png`,
`-closeup-1280x720.png`, `m11-coven-gruppe-kontaktbogen.png`).

**AD-Urteile:** R1 FAIL 3/5 (Punkte 1–4 Atlas + Punkt 5 Platzierung) → R2
**FAIL 3/5** (Kontur roh linear = `#460604`, ΔLuma 8–10) → **R2-Nachzug
PASS 4/5** (Kontur sRGB-encodiert `#8f2a1e`, Luma 74 gegen Boden 17–19,
ΔLuma ≈ 55; Zitat: „alle drei Silhouetten stehen als geschlossene, rot
konturierte Formen gegen das Nachtgrün, Lücken 28/47 px — kein Blob, Mitte
klar dominant"). Abzug auf 4/5 nur wegen der drei gleichen Designs in drei
Größen und der toten Laternenscheiben (Atlas).

Aufteilung der Must-Fix-Punkte:

| AD-Punkt | Scope | Umsetzung |
|---|---|---|
| 5 Gruppentrennung / Laterne in der Lücke | **diese Lane** (Platzierung) | `spreadM` 2,35 → **2,60 m**: Lücken 33/51/231 → **28/47/226 px**; Closeup-Framing nachgezogen |
| 1 Roben vs. Nachtgrund | **diese Lane** (Renderer, Alternative des AD) | 1-Texel-Kontur `COVEN_OUTLINE` (`#8f2a1e`, sRGB-encodiert): ΔLuma 41/40/38, Anteil ≥10 0,95–0,97 |
| 3 Außenkanten Hutkanten/Laternenkreise | **diese Lane** (Renderer) | Kontur folgt der Außenkante (glättet sie optisch); Binnen-Jaggies bleiben Atlas |
| 2 Gesichtsschatierung (graues Band, orange Flecken) | Asset (Atlas) | → #28548, **AD: nicht blockierend** (bei 1× unsichtbar) |
| 4 Streupixel (Wange/Augenwinkel) | Asset (Atlas) | → #28548, **AD: nicht blockierend** |

Damit ist das Lane-Abnahmetor **AD ≥ 4/5 erfüllt** (Gruppen-Komposition). Die
Atlas-Punkte 2+4 bleiben als Nachzug bei #28548 (@asset-smith); der AD hat sie
ausdrücklich als nicht blockierend für die Gruppen-Lesbarkeit eingeordnet.
Zusätzliche Atlas-Notizen des AD für dieselbe Karte: die „Laterne" der
Akolythen ist eine flache orangebraune Scheibe ohne Flamme/Glutfarbe (kein
GLOW-Match → rendert tot, liest sich als Censer) und schwebt ~10 px von der
Hand.

### R1-Nachzug dieses Laufs

- `spreadM` 2,35 → 2,60 m (AD-Punkt 5) + Doc/Kommentar aktualisiert.
- Closeup-Kamera auf die breitere Gruppe gesetzt (`px + 0,6·h`, `pz + 3,3·h`):
  alle drei Figuren voll im Frame (x 96–1256, y 130–601), keine Anschnittkante.
- Game-Kamera-Werte unverändert: 130/114/110 px, 18,1/15,8/15,3 %.

## R2 (Fortsetzung): 1-Texel-Silhouetten-Kontur (AD-Punkt 1+3, ohne Re-Forge)

Der AD verlangte für Punkt 1 ausdrücklich „dunkelste Robentöne anheben **oder**
1-px-Kontur in dunklem Rot". Der erste Weg hieße Atlas/Re-Forge (in diesem
Briefing verboten). Der zweite ist ein Gruppen-Hebel und liegt in `bosses.ts`:
`COVEN_OUTLINE` (Ziegelrot `#8f2a1e` linear 0,276/0,024/0,014, Radius 1
Atlas-Texel) wird im Fragment-Shader aus den Nachbar-Texeln der **eigenen
Frame-Zelle** gebildet (kein Bleed aus dem 8×8-Nachbarframe). Nur die drei
Coven-Billboards setzen das Shader-Define `COVEN_OUTLINE`; BellGolem,
MoorQueen und der Brücken-Pfad kompilieren unverändert (Erhalt-Pins grün).

Messung vorher/nachher im **selben** Probe-Lauf (Uniform `uOutlineOn` 0/1,
kein Shader-Neubau), Game-Kamera 1280×720, RPL-S, 0 JS-Fehler,
`~/games/.evidence/m11-render3d-coven-gruppe/nachher.json`:

| Figur | h px / % | Lücke min. | Fuß↔Schatten | ΔLuma Rand an/aus | Anteil ΔLuma≥10 an/aus | Δ(R−G) rot/grün an/aus |
|---|---|---|---|---|---|---|
| priesterin | 132 / 18,3 % | – | −2,2 px | **41,3** / 19,6 | **0,967** / 0,917 | **+44,9 / −4,6** |
| akolyth1 | 115 / 16,0 % | 28 px | −4,3 px | **39,5** / 22,2 | **0,942** / 0,944 | **+57,4 / +12,7** |
| akolyth2 | 112 / 15,6 % | 47 px | −3,0 px | **38,3** / 20,5 | **0,948** / 0,951 | **+62,1 / +13,0** |

Akolyten-Paar: 226 px, Überdeckung 0 überall. `checks` 15/15 PASS (Höhen-/
Weltmaß-Band unverändert; die Kontur kostet 1–2 px Silhouette, Lücken
28/47/226 statt 31/49/229 — weit über der 8-px-Grenze).

**AD-R2-Befund (3/5) und der eine Nachzug:** Der erste Wurf schrieb den Rand
roh linear in den Framebuffer — der Boss-Pfad nutzt ein Roh-`ShaderMaterial`
ohne `colorspace_fragment`, gerendert kam deshalb `#460604` (Luma 25) statt
`#8f2a1e` an (ΔLuma 8–10, Anteil 0,30 — unter der 10er-Schwelle). Nachzug
(Vorschlag des AD, eine Zeile): `gl_FragColor = vec4(pow(uOutlineColor,
vec3(1.0/2.2)), 1.0)`. Damit sind die AD-Ziele bei allen drei Figuren
erfüllt (ΔLuma ≥ 18, Anteil ≥ 0,85, Δ(R−G) ≥ 30, siehe Tabelle). Die
Rot/Grün-Trennung war schon im ersten Wurf da (Faktor 3–7 besser); der
zweite Wurf hebt zusätzlich den Helligkeitsabstand der Kanten.

Nicht gelöst und bewusst **nicht** in dieser Lane (Atlas/Re-Forge, Karte
#28548): grauer Hartschatten quer über die Akolythen-Wangen, orange Flecken
unter den Augen, Streupixel (Punkte 2+4), die gebackene Laterne ohne
Glutfarbe/Anbindung an die Hand sowie die Binnen-Jaggies der Laternenkreise
(Punkt 3 innen — die Kontur glättet nur die Außenkante).

## K5 Lane-Stand: alle Karten belegt, Lane abgenommen (AD 4/5)

| Karte | Stand |
|---|---|
| K1 #28178 Vorher-Probe | review — Baseline + belegte Mängel, Commit 8b035153 |
| K2 #28179 Fix bosses.ts | review — 15/15 PASS, Commit 445bc0db (+ R1-Nachzug 64425078, R2-Kontur 1fb36aa3) |
| K3 #28180 Pins | review — 15/15 neu (inkl. `COVEN_OUTLINE`/`covenOutlineUv`), Suite 5043 grün, Commit b2116b58 + 1fb36aa3 |
| K4 #28181 Nachher + AD | **AD PASS 4/5** (R1 3/5 → R2 3/5 → R2-Nachzug 4/5), Commit 1fb36aa3 |
| K5 #28182 Doku + .lane-done | Doku hiermit erledigt, `.lane-done` gesetzt (dieser Commit) |

Abnahme-Tor: „Gruppe liest sich als Priesterin + 2 Akolythen, nicht als ein
Blob; Lesbarkeit gegen Nachthintergrund" — **erfüllt** (AD 4/5, Kanten-ΔLuma
38–41, Lücken 28/47/226 px, Höhen 18,3/16,0/15,6 % im Band 2,4–3,0 m).

**Offen als Asset-Nachzug, ausdrücklich NICHT blockierend (AD):** Karte
#28548 (@asset-smith, Kontrolle art-director) — Atlas-Punkte 2 (grauer
Hartschatten auf den Wangen, orange Flecken) und 4 (Streupixel), dazu die
AD-Notizen „Akolyten-Laterne ohne Glutfarbe (kein GLOW-Match, rendert tot)"
und „Laterne ~10 px von der Hand". Referenzstand für einen späteren Re-Forge
bleibt eingefroren: `spreadM` 2,60 / `depthM` 0,30 / Höhen 3,00·2,75·2,75 m /
`footPadFrac` 2·4·3 /128 / `facing` 0 / `COVEN_OUTLINE` 1 Texel `#8f2a1e`.

**Ehrlich zum Produktionspfad:** der Live-Boss-Layer (`BossBillboardLayer`)
rendert coven weiterhin über `composition.parts` (v1-Frame); die drei
Forge-Billboards + `COVEN_GROUP` + `COVEN_OUTLINE` sind der Gruppen-Pfad, der
mit dem Integrations-Job (Befund B-C1, `m11-bosses-v2-integrate`) in den
Live-Pfad gehängt wird. Diese Lane hat keine `main.ts`-Änderung (Briefing).
Der Diff ändert nur `bosses.ts` (Coven-Gruppen-Layer, Define-gated),
Tests, Probe-Skript und Doku — BellGolem/MoorQueen/Brücken unberührt
(Erhalt-Pins + Suite 5043 grün, Build grün, tsc rc=0).

**Merge 2026-12-01:** Lane vor dem Merge auf main rebasiert (Basis war 159
Commits alt; `.opencode/board.json`-Konflikte je Commit zugunsten main gelöst),
danach tsc rc=0, Build grün, Suite **5119** grün. Merge `34bbe2a6`
(`--no-ff`), `.lane-done` nach dem Merge entfernt (`5815fe48`).
Kontroll-Shots auf main: `shots/merge-m11-render3d-coven-gruppe-check-960.png`
und `…-check-1280.png` (+ Sidecars) — Spielfeld voll gerendert, keine schwarzen
Löcher, 0 JS-Fehler. Lane-Karten auf main: #29648-#29652 (done), Asset-Rest
#29653 (backlog).
