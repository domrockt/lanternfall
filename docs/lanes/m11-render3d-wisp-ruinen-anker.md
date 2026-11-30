# Lane m11-render3d-wisp-ruinen-anker

Ziel: Offener Punkt 1 der Lane m11-render3d-wisp-form-details schließen — WISP-Cluster an
Ruinen-Props koppeln (AD-PASS 5/5 dort mit K4-Auflage Verteilungsbeleg; der Ruinen-Anker war
ausgespart, weil details.ts keinen Zugriff auf die props-Ebene hatte).

Karten: #23723 K1 props.ts Anker-Quelle · #23724 K2 details.ts Bindung · #23725 K3 Probe +
Tests + Kontaktbogen + Doku. Commit d622ab9b (K1), 207c067c (K2), 5864e5b1 (K3 WIP) + Final-Commit.

## K1 — Anker-Quelle in props.ts (#23723, d622ab9b)

Rein lesender Export: `RUIN_LANDMARK_TYPE_IDS` + `ruinLandmarks(props)` (Filter nach
Landmark-Typen, total-geordnet über (x, y, typeId)).

**Definition „sichtbare Ruine":** die handgebauten Struktur-Typen des Ruinen-Sets —
`ruin_statue`, `ruin_well`, `ruin_stairs`, `ruin_fallen_arch` (Seed 1234: je genau 1 Instanz,
Präsenz-Garantie → feldweit sichtbare Landmarks). Bewusst DRAUSSEN: `ruin_chapel_wall`
(6 Streu-Instanzen; die Kapellen-Vignette hat in Seed 1234 nicht gezündet, keine
Kapellen-Site im Feld) und die Streu-Requisiten ruin_wall/fence/grave/column (72–125
Instanzen — je ein Cluster wäre mit WISP_COUNT 150 unmöglich; die Briefing-Acceptance
„min. 1 Cluster je sichtbarer Ruine" + „Clusterzahl im bisherigen Band" erzwingt eine
kleine Anker-Menge).

Kein Verhalten geändert: props-Tests bitgleich grün (13/13), tsc rc=0.

## K2 — WISP-Cluster an den Anker (#23724, 207c067c)

`makeWisps()` bindet je sichtbarer Ruine einen Cluster im Stil der Pilz-Anker
(`WISP_RUIN_AT_COUNT = 2` Irrlichter direkt am Prop, ≤ 0.4 m Offset, eigene Hash-Salze
6161/6262). Einfügung in `sinkOrdered` zwischen `atMush` und der Pilz-Cluster-Reserve.
Blick-Cluster + Pilz-Direkt-Cluster (atMush) unveraendert davor; WISP_FORMEN
(WISP_VERT/WISP_FRAG/makeWispSprite) unangetastet (Reviewer-Beleg: keine Hunks in
details.ts:752–930). propsGltf.ts nicht angefasst (nur lesender Konsum des props.ts-Exports).

Bewertung „Clusterzahl im bisherigen Band": die bisherigen 4 welt-festen Cluster
(1 Blick-Wasser + 3 Pilz, K4 der wisp-form-details-Lane) bleiben unverändert im Band 2–4
(Probe-Gate `major-cluster-band` PASS); die 4 Ruinen-Cluster sind die im Briefing
nachgeforderte ERWEITERUNG („2–4 Cluster an Props/Pilzen/**Ruinen**" — der Ruinen-Anteil
fehlte bisher). WISP_COUNT bleibt 150 exakt; die 8 Ruinen-Irrlichter werden aus der
Pilz-Cluster-RESERVE umverteilt (siehe Verteilungs-Delta unten).

Tests: tests/render3d-wisp-ruinen-anker.test.ts (5/5): Anker-Quelle = props.ts-Quelle,
4 Anker Seed 1234, je Ruine genau 2 Irrlichter ≤ 1 m, Cluster-Zentrum < 0.5 m am Anker,
Determinismus bitgleich. Suite 4504/4504 grün (K2-Zeitpunkt), Reviewer PASS (ein „sollte"
— vacuous-Assertion — gefixt: Snapshot-Vergleich zur Rein-Lesend-Prüfung).

## K3 — Probe + Kontaktbogen (#23725)

`scripts/m11-wisp-ruinen-anker-probe.mjs` (Muster m11-wisp-form-probe.mjs, gepinnte
Definitionen 1:1; NEU: Anker→Cluster-Mapping über den Beleg-Hook `__lf3dDetails.wisps/
.ruinAnchors` — rein beobachtend, Details.ts zweiter Touch nur Hook + Test-Fix).
Belege: `~/games/.evidence/m11-render3d-wisp-ruinen-anker/` (wisp-ruinen-anker-after.json,
wisp-ruinen-cluster-map.json, game/ground/overview + 4× nah/zoom).
Abnahme-Bilder: `shots/abnahme/m11-wisp-ruinen-anker-*` (Kontaktbogen 2×2 + Einzelframes).

Probe-JSON (1280×720 nativ, Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)**, 0 JS-Fehler, alle Gates PASS):

| Gate | Ist |
|---|---|
| corridor-3-12 (ground) | **4,37 %** (Band 3–12 % ✓; Vorher 10,04 %) |
| near-white-chaos-worst | 2,28 % < 4 % ✓ |
| ruin-anchor-bound | ruin_well/statue/fallen_arch/stairs: je 2 ≤ 1 m, Zentrum 0,34–0,48 m ✓ |
| wisp-count-150 | 150 ✓ |
| major-cluster-band | Blick+Pilz 4 ∈ [2,4] ✓ (+ 4 Ruinen) |
| renderer-valid | RPL-S (kein SwiftShader) ✓ |

**Verteilungs-Delta (ehrlich, mit Ursache):** ground-Türkis 10,04 % → 4,37 % (weiterhin im
Band 3–12). Ursache: die Senken-Verteilung ist exakt ausgelastet (22 Blick + 6 atMush +
17 Pilz-Reserve = 45); die 8 Ruinen-Irrlichter mussten daher aus der Pilz-Cluster-Reserve
kommen (17 → 9). Die Wasser-Seite (105) und die Pilz-Direkt-Cluster sind bitgleich; die
wisp-form/dichte/akzente/korridor-Pins bleiben grün (42/42). Wer den Korridor wieder an die
Oberkante heben will: WISP_RUIN_AT_COUNT oder die Pilz-Reserve sind die Hebel (Folge-Karte,
nicht in dieser Lane).

## Kontaktbogen-Framing (3 Fehlversuche, hier dokumentiert per 3×-Stopp-Regel)

Ziel war ein Closeup „Ruine + WISP ohne verdeckenden Helden":
1. game-Kamera + setPose auf der Ruine → Held steht AUF dem Prop (setPose verschiebt im
   Mock den Sim-Spieler; in sim=bind bleibt er Sim-seitig).
2. closeup + sight.setLookAt (Hook m11-render3d-sight-lookat-hook) in sim=bind → Held
   weiter im Bild.
3. closeup + setLookAt im Mock + Held per setPose(+12,+12) wegteleportiert → Position
   liegt im Teich/Klippe, Kamera im Terrain (ungenießbar).

Verwendeter Stand: Variante 2 im MOCK-Entry (Hero mit auf dem Prop — die Ruine ist teils
sichtbar, die WISP-Punkte als türkise Akzente im Umfeld). Alternative für eine Folge-Karte:
Look-at-Hook um „Hero-Parken außerhalb des Frames" erweitern (main.ts, fremd) oder ground-
Kamera auf Ruinen positionierbar machen.

## AD-Urteil Kontaktbogen (nachgetragen)

Art-director-Termin (Subagent, Maßstab kommerziell): **FAIL — Note 2/5.** Befund: in keinem
Closeup ist die jeweilige Ruine als Prop erkennbar (Held verdeckt den Ankerpunkt), die an
den Ankerstellen sichtbaren Lichtflecken liest der AD als cremeweiß/gestreckt statt rund
türkis; die Verteilung auf Spieldistanz (after-ground/overview) ist laut AD sauber und die
Verbesserung gegenüber dem Vorher real — nur eben nicht als Ruinen-Kopplung BELEGT.
Muss: alle 4 Closeups neu framem (Ruine erkennbar + beide WISP sichtbar). Nachbessern
(gegenzuprüfen): WISP-Farbe/Halo in Nahaufnahme — wahrscheinliche Fehl-Attribution des
Helden-Laternen-Glows als „Wisp" (die gebundenen Irrlichter sind die kleinen türkisen
Punkte; Probe misst Zentrum-Distanzen 0,34–0,48 m), muss im beweiskräftigen Frame
geklärt werden.

Konsequenz für diese Lane: der In-Game-/Mess-Teil ist abgenommen (Probe-Gates PASS,
Cluster-Map, ground/overview laut AD „deutlich sauberer und kommerziell näher"); die
formale Schließung des offenen Punkts 1 hängt am Belegshot-Framing und damit an
`src/render3d/main.ts` (fremd, Disponent) — Bedarf ist in
`/home/ai/games/.dispatch/requests.md` gemeldet (Hero im Belegframe verstecken/versetzen).
Karte #23725 bleibt bis zum beweiskräftigen Kontaktbogen offen (blocked, Grund s. Board).

## Offene Punkte

1. **Beweiskräftiger Kontaktbogen** (AD-Muss): alle 4 Ruinen-Closeups neu framem, sobald
   main.ts den Hero im Belegframe verstecken/versetzen kann (requests.md, Karte #23725
   blocked bis dahin). Danach: Klärung WISP-Farbe/Halo in Nahaufnahme (AD-Nachbessern;
   Verdacht Fehl-Attribution des Laternen-Glows).
2. **ground-Korridor 4,37 %** ist im Band (3–12), aber 6 pp unter Vorher (10,04) — Hebel
   falls eine spätere Abnahme das zu dünn findet: WISP_RUIN_AT_COUNT 2→1 oder
   Ruinen-Irrlichter aus der Wasser-Hash-Rest-Auswahl.
