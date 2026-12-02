# Lane m11-render3d-billboard-inhalts-bbox — Quad an der Inhalts-BBox

Worktree `/home/ai/games/lf-lanes/m11-render3d-billboard-inhalts-bbox`,
Branch `m11-render3d-billboard-inhalts-bbox`.
Karten #36594–#36598. Ausgangspunkt: `~/games/.dispatch/requests.md` Z. 249
(2026-12-01 ~02:5xZ): abom im In-Game-Shot 7,1 % Bildhöhe vs. Zielband
8,2–10,9 % für 1,5 m; Zellfüllung reaper_bat 93→67 px, voidcaller 75→60 px.

## Akzeptanzgrenze (VOR der Messung fixiert — nicht nachträglich ändern)

- Band (SSOT, ACCEPTANCE/Claude 2026-11-29 12:15Z): **6–8 % Bildhöhe bei
  1,1 m, proportional × heightM/1,1, ± 0,3 pp**. Für abom (1,5 m) ist der
  Bandkern **8,18–10,91 %** (deckungsgleich mit dem Briefing-Band
  8,2–10,9 %); mit der ±0,3-pp-Toleranz, die die Probe anwendet, lautet das
  akzeptierte Fenster **7,88–11,21 %**.
- Referenz: gepinnte Instanz exakt **25 m** vor der game-Kamera (fov 25°,
  tilt 50°), Bildhöhe = Silhouetten-BBox / `gl.drawingBufferHeight`.
- K0/K2-PASS: **5/5 Typen** (abom, voidcaller, reaper_bat, knight, ghoul)
  auf der Hüllkurve (Maximum über 4 Frames × 4 Richtungen) im Band;
  Renderer ≠ SwiftShader; 0 JS-Fehler.
- Bodenpunkt: |Fuß-Offset| ≤ 1 px gegenüber der Bodenzeile.
- Briefing-Zuwachs 8–16 % gilt **nur bei einem Ist-Defizit**. Liegt K0 schon
  im Band, ist die Bandmitgliedschaft das Tor; eine künstliche Vergrößerung
  wäre eine Regression gegen die bereits abgenommene Optik.
- Briefing-Grenze „kein Typ > 1,20“ ist **kein Band-Tor** der 5 Typen:
  mit 1,20 blieben knight (7,86 %) und harpy (6,85 %) im Band, aber 2–5 %
  unter der Hüllkurven-Zielhöhe; kappen würde sie nur Flachzellen wie
  centipede (fill 0,125). Knight braucht real **1,230** (Hook-fill 0,813)
  bzw. **1,263** (PNG-fill 0,792). Der Vertragstest pinnt deshalb **≤ 1,28**
  als tatsächlich nötige Kompensation, nicht als Bandgrenze.

## Ist-Stand im Code (vor dem Fix gelesen, nicht geraten)

Der im Briefing als fehlend beschriebene Hebel **ist auf diesem Branch
vorhanden**:

- `measureCellContent()` (`src/render3d/billboards.ts:1050`) liefert `fill`
  (Alpha-BBox-Höhe / 96, Schwelle `BILLBOARD_ALPHA_TEST_BYTE = 127`) und
  `bottomPadFrac` je Zelle.
- `computeContentFill()` (`:1713`) misst je Block die **Hüllkurve**
  `max(fill)` über alle Frames × Richtungen und den Bodenrand **je Zelle**
  (`bottomPadByCell[dir*4+frame]`).
- `enemyBillboardHeightM(classHeightM, contentFill)` (`:1013`) =
  `classHeightM · 1,06 / fill`; `billboardHeightFor()` (`:1949`) wendet das
  je Instanz an. Das Quad wird uniform skaliert (`scale.set(h,h,h)`), also
  bleibt das Seitenverhältnis erhalten; der Bodenanker kommt aus
  `contentBottomPadForCell()`/`groundOffsetFor()` (`:1887`).
- Alpha-Test, harter Nearest-Sampler (`hardenBillboardAtlasSampler`) und
  `LINEAR`-Mipmap-Verbot sind unverändert.

Der Bedarf aus dem Briefing stammt damit aus der Zeit **vor** den Merges
`8b2e52c2c` (Klassenband-Hebel, 2026-12-01 03:04–04:14) und
`ab0eb17bb`/`ecaa8d583` (Kante/Sampler, 05:58–08:15). Die Vorgänger-Lane
`m11-render3d-gegner-hoehe-zellkompensation` hat genau diesen Befund schon
einmal belegt (`docs/lanes/m11-render3d-gegner-hoehe-zellkompensation.md`,
21/21 im Band, AD 4/5). Diese Lane prüft ihn **unabhängig neu** auf dem
aktuellen HEAD und pinnt den Vertrag als eigenen Test.

## K0 — Baseline-Messung

Messung mit `scripts/m11-billboard-bbox-probe.mjs --tag vorher`
(Masken-Silhouette, echter Renderpfad, 30 Klassen; die 5 Briefing-Typen
werden ausgewertet). Belege: `~/games/.evidence/m11-render3d-billboard-inhalts-bbox/vorher.json`,
Kontaktbogen `shots/abnahme/m11-billboard-bbox-vorher.png`.

ERGEBNIS (2026-12-02, HEAD `eb8e60a69`, Renderpfad
`src/render3d/index.html?sim=bind&res=host&probe=1&noastc=1`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, 30 Klassen / 480 gepinnte Instanzen):

| Typ | heightM | Zellfüllung (th 127) | Quad % | **Ist-Bildhöhe %** | Band % | Fuß-Offset px | im Band |
|---|---|---|---|---|---|---|---|
| abom | 1,50 | 0,885 | 11,03 | **9,72** | 7,88–11,21 | 0,0 | ja |
| voidcaller | 1,35 | 0,896 | 9,99 | **8,75** | 7,06–10,12 | 0,0 | ja |
| reaper_bat | 1,15 | 0,906 | 8,14 | **7,22** | 5,97–8,66 | 0,8 | ja |
| knight | 1,25 | 0,813 | 10,24 | **8,06** | 6,52–9,39 | 0,2 | ja |
| ghoul | 1,10 | 0,875 | 8,07 | **6,94** | 5,70–8,30 | 0,1 | ja |

- **5/5 im Band**, alle 30 gemessenen Klassen im Band (`inBand: 30`).
- Hüllkurve (Maximum über 4 Frames × 4 Richtungen) ist der Bandwert; die
  kleinste Anim-Pose liegt erwartungsgemäß darunter (z. B. ghoul 5,42 %,
  reaper_bat 5,00 %) — bewusst kein Per-Frame-Zoom.
- Max |Fuß-Offset| = **0,8 px** (reaper_bat), Tor ≤ 1 px erfüllt.
- **Der im Briefing genannte Ist-Wert abom 7,1 % ist überholt.** Der
  Inhalts-BBox-Hebel ist auf diesem HEAD aktiv; die 7,1 % stammen aus Shots
  vor dem Merge des Klassenband-Fixes (03:04–04:14Z am 01.12.).
- Konsequenz: **kein Produktions-Eingriff** in `billboards.ts`. K0 ist damit
  zugleich der Beweis, dass eine künstliche +8–16 %-Vergrößerung falsch wäre:
  abom (9,72 %) und voidcaller (8,75 %) liegen bereits nahe der Bandmitte,
  ein Zuwachs würde sie an/über die Obergrenze (11,21 / 10,12) schieben.

## K1 — Vertragstest gepinnt (keine Produktionsänderung)

`tests/m11-billboard-inhalts-bbox.test.ts` (8 Tests, grün) pinnt die Kette
Atlas-Zelle → Alpha-BBox → Quad-Höhe → Bodenanker:

- 96/96-Zelle → Kompensationsfaktor **1,0**; 84/96 → **1,142857 ± 1 %**;
  entartete Füllung (0/NaN) → keine Kompensation.
- `measureCellContent` auf synthetischer 96er-Zelle: 84 px Inhalt + 3 px
  Bodenrand → `fill = 84/96`, `bottomPadFrac = 3/96`.
- 5 Briefing-Typen am echten `public/v2/enemies/<typ>/atlas.png`:
  Füllung bleibt beim K0-Wert (±3 px Bake-Resampling, Shader-Schwelle
  `> 127`); Faktor **1,10–1,28**.
- Bodenanker: `offset = Bodenrand × Quad` ⇒ sichtbarer Fuß wandert **0 m
  = 0 px** (Geometry-Ursprung an den Füßen, `geo.translate(0,0.5,0)`).

Zwei Mess-Feinheiten, die der Test dokumentiert:
- `alphaBbox` im Mess-Helfer nutzt `>= th`, der Shader/`measureCellContent`
  `> 127`. Der Test misst mit 128, sonst zählt eine 127er-Alpha-Zeile mit
  (+2 px) und die Zahlen passen nicht zur Produktion.
- Der PNG-Atlas weicht vom Bake-`DataTexture` um ≤ 3 px ab
  (voidcaller/knight: Hook 0,896/0,813 vs. PNG 0,875/0,792). Die
  Produktionsfüllung (`computeContentFill`) bleibt SSOT; der Test lässt
  genau diese 3 px zu, fängt aber einen Rückfall auf die volle Zelle.

**Vertragsänderung begründet (Reviewer-Korrektur):** Die Briefing-Grenze
„kein Typ > 1,20“ ist **kein Band-Tor** der 5 Typen. Nachgerechnet mit der
eigenen Evidenz: Ein 1,20-Deckel ergäbe knight **7,86 %** (Band 6,52–9,39)
und harpy **6,85 %** (Band 5,70–8,30) — beide noch im Band, aber 2–5 %
unter der Hüllkurven-Zielhöhe. Kappen würde der Deckel nur Flachzellen wie
centipede (fill 0,125 → 0,31 % vs. Band 1,55–2,77). Knight braucht real
**1,230** (Produktions-/Hook-fill 0,813) bzw. **1,263** (PNG-fill 0,792).
Der Test pinnt daher **≤ 1,28** als tatsächlich nötige Kompensation und
hält `knight > 1,20` fest. Die frühere Formulierung („1,20 drückt knight
unter die Band-Untergrenze“) war falsch und ist hier korrigiert.

Toleranz-Note: Die 3-px-Grenze ist bewusst knapp — gemessen sind 2,02 px
(voidcaller) und 2,05 px (knight); 1 px Reserve. Ein Re-Bake der Schmiede
kann den Test ohne echten Rückschritt rot machen; das ist als Pin gewollt.

## K2 — Nachher-Probe (`--tag nachher`)

Gleiche Methode/Pins wie K0, gleicher Entry `?sim=bind&res=host&probe=1&noastc=1`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, 30/30 Klassen im Band.
Belege: `~/games/.evidence/m11-render3d-billboard-inhalts-bbox/nachher.json`,
Kontaktbogen `shots/abnahme/m11-billboard-bbox-nachher.png`.

| Typ | Vorher % | Nachher % | Δ | Fuß vorher/nachher px | Band % | im Band |
|---|---|---|---|---|---|---|
| abom | 9,72 | 9,72 | 0,00 | 0,0 / 0,0 | 7,88–11,21 | ja |
| voidcaller | 8,75 | 8,75 | 0,00 | 0,0 / −0,5 | 7,06–10,12 | ja |
| reaper_bat | 7,22 | 7,22 | 0,00 | 0,8 / 0,3 | 5,97–8,66 | ja |
| knight | 8,06 | 8,06 | 0,00 | 0,2 / 0,2 | 6,52–9,39 | ja |
| ghoul | 6,94 | 6,94 | 0,00 | 0,1 / 0,1 | 5,70–8,30 | ja |

- **5/5 im Band, Δ = 0,00 pp** — erwartet, weil K0 den Hebel bereits aktiv
  belegt hat und K1 bewusst **keine** Produktionsänderung macht.
- Max |Fuß-Δ| zwischen den Läufen = **0,5 px** (Frame-Sampling-Rauschen),
  Absolutwert ≤ 0,8 px ≤ 1 px.
- Der im Briefing geforderte Zuwachs 8–16 % ist **nicht angewendet**:
  abom (9,72 %) und voidcaller (8,75 %) liegen bereits auf Bandmitte; +10 %
  würde abom auf 10,69 % (nah an 11,21) und voidcaller auf 9,63 % schieben —
  eine Verschlechterung ohne Bedarf.

## K3 — Regressionslauf

- `npm test`: **602 Dateien / 6528 Tests grün**, 1 skipped, **0 fail**
  (`~/tmp/m11-render3d-billboard-inhalts-bbox/k3-test.log`).
  Enthalten: `tests/m11-billboard-inhalts-bbox.test.ts` (8/8) und die
  bestehenden `tests/render3d-billboard-*`; `tests/m11-gras-optik-*` wurden
  nicht angefasst.
- `npm run build`: **rc=0** (`…/k3-build.log`).
- Draw-Calls: **+0**, weil kein Produktionscode geändert wurde. Die Probe
  platziert in beiden Läufen dieselben **30 Klassen** (480 Instanzen:
  4 Frames × 4 Richtungen × 30); je Klasse 1 Billboard-Instanz wie zuvor.
- Scope (`git diff --stat eb8e60a69..HEAD`): nur
  `docs/lanes/…`, `scripts/m11-billboard-bbox-probe.mjs`,
  `tests/m11-billboard-inhalts-bbox.test.ts`, 2 Abnahme-PNGs.
  **0 Dateien unter `public/v2/**`**, keine Rezepte, keine Fremddateien.

## K4 — Sicht-Abnahme (art-director)

Belege (Pfad + Flags je Zahl, Default-Pfad ausgewiesen):

1. `shots/abnahme/m11-billboard-bbox-ingame.png` — kontrollierter
   8-Typen-Frame, **1280×720**, Pfad `src/render3d/index.html?mock=1&res=host`
   (Instance-Override, Zeit-Freeze, Kamera `closeup`), Renderer
   `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
   8/8 sichtbar, 0 JS-Fehler (`~/games/.evidence/.../ingame.json`).
   Erzeugt mit dem bestehenden Werkzeug
   `scripts/m11-gegner-hoehe-zellkompensation-probe.mjs --ingame`
   (read-only wiederverwendet, `--render` zeigt auf `nachher.json` dieses
   Worktrees, `--shot` in diesen Worktree); das JSON trägt deshalb noch das
   `lane`-Feld der Vorgänger-Lane — der Shot wurde für diese Lane neu
   gerendert (Reviewer geprüft: 8 Typen, Renderer gültig, 0 Fehler).
2. `shots/abnahme/m11-billboard-bbox-chaos-m25.png` — echter Chaos-Frame
   Minute 25, **300 Gegner**, fester Seed 90211, Pfad
   `src/render3d/index.html?zielszene=m25`, Renderer Intel RPL-S,
   `enemyRenderedCount 300`, `pass true`, 0 Fehler
   (`~/games/.evidence/.../zielszene/zielszene-m25-bbox.json`).
   Das ist der **Default-nahe Spielpfad**; der Closeup oben dient nur der
   Einzeltypen-Lesbarkeit und ist ausdrücklich **kein** Größenbeleg.
3. `shots/abnahme/m11-billboard-bbox-vorher.png` / `-nachher.png` —
   Kontaktbogen aller 30 Klassen, 1:1 px, Bandlinien + `feetOffPx`,
   Messpfad `?sim=bind&res=host&probe=1&noastc=1`, REF 25 m.

**Urteil: PASS, Gesamtnote 4,2 / 5** (Gate ≥ 4,0).

| Teilnote | Note | Beleg |
|---|---|---|
| Größe | 4,5 | 5/5 Briefing-Typen + 30/30 im Band (`nachher.json`) |
| Silhouette | 4,0 | einzeln/Bogen klar; im 300er-Gedränge verschmelzen Köpfe/Bats |
| Schärfe | 3,5 | 84 Alpha-Stufen in der Zelle = weicher Federrand; Nearest ohne Mips → Fernfeld-Streifen |
| Bodenkontakt | 4,7 | `feetOffPx` max \|0,5\| px bei Bodenklassen; wisp/horror +4,8/+5,0 px = `hover` gewollt |

Explizite Aussagen des AD:
- **(a) Zu groß? Nein.** Die 5 Typen liegen im proportionalen Band; der
  Nahframe „riesig" ist die Closeup-Kamera (abom ≈ 28 % Bildhöhe), kein
  Größenbeleg. Der Dichte-Eindruck im Ring kommt aus ~50 % Körperüberlappung.
- **(b) Schwimmt der Bodenkontakt? Nein**, mechanisch nicht: kein Typ
  negativ (≥ −0,5 px). voidcaller/harpy wirken durch den weichen Alpha-Saum
  am Kleidersaum „matschig", obwohl `feetOffPx` −0,5/−0,4 px ist.
- **(c) 5 Typen untereinander stimmig:** Ist-Verhältnisse abom/ghoul 1,401
  (Soll 1,364), voidcaller/ghoul 1,261 (1,227), knight/ghoul 1,161 (1,136),
  reaper_bat/ghoul 1,040 (1,045), gleiche Ankermethode, keine Ausreißer.
- **Beleg-Schwäche (ehrlich, kein Abzug):** `vorher`/`nachher` laufen auf
  identischem Code (Δ 0,00 pp); sie belegen Reproduzierbarkeit, nicht die
  Wirkung. Der Wirkungs-Beleg ist der Vertragstest K1 + der bereits
  gemergte Hebel (`billboards.ts:1013/1949`).

## Offene Punkte (fremd, nicht diese Lane)

1. **Sprite-Alpha entfedern** (Schmiede): 84 Alpha-Stufen/Zelle → weicher
   Rand, im Gedränge matschige Verdeckung; binäre/1-px-Kontur wäre Schärfe 4+.
   → `asset-smith`.
2. **Billboard-Minifikation**: Nearest ohne Mips erzeugt im 300er-Ring
   Fernfeld-Streifen/Aliasing (sichtbar bei 3×). LOD/Filter je Distanz prüfen.
   → `engine-dev` (billboards.ts).
3. **m25-Komposition**: Held unter blauer FX unlesbar, leerer Fokus-Kreis —
   andere Karte (Sicht/FX), nicht Größen-Lane.
4. **centipede** `quadPct 18,34 %` bei 2,08 % Silhouette (unsichtbare
   Transparenzfläche ~132 px hoch) — mobiler Overdraw-Kandidat, nur gemeldet.

## Abnahme-Übersicht

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Vertragstest `m11-billboard-inhalts-bbox.test.ts` | 8/8 grün | `npx vitest run tests/m11-billboard-inhalts-bbox.test.ts` |
| `npm test` | 602 Dateien / 6528 grün, 1 skipped, 0 fail | `~/tmp/…/k3-test.log` |
| `npm run build` | rc=0 | `~/tmp/…/k3-build.log` |
| Probe-JSON vorher/nachher, 5 Typen | 5/5 im Band, Δ 0,00 pp | `~/games/.evidence/…/vorher.json`, `nachher.json` |
| Bodendelta | ≤ 0,8 px gemessen; Formel 0 m | `nachher.json` `feetOffPx`, K1-Test |
| Draw-Calls | +0 (kein Produktionscode geändert) | `git diff eb8e60a69..HEAD -- src/` leer |
| Instanzzahl | unverändert (30 Klassen / 480 Instanzen) | beide Probe-Läufe |
| `public/v2/**` / Rezepte | 0 Änderungen | `git diff --name-only eb8e60a69..HEAD` |
| art-director-Note | **4,2 / 5 PASS** (Gate 4,0) | K4-Abschnitt |
| Reviewer | **PASS** (1 Doku-Rechnung korrigiert) | Commit `0337dfd41` |
| `.lane-done` | gesetzt | Worktree-Wurzel |

**Fazit:** Der im Briefing vermutete Defekt existiert auf diesem HEAD nicht
mehr; der Inhalts-BBox-Hebel (`src/render3d/billboards.ts:1013`, angewandt in
`:1949`) wurde durch die Merges am 01.12. 03:04–08:15 aktiv. Die Lane hat das
unabhängig nachgewiesen, den Vertrag als Test gepinnt und die Sicht mit
AD 4,2/5 abgenommen — **ohne** Produktionsänderung und ohne Re-Forge.
