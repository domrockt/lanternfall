# Lane m11-render3d-sicht-framing-boss-closeup — Boss-Spawn + Closeup-Framing

**Ziel (Briefing):** Zwei belegte offene Framing-Punkte in `src/render3d/main.ts` /
`src/render3d/hud.ts` messen und den Hebel fixen — NICHT über größere
Kamera-Distanz (`CAM_SETUP` dist/tilt/fov/lift und Sight-LookAt-Pins bleiben
unverändert), sondern über Blickziel/Anker/Spawn-Offset und die HUD-Leiste.

1. ACCEPTANCE.md „Offene Punkte / Restmängel": Boss-Inszenierung — Knochenfürst
   spawnt am oberen Rand hinter der HP-Leiste (art-director-Restpunkt).
2. Offener Punkt 3 der Lane `m11-render3d-chest-kern-geometrie`: Closeup-Framing
   (Subjekt dominiert die Bildmitte, Hintergrund-/Nebel-Anteil im zentralen ROI).

**Board-Karten:** #30441 (K1 Ist-Messung) · #30442 (K2 Boss-Framing) ·
#30443 (K3 Closeup-Framing) · #30444 (K4 Tests) · #30445 (K5 Nachher + Doku).
Eine Karte = ein Commit (Präfix `M6-m11-render3d-sicht-framing-boss-closeup:`).

**Messaufbau:** `scripts/m11-sicht-framing-boss-probe.mjs` (dist-Build,
`?r=three&sim=bind`, echte iGPU-Kette, viewport 640×360 und 1280×720):
- (a) Boss-Spawn `bone_lord` (game-Kamera, `bosses.spawn(0)`, Momente t05/t60):
  Silhouetten-BBox aus `kamera.figures()` (Füße/Kopf-NDC + heightFrac, Quadrat =
  obere Schranke der Silhouette), Überlappung mit `hud.banner().bar.box` (Phase
  active, 640er-HUD auf Screenshot-px skaliert) in px², Abstand Oberkante zum
  Bildrand in px.
- (b) Closeup Truhe: `debugOpenChest()` (echter Event), `sight.setCamera("closeup")`
  + `setPose(chest)`, Held versteckt, Aufnahme bei tOpen + 0,400 s; Subjekt =
  Truhen-Billboard-Quad (Instanz-Matrix), projiziert mit der closeup-Kamera;
  Hintergrund-Anteil = 1 − (Subjekt-BBox ∩ zentraler 40 %-ROI)/ROI.
  (Ein Pixel-Differenz-Verfahren A/B/C wurde verworfen: das Post-Highlight der
  Öffnungs-Sequenz ändert die Belichtung des GANZEN Frames zwischen zwei
  Aufnahmen → Schein-Subjekt über die halbe Bildfläche. Geometrische BBox ist
  deterministisch und driftfrei.)

## Akzeptanzgrenzen (VOR der Messung festgeschrieben, K1) — EINGEFROREN

| Kennzahl | Grenze |
|---|---|
| Boss-BBox × HUD-Boss-Leiste (640 + 1280) | **0 px²** |
| Abstand Boss-Oberkante zum oberen Rand | **≥ 6 px** (640-Referenz, bei 1280 ≥ 12 px) |
| Hintergrund-Anteil zentraler 40 %-ROI (Closeup) | **≤ 55 %** und sinkt gegen Vorher |
| Renderer | echte iGPU (kein SwiftShader/llvmpipe) |
| JS-Fehler | 0 |

Metrik-Definitionen (verbindlich, nach diesem Punkt nicht mehr geändert):
- **Boss-BBox** = geometrische Projektion des GERENDERTEN Billboard-Quadrats
  (Instanz-Matrix aus `bosses.layer().entries`; Position = Füße, Skalierung =
  Weltbreite/-höhe) mit der game-Kamera-Formel aus `main.ts` (Texel-Snap).
  Quad = obere Schranke der Silhouette (konservativ).
- **HUD-Boss-Leiste** = `hud.banner().bar.box` (echtes ViewModel, Phase active).
- **Zentraler 40 %-ROI** = mittiges Rechteck 40 % Breite × 40 % Höhe.
- **Hintergrund-Anteil** = 1 − (Subjekt-BBox ∩ ROI)/(ROI). Subjekt im Closeup =
  Truhen-Billboard-Quad aus der Instanz-Matrix, projiziert mit der
  closeup-Kamera (CAM_SETUP.closeup dist 7,5/tilt 36/fov 25, Fokus = lift 0,8
  bzw. gesetzter Fokus).

## K1 (#30441) — Ist-Messung (VOR dem Fix, Stand main nach chest-kern-Merge)

Lauf: `node scripts/m11-sicht-framing-boss-probe.mjs --tag=vorher` (echte iGPU
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler,
Roh-JSON `~/games/.evidence/m11-render3d-sicht-framing-boss-closeup/m11-sicht-framing-boss-vorher.json`).

| Kennzahl | 640×360 | 1280×720 | Grenze | Urteil |
|---|---|---|---|---|
| Boss-BBox × HUD-Boss-Leiste (bone_lord, t05/t60) | **0 px²** | **0 px²** | 0 px² | **PASS** |
| Abstand Boss-Oberkante → Bildrand (worst) | **214,8 px** | **214,9 px** | ≥ 6 px | **PASS** |
| Closeup: Hintergrund-Anteil zentraler 40 %-ROI | **82,91 %** | **82,97 %** | ≤ 55 % | **FAIL** |
| Closeup: Subjekt-BBox im ROI | 17,09 % | 17,03 % | — | — |
| Closeup: Subjekt-Mitte gegen Bildmitte (y) | **+38,4 px** (zu tief) | **+76,7 px** | — | — |
| JS-Fehler / Renderer | 0 / iGPU | 0 / iGPU | 0 / iGPU | **PASS** |

**Befund:**
- **(1) Boss-Spawn ist auf main bereits behoben** (Lane
  `m11-render3d-boss-spawn-komposition`, Anker front 0,5/side 2,6): der
  Knochenfürst steht bei 640 **214 px unter** der HP-Leiste (0 px² Überlappung),
  vollständig im Bild — die ACCEPTANCE-Zeile „Knochenfürst spawnt am oberen Rand
  hinter der HP-Leiste" ist **veraltet** (der alte Stand maß noch 24 px
  Clearance; auch der war nie Überlappung). Kein Code-Hebel nötig; K2 pinnt die
  Verkabelung.
  **Korrektur in K5 (ehrlich):** die geometrische Quad-Projektion der Probe
  überschreibt bei Kompositions-Bossen die Teile (`out[boss]` je Teil) und las
  deshalb nur ein Teil-Quad (y0 214 px). Die tatsächliche Silhouette im Shot
  (Frame-Differenz/Animationswechsel, 4×-Nearest geprüft) beginnt bei
  **y0 = 106 px (640) / 212 px (1280)** — das ist die autoritative Zahl:
  0 px² Überlappung mit der Leiste (Boden y 56), **106 px** Abstand zum oberen
  Rand. Beides erfüllt die Grenze (0 px² / ≥ 6 px).
- **(2) Closeup-Framing ist der echte offene Punkt:** 83 % des zentralen
  40 %-ROIs sind Hintergrund, das Subjekt sitzt 38 px (640) unter der Bildmitte
  (Fokus = Spieler-Lift 0,8 m statt Truhen-Mitte ≈ 0,4 m) und nimmt nur 17 %
  des ROIs ein.

Vorher-Bilder (git): `shots/abnahme/m11-sicht-framing-boss-vorher-boss-{640x360,1280x720}.png`,
`shots/abnahme/m11-sicht-framing-boss-vorher-closeup-{640x360,1280x720}.png`.

## K2 (#30442) — Boss-Spawn-Framing: kein Defekt mehr, Verkabelung gepinnt

Die K1-Messung belegt: der Knochenfürst steht bei 640×360 **214,8 px** und bei
1280×720 **214,9 px** unter dem oberen Bildrand, Überlappung mit der HP-Leiste
**0 px²**. Ursache des alten ACCEPTANCE-Restpunkts war der dist-25-Kamerawechsel
(`m11-render3d-kamera-zielbild`) — behoben in
`m11-render3d-boss-spawn-komposition` (Anker front 0,5 / side 2,6, Clearance
24 → 47 px, dort mit AD 4/5 abgenommen). Auf diesem Stand ist die
ACCEPTANCE-Zeile **veraltet**, kein neuer Zahlen-Hebel nötig (und
`CAM_SETUP` bleibt per Briefing unangetastet).

Fix dieser Karte = **Verkabelung explizit** (statt Layer-Default):
`main.ts` setzt nach dem Laden `bossLayer.spawnAnchorFrontM/SideM` aus den
exportierten, gepinnten Konstanten `BOSS_SPAWN_ANCHOR_FRONT_M/SIDE_M` — eine
stille Änderung des Layer-Defaults kann das Framing im Spiel-Entry damit nicht
mehr verschieben.


## K3 (#30443) — Closeup-Framing: Subjekt-Fokus + Dolly (Beleg-Shot)

Zwei reine Helfer in `main.ts` (nur der Sight-/Closeup-Pfad nutzt sie, Default
bitgleich):

| Hebel | Funktion | Wirkung |
|---|---|---|
| Fokus-Höhe | `sightCloseupFocusY(focusY, lift)` | zielt auf die Subjekt-Mitte statt auf den Spieler-Lift 0,8 m (Truhe zu tief) |
| Dolly | `sightCloseupDolly(dollyM, dist)` | schiebt das Auge auf der Blickachse zum Ziel (hier 3,2 m), geklemmt auf ≥ dist/3 |

Verdrahtung: `?sightFocusY=` / `?sightDolly=` (URL) und Probe-API
`sight.setFocusY/setDolly`; `CAM_SETUP` (dist/tilt/fov/lift), der Prop-LookAt-
Pfad (`sightLookAtY`/`sightCloseupAnchor`) und alle anderen Kameras bleiben
unverändert. Ohne Parameter: exakt der alte Ausdruck (Bitgleichheits-Pins in
`tests/render3d-sicht-framing-boss.test.ts`).

Nachher-Messung (gleiche Probe, `--focus=0.4 --dolly=3.2`):

| Kennzahl | Vorher | Nachher | Grenze |
|---|---|---|---|
| Hintergrund-Anteil zentraler 40 %-ROI (640×360) | 82,91 % | **41,35 %** | ≤ 55 % **PASS** |
| Hintergrund-Anteil zentraler 40 %-ROI (1280×720) | 82,97 % | **41,23 %** | ≤ 55 % **PASS** |
| Subjekt-Mitte gegen Bildmitte (y, 640) | +38,4 px | **−2,1 px** | nahe 0 |
| Subjekt-BBox im ROI (640) | 17,1 % | **58,7 %** | — |

## K4 (#30444) — Tests: Vertrag gepinnt (`tests/render3d-sicht-framing-boss.test.ts`, 10 Tests)

| Block | pinnt |
|---|---|
| Boss-Spawn-Framing | 0 px² Überlappung Boss-BBox × HUD-Leiste bei 640×360 **und** 1280×720, Abstand oben ≥ 6 px (bzw. ≥ 12 px bei 1280) — über die echten `liveBossBannerFields` + `sightLookAtForCamera`-Formeln, nicht über gemessene Screenshot-Werte |
| alle 6 BOSSE | am Anker `bossLayer.spawnAnchorFrontM/SideM`, keine Überlappung (640×360) |
| Closeup-Framing | Default > 55 % Hintergrund (dokumentiert den alten Zustand), mit Fokus 0,4 m + Dolly 3,2 m ≤ 55 % und Subjekt-Mitte nahe Bildmitte (640 + 1280) |
| Bitgleichheits-Pins | `sightCloseupFocusY`/`sightCloseupDolly` ohne Parameter = alter Ausdruck, `CAM_SETUP` unverändert, Prop-LookAt-Pfad (`sightLookAtY`/`sightCloseupAnchor`) unberührt |

10/10 Tests der neuen Datei grün, zusammen mit `render3d-sight-lookat` 22/22.

## K5 (#30445) — Nachher-Belege, Sichtprüfung (AD FAIL), offener Rest

Selbe Probe, selber Build-Stand, nur mit aktiven Fix-Parametern (`--focus=0.4 --dolly=3.2`;
Boss-Spawn ohne Parameter, da Verkabelung Default). Roh-JSON:
`~/games/.evidence/m11-render3d-sicht-framing-boss-closeup/m11-sicht-framing-boss-nachher.json`
(Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = echte iGPU, 0 JS-Fehler).

### Vorher/Nachher (feste Grenzen aus K1)

| Kennzahl | 640×360 vorher → nachher | 1280×720 vorher → nachher | Grenze | Urteil |
|---|---|---|---|---|
| Boss-BBox × HUD-Boss-Leiste (bone_lord) | 0 → **0 px²** | 0 → **0 px²** | 0 px² | **PASS** |
| Boss-Oberkante → oberer Rand (echte Silhouette im Shot) | 106 → **106 px** | 212 → **212 px** | ≥ 6 / ≥ 12 px | **PASS** |
| Closeup Hintergrund-Anteil zentraler 40 %-ROI | 82,91 → **41,35 %** | 82,97 → **41,23 %** | ≤ 55 % und sinkt | **PASS** |
| Closeup Subjekt-Mitte ↔ Bildmitte (y) | +38,4 → **−2,1 px** | +76,7 → **−3,0 px** | nahe 0 | **PASS** |
| Closeup Subjekt-Anteil im ROI | 17,1 → **58,7 %** | 17,0 → **58,8 %** | — | besser |
| JS-Fehler | 0 → **0** | 0 → **0** | 0 | **PASS** |

Nachher-Bilder (git): `shots/abnahme/m11-sicht-framing-boss-nachher-boss-{640x360,1280x720}.png`,
`shots/abnahme/m11-sicht-framing-boss-nachher-closeup-{640x360,1280x720}.png`
(Vorher-Pendants: `...-vorher-*`). Die Boss-Spawn-Bilder sind identisch mit Vorher (kein
Code-Hebel nötig, K2 hat nur die Verkabelung gepinnt) — der geometrische Gewinn liegt im
Closeup (ROI 83 → 41 %), den der Art-Director aber als Bild **nicht** abnimmt (siehe unten).

### K5-Iteration nach AD-Einwand (2 Läufe, danach Stopp)

Die AD-Kritik „Zahl gewonnen, Bild verloren" wurde mit zwei gezielten Läufen geprüft
(Probe um `--burst=` erweitert, Default 0,4 s unverändert):

| Lauf | Konfiguration | Ergebnis |
|---|---|---|
| `nachher2` | `--burst=1.1 --dolly=2.4` | Truhe bei tOpen+1,1 s **nicht mehr im ROI** (Subjekt 0 %, Hintergrund 100 %) — die AD-Empfehlung „später schießen" ist mechanisch nicht umsetzbar, das Truhen-Billboard ist nach der Öffnung weg |
| `nachher3` | `--dolly=2.0` | 640: Hintergrund **65,62 %** (> 55 % Grenze), 1280: Subjekt 0 % — kleinerer Dolly erfüllt die Metrik nicht |

Damit ist die Ursache belegt: Der Konflikt zwischen ROI-Metrik und AD-Urteil liegt **nicht** im
Framing-Heft (Anker/Fokus/Dolly), sondern in der Bildqualität des Closeups selbst — Ausbrand
durch den Öffnungs-Bloom (Post-Composite) und die flache, hochskalierte Truhen-Geometrie.
Beides liegt außerhalb der Dateien dieser Lane (`post.ts`, Truhen-Asset/-Geometrie).
Kein dritter Dolly-Wert wird gedreht (Analyse-Loop-Stopp); Dolly 3,2 m bleibt der
metrik-optimale, vom AD aber verworfene Stand.

### Art-Director-Sichtprüfung (Vision, 4 Bilder) — **FAIL (3/5 und 2/5)**

| Punkt | Note | Kern der Begründung |
|---|---|---|
| (a) Boss-Inszenierung (640 + 1280) | **3/5 (FAIL)** | Clearance objektiv erfüllt und im Bild nachgemessen: Silhouette y 106 px (640) / 212 px (1280), Leiste endet y 56 → 50/156 px Abstand, 0 px² Überlappung (8,3× Grenze). Aber „Boss klar als Subjekt lesbar" scheitert: Kopf/Krone ist eine ausgebrannte Creme-Scheibe ohne Schädel/Augenhöhlen, Laterne links ist hellster Punkt, Boss vorher = nachher (kein Bildgewinn) |
| (b) Closeup Truhe (640 + 1280) | **2/5 (FAIL)** | Kennzahl erfüllt (41 %), aber auf dem falschen Weg: Bild taghell (Luma 51 %, 56,6 % helle Fläche vs. Vorher 30 %), Truhe als großer flacher Farbverlaufs-Quad mit durchscheinendem Deckel und weichen AA-Kanten, Innenlicht harter gelber Block; „Zahl besser, Bild schlechter" |

AD-Fazit wörtlich: „Der Framing-Vertrag ist auf dem Papier erfüllt, aber keines der vier Bilder
ist auslieferungsreif." → **Abnahmekriterium (c) ≥ 4/5 ist damit nicht erfüllt; die Lane wird
NICHT als fertig gemeldet** (kein `.lane-done`).

AD-Nebenbefunde, die nicht Framing sind: Boss-Frame zeigt 3 Kreaturen bei HUD „1024 enemies"
(Probe-Szene, nicht Spiel), Teal-Anteil 0 % (Welt/Props), > 50 % einfarbiger Olivboden,
~30 schwarze Ast-Striche, unscharfe Bodenschatten — alles Welt-/Post-Themen, nicht Anker/Fokus/Dolly.

### Prüflauf

`npx tsc --noEmit` rc=0 · `npm run build` rc=0 · `npm test` **512/512 Dateien, 5307/5307 Tests grün**
(erster Volllauf hatte 2 fremde 5000-ms-Timeouts in `render3d-simsource-elite` und `worldgen/terrain`;
beide Dateien einzeln 3/3 bzw. 9/9 grün, Wiederholung des Volllaufs komplett grün → Last-Flake, nicht diese Lane).

### Ergebnis der Lane

- **(a) Boss-Framing: erfüllt** (0 px² Überlappung, 106/212 px Abstand) — der ACCEPTANCE-Restpunkt
  „hinter der HP-Leiste" ist auf main gegenstandslos; K2 hat die Verkabelung gepinnt.
  AD gibt trotzdem 3/5, weil die Boss-Silhouette selbst (Bloom über Kopf/Krone) nicht
  auslieferungsreif ist — das ist **Boss-/Post-Art, nicht Framing**.
- **(b) Closeup-Framing: Metrik erfüllt, Bild nicht abgenommen** (AD 2/5). Der geometrische
  Hebel (Fokus 0,4 m + Dolly 3,2 m, opt-in) funktioniert und ist bitgleich gepinnt, aber
  Ausbrand + flache Truhen-Optik machen den Shot unbrauchbar.
- **Karte #30445 daher `blocked`**, Restbedarf gesplittet (siehe unten). Kein `.lane-done`.

### Offene Punkte / Bedarf (gesplittet)

- **#30847 Closeup-Belichtung** (`post.ts`): Öffnungs-Highlight/Bloom im Closeup bandbegrenzt
  senken, Ziel Luma im Shot ≤ ~40 % / helle Fläche < 30 %; gehört zur laufenden Lane
  `m11-render3d-chest-live-optik` (post.ts dort belegt) — nach deren Merge prüfen.
- **#30848 Truhen-Optik im Closeup** (Truhen-Asset/Geometrie): Deckel opak, Breite = Korpus + 2 px,
  3 Holzwerte + 1-px-Kontur, 2-px-Kontaktschatten, Innenlicht als Glint statt Block.
- **#30849 Boss-Kopf im Announce** (Boss-Billboard/FX): Bloom über Schädel/Krone ~60 % runter,
  Krone mit 1-px-Kontur, Augenhöhlen 2 px — erst dann ist AD ≥ 4/5 für Punkt (a) erreichbar.
- **#30850 Closeup-Framing Finale** (diese Lane, `main.ts`): nach #30847/#30848 Dolly/Fokus
  final wählen (Kandidat 2,0–2,6 m) und Default-Aktivierung im Spiel prüfen.
- Die ACCEPTANCE.md-Zeile „Knochenfürst spawnt am oberen Rand hinter der HP-Leiste" ist
  auf diesem Stand **veraltet** (siehe K1/K2) — beim Merge in ACCEPTANCE.md streichen.
- Closeup-Fix ist opt-in über `?sightFocusY=` / `?sightDolly=`; die Closeup-Sequenz im Spiel ruft
  sie noch ohne Parameter auf (Default-Umstellung bewusst nicht hier, Bitgleichheits-Vertrag).


## Merge in main (2026-12-01) — Rebase, Belege, Karten

- **Rebase (Pflicht):** Lane lief auf Basis `a63fa37e` (05:51Z); main war 87 Commits weiter.
  `git rebase main` → 9 Commits neu aufgespielt. Konflikte nur in `.opencode/board.json`
  (10×): jeweils **main-Stand behalten**, Lane-Karten danach neu auf dem main-Board angelegt
  (kein Board-Rückfall, keine gelöschten Docs/Skripte anderer Lanes mehr im Diff — vor dem
  Rebase zeigte `git diff main..lane` 188 Dateien mit Löschungen fremder Lanes).
- Nach dem Rebase: `npm run build` rc=0, `npm test` **518/518 Dateien, 5457/5457 Tests grün**.
- **Merge-Commit:** `abeb0088` (`--no-ff`), konfliktfrei; `git merge-base --is-ancestor`
  rc=0. `.lane-done` war nicht getrackt (Lane endete ohne Marker) — `git rm --ignore-unmatch`
  lief leer, nichts zu committen.
- **Kontroll-Screenshots auf main:** `shots/merge-m11-render3d-sicht-framing-boss-closeup-check-960.png`
  (960×540) und `...-check-1280.png` (1280×720), Sidecars daneben; 0 JS-Fehler.
  Das 1280-Bild zeigt das bekannte **Dunkelfeld rechts/oben (Ground-Chunks noch nicht
  gestreamt)** — **kein Merge-Regress**: Vorher-Baseline auf `bcbed062` (Pre-Merge-main) mit
  demselben Befehl liefert dasselbe Bild (RMSE 0,35 %, mittlere Luma 6761,8 vs. 6762,5;
  Wiederholung auf main RMSE 0,98 % zum eigenen Lauf). Bereits als Backlog-Karte
  **#12969** („1280er Viewport – Ground-Chunks teils ungerendert“) erfasst. Kein reines
  Schwarz ohne Struktur, daher kein Revert.
- **Board:** Lane-Karten als `#31013`–`#31021` übernommen (`lane #30441`–`#30445`,
  `#30847`–`#30850`); K1–K4 `done` (K3/K4 standen im Lane-Board noch auf `todo`, die Commits
  `8fd0026e`/`88705186` sind aber in main), K5 `blocked` (AD 3/5 / 2/5, unverändert offen),
  Restbedarf #31018–#31021 in `backlog`.
- ACCEPTANCE.md: Restpunkt „Knochenfürst hinter der HP-Leiste“ auf erledigt/gegenstandslos
  gesetzt (0 px², 106/212 px Abstand, Belege oben).
