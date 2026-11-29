# Lane m11-render3d-boss-atlas-rerender — Boss-Atlas-Zellen 96 → 128 px

Stand: 2026-11-29. Briefing: Bedarfsmeldung 13:05Z (`~/games/.dispatch/requests.md`, Lane
m11-render3d-boss-hoehen K4) + verbindliche Render-Entscheidung „native Bildschirmauflösung“
(Wünsche 21:45Z, Redmi Pad 2560×1600) + Wünsche 14:10Z (APK-Größe kein Grund zu kappen;
KTX2/ASTC bleibt VRAM-begründet — hier reicht das Zell-Re-Render).

Board: #21395 (K1 Bedarfsbeleg), #21396 (K2 Forge-Re-Render 128 px), #21397 (K3 CELL_PX+VRAM),
#21398 (K4 Test+Probe). Belege: `~/games/.evidence/m11-render3d-boss-atlas-rerender/`.
**AUSGESCHLOSSEN:** `assets/recipes/bosses/bell_golem.json` — belegt durch
m11-assets-bell-golem-advanced; bell_golem als Folge-Karte nach dessen Merge.

## K1 — Bedarfsbeleg Zell-Faktor (#21395)

Quelle: `~/games/.evidence/m11-render3d-boss-hoehen/soll.json` (viewport 1280×720, medPct =
Bildhöhe-%, dist ~21–25 m, Mesa Intel RPL-S iGPU). Formel: quadHpx = pct/100 × FramebufferH;
Faktor = quadHpx / CELL_PX(96). Beleg: `~/games/.evidence/m11-render3d-boss-atlas-rerender/k1-faktoren.json`.

Abgleich der Formel an der PixelScan-Messung: hollow_king quadHpx gemessen 111,9 px vs. aus
pct 110,3 px (Abweichung 1,6 px) ✓.

| Boss | heightM | pct | 720p quad px | Faktor 720p | Faktor 1080p | Faktor 2560×1600 |
|---|---|---|---|---|---|---|
| bone_lord | 3,0 | 19,14 % | 137,8 | 1,436 | 2,153 | **3,190** |
| pale_shepherd | 2,9 | 18,44 % | 132,8 | 1,383 | 2,075 | **3,073** |
| bell_golem | 2,7 | 16,41 % | 118,2 | 1,231 | 1,846 | **2,735** |
| moor_queen | 2,6 | 16,37 % | 117,9 | 1,228 | 1,842 | **2,728** |
| coven | 2,8 | 15,71 % | 113,1 | 1,178 | 1,767 | **2,618** |
| hollow_king | 3,0 | 15,32 % | 110,3 | 1,149 | 1,724 | **2,553** |

(Kein Faktor ist ganzzahlig → nearest-Vergrößerung erzeugt Pixelgrößenvarianz.)

**Tor: bei 2560×1600 Faktor > 1,5× für ≥ 1 Boss → Re-Render Pflicht. Max-Faktor 3,19×
(bone_lord), alle 6 Bosse > 2,5× → PASS.** Schon bei 720p liegt der Faktor bei 1,15–1,44×
(Bedarfsmeldung: „97–132 px … 1,0–1,4×“ — gleiche Größenordnung), mit der native-Auflösung-
Entscheidung 21:45Z klar über der Re-Render-Schwelle. Re-Render 128 px/8×8 = Pflicht.

Ziel-Faktoren mit CELL_PX 128: 720p 0,86–1,08×, 2560×1600 1,91–2,39× (die 1600p-Vergrößerung
bleibt nicht-ganzzahlig, ist aber eine reine nearest-Hochskalierung des 128-px-Sheets —
Pixelgrößenvarianz halbiert sich gegenüber 96 px und die Zelle ist kein Flimmern-Engpass mehr).

## K2 — Forge-Re-Render 128 px/8×8 (#21396)

**Jobs (submitted 2026-11-29T15:38Z, `assetforge.py submit`, 512-Render-Pipeline px 512):**

| Ziel | Job | Rezept |
|---|---|---|
| bone_lord | `20261129-153819-boss-bone-lord-0992` | `assets/recipes/bosses/bone_lord.json` (px 96→512, Beschreibung unangetastet = art-director-PASS) |
| pale_shepherd | `20261129-153819-boss-pale-shepherd-91fb` | `assets/recipes/bosses/pale_shepherd.json` (px→512) |
| hollow_king | `20261129-153819-boss-hollow-king-dfc2` | `assets/recipes/bosses/hollow_king.json` (px→512) |
| coven_priesterin | `20261129-153819-boss-coven-priesterin-26b0` | `assets/recipes/bosses/coven.json` — ersetzt das alte 3-Subjekt-Gruppenrezept durch das Priesterin-Einzelrezept (Inhalt wie `coven_priesterin.json` aus m11-coven-single-recipes, nur px 512; Fremd-Datei `coven_priesterin.json` nicht angefasst) |
| coven_akolyth1 | `20261129-153819-boss-coven-akolyth1-bf9a` | `assets/recipes/bosses/coven_akolyth1.json` (px→512) |
| coven_akolyth2 | `20261129-153819-boss-coven-akolyth2-3b04` | `assets/recipes/bosses/coven_akolyth2.json` (px→512) |

**bell_golem AUSGESCHLOSSEN** (`assets/recipes/bosses/bell_golem.json` nicht berührt — belegt durch
m11-assets-bell-golem-advanced; Folge-Karte nach dessen Merge).

Befunde bisher:
- bone_lord done in 249 s, Albedo 2248² (Zellquelle 281 px — Sheet-px driftet weiter pro Job,
  bekannte Klasse; mein Build liest die Zellgröße als `albedo.w / 8` statt sie zu raten).
- coven-ForgeParts: die Feuer-Orbs werden im Build gebacken (Glut-Palette PAL 16/17/18,
  Orb-Config aus `composition.json` forgeParts, gleiche BOB-Kurve wie
  `scripts/m11-coven-recipes-probe.mjs`, rPx mit CELL 128 skaliert).

**moor_queen — Abweichung vom Briefing, belegt:** K2 listet moor_queen, aber die Schmiede kann
die Kröte nicht animieren: Befund B1 (2 Versuche, `docs/lanes/m11-assets-bosses.md` K4 +
`_lane-note` im Rezept) — Job 887c (Biped stellt Kröte auf, art-director FAIL 2/5) und Job 4765
(Run-Error `NOT_ANIMATED: four-legged can be rigged, not animated`). Regel „gleicher Fehlversuch
3× = Stopp": ein dritter Rezept-Versuch ohne neuen Hebel wäre Verstoß; die neuen Hebel
(Vorder+Rück 11:20Z, image-Input, px 512) ändern nichts am Rig-Problem. Die REF-Bilder
(`ref-boss-moorkoenigin-a/b`, 13:35Z) sind Linas Zielbild-Szenen-Referenzen, keine Forge-Inputs.
→ moor_queen bleibt v1-Bridge (cellPx 112, WORLD_HEIGHT_M 2,5 unangetastet); Frage mit neuem
Hebel-Angebot an claude (Team-Kanal 15:4xZ, Karte #21396) gestellt. Nicht-ganzzahlige
Anzeige bei 1600p bleibt für moor_queen quellenbedingt (56-px-v1-Sprite) — dokumentiert.

### Build-Ergebnis (128 px, final nach Re-Post)

`node scripts/m11-boss-atlas-rerender-probe.mjs build` (5–9 s, deterministisch):
6 Atlanten 1024² (8×8 × 128), Normal 512², Zellquelle 276–281 px je Job (`albedo.w / 8`),
Orb-Bake für die coven-Teile, `composition.json` forgeParts → cellPx 128 / rect [0,0,1024,1024].
Beleg: `~/games/.evidence/m11-render3d-boss-atlas-rerender/build-summary.json`,
Kontaktbögen `kontakt-<name>-vorher96-nachher128.png` (Zeile 1 = 96-px-Atlas 4×, Zeile 2 =
128-px-Atlas 3×, gleiche Anzeigegröße; neu generiert nach Re-Post).

**Re-Post wirksam (Beleg):** die Re-Post-Albedos (mtime 16:30–16:32Z, gleiche Job-Dirs,
matt + pin_colors) enthalten sattes Karmesin — Stichprobe bone_lord-Rohalbedo: 306 412 Pixel
in der gesättigten Rot-Familie (g < 0,45 r), nur noch 672 in der gedeckten Marron-Familie.
Der K2c-Pull bleibt als deterministische Kanten-Glättung aktiv (0,3–0,5 % der Zellpixel =
Downscale-Kantenblends, Statistik `pulled` im build-summary); pale_shepherd naturgemäß 0.

**pale_shepherd-Sonderfall (final):** Job 91fb **failed** (`NOT_ANIMATED` — Auto-Rig erkannt die dicke
Woll-Robe nicht als Humanoid; der identische Rezept-Text war 20261128 als 6711 PASS). Retry 1
(`20261129-160932-boss-pale-shepherd-8e6a`, identisches Rezept, neuer Concept-Roll) ebenfalls
**failed** (gleiches NOT_ANIMATED, Beleg `~/games/.assetforge/failed/…8e6a.json`). Versuch 3 mit
neuem Hebel laut Forge-Fehlermeldung **(submitted 16:25Z, Job
`20261129-162557-boss-pale-shepherd-417e`)**: Robe → Tunika oberhalb Knie + sichtbare Beine
(Leg-Wraps + Stiefel), Umhang/Stab ausgeschlossen, A-Pose beibehalten
(`assets/recipes/bosses/pale_shepherd.json`, `_lane-note`). **417e done (293 s, Albedo 2240² →
Zellquelle 280 px), gebunden in FORGE_JOBS + Probe-Skript.** Bekanntes Risiko: der
art-director-PASS 20261128 galt der Roben-Silhouette — Silhouetten-Abweichung wird in der
Abnahme geprüft. Der Fallback (6711) wurde nicht mehr gebraucht; FORGE_JOBS.pale_shepherd
zeigt auf den finalen Job 417e.

**Identitätsfarben — Entscheidung (16:26–16:32Z):** claude hat die Re-Post-Bitte (f5417e)
übernommen: Re-Post der 5 Boss-Jobs 0992/dfc2/26b0/bf9a/3b04 mit pin_colors Karmesin
#7a1f2e + Gold #f8c667, zusätzlich matt neu gerendert (Glanz-Fix 16:45Z), ETA ~16:50Z
(Kanal 4dd96b-Faden, LATER zu f02d81). Zusätzlich ist der dokumentierte Fallback
implementiert und getestet: `pullIdentityColors` (src/render3d/bosses.ts, K2c) zieht die
gemessene gedeckte Marron-Familie (#72464c/#965e62, g/r ≈ 0,61–0,63) vor dem 32-Farben-Snap
auf die Karmesin-Rampe (idx23/24/25, Luminanzstufe erhalten); schon gesättigte Farben und
Haut/Wolle/Gold bleiben unverändert (Re-Post → No-Op). Der Build-Summary-Zähler `pulled`
zeigt ehrlich, ob der Pull greifen musste (0 = Re-Post hat geliefert).

## K3 — CELL_PX 96 → 128 + VRAM-Delta (#21397)

`src/render3d/bosses.ts`: `CELL_PX` 96 → 128 (Kommentar mit Bedarfsbeleg), `FORGE_JOBS` auf die
neuen 512-Pipeline-Jobs, Validierungstext „128px/8×8“. **WORLD_HEIGHT_M unangetastet**
(Band-Regel Bosse 2,4–3,0 m / ≥ 15 % Bildhöhe bleibt; Kommentar Z. 62–77 unverändert).
Test-Pins fremder Lanes minimal angepasst (begründet im Test-Kommentar): bosses-v2-integrate
(96→128, 768²→1024², Budget-Gate 10 MB → 512 MB Leitfaden), boss-bridge (Austausch-Fixture +
Texturbudget 16 628 736 B), coven-recipes (Subjekt-Atlanten 1024²/512², forgeParts rect/cellPx,
Rezept-px 512). Abgrenzung in `~/games/.dispatch/requests.md` dokumentiert.

**VRAM vorher/nachher (Textur-MB je Boss, Albedo + Normal halbe Kante, 4 B/px):**

| Boss | vorher (96 px) | nachher (128 px) |
|---|---|---|
| bone_lord | 2,81 MB (768²+384²) | 5,00 MB (1024²+512²) |
| pale_shepherd | 2,81 MB | 5,00 MB |
| hollow_king | 2,81 MB | 5,00 MB |
| coven_priesterin (forgePart) | 2,81 MB | 5,00 MB |
| coven_akolyth1 (forgePart) | 2,81 MB | 5,00 MB |
| coven_akolyth2 (forgePart) | 2,81 MB | 5,00 MB |
| **Forge-Pfad summiert** | **16,88 MB** | **30,00 MB** |

Brücken (moor_queen 0,14 MB, bell_golem 0,29 MB, coven-Root 0,42 MB) unverändert.
Budget-Referenz: **512 MB Gesamt-VRAM (Leitfaden)** — 30 MB Boss-Texturen sind davon ~5,9 %;
APK-Größe ist kein Kapp-Grund (Wünsche 14:10Z), KTX2/ASTC bleibt der VRAM-begründete Hebel
(laufende Lane m11-render3d-atlas-compress, nicht berührt).

## K4 — Test + Probe-Shots (#21398)

`tests/render3d-boss-atlas-cell.test.ts` (neu, gepinnt):
- CELL_PX = 128, forgeManifest Zelle/8×8/64 Frames/Atlas 1024², Manifest valide, Band-Regel
  (WORLD_HEIGHT_M 2,4–3,0 m) unangetastet.
- Zell-Ursprünge: Zelle (dir d, frame f) bei (f·128, d·128) im 1024²-Atlas, uvCell·atlasW = 128.
- Anzeige-Mathe: Faktor quad/cell aus K1-pcts — 720p 0,86–1,08 (Varianz kleiner als bei 96,
  belegt), 1600p 1,92–2,39 nearest (Bruchteil bleibt quellenbedingt, kein Sub-Pixel-Blending).
- Nearest-Pin: `tex.magFilter = THREE.NearestFilter` im Ladepfad.
- Disk-Pins: Forge-Bosse + coven-ForgeParts 1024²/512², cellPx 128, Brücken unangetastet
  (moor_queen 112, bell_golem 160), VRAM 2,81 → 5,00 MB je Boss, Forge-Pfad 30 MB ≤ 512 MB.

Probe (scripts/m11-boss-atlas-rerender-probe.mjs probe): je Boss Screenshots 1280×720 UND
2560×1600, renderer.info, Textur-MB. **Beleg:** `~/games/.evidence/m11-render3d-boss-atlas-rerender/
probe-*.png` + `probe-budget.json` — Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` (iGPU-Pflicht erfüllt, kein SwiftShader), **0 JS-Fehler**, Draw Calls je
Einzel-Boss-Sicht 4–6 (≤ 6-Vertrag).

Kontaktbögen vorher/nachher: `kontakt-<name>-vorher96-nachher128.png` (Zeile 1 = 96-px-Atlas
4×, Zeile 2 = 128-px-Atlas 3×, gleiche Anzeigegröße).

**art-director-Stichprobe (final, 16:5xZ):** **PASS** — je Bild 4–4,5 (Kontaktbögen 6/6 +
Probe-Shots 720p/1600p). Belege: Farbmessung Coven-Zellen dominiert exakt #7a1f2e (+Stufen
#3d1220/#b8303f, Gold #ffd77a); gleichmäßiges nearest-Pixelraster ohne Mixel in allen
Kontaktbögen und Shots. pale_shepherd-Identitätsprüfung nach Silhouettenwechsel „besteht"
(Wollkopf, fahles Creme, Stiefel). Nachbesser-Empfehlungen (nicht blockierend, Folge-Karten):
1. pale_shepherd Augenkontrast anheben; 2. akolyth2 oranger Stirn-Schleier prüfen; 3. coven
Masken-Weiß gegen Warmlicht abschwächen; 4. bone_lord Frame 4 Arm/Brust-Verklumpung beim
nächsten Forge-Durchlauf mitprüfen.

### Abschluss-Stand (16:5xZ, Versuch 2)
- Full-Suite **384 Dateien / 4044 Tests grün**, `npx tsc --noEmit` grün, `npm run build` grün.
- K1-Tor belegt (max 3,19× bei 2560×1600), Zellen 128 px auf Disk + Manifeste valide,
  nearest-Display-Mathe gepinnt, VRAM 16,88 → 30 MB dokumentiert, Mesa-Renderer belegt.
- pale_shepherd final über Job 417e (Versuch 3), Identitätsfarben über Re-Post + K2c-Pull.

### Offen zum Lane-Ende
1. ~~pale_shepherd~~ **gelöst:** Versuch 3 (417e) done und gebunden; Roben-Silhouette gegen
   Tunika+Beine getauscht (Forge-Restriktion, 3 Versuche belegt).
2. ~~Identitätsfarben~~ **gelöst:** Re-Posts (pin_colors + matt) done; K2c-Pull bleibt als
   getesteter Kanten-Glätter/No-Op-Fallback im Build.
3. moor_queen: v1-Bridge bleibt (B1, 2 Versuche belegt); nicht-ganzzahlige Anzeige bei 1600p
   bleibt quellenbedingt (56-px-v1-Sprite) — Folge-Karte nur mit neuem Schmiede-Hebel.
4. Reviewer-Nit: Budget-Gate 512 MB pinnt praktisch nichts mehr (Ist 30 MB) — Folge-Karte
   könnte ein realistisches Gate (z. B. ≤ 64 MB) setzen; das exakte Pin 16 628 736 B in
   boss-bridge.test.ts bleibt der Regressionsschutz.
5. bell_golem: Folge-Karte nach Merge m11-assets-bell-golem-advanced — dessen 512er-Sheet
   dann ebenfalls auf 128 px heben (außerhalb dieser Lane); Dom-Wunsch 16:35Z (starres Prop
   + proc-anim) ändert den Weg, nicht das Ziel.
6. Reviewer-Nits (PASS 16:5xZ, nicht blockierend): alte `atlas_emissive.png` 768² (96-px-Ära)
   in public/v2/bosses/*/ werden nicht geladen (Glow farbbasiert im Shader) — Folge-Karte
   kann sie löschen/mitre-rendern; akolyth2 oranger Stirn-Schleier + bone_lord Frame 4
   (art-director-Empfehlungen) beim nächsten Forge-Durchlauf mitprüfen.
