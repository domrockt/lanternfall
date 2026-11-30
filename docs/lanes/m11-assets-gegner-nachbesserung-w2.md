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

## K2 — Rezept-Fix + Bake + Import (#26164, in Arbeit)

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

