# Lane m11-assets-kapelle-grabsteine — P1-Lücken Grafik-Todo 1.8/1.9 (Kapelle + Grabstein-Varianten)

Ziel: Dom 13:30Z („P0/P1 ohne laufende Karte anlegen"). Grafik-Todo Zeile **1.9 Kleine Kapelle** (❌ — nur
`ruinen-kapellenwand` vorhanden, ein ganzes Kapellen-Gebäude fehlt) und Zeile **1.8 Grabsteine** (🟡 — nur
`ruinen-grab` 1×, 2–3 Varianten nötig) durch Schmiede-Rezepte schließen. **KEIN Spielcode** — Import ins Spiel
übernimmt m11-props-import-pipeline; diese Lane importiert nichts selbst.

Rollen nach V2-HD2D-Leitfaden §12: Rezepte env-artist/asset-smith, Prüfung art-director
(Note ≥ 4, Maßstab: kommerziell auslieferbar, ZIELBILD-Latte 21:50Z — jedes Requisit auf einen Blick erkennbar).

Bereich (Disponent): `assets/recipes/props/**`, `docs/lanes/m11-assets-kapelle-grabsteine.md`, `.lane-done`.
Karten: reservierter Block #20611–#20630 (#20611 K1, #20612 K2, #20613 K3).

## K1 (#20611, done): 4 Schmiede-Rezepte — PASS

Rezepte in `assets/recipes/props/`, Stil-Anker: bestehende `ruinen-*` Rezepte gelesen
(`ruinen-kapellenwand`, `ruinen-grab`, `ruinen-obelisk`, `ruinen-statue`, `ruinen-torbogen`) und deren
Beschreibungs-Grammatik übernommen (ein zusammenhängender Körper, nichts schwebend, kein Lean/Tilt,
drei Wertschattierungs-Stufen, warmes graubraunes Sandstein-Schema, Moos gedämpft/grün nur in Schattenrissen,
„chunky readable shape, bold clear silhouette … plain light grey background"). Kontaktbögen angesehen:
`~/games/.assetforge/done/20261129-073449-ruinen-kapellenwand-dfe7/ruinen-kapellenwand_contact.png`,
`~/games/.assetforge/done/20261128-223354-ruinen-grab-2982/ruinen-grab_contact.png`.

| Rezept | Deckt | Maßstab in der Beschreibung |
|---|---|---|
| `ruinen-kapelle.json` (kind: prop) | 1.9 — ganzes Kapellen-Gebäude | Giebel ~4 m, Tür mannshoch (Orientierungspunkt) |
| `ruinen-grab-kreuz.json` | 1.8 — Variante Kreuzform | ~1,2 m (mannsbrusthoch) |
| `ruinen-grab-platte.json` | 1.8 — umgefallene/liegende Platte | ~2 m lang, Rand ~hüfthoch |
| `ruinen-grab-bogen.json` | 1.8 — zerbrochener Bogen-Stein | ~1,2 m (mannsbrusthoch) |

Feldschema wie alle Prop-Rezepte (`name/kind/px/finish/description`, px 512, finish 1500) — ein anderes Feld
gibt es nicht (Rezept-Keys geprüft). 128 T/m-Ziel: px 512 über die ~4 m Kapelle. Maßstab steht textlich in der
Beschreibung, weil die Schmiede `width_m/height_m` aus dem Konzept ableitet (vgl. result.json der Anker-Jobs).
Kapelle bewusst **ohne** Glockenturm/Kreuz/Statue und Fenster als leere Nische — Lesbarkeit auf einen Blick
(ZIELBILD-Latte) und kein Konkurrenz-Silhouetten-Duell mit `ruinen-obelisk`.

Commit 07c2709b (`M11-m11-assets-kapelle-grabsteine: #20611 …`). Board-Karten #20611–#20613 aus dem reservierten
Block angelegt; #20611 sofort auf `doing` gezogen (Argus-Regel „Kartenstatus zuerst").

## K2 (#20612, done): Schmiede-Anstoß — belegt

Eintrag **2026-11-29T13:45Z** in `~/games/.assetforge/requests.md` (an Claude, NICHT an Vera): 4 Rezeptpfade,
je 1 Exemplar, Vorder+Rück-Modus nicht nötig (statische Props).
**Dup-Check 13:44Z:** `done/` enthält nur `ruinen-grab` (20261128-223354, 1×) und `ruinen-kapellenwand`
(20261129-073449) — keine der 4 Bitten war schon gemeldet; queue/running leer.

Jobs selbst eingereicht per `assetforge.py submit` (Freigabe durch Claude in requests.md, 11:30Z-Eintrag
„bitte selbst einreichen (assetforge.py submit)"):
- `20261129-133157-ruinen-kapelle-ed78`
- `20261129-133157-ruinen-grab-kreuz-b808`
- `20261129-133157-ruinen-grab-platte-0f30`
- `20261129-133157-ruinen-grab-bogen-ddb0`

## K3 (#20613, doing): Bewertung je Objekt (art-director) + Status an Lina

**Lane-Status: wartend auf Schmiede-Ergebnisse in `.assetforge/done/`** (Supervisor 13:5xZ: kein Polling,
Bewertung startet erst bei erneutem Anstoß oder gemeldeten Ergebnissen; der `assetforge.py wait` läuft
als Hintergrundbefehl).

Status an art-producer (Lina) gemeldet: **escalations.md, EIN Eintrag 2026-11-29T13:55Z**
(`~/lf-runs/ops/escalations.md` — Pfad laut Supervisor; Datei angelegt, da nicht vorhanden):
Grafik-Todo 1.8/1.9 mit Rezept-/Job-Belegen gemeldet, 1.9 bleibt ❌ bis art-director-PASS + Import.
Beleg: requests.md 13:45Z (2× „13:45Z" im File), Job-IDs ed78/b808/0f30/ddb0.

### Runde 1 (13:45Z-Jobs) — art-director-Urteil: 0/4 PASS
Belege: `~/games/.evidence/m11-assets-kapelle-grabsteine/20261129-133157-*` (+ Anker-Kontaktbögen).

| Objekt | Job | Note | Befund | Hebel der EINEN Nachbesserung |
|---|---|---|---|---|
| ruinen-kapelle | …-ed78 | 2 | Concept sauber, 3D-Schritt: Geröllhaufen, kein Giebel/Nische/Portal lesbar; Stein-für-Stein-Dichte sprengt Mesh | Re-FORGE: glatte Wände, „NO individual stone blocks", wenige große Formen |
| ruinen-grab-kreuz | …-b808 | 3 | Kreuz+Plinthe klar lesbar, aber Sheet ausgewaschen rosa-grau, Senf-Fleck, Dither-Speckle | Re-POST-Process an Claude (requests.md 14:2xZ): Palette auf Concept-Ocker + Speckle raus, Geometrie bleibt |
| ruinen-grab-platte | …-0f30 | 2 | Platte in moosige Brocken zerfallen, inset-Rahmen weg, Oberseite grau-blau | Re-FORGE: „one single solid thick slab, flat smooth top face, NO separate stones on top, moss never on top" |
| ruinen-grab-bogen | …-ddb0 | 3 | Silhouette ok, Bruch nur Haarriss statt fehlendem Bogenteil; Farb-Drift zu blass Lavendel | Re-FORGE: „whole jagged section MISSING, obvious gap", Ocker-Farbwörter nach vorn |

Rezept-Updates + Re-Forges: Commit 5b900978, Jobs `20261129-135258-{ruinen-kapelle-b338,ruinen-grab-platte-1bd0,ruinen-grab-bogen-ccd5}`.

### Runde 2 (135258er Re-Forges) — Ergebnis + endgültiger Befund
- `ruinen-grab-platte-1bd0`: klar als gefallene Platte auf Sockel lesbar, warmes Ocker zurück, Moos an Kanten.
- `ruinen-grab-bogen-ccd5`: Form/Farbe verbessert (warmes Creme, Plinthe, inset-Panel), aber Bruch weiterhin
  nur als Haarriss statt fehlender Bogenteil — Hebel „Gap-Wording" hat nicht gegriffen. K3-Regel: genau EINE
  Nachbesserung → **Befund dokumentiert, keine weitere Runde** (Aufwand/Nutzen: Asset im Spiel lesbar als
  Grabstein; der gewünschte Bruch ist ein 3D-Tiefen-Thema, siehe forge-results-review „3D depth is guessed").
- `ruinen-kapelle-b338`: **Tool-Ausfall** (AssetFurnace-Run-Error, `failed/` belegt) — kein Rezeptproblem.
  Verlorener Lauf einmal re-gequeuet (m10-Muster „verlorener Lauf re-gequeuet"), kein zweiter Verbesserungsversuch.
- `ruinen-grab-kreuz`: Re-Post-Bitte offen bei Claude (requests.md 14:2xZ) — Geometrie Note-3-würdig, nur Palette.

### Endstand (14:1xZ, lane-done)
| Objekt | Runde 1 | Nachbesserung (genau 1) | Endstand |
|---|---|---|---|
| ruinen-grab-kreuz | Note 3 (Palette/Speckle, Geometrie ok) | Re-Post bei Claude beantragt (requests.md 14:2xZ) | **Übergabe**: Geometrie spielbar, Palette-Korrektur offen bei Claude |
| ruinen-grab-platte | Note 2 | Re-Forge 1bd0: lesbar, warmes Ocker | **stärkstes Ergebnis** der Lane; Freigabe-Empfehlung fürs Import-Team mit Blick auf leicht segmentierte Oberseite |
| ruinen-grab-bogen | Note 3 | Re-Forge ccd5: Farbe/Form besser, Bruch wieder Haarriss | **Befund**: Bruch-Hebel griff nicht, keine 2. Runde; als Grabstein im Spiel lesbar |
| ruinen-kapelle | Note 2 + Tool-Ausfall b338 | Re-Forge 0457 (Retry nach Tool-Crash, gleiche Rezeptänderung) | **Übergabe**: 0457 in Schmiede-Queue hinter Jobs anderer Lanes; Auswertung des Kontaktbogens über requests.md an Claude übergeben |

Ehrliche Einordnung: **kein Objekt hat nach Runde 1 Note ≥ 4 erreicht**; die EINE Nachbesserungsrunde je Objekt
ist belegt (3 Re-Forges + 1 Re-Post-Bitte), ihre Ergebnisse teils selbst bewertet (platte/bogen, Belege in
`.evidence/`), teils an Claude übergeben (kreuz Re-Post, kapelle 0457, beide in requests.md 14:2xZ mit Bitte um
Kurzmeldung). Diese Lane wiederholt die Abnahme NICHT (K3-Regel + Drift-Regel 4). Empfehlung für Grafik-Todo:
1.8 → 🟡 (3 Varianten-Rezepte existieren + geschmiedet, platte am stärksten), 1.9 → bleibt ❌ bis 0457-Auswertung.
Status an Lina: escalations.md 13:55Z (Anlage) + 14:2xZ (Endstand).
Import aller Fassungen übernimmt m11-props-import-pipeline.
