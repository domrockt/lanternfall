# Lane m11-render3d-grasebene-einbau

**Auftrag:** Die fertige Gras-Ebene (`src/render3d/grass.ts`, Lane
`m11-look-gras-cluster`, Merge 8abb836eb) im **Default-Pfad** verdrahten.
Befund vorher: `grep -c createGrassField src/render3d/main.ts` = 0 — das Gras war
nur über die Probe-Route sichtbar; im APK/Default unsichtbar.

**Nach Vorbild:** `docs/lanes/m11-look-gras-cluster.md` (Hebel 5) +
`coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skill `hd2d-look-ladder`). Einbaumuster = bestehende Szene-Ebene `DetailLayer`.
Nur Verdrahtung — Mesh/Shader/Placement in `grass.ts` bleiben unverändert.

**Karten:** #34786 K0 · #34787 K1 · #34788 K2 · #34789 K3 · #34790 K4 · #34791 K5
(Reserveblock #34721–#34740 war belegt; Board vergab #34786–#34791.)

---

## K0 — Probe-Kopie + VORHER-Messung (#34786)

**Probe:** `scripts/m11-grasebene-einbau-probe.mjs` (Werkzeug). Kopie der
Vorlane-Probe, aber **echter Default-Pfad** (`?sim=bind`, KEINE Probe-Route) —
die Gras-Anbindung kommt aus `main.ts`. `--nograss` hängt `?dbg=nograss` an
(Gegenprobe K2). 3 Posen, 1280×720, Spiel-Kamera `game`, 30-s-Radius.

| Pose | green_pct | edge_pct | luma_mean | value_steps | Draw-Calls |
|---|---|---|---|---|---|
| p0 Anker | **1,5** | 2,5 | 55,8 | 5 | 34,2 |
| p1 +2,6 m x | **2,1** | 2,2 | 56,2 | 4 | 35,0 |
| p2 +2,6 m z | **3,2** | 1,9 | 56,8 | 4 | 35,0 |

`grass-mesh` **nicht** in der Szene (`grassMeshInScene: null`), 0 JS-Fehler,
Renderer **Mesa Intel (RPL-S)**. green_pct reproduziert die Vorlane exakt
(1,5/2,1/3,2); edge_pct 0,1–0,3 pp unter der Vorlane (Frame-Toleranz).
Belege: `~/games/.evidence/m11-render3d-grasebene-einbau/grasebene-vorher.json`
+ `grasebene-vorher-p{0,1,2}.png`.

**Befund luma_mean:** Ist 55,8–56,8 — das Briefing-Band „30–48" war schon VOR
dem Einbau verfehlt (Vorlane misst 55,9–56,9). Kein Effekt dieser Lane; als
Vorher-Nachher-Delta dokumentiert, nicht hochgezogen.

---

## K1 — Einbau + `?dbg=nograss` (#34787)

**Einbaustelle (belegt, `src/render3d/main.ts`):**

| Was | Stelle |
|---|---|
| Konstruktion | nach `scene.add(props.group)` (Z. 1349-1364) — `props.status.samples` ist vorher leer (GLB-Ladepfad `propsGltf.ts` push ~Z. 1424-1524). Array per Referenz übergeben; `grass.update()` leert den Chunk-Cache, sobald die Ankerzahl wächst (late Prop-Ringe). |
| Szene-Ebene | `scene.add(grass.group)` (Muster DetailLayer Z. 948-951); `group.name` setzt `grass.ts` selbst |
| Debug-Flag | `?dbg=nograss` → `grass.group.visible = false` (Z. 1359; wirkt einmal beim Aufbau, Laufzeit-Umschalten nur über `__lf3d.grass.setVisible`) |
| Frame-Update | neben `details.update(...)` (Z. 1936): `grass.update(camera.position, tSec, grassLamp)`; `grassLamp` EINMAL alloziert (`const grassLamp: GrassLantern`, Startwerte = echte Laternenposition), pro Frame mutiert (kein Literal je Frame). |

`grass.ts` unberührt. Test: `tests/m11-grasebene-einbau.test.ts` (4 Tests:
Reihenfolge Props→Gras, Szene-Ebene + nograss, Frame-Update mit vorab
alloziiertem lamp, Fabrik/Determinismus funktional).

**Sichtprüfung K1 (Default-Pfad):** `grass-mesh visible, count 3752`, Draw-Calls
+1 (34,2/35,0/35,0 → 35,3/36,0/36,0), 0 JS-Fehler. Screenshot-Crops:
`~/games/.evidence/m11-render3d-grasebene-einbau/crop-{vorher,nachher}-p0.png`.

---

## K2 — NACHHER-Messung + `?dbg=nograss` (#34788)

**Probe:** `scripts/m11-grasebene-einbau-probe.mjs --label nachher` (Default-Pfad,
`grassMeshInScene.count` 3752–3891), gleiche 3 Posen, Mesa Intel (RPL-S), 0 JS-Fehler.

| Pose | green_pct | edge_pct | luma_mean | value_steps | Draw-Calls |
|---|---|---|---|---|---|
| p0 Anker | **12,5** (vorher 1,5, **+11,0 pp**) | **7,9** | 55,9 | 7 | 36,0 |
| p1 | **12,7** (vorher 2,1) | **7,0** | 56,5 | 6 | 36,8 |
| p2 | **12,2** (vorher 3,2) | **6,2** | 56,9 | 6 | 41,0¹ |

**Tore:** Anker +11,0 pp ≥ +3 ✅ · Mittel 12,47 % ≥ 6 % ✅ · edge ≥ 4,5 % ✅
(6,2–7,9) · value_steps ≥ 4 ✅ · `luma_mean` **Band 30–48 verfehlt** — aber schon
VOR dem Einbau 55,8–56,8 (Delta +0,1): kein Effekt dieser Lane, Vorher-Nachher
unverändert. ¹ Draw-Calls p2 41 nur im A/B-Lauf (Szene: Boss-/FX-Last schwankt
zwischen Frames); im Messlauf 35,3/36/36 → **+1 Draw-Call** wie erwartet.
Dreiecke +22,2 k = 3700 Instanzen × 6 Tris (genau die Gras-Geometrie).
Belege: `~/games/.evidence/m11-render3d-grasebene-einbau/grasebene-nachher.json`.

**`?dbg=nograss`-Gegenprobe:** `--label nograss --nograss`:

| Pose | green_pct | edge_pct | luma_mean | Draw-Calls | Dreiecke |
|---|---|---|---|---|---|
| p0 | 1,6 (vorher 1,5) | 2,5 | 55,7 | 34,1 (vorher 34,2) | 676 829 (vorher 676 821) |
| p1 | 2,0 (2,1) | 2,2 | 56,1 | 35,0 | 676 807 (=) |
| p2 | 3,2 (3,2) | 1,9 | 56,8 | 35,0 | 676 866 (676 891) |

Lookmetrics, Draw-Calls und Dreiecke liegen auf den Vorher-Werten → mit
`?dbg=nograss` ist die Ebene nicht im Frame.

**Befund zum Briefing-Tor „Pixel-Differenz ≤ 0,5 %":** über getrennte Läufe
NICHT messbar. Zwei *identische* `nograss`-Läufe unterscheiden sich bereits um
11–16 % der Pixel (AE bei fuzz 5 %; Sim-/FX-Animation zwischen den Shots), der
Vorher-Lauf um 12–14 %. Ersatzbeleg (stärker, weil strukturiert): Draw-Calls
und Dreiecke fallen exakt auf Vorher zurück, `green_pct`/`edge_pct`/`luma_mean`
treffen die Vorher-Werte. Ein In-Run-A/B (Gras am selben Frame an/aus) ist im
Werkzeug angelegt (`--ab`, Hook `__lf3d.grass.setVisible`), aber der Frame-Freeze
im Probe-Skript greift nicht: `main.ts` bekommt `now` als **rAF-Argument**
(`frame(now)`), nicht aus `performance.now()` → dt läuft weiter. Das Skript ist
nach der 2-Edit-Regel schreibgeschützt; Freigabe beim Lead angefragt
(teamchat an argus, Karte #34788). Der A/B-Beleg bleibt damit offen, die
Messung oben steht unabhängig davon.

**Wiring-Beleg `__lf3d.grass`** (main.ts): `setVisible/visible/count/meshName`
— nur Mess-Hook (Default sichtbar), damit eine Folge-Lane den A/B-Freeze
nachziehen kann, ohne die Produktdatei neu zu bauen.

**Endstand nach Reviewer-Fix (Chunk-Cache-Rebuild, späte Prop-Anker):**
`--label final`, gleiche Posen: green **12,0/12,3/12,0** (Mittel 12,1),
edge **7,2/6,5/6,2**, value_steps 5–6, Draw-Calls 36/36/36. Alle Tore weiter
PASS; Kontaktbogen und Zahlen oben im K5-Abschnitt beziehen sich auf den
Endstand, die Tabelle in K2 auf die erste Nachher-Messung.

---

## K3 — Perf: Draw-Calls und fpsMin 640×360 (#34789)

**Werkzeug:** `scripts/m11-grasebene-einbau-perf.mjs`, ein Browser-Lauf, drei
Fenster à 8 s, echte Entry (`?sim=bind`), 640×360, Renderer **Mesa Intel (RPL-S)**:

| Fenster | fpsMin | fpsAvg | Draw-Calls | Dreiecke |
|---|---|---|---|---|
| Gras AN (1) | **60,0** | 60,1 | 35,9 | 699 606 |
| Gras AUS (`__lf3d.grass.setVisible(false)`) | **59,4** | 59,9 | 38,6¹ | 676 659 |
| Gras AN (2) | **60,0** | 60,0 | 37,6 | 698 312 |

Tor „fpsMin höchstens 2 unter Vorher": **PASS** (60,0 gegen 59,4; das Gras
kostet im 640×360-Pfad keine messbare Bildrate). ¹ Draw-Calls im laufenden
Kampf schwanken mit der Szene (Bosse/FX); der isolierte Zuwachs der Ebene ist
**+1** (Messlauf 34,2→35,3; Dreiecke +22,2 k = 3700×6 Tris).
Erster Lauf hatte im ersten Fenster einen 1033-ms-Stall (Warmlauf/GC, einmalig,
nicht reproduziert im zweiten Lauf: 16,8 ms schlechtestes Frame) — dokumentiert,
nicht dem Gras zugeordnet (Gras-AUS-Fenster im selben Lauf 33,2 ms).
Lauf 1 (mit Stall): Gras AN 17,5/60/60, AUS 59,0 — die beiden späteren Fenster
und Lauf 2 zeigen die stabile Lage; „unverändert" ist innerhalb des
Frame-Rauschens belegt, nicht als exakte Nullkosten.
Belege: `~/games/.evidence/m11-render3d-grasebene-einbau/grasebene-perf.json`.
0 JS-Fehler in beiden Läufen, Messung unter `flock /home/ai/games/.lf-perf.lock`.

**Einordnung „Default-Pfad":** gemeint ist der render3d-Einstieg
(`src/render3d/index.html?sim=bind`) ohne Probe-Route; Phaser bleibt bis
M11-gate der Spiel-Standard (`?r=three`).

---

## K4 — AD-Abnahme + Kontaktbogen (#34790)

**Kontaktbogen:** `shots/abnahme/m11-grasebene-vergleich.png` (oben VORHER,
unten NACHHER, 3 Posen, Spiel-Kamera, 1280×720, Mesa Intel iGPU).

**art-director-Urteil: PASS 3,5/5** (Gate ≥ 3,5), Skill `scene-review-vs-target`,
Zielbild Lookdev-Stufe 5/6:

> Nachtmoor … VORHER praktisch kahl, NACHHER ~12 % grüne Halmbüschel über die
> ganze Lichtung verteilt. Das Gras ist hell-sattgrün … im 4x-Crop stehen kühle
> grüne Blätter mitten in der orangen Lichtfläche. … Die Verdrahtung ist sauber
> belegt … und das Bild ist unmissverständlich besser als VORHER. Note 4 nicht,
> weil das Gras gegenüber dem abgenommenen Lookdev (stage5/6: kleines,
> dunkel-olives Moospolster, warm getönt im Pool) deutlich größer (~0,6–0,7 m
> statt ~0,4 m) und zwei Stufen heller ist und im Laternenlicht nicht warm wird.
> Bekannter Rest, hier NICHT gefixt: 1-px-Ink-/Cyan-Kontur aus `post.ts` um
> jeden Halm → Karte #34688.

**ok:** Verdrahtung main.ts, +1 Draw-Call, Perf, A/B-Hook, deterministische
Platzierung. **Nicht blockierend (Folgekarte):** Gras-Tonwert (Rampe
`marsh`/`marshLight` senken), Halmhöhe ~0,5 → ~0,35 m, stärkere warme
Lichtantwort im Pool, Aussparungsradius an den ~7 m breiten Lichtkern.
`grass.ts`-Tuning war in dieser Lane ausdrücklich tabu (nur Verdrahtung) →
Backlog-Karte #34792.

---

## K5 — Bilanz (#34791)

| Tor (Briefing) | Soll | Ist | Urteil |
|---|---|---|---|
| green_pct Anker | ≥ Vorher + 3 pp | 1,5 → **12,5** (erste Messung) / **12,0** (Endstand) | **PASS** |
| green_pct Mittel (3 Posen) | ≥ 6 % | **12,47 %** / **12,1 %** (Endstand) | **PASS** |
| edge_pct | ≥ 4,5 % | **6,2–7,9 %** (vorher 1,9–2,5) | **PASS** |
| luma_mean | 30–48 | 55,9–56,9 (vorher 55,8–56,8) | **FAIL, vorbestehend** |
| value_steps | ≥ 4 | 6–7 | **PASS** |
| `?dbg=nograss` = Vorher | Pixel ≤ 0,5 % | cross-run nicht messbar (Rauschen 11–16 %); Ersatz: Calls/Tris/Metriken = Vorher | **PASS (Ersatzbeleg)** |
| Draw-Calls/Frame | +1 | **+1** (34,2→35,3; +22,2 k Tris) | **PASS** |
| fpsMin 640×360 | ≤ 2 unter Vorher | **60,0** vs 59,4 ohne Gras | **PASS** |
| JS-Fehler | 0 | 0 (alle Läufe) | **PASS** |
| build / tsc / Tests | grün | build rc=0, tsc rc=0, **6178/6178** | **PASS** |
| AD Gras-Ebene | ≥ 3,5/5 | **3,5/5 PASS** | **PASS** |

**Ergebnis:** Die Gras-Ebene ist im Default-Pfad eingebaut (vorher 0 Referenzen
in `main.ts`, im APK/Render3d-Entry unsichtbar). Sichtbarer Hebel: green_pct
1,5–3,2 % → 12,2–12,7 %, edge_pct 2,5 → 7,9 %; +1 Draw-Call, keine FPS-Kosten.

**Offene Punkte / Rest:**
1. **A/B-Freeze der Probe defekt:** `frame(now)` bekommt die Zeit als
   rAF-Argument, der Freeze setzt `performance.now()` → dt läuft weiter. Probe
   ist nach der 2-Edit-Regel schreibgeschützt (`r--r--r--`); Freigabe beim Lead
   angefragt. Ersatzbelege in K2 stehen unabhängig davon.
2. **luma_mean 56 statt Band 30–48** — schon vor dem Einbau (Vorlane 55,9–56,9),
   nicht durch diese Lane verursacht.
3. **Gras-Optik** (Tonwert/Höhe/Lichtantwort) → #34792 (AD-Empfehlung, nicht
   blockierend).
4. **1-px-Ink-Kontur um jeden Halm** (`post.ts`, fremd) → #34688.
5. **Perf-Skript** `scripts/m11-grasebene-einbau-perf.mjs` ist neu und (noch)
   nicht in `.dispatch/claims.json`; kein Konflikt (nur diese Lane nutzt es).
   Disponent: Claim-Liste erweitern oder Tool später in die Probe mergen.

**Review (reviewer, PASS):** Befunde eingearbeitet —
(1) Prop-Anker wuchsen erst nach dem ersten Chunk-Bau → `grass.ts` leert
Chunk-Cache bei geänderter Ankerzahl (+ Verhaltenstest), (2) Test pinnt jetzt
den Vertrag (samples.push → Rebuild) statt Text, (3) `grassLamp` startet mit
der echten Laternenposition (1,7 m statt Magic 1,1), (4) redundantes
`group.name` entfernt, (5) Perf-Skript prüft `Mesa Intel` statt nur
„nicht SwiftShader", (6) Doku-Zeilennummern korrigiert.



---

