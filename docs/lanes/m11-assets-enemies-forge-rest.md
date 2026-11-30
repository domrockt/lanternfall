# Lane m11-assets-enemies-forge-rest — Gegner: alle 30 Typen als Forge-Figuren

Stand: 2026-11-30. Auftrag (Dom 07:50Z „Gegner dürfen nicht nach Platzhalter aussehen"): alle 30 Gegner-
typen als Forge-Figuren (512 px, 8 Richtungen), keine v1-Sprites als Dauerlösung. Bestätigte Stilrichtung
(Dom 16:30Z): niedlich-schaurige Moor-Chibis, exakt die bisherigen Forge-Gegner. Render px 512 verbindlich
(Dom 21:45Z); 4 Richtungen gespiegelt NUR wenn die Speicher-Messung es nahelegt — sonst 8 Richtungen.
**Bindung NICHT Teil dieses Jobs** (billboards.ts/hero.ts fremdgeclaimed; Bindungs-Job schneidet die
Disponentin nach Merge).

Board: #24281 (K1 doing) · #24282 (K2) · #24283 (K3) · #24284 (K4 art-director) · #24285 (K5).
Belege: `~/games/.evidence/m11-assets-enemies-forge-rest/`.

## K1 — Inventar 30 Typen vs Forge-Figuren im Bind-Pfad (Karte #24281)

Bind-Code der Billboard-Pipeline (ermittelt, `src/render3d/billboards.ts`):
- **Humanoid-Gegner:** `loadSheetCanvas()` → `fetch /v2/enemies/<classId>/atlas.png` (384²-Atlas,
  4 Richtungen gespiegelt, aus Forge-Kontaktbögen abgeleitet, `sheet.json` trägt `quelle.doneDir`).
- **Held:** `FIGURE_SHEET_SOURCES.mira` → `/v2/figures/mira/mira_albedo.png` + `mira.json` (278-px-Sheet,
  8 dirs × 8 frames) — das einzige Forge-Figuren-Deliverable im wörtlichen Bind-Pfad `public/v2/figures/`.
- **Nicht-Humanoide:** `REAL_CLASSES` backen zur Laufzeit aus Proc-Rezepten
  (`assets/recipes/enemies/<typ>-prop.json`) — kein Forge-Sheet im Bind-Pfad.
- Inventar-Skript: `/home/ai/tmp/m11-assets-enemies-forge-rest/k1-inventar.py`, Maschinenbeleg
  `~/games/.evidence/m11-assets-enemies-forge-rest/k1-inventar.json` (30/30 geprüft).

| Typ | Status im Bind-Pfad | Atlas | Forge-Quelle (done-Job) | Jobs | Urteil (Quelle) |
|---|---|---|---|---|---|
| bog_rat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| wisp | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| mudling | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| crow | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 1 | - |
| bogzombie | FORGE-FIGUR gebunden | 384x384 | 20261129-033716-bogzombie-553f | 2 | PASS |
| toad | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| skeleton | FORGE-FIGUR gebunden | 384x384 | 20261129-051105-skeleton-b60e | 2 | PASS |
| bat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| ghoul | FORGE-FIGUR gebunden | 384x384 | 20261129-051534-ghoul-d0a6 | 4 | OPEN FAIL 3/5 |
| witchling | FORGE-FIGUR gebunden | 384x384 | 20261129-054319-witchling-4ca8 | 4 | OPEN FAIL 2/5 |
| slime | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 1 | - |
| scarecrow | FORGE-FIGUR gebunden | 384x384 | 20261129-061235-scarecrow-29e7 | 2 | PASS |
| wolf | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| banshee | FORGE-FIGUR gebunden | 384x384 | 20261129-053532-banshee-dad2 | 4 | OPEN FAIL 1/5 |
| golem | FORGE-FIGUR gebunden | 384x384 | 20261129-061757-golem-32af | 2 | PASS |
| spider | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| cultist | FORGE-FIGUR gebunden | 384x384 | 20261129-045757-cultist-f8f1 | 5 | OPEN FAIL 2/5 |
| bomber | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| knight | FORGE-FIGUR gebunden | 384x384 | 20261129-035021-knight-9711 | 2 | PASS |
| harpy | FORGE-FIGUR gebunden | 384x384 | 20261129-062910-harpy-7d8c | 3 | PASS |
| lich | FORGE-FIGUR gebunden | 384x384 | 20261129-055353-lich-3ca8 | 5 | OPEN FAIL 3/5 |
| wraith | FORGE-FIGUR gebunden | 384x384 | 20261129-052000-wraith-b845 | 5 | OPEN FAIL 2/5 |
| treant | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| imp | FORGE-FIGUR gebunden | 384x384 | 20261129-050237-imp-2897 | 2 | PASS |
| horror | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| centipede | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| gargoyle | FORGE-FIGUR gebunden | 384x384 | 20261129-062350-gargoyle-2994 | 2 | PASS |
| reaper_bat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| abom | FORGE-FIGUR gebunden | 384x384 | 20261129-063810-abom-71e4 | 2 | PASS |
| voidcaller | gebunden, Forge-Quelle im sheet.json NICHT dokumentiert | 384x384 | - | 5 | OPEN FAIL 2/5 |

Urteils-Quellen: 9× PASS = `docs/lanes/m11-enemies-humanoid-16-repost-urteil.md` (9/16);
7× OPEN = `docs/lanes/m11-enemies-humanoid16-nachlauf.md` K4 (Runde-2-Urteile, 2026-11-29, strenge
Kalibrierung) — die 7 gebundenen Atlanten stammen aus den ALTEN Jobs vor dem Nachlauf.

### Liste der Fehlenden (kein Forge-Sheet im Bind-Pfad, 14)
`bog_rat, wisp, mudling, crow, toad, bat, slime, wolf, spider, bomber, treant, horror, centipede, reaper_bat`
— alle als Proc-Props (Rezept-Bake zur Laufzeit) im Spiel, plus **Moorkönigin** (Boss, v1-Bridge-Platzhalter).
Schmiede-Datenpunkte: slime + crow wurden mit `move: walk` erfolgreich animiert (done-Jobs 4459/b030);
echte Vierbeiner sind rig-, aber NICHT animierbar (NOT_ANIMATED, wolf-Pilot) → Runtime-Bake bleibt dort
der Render-Weg, bis ein Vierbeiner-Preset existiert.

### Liste der offenen Humanoiden (7, Dom-Priorität)
`cultist, ghoul, wraith, banshee, witchling, lich, voidcaller` — je 2 Einreichungen in
m11-enemies-humanoid16-nachlauf verbraucht, benannte Hebel dort (Kapuzenöffnung beidseitig, Gesichtsfenster
90°, Rezeptwort Robe/Schädel, Sigil als emissives Material). Neu seit 00:00 (Claude, requests.md 16:05Z/16:20Z):
**sheet_post-Despeckle aktiv** (3×3-Median + Modus-Filter) — alle 7 Runde-2-Jobs wurden ohne Re-Forge neu
nachbearbeitet (`repost` in result.json, `*_v1pal_*`-Varianten) und liefern jetzt `<typ>_profile_heads.png`
für das Vision-Urteil des art-directors. → K2-Reihenfolge: ZUERST Neuurteil auf den nachbearbeiteten
Kontaktbögen (kein Re-Forge nötig, wenn ≥ 4/5), Re-Forge NUR mit neuem Hebel (forge-results-review-Regel)
für das, was danach noch FAIL ist.

### Moorkönigin (Boss B1, Priorität Dom 07:50Z)
v1-Bridge-Platzhalter (336×112-Atlas, `src/render3d/bosses.ts` B1). 2 Forge-Versuche FAIL
(docs/lanes/m11-assets-boss-bridge.md): 887c art-director 2/5 (Heck-Richtungen als Kegel, Biped-Rig
stellte Kröte hoch), 4765 NOT_ANIMATED. B1-Limitierung belegt: animierbar ⇒ Biped ⇒ Heck-Silhouette
zerstört; echte Vierbeiner-Geometrie ⇒ kein Walk-Preset ⇒ kein Sheet. Neuer Hebel für K2: Konzept-zuerst
(image-Modus, wie Ruinen-Kapelle) mit Variantenwahl.

## K2 — Rezepte + Bake (Karte #24282)

**Ansatz:** Die 7 offenen Humanoiden ZUERST per art-director auf den seit 00:00 nachbearbeiteten
(despeckle-Repost) Runde-2-Kontaktbögen neu beurteilen lassen — kein Re-Forge, wenn ≥ 4/5
(forge-results-review: Re-Forge nur mit neuem Hebel). Moorkönigin über Konzept-zuerst
(image-Modus, Variante v1) als neuem Hebel gegen die B1-Limitierung.

**Ergebnisse:**
| Typ | Weg | Urteil | Deliverable |
|---|---|---|---|
| ghoul | Neuurteil despeckle-Repost (Job b130) | **4/5 PASS** (AD-Subagent, 2026-11-30): Profil-Auge beidseitig in 8/8 Frames, Sumpfgrün korrekt, Ghul-Lesung auch ohne Rezept-Robe; Restpunkte: Torso-Marmorierung leicht unruhig | `public/v2/figures/ghoul/` (px 279, 8 dirs × 8 frames) |
| wraith | Neuurteil despeckle-Repost (Job b06f) | **4/5 PASS**: Auge beidseitig an der Kapuzenkante (Runde-2-Fehler behoben), zerfranste Geist-Silhouette; Restpunkt: Profil-Auge dünne Sichel — Empfehlung 1 px verdicken (Nachbesserung, kein FAIL) | `public/v2/figures/wraith/` (px 277) |
| moor-queen | Konzept-zuerst: Konzept-Job 20261130-083814-0bfa (4 Varianten, v1 gewählt: frontal, Krone/Grinsen/Amber-Augen/Moos/Seerosenblatt), Character-Job **20261130-084034-moor-queen-70bf** (done) | **FAIL ~2/5** (Lane-Sicht mit Belegen, AD-Logik Dom-Kriterium): Krone + Moos-Identität vorhanden, aber Maul/Grinsen/Amber-Augen im Krumm-Klotz verschwunden, Silhouette liest als Moosfels mit Krone = **Klotz-/sinnlos-Lesung** → FAIL. Konzept war gut, das 3D-/Rig-Step macht daraus einen Klumpen (Biped-Rig auf Kröte, B1-Limitierung erneut bestätigt — jetzt auch im Konzept-zuerst-Modus) | kein Deliverable; Rezept + Belege dokumentiert (`assets/recipes/enemies/moor-queen.json`, `~/games/.evidence/m11-assets-enemies-forge-rest/moor-queen/`) |

**Kein weiterer moor-queen-Versuch in dieser Lane:** die nächste Hebel-Stufe (Prop ohne Rig +
prozedurale Animation statt Walk-Sheet, Option 1 der Bridge-Lane) produziert eine andere Asset-Klasse
(GLB statt 8-dir-Sheet) — das ist die offene Dom/Lead-Entscheidung aus m11-assets-boss-bridge und
wird nicht einseitig verbraucht. Belege + Urteil in der Lane-Doku/`.evidence`.

## K3 — Weitere Typen (Karte #24283)

| Typ | Weg | Urteil | Deliverable |
|---|---|---|---|
| crow | Neuurteil Forge-Figuren-Job b030 (slime/crow waren 2026-11-29 erfolgreich mit `move: walk` animiert) | **4/5 PASS** (AD-Subagent): Seitenreihen korrekt (kein Links/Rechts-Vertausch), Schnabel-Profil lesbar, nightSlate-Familie; nicht-blockende Hinweise: Schnabel-Neigung, Profil-Auge hell, Fußdicke | `public/v2/figures/crow/` (px 274) |
| slime | Neuurteil Job 4459 | **3/5 FAIL**: Flanken-Klingen in Rück-/Seitenreihen (dünne Shell-Teile), Glow-Augen verwässert (3-4 px Punkte), Familienfarbe driftet ins Weißliche | kein Deliverable |
| slime Re-Bake | Neuer Hebel (kein identisches Re-Forge): `cleanup: rebuild` + `pin_colors` fogBlue/Amber + „LARGE round glowing amber disc eyes" — Job **20261130-085548-slime-ed76** (done) | **2/5 FAIL** (AD-Subagent): Flanken-Klingen bleiben (cleanup rebuild half nicht), Seiten ohne Glow-Disc, Weiß statt fogBlue; Empfehlung smithy: Flanken-Shell im Bake entfernen/massiv machen, Farbpin auf Materialfarbe | kein Deliverable |
| mudling | Konzept-zuerst: Konzept-Job 20261130-084422-392b (v1 gewählt: dunkler Schlammling, blassgrüne Glow-Augen, Kuppel-Stufen, Moos); Character-Job **caf7** (image-Pfad) → **failed NOT_ANIMATED**; Retry **4d47** (Beschreibung-Pfad, slime-4459-Muster) → **failed NOT_ANIMATED** | **FAIL an der Rig-Grenze** (2 Versuche, 2 verschiedene Hebel): Auto-Rig riggt den Blob, aber das Walk-Preset animiert nur Menschenähnliche. Slime-4459 bleibt ein glücklicher Ausreißer-Datenpunkt. Kein dritter Versuch (Loop-Bremse) — Mudling bleibt Proc-Prop, bis ein Nicht-Humanoid-Preset existiert (Bedarf steht in requests.md) | kein Deliverable |

## K4 — art-director-Abnahme (Karte #24284)

**Endstand je geprüfter Kontaktbogen (Note ≥ 4/5 = PASS; Platzhalter-/Klotz-Lesung = FAIL):**

| Typ | Job | Note | Urteil | Kurz-Befund |
|---|---|---|---|---|
| ghoul | b130 (despeckle-Repost) | **4/5** | PASS | Profil-Auge beidseitig 8/8, Sumpfgrün korrekt; Rest: Torso-Marmorierung, Rezept-Robe fehlt (Lesung steht trotzdem) |
| wraith | b06f (despeckle-Repost) | **4/5** | PASS | Auge beidseitig an Kapuzenkante (R2-Fehler behoben); Rest: Sichel dünn — Empfehlung 1 px verstärken |
| crow | b030 | **4/5** | PASS | Seiten korrekt, Schnabel-Profil lesbar, nightSlate-Familie |
| witchling | 034c (despeckle-Repost) | **2/5** | FAIL | Seitenreihen ohne Auge (nur Cream-Schlitz); Farbe/Chibi ok |
| lich | 341a (despeckle-Repost) | **3/5** | FAIL | Profil-Schädel unlesbar; Krone ok; Stipple behoben (0,019 %) |
| voidcaller | 4e14 (despeckle-Repost) | **2/5** | FAIL (Regression) | Profil-Auge weg (R2: top), Sigil-Orange 0 statt 0,44 % |
| cultist | 6489 (despeckle-Repost) | FAIL | FAIL | beide Profilreihen geschlossen (Lane-Sicht, ad-k4/cultist_prof_r0/r1_grid.png) |
| banshee | aa81 (despeckle-Repost) | FAIL | FAIL | beide Profilreihen geschlossen (Lane-Sicht, ad-k4/banshee_prof_r0/r1_grid.png) |
| moor-queen | 70bf (Konzept-zuerst) | **~2/5** | FAIL | Klotz-/sinnlos-Lesung: Maul/Grinsen/Augen im Moosfels-Klumpen verschwunden; B1-Limitierung erneut belegt |
| slime | ed76 (Re-Bake, neuer Hebel) | **2/5** | FAIL | Flanken-Klingen bleiben (cleanup rebuild half nicht), Seiten ohne Glow-Disc, Weiß statt fogBlue |
| mudling | caf7 (image) + 4d47 (Beschreibung) | — | FAIL (NOT_ANIMATED ×2) | Rig-Grenze: Blob wird riggt, aber nicht animiert; kein 3. Versuch |

Prüf-Notiz: cultist/banshee wurden nach Kontext-Tod des ersten AD-Subagents („Request body too
large", 16-MB-Limit) als Lane-Sicht auf die abgelegten 4x-Profil-Grids beurteilt (Belege in
`.evidence/ad-k4/`); alle übrigen Urteile durch unabhängige art-director-Subagents.

**Werkzeug-Hebel für die Nachfolge (Bittzeilen requests.md 09:00Z + teamchat fe2341):**
1. Profil-Auge: Seiten-Render mit Yaw-Offset ~15-20° oder Kapuzen-UV-Fenster (alle 5 Humanoid-FAILs).
2. voidcaller: Sigil-Pin mit Größen-Gate (≥ 1 % Ember im Albedo).
3. Repost-Diff-Warnung (Repost hat voidcallers R2-Stärken zerstört).
4. Blob/Nicht-Humanoid-Animation: NOT_ANIMATED ×2 belegt (mudling) — Nicht-Humanoid-Preset oder
   Prop-ohne-Rig-Weg (offene Dom/Lead-Entscheid, Bridge-Lane).

## K5 — Coverage-Pin + Lane-Doku (Karte #24285)

`tests/enemies-figures-coverage.test.ts` (6 Tests, grün; tsc rc=0; build rc=0; Full-Suite 4592/4592):
- **Coverage-Pin: 16/30** (Vorher aus K1: 15/30, Commit 473dd317) — Typen mit Forge-Figur im
  Bind-Pfad (gebundener Atlas mit dokumentierter Forge-Quelle ODER Figuren-Deliverable dieser Lane).
  Neu gegenüber K1: crow (+1, Deliverable `public/v2/figures/crow/`); ghoul/wraith waren bereits
  gezählt, sind jetzt zusätzlich als abgenommene Figuren-Deliverables verfügbar (8 dirs × 8 frames).
- **Abnahme-Pin: 12 PASS** (9 aus repost-urteil + ghoul, wraith, crow aus dieser Lane).
- **Rest-offen-Pin: 5 offene Humanoiden** (cultist, banshee, witchling, lich, voidcaller) — alle
  mit benanntem smithy-seitigem Hebel, Rezept-Wortlaut ausgereizt.

### Offene Punkte (Nachfolge-Bedarf)
1. **5 Humanoid-FAILs** (cultist, banshee, witchling, lich, voidcaller): smithy-Hebel Profil-Auge +
   Sigil-Pin-Gate + Repost-Diff-Warnung — Bittzeilen 09:00Z, Re-Forge erst nach Tool-Fix.
2. **Moorkönigin**: Konzept-zuerst-Character FAIL (Klotz); nächste Stufe = Prop ohne Rig +
   proc-anim ODER Blender-Hand-Anim — offene Dom/Lead-Entscheid aus m11-assets-boss-bridge.
3. **slime**: Flanken-Shell im Bake (cleanup rebuild half nicht) + Farbpin auf Materialfarbe —
   smithy-seitig; bis dahin bleibt das Proc-Prop im Spiel.
4. **mudling + 12 weitere Proc-Props** (bog_rat, wisp, toad, bat, wolf, spider, bomber, treant,
   horror, centipede, reaper_bat, mudling): kein Forge-Sheet — Rig-Grenze NOT_ANIMATED für
   Vierbeiner/Blobs belegt; Bedarf: Nicht-Humanoid-Preset (schmiede-seitig).
5. **Bindung der 3 neuen Figuren** (ghoul, wraith, crow) in den Render-Pfad: explizit NICHT Teil
   dieser Lane (billboards.ts fremdgeclaimed) — Bindungs-Job nach Merge.
6. **wraith-Polish** (kein FAIL): Profil-Auge 1 px verdicken — Albedo-Retouch im Bind-Job möglich.

### Neuurteil despeckle-Reposts, Teil 1 (2026-11-30, art-director-Subagent)

**Teil 1: witchling, lich, voidcaller — FAIL (2/5, 3/5, 2/5).** Belege:
`~/games/.evidence/m11-assets-enemies-forge-rest/ad-k4/` (witch_heads_grid.png, lich_heads_grid.png,
void_row2_4x_s.png, void_heads_zoom.png u. a.).

| Typ | Note | Befund |
|---|---|---|
| witchling | 2/5 FAIL | Seitenreihen (R2/R6) weiterhin ohne Auge — nur ~4-6 px Cream-Schlitz; Farbe (Violett+Cream) und Chibi-Proportionen ok; Runde-2-Urteil bestätigt, despeckle adressiert das Augen-Problem nicht |
| lich | 3/5 FAIL | Profil-Schädel unlesbar (nur Elfenbein-Keil unter dem Kronenschirm, keine Augenhöhlen); Krone + Front/3-4-Schädel ok; Stipple messbar behoben (0,019 % Einzelpixel) |
| voidcaller | 2/5 FAIL — **Regression** | Profil-Auge JETZT weg (Runde 2 war „top" 680/535); Sigil-Orange vollständig gefressen (0 orange Pixel statt 0,44 % Pin — Brust-Sigil blass-grau). Despeckle-/Repost-Hebel hat die Runde-2-Stärken zerstört |

Positiv über alle drei: Stipple-Entfernung greift (0,004–0,026 %), Front-Gesichter lesbar,
Walk-Zyklus konsistent.

**Bewertung für K2:** Rezept-Wortlaut ist seit m11-enemies-humanoid16-nachlauf ausgereizt (2 Runden
belegt), der despeckle-/repost-Hebel behebt Geometrie nicht und hat beim voidcaller sogar verschlechtert.
Ein dritter Submit mit demselben Hebel-Klasse wäre ein dokumentierter Loop (Argus-Regel 4: gleicher
Fehlversuch 3× = Stopp) → **kein Re-Forge dieser drei in dieser Lane.** Benannte Werkzeug-Hebel (AD):
1. Seiten-Render mit Yaw-Offset ~15–20° zur Kamera ODER Gesichts-Fenster in die Kapuzen-UV-Front —
   smithy-seitig (sheet_post/Render), Bittzeile folgt in `~/games/.assetforge/requests.md`.
2. voidcaller: Sigil-Farbe mit Mindest-Anteil (≥ 1 % Ember/Orange im Albedo) pinnen — Pin-Größen-Gate,
   Bittzeile folgt.

## K5 — Coverage-Pin + Doku (Karte #24285) — siehe Endstand oben

## Commit-Liste
- 473dd317 #24281 K1 Inventar
- 83779476 #24285 WIP Coverage-Pin-Test
- 9748a95e #24284 WIP K4-Teilurteil witchling/lich/voidcaller
- 7a4febaa #24282/#24283 K2+K3 Zwischenstand (ghoul/wraith/crow PASS + Deliverables, moor-queen FAIL)
- (finaler Commit: K4/K5 Endstand + .lane-done)
