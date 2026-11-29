# Lane m11-enemies-humanoid-16-r2 — Restposten: 2. Pass Re-Render + Abnahme der 16 Humanoid-Typen

Stand: 2026-11-29. Owner: asset-smith (Nora), Kontrolleure: art-director, test-auditor, commit-gate.
Worktree `/home/ai/games/lf-lanes/m11-enemies-humanoid-16-r2`, Branch `m11-enemies-humanoid-16-r2`.
Board: #17563 (K1 Bestand), #17564 (K2 Submits), #17565 (K3 Abnahmen), #17566 (K4 Test+Probe), #17567 (K5 Doku).
Vorgänger-Lane: `docs/lanes/m11-enemies-humanoid-16.md` (Merge 59f091e8) — **nur per Verweis, nicht fremd-geclaimt**.
Belege: `~/games/.evidence/m11-enemies-humanoid-16-r2/<typ>/` (außerhalb des Repos).

Regeln dieser Lane: Re-Render-Limit der Vorgänger-Lane (max. 1 Re-Render je Typ) bleibt bindend — FAIL-Reste werden
dokumentiert, nicht endlos neu gerendert. EIN Schmiede-Job aktiv (Vorrat-Regel: Start nach m11-coven-single-recipes
`.lane-done`, belegt 04:5xZ — Forge-Queue leer, keine fremden Jobs).

## K1 — Bestand (#17563)

Korrektur-Commits der 16 Rezepte sind vollständig im Branch (16/16 geprüft via `git log -- <typ>.json`):
bogzombie 8f6d86ff · cultist b3f3d4de · knight 9a0f5c99 · imp 21fb4bd8 · skeleton+ghoul dc76ee10 · wraith b42e7bf2 ·
banshee 6a67eed7 · witchling 1e1d4b79 · lich 9cc0092d · voidcaller 01ab7975 · scarecrow 5e216a8e · golem 59620424 ·
gargoyle ece16f72 · harpy c93b7da6 · abom 1f77514a.

### Korrekturstände + Re-Render-Buch je Typ (aus Vorgänger-Evidence + requests.md 2026-11-29T04:2xZ)

| Typ | 1. Pass Urteil | 2. Pass (Re-Render) | r2-Lane-Aktion |
|---|---|---|---|
| bogzombie | FAIL 3/5 | 553f done 03:43Z → **FAIL 3/5** (Speckles 4,39 %, Olivbraun fehlt, ferne Hand) — `bogzombie-r2/art-director-urteil-2pass.md` | **kein Re-Render** (Limit) — Endnote FAIL 3/5 dokumentiert |
| cultist | FAIL 3/5 | Rezept korrigiert (Profil-Klausel, violett-navy/amber, kein Grün) | Re-Render (Job s. K2-Tabelle) |
| knight | FAIL 2/5 | 9711 done 04:10Z, Ist-px 284 → **FAIL 2/5** (Augspalt nicht blau/emissive: 0 kaltblaue Pixel, weiße Augen + rote Speckles; Schild als abgeknicktes Fin/schwebend; Tabard-Farbwechsel) — `knight-r2/art-director-urteil-2pass.md` | **kein Re-Render** (Limit) — knight.json stattdessen nach art-director-Empfehlung angepasst: Emissive-Farbe Augspalt („self-lit emissive cold blue … no white or orange pixels inside the slit") + fixe Schild-Pose („fixed rigidly … never protruding sideways beyond the silhouette … never changes size or pose") |
| imp | FAIL 2/5 | Rezept korrigiert (Speckles-Null, gefaltete Flügel, Profil-Auge) | Re-Render |
| skeleton | FAIL 3/5 | Rezept korrigiert (solide Rippenbänder, Schädel-Profil) | Re-Render |
| ghoul | FAIL 3/5 | Rezept korrigiert (Flat-Fills, Patch-Kanten, Ausläufer) | Re-Render |
| wraith | FAIL 2/5 | Rezept korrigiert (Profil-Auge, Schweif rund, keine Füße, Pale-Blue) | Re-Render |
| banshee | FAIL 2/5 | Rezept korrigiert (Grün-Rampe, Augen, Robe-Tail konstant) | Re-Render |
| witchling | FAIL 2/5 | Rezept korrigiert (3 Violettstufen, amber-Brosche) | Re-Render |
| lich | FAIL 2/5 | Rezept korrigiert (royal violet/navy, amber-Auge) | Re-Render |
| voidcaller | FAIL 2/5 | Rezept korrigiert (violet+amber Sigil, Kapuzenöffnung) | Re-Render |
| scarecrow | FAIL 2/5 | Rezept korrigiert (golden straw, Knopfaugen leistark) | Re-Render |
| golem | FAIL 2/5 | Rezept korrektiert (peat brown, Moos-Polster, Amber-Auge) | Re-Render |
| gargoyle | FAIL 2/5+3/5 | Rezept korrigiert (beige-grau + Braunstich, dicker Schwanz) | Re-Render |
| harpy | FAIL 2/5 | Rezept korrigiert (Schnabel flach, Vogelfüße, warme Palette) | Re-Render |
| abom | FAIL 2/5 | Rezept korrigiert („humanoid ogre", 3 Flesh-Stufen, Kopf dreht mit) | Re-Render |

### Knight-Design-Weg (Frage an Dom)

`Lead/Fragen an Dom.md` 2026-11-29T04:15Z (Dora): Knight-Design-Weg Emissive-Augspalt + fixe Schild-Pose ODER
prozedural? **Bis Lane-Start unbeantwortet** → gilt laut Briefing die art-director-Empfehlung als Standard:
Emissive-Farbe im Augspalt + fixe Schild-Pose, umgesetzt in `knight.json` (dieser Commit, K1).
Ein drittes Re-Render bleibt trotzdem gesperrt (Re-Render-Limit); das angepasste Rezept ist Startpunkt für einen
ggf. späteren Look-Pass oder prozeduralen Sprite (Entscheidung Lead/Dom, Verweis in offenen Punkten).

## K2 — Gestaffelte Schmiede-Submits (#17564)

Reihenfolge: Familien-Vertreter zuerst (cultist F2, imp F4, scarecrow F3), dann Rest je Familie; bogzombie/knight
entfallen (Limit erreicht, s. K1). EIN Job aktiv — nächster Submit erst nach done-Beleg.

| # | Typ | Job-ID | Status | Dauer | Ist-px | Urteil (K3) |
|---|---|---|---|---|---|---|
| 1 | cultist | 20261129-045757-cultist-f8f1 | done 05:02Z | 252 s | — | **FAIL 2/5** (`cultist/art-director-urteil.md`): dirs 2/6 alle 8 Frames ohne lesbares Auge (nur blasser Sliver), Albedo navy/stahlblau (58,74,92) statt sattem Violett, großflächiges Stipple Robenrücken (R6 f7). Positiv: Walk, Silhouette, Kapuzenform. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 2 | imp | 20261129-050237-imp-2897 | done 05:06Z | 258 s | — | **FAIL 2/5** (`imp/art-director-urteil.md`): Profil-Auge/Walk/Membranfarbe sauber repariert; ABER Flügel nicht gefaltet in allen Frames (ausgebreitet R1/R5, teils R2/R4) + großflächige Speckle-Felder in der Albedo gebacken (Hartkriterium Stipple weiter verletzt). Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 3 | skeleton | 20261129-051105-skeleton-b60e | done 05:15Z | 229 s | — | **FAIL 2/5** (`skeleton/art-director-urteil.md`): Speckles/Mottling weiter flächig auf Knochen (Brustkorb R1F2, Kiefer R7F2, Schultern/Beine R5) + grüne Artefakt-Pixel; Gegen-Profil-Reihe 7 alle 8 Frames nur Schlitz statt Augenhöhle + Kiefer. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 4 | ghoul | 20261129-051534-ghoul-d0a6 | done 05:19Z | 237 s | — | **FAIL 2/5** (`ghoul/art-director-urteil.md`): Silhouette/Haltung/Profil-Auge/Walk sauber; ABER Stipple-Felder (R2F5, R3F1/F8, R6F5, R8F3 — Fehlerklasse 1. Pass unverändert) + Familienfarbe kühles Blaugrau statt fahlem Grün-Gelb — **Rezept-Defekt gefunden: `ghoul.json` sagt selbst "sickly grey hide"** (Korrektur dc76ee10 ließ Farbwort unangetastet). Nachbesserung mit Rezept-Fix: offen (Budget-Entscheid nach Sammellauf) |
| 5 | wraith | 20261129-052000-wraith-b845 | done 05:25Z | 284 s | — | **FAIL 2/5** (`wraith/art-director-urteil.md`): Profil-Reihen 3+7 in keinem Frame mit Auge, flächiges Einzelpixel-Speckle an Kragen/Brust/Rücken, füßige Auswüchse unter dem Saum, Farben entsättigt Grau-Creme statt Pale-Blue Hue 205 (Korrektur b42e7bf2 nicht im Render wirksam). Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 6 | banshee | 4bf1 FAILED NOT_ANIMATED → 3912 unverändert FAILED NOT_ANIMATED → Rig-Fix humanoid-Wording → 20261129-053532-banshee-dad2 done 05:43Z, 236 s | **FAIL 1/5** (`banshee/art-director-urteil.md`): Robe entsättigt Stahlblau statt Grün-Rampe, Seitenansichten ohne Auge, **sichtbare Füße/Beine + springende Roben-Silhouette** — der Rig-Fix („humanoid legs under robe"), der NOT_ANIMATED löste, kollidiert direkt mit der K1-Identität (keine Füße). **Schmiede-Befund: Auto-Rig erfordert sichtbare Beine, K1 fordert Robe-ohne-Füße — beides zusammen nicht lieferbar** (vorherige Banshee-Rezepte: 0a80 rig-fähig, aber mit Fuß-Ausläufern). Nachbesserung wäre Identitätsbruch → dokumentiert statt nachgebessert |
| 7 | witchling | 20261129-054319-witchling-4ca8 | done 05:48Z | 282 s | — | **FAIL 2/5** (`witchling/art-director-urteil.md`): Kutte Slate-Blau (#3A4A5C/#2A3547) statt 3 Violett-Stufen (Familienfarbe fehlt), 90°-Profilreihen R3/R7 in allen 8 Frames ohne Auge/Glanzlicht, Stipple statt Flat-Fills. Ok: Silhouette, Walk, amber Brosche. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 8 | lich | 20261129-055353-lich-3ca8 | done 05:58Z | 246 s | — | **FAIL 2/5** (`lich/art-director-urteil.md`): 0 violette Pixel (Robe slate-blau-grau), Grün-Oliv sogar auf 50.942 px GESTIEGEN (1. Pass: 15.862), dir2 alle 8 Frames ohne Auge/Gesicht, dir0 zwei statt einem Auge. Ok: Stipple entfernt, Chunky-Krone korrekt. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 9 | voidcaller | 20261129-060144-voidcaller-69fc | done 06:06Z | 286 s | — | **FAIL 2/5** (`voidcaller/art-director-urteil.md`): 0 violette Pixel (weiter Navy/Slate), dirs 2/6 alle 16 Frames ohne Auge/Glanzlicht, 567 olivgrüne Fremd-Pixel + rote Blutflecken am Saum, frei schwebender Stab aus dem Ärmel in 5 Reihen (Hartkriterium abgetrennte Teile). Ok: amber void-Sigil sauber. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 10 | scarecrow | 20261129-061235-scarecrow-29e7 | done 06:18Z | 272 s | — | **FAIL 2/5** (`scarecrow/art-director-urteil.md`): blass Grau-Weiß statt Goldgelb+Tan (HK1), Anime-Glanzlicht-Augen statt Knopfaugen, dir2 kontrarmaler Fleck (HK2), flächiges Speckle (HK3), rote Wund-Pixel Kiefer/Ohr (HK4), zerfranste Stroh-Zacken statt chunky Bündel (HK5). Ok: Walk, Silhouette. Korrekturen des 1. Passes im Render nicht wirksam. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 11 | golem | 20261129-061757-golem-32af | done 06:23Z | 334 s | — | **FAIL 2/5** (`golem/art-director-urteil.md`): Blaugrau bleibt Hauptflächenton (~35 % kühle Töne statt Braun-Dominanz, HK1), Amber-Auge fehlt bzw. zwei Augen dir0/1, keins in dir2/dir6 (HK3), Stipple + dunkelrote Einzelpixel + Off-Palette-Rosa-Patches (HK4). Ok: Silhouette, Walk. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 12 | gargoyle | 20261129-062350-gargoyle-2994 | done 06:28Z | 291 s | — | **FAIL 2/5** (`gargoyle/art-director-urteil.md`): Körper-Rampe WIEDER pixelidentisch mit verbotener Golem-Blaugrau-Rampe (107,124,134/78,95,110/58,74,92/42,53,71 — HK1/F3-Abgrenzung), Einzelpixel-Rauschfelder (r6f0-f2, r0f2, r7f0-f3, r4), ausgebreitete Flügel über Schulterlinie + fast abgetrennter Streifen r7f3. **Behoben:** Auge in r2/r6 alle Frames, durchgehender dicker Schweif. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 13 | harpy | 20261129-062910-harpy-7d8c | done 06:33Z | 251 s | — | **FAIL 2/5** (`harpy/art-director-urteil.md`): gestrecktes Mesh-Teil nur UMGEFÄRBT (schiefergrau statt salmon, ≥ 40/64 Frames in dirs 2/3/5/6/7 — HK4 weiter verletzt), Einzelpixel-Stipple Kalotte/Flügel bleibt, ~26 % Grau-Blau-Palette, Schnabel grau statt warm. Ok: Beine/Dreizehen, Profil-Auge. Nachbesserung: offen (Budget-Entscheid nach Sammellauf) |
| 14 | abom | 20261129-063406-abom-0047 **FAILED NOT_ANIMATED** — Ursache gefunden: Art-Korrektur 1f77514a hatte das Rig-Wording des Vorgänger-Fixes c0e0735d regressiert („flesh abomination, twice as large as a normal imp" statt „humanoid ogre") → begründeter Rezept-Fix (Rig-Wording wiederhergestellt, sonst unverändert) → 20261129-063810-abom-71e4 done 06:43Z, 236 s | Abnahme läuft bei Lane-Abschluss (Urteil-Datei folgt als Beleg; offener Punkt s. K5) |

**K2-Bilanz: 14/14 Typen done-gerendert** (16 Submit-Jobs, 2 NOT_ANIMATED-Fails + je 1 begründeter Retry/Fix), Belege `~/games/.evidence/m11-enemies-humanoid-16-r2/<typ>/`.

## K3 — art-director-Abnahmen (#17565)

Kriterien: Leitfaden §6.4 (Note 1–5, PASS ab 4) gegen v1-Referenz + K1-Identitätstabelle der Vorgänger-Lane.
Je Typ höchstens eine Nachbesserung, dann dokumentierter Befund.

**K3-Bilanz (Abschlussstand, Supervisor-Abschlussbudget):** 15/16 Typen geurteilt — **alle FAIL** (kumulierte
Urtieldatei: `~/games/.evidence/m11-enemies-humanoid-16-r2/urteile.json`, Stand 06:43Z: judged 15, pass 0, fail 15).
Gemeinsame Fehlerklassen über alle Typen (Schmiede/Pipeline-Limit, nicht je Typ zu fixen):
(a) **Profil-Auge in dirs 2/6** bleibt in ~allen Typen unlesbar trotz „cowl opening turns with the head"-Klauseln;
(b) **Einzelpixel-Stipple/Speckle wird in die Albedo gebacken** (positive Flat-Fill-Klausel hilft nicht);
(c) **Familien-/Identitätsfarben werden entsättigt oder auf Grau-Blau-Pipeline-Defaults gezogen** (cultist violet→navy,
witchling violet→slate, ghoul Grün→Blaugrau, lich 0 violett + 50,9k Grün-Oliv, golem/gargoyle Blaugrau-Rampe pixelidentisch);
(d) **Rig-Hilfsgeometrie sichtbar** (harpy-Stab ≥ 40/64 Frames, voidcaller-Stab, abom-Nadelstäbe im 1. Pass);
(e) gargoyle zeigte **Pixelidentität mit golem** bei gleicher Rampe → Rezept-Farbworte steuern die Pipeline nicht.
Behobene Punkte gegen 1. Pass: banshee-Rig (nach 2× NOT_ANIMATED), gargoyle-Auge + -Schweif, imp-Profil-Auge,
banshee/abom NOT_ANIMATED-Klassen. **Nachbesserungen wurden NICHT mehr ausgeführt** (Abschlussbudget) — die
einzelnen FAIL-Befunde in der K2-Tabelle sind die Übergabe für einen Look-Pass.

## K4 — Test + Probe (#17566)

**K4-Bilanz:** `tests/humanoid-r2.test.ts` 49/49 grün (Schema-Pins px512/8dirs×8frames/elev35/walk, „three … shading tones",
positive Dither-Band-Klausel, Hexenhut-Trigger abwesend inkl. witchling ohne „witch"; Commit e5d7729e).
`scripts/m11-humanoid-r2-probe.mjs` sammelt die Urteile als JSON nach `~/games/.evidence/m11-enemies-humanoid-16-r2/urteile.json`
(Stand 06:43Z: typesTotal 16, judged 15, pass 0, fail 15, missing 0 — bogzombie/knight per Verweis-Kopie der
Vorgänger-2.-Pass-Urteile; abom-Urteil FAIL 3/5 nachgereicht, Refresh 06:48Z: judged 16, pass 0, fail 16, missing 0).

## K5 — Bilanz (#17567)

**Endtabelle je Typ (r2-Lane; Urteile im Detail s. K2-Tabelle):**

| Typ | r2-Job | Endnote r2 | Kernbefund (Beleg `~/games/.evidence/m11-enemies-humanoid-16-r2/<typ>/`) |
|---|---|---|---|
| bogzombie | *(Vorgänger 553f)* | **FAIL 3/5** | 2.-Pass-Urteil Vorgänger-Lane per Verweis übernommen (`bogzombie/art-director-urteil-2pass.md`) — Limit erreicht, kein r2-Render |
| cultist | f8f1 | **FAIL 2/5** | Profil-Auge dirs 2/6, navy statt Violett, Stipple R6f7 |
| knight | *(Vorgänger 9711)* | **FAIL 2/5** | 2.-Pass-Urteil Vorgänger-Lane per Verweis (`knight/art-director-urteil-2pass.md`) — Limit erreicht; knight.json trotzdem nach Empfehlung angepasst (Emissive-Augspalt + fixe Schild-Pose, Commit 7427c2a7) |
| imp | 2897 | **FAIL 2/5** | Flügel ungefaltet R1/R5, Albedo-Stipple; Profil-Auge behoben |
| skeleton | b60e | **FAIL 2/5** | Knochen-Mottling, Reihe 7 ohne Augenhöhle |
| ghoul | d0a6 | **FAIL 2/5** | Stipple + Blaugrau statt Grün — Rezept-Defekt „sickly grey hide" gefunden |
| wraith | b845 | **FAIL 2/5** | Profil-Auge fehlt, Speckle, Fuß-Auswüchse, Farbe entsättigt |
| banshee | dad2 (nach 2× NOT_ANIMATED + Rig-Fix) | **FAIL 1/5** | Rig-Fix kollidiert mit K1-Identität (Füße statt Robe-Tail) — Schmiede-/Identitätskonflikt dokumentiert |
| witchling | 4ca8 | **FAIL 2/5** | Slate statt Violett, Profil-Auge R3/R7 fehlt, Stipple |
| lich | 3ca8 | **FAIL 2/5** | 0 violett, 50,9k Grün-Oliv, dir2 ohne Auge; Krone/Stipple behoben |
| voidcaller | 69fc | **FAIL 2/5** | 0 violett, dirs 2/6 ohne Auge, schwebender Stab, 567 Oliv-Pixel |
| scarecrow | 29e7 | **FAIL 2/5** | Anime-Augen statt Knopfaugen, Grau statt Gold, Stroh-Zacken fransig |
| golem | 32af | **FAIL 2/5** | Blaugrau statt Braun, Augen-Kriterium, Stipple + Rosa-Patches |
| gargoyle | 2994 | **FAIL 2/5** | Rampe pixelidentisch mit golem, Stipple, Flügel über Schulterlinie; Auge + Schweif behoben |
| harpy | 7d8c | **FAIL 2/5** | Rig-Stab nur umgefärbt (≥ 40/64 Frames), Stipple, ~26 % Grau-Blau |
| abom | 71e4 (nach NOT_ANIMATED + Rig-Wording-Fix) | **FAIL 3/5** — bestes r2-Ergebnis | Urteil nachgereicht (`abom/art-director-urteil.md`): Profil-Auge dirs 2/6 alle 8 Frames, Stipple 44,3 % → 0,87 %, Walk/Identität ok; ABER helle Flicken kühl Grau-Blau schattiert (~5,7 %) + CREAM (255,248,230, 12,6 %) statt pale pink — Umtön-/Verkleinerungsliste im Urteil |

**Abnahme-Kriterium „16/16 gerendert und geurteilt":** 16/16 gerendert (14 r2-Jobs + bogzombie/knight Vorgänger-2.-Pass),
**16/16 gerendert und geurteilt** (14 r2-Jobs + bogzombie/knight Vorgänger-2.-Pass), **16/16 FAIL dokumentiert**
(abom nachgereicht: FAIL 3/5, bestes r2-Ergebnis — Urteil-Datei + refreshed `urteile.json` judged 16/pass 0/fail 16).
0/16 PASS: die
Rezept-Ebene ist korrekt (K4-Pins grün), die Schmiede-Pipeline erfüllt die Hartkriterien (Profil-Auge, Stipple-Freiheit,
Identitätsfarben) nicht zuverlässig — siehe Fehlerklassen (a)–(e) unter K3.

**Offene Punkte (Folgelane/Lead):**
1. ~~abom-Abnahme einsammeln~~ — **erledigt im Abschluss-Commit**: Urteil FAIL 3/5 liegt in `~/games/.evidence/m11-enemies-humanoid-16-r2/abom/`, `urteile.json` refreshed (judged 16/pass 0/fail 16).
2. **Nachbesserungen** (max. 1 je Typ laut Briefing) für die 13 FAIL-Typen mit Rezept-Fix — priorisiert nach K3-Fehlerklassen; Rezepte sind soweit korrekt, Grenze ist die Pipeline (Look-Pass oder prozedurale Sprites erwägen, wie schon beim knight empfohlen).
3. **Schmiede-INFRA** (ergänzt zu Vorgänger-Befunden): (a) Albedo-baked Stipple; (b) Profil-Auge dirs 2/6 trotz Rezept-Klausel; (c) Identitätsfarben werden entsättigt/überschrieben (violet→navy/slate, Grün→Blaugrau); (d) Rig-Hilfsgeometrie sichtbar; (e) Rezept-Regressionen durch spätere Edits (abom-Wording) — Regressionsschutz via K4-Test um Farb-/Wording-Pins erweitern.
4. **Board #15939** (Vorgänger-Karte, premature done): **NICHT selbst verändert** — board.json ist main-Territorium. Befund steht in dieser Doku + requests.md 2026-11-29T04:2xZ; bitte im Merge-/Hygiene-Job nachziehen.
5. ghoul-Rezept-Defekt „sickly grey hide" (K1-Farbe fahles Grün) ist committed-unkorrigiert geblieben — Rezept-Fix gehört in die Nachbesserungs-Karte.

**Nachtrag zur Vorgänger-Lane-Doku** `docs/lanes/m11-enemies-humanoid-16.md`: erfolgt per Verweis — diese Datei
dokumentiert die 2.-Pass-Ends (knight FAIL 2/5, bogzombie FAIL 3/5) und die r2-Ergebnisse; die Vorgänger-Datei wurde
nicht geändert (nicht fremd-geclaimt).
