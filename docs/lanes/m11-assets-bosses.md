# Lane m11-assets-bosses — A3 Teil 1: die 6 Bosse als HD-2D-Schmiede-Rezepte

Stand: 2026-11-29. Auftrag: A3 Teil 1 aus Plan v2 — 6 Bosse als Rezepte + Produktion über die
Asset-Schmiede, gleiche Pipeline und Stil wie A1 (m11-assets-figures: gedrungen, großer Kopf,
klare Silhouette, hell, "Erste Lehren"). after: m11-sight. Ergebnisse bleiben **Vorschau** —
keine Integration (public/v2/) ohne Dom-Freigabe; Sheets werden NICHT ins Repo kopiert.

Board: #15503 (K1), #15504 (K2), #15505 (K3), #15506 (K4), #15507 (K5).
Belege: `~/games/.evidence/m11-assets-bosses/`. Temp: `~/tmp/m11-assets-bosses/`.

## K1 — v1-Referenz + Muss-Merkmale

Quellen (nur gelesen, nicht geändert): `src/gfx/gen-bosses.ts` (v1-Silhouetten 56–96 px, je 3 Frames
Ruhe/Atmen/Wind-up), `src/data/bosses.ts` (Namen, Mechaniken). Beleg: v1-Boss-Kontaktbogen
`~/games/.evidence/m11-assets-bosses/v1-bosses-contact.png` (4×, Palette-getreu gerendert; Renderer-Skript
in `~/tmp/m11-assets-bosses/render-bosses.mjs`, arbeitet nur lesend).

| Boss (id) | v1-Größe | Mechanik | Muss-Merkmale (2–3) | Biped-Rig? |
|---|---|---|---|---|
| moor_queen | 56×56 | Sprünge, Landungs-Schockwelle, Gift-Pfützen | ① plumper, breiter Moor-Kröten-Körper mit Warzen ② goldene Krone ③ weites Grinser-Maul mit Zähnen, Stummelbeine | **NEIN** — Vierbeiner/Kröte, kein Humanoid → Rezept angelegt, NICHT produziert (Befund B1) |
| bone_lord | 64×64 | Skelett-Ringe, Knochen-Bumerang | ① goldene Krone auf dem Schädel ② dunkelrotes Gewand mit hellem Rippenknochen-Brustfeld + Knochen-Schulterplatten ③ skelettgraue Gliedmaßen, glühende Augpunkte | JA |
| pale_shepherd | 72×72 | Wolfsrudel, Sichel-Schwung | ① fahle graue Woll-Kapuze um den Schädel, Gesicht frei ② fahle, magere Gestalt in dicker grauer Robe ③ Hirtenstab = Waffe/Prop → laut Schmiede-Regel NICHT in der Hand, weggelassen | JA |
| bell_golem | 80×80 | Stampfer, Steinregen | ① riesige goldene Glocke als fester Torso ② kleiner dunkler Stein-Kopf mit glühenden Augen ③ massive Steinarme mit übergroßen Fäusten, dicke kurze Steinbeine, Moos-Akzente | JA |
| coven | 96×96 | Teleport-Wechsel, Feuerstrahlen | ① DREI rote Robengestalten (große Priesterin + 2 kleine) ② spitze Hüte ③ schwebende Feuer-Orbs | **NEIN** — 3 Subjekte, Schmiede-Regel "one subject" → Rezept angelegt, NICHT produziert (Befund B2) |
| hollow_king | 96×96 | 3 Phasen, Dornenring | ① hoher knochiger König mit goldener Krone ② dunkelroter Königsumhang über freiliegendem Rippenkorb ③ skelettgraue Gliedmaßen mit Knochen-Schulterplatten | JA |

Stil-Lehren aus A1 (übernommen, `Wissen/Asset-Schmiede.md`): chibi-artig mit großem Kopf, kein
hängendes/separates Objekt (crasht den Worker), explizite Farbwörter + "three distinct shading tones,
no speckles", A-Pose mit 45°-Armen, offene Hände, Gesicht unbeschattet, einheitlich hellgrauer
Hintergrund. Trigger-Wörter gemieden ("witch" → Hexenhut-Prior).

## K2 — bone_lord + pale_shepherd (Rezepte + Produktion)

Rezepte: `assets/recipes/bosses/bone_lord.json`, `assets/recipes/bosses/pale_shepherd.json`
(im A1-Stil, Humanoid-Biped-Rig, px 96, 8 Richtungen × 8 Frames; Commit a4787aae).
Schmiede-Jobs (status done, `~/games/.assetforge/done/`):

| Boss | Job-ID | Belege |
|---|---|---|
| bone_lord | `20261128-231032-boss-bone-lord-06f9` | `~/games/.evidence/m11-assets-bosses/20261128-231032-boss-bone-lord-06f9/` (contact.png, albedo/normal, preview.gif, model.glb) |
| pale_shepherd | `20261128-231033-boss-pale-shepherd-6711` | `~/games/.evidence/m11-assets-bosses/20261128-231033-boss-pale-shepherd-6711/` (dito) |

Sichtprüfung (Kontaktbögen, 4× vergrößert betrachtet): Muss-Merkmale je Boss erfüllt — bone_lord:
goldene Krone, dunkelrotes Gewand mit hellem Rippenfeld + Knochen-Schulterplatten, skelettgraue
Gliedmaßen mit glühenden Augpunkten; pale_shepherd: fahle Woll-Kapuze mit freiem Gesicht, magere
Gestalt in dicker grauer Robe, kein Stab. Silhouette klar, chibi-Proportionen, 8/8 Richtungen
konsistent. Kein JS-/Worker-Fehler (Jobs endeten status=done).

## K3 — bell_golem + hollow_king (Rezepte + Produktion)

Rezepte: `assets/recipes/bosses/bell_golem.json`, `assets/recipes/bosses/hollow_king.json`
(px 96, 8 Richtungen × 8 Frames; Commit a4787aae). Schmiede-Jobs (status done):

| Boss | Job-ID | Belege |
|---|---|---|
| bell_golem | `20261128-231033-boss-bell-golem-405f` | `~/games/.evidence/m11-assets-bosses/20261128-231033-boss-bell-golem-405f/` (contact.png, albedo/normal, preview.gif, model.glb) |
| hollow_king | `20261128-231033-boss-hollow-king-554b` | `~/games/.evidence/m11-assets-bosses/20261128-231033-boss-hollow-king-554b/` (dito) |

Sichtprüfung: hollow_king — goldene Krone, dunkelroter Umhang über freiliegendem Rippenkorb,
skelettgraue Gliedmaßen mit Knochen-Schulterplatten: alle Merkmale erfüllt. bell_golem — kleiner
dunkler Stein-Kopf mit glühenden Augen, massive Steinarme/Fäuste, kurze dicke Steinbeine,
Moos-Akzente erfüllt; die goldene Glocke ist als fester Torso-Brustteil umgesetzt. Auffälligkeit:
am bell_golem hängen schräge dunkle Splitter-Objekte (Schmiede-Artefakt, "separate objects"),
die v1-Referenz nicht hat — zur Bewertung an art-director (K5) übergeben.

## K4 — moor_queen + coven: Rig-Befunde (keine Produktion)

Beide Bosse passen nicht auf das Humanoid-Biped-Rig der Schmiede. Rezepte sind angelegt
(`assets/recipes/bosses/moor_queen.json`, `assets/recipes/bosses/coven.json`, Commit a4787aae),
Produktion bewusst **unterlassen**, kein Fallback-Sprite gebaut (Briefing-Regel).

| Boss | Befund | Begründung | Optionen (an Dom) |
|---|---|---|---|
| moor_queen | **B1** | Kröte = breiter Vierbeiner ohne Arme; das Biped-Rig (Humanoid, A-Pose, 2 Arme/2 Beine) kann weder Körperform noch Stummelbeine-Bewegung abbilden; ein Walk-Cycle auf Biped würde die Silhouette zerstören | a) Tier-Rig in der Schmiede klären (offene Rig-Frage aus dem Briefing), b) eigenes Kröten-Rezept mit anderem Rig, c) v1-Sprite als Billboard weiterverwenden |
| coven | **B2** | v1 zeigt DREI Subjekte (große Priesterin + 2 kleine Akolythen); Schmiede-Regel "one subject per recipe" — Gruppen-Rezept liefert beim letzten A1-Versuch Absturz/Artefakte, und Orbs als separate schwebende Objekte sind genau das "separate object"-Muster | a) 3 Einzel-Rezepte + Zusammensetzung im Renderer (3 Billboards, Priorität großes), b) Gruppen-Rig, c) v1-Sprite weiterverwenden |

Beide Rezepte sind bewusst im Repo (Dokumentation der gewünschten Optik), aber unproduziert;
die JSON-Beschreibungen folgen dem A1-Stil, damit sie nach Rig-Klärung direkt schmiedbar sind.

## K5 — Abnahme

### Produktion

Ergebnis: **4/6 produziert** (bone_lord, pale_shepherd, bell_golem, hollow_king — je 8 Richtungen ×
8 Frames, px 96, status done in der Schmiede), **2/6 als Rig-Befund** (B1 moor_queen, B2 coven,
s. K4) — Ziel "6/6" damit formal nicht erreicht, aber regelkonform (kein Fallback-Sprite, Befund
dokumentiert). Belegstruktur `~/games/.evidence/m11-assets-bosses/<job-id>/` je Boss:
contact.png (8×8 Kontaktbogen), albedo/normal (Beleuchtung/Normal-Map), preview.gif, model.glb.

### Spritegröße im §10-Budget (V2-HD2D-Leitfaden)

- Billboard: 96 px Basishöhe ≈ 3 m bei 32 Texel/m → 1 Quad (2 Dreiecke) pro Boss; selbst bei
  6 Bossen + Schattenpass vernachlässigbar gegen das 250k-Dreiecke-Budget (Engine-Seite).
- Textur: 96×96 px × 8 Richtungen × 8 Frames = 64 Frames ≈ 0,6 Mio. Texel ≈ 2,4 MB RGBA
  unkomprimiert je Boss; 4 produzierte Bosse ≈ 9,4 MB — klar im 192-MB-Texturbudget
  (Atlas ≤ 2048²: alle 64 Frames eines Bosses passen in einen 1024²-Atlas).
- Anmerkung Dom-Update (28.11.2026, 21:45Z; 128 Texel/m, native Auflösung): px 96 bleibt Basis; Render in
  nativer Auflösung erhöht nur die Billboard-Quadschärfe, nicht die Dreieckszahl.

### art-director-Noten (Erstrunde, gegen v1-Referenz)

| Boss | Note | Urteil | Begründung (Kurzform) |
|---|---|---|---|
| bone_lord | 4 | PASS | Merkmale ✔, Silhouette 96 px lesbar, konsistent; Abzug: grünliche Moos-Sprenkel auf Krone/Schädel (fremdfarben), Speckle-Rauschen Schädelkuppe, leichter Face-Flicker |
| pale_shepherd | 4 | PASS | Merkmale ✔, klare Woll-Silhouette; Abzug: Einzelpixel-Rauschen auf Robe/Wolle, kleines Shard-Fragment an der Robe in Dir 4 |
| bell_golem | 2 | **FAIL** | ① Glocke liest sich als zerrissene gelbe Weste, keine Glocken-Silhouette ② dunkle Splitter-Fremdobjekte in 7/8 Richtungen ("separate objects"-Worst Case) ③ Kopf zu groß statt klein zwischen massiven Schultern |
| hollow_king | 4 | PASS | Merkmale ✔, beste Silhouette der vier; Abzug: gleiche Grün-Sprenkel + Schädel-Rauschen wie bone_lord, rotes Glüh-Fragment an der Brust in einer Seitenansicht |

Tor je Boss Note ≥ 4: **3/4 erfüllt**. bell_golem wird neu geschmiedet (Rezept gehärtet:
"clear bell silhouette, bell mouth rim visible from the front, no shards/blades/spikes, nothing
floating, small head between huge shoulders"; Job `20261128-234640-boss-bell-golem-242a`).

### bell_golem Re-Roll (2. Versuch, Job `20261128-234640-boss-bell-golem-242a`)

art-director-Zweitprüfung: **FAIL, Note 2** — dieselben Defekte wie Erstrunde, ungebessert:
① Glocke liest sich weiter als zerrissenes, moos-/rostfleckiges Tuch (keine Glockenkrone, keine
Lippe, Seiten-/Rückansichten als gestreiftes "Brett" + grauer Keil), ② Fremdobjekt (horizontal
gestreifter Balken ragt in 6/8 Richtungen aus dem Torso — Nachfolger der "Splitter"), ③ Kopf
weiterhin zu groß (fast so breit wie der Glockenabschluss statt klein). Zusätzlich Schachbrett-
Dither-Flecken auf Schultern/Oberarmen. Muss-Merkmale am Sprite: ① FAIL, ② halb (dunkler Kopf +
glühende Augen ja, Größe nein), ③ PASS.

**Schlüssel-Befund (B3):** Das Concept-Bild der Schmiede ist **korrekt** (glatte goldene Glocke mit
Lippe, kleiner Kopf, saubere Silhouette — Beleg `~/games/.evidence/m11-assets-bosses/20261128-234640-
boss-bell-golem-242a/` + `~/tmp/m11-assets-bosses/bell-golem-reroll-concept.png`). Der Verlust
entsteht in der **3D-Modell/Render-Stufe**: die harte Metallform wird zu Tuch-Gelenken ("cloth
draping") und die Glockenlippe/Krone löst sich in separate Geometrie (= die Splitter/Balken). Das
ist dasselbe "separate objects"-Versagensmuster wie bei coven (B2) — bell_golem liegt an der
Rig/Grammatik-Grenze der Schmiede: "hartes ummanteltes Objekt als Torso" wird vom Modellierer
wie Stoff behandelt.

**3. und letzter Versuch** (Regel "gleicher Fehlversuch 3x = Stopp"): Rezept strategisch umformuliert —
Glocke als **getragene harte Metall-Rüstung** ("wearing a giant rigid golden temple bell as heavy
armor, solid hard polished metal shell, NOT cloth, NOT a vest, NOT torn, one single connected body,
tiny head", bewusst OHNE "clapper visible", um das separate-object-Muster nicht zu triggern);
Job `20261129-000727-boss-bell-golem-cd43`. **Ergebnis: wieder FAIL** (Sichtprüfung Kontaktbogen,
4× nearest): Glocke erneut als zerrissenes bronzefarbenes Westen-Tuch, zusätzlich NEU dünne
Draht/Stab-Fremdobjekte, die seitlich aus dem Torso ragen; Steinbody und Kopfgröße besser als
Versuch 2, aber Muss-Merkmal ① unerfüllt. Befunde copied to
`~/games/.evidence/m11-assets-bosses/20261129-000727-boss-bell-golem-cd43/`. Kein 4. Versuch
(Stop-Regel); **formale art-director-Schlussnote: FAIL, 2/5** — Merkmal ① fehlt (Glocke als
ausgefranste Leder-/Stoff-Weste mit gürtelartigem Rand), ② fehlt (Kopf groß, hellgrau, kahl statt
klein/dunkel zwischen den Schultern), ③ teilweise (Draht-/Nadel-Fremdobjekte, Speckle-Auflösung an
Beinen/Füßen); Moos, Augen-Glut und Arm-Proportionen ok. art-director-Pipeline-Empfehlung für B3:
Glocke als separates starres Mesh statt Cloth-Sim binden, Kopf-Skalierung im Concept-Mesh fixieren,
Smooth/Dissolve-Postprozesse deaktivieren. Kein 4. Versuch — eine 4. Runde derselben Pipeline wäre
vorhersehbar gleich.

**Befund B3 (final, an Dom):** 3 Versuche (405f → 242a → cd43) mit je gehärtetem/umformuliertem
Rezept zeigen dasselbe Versagensmuster: Die 3D-Modell-Stufe der Schmiede behandelt "harte
Metall-Ummantelung als Torso" wie Stoff (cloth draping) und löst Glockenlippe/Krone in separate
Geometrie (Splitter/Balken/Draht) auf — während das Concept-Bild jedes Mal korrekt ist. bell_golem
liegt damit an derselben Pipeline-Grenze wie coven (B2, separate Objekte) und moor_queen (B1,
kein Biped-Rig). Optionen: a) Schmiede-Mechanik für harte Torso-Ummantelung klären (Hard-surface-
Modus / Post-Process), b) bell_golem mit vereinfachtem Merkmal schmieden (Steingolem mit goldenem
Brustpanzer statt Vollglocke — Abweichung von v1), c) v1-Sprite (80×80) als Billboard weiterverwenden.

Nachbesserungs-Punkte der 3 PASS-Bosse sind als Debt notiert (Post-Prozess am Billboard reicht laut
art-director, kein Re-Roll nötig; Grün-Sprenkel betrifft bone_lord + hollow_king identisch — likely
material/prompt leak, gemeinsam fixen): gehören zur Integrations-Lane, nicht zur Rezept-Lane.

## K5 — Abschluss (Abnahme-Sheet, final)

| Boss | Job-ID | art-director | Status |
|---|---|---|---|
| bone_lord | `20261128-231032-boss-bone-lord-06f9` | 4, PASS | produziert |
| pale_shepherd | `20261128-231033-boss-pale-shepherd-6711` | 4, PASS | produziert |
| bell_golem | `…-405f` / `…-242a` / `20261129-000727-…-cd43` | 2 / 2 / 2 | **FAIL ×3 → Befund B3** |
| hollow_king | `20261128-231033-boss-hollow-king-554b` | 4, PASS | produziert |
| moor_queen | — | — | **Rig-Befund B1** (Rezept liegt bereit) |
| coven | — | — | **Rig-Befund B2** (Rezept liegt bereit) |

**Lane-Ergebnis:** 4/6 Rezepte produziert (je 8 Richtungen × 8 Frames, px 96, status done),
davon 3/4 mit Note ≥ 4; bell_golem nach 3 Versuchen als Pipeline-Befund B3 geschlossen;
moor_queen + coven als Rig-Befunde B1/B2 dokumentiert (Rezepte im Repo, schmiedbar nach
Rig-Klärung). Ziel "6/6 produziert mit Note ≥ 4" damit **nicht erreicht** — die Gründe sind
Pipeline-Grenzen (B1–B3), nicht Rezept-/Stilfehler; alle Befunde mit Optionen an Dom.
Budget-Prüfung §10: s. oben (≈ 9,4 MB Textur für 4 Bosse, Billboards vernachlässigbar).
