# Lane m11-render3d-props-holz-tint — Holz-Tint Kleindeko-Extras (Grafik-Todo 1.16, AD-Folgebedarf)

Ziel: AD-Folgebedarf der kleindeko-Lane (AD-PASS knapp 4-, Hinweis 1 in
`docs/lanes/m11-render3d-kleindeko-bind.md` K4): Holz-Tint für die 2 Kleindeko-Extras
(moor-totholzast/moor-wurzel) einen Tick dunkler/satter braun.

**Befund-Hebel (AD, kleindeko-bind K4):** die Extras laufen in `propsGltf.ts` über
`propZielTyp(extra.name)` (Rezeptname als Key) — aktuell KEIN Eintrag in
`PROP_ZIEL_TYP` → `typ=null` → kühler Nacht-Tint `PROP_NIGHT_TINT` 0x7e8899 als
Vertex-Multiplikator. Fix: Einträge `"moor-totholzast": "holz"`, `"moor-wurzel": "holz"`
→ warmer Holz-Multiplikator `PROP_ZIEL_HOLZ` 0xb08868 (RAMPE/SSOT, kein Freihand-Wert).

Tabus eingehalten: `placeInstances`/`PROP_CULL_FAR_M`/`PROP_FELDRAND_MARGE_M`
(cull-fernband, gemergt) unangetastet; propsGltf.ts, worldgen/props.ts, worldfield.ts fremd.
Akzeptanz: Bestands-Typen bitgleich (PROP_ZIEL_HOLZ/STEIN/PILZ-Werte unverändert),
Tint messbar dunkler/satter (Probe-JSON), Tests grün, AD ≥ 4/5.

Karten: #26758 K1 · #26759 K2 · #26760 K3 · #26761 K4.
Probe-Skript: `scripts/m11-props-holz-tint-probe.mjs` (statischer dist-Server, KEINE
FPS-Messung → ohne flock; Tint-Closeups am echten Game-Entry sim=bind mit
`sight.setLookAt(rezept)` + `sight.setHideHero(true)` — die Player-Laterne verunreinigt
sonst jeden Nah-Shot, vgl. AD-Hinweis 2/3 kleindeko-bind).

## K1 Vorher-Shot + Tint-Messung (#26758) — UMGESETZT

Belege: `~/games/.evidence/m11-render3d-props-holz-tint/props-holz-tint-vorher.json`
(+ 3× nearest-Zoom je Typ), Shots `shots/abnahme/m11-props-holz-tint-vorher-*.png`.

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig,
  kein SwiftShader. 0 JS-Fehler, `failedLoads: 0`, glbInstances 199
  (totholzast 20×, wurzel 18× — kleindeko-Bindung unverändert).
- Farbschwerpunkt der Zweig-Pixel (Holz-Maske r>g>b, g ≥ 0,5·r, r−b ≥ 20 —
  schließt Lantern-Glow/Boden-Moos aus), Nah-Shot-Region 25–75 % × 25–85 %:

| Shot | Zweig-Pixel | woodMean (vorher) | Region-Chroma |
|---|---|---|---|
| typ_totholzast | 13 901 | `#91846a` (kühl-graubraun, r−b = 39) | 26,0 |
| typ_wurzel | 380 | `#c2802f` (kleine Stichprobe — Exemplar teils verdeckt) | 26,5 |
| uebersicht (Kontext) | 2 043 | `#432f27` | 28,3 |

- Der Ist-Tint liest sich grau/kühl (Nacht-Tint-Multiplikator) — genau die AD-Klage:
  die GLB-Teile trennen sich kaum von den hellkeitsähnlichen Twig-Decals.

Shot-Werkzeug-Notiz: `sight.setLookAt` framt das erste Status-Exemplar; beim
totholzast-Wahl-Exemplar liegt teils ein Mooskissen im Vordergrund. Vorher/Nachher
nutzen DASSELBE Framing (deterministischer Seed) → der gemessene Delta-Anteil ist
den Tint-Änderungen zuzuordnen (alles andere bitgleich).

## K2 Fix (#26759) — Commit 481975a6 (Einträge gesetzt)

`PROP_ZIEL_TYP["moor-totholzast"] = "holz"`, `["moor-wurzel"] = "holz"`.
Bestands-Einträge + `PROP_ZIEL_HOLZ`/`PROP_ZIEL_STEIN`/`PROP_ZIEL_PILZ_HUT` unverändert
(Unit-Pins), `placeInstances`/`PROP_CULL_FAR_M`/`PROP_FELDRAND_MARGE_M` unangetastet.

## K3 Test-Pin + Nachher-Probe (#26760) — Test grün, MESSUNG OHNE SICHTBARE WIRKUNG

Test: `tests/render3d-props-holz-tint.test.ts` 6/6 grün (Extras → holz-Multiplikator,
Emissive aus, `moor-knochen` bleibt draußen, alle 24 Bestands-Einträge bitgleich,
Ziel-Farben-SSOT gepinnt), `npx tsc --noEmit` rc=0, `npm run build` rc=0.

Probe-Läufe (Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, beide Läufe `pass:true`):

| Shot | woodMean VORHER (`props-holz-tint-vorher.json`) | woodMean NACHHER (`props-holz-tint-nachher.json`) | Chroma v→n |
|---|---|---|---|
| typ_totholzast | `#91846a` (13 901 px) | `#91846a` (13 881 px) | 26,0 → 25,9 |
| typ_wurzel | `#c2802f` (380 px) | `#c8832d` (399 px) | 26,5 → 27,0 |
| uebersicht | `#432f27` (2 043 px) | `#432f26` (2 035 px) | 28,3 → 28,4 |

Zusätzlich A/B mit frisch gebautem Vorher-Stand (Einträge temporär entfernt, neu
gebaut) und Nachher-Stand: Werte identisch innerhalb ≤ 0,1 (Rauschen). Die
Pixel-Differenz vorher/nachher ist Animation (378 bzw. 594 px > 20 % in den
Zoom-Shots), keine Zweig-Fläche.

**Befund: der Eintrag ist typ-/datenkorrekt, erzeugt aber im Spiel KEINE sichtbare
Farbänderung der Extras.** Eingrenzung (Diagnose-Builds, Belege in
`~/games/.evidence/m11-render3d-props-holz-tint/props-holz-tint-{rot,iso,iso2,count0}.json`,
nicht committet):

1. `PROP_ZIEL_HOLZ = 0xff0000` (rot): Laternenpfahl und Totholzbaum werden rot →
   der Vertex-Color-/Atlas-Tint-Pfad funktioniert für die **Bindings**.
2. Extras → `"pilz"` (cyan) bzw. nur Extras → `holz` mit `PROP_ZIEL_HOLZ = 0xff00ff`
   (magenta): **0 magenta Pixel**, keine zusätzlichen Cyan-Pixel → der sichtbare
   Extras-Pfad ignoriert `PROP_ZIEL_TYP` (bzw. dessen Vertex-Color).
3. `count: 0` für beide Extras: ~1 700 px der Übersicht ändern sich → die Extras
   SIND sichtbar (dünne, dunkle Zweig-Silhouetten), sie bekommen nur keine
   Typ-Farbe. Wahrscheinlich rendert für Atlas-Kachel 4 (die 2 Kleindeko-Extras)
   sichtbar nur der Sil-/Hull-Pfad, nicht die vertex-color-gebackene Solid-Gruppe.

Folge: Der AD-Hebel („`PROP_ZIEL_TYP`-Eintrag") erreicht das sichtbare Mesh nicht.
Der echte Hebel liegt in `src/render3d/propsGltf.ts` (fremder Claim, Tabu dieser
Lane) — Folgekarte im Backlog + Datei-Anfrage an den Disponenten
(`/home/ai/games/.dispatch/requests.md`).

## Endstand Versuch 1 (Resume 2026-11-30T22:5xZ)

**Karten:** K1 (#26758) **done**, K2 (#26759) **done** (Commits 30018ee0 / 481975a6,
Board-Moves faab3251 / 16258c32). K3 (#26760) + K4 (#26761) **blocked**: das
Abnahmekriterium „Nachher-Tint messbar/sichtbar dunkler" ist mit dieser Lane nicht
erreichbar (fremder Datei-Pfad), ohne den Fix falsch zu melden.

**Nachprüfung dieses Runs (keine 4. Messschleife, Stopp-Regel AGENTS.md):**
- `tests/render3d-props-holz-tint.test.ts` 6/6 grün, `npx tsc --noEmit` rc=0.
- Vorher/Nachher-Zoom für totholzast + wurzel **visuell identisch** (Sichtprüfung +
  Kontaktbogen `~/games/.evidence/m11-render3d-props-holz-tint/kontakt/holz-tint-*-vorher-nachher.png`).
  Der „woodMean"-Null-Delta aus K3 ist damit bestätigt (kein Messfehler-Artefakt,
  sondern der sichtbare Extras-Pfad reagiert nicht).
- Code-Gegencheck `propsGltf.ts`: die Extras laufen in `bakePropInstances` mit
  `color: propBakeColorLinear(typ)` (Z. 1348–1357) — die Daten-Ebene ist also
  korrekt verdrahtet. Dass das gerenderte Bild unverändert bleibt, stützt die
  Folge-Hypothese: für die Kleindeko-/Atlas-Kachel-4-Extras ist der sichtbare
  Beitrag der Sil-/Hull-Pfad, nicht die vertex-color-gebackene Solid-Gruppe.
- Bewusst **keine** 4. Pixel-/Isolationsmessung (3 Fehlversuche bereits durch die
  Vorläufe); der Hebel gehört in `propsGltf.ts` (in dieser Lane Tabu, Claim-Request
  liegt in `requests.md` seit ~21:20Z) bzw. in den Folge-Job #28078.

**Übergabe:** Folgekarte **#28078** (m11-render3d-props-holz-tint-followup) beschreibt
den sichtbaren Pfad (propsGltf, Solid-Gruppe vs. Sil) inkl. Akzeptanz und Beleg-Pfaden.
Dieser Lane-Abschluss erfolgt **ohne `.lane-done`** (Block auf fremder Datei /
Folge-Job), damit kein weiterer Blind-Resume dieser Lane nötig ist.

### AD-Urteil K4 (#26761): FAIL, Note 2/5

Art-Director auf Kontaktbogen (`kontakt/holz-tint-*-vorher-nachher.png`):
beide Bögen beim Umblättern **identisch**; die einzigen Deltas liegen im
Sonnenglühen oben rechts und im Gras-Dither, **nicht** an den Extras. Nachmessung:
totholzast `woodMean #91846a → #91846a` (Δ ≤ 0,1); wurzel `#c2802f → #c8832d`
(leicht **heller**, nicht dunkler). Im Schatten liegen die Extras ohnehin bei
~#2a1a14 und teilen exakt den Farbton der Twig-Decals.

**AD-Empfehlung für #28078 (Folge):**
- Ansatz wechseln: **Aufhellung/Sättigung** der Extras (z. B. Bronze ~#7a4a2a) statt
  Abdunkeln — „dunkler" ist im Schatten nicht lesbar.
- Kontaktbögen künftig als **4x-Nearest-Crops** der Extras (der hier genutzte Bogen
  war auf 0,756× herunterskaliert und verwischt 1–2-px-Zweige).
- Renderer/Seed-Vergleichbarkeit war gültig (Mesa RPL-S).

## Abschluss Versuch 2 (Fortsetzung, 2026-12-01T00:1xZ)

Dieser Run prüft den Endstand Versuch 1 nach und schließt die Lane als
**Teil-Lieferung**. Kein 4. Mess-/Tuning-Zyklus (Stopp-Regel AGENTS.md:
gleicher Fehlversuch 3× = Stopp; die Ursache ist seit K3 belegt).

**Verifikation (dieser Run, unverändert grüner Stand):**
- `npx tsc --noEmit` → rc=0
- `npx vitest run tests/render3d-props-holz-tint.test.ts` → 6/6 grün
- `npm run build` → rc=0 (`lf-3d-entry-build: 17 Prop-GLBs nach dist/v2/props`)
- Diff gegen `origin/main`: nur `src/render3d/props.ts` (+7 Zeilen, 2 Einträge),
  `tests/render3d-props-holz-tint.test.ts` (neu, 115 Zeilen), Probe-Skript,
  Doku und die 6 Abnahme-Shots — keine fremde Datei angefasst
  (`placeInstances`/`PROP_CULL_FAR_M`/`PROP_FELDRAND_MARGE_M` unberührt).

**Abnahme-Tabelle (ehrlich):**

| Kriterium | Stand | Beleg |
|---|---|---|
| Daten-Ebene: Extras → warmer Holz-Multiplikator (PROP_ZIEL_HOLZ, SSOT) | **erfüllt** | `tests/render3d-props-holz-tint.test.ts` 6/6, Commit 481975a6 |
| Bestands-Typen bitgleich (24 Einträge + 3 Ziel-Farben) | **erfüllt** | Unit-Pins, Commit 16258c32 |
| Tint im Spiel sichtbar/messbar dunkler | **NICHT erfüllt** | woodMean totholzast `#91846a → #91846a` (Δ ≤ 0,1), wurzel minimal heller; sichtbarer Extras-Pfad ignoriert Vertex-Color (Isolation: 0 magenta/cyan px) |
| art-director ≥ 4/5 | **NICHT erfüllt** | AD FAIL 2/5, Vorher/Nachher identisch |

**Warum hier Schluss ist:** Der einzige noch wirksame Hebel ist der sichtbare
Extras-Pfad (Atlas-Kachel 4 / Sil-/Hull-Gruppe) in `src/render3d/propsGltf.ts` —
in diesem Auftrag Tabu (fremder Claim) und inzwischen als eigener Job
**m11-render3d-propsgltf-extras-tint** eingeplant (`propsGltf.ts` claim-frei,
Briefing: „nur diese 2 Extras + Twig-Erhalt, props.ts der laufenden Lane bleibt
tabu“). Die von diesem Job erwarteten `props.ts`-Einträge liegen mit diesem Merge
auf main; der Folge-Job kann direkt am sichtbaren Pfad ansetzen.

**AD-Vorgaben für den Folge-Job (übernommen):** nicht abdunkeln, sondern
aufhellen/sättigen (Bronze ~`#7a4a2a`); Kontaktbogen als 4x-Nearest-Crops
(kein Downscale wie im K4-Bogen); Renderer-Beleg Mesa RPL-S gilt.

**Karten-Endstand:** K1 (#26758) done · K2 (#26759) done · K3 (#26760) blocked
(Test-Pin grün geliefert, Nachher-Wirkung nicht in dieser Lane erreichbar) ·
K4 (#26761) blocked (AD 2/5, Hebel fremd). Folgekarte #28078 + Job
m11-render3d-propsgltf-extras-tint übernehmen den sichtbaren Pfad.
