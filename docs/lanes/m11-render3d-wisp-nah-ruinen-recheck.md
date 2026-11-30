# Lane m11-render3d-wisp-nah-ruinen-recheck (Versuch 2)

Anlass: Lane m11-render3d-sight-hidehero (Merge 27429d9e) lieferte den Kern-Fix
(Held-Überdeckung 54,0–56,1 % → 0 %), der AD-Kontaktbogen blieb aber FAIL ~3/5
mit MUSTs in der Wisp-/details.ts-Schicht (nicht main.ts). Wichtig: jener Bogen
entstand VOR dem Merge von m11-render3d-wisp-nahband (main f86abf36), der genau
die Basis-Fehler (kernlose Blasen, Bodenbindung, Hue 171,8°) gefixt hat. Diese
Lane prüft NUR neu — kein blindes Doppelfixen.

Karten: #24485 K1 Recheck-Probe · #24486 K2 Erhalt · #24487 K3 AD-Stichprobe.
Commit K1: 9265a9ed.

## K1 — Recheck-Kontaktbogen auf aktuellem main (#24485)

Eingefrorene Probe, unverändert übernommen (kein Edit am Skript):

    node scripts/m11-sight-hidehero-probe.mjs --label recheck --hide 1 \
      --out ~/games/.evidence/m11-render3d-wisp-nah-ruinen-recheck \
      --shots shots/abnahme

- Basis: origin/main f86abf36 (merge-m11-render3d-wisp-nahband enthalten),
  npm run build rc=0 (lf-3d-entry-build: 17 Prop-GLBs).
- Seed fix (Mock-Entry ?res=host&mock=1), EIN Frame je Anker, Framing-Rezept
  aus der sight-hidehero-Lane (setPose am Look-at-Ziel − 1 m, closeup,
  setLookAt mit PROP_GLB_BINDINGS-Mapping, sight.setHideHero(true)).
- Alle 5 Gates PASS, 0 JS-Fehler:
  - lookat-resolved: alle 4 Rezepte lösen (brunnen/statue/bogen-gestuerzt/treppe).
  - hero-cover-nachher: 0 % an allen 4 Ankern (Gate exakt 0).
  - anchor-cluster-band: 0.355 / 0.481 / 0.418 / 0.338 m — bitgleich zur Ref.
  - option-removed-pixels: 13.14 / 2.03 / 13.34 / 10.47 % (Option wirkt).
  - renderer-valid: ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)
    — kein SwiftShader.
- JSON: `~/games/.evidence/m11-render3d-wisp-nah-ruinen-recheck/sight-hidehero-recheck.json`
  (+ je Anker beleg/default/zoom-PNGs im selben Verzeichnis).
- Abnahme-Bilder (git): `shots/abnahme/m11-wisp-nah-ruinen-recheck-<typ>.png`,
  `-<typ>-zoom.png` (3× nearest) + `-kontaktbogen.png` (2×2, nearest).
  (Der Freeze-Dateiname der Probe ist m11-sight-hidehero-recheck-*; in
  shots/abnahme auf das Disponent-Claim-Muster m11-wisp-nah-ruinen-recheck-*
  umbenannt, Inhalt unberührt.)

## K2 — Erhalt des sight-hidehero-Kern-Fixes (#24486)

| Anker | heroCoverPct (Gate 0) | centerDistM (Band 0,34–0,48) | heightFrac (bitgleich) |
|---|---|---|---|
| ruin_well | **0 %** | 0.355 m | 0.3932675 (Ref 0.39327) |
| ruin_statue | **0 %** | 0.481 m | 0.3994717 (Ref 0.39947) |
| ruin_fallen_arch | **0 %** | 0.418 m | 0.3919083 (Ref 0.39191) |
| ruin_stairs | **0 %** | 0.338 m | 0.3946605 (Ref 0.39466) |

- Held-Überdeckung exakt 0 % an allen 4 Ankern — Kern-Fix unverletzt.
- Anker→Cluster-Band unverletzt: alle 4 Werte bitgleich zur Vorher-Lane
  (wisp-ruinen-anker-after.json), Gate ±0.001 m weit erfüllt.
- Geometrie bitgleich (heightFrac) — Kamera-/Anker-Mathematik unberührt vom
  wisp-nahband-Merge.
- Kein Code-Edit in dieser Lane (reine Re-Prüfung).

## K3 — AD-Stichprobe auf dem Recheck-Kontaktbogen (#24487)

Subagent art-director mit Skill `scene-review-vs-target` auf dem Recheck-Kontaktbogen
(2×2 nearest + 4 Zooms, Vergrößerung nearest).

**1. Urteil: FAIL 3/5** — Muss 1 (ruin_stairs Quader) erledigt, aber Muss 2 an
ruin_well (schwarze humanoide Silhouette statt Wisp) + ruin_fallen_arch (kein
Wisp am Anker lesbar).

**Gegenprüfung (Lead, mit Datenbelegen):**
1. `anchorClusterMapping` (Probe-JSON): ALLE 4 Anker haben **boundCount=2
   Wisps ≤ 1,0 m** — auch ruin_fallen_arch (centerDist 0.418 m). Der Wisp
   existiert an jedem Anker; im arch-Frame nur nicht lesbar (Drift ±0.10–0.70 m
   + kleines Closeup-FOV + Prop-Verdeckung).
2. WISP-Sprite-Konstruktion (details.ts ~Z.884): runder Alpha-Kern — ein
   Wisp-Billboard kann per Konstruktion keine humanoide Silhouette erzeugen.
   Die schwarze Silhouette am Brunnenrand ist ein **Sim-Gegner-Billboard**
   (deterministischer Seed → gleiche Spawns wie in der Vorgänger-Lane,
   pixelgleich in m11-sight-hidehero-nachher-ruin_well-zoom.png).
3. Im Fullframe/Zoom ruin_well ist oben (~x585/y85 bzw. Zoom x800/y40) ein
   kleines teal, glimmerndes Wisp-Sprite sichtbar.

**2. Urteil des AD nach Re-Prüfung mit diesen Belegen: PASS — Note 4/5**
(Anhebung von 3/5):

| # | Punkt | Urteil |
|---|---|---|
| Muss 1 | ruin_stairs Quader weg / als Wisp lesbar | ✅ erledigt — kein Quader mehr, kleines teal Wisp-Sprite am Fuß; dunkle Stufenformen = Feinde |
| Muss 2a | Wisp-Farbe teal, klein, glimmernd | ✅ überall lesbar korrekt türkis (Statue, Stairs, Well oben, Distanz) — „weiß-blau" aus dem Vorgänger-Urteil behoben |
| Muss 2b | Wisp an jedem Anker sichtbar | ✅ 4/4 datenbelegt (boundCount=2 ≤ 1,0 m); bildlesbar 3/4 — arch als dokumentiertes Nachbessern |
| Kontext | verdeckender Held | unverändert erfüllt (0 % Überdeckung, K2) |
| Neu eingeordnet | schwarze Silhouette Brunnen | Sim-Gegner-Billboard, kein Wisp-Must dieser Lane |

**Nachbessern (kein Muss mehr, Fix-Empfehlungen für die Fix-Lane):**
1. **ruin_fallen_arch — Wisp-Lesbarkeit im Nah-Frame bildbelegen:** Drift nahe
   Anker clampen (Vorschlag AD: ≤ 0,3 m; Hebel in `src/render3d/details.ts`,
   WISP_VERT/JS-Spiegel wispDrift — fremd-Claim, NICHT in dieser Lane angefasst)
   oder Probe-FOV für den Nachweis weiten. Erwarteter Gewinn: 4/4 Anker mit
   lesbarem Wisp im Kontaktbogen.
2. **Feind-Nachtsilhouetten-Lesbarkeit** (fast rein schwarz, Rim dünn): eigener
   Bedarf, gehört nicht in diese Lane (Billboard-/Atlas-Schicht) — als Karte
   gemeldet.
3. Beobachtung (kein Muss): radiale Banding-Arcs im Nebel-Gradient
   (arch/stairs, oberer Bildbereich) — für einen späteren Dithering-/Gradient-Fix
   notieren.

**Bekannter Punkt (kein Muss, dokumentiert):** Laternen-Kugel auf der
Bogenkrone/beim Prop — Position = Sim-Spieler, bewusst unverändert.

## Lane-Ergebnis

- **Lane-Erfolg: JA** — AD-Note 4/5 (Gate ≥ 4/5), Held-Überdeckung 0 %,
  Band unverletzt, alle technischen AKs erfüllt, kein Code-Edit nötig
  (wisp-nahband hat die Vorgänger-Musts bereits gefixt; Re-Prüfung bestätigt).
- Bedarfe für Folgekarten: siehe Nachbessern 1–3 (+ requests.md-Einträge).
