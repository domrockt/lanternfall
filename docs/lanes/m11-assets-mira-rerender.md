# Lane m11-assets-mira-rerender — Mira Re-Render nach Rezept-Korrektur (v5)

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-assets-mira-rerender` (Branch
`m11-assets-mira-rerender`). Owner: asset-smith-Präzedenz (Lane-Runner), Kontrolleur: art-director.
Briefing: `.briefs/m11-assets-mira-rerender.md`. Karten: #17543 (K1 Rezept), #17544 (K2 Submit),
#17545 (K3 art-director), #17546 (K4 Test/Doku/.lane-done).

Vorgeschichte (Kontext, nicht eigene Karten):
- `m11-assets-figures` K3: Mira FAIL 3/5 — Hexenhut-Prior („witch"-Trigger), Kegel + Sprenkel;
  Korrektur-Liste in `docs/lanes/m11-assets-figures.md` K3 (Bedarf requests.md 2026-11-29T00:1xZ, Karte #14673).
- `m11-assets-figures-r2`: Mira v3, Hexenhut griff auch ohne „witch" (FAIL 2/5) → Kapuzen-Vokabeln sind
  abdrehbar, aber „Mädchen + rote Kapuze"-Prior sitzt tief.
- `m11-assets-figures-r3`: Mira v4 — Kopf unbedeckt (alle Kapuzen-Vokabeln raus), Job
  20261128-232249-mira-83ec, **Kapuzen-/Kegel-Defekt behoben (PASS)**, aber FAIL 3/5 wegen Albedo-Hautfehlern
  (Salmon-Patches, rote Sprenkel am Kiefer, graue Einzelpixel). Kontrolleur-Empfehlung dort: Albedo-Patch statt
  Re-Render (Backlog-Karte #15916).
- Diese Lane: der vom Briefing beauftragte Re-Render-Weg — **v5-Rezept**, das auf v4 (Kapuzen-Fix bleibt)
  aufsetzt und die verbleibenden FAIL-Punkte (Sprenkel/Patches) direkt im Rezept angeht. Karte #15916
  (Albedo-Patch des v4-Sheets) bleibt unangetastet; bei PASS ≥ 4/5 des v5-Renderings ist sie obsolet
  (Hinweis im K4-Fazit, Karte selbst nicht verschoben — nicht meine Karte).

## K1 — Rezept v5, Diff gegen v4 (#17543)

Datei: `assets/recipes/mira.json` (Claim im Briefing als `assets/recipes/figures/mira.json` — dieser
Pfad existiert nicht; reale Rezept-Datei ist `assets/recipes/mira.json`, nicht fremd beansprucht. Als
Pfad-Abweichung hier dokumentiert).

Diff v4 → v5, nur der Haut-Satz:
- v4: „clean flat warm skin with even tone in warm honey tones, **only a few small freckles**, no dots,
  no red patches, no blush on cheeks or forehead"
- v5: „**smooth even warm honey skin in three flat solid shading tones, clean untextured stylised cartoon
  skin of one uniform warm tone**"

Begründung:
1. **`freckles` ist der plausiblen Sprenkel-Trigger:** r3-FAIL zeigte graue Einzelpixel-Sprenkel auf
   Händen/Armen + rote Sprenkel am Kiefer, obwohl „no dots, no red patches" im Rezept stand — das Wort
   „freckles" aktiviert den Sprenkel-Bild-Prior (gleiche Lehre wie Hexenhut: Verbote überstimmen den
   Prior nicht, positiv genannte Konzepte bleiben aktiv).
2. **Verbots-Klauseln durch positive Alternativen ersetzt** (Lehre aus Karte #15916 / r3-K3): statt
   „no dots, no red patches, no blush" jetzt „one uniform warm tone, clean untextured".
3. Unverändert: Kopf unbedeckt + auburnes Haar (v4-PASS für Kapuze/Kegel nicht riskieren), rotes kurzes
   Cape, gelb-oranges Kleid, Laterne als feste Gürtelschnalle „as part of her dress fabric" (wie v4 ohne
   die explizite „no separate or dangling objects"-Klausel — die Root-Cause des Worker-Crashs war das
   „hanging"-Objekt; v4 lief ohne die Klausel durch, der Test pinnt stattdessen „as part of her dress
   fabric" + kein „hanging"), „no speckles, no noise pixels" im Stoff-Satz (Kael-v2-Beweis),
   px: 512, 8 dirs × 8 frames, move walk, elev 35.

## K3 — art-director-Abnahme (#17545)

**Urteil: FAIL — Note 3/5** (Kontrolleur art-director, 2026-11-29 ~05:2xZ; Prüfmaterial
`shots/m11-assets-mira-contact.png`, `shots/m11-assets-mira-56px-sim@3x.png`, View-Shots
`shots/m11-assets-mira-view-*@3x.png`, 1:1-Albedo; Abnahme-Kopien in `shots/abnahme/`).

| Kriterium | Urteil | Befund |
|---|---|---|
| 1. Kopf: kein Hexenhut/Kegel, auburner Bob unbedeckt | **PASS** | Alle 8 Reihen sauber — **zentraler FAIL der Runden 1–3 (~55–60 %-Kegel) widerlegt** |
| 2a. Gesicht 56-px front | **PASS** | Zwei dunkle Augen + helle Fläche lesbar, clean |
| 2b. Gesicht 56-px side | grenzwertig | Haarmasse dominiert, kein Auge lesbar; blaugraue Einzelpixel im Haar |
| 3a. keine Salmon-Haut-Patches | **FAIL** | Rosa Wangenfleck (diag-Reihe, alle Frames), roter Wangenpunkt an der Haar-/Wangenkante |
| 3b. keine Salmon-Patches Beine | **FAIL** | Lachsfarbener Streifen über dem Stiefschaft (front + row 8) |
| 3c. keine grauen/braunen Einzelpixel auf Händen | **FAIL** | Braune Kontaminationspixel + graue Rand-Sprenkel auf Handrücken (Side-Reihe) |
| 3d. Cloth-Stipple gelbes Kleid | **PASS** | Kael-konsistent, kein Haut-Rauschen |
| 4. Dichte/Palette vs. Kael, 64/64 Zellen, Walk, Laterne fest | **PASS** | Gleiche Konturfarbe/Schattierung, Schnalle fest, kein hängendes Objekt |

Bewertung des Lane-Runners:
- **Abnahme-Kriterium des Briefings „FAIL-Punkte (Hexenhut, Kegel, Sprenkel) explizit widerlegt" ist nur
  teilweise erreicht:** Hexenhut/Kegel (Rezept-Korrektur 1+2 aus `m11-assets-figures.md` K3) sind widerlegt,
  die Sprenkel/Patches nicht. Note 3/5 < 4/5 → Abnahme nicht bestanden.
- **Lehre (4. Datenpunkt): der Haut-Sprenkel-/Salmon-Prior ist prompt-resistent.** Vier Rezept-Varianten
  (v1 „witch", v3 geometrische Kapuze, v4 „few freckles" + Verbote, v5 positive uniform-tone Vokabeln ohne
  jeden Trigger) erzeugen alle Haut-Sprenkel/Salmon-Patches. Der Defekt sitzt im Render-/Finish-Pass, nicht
  im Prompt — dieselbe Klasse wie der Props-Befund „Speckle sitzt im Render-/Finish-Pass, nicht im Prompt"
  (Asset-Schmiede-Lehren, m11-props-moor-recover). Ein 5. Re-Render wäre Regelverstoß (gleicher Fehlversuch 3×
  = Stopp; hier: 4× Prompt-Variation, gleiches Ergebnis) und vom Kontrolleur explizit ausgeschlossen
  („Muss neu: nichts — kein Komplett-Rerender nötig").
- **Korrekturweg laut Kontrolleur: gezielte Albedo-Retouch** (Wangenfleck → Hautbasiston, Salmon-Streifen
  überm Stiefschaft → Hautbasiston, Handrücken-Kontamination entfernen, Side-Auge 1–2 px nachzeichnen) —
  genau der scope der existierenden Backlog-Karte **#15916 (m11-mira-albedo-skin-patch)**. Diese Lane
  fasst die fremde Karte nicht an; Hinweis für den Disponenten: #15916 sollte als Basis das **v5-Sheet
  (Job 20261129-050212-mira-cd18, `~/games/.evidence/m11-assets-mira-rerender/mira_albedo.png`)** nutzen
  statt des v4-Sheets — v5 ist in allen übrigen Kriterien PASS und neuester Stand. Die Retouch-Korrekturen
  sind im art-director-Urteil oben konkret benannt (1–4).
- Sheet-px erneut 278 statt Request 512 (bekannte Drift-Klasse v4/278, Kael/280) — unverändert Lead-Hebel
  `sheet_post.py`/`blender_pixel_sheet.py`.

## K4 — Fazit + Tests (#17546)

- `tests/mira-figures.test.ts` 5/5 grün: pinn ohne Hexenhut-Trigger (`witch|hat|cone|pointed|hood|cowl`),
  ohne Sprenkel-Trigger (`freckl`), positive Haut-Vokabeln, Worker-Sicherheit („as part of her dress
  fabric", kein „hanging"), Sheet-Vertrag (8 dirs × 8 frames, px 512, walk, elev 35), Kael-v2-Beweis-Vokabeln.
- `scripts/m11-mira-figures-probe.mjs`: Kontaktbogen/View/56-px-Sim aus einem Job-Dir (Kael-Muster).
- **Lane endet hier** (Präzedenz r3: FAIL → kein weiterer Render in der Lane). Offen bleibt nur der
  Albedo-Patch (#15916, fremde Karte) gegen das cd18-Sheet.
- Rezept-Ergebnis: `assets/recipes/mira.json` v5 bleibt stehen — Rezept-Seite vollständig korrigiert
  (kein Trigger-Wort), v5-Sheet ist in 5 von 7 Kriterien PASS und damit das beste Mira-Renderings
  (v1–v4: Kapuzen-/Kegel-FAIL bzw. gleiche Haut-FAILs).

Belege: `~/games/.evidence/m11-assets-mira-rerender/` (result.json, mira_albedo.png, mira_normal.png,
mira_preview.gif, mira_contact.png, concept.png); Abnahme-Shots `shots/abnahme/m11-assets-mira-*`.


## K2 — EIN Submit + Belege (#17544)

| Job | Status | Dauer | Schritte | Output |
|---|---|---|---|---|
| 20261129-050212-mira-cd18 | **done** | 256 s | picture 6,0 s · model 104,8 s · finished 40,5 s · rigged 68,6 s · animated 6,1 s | `~/games/.assetforge/done/20261129-050212-mira-cd18/` |

- Worker-Status vorher EINMAL geprüft (05:00Z): Worker lief, Queue leer, ein Cultist-Job (Restposten
  humanoid-16) in Arbeit → Schmiede kapazitätsfrei für einen Submit hinter diesem Job (EIN-Schmiede-Job-Regel
  erfüllt: coven-Lane done, `.lane-done` + Commit c8e26c44).
- Genau **ein** Submit, kein Doppel, kein forge_worker-Fail („hanging"-freies Rezept + feste Gürtelschnalle).
- Belege: `~/games/.evidence/m11-assets-mira-rerender/` (result.json, mira_albedo.png, mira_normal.png,
  mira_preview.gif, mira_contact.png, concept.png).
- Vor-Sicht (Lane-Runner): siehe K3 — Probe-Shots `shots/m11-assets-mira-*`.

## Merge-Ergebnis (2026-11-29)

- **Merge 5861731a** nach main (Branch zuvor auf main rebased — atlas-capacity-512 und world-biome
  waren dazwischen gemergt; einziger Überschneidungs-File war `.opencode/board.json`, die reinen
  Board-Commits der Lane fielen im Rebase weg, Lane-Board wurde nicht über main kopiert).
- Lane-Karten #17543–#17546 als done-Karten **#17846–#17849** ins main-Board übernommen
  (lane #<alt>-Notizen, Merge 5861731a). `.lane-done` ist im Merge-Commit entfernt.
- Kontroll-Verifikation nach Rebase/Merge: tsc rc=0, Suite 3272/3272 (306 Files, 2 Läufe ohne FAIL),
  `npm run build` rc=0, Rezept-Pin `tests/mira-figures.test.ts` 5/5,
  Probe `scripts/m11-mira-figures-probe.mjs` rc=0 (Job 20261129-050212-mira-cd18,
  „OK: 5 View-Shots + Kontakt-Bogen"). Kein Canvas-Screenshot (Asset-/Rezept-Lane, kein Render-Pfad-Change).
- `assets/recipes/mira.json` trägt v5: kein 'freckles', positive uniform-tone Haut-Vokabeln
  („smooth even warm honey skin … uniform warm tone"), px 512 / 8 dirs / 8 frames.
- Offener Folge-Auftrag bleibt Karte **#15916** (Albedo-Retouch Haut gegen das cd18-Sheet) —
  im Merge-Job bewusst nicht angefasst.

