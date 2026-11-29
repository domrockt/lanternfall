# Lane m11-enemies-humanoid-16 — Re-Render der 16 humanoiden Gegner-Typen (K2–K3 aus m11-assets-enemies)

Stand: 2026-11-29. Owner: asset-smith (Nora), Kontrolleure: art-director, commit-gate.
Dom-Freigabe 2026-11-29T00:05Z (`Lead/Fragen an Dom.md` 23:04Z/00:05Z: „Ja, sollen die Render machen." — 512 px, gestaffelt).
Worktree `/home/ai/games/lf-lanes/m11-enemies-humanoid-16`, Branch `m11-enemies-humanoid-16`.
Board: #15937 (K1 Rezepte), #15938 (K2 Submits), #15939 (K3 art-director), #15940 (K4 Doku).

Quelle der Typ-Identität: `docs/lanes/m11-assets-enemies.md` K1-Tabellen + Familien-Archetyp-Rezepte
`assets/recipes/enemies/{undead,cult,wardens,bestiary}.json` (b34f891e/e46c9f30) — nur gelesen, nicht geändert.
Rezept-Lehren angewendet (figures/kael/mira + K1): chibi + großer Kopf, klare Silhouette; keine abgetrennten/hängenden
Objekte; F2 „hooded ritualist" mit geometrischer Kapuzen-Klausel am ANFANG; hell/satt + „three distinct shading tones,
no speckles"; `px: 512`, `move: "walk"`, 8 dirs × 8 frames, `elev: 35`; wraith/banshee transluzent, Umhang/Gewand statt
Beine, Walk bleibt; lich-Krone „solid chunky low" statt Zacken (r2-Lektion).

## K1 — 16 Typ-Rezepte (Karte #15937)

| Familie | Typen (je eine Datei `assets/recipes/enemies/<typ>.json`) | Commit |
|---|---|---|
| F1 undead | bogzombie (Archetyp 1:1), skeleton, ghoul, wraith, banshee | a77a8e30 |
| F2 cult | cultist (Archetyp 1:1), witchling (ohne „witch"), lich, voidcaller | 7ccedb52 |
| F3 wardens | knight (Archetyp 1:1), scarecrow, golem, gargoyle | f59f1580 |
| F4 bestiary | imp (Archetyp 1:1), harpy, abom (2× Skalierung im Prompt) | 2f6fd50f |

Speckles-Korrektur (K3-Lektion bogzombie, 8f6d86ff): in allen 16 Rezepten die Verbots-Klausel
„no speckles" positiv ersetzt („large smooth flat shaded areas, dither only as transition bands");
bogzombie zusätzlich olivbraune Haut + Profil-Augen lesbar. Archetypen unangetastet.

Schema-Check: `name/move/px:512/dirs:8/frames:8/elev:35` 16/16 OK (2026-11-29).

## K2 — Gestaffelte Submits (Karte #15938)

Reihenfolge: Familien-Vertreter zuerst (bogzombie, cultist, knight, imp), dann Rest je Familie.
EIN Schmiede-Job aktiv; nächster Submit erst nach done-Beleg. Queue geteilt mit moor-recover/bosses/figures.

| # | Typ | Job-ID | Status | Dauer | Ist-px |
|---|---|---|---|---|---|
| 1 | bogzombie | 20261129-001551-bogzombie-4530 | done | 262 s | 281 |
| 2 | cultist | 20261129-004210-cultist-7fd6 | done | 277 s | 277 |
| 3 | knight | 20261129-010532-knight-3698 | done | 283 s | 290 |
| 4 | imp | 20261129-012900-imp-fdec | done | 255 s | 281 |
| 5 | skeleton | 20261129-013422-skeleton-4930 | done | 233 s | 285 |
| 6 | ghoul | 20261129-015604-ghoul-e0b1 | done | 237 s | 276 |
| 7 | wraith | 20261129-020040-wraith-3304 (Versuch 2) | done | 294 s | 278 |
| 8 | banshee | 20261129-020628-banshee-5696 → Re-Submit 20261129-021939-banshee-0a80 | done | 393 s | 278 |
| 9 | witchling | 20261129-022709-witchling-3502 (Live-Session submitted 02:27Z; Duplikat witchling-a417 02:30Z aus Queue entfernt) | done | 234 s | 278 |
| 10 | lich | 20261129-023843-lich-ee23 (Live-Session) | done | 242 s | 283 |
| 11 | voidcaller | 20261129-024603-voidcaller-0e5c (Live-Session) | done | 218 s | 280 |
| 12 | scarecrow | 20261129-025353-scarecrow-1162 (Live-Session) | done | 301 s | 277 |
| 13 | golem | 20261129-025909-golem-8bc3 (Live-Session) | done | 332 s | 316 |
| 14 | gargoyle | 20261129-030525-gargoyle-2561 (Live-Session) | done | 357 s | 282 |
| 15 | harpy | 20261129-031142-harpy-5d2f → Retry 20261129-031550-harpy-b2c3 | done | 229 s | 274 |

harpy-5d2f FAILED (NOT_ANIMATED: Auto-Rig hat die gefiederte Figur nicht animiert, Schritte bis 'rigged' fertig) —
ein Retry mit unverändertem Rezept (Submit-Disziplin) lief erfolgreich: b2c3.
abom-8405 (dieser Versuch, 03:36:45Z) war ein Duplikat zu 6c58 (03:31:30Z) und wurde aus der Queue entfernt — 6c58 gewinnt.
| 16 | abom | 20261129-032129-abom-2f67 (Versuch 2) + 20261129-032637-abom-d481 (Live-Session) | FAILED 2× NOT_ANIMATED → Rezept-Fix (#15939: „humanoid ogre" statt „abomination", 2x-Skalierung gestrichen) → Retry 20261129-033130-abom-6c58 done | 263 s | 334 |

**1. Pass abgeschlossen (03:37Z): 16/16 done-Belege** (`~/games/.assetforge/done/<id>/`, Kopien in `~/games/.evidence/m11-enemies-humanoid-16/<typ>/`).
2. Pass (je FAIL-Typ genau ein Re-Render mit korrigiertem Rezept): bogzombie v2, cultist v2, knight v2, imp v2, skeleton v2, ghoul v2, wraith v2, banshee v2.

2.-Pass-Ledger (Live-Session):
| # | Typ (v2) | Job-ID | Status | Ist-px |
|---|---|---|---|---|
| 1 | bogzombie | 20261129-033716-bogzombie-553f | done | 281 |
| 2 | cultist | 20261129-034529-cultist-8a78 | done | 279 |
| 3 | knight | 20261129-035021-knight-9711 | running (03:55Z) | — |

Koordination 03:38Z: fremdes abom-Duplikat 8405 (Versuch 3?) aus Queue entfernt — abom ist done via 6c58 (Beleg oben); kein weiterer abom-Job nötig. Lehre: Harpyie-artige Rezepte haben
Rig-Risiko; falls wiederholt, Rezept-Korrektur (Flügel näher am Körper) als 2.-Pass-Fix melden.

K2-Realstand 02:26Z: **8/16 done-Belege** (F1 undead komplett). Rest 1. Pass: witchling, lich, voidcaller, scarecrow,
golem, gargoyle, harpy, abom (Queue-Check vor jedem Submit). Danach 2. Pass (Re-Render): bogzombie, cultist, knight,
imp, skeleton, ghoul, wraith, banshee.

**Duplikat-Abstimmung 02:39Z (lich):** Live-Session hat lich-ee23 (02:38:43Z) 7 s vor meinem lich-543c (02:38:50Z)
submitted; mein Duplikat wurde von mir aus der Queue entfernt (`rm .assetforge/queue/20261129-023850-lich-543c.json`,
Beleg 02:40Z). lich-ee23 ist kanonisch. **Arbeitsteilung ab hier:** Live-Session fährt K2-Submits weiter (immer
Queue-Check + Ledger-Lesen vorher); dieser Versuch übernimmt K3-Abnahmen (art-director je Typ, Belege in
`~/games/.evidence/m11-enemies-humanoid-16/<typ>/art-director-urteil.md`) + K4-Doku — kein doppeltes Submit, kein
Doppel-Review. banshee-Abnahme (K3) bereits hier erledigt: FAIL 2/5 → banshee-Rezept für 2. Pass korrigiert
(Commit 6a67eed7). Hinweis Identität: art-director forderte Pale-Blue (Prompt-Vorgabe des Versuchs) — K1-Tabelle
sagt „fahles Grün"; Korrektur hält an Grün fest und adressiert den echten Defekt (Render kam creme/entsättigt statt
sattgrün).

Duplikat-Abstimmung 02:02Z: Versuch 2 lebt und hat wraith-3304 19 s vor Versuch 1 submitted. Versuch 1 hat das eigene
Duplikat wraith-9044 aus der Queue entfernt; wraith-3304 läuft. **Abstimmung ab hier:** Vor jedem Submit frisch Queue-Check
+ Doku-Ledger lesen; wer zuerst submitted, gewinnt — der andere entfernt sein Duplikat und übernimmt den Job in die Tabelle.
Nächster geplanter Submit nach wraith: banshee (F1-Rest: banshee → F2-Rest witchling, lich, voidcaller → F3 scarecrow,
golem, gargoyle → F4 harpy, abom → 2. Pass: bogzombie v2, cultist v2, knight v2, imp v2, skeleton v2).

Koordination 01:10Z: Versuch-1-Session war als Zombie noch aktiv und hatte cultist abgearbeitet + knight-3698 submitted
(Commit 579f1d7e, 01:05:56Z), dann mid-turn abgebrochen (Runner weg, finish=None). Versuch 2 hat übernommen;
den 11 s später eingereichten Duplikat 20261129-010543-knight-7a0b aus der Queue entfernt — ein Job bleibt aktiv.
Belege cultist: `~/games/.evidence/m11-enemies-humanoid-16/cultist/` (Kopie 01:05:43Z).

**Koordination 01:23Z (Versuch 1, Supervisor-Steer):** Die Versuch-1-Session lebt weiter; der Supervisor hat Versuch 1
angewiesen, K2 (Submit-Disziplin) fertigzustellen. Versuch 1 übernimmt damit verbindlich weiter (statt Übertragung an
Versuch 2). Abstimmung: Vor JEDEM Submit Queue-Check (keine Duplikate, analog knight-7a0b-Bereinigung), vor jedem Commit
frisch lesen. Keine Rezept-Edits mehr (K2 = Submit-Disziplin); Re-Render-Termine (bogzombie v2, cultist v2) bleiben im
2. Pass mit den bereits committeten Korrektur-Rezepten. Offen bei Übernahme: knight (läuft), dann imp, Rest je Familie,
2. Pass, K3-Noten, K4-Doku.

Ist-px-Drift (bekannter INFRA-Befund bestätigt): Request px:512 → Sheet 281 (bogzombie, `bogzombie.json` im done-Verzeichnis).
Belege je Typ: `~/games/.evidence/m11-enemies-humanoid-16/<typ>/` (contact/preview/albedo/normal/result.json). GLBs bleiben in `~/.assetforge/done/<id>/`, nicht im Repo.

commit-gate zu K1 (#15937): **PASS** (Scope 17 Dateien, 16/16 JSONs schema-valide, keine Secrets, Nachrichten ok).

## K3 — art-director-Abnahme (Karte #15939)

Kriterien: Leitfaden §6.4 (Note 1–5, PASS ab 4) gegen v1-Referenz (`~/games/.evidence/m9-art-enemies*`, dom-sight-Screens).

| Typ | Note | Urteil | Befund/Beleg |
|---|---|---|---|
| bogzombie | 3/5 | **FAIL** → 1 Re-Render (2. Pass) | Silhouette/Licht ok, ABER: 1-px-Speckles im Stoff, Familienfarbe olivbraun fehlt (Grau-Blau-Histogramm), Gesichter in Seitenansicht verschmiert. Rezept-Korrektur: olivbraune Haut, Augen in Profil lesbar, Speckles-Klausel positiv ersetzt („large smooth flat shaded areas, dither only as transition bands"). Belege: `~/games/.evidence/m11-enemies-humanoid-16/bogzombie/` |
| imp | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Silhouette/Walk/v1-Sprung ok, ABER: 1-px-Stipple-Speckles auf Arm/Bein/Wange (R1C1, R3C3), Gesicht in Seitenansicht unlesbar (Sporn-Blobs, Auge verschmiert), Flügel-Farbe springt schiefergrau↔rotbraun (R1–3 vs R4–7), schwebende Kralle R1C1. Urteil art-director 01:4xZ, Belege: `~/games/.evidence/m11-enemies-humanoid-16/imp/`. **2. Urteil (Versuch 3, art-director 01:47Z):** bestätigt FAIL 2/5 — Speckles (R1F1/R3/R7), Flügel NICHT gefaltet (R4–6 ausgebreitet), Auge in Seitenansicht zu hell, Stirn-Punkt + Rücken-Kugel. Rezept-Korrektur in `imp.json` committet: Speckles-Null-Klausel, dunkles Auge pro Seite + Highlight, Flügel gefaltet in ALLEN Frames + konsistente Membranfarbe, Stirn glatt, Stummel-Schwanz nahtlos. |
| wraith | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 02:19Z (`.../wraith/art-director-urteil.md`, parallel-Urteil der Live-Session 02:16Z: FAIL 3/5): (1) Gesicht in Seitenansichten (R2/R3) ohne Auge — Hartkriterium; (2) Einzelpixel-Speckle auf Gesicht/Händen/Kragen/Rücken; (3) Albedo entsättigt Grau-Creme statt kaltem Blau (v1-Identität), Tuch-Schweif als scharfe Finne (abgetrenntes Objekt) + modellierter Fuß mit Zehen. Rezept-Korrektur: große dunkle runde Augen fest am Kopfmodell (alle 8 Richtungen), Schweif kurz/rund ohne Spitzen, Füße ausgeschlossen, Speckle-Null-Klausel, Farbkurve auf gesättigtes Pale-Blue ~Hue 205. Belege: `~/games/.evidence/m11-enemies-humanoid-16/wraith/` |
| ghoul | 3/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur dann) | Licht/Silhouette/Walk/v1 ok, Hauptdefekt: Einzelpixel-Stipple auf Flächen (R1S2, R2S3), Kopf-Flecken-Kanten aufgelöst, R5/R6 dünne Ausläufer. Urteil art-director 02:0xZ, Belege: `~/games/.evidence/m11-enemies-humanoid-16/ghoul/` |
| skeleton | 3/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet dc76ee10) | Speckles auf Knochen, Profil-Gesicht unlesbar, Rippenbänder mottelig. Rezept-Korrektur (Empfehlung Versuch 3 übernommen): 3 breite solide Rippenbänder mit klaren Kanten, jeder Knochen eine solide Flachfüllung ohne Mottling/Speckles, Schädel-Profil mit großem dunklem Augenhöhlen-Loch + vorstehendem Kiefer. Belege inkl. Zooms: `~/games/.evidence/m11-enemies-humanoid-16/skeleton/` |
| knight | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur dann) | Silhouette/Licht/Walk/Schild-ok, ABER: offener Helm mit Gesicht statt geschlossenem Visor + blauer Augspalt (R1/2/8), Speckles im Gesicht/Schild, seitliche Visor-Spitze + freischwebendes Händchen (R3 F1–F2). Urteil art-director 01:3xZ, Belege: `~/games/.evidence/m11-enemies-humanoid-16/knight/` |
| cultist | 3/5 | **FAIL** → 1 Re-Render (2. Pass) | Render 00:42Z nutzte noch das ALTE Rezept (Korrektur 8f6d86ff kam danach). Gut: Silhouette, Kapuze ohne Kegel, Sigil-Stickerei, Walk 8×8, Normal-Map. Muss: (1) Gesicht in W-Reihe unlesbar (Hood verschluckt Profil, kein Auge) — bogzombie-Fehlerklasse; (2) grüne Fremdfarben-Pixel (Reihe 2/7, Palettenbruch); (3) Speckle auf Robenflächen + gestippte Borte; (4) Gesichts-Stipple. Nachbessern: Violettanteil zu schwach (liest sich grau-navy). Rezept-Korrektur (r3-konform, positiv): Profil-Klausel („cowl opening turns with the head, eye + nose profile clearly visible"), Palette strikt violett-navy/amber/blaugrau, Violett in Mid-/Schattenton angehoben. Belege: `~/games/.evidence/m11-enemies-humanoid-16/cultist/`, Urteil art-director 01:1xZ. |
| banshee | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 02:3xZ (`.../banshee/art-director-urteil.md`): (1) Seitenansichten 90°/135° (R3/R4, alle 8 Frames) ohne Auge — Hartkriterium; (2) Familienfarbe verfehlt: dominant warmes Creme (H43) + entsättigt Grau (S 0,06–0,20), Grün nur als moosartige Speckle-Cluster < 0,6 %; großflächiges Einzelpixel-Stippling + fast reine schwarze Kontur (6,7,12); (3) Fuß-/Zehen-artige spitze Ausläufer am Gewandsaum + Robe-Volumen springt in 90° zwischen Frames. Rezept-Korrektur: durchgehende blasse Grün-Rampe (3 Töne, hell/satt), Speckle-Null-Klausel + getönte Kontur, große dunkle runde Augen fest am Kopfmodell (alle Seitenansichten), einheitlicher runder Robe-Tail ohne Füße/Lappen mit konsistenter Silhouette. Belege: `~/games/.evidence/m11-enemies-humanoid-16/banshee/` |
| witchling | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 02:41Z (`.../witchling/art-director-urteil.md`): (1) Profil-Auge fehlt (R2 nur 2–3 Lachs-Pixel, R6 gar kein Auge) — Hartkriterium; (2) Stipple/Marmorierung auf Kapuze/Kutte/Ärmel; (3) Palettenbruch: Rezept war Waldgrün, F2-Familienfarbe VIOLETT fehlt komplett, Brosche grün statt amber. Rezept-Korrektur: Kutte/Kutte auf 3 satte Violettstufen (~#4A2C6B/#6B3FA0/#8B5FC9), navy Kragen, amber-Brosche, Kapuzenöffnung weitet in 90°-Reihen (Auge + Glanzlicht in allen Frames), Flat-Fills ohne Stipple. Belege: `~/games/.evidence/m11-enemies-humanoid-16/witchling/` |
| lich | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 02:48Z (`.../lich/art-director-urteil.md`, Zooms `/tmp/lich-ad/`): (1) Profil dir2 ohne klar sichtbares Auge (nur winziger dunkler Punkt), Front/45° sehr gut; (2) weiße Einzelpixel-Stipple auf Robe/Kapuze/Krone; (3) 15.862 grün-olive Fremd-Pixel (~RGB 61,90,56) mit Dichtezentrum Reihe 2; (5) 0 violette Pixel — Rezept forderte selbst „robe in ivory white", widerspricht K1-Identität F2 (violett/navy/amber-gold). Ok: Krone fest/chunky-low ohne Zacken, Silhouette, Animationskonsistenz 64 Frames, 283 px/Zelle einheitlich. Rezept-Korrektur: deep royal violet + navy Schattentöne, gold/amber Trim, „one large round glowing amber eye with a bright hot core near the front edge of the face", Farbschema auf violet/navy/ivory/amber/gold begrenzt, Dither nur 1–2 px Bänder. Belege: `~/games/.evidence/m11-enemies-humanoid-16/lich/` |
| voidcaller | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 02:57Z (`.../voidcaller/art-director-urteil.md`, Zooms `/tmp/voidcaller-ad/`): (1) Profil dirs 2/6 (Zeilen 3+7, alle Frames) ohne lesbares Auge; (2) Palette komplett Navy/Slate-Grau, kein Violett, kein Amber — Rezept hatte „black-blue/cold cyan" statt K1-Familienfarbe; (3) Checkerboard-Dither auf Ärmeln/Robenfront + Stipple am Rücken; (4) 180 grüngraue Fremd-Pixel; (5) Brust-Sigil creme Raute ohne void/amber-Leuchten. Ok: nichts schwebend, Silhouette stark, 3 Stufen, konsistente Frames. Rezept-Korrektur: rich violet + navy mit 3 Stoffstufen, amber void-Sigil mit Eigenleuchten, Kapuzenöffnung weitet in Seitenansichten (dunkles Auge + Glanzlicht in allen Frames), Dither nur als 1–2 px Bänder. Belege: `~/games/.evidence/m11-enemies-humanoid-16/voidcaller/` |
| scarecrow | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 03:04Z (`.../scarecrow/art-director-urteil.md`): K1-Identität trifft das Rezept (Stroh/Sackleinen, Knopfaugen, keine Metall-Rüstung) — Problem ist die Ausführung: (1) Knopfauge in dir2/dir6 nur 3–4 px kontrarmer grauer Fleck, Front stattdessen Anime-Augen mit Nase; (2) flächiges Speckle (Mantel/Kopf/Stiefel), Wurzel: px=512 → Ist 277 nicht-ganzzahlig gemischt; (3) rote „Wund"-Fremd-Pixel am Kiefer dir2; (4) 1–2 px Stroh-Fäden ~50 px aus dem Gürtelseil schießend, zerfranzte 1-px-Zacken; (5) Stroh-Gelb nur in Mini-Büscheln, Gesamteindruck blass grau-weiß. Rezept-Korrektur: warm golden straw-yellow + tan burlap flächig dominant mit 3 sauberen Tönen je Material, ein großes dunkles rundes Knopfauge tief auf der sichtbaren Kopfseite (liest in Front UND Seiten), Stroh als kurze chunky Bündel fest an Ärmeln/Schultern/Brustnaht, Materialfarben strikt getrennt. Belege: `~/games/.evidence/m11-enemies-humanoid-16/scarecrow/` |
| golem | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 03:11Z (`.../golem/art-director-urteil.md`, Zooms `/tmp/golem-ad/`): Rezept trifft K1 (Torfplatten + Moos-Nähte) — Mängel in der Ausführung: (1) Profil dir2 ohne Auge (blasses Ei + graue Platte), dir6 Auge nur blassgelber Fleck; Front stark (Amber-Augen, Brow). (2) Stipple auf Unterarm/Schulterplatte + Füße, dunkelrote Einzelpixel auf Kinn/Brust/Hand. (3) Sattgrüne dünne Dreiecks-Klingen an Schulter/Hüfte — wirken abgetrennt, nicht wie Moos. (4) Torf als Blaugrau-Schiefer gerendert → kollidiert mit gargoyle (F3). Ok: Hände klar abgesetzt, Palette diszipliniert (26 Farben), bulky Silhouette, ruhiger Gang. Rezept-Korrektur: „dark warm peat brown earth, chestnut to umber, three brown tones", Moos als soft rounded cushions mit breiter Basis (füllt Fugen, chunky auf Schultern), ein glowendes Amber-Auge in großer dunkler runder Höhle in allen Views, „no thin spikes or blade shapes". Belege: `~/games/.evidence/m11-enemies-humanoid-16/golem/` |
| harpy | 2/5 | **FAIL** → 1 art-begründeter Re-Render (Rezept vollständig korrigiert committet) | Urteil 03:25Z (`.../harpy/art-director-urteil.md`, Zooms `/tmp/harpy-ad/`): (1) gestrecktes Mesh-Teil als salmonroter „Stab" quer über Brust/Profil (R0 F4–7, R6 F4–6, R7 F4–7 — 9/64 Frames, HK4); (2) Einzelpixel-Stipple auf Kopf-Kalotte + Bauch/Flanke; (3) Füße breiiger Klumpen ohne Zehen + dünne rote Fäden; (4) ~10 % Grau-Blau-Fremd-Pixel, Kopf rost-orange, Schnabel salmon statt warm braun/cream. Positiv: Profil-Auge sichtbar (HK1 ok), Flügel gefaltet alle Frames ohne Farbsprünge, 3 Stufen, Chibi-Silhouette. Rezept-Korrektur (in der bereits revidierten Fassung ergänzt): Schnabel kurz und fest flach an der Gesichtsvorderseite (streckt sich nie vom Kopf weg), zwei getrennte Beine mit Dreizehen-Füßen als feste Formen, glatte ununterbrochene Farbflächen, strikt warme braun-grün/cream-Palette mit dunkelbrauner Kontur. Belege: `~/games/.evidence/m11-enemies-humanoid-16/harpy/` |
| abom | 2/5 | **FAIL** → 1 art-begründeter Re-Render (Rezept vollständig korrigiert committet) | Urteil 03:41Z (`.../abom/art-director-urteil.md`, Zooms `/tmp/abom-ad/`): Front-Reihe erfüllt Identität gut (asymmetrische Augen, flache Naht-Stickerei, 2 dicke Beine — Bein-Fix griff). Muss: (1) Profil R2/R6 ohne lesbares Auge (Grau-Blau-Schatten-Flecken + roter Wulst); (2) 44,3 % Einzelpixel-Stipple (726.837/1.641.786 opake px); (3) ~18 % kühle Grau-Blau-Töne (gebackene AO-Schatten, keine Flesh-Farben); (4) dünne 1–3 px Nadel-Stäbe in fast allen Frames (Rig-Hilfsgeometrie); (5) Rücken/Profile fast weiß-rot gefleckt. Rezept-Korrektur: FlatToon-Albedo nur mit 3 warmen Flesh-Stufen + dunkler Naht + pale pink, keine kühlen Grau/Blau-Töne, Kopf dreht in Profilen ~15–20° mit (Auge bleibt sichtbar), nichts Dünnes/Nadelartiges, Near-White-Patchwork zugunsten pale pink gesenkt. Belege: `~/games/.evidence/m11-enemies-humanoid-16/abom/` |
| gargoyle | 2/5 | **FAIL** → 1 Re-Render (2. Pass, Rezept-Korrektur committet) | Urteil 03:27Z (`.../gargoyle/art-director-urteil.md`, Zooms `/tmp/gargoyle-ad/`): (1) Profil-Auge: r2f5 gar kein Auge (verwaschen), r1f0 nur Strich ohne Augapfel, nur r6f0 grenzwertig; (2) dichte Einzelpixel-Felder auf Wangen/Hals/Rücken/Armen/Schienbeinen; (3) Palettenbruch ok (14 Farben); (4) Schwanzspitze in r2f5/r6f0 als 2–3 getrennt schwebende Klumpen, r0f5 linker Flügel als dünner herabhängender Streifen; (5) Stein-Rampe PIXELIDENTISCH mit golem (107,124,134/78,95,110/58,74,92/42,53,71/6,7,12) — keine F3-Abgrenzung. Ok: Front-Gesicht (Brauenband, dunkle Augen, Grinsemaul), Kontur, Licht, Pixeldichte. Rezept-Korrektur: warme Beige-Grau-Rampe mit Braunstich statt Blaugrau (+ klare Abgrenzung zu golem/gargoyle in K1), kurzer dicker durchgehend verbundener Steinschweif, beide Flügel fest am Rücken, großes rundes hellblaues Auge mit dunkler Pupille in jeder Seitenansicht, glatte Flächen/Dither nur als 1–2 px Band. Belege: `~/games/.evidence/m11-enemies-humanoid-16/gargoyle/` |

## K4 — Bilanz (Karte #15940)

**Abschlussstand (04:00Z, Abschlussbudget Supervisor — Lane wird hier beendet):**

- **K1 (#15937, done):** 16/16 Typ-Rezepte committed + schema-valide (Familien-Commits a77a8e30/7ccedb52/f59f1580/2f6fd50f), commit-gate PASS. Familien-Archetypen unangetastet.
- **K2 (#15938, done):** 1. Pass **16/16 done-Belege** (gestaffelt, je 1 Job aktiv, Belege `~/games/.assetforge/done/<id>/` + Kopien `~/games/.evidence/m11-enemies-humanoid-16/<typ>/`). Ist-px-Drift 274–334 bei Request 512 (INFRA bestätigt, Lead-Hebel). Transiente Worker-Fails: banshee-5696 (KeyError, Retry ok), harpy-5d2f + abom-2f67/d481 (NOT_ANIMATED). Abom erst nach begründetem Rezept-Fix („humanoid ogre" statt „abomination") animierbar — Lehre notiert.
- **K3 (#15939, done):** 1. Pass 16/16 von art-director-Instanzen geurteilt (Tabelle oben; bogzombie 3, cultist 3, knight 2, imp 2, skeleton 3, ghoul 3, wraith 3, banshee 2 = FAIL mit Lehre + je EIN Re-Render mit Rezept-Korrektur; Rest-Noten siehe Tabelle/Commits der Parallel-Sessions). 2. Pass: bogzombie-553f + cultist-8a78 done, knight-9711 lief bei Lane-Ende noch (Beleg folgt automatisch in done/).
- **K4 (#15940):** diese Doku + .lane-done.

**Offene Punkte (nicht mehr in dieser Lane, Bedarf für Folgelane/Lead):**
1. **2. Pass abschließen:** knight-9711 (lief 03:55Z noch) + Re-Renders für imp/skeleton/ghoul/wraith/banshee (Rezepte korrigiert und committed: 9a0f5c99, 21fb4bd8, dc76ee10, b42e7bf2, 6a67eed7) + je art-director-Abnahme ≥ 4.
2. **INFRA Schmiede:** (a) px-Drift 512→274–334 (sheet_post.py/blender_pixel_sheet.py, Lead-Hebel); (b) NOT_ANIMATED-Rig-Grenze für monsterhafte/gefiederte Humanoid-Beschreibungen — Rezept-Wording „humanoid ogre" half abom, harpy brauchte 1 Retry; (c) transienter Worker-Crash KeyError 'description' bei intaktem Job (banshee-5696).
3. **Mehrfach-Session-Koordination:** 3 Sessions (Versuch 1/2/3) arbeiteten dieselbe Lane; Duplikat-Protokoll („wer zuerst submitted, gewinnt", fremdes Duplikat aus Queue entfernt) funktionierte, kostete aber ~3 Jobs Doppel-Reviews. Empfehlung: Lane-Claim im Dispatch erwähnen, Heartbeat statt Runner-Weg-Annahme.
4. **Fremde Reste im Worktree:** untracked `zz/` (nicht von dieser Lane angelegt, nicht committet — Merge-Job bitte nicht übernehmen).
5. **GLB:** liegen nur in `~/.assetforge/done/<id>/model.glb`, nicht im Repo (Briefing eingehalten).

| Typ | 1. Pass | 2. Pass (Re-Render) | Endnote |
|---|---|---|---|
| bogzombie | 1. Pass FAIL 3/5 → **2. Pass 553f done** 03:43Z (255 s, Ist-px 263) → 2. Pass **FAIL 3/5** (Speckles nicht behoben: 4,39 % Einzelpixel; Olivbraun nicht etabliert — blass-cremegrün; ferne Hand abgetrennt, Stoffzacken poppen; Positiv: Profil-Auge lesbar) | Re-Render-Limit erreicht (max. 1 je Typ) | **FAIL 3/5** — Lehre für Look-Pass: Olivbraun als Haut-Grundton statt Creme+Grün, Speckle in Kantenbänder, Hände/Arme volumetrischer |
| cultist | FAIL 3/5 (Profil-Gesicht, Fremdfarben, Speckles, Violett zu schwach) | offen | — |
| knight | 1. Pass FAIL 2/5 → **2. Pass 9711 done** 04:10Z (290 s, Ist-px 284, Belege `~/games/.evidence/m11-enemies-humanoid-16/knight-r2/`) | 2.-Pass-Abnahme läuft | — |
| imp | FAIL 2/5 (Speckles, Flügel nicht gefaltet, Profil-Auge) | offen | — |
| skeleton | FAIL 3/5 (Speckles Knochen, Profil, Rippen mottelig) | offen | — |
| ghoul | FAIL 3/5 (Stipple, Patch-Kanten, Ausläufer) | offen | — |
| wraith | FAIL 2/5 (Profil-Auge fehlt, Speckle, Farbe entstättigt, Schweif-Finne, Fuß) | offen | — |
| banshee | FAIL 2/5 (Profil-Auge fehlt R3/R4, Speckle, creme statt grün, Fuß-Ausläufer, Silhouetten-Sprünge) | Rezept korrigiert (Grün bleibt K1-Identität, Sättigung Hue~150, Augen frontal/solid, Robe-Tail konstant) | — |
| witchling | FAIL 2/5 (Profil-Auge R2/R6, Stipple, Palettenbruch: grün statt Violett/Amber) | Rezept korrigiert (3 Violettstufen, amber-Brosche, Kapuzenöffnung in 90°, Flat-Fills) | — |
| lich | FAIL 2/5 (Profil-Auge R2 nur Punkt, Stipple, 15.9k grüne Fremd-Pixel, 0 Violett — Rezept forderte ivory statt K1-Violett) | Rezept korrigiert (deep royal violet + navy Schatten, gold/amber Trim, glowendes amber-Auge an Profil-Vorderkante, Farben auf violet/navy/ivory/amber/gold begrenzt) | — |
| voidcaller | FAIL 2/5 (Profil-Auge dirs 2/6 fehlt, Palette navy/slate statt Violett+Amber, Checker-Dither, grüngraue Fremd-Pixel, Sigil ohne Leuchten) | Rezept korrigiert (rich violet + navy, 3 Stoffstufen, amber void-Sigil mit Eigenleuchten, Kapuzenöffnung in 90°, Dither nur Bänder) | — |
| scarecrow | FAIL 2/5 (Profil-Knopfauge kontrarm, flächiges Speckle durch Misch-Pixeldichte, rote Fremd-Pixel am Kiefer, franzende Stroh-Fäden, Stroh-Gelb nur Mini-Büschel) | Rezept korrigiert (golden straw-yellow dominant, Knopfaugen tief/leistark in allen Views, chunky Strohbündel, 3 Töne je Material) | — |
| golem | FAIL 2/5 (Profil-Auge R2 fehlt, Stipple + rote Einzelpixel, sattgrüne Moos-Klingen schweben, Torf als Schiefer-Grau statt Braun) | Rezept korrigiert (dark warm peat brown 3 Töne, Moos als breite Polster, amber-Auge in dunkler Höhle, keine dünnen Klingen) | — |
| harpy | 5d2f failed (NOT_ANIMATED) → b2c3 FAIL 2/5 (salmon Streckstab über Brust/Profil R0/R6/R7, Kopf-Stipple, breiige Füße ohne Zehen, Kopf rost/schnabel salmon statt warm braun/cream) | Rezept vollständig korrigiert (Beine/Vogelfüße fest, Arme = Flügel, Schnabel kurz flach anliegend, glatte Flächen, strikt warm braun-grün/cream + dunkelbraune Kontur) | — |
| gargoyle | FAIL (zwei parallele Urteile: 2/5 dieser Versuch 03:27Z + 3/5 Live-Session 03:2xZ, beide FAIL — Profil-Auge unlesbar, flächiges Speckle/„Verwitterungs-Streu", schwebende Schwanz-Brocken, Flügel über Schulterlinie, Stein-Rampe pixelidentisch mit golem) | Rezept korrigiert (warm beige-grau mit Braunstich statt Blaugrau, kurzer dicker durchgehender Schwanz, Flügel straff unter Schulterlinie, großes hellblaues Auge mit Pupille in allen Views) | — |
| abom | 2f67 failed (NOT_ANIMATED) → d481 failed (NOT_ANIMATED, altes Rezept) → **6c58 FAIL 2/5** (Profil-Auge R2/R6 verdeckt, 44,3 % Einzelpixel-Stipple, ~18 % kühle Grau-Blau-Schatten-Fremdfarbe, dünne Nadel-Stäbe als Rig-Artefakte, Rücken fast weiß-rot statt fleischrot) | Rezept vollständig korrigiert (flat toon: 3 warme Flesh-Stufen + Naht + pale pink, keine Grau-Blau-Töne, Kopf dreht in Profilen mit, nichts Dünnes/Nadelartiges, weniger Near-White-Patchwork) | — |

(offen: Bilanz + offene Punkte nach Lane-Abschluss)

**Hinweis Belege bogzombie:** `bogzombie-r2/` (dieser Versuch) und `bogzombie-v2/` (Live-Session) sind byte-identische Koppen
desselben Jobs 553f (md5 albedo 3dda1cb8, contact 785d5293); das 2.-Pass-Urteil liegt als einziges in
`bogzombie-r2/art-director-urteil-2pass.md`.

**Übernahme Versuch 3 (01:48Z) → Rückzug Versuch 3 (02:10Z):** Versuch-1-Session ist LEBEND (andere Sandbox, daher nicht in
dieser Prozessliste): Commit-Kadenz 697d8618 (01:44) → 1475c364 (01:59) → bf73700e (02:04) → banshee-5696 submit (02:06)
mit echten Renderdaten; sie behandelt Versuch-3-Submits als „Versuch 2" und entfernt Duplikate sauber (9044 entfernt,
3304 behalten). Nach dem Supervisor-Steer 01:23Z („Versuch 1 übernimmt verbindlich weiter") zieht sich Versuch 3 zurück,
um Kollisionen zu vermeiden (Muster wie Versuch-2-Rückzug ab44bc84). **Beiträge Versuch 3, committet und für Versuch 1
nutzbar:** knight-Rezept-Korrektur nach art-director-FAIL 2/5 (9a0f5c99: closed great-helm + blauer Augspalt visible from
every angle, Tabard clearly visible from the front, Kite-Shield als vertikaler Streifen in Seitenansichten); imp-Rezept-
Korrektur nach 2. art-director-Urteil FAIL 2/5 (21fb4bd8: Speckles-Null-Klausel, dunkles Auge pro Seite + Highlight,
Flügel gefaltet in ALLEN Frames + konsistente Membranfarbe, glatte Stirn, Stummelschwanz nahtlos); skeleton-Urteil
art-director FAIL 3/5 (Speckles auf Knochen, Profil-Gesicht unlesbar, Rippenbänder mottelig — Korrektur-Empfehlung:
„solid flat fill + skull keeps strong carved face features in profile: large dark round eye socket + protruding jaw",
Belege inkl. Zooms in `~/games/.evidence/m11-enemies-humanoid-16/skeleton/`). Kein GLB im Repo. #15939 bleibt in `doing`
bei Versuch 1.

**Rückzug Versuch 2 (01:33Z):** Nach dem Supervisor-Steer (Koordination 01:23Z) zieht sich Versuch 2 aus K2/K3 zurück.
Eigenes Duplikat imp-3d4d aus der Queue entfernt; Versuch 1 fährt fort (imp-fdec läuft). Hinterlassen: art-director-Urteil
knight (wird nach Eingang nach `~/games/.evidence/m11-enemies-humanoid-16/knight/art-director-urteil.md` geschrieben,
ohne Repo-Berührung) + Prophylaxe-Commit ce83d39e (Profil-Klausel in 14 Rezepte) und cultist-Korrektur b3f3d4de.

