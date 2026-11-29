# Lane m11-enemies-humanoid-16-repost-urteil (Urteils-Lane, Versuch 2)

Diese Lane schmiedet nicht, ändert keine Sheets/Rezepte und startet keine Re-Re-Render.
Sie urteilt nur über die 45/45 repost-Jobs (Bearbeitung nach adaptive-Paletten-Fix in sheet_post.py).

## K1 Bezugsstand — Mapping Typ → neuestes repost-done-Dir

Scan: `~/tmp/m11-enemies-humanoid-16-repost-urteil/k1-scan.mjs` → Beleg JSON
`~/games/.evidence/m11-enemies-humanoid-16-repost/k1-scan.json`.
Kriterium: `result.json` enthält `repost`-Objekt, Dir-Name `YYYYMMDD-HHMMSS-<jobname>-<hex>`,
neuester Timestamp gewinnt. Scan-Ergebnis: 118 done-Dirs geprüft, **45 repost-Jobs** (passt zur
Briefing-Aussage 45/45), **16/16 Typen gemappt**, keine fehlenden Typen.

| Typ | done-Dir (neuestes repost) |
|---|---|
| knight | 20261129-035021-knight-9711 |
| cultist | 20261129-045757-cultist-f8f1 |
| imp | 20261129-050237-imp-2897 |
| skeleton | 20261129-051105-skeleton-b60e |
| ghoul | 20261129-051534-ghoul-d0a6 |
| wraith | 20261129-052000-wraith-b845 |
| banshee | 20261129-053532-banshee-dad2 |
| witchling | 20261129-054319-witchling-4ca8 |
| lich | 20261129-055353-lich-3ca8 |
| voidcaller | 20261129-081012-voidcaller-8c6b |
| scarecrow | 20261129-061235-scarecrow-29e7 |
| golem | 20261129-061757-golem-32af |
| gargoyle | 20261129-062350-gargoyle-2994 |
| harpy | 20261129-062910-harpy-7d8c |
| abom | 20261129-063810-abom-71e4 |
| bogzombie | 20261129-033716-bogzombie-553f |

Hinweis: `repost` ist ein **Unterobjekt** in result.json (`{"at","snap","old"}`), das Job-`status`
Feld bleibt `"done"` — erster Scan-Anlauf mit `status=="repost"` lief 0/45 leer und wurde korrigiert.
Je done-Dir liegen neues `<name>_albedo.png` + altes `<name>_v1pal_albedo.png` nebeneinander.

## K2 Urteil je Typ (art-director)

**Ergebnis: 9/16 PASS, 7/16 FAIL** (r2: 0/16 PASS — der adaptive-Paletten-Fix hat die
Fehlerklasse (c) bei cultist/witchling/lich und die Mehrzahl der (a)-Fälle behoben).
Beleg: `~/games/.evidence/m11-enemies-humanoid-16-repost/urteile.json` (Struktur wie r2 +
`errorClass` je FAIL), Begründungen je Batch in `urteil-batch1..4.md`, validiert durch
`scripts/m11-humanoid-repost-probe.mjs` (rc=0, 16/16 judged, 0 missing).

FAIL-Liste:

| Typ | Klasse | Note | Befund (Kern) |
|---|---|---|---|
| cultist | (a) | 2 | Kapuze verdeckt Gesicht komplett in dirs 2/6, kein Auge sichtbar |
| ghoul | (c) | 2 | kein einziger Grünton im Sheet (Pixelmessung: 0.0 % Grün), nur Grau/Blaugrau |
| wraith | (a) | 2 | Kapuze = leere weiße Kuppel im Profil, kein Auge in allen Frames |
| banshee | (a) | 2 | Profil-Kopf strukturloses weißes Blob, kein Auge/Augenschatten |
| witchling | (a) | 3 | dir 6: Auge vom Kapuzensaum abgeschnitten (dir 2 ok) |
| lich | (a) | 2 | Krone+Kapuze verdecken Augen im Profil komplett |
| voidcaller | (a)+(c) | 1 | kein Gesicht im Profil; Ember-Orange-Sigil fehlt (0.0 % Orange, Sigil weiß) |

PASS-Liste (Note): knight 4, imp 5, skeleton 4, scarecrow 4, golem 4, gargoyle 4, harpy 5,
abom 5, bogzombie 4. Gargoyle-Rampe (Beige-Grau #F8DFC3/#AC9481) klar ≠ Golem-Rampe
(Peat #5B4640 + Moosgrün #B7E184) — per Pixelmessung belegt. Harpy-"Stab" als Schnabel
bewertet (Dom-Regel): korrekt am Kopf platziert, kein (d)-Abzug.

Methodik: 4 art-director-Batches je 4 Typen, je Typ dir-2/dir-6-Streifen + Kopfzooms
(nearest 2–4×) und Sheet-Übersicht angesehen; Familienfarben zusätzlich per Pixelmessung
(s. K3). Layout- Erkenntnis: im done-`<t>_albedo.png` stehen **Richtungen in Zeilen,
Frames in Spalten** (verifiziert am knight: Zeile 0 = 8 Walk-Frames dir 0; Spalte 0 =
8 Richtungen) — Atlas-Bake nutzt dieselbe Konvention (sheet.json dirsSource/framesSource).


## K3 Fix-Empfehlungen (je verbleibender FAIL-Klasse)

Verbleibend: **(a) × 6** (cultist, wraith, banshee, witchling, lich, voidcaller),
**(c) × 2** (ghoul, voidcaller), **(d) 0**. Keine Re-Render in dieser Lane; Wording-Vorschläge
sind Text, NICHT committet. Schmiede-Werkzeug-Bitten gehören nach `~/games/.assetforge/requests.md`.

### (c) Familienfarben — Beleg, ob der Paletten-Fix greift (Pixelmessung)

Messung (`~/games/.evidence/m11-enemies-humanoid-16-repost/k3-family-colors.json`, Skript
`~/tmp/m11-enemies-humanoid-16-repost-urteil/k3-hues.py`, opake Pixel, Grau < 0.12 Sättigung ignoriert):

| Typ | Violett % | Grün % | Orange % | Kernfarben (Top-Hex) | Urteil (c) |
|---|---|---|---|---|---|
| cultist | 84.9 | 0 | 0 | #926ABE #674B8F | ✓ dunkelviolett, ≠ witchling |
| witchling | 87.0 | 0 | 0 | #7A59B0 + cream #FFFEED | ✓ hellviolett + cream |
| lich | 39.1 | 0 | 14.5 | #6959A7 #CEAE67 (Gold) | ✓ Violett + Gold |
| ghoul | 0 | **0.0** | 0 | #8F959E #5E636D (nur Grau/Blaugrau) | ✗ KEIN Grün |
| voidcaller | 0 | 0 | **0.0** | #3E3E46 #2E2F35 | ✗ Sigil weiß, KEIN Ember-Orange |
| golem (Ref.) | 0 | 17.5 | — | #5B4640 #B7E184 | Referenz-Rampe |
| gargoyle | 0 | 0 | 0 | #F8DFC3 #AC9481 (Beige-Grau) | ✓ ≠ Golem-Rampe |

**Befund:** Der adaptive-Paletten-Fix GREIFT für Violett-Familien (cultist/witchling/lich) und
Trennung gargoyle/golem — er HARMONISIERT aber nur; er ERZWINGT keine Identitätsfarben
(ghoul ohne jeden Grünton, voidcaller-Sigil ohne Orange).

**Fix-Empfehlung (c):** Familienfarben-Pin in `sheet_post.py` (adaptive Palette): pro Familie
eine verbindliche Ziel-Rampe, die in der 40-Farben-Adaption nicht weggeworfen werden darf —
ghoul: Sumpfgrün-Rampe (~#7C8A4C/#5E6B3A + Schlammtöne), voidcaller: Ember-Orange fürs Sigil
(~#E8A33D/#C26E2A als Eigenlicht-Farbe). Alternativ Rezept-Wording mit expliziten Hex-Werten
(unzuverlässiger, da Render-Ergebnis nicht deterministisch einhält). Erwarteter Gewinn:
(c)-Fälle 2 → 0. Danach Re-Post ghoul + voidcaller (keine Re-Render, nur sheet_post).

### (a) Profil-Auge — Wording-Vorschläge (Text, nicht committet)

Alle 6 (a)-Fälle sind Kapuzen-/Schleier-Figuren: das Gesicht verschwindet im 90°-Profil.
voidcaller beweist, dass selbst explizites Wording („one big pale grey eye … stays visible in
every frame including the 90 degree side views“ steht bereits im Rezept) vom Renderer nicht
zuverlässig umgesetzt wird. Vorschläge je Rezept (`assets/recipes/enemies/<t>.json`):

- **cultist:** „the hood opening widens toward the side views so one eye with a pixel highlight
  stays visible in the 90 degree side views; in side views the hood never extends past the cheekbone“
- **wraith:** „in the side views the hood is pulled back above the brow; one dark eye socket with
  a pale glow visible in every frame including both 90 degree side views“
- **banshee:** „the hair veil drapes behind the ear; one dark eye with highlight visible in every
  frame including both 90 degree side views; no hair strands cross the eye“
- **witchling:** „the hood brim ends above the eyebrow in the side views so the big eye is never
  cut off; the eye sits close to the outer edge of the face“
- **lich:** „the crown sits behind the hairline; both glowing eye sockets visible from every
  angle including the 90 degree side views“
- **voidcaller:** Wording bereits maximal explizit und trotzdem FAIL → hier ist Wording-Feinschliff
  keine sichere Karte mehr.

**Wording vs. Vorder+Rück-Modus (Frage an Dom läuft, Lead/Fragen an Dom.md 10:03Z):**
Wording ist billig, wirkt aber nur, wenn der Renderer die Kapuze wirklich öffnet — der
voidcaller-Fall zeigt: nicht verlässlich. Der Vorder+Rück-Modus der Schmiede (Profil gerendert,
als wäre es Frontalansicht) würde (a) strukturell lösen, kostet aber Renderbudget. Empfehlung:
1. Wording-Vorschläge oben als billiger Erstoß für die 5 neuen Fälle,
2. **plus** smithy-seitiges QA-Gate (Befehl nach `~/games/.assetforge/requests.md`, NICHT an Vera):
   „Auge sichtbar in dirs 2/6“ als Check im sheet_post (min. dunkle Augen-Pixel im Kopfbereich
   der Profil-Zellen), damit (a)-Fails nie wieder still durchgehen. Erwarteter Gewinn:
   (a)-Fälle 6 → 0–2, und künftig frühe Erkennung statt Eskalationsrunde.

### (d) Rig-Hilfsgeometrie

0 FAIL — kein Handlungsbedarf. Harpy-Schnabelregel (Dom) hat sich bewährt; gargoyle-Fin
wurde als geklappter Steinflügel korrekt gelesen.

### Empfohlene Reihenfolge für Folge-Jobs
1. Bind-Job: alle 16 `public/v2/enemies/<t>/` neu binden (K4: 16/16 ALT).
2. sheet_post Familienfarben-Pin (c) + Re-Post ghoul/voidcaller.
3. Kapuzen-Wording (a) + Re-Post der 6 (a)-Fälle; smithy-QA-Gate beantragen.


## K4 Repo-Sync-Status

**Ergebnis: 16/16 ALT** — alle `public/v2/enemies/<t>/atlas.png|sheet.json` enthalten die
vor-repost-Version. Ein Folge-Bind-Job muss alle 16 Typen neu binden.

Beleg (Datei-Zeiten, gegenläufig):
- Atlas-Bake-Commits: 15× letzte Änderung an `public/v2/enemies/<t>/` am **2026-11-29T07:32**
  (Commit-Zugriff je Typ via `git log -1`), voidcaller am **08:55** (36b06309, "voidcaller Sheet neu").
- Repost-Neuschreibung `<t>_albedo.png` im done-Dir: **09:37–09:44Z** (mtime je Typ,
  knight/bogzombie 09:37 … voidcaller 09:44) — nach allen Bakes.
- sheet.json-Herleitung verweist teils auf die Forge-Job-IDs, aber die Repost-Bearbeitung
  (adaptive Palette, snap "adaptive (40 colours per figure, ink outline)") überschrieb
  `<t>_albedo.png` in-place; die v1pal-Variante blieb als `<t>_v1pal_albedo.png` liegen.

Methodik-Hinweis: Ein direkter Zell-Pixel-Vergleich (Atlas-128px-Zellen vs. Sheet-Zellen
downgescaled, 12 Zellen je Typ, RMSE) war **nicht diskriminativ** (RMSE 0.16–0.38 beide
Varianten, Verhältnis < 3) — die Bake-Ableitung (Inset, Skalierung, night-Paletten-Retouch)
dominiert den Unterschied alt/neu. Beleg:
`~/games/.evidence/m11-enemies-humanoid-16-repost/k4-sync.json`, Skript
`~/tmp/m11-enemies-humanoid-16-repost-urteil/k4-sync.sh`. Das Zeit-Kriterium (Bake vor Repost-mtime)
ist eindeutig und trägt das Ergebnis.

