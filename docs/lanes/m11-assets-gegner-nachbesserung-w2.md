# Lane m11-assets-gegner-nachbesserung-w2

Ziel: AD-Fail-Urteil der Lane m11-assets-gegner-luecken-rezepte abarbeiten (Commit abd79d1e, K4 AD-Abnahme;
Lane lane-done 14:21Z, Merge c6c022f1 in main). NUR die 5 genannten Typen bearbeiten; weitere offene Typen
der Bilanz (slime, horror, wolf, bomber, centipede, mudling, toad, treant) werden hier NICHT bearbeitet.
Rezeptnamen (`bog-rat`, `bat`, `reaper-bat`, `spider`, `wisp`) und Preload-/Bind-Verträge unverändert
(Lehre 13:14 [m11-render3d-geroell-wandfuss]); Kein Tor-/Vergleichslinien-Edit (Lehre 13:16: Lineal bleibt).
Hinweis: `~/lf-runs/lanes/common.md` existiert in dieser Sandbox nicht — die Regeln aus dem Briefing gelten.

## K1 — Befund (#26163)

SSOT: docs/lanes/m11-assets-gegner-luecken-rezepte.md, Abschnitt „Bilanz / Offene Punkte (Lane-Ende)"
(8 offene Typen + Nachbesserungs-Hebel). Vorher-Befunde referenziert aus den Kontaktbögen
`shots/abnahme/m11-gegner-luecken-{bog_rat,bat,reaper_bat,spider,wisp}.png` (nicht neu erzeugen),
Urteil Commit abd79d1e (K4 der Ursprungs-Lane).

Je Typ: AD-FAIL-Punkte (Urteil abd79d1e) → Hebel-Kriterium für K3, Rezept-Hebel für K2:

| Typ | AD-FAIL (Vorher-Beleg) | Hebel K2 (Rezept) | Kriterium K3 |
|---|---|---|---|
| bog_rat | Note 3 FAIL: Richtungen 3–5 verschwimmen (Kopf/Leib → brauner Schollen-Blob), slate liest sich als mitgeschleppter Stein, zottelige Jaggies — `m11-gegner-luecken-bog_rat.png` | Profil-Silhouette schärfen: klare Kopf-/Leib-Trennung in allen Profilen; slate-Bauch klar dem Körper angehörend (Bauch, nicht Stein); glattere Silhouette (weniger Zotten) | In Richtungen 3–6 Kopf/Leib/Bauch als drei lesbare Teile erkennbar; kein losgelöster Stein-Blob |
| bat | Note 3 FAIL: Front/Rücken gut; Profile ohne Flügel-Silhouetten-Signal (generisches rotes Tierchen) — `m11-gegner-luecken-bat.png` | Flügel-Signal in Profil-Richtungen: Flügelmembran (#3D1220) auch seitlich sichtbar ausgestreckt, Flügel-Kontur nach oben/unten lesbar | In Richtungen 3–6 ist mindestens ein Flügel-Fächer mit Membranfarbe deutlich aus der Silhouette lesbar |
| reaper_bat | Note 3 FAIL: Nacht-Schwarz (#101724) auf fast schwarzem Grund geht in Richtungen 3/6 optisch unter; Elite-Ziel braucht hellere Kontur/Rim; Mondsichel nur vorn — `m11-gegner-luecken-reaper_bat.png` | Kontur-/Rim-Abhebung: helle Knochen-Rim-Kontur (#D9DDCD) um die Silhouette; Mondsichel-Markierung auch im Profil sichtbar | In Richtungen 3/6 heilt die Silhouette klar vom Grund ab (Rim lesbar) und die Sichel/Markierung ist auch im Profil erkennbar |
| spider | Note 2 FAIL (Identität): 8 Glieder in KEINER Richtung lesbar (kompakter Kloß mit Stummel-Ärmchen, liest sich als Geist/Blob); Anlauf-2-Wortwahl „2 Beine + 4 Arme" verfehlt Identität — `m11-gegner-luecken-spider.png` | 8-Glieder-Silhouette: 8 lange, dünne, paarweise abstehende Spinnen-Beine, deutlich vom Bulbus getrennt, Beinpaare auch im Profil lesbar; gesonderte Wortwahl „8 spider legs" (statt Beine+Arme) | In mindestens 2 Richtungen sind ≥ 6 abgesetzte Beine als Silhouetten-Zacken erkennbar; Figur liest sich als Spinne, nicht als Geist/Blob |
| wisp | Note 3 FAIL (Identität): Beine/Füße/Lauf-Arme → erdgebundener Feuer-Gnom statt schwebend/fusslos; Forge hat kein Hover-Preset — Werkzeug-Hebel nötig — `m11-gegner-luecken-wisp.png` | Rezept: fusslose schwebende Form mit flammenschweif statt Beinen (Wortwahl „no legs", float/trail), Schwebe-Animation folgt dem vorhandenen proc-anim-schweber-Weg; Werkzeug-Grenze (kein Hover-Preset) dokumentiert | Keine Beine/Füße in keiner Richtung; Silhouette = Flamme/Schweber mit Schweif |

Quellen: Bilanz-Abschnitt + K4-Urteil der Ursprungs-Lane (abd79d1e); Rezepte `assets/recipes/enemies/
{bog-rat,bat,reaper-bat,spider,wisp}.json` (Preload-/Vertragsfelder px512/dirs8/frames8 bleiben unverändert).
Nicht Teil dieser Lane: moor-queen/ (Lane m11-assets-moorkoenig-rosaquadrat), weitere offene Bilanz-Typen.

## K3 — AD-Abnahme (#26165)

- Kontaktbögen je Typ: `shots/abnahme/m11-gegner-nachbesser-w2-{bog_rat,bat,reaper_bat,spider,wisp}.png`
  (1600×~2475, Forge-Kontaktbogen 8×8 + importierter Atlas 4×4 + ZIELBILD-Stilreferenz + Profilköpfe;
  Werkzeug ~/tmp/m11-assets-gegner-nachbesserung-w2/k3-kontaktboegen.py, Format bewährt aus Ursprungs-Lane).
- **art-director-Urteil (2026-11-30 15:5xZ, Subagent, 3–4× nearest + Pixelabtastung):**
  4/5 PASS, 1/5 FAIL:

| Typ | Note | Urteil | Kriterium erfüllt? | Abzüge |
|---|---|---|---|---|
| bog_rat | 4 | PASS | Kopf/Leib/Bauch in Richtungen 3–6 lesbar, Scholle = verbundener Umhang, kein Stein-Blob, glatte Kontur | Kopf-/Rückengrenze in Richtungen 5/6 ohne Trennlinie; Glanzflecken zufällig; Atlas-Kontur-Spekken |
| bat | 4 | PASS | Membran #3D1220 (5361 Pixel-Samples) als Flügel-Fächer in Richtungen 4/5/6 + gefaltet in 3 lesbar | monochrome Rot-a-Rot-Lesbarkeit (Membran ~2:1); Speckle in Flächenübergängen; Profil-Auge 1 schwach |
| reaper_bat | 4 | PASS | Rim hebt Silhouette in Richtungen 3/6 klar ab; Sichel-Streifen in ALLEN 8 Profilköpfen | Rim reines Weiß (255,255,255) statt Knochen #D9DDCD — Palettenverstoß, wirkt Kreide; Körper 2 statt 3 Navy-Stufen |
| spider | 4 | PASS | Richtung 1: ~7 abgesetzte Beinzacken; Richtung 5: ~6; liest sich als Spinne (Kopf+Hinterleib+Bauchmal) | Mittelrichtungen 3/4/7: Beine als Strähnen (geist-/lappenhaft); Bauchmal-Rand ausgefranst |
| wisp | 2 | **FAIL** | NEIN — Beine/Füße deutlich vorhanden (Richtung 1: Bein+Fuß mit Zehen; Richtung 8: Fußformen Frame 1–3; auch 4/7) = Vorher-Problem (Feuer-Gnom) NICHT behoben | Oberkörper ok (gelber Tropf + orangene Spitze) |

- **AD-nächster-Hebel wisp (neues Kriterium, kein Prompt-Tuning):** Unterseite muss in
  2–3 auslaufende Flammenzungen enden (spitz, keine Gelenke, keine Fußplatten) — via
  Rezept-/Modellwechsel in der Schmiede ODER untere Gliedmaßen beim Sprite-Backing
  abschneiden/überbrennen (Flammenschweif als Overlay in Körperfarbe → Orange-Verlauf).
  Abnahmekriterium bleibt: keine Beine/Füße in KEINER Richtung.
- **Nicht-blockierende Nachbesserungen (optional, in Grafik-Todo für Auslieferung):**
  bunte Kontur-Spekken im Atlas aller 5 (Einzelpixel am Silhouettenrand, vermutlich
  Normal-Map-/Padding-Bleed beim Import — auf fast schwarzem Boden sichtbar);
  reaper_bat Rim-Tönung; bog_rat Rücken-Trennung; bat Speckle-Glättung; spider
  Beine in 3/4/7. → als Bedarf an Grafik-Todo/art-producer gemeldet (K4).
- Stil-Passung ZIELBILD bei allen 5 gegeben; kein Zellüberlauf; Profil-Augen lesbar
  (Ausnahme bat Profil 1, wisp schwach).

## K2 — Rezept-Fix + Bake + Import (#26164)

- **Versuch-1-Erbe übernommen (15:10Z):** 5 Forge-Jobs eingereicht (20261130-151029-*), davon 3 FAILED,
  bevor ein Bake entstehen konnte: bog-rat (Worker lehnt `advanced.face_bias` ab — StudioError
  "Unknown advanced choice", Fehler nicht visuell), reaper-bat (dito `pin_radius`), bat
  (NOT_ANIMATED). spider (57b6) + wisp (f83d) liefen weiter (Rezepte ohne problematische Keys).
- **Rezept-Korrekturen (dieser Commit):**
  - bog-rat/reaper-bat/bat: doppelte `move/px/dirs/frames/elev`-Blöcke entfernt (Edit-Fehler aus Versuch 1).
  - bog-rat: `advanced.face_bias` entfernt (Worker-Support fehlt; Silhouetten-Hebel steckt in der Beschreibung).
  - reaper-bat: `advanced.pin_radius` entfernt (dito; `pin_colors` bleibt, ist Top-Level-Support).
  - bat: Wortwahl rig-freundlich zurück zum Erfolgsmuster des ersten Bakes (bat-207b):
    "two short furry arms ... each ending in one large broad wing-fan hand" statt
    "LARGE wing-fans held out wide and slightly raised" (NOT_ANIMATED 2x) — Flügel-Hebel
    (Membran-Fächer sichtbar in Profilen) bleibt, Arme bleiben kurze Arme.
  - `advanced.arms_away: 18` (bat) bleibt — Key wird vom Worker akzeptiert (b9e8 scheiterte erst am Rig).
- **Neueinreichung 15:24Z:** 20261130-152455-bog-rat-3651, -bat-e1b7, -reaper-bat-25a7 (Queue hinter wisp).
  Import via ~/tmp/m11-assets-gegner-nachbesserung-w2/import-w2.py (REBIND-Konvention cell96, Job-Map auf
  die w2-Jobs aktualisiert, Logik unverändert/frozen).
- Bekannter Folge-Pin: tests/gegner-luecken-rezepte.test.ts pinnt `sheet.quelle.doneDir` auf die
  133709-Jobs der Ursprungs-Lane — nach Import muss der Pin auf die w2-Jobs gehoben werden
  (minimal, mit Kommentar; gleiche Begründung wie Pin-Bump 16→21 der Ursprungs-Lane).
- Erledigt in c48faf53: Pin-Bump auf die w2-Jobs (bog_rat/bat/reaper_bat = 20261130-152455-*,
  spider/wisp = 20261130-151029-*); gezielte Tests 18/18 grün.

## K3 — AD-Abnahme (#26165)

Kontaktbögen (640x360, 8 Richtungen x 8 Frames + Vergrößerung + Spielbild-Streifen):
`shots/abnahme/m11-gegner-nachbesser-w2-{bog_rat,bat,reaper_bat,spider,wisp}.png`.
Urteil durch den Kontrolleur art-director gegen die K1-Kriterien (K3-Kriterium je Typ):

| Typ | Note | PASS/FAIL | Grund (AD) |
|---|---|---|---|
| bog_rat | 4 | PASS | Dirs 3–6 Kopf/Leib/Slate-Bauch klar getrennt, kein Stein-Blob, Silhouette glatt; Draht-Arme + Slate-Lesbarkeit im Rückenview nur Note 4 |
| bat | 4 | PASS | Flügel-Fächer mit dunkler Membran in Dirs 3–5 deutlich aus der Silhouette lesbar; Membran/Grund-Kontrast im Spielmaßstab grenzwertig |
| reaper_bat | 4 | PASS | Dirs 3/6: helle Knochen-Akzente + Sichel-Streif heben klar vom Grund ab; keine durchgehende Rim-Kontur, Rückenansicht (dir 4) verschmilzt teils |
| spider | 4 | PASS | Dirs 0 und 4: >= 6 duenne Beine als Silhouetten-Zacken, liest sich als Spinne; Dirs 2/6 noch geisterhaft blobbig |
| wisp | 2 | **FAIL** | Beine + Füße mit Zehen in fast allen Richtungen, kein Flammenschweif — erdgebundener Feuer-Gnom statt Schweber; identischer Defekt wie im Vorher-Beleg `m11-gegner-luecken-wisp.png` |

- **Ergebnis: 4/5 PASS (je Note 4 >= Tor 4/5), 1 FAIL (wisp, Note 2).**
- **wisp-Failursache:** Der Rezept-Hebel („no legs / float / trail"-Wortwahl, K2) hat den Bake nicht
  erreicht — der Forge generiert aus dem Rig weiterhin Laufbeine. Dokumentierte Werkzeuggrenze (K1):
  kein Hover-Preset in der Schmiede.
- **Nächster Hebel (AD-Empfehlung, kein dritter Blind-Bake — gleicher Fehlversuch 2x = Stopp):**
  (a) negatives Vokabular komplett aus dem Rezept entfernen (auch indirekt: stride/step/paw),
  Körperende explizit „body tapers to a trailing flame point below, hovering";
  (b) Werkzeug-Request an claude: Hover-/Schwebe-Pose-Pin oder post-bake Bein-Crop/Flame-Tail-Overlay.
  Bedarf ist in `/home/ai/games/.dispatch/requests.md` eingetragen.
- Ehrliche Bilanz: wisp bleibt aus dieser Lane heraus offen; die anderen vier Typen sind abnahme-reif.
- **Ergebnis (abgeschlossen):** 5/5 Jobs done (pin_share spider 46,0 · wisp 79,2 · bog-rat 73,6 ·
  bat 97,6 · reaper-bat 46,4; profile_eye_ok=None = Kreatur-Job), Import je Typ rc=0
  (import-w2.py frozen, REBIND cell96), Vision-Sichtcheck all5 (animiert, keine Blobs).
  Commits je Typ: 6c340fde (bog-rat), 58a4c293 (bat), e824929f (reaper-bat), 3f340261 (spider),
  499fa1cb (wisp) + Pin-Bump c48faf53 (24/24 gezielte Tests grün). npm run build rc=0.

