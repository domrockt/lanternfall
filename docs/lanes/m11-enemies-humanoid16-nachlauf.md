# Lane m11-enemies-humanoid16-nachlauf

Anlass: repost-Urteil 9/16 (docs/lanes/m11-enemies-humanoid-16-repost-urteil.md) → 7 FAIL-Typen;
Rebind-Lane (docs/lanes/m11-render3d-humanoid16-rebind.md) hat die 15 PASS-Typen bereits neu
abgeleitet. Diese Lane: Re-Forge der 7 FAIL-Typen mit den neuen Schmiede-Hebeln (Vorder+Rück-Modus
automatisch an, `pin_colors`, QA-Messwerte `result.json → qa`; Claude-Freigabe 11:30Z in
~/games/.assetforge/requests.md) + Re-Derivation nur der neu PASS-Typen.

Karten: #20755 (K1 Rezepte) · #20756 (K2 Submits + QA) · #20757 (K3 Re-Derivation + Hartgate) ·
#20758 (K4 Kurzurteil + Abschluss). Belege nach `~/games/.evidence/m11-enemies-humanoid16-nachlauf/`.

FAIL-Liste (Urteil alt):

| Typ | Klasse | Note alt | Hebel neu |
|---|---|---|---|
| cultist | (a) | 2 | (a)-Wording am Rezeptanfang (Kapuzenöffnung weitet sich seitlich, Kapuze nie über Jochbein) |
| ghoul | (c) | 2 | Färbung ZUERST: „sickly swamp-green skin, olive green (#7C8A4C) all over the body, green skin, NOT grey" + „sickly grey hide"→„swamp-green hide", „darker grey patches"→„darker green patches"; `pin_colors [#7C8A4C,#5E6B3A]` zusätzlich |
| wraith | (a) | 2 | (a)-Wording am Rezeptanfang (Kapuze über Brauen zurück gezogen, Augenhöhle mit Glanz in allen Frames) |
| banshee | (a) | 2 | (a)-Wording am Rezeptanfang (Haarschleier hinter dem Ohr, keine Strähnen über dem Auge) |
| witchling | (a) | 3 | (a)-Wording am Rezeptanfang (Kapuzensaum endet über der Augenbraue, Auge an der Außenkante) |
| lich | (a) | 2 | (a)-Wording am Rezeptanfang (Krone hinter der Haarlinie, beide Augenhöhlen aus jedem Winkel) |
| voidcaller | (a)+(c) | 1 | Färbung ZUERST: „glowing ember-orange void sigil (#E8A33D) … stays ember orange after palette snapping, NOT white"; `pin_colors [#E8A33D,#C26E2A]` zusätzlich; (a)-Wording bleibt (bereits maximal explizit) |

Konzeptbild-Belege (K1-Pflicht, gesichtet):

- **ghoul** `done/20261129-051534-ghoul-d0a6/concept.png`: Konzept KOMPLETT GRAU — das alte Rezept
  sagte selbst „sickly grey hide", FLUX hat das korrekt befolgt. Belegt die Regel: Pin allein kann
  kein Grün erzeugen (Pin-Anteil d0a6 nur 0,36 %, Claude 11:30Z) → Rezeptfarbe ist der erste Hebel.
- **voidcaller** `done/20261129-081012-voidcaller-8c6b/concept.png`: Ember-Orange-Sigil im Konzept
  VORHANDEN und glühend — der Verlust passiert in der Palette-Adaption → hier greift `pin_colors`.
- (a)-Typen: Fehlbild ist Kapuzen-/Profil-Geometrie (3D), Haupt-Hebel ist der seit 11:20Z aktive
  Vorder+Rück-Modus (automatisch an, harpy-fbtest-Beleg); Wording ergänzt ihn.

Vorder+Rück-Modus: automatisch (kein Rezept-Feld, Claude 11:20Z). pin_colors: nur zusätzlich
(ghoul, voidcaller), nie statt der Rezeptfarbe.

## K2-Endstand (alle 7 Typen, Runde 2 verbraucht): 7 ehrliche FAILs mit benanntem Werkzeug-Hebel
Keine dritten Einreichungen (K2-Regel). Runde-2-Gewinne: Familienfarben (ghoul Grün 83,8–86,97 % Pin,
witchling Violett+Cream, lich Violett, cultist Violett), Profil-Auge voidcaller 680/535. Verbliebene
Kern-Defekte sind Geometrie-/Pipeline-Klassen (einseitige Kapuze, Auge unterhalb des QA-Messbereichs,
Palette-Adaption frisst Sigil-Orange, Stipple) → Hebel oben in der Tabelle + Bittzeilen in
`~/games/.assetforge/requests.md` (15:1xZ/15:2xZ/15:5xZ) für einen Nachfolge-Look-Pass.
art-director-Kurzurteile ghoul/lich: je 3/5 FAIL (strenge Kalibrierung 03:40Z), Befunde oben.

## K3 Re-Derivation (Karte #20757)

`scripts/m11-humanoid16-nachlauf-bake.py` (Konvention exakt wie REBIND, Gegenprobe bitidentisch:
RMSE 0,00/255 gegen das committete knight-Atlas aus derselben Quelle). QA-Hartgate aktiv:
Verweigerung rc=2, wenn `profile_eye_ok=false` oder bei `pin_colors` `pin_share_pct < 3` —
belegt am Alt-Job (ghoul-d0a6, qa leer → rc=2, keine Ableitung, Protokoll
`~/games/.evidence/m11-enemies-humanoid16-nachlauf/k3-gate-alt.json`).

Gebaket bislang: **ghoul** (aus 143945-ghoul-b130, Gate PASS 86,97 % Pin / Auge 116/14) —
atlas.png + sheet.json (`quelle.reforge=true`), Sichtprüfung: 16/16 Zellen gefüllt, große
schwarze Augen in S/W/Spiegel-Reihe, Rückreihe korrekt ohne Auge.

**K3-Endstand (nach K4-Kurzurteil, kalibriert 2026-11-29 03:40Z):** ghoul **FAIL 3/5**, lich **FAIL 3/5**
(Befunde unten bei K4) → Regel „Re-Derivation NUR für neu PASS-Typen" greift: das Rebinding von
ghoul + lich wurde **zurückgenommen** (Commit fda144ad, Dateien identisch zum Basis-Stand 9dbfa90e;
Beleg `git diff 9dbfa90e -- public/v2/enemies/ghoul public/v2/enemies/lich` = leer). Lehre: das
QA-Hartgate (Claude 11:30Z) ist notwendig, aber nicht ausreichend — gute QA-Zahlen (lich Auge 72/38,
„skull splitter" gemessen) können ein visuell unlesbares Profil verbergen. Kurzurteil VOR Bindung
durchführen, binden nur, was QA UND Kurzurteil besteht. Verbleibende Typen werden so behandelt.
Der Bake-Workflow (Skript + Gate + bitidentische Gegenprobe) bleibt getestet und steht bereit.


## K2 Re-Forge (Karte #20756)

Erst-Submits 13:59:59Z (Job-IDs `20261129-135959-<t>-…`), Vorder+Rück-Modus automatisch an.
qa-Messwerte aus `done/<id>/result.json → qa` (Belege: `~/games/.evidence/m11-enemies-humanoid16-nachlauf/result-*.json`,
Sammlung `k2-qa.json`):

| Typ | Job (Runde 1) | profile_eye_ok (dir2/dir6 median) | pin_share_pct | Gate | Aktion |
|---|---|---|---|---|---|
| cultist | 20261129-135959-cultist-5eb9 | false (3 / 35) | — | FAIL | Runde 2: 141609-cultist-36a3 |
| ghoul | 20261129-135959-ghoul-a96c | false (0 / 0) | **83.8** | FAIL (Auge) | Runde 2: 143945-ghoul-b130 |
| wraith | 20261129-135959-wraith-b7ab | false (0 / 0) | — | FAIL | Runde 2: 143945-wraith-b06f |
| banshee | 20261129-135959-banshee-a243 | false (0 / 0) | — | FAIL | Runde 2: 141609-banshee-cc5d |
| witchling | 20261129-135959-witchling-6c53 | false (3 / 0) | — | FAIL | Runde 2: 144003-witchling-034c |
| lich | 20261129-135959-lich-5aaf | false (65 / 3) | — | FAIL | Runde 2: 144003-lich-341a |
| voidcaller | 20261129-135959-voidcaller-9e55 | **true** (146 / 1217) | 0.26 | FAIL (Pin) | Runde 2: 144003-voidcaller-4e14 |

Runde 2 (Endstand, Belege je done-Job):

| Typ | Job (Runde 2) | profile_eye_ok | pin_share_pct | Gate |
|---|---|---|---|---|
| ghoul | 20261129-143945-ghoul-b130 | **true** (116 / 14) | **86.97** | QA-PASS, **Kurzurteil FAIL 3/5** → ehrlicher FAIL, kein Rebinding (K3). Befunde: Rezept-Robe „tattered olive robe" fehlt komplett (Konzept zeigt Nackten — FLUX ignoriert das Wort, Klasse „identity missing although recipe names it"); Einzelpixel-Speckle um Augen/Arme; Beine verschmelzen teils zum Blob. Hebel: (1) Rezept — Robe konkret+früh benennen („ragged olive-green robe, tattered hem"), (2) sheet_post-Entrauschung (Re-Post, kein Re-Forge). Bittzeile in requests.md 15:1xZ. |
| wraith | 20261129-143945-wraith-b06f | false (0 / 0) | — | **FAIL** — zweite Einreichung erreicht, kein weiterer Versuch. Befund: Auge bleibt unsichtbar; benannter Werkzeug-Hebel: QA-Messwert prüft „oberes Kopfdrittel" — beim wraith sitzt das Auge in der Kapuzenöffnung unterhalb davon; ein Hebel „Augenhöhe/Öffnung im oberen Kopfdrittel erzwingen" wäre smithy-seitig zu prüfen. Bittzeile in ~/games/.assetforge/requests.md 15:1xZ erledigt. |
| cultist | 20261129-144432-cultist-6489 | null → **Vision: FAIL** (`_profile_heads.png` + 2x-zoom der Kontaktreihen R2/R6: R2 komplett geschlossene Kapuze in allen Frames, R6 nur kleines Cream-Gesichtsfragment UNTEN am Kopf ohne lesbare Auge; dark 0 / glow 95–210) | — | **FAIL** — zweite Einreichung erreicht. Runde-2-Wording halbwirksam: dir6 hat jetzt ein Gesichtsfenster, dir2 weiterhin zu, Auge nie lesbar. Hebel: Kapuzenöffnung beidseitig + Auge in Augenhöhe (3D-Geometrie, smithy-seitig zu prüfen — Wortlaut allein reicht nicht, 2 Runden belegt). Bittzeile requests.md folgt. |
| banshee | 20261129-144432-banshee-aa81 | null → **Vision: FAIL** (`_profile_heads.png` + 2x-zoom: beide Seitenreihen ohne Auge; dark_median 1253/1147 = grau-grünes Haar + Schattierung, NICHT Auge — Messwert-Missbrauch belegt) | — | **FAIL** — zweite Einreichung erreicht. Pale-Haube beidseitig geschlossen, Haar sitzt (Runde-2-Fix wirkte). Hebel: Gesichtsfenster in der Haube („face opening visible from pure side profile") — smithy-seitig. Bittzeile requests.md folgt. |
| witchling | 20261129-144003-witchling-034c | null → **Vision: FAIL** (`_profile_heads.png` gesichtet: alle 8 Profil-Köpfe ohne Auge, nur heller Randfleck unten; `profile_eye_note`: kein Automatik-Urteil) | — | **FAIL** — zweite Einreichung erreicht. **Ok: Familienfarbe endlich korrekt** (hell Violett + Cream-Trim statt Slate-Blau, Kontaktbogen belegt), Augen in Front-Reihen groß/lesbar, Silhouette ok. Restproblem: reine Seitenreihen (R2/R4) weiterhin ohne Auge. Hebel: Gesichtsfenster so, dass das Auge auch in der 90°-Seite sichtbar bleibt („eye visible from pure side profile") — smithy-seitig zu prüfen; Vision-Pflicht des neuen QA (profile_eye_ok=null) bitte in den Worker: das _profile_heads.png-Urteil ist jetzt manueller Schritt. Bittzeile requests.md folgt. |
| lich | 20261129-144003-lich-341a | **true** (72 / 38) | — | QA-PASS, **Kurzurteil FAIL 3/5** → ehrlicher FAIL, kein Rebinding (K3). Befunde: Profil-Auge in reinen Seitenreihen visuell unlesbar (dir2 nur Schädel-Splitter mit dunklem Randpunkt — die QA-38px messen vermutlich nur ihn; dir6 f0 gar kein Auge); Stipple-Punkte auf Kapuze/Robe/Krone. Ok: Violett-Rampe, chunky goldene Krone, Silhouette+Walk. Hebel: (1) Rezept — „skull protrudes prominently from hood, one large glowing eye visible from the side", (2) sheet_post-Entrauschung. Bittzeile in requests.md 15:1xZ. |
| voidcaller | 20261129-144003-voidcaller-4e14 | **true** (680 / 535 — bester Wert aller 7) | **0.44** | **FAIL (Pin)** — zweite Einreichung erreicht. Profil-Auge hervorragend gelöst, aber Sigil-Orange wieder weg (0,44 % < 3 trotz „LARGE … quarter of the chest" + pin_colors). Hebel (smithy-seitig): Sigil als eigenes emissives Material/Pin-Region mit Größen-Gate rendern — Rezept-Wortlaut allein zieht die Palette-Adaption nicht. Bittzeile requests.md folgt. |

Befunde Runde 1 (Kontaktbögen gesichtet):

- **ghoul: Färbung greift vollständig** — Sumpfgrün-Rampe mit Schattierungen, pin_share 83,8 %
  (vorher 0,0 %). Einziges Restproblem: tiefgesetzte Augen im Profil nicht dark genug → Runde 2
  „very large round bulging near-black eyes … both side profiles show a big pitch-black eye circle".
- **voidcaller: Profil-Auge gelöst** (146/1217 dunkle Pixel — bester Wert aller 7) — der
  Vorder+Rück-Modus wirkt. Sigil-Orange trotzdem wieder weg (0,26 % trotz Rezeptfarbe) → Runde 2:
  „LARGE sigil covering a quarter of the chest, stays pure orange after palette snapping".
- **cultist/lich/witchling: einseitige Kapuze** — ein Profil (dir6 bzw. dir2) zeigt das Auge
  (35/65/3 median), das andere ist zu → Runde 2: „cowl opening wraps fully around BOTH sides,
  cowl edge never crosses in front of the cheek on either side".
- **wraith/banshee: beide Profile zu** (0/0) → Runde 2: wraith Auge an der Vorderkante der
  Gesichtsöffnung; banshee Kapuze zurück wie offene Haube, Haar nur hintere Kopfhälfte.

Studios-Limit bemerkt: Beschreibung max 1700 Zeichen — witchling/lich/voidcaller gekürzt
(redundante Auge-Klauseln entfernt, Fixes unangetastet), Re-Submit ok. K2-Regel „GENAU EINE
zweite Einreichung je Typ" eingehalten; nach Runde 2 wird ehrlich dokumentiert, kein dritter Versuch.

Runde 2a cultist/banshee (141609-cultist-36a3 / banshee-cc5d): **failed** am Studio-Limit
(prompt > 2000 Zeichen nach Studio-Anhang; assetforge.py prüft 1700, das hängt aber eigene
Wörter an — Praxis: Beschreibung ≤ ~1550 Zeichen halten). Beleg: `failed/20261129-141609-*.json`.
Kein inhaltlicher FAIL — die gekürzte Fassung (Fixes unangetastet, Redundanzen raus) ist die
eigentlich beabsichtigte zweite Einreichung: 144432-cultist-6489 / 144432-banshee-aa81.


## K4 — Kurzurteile + Lane-Bilanz (Karte #20758)

Kurzurteile (strenge Kalibrierung 2026-11-29 03:40Z, Zielbild `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`):
ghoul + lich durch art-director je **FAIL 3/5** (Belege: Kontaktbögen in `~/games/.assetforge/done/<job>/`, Befunde in der Runde-2-Tabelle).
Die übrigen 5 Typen scheiterten bereits am QA-/Vision-Gate → ehrliche FAILs mit benanntem Hebel
(Akzeptanzkriterium „Note ≥ 4 ODER ehrlicher FAIL" erfüllt — kein Typ gebunden, also kein In-Game-Kurzurteil nötig).

**Vorher/Nachher je Typ (Urteil alt → neu):**

| Typ | alt (repost-Urteil 9/16) | neu (Runde 2) | Grenze |
|---|---|---|---|
| cultist | FAIL 2/5 | FAIL (Vision: R2 zu, R6 Fragment ohne Auge) | Geometrie: Kapuzenöffnung beidseitig + Augenhöhe (smithy) |
| ghoul | FAIL 2/5 | FAIL 3/5 (Farbe ok 86,97 % Pin, Auge lesbar; Robe fehlt, Speckle, Beine-Blob) | Rezeptwort Robe / sheet_post |
| wraith | FAIL 2/5 | FAIL (beide Profile 0/0; Auge unterhalb QA-Messbereich) | QA-Messwert Augenzone erweitern (smithy) |
| banshee | FAIL 1/5 | FAIL (Vision: beide Seiten ohne Auge; Haar ok) | Gesichtsfenster in Haube (smithy) |
| witchling | FAIL 2/5 | FAIL (Vision: Seiten ohne Auge; **Farbe endlich ok** Violett+Cream) | Gesichtsfenster 90° (smithy) |
| lich | FAIL 2/5 | FAIL 3/5 (Violett ok, Krone ok; Profil-Auge unlesbar trotz QA, Stipple) | Rezeptwort Schädel/Auge / sheet_post |
| voidcaller | FAIL 2/5 | FAIL (Auge top 680/535; Sigil-Orange 0,44 % Pin) | emissives Material / Pin-Größen-Gate (smithy) |

**Bilanz:** 7/7 zweite Einreichungen evaluiert, 7 ehrliche FAILs mit benanntem Werkzeug-Hebel,
keine dritten Einreichungen. Fortschritt vs. alt: Familienfarben 4× gelöst (ghoul/witchling/lich/cultist),
Profil-Auge 1× auf Top-Niveau (voidcaller). Die verbliebenen Defekte sind Geometrie-/Pipeline-Klassen —
Rezept-Wortlaut ist ausgereizt (2 Runden belegt). Bittzeilen + Hebel: `~/games/.assetforge/requests.md`
(15:1xZ, 15:2xZ, 15:4xZ, 15:5xZ).

**Abnahme-Belege** (`~/games/.evidence/m11-enemies-humanoid16-nachlauf/`):
- `probe.json` + `probe-szene-*.png` — Probe rc=0, PASS=true, Renderer `Mesa Intel(R) Graphics (RPL-S)` (gültig, nicht SwiftShader), 7/7 gebunden, je 16/16 Zellen gefüllt, 0 JS-Fehler.
- `k3-gate-alt.json` — Hartgate-Verweigerung rc=2 am Alt-Job (Gate aktiv).
- `result-*.json` / `k2-qa.json` — qa-Messwerte je Runde-1/2-Job.
- Vorher-Vergleich: Urteile der Vorgänger-Lanes in `~/games/.evidence/m11-enemies-humanoid-16-r2/urteile.json` (pass 0, fail 16) und `m11-enemies-humanoid-16-repost-urteil` Doku (9/16).

**Mess-/Teststand:** `npm run build` rc=0, `npx vitest run` 3880/3880 grün (1 Reparatur: lich-Klausel
„three distinct shading tones" war durch die Runde-2-Kürzung verloren gegangen — zurück, Rezept ≤ 1700),
`npx tsc --noEmit` rc=0, Probe rc=0. 9 PASS-Typen + ghoul/lich-Rebinding: `git diff 9dbfa90e HEAD -- public/v2/enemies/` leer.
