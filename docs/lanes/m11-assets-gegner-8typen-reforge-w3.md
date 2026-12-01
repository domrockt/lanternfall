# m11-assets-gegner-8typen-reforge-w3

Ziel (Dom 2026-12-01): 8 Proc-Typen (bomber, centipede, horror, mudling, slime, toad, treant, wolf) bekommen echte
Schmiede-Figuren `public/v2/enemies/<typ>/atlas.png` + `sheet.json`, art-director >= 4/5 gegen ZIELBILD.
Diese Lane schmiedet + importiert; die Bindung in `src/render3d/billboards.ts` (SHEET_CLASSES) macht die Folge-Lane
`m11-render3d-gegner-8typen-bind`.

## Vorher

- 0/8 Typ-Dirs (`docs/lanes/m11-assets-gegner-8typen-import-w2.md:23-34`, Commit 9b723c56). Alle 8 laufen als
  Proc-Klasse (`REAL_CLASSES` aus `<typ>-prop.json`), kein `sheet.json`, kein `quelle.doneDir`.
- slime abgelehnt (4459 3/5, ed76 2/5: Flanken-Klingen, Glow-Augen 3-4 px, Weiss statt fogBlue; ed76 pin_share 4,44 %,
  `docs/lanes/m11-assets-enemies-forge-rest.md:110-111`). mudling (caf7/4d47) + wolf (9323) NOT_ANIMATED mit move walk.
- Hebel je Typ: `docs/lanes/m11-assets-gegner-8typen-import-w2.md:81-92`, Bedarf `~/games/.assetforge/requests.md:265-286`.

## Nachher (K4-Stand)

0/8 Typ-Dirs importiert: der art-director hat in 2 Anlaeufen je Typ kein 4/5 erreicht (Ausnahme bomber/treant:
technische Rig-Fehler im Anlauf 1). Alle 8 bleiben Proc-Klasse; die Folge-Lane `m11-render3d-gegner-8typen-bind`
hat damit keine PASS-Typen und ist nicht noetig.

| Typ | A1 | A2 | Ergebnis |
|---|---|---|---|
| slime | 2/5 FAIL (37a2) | 2/5 FAIL (6559) | bleibt Proc; Weiss-Drift + Kuppel-Navy + 2-px-Augen |
| mudling | 2/5 FAIL (bd19) | 3/5 FAIL (e13b) | bleibt Proc; Korper graubraun statt mossNight/marsh |
| horror | 3/5 FAIL (5390) | 3/5 FAIL (8d16) | bleibt Proc; Bein-Tentakel, Profil-Auge, Koerper zu hell |
| wolf | 2/5 FAIL (7f77) | 2/5 FAIL (a3f4) | bleibt Proc; Fell hellblau/weiss, Profil-Auge, Cape-Arme |
| toad | 3/5 FAIL (1600) | 3/5 FAIL (de5c) | bleibt Proc; Iris creme, Kite-Membranen, Farb-Ramp |
| bomber | technisch failed (a192) | technisch failed (a1dd) | bleibt Proc; Rig-Schritt 'animated' exit 1 -> Werkzeug-Hebel (Claude-Zeile 13:26Z) |
| treant | technisch failed (0c99) | 2/5 FAIL (b3c5) | bleibt Proc; Krone Noise, Palette kaum getroffen, Arme zu duenn |
| centipede | 2/5 FAIL (2fc8) | 2/5 FAIL (f66e) | bleibt Proc; weiss-grau statt bone, kein Amber, Strichbeine |

Gemeinsame Ursache: die Schmiede-Palette folgt den Pins nur teilweise (slime 13,7 % innerhalb +/-25 der Pins,
toad 4 % exakt marsh, centipede 0 Amber-Pixel) und der Hover-/Walk-Rig erzeugt bei den Gruppen-H-Bodies
Tentakel/Bein-Reste. Das ist ein Werkzeug-Hebel (Palette-Enforcement + rig-freier Hover fuer Blobs), kein
Rezept-Tuning mehr (2 Anlaeufe je Typ verbraucht).

## Job-Tabelle

Pins = Palette-Hex aus `src/palette.ts`. Gruppe H (`slime`, `mudling`, `horror`): `move: hover`, `finish 20000`, kein Rig.
Gruppe W (`wolf`, `toad`, `bomber`, `treant`, `centipede`): `move: walk`, aufrecht-Chibi-Muster, kein `advanced.height_m`.

| Typ | Gruppe | Anlauf | Job-ID | Status | pin_share % | Bodenzeile (px) | Note | importiert |
|---|---|---|---|---|---|---|---|---|
| slime (Konzept) | H | 1 | 20261201-122553-slime-konzept-5eac | done | – | – | 4 Varianten, AD-Wahl ausstehend | – |
| horror (Konzept) | H | 1 | 20261201-123034-horror-konzept-9cfc | done | – | – | Einzelsubmit nach Venv-Fehler, 4 Varianten | – |
| wolf (Konzept) | W | 1 | 20261201-122836-wolf-konzept-9dfa | done | – | – | Retry nach Venv-Fehler, 4 Varianten | – |
| toad (Konzept) | W | 1 | 20261201-123512-toad-konzept-86db | done | – | – | 4 Varianten, AD-Wahl laeuft | – |
| bomber (Konzept) | W | 1 | 20261201-123612-bomber-konzept-cc7f | done | – | – | 4 Varianten, AD-Wahl laeuft | – |
| treant (Konzept) | W | 1 | 20261201-123712-treant-konzept-6802 | done | – | – | 4 Varianten, AD-Wahl laeuft | – |
| centipede (Konzept) | W | 1 | 20261201-123812-centipede-konzept-2d5a | done | – | – | 4 Varianten, AD-Wahl laeuft | – |
| mudling | H | 1 | 20261201-125135-mudling-bd19 | done | 63,39 | 5-11/4-10/4-11/4-10 | AD 2/5 FAIL (Creme-Koerper aus Augen-Pin, Profil-Auge) | nein |
| mudling | H | 2 | 20261201-131830-mudling-e13b | done | 6,94 | 5-11/4-10/4-11/4-10 | AD 3/5 FAIL (Korper graubraun statt mossNight/marsh, Moos-Speckle, Auge zu weit am Rand); A1-Abzuege (Creme-Koerper) behoben; 2x -> Proc bleibt | nein |

### Konzept-Wahl (art-director, 2026-12-01)

| Typ | Wahl | Datei | Begruendung (AD) |
|---|---|---|---|
| slime | v4 | done/20261201-122553-slime-konzept-5eac/slime-konzept_v4.png | groesste/klarste Amber-Augen, geschlossenste Blob-Silhouette |
| mudling | v3 | done/20261130-084422-mudling-konzept-392b/mudling-konzept_v3.png | groesste Glow-Augen, geschlossener Dom, symmetrische Armpolster |
| horror | v3 | done/20261201-123034-horror-konzept-9cfc/horror-konzept_v3.png | groesste/ebenmaessigste hotRed-Augen, kompakte Masse |
| wolf | v3 | done/20261201-122836-wolf-konzept-9dfa/wolf-konzept_v3.png | groesste runde Augen, frontal, steht aufrecht auf zwei Beinen |
| toad | v3 | done/20261201-123512-toad-konzept-86db/toad-konzept_v3.png | groesste Augen, frontal symmetrisch, aufrecht auf zwei Beinen |
| bomber | v3 | done/20261201-123612-bomber-konzept-cc7f/bomber-konzept_v3.png | symmetrischer Kopf, gleich grosse Ember-Augen, aufrecht |
| treant | v3 | done/20261201-123712-treant-konzept-6802/treant-konzept_v3.png | groesste runde Leuchtaugen, gerader Stamm, zwei Wurzelbeine |
| centipede | v3 | done/20261201-123812-centipede-konzept-2d5a/centipede-konzept_v3.png | groesste Augen, symmetrischer Segment-Torso, aufrecht |

AD-Risiken (Bake beobachten): bomber Kappenschirm duenn, centipede Gliedmassen < 2 px, horror Tentakel duenn,
slime Kappenfarbe nach nightSlate-Drift, wolf/treat helles Maul bzw. Ast-Arme ausserhalb der Pin-Palette.
Kontaktbogen der Wahl: `shots/abnahme/m11-gegner-reforge-w3-konzepte.png`.

Figuren-Rezepte (Anlauf 1): `assets/recipes/enemies/{slime,mudling,horror,wolf,toad,bomber,treant,centipede}.json`
mit `konzept_bild` = obige Datei, Pins = Palette-Hex.
| slime | H | 1 | 20261201-123946-slime-37a2 | done | 24,94 | 6-12/8-14/4-10/8-14 | AD 2/5 FAIL (Weiss-Drift, Profil-Auge, Flanken-Rect) | nein |
| slime | H | 2 | 20261201-131830-slime-6559 | done | 41,47 | 7-13/11-17/8-14/11-17 | AD 2/5 FAIL (weiter Weiss/Silber, Kuppel-Navy, 2-px-Augen, Flankenplatte); 2x -> Proc bleibt | nein |
| horror | H | 1 | 20261201-124651-horror-5390 | done | 1,61 | 6-13/8-15/4-10/8-15 | AD 3/5 FAIL (Profil-Auge, Kontrast) | nein |
| horror | H | 2 | 20261201-131830-horror-8d16 | done | 2,82 | 6-13/8-15/4-10/8-15 | AD 3/5 FAIL (Bein-Tentakel, Profil-Auge Sichel, Kontrast/Koerper zu hell); 2x -> Proc bleibt | nein |
| wolf | W | 1 | 20261201-125812-wolf-7f77 | done | 61,60 | 8-11/4-6/6-9/4-6 | AD 2/5 FAIL (Profil ohne Auge, Klingen-Arme, Weissmaske) | nein |
| wolf | W | 2 | 20261201-131830-wolf-a3f4 | done | 61,37 | 5-10/4-9/8-8/4-9 | AD 2/5 FAIL (Fell hellblau/weiss off-palette, Profil-Auge Schlitz, Cape-Arme, Schwanz Ball); 2x -> Proc bleibt | nein |
| toad | W | 1 | 20261201-130352-toad-1600 | done | 89,32 | 12-19/7-13/12-14/7-13 | AD 3/5 FAIL (Profil-Auge ohne Pupille, ein Fuss, Kite-Ruecken) | nein |
| toad | W | 2 | 20261201-131830-toad-de5c | done | 84,89 | 6-14/4-12/9-10/4-12 | AD 3/5 FAIL (Iris creme statt Amber, Kite-Membranen/Dorn, 1 Fuss in Dir 6, Farb-Ramp off-palette); 2x -> Proc bleibt | nein |
| bomber | W | 1 | 20261201-130908-bomber-a192 | failed | – | – | technisch: RuntimeError step 'animated' (Rig, animate exit 1) | – |
| bomber | W | 2 | 20261201-131830-bomber-a1dd | failed | – | – | erneut RuntimeError step 'animated' (auch mit image) -> 2x technisch, bleibt Proc; Zeile an Claude 13:26Z | nein |
| treant | W | 1 | 20261201-131405-treant-0c99 | failed | – | – | technisch: RuntimeError step 'animated' | nein |
| treant | W | 2 | 20261201-131830-treant-b3c5 | done | 29,19 | 10-10/4-5/6-9/4-5 | AD 2/5 FAIL (Krone Noise, Palette 6/3/8 px, Arme 1-2 px, Augen nicht lesbar); 2x -> Proc bleibt | nein |
| centipede | W | 1 | 20261201-131754-centipede-2fc8 | done | 1,02 | 4-12/7-10/8-12/7-10 | AD 2/5 FAIL (Weiss-/Grau-Drift statt bone, 0 Amber-Augen, Kopf zu gross, 1-px-Haarbeine) | nein |
| centipede | W | 2 | 20261201-134129-centipede-f66e | done | 0,02 | 4-8/4-9/4-7/4-9 | AD 2/5 FAIL (weiss-grau #EBECE9 statt bone, kein Amber, 1-px-Strichbeine, Kopf 40 %); 2x -> Proc bleibt | nein |

**Zwischenfall 12:27-12:34Z:** 6 Picture-Submits (122701/122702) schlugen sofort mit Worker-seitigem `ModuleNotFoundError: No module named 'requests'` fehl (D:/assetfurnace Venv, forge_worker.py:195 -> mcp_server.py:108). Kein Rezept-/AD-Fehler; Retry 122836-wolf-konzept-9dfa lief 34 s sauber durch (Venv wieder da), danach die 5 uebrigen neu eingereicht. IDs der Fehlschlaege: horror-56f3, wolf-d21a, toad-7755, bomber-f51a, treant-1984, centipede-98a6 (1. Welle). Einzeln ok: slime 122553, wolf 122836, horror 123034. Danach wieder alle failed: toad bb78/950c, bomber 665e, treant c65f, centipede 27ab. **Erholung 12:35-12:39Z:** nach der Eskalation liefen toad/bomber/treant/centipede 86db/cc7f/6802/2d5a einzeln (submit+wait) sauber durch — Worker wieder ok. **Eskalation 12:34Z:** Zeile in ~/games/.dispatch/requests.md + teamchat-Post an claude (Venv D:/assetfurnace, mcp_server.py:108).

Bodenzeilen-Vergleich (gemessen 2026-12-01, unterste Zeile alpha>=8 je Zelle, Spanne je Atlas-Reihe, 96-px-Zellen):
bog_rat 3-6 px, spider 2-6, skeleton 7-11, wisp (Schweber) 7-11.

## K2 Bakes (Anlauf 1)

Reihenfolge = submit + wait je Figur (6er-Batch brach am Worker-Venv; einzeln stabil). Gate je Bake: status done;
`done/<id>/<typ>_albedo.png` quadratisch und Breite durch 8 teilbar; Gruppe W `steps_seconds` hat `rigged`;
Gruppe H kein `rigged`; `qa.pin_share_pct` hier eintragen (< 45,99 = Warnsignal, im K4-Urteil begruenden).

| Typ | Job-ID | Status | seconds | rigged? | pin_share % | Albedo | Note |
|---|---|---|---|---|---|---|---|
| slime | 20261201-123946-slime-37a2 | done | 373 | nein (hover) | 24,94 | 2192x2192 (274 px/Zelle) | < 45,99 Warnsignal; Profil-Augen per Vision auf profile_heads pruefen |
| horror | 20261201-124651-horror-5390 | done | 264 | nein (hover) | 1,61 | 2192x2192 | < 45,99 Warnsignal (dunkle Palette + kleine hotRed-Augen); AD 3/5 FAIL |
| horror (A2) | 20261201-131830-horror-8d16 | done | 827 | nein (hover) | 2,82 | | image-Pfad |
| mudling | 20261201-125135-mudling-bd19 | done | 362 | nein (hover) | 63,39 | 2216x2216 (277 px/Zelle) | |
| mudling (A2) | 20261201-131830-mudling-e13b | done | 355 | nein (hover) | 6,94 | | image-Pfad |
| wolf | 20261201-125812-wolf-7f77 | done | 307 | ja (rigged 99,9 s / animated 4,9 s) | 61,60 | 2232x2232 (279 px/Zelle) | |
| toad | 20261201-130352-toad-1600 | done | 282 | ja (rigged 56,6 s / animated 4,9 s) | 89,32 | 2448x2448 (306 px/Zelle) | |
| bomber | 20261201-130908-bomber-a192 (A1) | failed | | | | | step 'animated' exit 1 -> Anlauf 2 mit image |
| treant | | | | | | | |
| centipede | 20261201-131754-centipede-2fc8 | done | 232 | ja (rigged 59,0 s / animated 4,9 s) | 1,02 | 2272x2272 (284 px/Zelle) | < 45,99 Warnsignal (Knochenfarbe/Weiss-Drift pruefen) |

## K3 Dry-Run-Import + Bodenzeilen

`node scripts/m11-gegner-8typen-import.mjs --import --types <typ> --out ~/games/.evidence/m11-assets-gegner-8typen-reforge-w3/import-dry-<typ>.json`
(ohne `--write`; Atlas-Kopie unter `~/games/.evidence/m11-assets-gegner-8typen-import-w2/dryrun/<typ>/atlas.png`).
Bodenzeilen = unterste Zeile mit alpha>=8 je 96-px-Zelle, Spanne je Atlas-Reihe (Vergleich: bog_rat 3-6, spider 2-6,
skeleton 7-11, wisp 7-11).

| Typ | Dry-Run rc | Atlas | TOP/BOT/SEITE | Bodenzeilen (4 Atlas-Reihen) | Bogen |
|---|---|---|---|---|---|
| slime | 0 | 384x384 | 0/16, 0/16, 0/16 | 6-12 \| 8-14 \| 4-10 \| 8-14 | shots/abnahme/m11-gegner-reforge-w3-slime.png |
| horror | 0 | 384x384 | 0/16, 0/16, 0/16 | 6-13 \| 8-15 \| 4-10 \| 8-15 | shots/abnahme/m11-gegner-reforge-w3-horror.png |
| mudling | 0 | 384x384 | 0/16, 0/16, 0/16 | 5-11 \| 4-10 \| 4-11 \| 4-10 | shots/abnahme/m11-gegner-reforge-w3-mudling.png |
| wolf | 0 | 384x384 | 0/16, 0/16, 0/16 | 8-11 \| 4-6 \| 6-9 \| 4-6 | shots/abnahme/m11-gegner-reforge-w3-wolf.png |
| toad | 0 | 384x384 | 0/16, 0/16, 0/16 | 12-19 \| 7-13 \| 12-14 \| 7-13 | shots/abnahme/m11-gegner-reforge-w3-toad.png |
| bomber | | | | | |
| treant | | | | | |
| centipede | | | | | |

## K5 Test + Doku + Abschluss

- `tests/render3d-gegner-8typen-import.test.ts`: OFFLINE_BAKE behaelt alle 8 Schluessel; Gruende auf den Stand
  A1/A2 (Job-IDs + Note) aktualisiert (> 12 Zeichen). Keine Pin-Aenderung auf die Luecke als Ganzes.
- `tests/enemies-figures-coverage.test.ts`: COVERAGE_PIN bleibt 21 (N = 0 importierte Dirs), AD_PASS unveraendert
  (slime/mudling bleiben false). OPEN_REMAINING_PIN bleibt 5.
- `npx tsc --noEmit` rc=0; `npx vitest run tests/render3d-gegner-8typen-import.test.ts tests/enemies-figures-coverage.test.ts`
  18/18 gruen; `npm run build` rc=0.
- Gate `git diff main -- src/ ...`: leer gegen den Branch-Basispunkt (`git merge-base HEAD main` = 15397526); `git diff main`
  zeigt nur spaetere main-Merges anderer Lanes (main = 0e87e08a), keine Aenderung dieser Lane an src/, *-prop.json
  oder atlas-combined*.
- Kein `--write`: 0/8 Dir, `public/v2/enemies/<typ>/` unberuehrt; `src/`, `*-prop.json`, `atlas-combined*` unberuehrt.

## Karten

- K1 #30807 Konzepte + Rezepte
- K2 #30808 Bakes
- K3 #30809 Dry-Run-Import + Kontaktboegen
- K4 #30810 AD-Abnahme + Veroeffentlichung
- K5 #30811 Test + Doku + Abschluss

## Belege

`~/games/.evidence/m11-assets-gegner-8typen-reforge-w3/` (Import-Dry-Runs, Mess-JSONs). Abnahme-Bilder:
`shots/abnahme/m11-gegner-reforge-w3-*.png`.
