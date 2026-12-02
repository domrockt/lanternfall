# Lane m11-look-toon-lichtbaender-rest (Fortsetzung: AD 3,5/5 → Tor 4)

**Anlass:** Die Lane `m11-look-toon-lichtbaender` endete am 01.12. 23:16 ohne `.lane-done`
(Karte #34000 blocked, Branch `d62ecc3a3` ungemergt). AD-Urteil war **3,5/5** (Tor ≥ 4).
Dokumentierter Resthebel: `post.ts` (Bandkanten + Pool-Farbe) + `player-view-check`.
Diese Lane holt die Arbeit nach main und setzt GENAU diesen Resthebel um.

**Vorgänger-Doku (Volltext, Branch-Stand):** `docs/lanes/m11-look-toon-lichtbaender.md`
(K0-Messung, K1 Band-Licht, K2 Mond-Bänder, AD-Runden, Belege). Diese Doku führt nur die
Fortsetzung; Zahlen des Vorgängers werden hier NICHT abgeschrieben, sondern neu gemessen.

**Argus-Nachtrag 01:59Z:** Die Voraussetzung `merge-m11-look-konturen-atmosphaere` entsteht nie
(Lane 01:45:20 bewusst ohne `.lane-done` beendet, Branch `ab9b660f0` ungemergt). Start daher auf
main (`61d6fd67b`), `post.ts` ist frei. Basis (Bloom-/DoF-Kantenbreite, Pool-Farbe) wird im selben
Lauf neu gemessen; Konturen-Belege nur als Vorbild gelesen (kein Rebase/Cherry-Pick).

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 2
(`~/games/.lookdev/lookdev.js` → `LIGHT_GLSL`/`band3`). Zielbild: `~/games/.lookdev/shots/lookdev-stage2.png`.

**Claims:** `src/render3d/lights.ts`, `src/render3d/materials.ts`, `src/render3d/post.ts`,
`tests/m11-look-toon-lichtbaender.test.ts`, `scripts/m11-look-toon-probe.mjs`, diese Doku,
`shots/abnahme/m11-look-toon-*`.

**Belege:** `~/games/.evidence/m11-look-toon-lichtbaender-rest/` (nicht in git).

---

## K0 — Rebase auf main (#35044)

- Basis: `d62ecc3a3` (Tip der Vorgänger-Lane), rebased auf main `61d6fd67b` (nach
  `merge-m11-look-paletten-lut`, `2b19e2800`). Konflikt nur in `.opencode/board.json`
  → main-Stand behalten (Board führt diese Lane).
- Diff gegen main danach: genau die 6 Lane-Dateien des Vorgängers
  (`lights.ts +133`, `materials.ts +123`, Test +180, Probe +174, Doku +188, Vergleichs-PNG);
  keine Fremddatei, keine AGENTS.md/common.md-Änderung.
- Gates: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
  `npx vitest run tests/m11-look-toon-lichtbaender.test.ts` 16/16 grün.
- Board: Karten dieser Lane #35044–#35047 (der Board-Rewriter hat den reservierten Block
  #35110–#35129 nicht übernommen; IDs sind fortlaufend und eindeutig, Präfix
  `m11-look-toon-lichtbaender-rest`).

Status: K0 erledigt.

---

## K1 — Resthebel aus post.ts (#35111)

**Auftrag (aus der Vorgänger-Doku, AD-R2):** (a) Bandkanten härter — die 20–40 px
Weichheit kommt nicht aus dem Band-Shader (der quantisiert hart), sondern aus Bloom/DoF;
(b) Pool-Farbe liest „Feuer" statt „Laterne". DoF ist im Fokus-Band um die Bildmitte
exakt 0 (Pool liegt dort) → der Weichzeichner ist der **Bloom** (Bright-Pass 1/4 Auflösung
+ 2×5-Tap-Blur ≈ 13–26 px @1280).

**Umsetzung (nur `post.ts`, bestehende Maske wiederverwendet):**
1. `BAND_EDGE_R = 187/720` (5,4 m ≡ `TOON_POOL_RADIUS_M`, deckungsgleich mit dem Laternen-Pool),
   `BAND_EDGE_KEEP = 0.20`: zweite Maske auf `bloomAdd` im Laternen-Radius. Szene/DoF/Grade/LUT
   unberührt; `?bloommask=0` schaltet sie mit der alten Pool-Maske ab → A/B im selben Build.
   Runde 1 stand auf 0,45 (nur Glanzrand weg, Kanten blieben weich) → Runde 2: 0,20.
2. `POOL_CHROMA_DESAT = 0.35`: im Warm-Pool-Radius `POOL_CHROMA_R = 260/720` (eigene Maske,
   Fade 0,85…1,0) werden WARM-Pixel (r>b) luma-erhaltend entsättigt. Die Laternenfarbe selbst
   (2,5/1,55/0,55, Test-Pin) und der Welt-Tint (`worldfield.ts`, fremder Claim) bleiben unangetastet.
   - **AD-Runde 2 (3,5/5)** fand den Fehler der ersten Fassung: die Chroma-Maske hing an
     `BAND_EDGE_R` (187 px), die Sättigung wird aber bis r < 260 px gemessen → die äußere Warmzone
     blieb unentsättigt (gemessen 66 % statt erwarteter 57 %). Fix: eigene 260-px-Maske.
   - **AD-Runde 3:** Sättigung reagiert sublinear (0,27 senkt den Kern 83,9 → 69,5 % = −14,4 pp);
     Ziel −21 pp ⇒ 0,39, gewählt **0,35**, weil 0,38 in Pose p1 das vorbestehende warm_pct-Gate
     (4–12) auf 3,5 drückt. Zahl EINMAL aus der Messung abgeleitet, kein Suchlauf.
- Test-Pin: 5 neue Tests (Maske monoton/0 außen/aus=0, Term nur auf bloomAdd, ein main,
  KEEP-Korridor, Chroma-Mix inkl. äußerer Warmzone 200 px) → **21/21** in
  `tests/m11-look-toon-lichtbaender.test.ts`.

**Messung (1280x720, Spiel-Kamera, Mesa Intel RPL-S, 0 JS-Fehler, Draw-Calls 38/37/38):**

| Metrik | Vorher p0/p1/p2 | Nachher r5 p0/p1/p2 | A/B `?bloommask=0` p0 | Zielbild Stufe 2 |
|---|---|---|---|---|
| warm_pct | 11,9 / 9,2 / 10,1 | **8,2 / 5,7 / 6,5** | 12,0 | 3,3 |
| luma_mean | 36,2 / 34,9 / 36,1 | 36,2 / 34,9 / 36,2 | 36,1 | 33,6 |
| focal_ratio | 1,34 / 1,32 / 1,25 | 1,34 / 1,32 / 1,24 | 1,31 | 1,38 |
| value_steps | 6 / 6 / 6 | 6 / 6 / 6 | 6 | 3 |
| edge_pct | 10,3 / 9,9 / 9,5 | 10,3 / 10,0 / 9,6 | 10,4 | 2,8 |
| **Pool-Sättigung** (HSV, warme Pixel r<260 px) | 77,9 / 76,2 / 77,2 | **62,0 / 61,1 / 62,1** | 77,7 | 53,6 |
| Pool-Hue ° | 24,9 / 32,5 / 23,8 | 22,7 / 30,7 / 22,9 | 25,5 | 21,5 |
| Draw-Calls/Frame | 38 / 37 / 38 | 38 / 37 / 38 (+0) | 38 | – |

**Messformel Pool-Sättigung (reproduzierbar, Reviewer-Auflage):** mittlere HSV-Sättigung aller
Pixel mit `r > g > b` und `r−b > 40` im Kreis r < 260 px um die Bildmitte (native Auflösung,
kein Subsampling). Snippet (Python, nutzt `lookmetrics.read_png`):
```python
def pool_sat(path):
    w,h,bpp,rows = lm.read_png(path); cx,cy = w/2,h/2; ss=[]
    for y in range(int(cy-260),int(cy+260)):
        for x in range(int(cx-260),int(cx+260)):
            if (x-cx)**2+(y-cy)**2 > 260*260: continue
            o=x*bpp; R,G,B = rows[y][o],rows[y][o+1],rows[y][o+2]
            if R>G>B and R-B>40: ss.append(colorsys.rgb_to_hsv(R/255,G/255,B/255)[1]*100)
    return round(sum(ss)/len(ss),1)
```

**Ehrlich zur Kantenbreite:** die radiale 10–90-%-Breite (Median über 36 Winkel) streut
pose-zu-pose 6–20 px, weil Props/Gegner/Gras einzelne Winkelstrahlen kreuzen (auch der
Albedo-Lauf ohne Lichtterm zeigt „breite Kanten") — die Zahl ist **kein Gate**, nur Indikator.
Der AD hat im A/B (`?bloommask=0` vs. Default) bestätigt: Bloom-Schleier über dem Pool messbar
weg, **Innenkanten hart (65→49 in ≤5 px)**; der **Außenrand bleibt 10–15 px weich in beiden
Läufen** → diese Weichheit ist NICHT Bloom (Dunst/DoF/Szene) und mit `post.ts` nicht zu holen
(AD-Runde 2). Sie gehört als eigene Karte zu Dunst/Bodenrelief, nicht in diese Lane.

**Gates:** warm_pct 5,7–8,4 @1280 (Korridor 4–12 ✔) · Draw-Calls +0 · 0 JS-Fehler ·
Renderer Mesa Intel RPL-S (gültig) · 640x360 ebenfalls 0 JS-Fehler (s. K2).
**Offener Gate-Konflikt (ehrlich):** der alte Korridor 4–12 stammt aus der Vorgänger-Lane und
zählt Sättigung mit; das Zielbild selbst liegt bei warm_pct **3,3**. Bei 640x360 sinkt p1 auf
5,5 (Nachher-Lauf mit saubererem 0-Fehler-Stand: 8,2/5,5/6,6) — Pool-Fläche unverändert
(Sichtbeleg), der Rückgang ist die gewollte Farbe, nicht weniger Licht.


Belege: `~/games/.evidence/m11-look-toon-lichtbaender-rest/looktone-rest-{vorher,r1,r2,r2-640}.json`
+ PNGs, A/B-Crop `r2-ab-2x.png` (dort), Kontaktbogen `shots/abnahme/m11-look-toon-lichtbaender-rest-vergleich.png`.

---

## K2 — Vorher/Nachher-Belege 1280 + 640 (#35112)

**Shots (Spielerperspektive, `src/render3d/index.html?mock=1`, Spiel-Kamera, Seed fest):**
- 1280x720: 3 Posen je Stand (`vorher`, `r1`, `r2`) + A/B `?bloommask=0` (`maskoff`) + `?post=0` + `?dbg=albedo`.
- 640x360: 3 Posen `r2-640` (logische Ziel-Auflösung des Tablets).
- 0 JS-Fehler in allen Läufen, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` (gültig).
- Draw-Calls/Frame (60-Frame-Mittel): 37–38 in allen Ständen → **+0**.

**640x360 (Nachher r6):** warm_pct 8,3 / 5,6 / 6,6 · luma_mean 36,8 / 35,7 / 36,9 ·
focal_ratio 1,29 / 1,26 / 1,20 · value_steps 6 · edge_pct 10,5 / 10,1 / 9,7 ·
palette_pct 1,8 (LUT im Default aus, Karte #34916) · 0 JS-Fehler · Calls 38 / 37 / 38.
(Ein früherer 640-Lauf warf `ERR_CONNECTION_REFUSED` im `?post=0`-Zweig — Werkzeug-/Server-
Schluckauf, kein Shader-Fehler; Wiederholung mit 0 Fehlern, dieser Lauf ist der Beleg.)

**Kontaktbogen (Abnahme-Bild in git):** `shots/abnahme/m11-look-toon-lichtbaender-rest-vergleich.png`
Zeile 1: VORHER | NACHHER | Zielbild Stufe 2 (je 1280x720 → 640x360, Nearest);
Zeile 2: dieselben drei als 1,5x-Crop auf den Pool.

**Belege (JSON/PNG, ausserhalb von git):** `~/games/.evidence/m11-look-toon-lichtbaender-rest/`
`looktone-rest-{vorher,r1,r2,r2-640}.json`, `looktoon-rest-*.png`, `r2-ab-2x.png`.

**player-view-check (ehrlich):** gemessen ist der echte v2-Renderpfad
(`src/render3d/index.html`, Spiel-Kamera) — genau die Sicht, die nach dem M11-gate der
Default ist. Der APK-Default bleibt bis M11-gate der Phaser-v1-Pfad (v2 hinter `?r=three`);
ein APK-Beleg würde den Default umstellen (fremde Entscheidung), siehe Vorgänger-Doku K3.

---

## K1b — Reviewer-Befunde (FAIL 02:50Z) abgearbeitet

**KRITISCH — Instanzen:** `applyToonBands` setzte `vLFWorld = modelMatrix · transformed`.
In three r0.187 kommt die `instanceMatrix` aber erst INNERHALB von `<project_vertex>`
(`mvPosition = instanceMatrix * mvPosition`), `transformed` ist an der Injektionsstelle noch
mesh-lokal. Folge: `vLFWorld` war für JEDE Instanz der Mesh-Ursprung — die Bänder erreichten die
Props nicht, und nahe am Ursprung hätten alle Instanzen eines Typs gleichzeitig geleuchtet.
Fix in `materials.ts`: eigener `#ifdef USE_INSTANCING`-Zweig (`lfWorld4 = instanceMatrix * lfWorld4`)
vor `modelMatrix`; Test pinnt beide Zeilen + den Guard.

**SOLLTE — Boden-Patch ungetestet:** `patchTerrainBands` ist jetzt eine reine, exportierte
Funktion `patchTerrainBandsSource(src)`; der Test `Patch des WorldField-TERRAIN_FRAG` pinnt
alle vier Anker, die Ersetzungen (Band-Stufen 0.05/0.20/0.42, Gain 1,95, Tint 1,25, Mond-Rampe
0,32+0,68·lfMoonB), das Fehlen des alten `mix(1.0, LANTERN_MULT, …)` und `null` bei fehlendem
Anker — eine worldfield-Drift schaltet den Boden-Pool damit LAUT (Test rot) statt still ab.
Zusätzlich prüft die Laufzeit-Verifikation jetzt den Gain-Ersatz (vorher: nur „Anker weg").

**SOLLTE — Sättigungszahl nicht nachrechenbar:** Messformel + Snippet stehen oben; die Zahlen
in der Tabelle sind damit exakt reproduziert (Reviewer-Gegenrechnung stimmt auf 0,1 pp).

**NITs:** Radius-Kommentare auf 5,4 m korrigiert (waren 5,6), `BAND_EDGE_KEEP`/`POOL_CHROMA_DESAT`
exakt gepinnt (nicht nur Korridor), GLSL-Duplikat `lfBand3` auf die TS-Stufen gepinnt.
A/B-Beleg heißt jetzt `r6-ab-maskoff-default-2x.png` (die frühere Doku-Referenz zeigte ins Leere).
Der Schalter `?bloommask=0` schaltet bewusst auch die Pool-Farbe ab (gleiche Maske = A/B bitgleich);
der Name bleibt aus Kompatibilität. Das Board führt diese Lane-Karten als #35110–#35113; der
Merge-Job muss das main-Board behalten und die Karten per `board_add` ergänzen.

**Grenze nach dem Fix (gemessen):** die Sättigung liegt mit 62,0/61,1/62,1 noch 8,4 pp über dem
Zielbild (53,6). Weiter entsättigen würde das vorbestehende `warm_pct`-Gate (4–12) reißen — das
Zielbild selbst liegt bei 3,3, der Korridor ist also nicht mit dem Zielbild vereinbar. Entscheidung
darüber gehört zum AD-Urteil (K3), nicht in einen vierten Still-Tuning-Lauf.

---

## K1c — AD-R3-Hebel: Pool-Helligkeit (TOON_POOL_GAIN 1,95 → 2,45)

Der AD hat in Runde 3 (3,5/5) genau EINEN nächsten Hebel benannt: `materials.ts`
`TOON_POOL_GAIN` **1,95 → 2,45** — der Poolkern lag 8–14 Luma unter dem Zielbild. Der Wert
ist EINMAL gesetzt und einmal gemessen (kein Suchlauf); Test-Pin in
`tests/m11-look-toon-lichtbaender.test.ts` (`TOON_POOL_GAIN === 2.45`, `patchTerrainBandsSource`
pinnt `mix(1.0, 2.45, …)`).

**Messung (Annulli um die Bildmitte, p0, 1280x720):**

| Zone | r6 | **r7** | Zielbild |
|---|---|---|---|
| Kern (r<80 px) | 68,2 | **78,7** (p1 70,0 / p2 80,2) | 60,4 |
| Mitte (80–140) | 55,6 | **63,8** (58,8 / 66,0) | 45,2 |
| Ring 3 (140–200) | 43,6 | 48,8 | 42,6 |
| außen (200–260) | 38,9 | 41,6 | 41,2 |

Die AD-Prognose („Kern 64–74 → 73–77, Ziel 78") ist damit **erfüllt**
(Achtung Messmethode: die Zielbild-Spalte ist mit DEMSELBEN Annulus-Verfahren gemessen und
liegt deshalb bei 60,4; der AD misst am sauberen Azimut-Profil und nennt für das Zielbild
78/59/41/32 — beide Sätze sind konsistent, nur unterschiedliche Mittelung); `focal_ratio` steigt
1,34 → 1,47 (Ziel 1,38), Sättigung bleibt 61,1/59,2/61,3 %, Draw-Calls +0, 0 JS-Fehler.

**Ehrlicher Konflikt (an den AD zurückgegeben):** `warm_pct` steigt durch den Gain auf
**10,5 / 8,3 / 8,1** — der vom AD in Runde 3 neu vorgeschlagene Korridor 3–6 wäre damit
wieder verletzt, weil der Gain genau die warme Fläche vergrößert. Der alte Korridor 4–12
ist erfüllt. Das Zielbild selbst hat warm_pct 3,3 bei einem KLEINEREN, aber helleren Pool:
„heller" und „weniger warme Fläche" sind gegenläufig (Gain vs. Radius). Entscheidung liegt
beim AD (K3); ohne sie kein vierter Still-Tuning-Lauf.

**Props-Bänder (Reviewer/AD-Auflage) — Stand ehrlich:** der Instancing-Fix ist im Code und
durch zwei Test-Pins belegt; ein benannter Prop-Crop als SICHT-Beleg fehlt, weil in dieser
Mock-Pose innerhalb der 5,4 m nur Boden/Gras liegt und die sichtbaren MeshToon-Props
(Holzbank, Amphore, Planke) außerhalb des Radius stehen. Das ist ein offener Beleg-Punkt
(für die Abnahme nicht blockierend, weil der AD-Hebel die Boden-Helligkeit ist).

---

## K3 — AD-Abnahme (#35113) — **PASS, 4/5**

**Skill scene-review-vs-target, Zielbild `~/games/.lookdev/shots/lookdev-stage2.png`:**

| Runde | Note | Kernaussage |
|---|---|---|
| R1 (Vorgänger-Lane) | 3/5 | Ringe da, aber Airbrush-Scheibe |
| R2 (Vorgänger-Lane) | 3,5/5 | Isophoten gebrochen; offen: harte Kanten + Farbe |
| R3 (diese Lane, r6) | 3,5/5 | Farbe sitzt (61,7 % vs. 53,6 %), Boden-Bänder hart; Poolkern 8–14 Luma zu dunkel → Hebel Gain |
| **R4 (diese Lane, r7)** | **4/5 PASS** | drei harte Stufen (Azimut 120°: 95/70/50/26), Held als Silhouette im hellen Kern, Laterne 242 ohne Ausbrennen, `focal_ratio` 1,47 |

**Gate-Urteile (AD, final):** (i) 3 gebrochene Bänder mit harten Stufenkanten **PASS**;
(ii) Held/Laterne hellster Fokus **PASS**; (iii) Pool liest Laterne statt Feuer **PASS**
(Per-Luma-Sättigung 40,9/56,1/62,0 vs. Ziel 44,5/55,4/56,9 — untere Bänder schon unter dem Ziel);
(iv) HD-2D-Pixel-Look **PASS mit Auflage** (Außenkanten 10–15 px weich → eigene Karte).

**AD-Entscheidungen (final, übernommen):**
1. Der in R3 vorgeschlagene `warm_pct`-Korridor 3–6 ist **verworfen**; es bleibt **4–12**
   (r7: 10,5/8,3/8,1 ✔). Kein weiteres Entsättigen, kein weiterer Tuning-Lauf.
2. Props-Bänder: Sichtbeleg in dieser Pose nicht führbar (kein Prop im 5,4-m-Radius) —
   Instancing-Fix gilt als Code + 2 Test-Pins; Sichtbeleg als eigene Evidenz-Karte.
3. `TOON_POOL_GAIN = 2,45` ist der Stand der Abnahme (Test-Pin).

**Offene Punkte → eigene Karten (nicht diese Lane):**
- Außenkanten-Weichheit 10–15 px: `?bloommask=0` und Default sind gleich weich ⇒ nicht Bloom,
  sondern Dunst/DoF/Szene → Karte „Dunst/DoF-Außenkante".
- Props-Band-Sichtbeleg (Pose mit Bank/Amphore im Radius, 1 Crop mit zwei Stufen) → Evidenz-Karte
  `m11-look-toon-lichtbaender-rest-props-beleg`.
- Branch liegt 60+ Commits hinter main: Merge-Job rebased; Board-Karten #35110–#35113 per
  `board_add` ergänzen, main-Board behalten.

**Player-view-check:** gemessen ist der echte v2-Renderpfad (Spiel-Kamera); APK-Default bleibt
bis M11-gate Phaser-v1 (v2 hinter `?r=three`) — unverändert gegenüber der Vorgänger-Doku.

---

## Versuch 2 — Abschluss-Abgleich (02.12. 03:30Z, ohne neues Tuning)

Der Runner hat die Lane nach `.lane-done` erneut aufgenommen, weil der Branch drei
Board-/Doku-Commits hinter dem Merge-Tip hatte. Abgleich gegen main (`9ebf7c51a`):

- **Merge belegt:** `72dd85bd7` (fast-path) enthält die K-Arbeit; `32d58dd00` (K3 + `.lane-done`)
  ist ancestor von main, Kontroll-Shots `9ebf7c51a`.
- **In main nachgeprüft:** `src/render3d/post.ts` hat `BAND_EDGE_KEEP = 0.20`,
  `POOL_CHROMA_DESAT = 0.35`, `POOL_CHROMA_R = 260/720`; Test
  `tests/m11-look-toon-lichtbaender.test.ts` vorhanden; AD-PASS 4/5 steht in dieser Doku (Z. 217).
- **Gates am Lane-Tip neu:** `npx tsc --noEmit` rc=0, `npx vitest run tests/m11-look-toon-lichtbaender.test.ts`
  23/23 grün. Produktdateien (`post.ts`, `lights.ts`, `materials.ts`, Test) sind **bitgleich zu main**
  (`git diff main HEAD -- …` leer) — dieser Lauf ändert keine Optik.
- **Board main:** #35320–#35322 sind `done`; #35323 (K3, umnummeriert aus #35113) stand nach dem
  Merge noch auf `todo`. Das Board-Plugin verlangt zum Schließen einen Commit mit exakt `#35323`
  auf main — dieser Doku-Commit ist er; nach dem Merge kann #35323 → `done`.
- **Folgekarten auf main nachgezogen:** #35364 (Pool-Außenkante 10–15 px, lane #35114) und
  #35365 (Props-Band-Sichtbeleg, lane #35115), beide `backlog` / env-artist. Nötig, weil beim Merge
  das main-Board behalten wird und die Lane-Karten sonst verloren wären.
- **Offen (bewusst nicht in dieser Lane):** #35364 und #35365 sind eigene Folge-Aufträge; der
  äußere Kantenhebel ist laut AD Dunst/DoF (nicht Bloom) und braucht ein eigenes A/B + AD ≥ 4/5.
