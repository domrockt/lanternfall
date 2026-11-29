# Lane m11-render3d-tuerkis-korridor

Folge-Fix zum belegten Rest-Befund der tuerkis-Lanes: der fehlende ZIELBILD-Anteil
(ZIELBILD misst **8,39 %** türkis, Korridor 3–12 %) stammt aus dem **Leuchtpilz-Glow**
(große weiche türkis Fläche, `props.ts`/`propsGltf.ts` — dort gesperrt) und den
**fehlenden kleinen türkis Punktlichtern** (`lights.ts` — dort gesperrt, laufender
Merge scene-nacht-ton). Diese Lane ist der bewusste Folge-Fix, kein zweites Messen
derselben Frage. `details.ts` wurde NICHT geändert (tuerkis-Lane-Zustand = Basis,
WISP_COUNT 150 etc. unverändert).

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 #21039 | `323310c6` | Pilzlicht-Emissive türkis (props.ts) + Probe (eingefroren) + Baseline-Messung |
| K2 #21040 | `345b05a4` | Irrlicht als Punktlichter (lights.ts, Muster selectFireflyLights, 2+2 Spieler/Frame) |
| K3 #21041 | (dieser Commit) | Nachmessen + Korrektur 1 + Abnahme-Shots/Kontaktbogen + Doku + `.lane-done` |

## K1 — Pilzlicht-Emissive auf türkis (props.ts)

- `PROP_PILZ_EMISSIVE` **0x3fd0c9 → 0x59ffe6** — flache Farbe im sRGB-Raum, exakt die
  wispTint-AN-Familie (WISP_TINT_ON = (0.35, 1.0, 0.9) ⇒ **Hue 171°**, gepinnter
  Farbraum Hue 165–200°). **Produkt-Falle** (Lane-Doku tuerkis-irrlichter „Umsetzung"
  Punkt 3) vermieden: keine Multiplikation mit dem warm-gelblichen Glow-Sprite-RGB.
- `PROP_PILZ_EMISSIVE_INTENSITY` **0,5 → 0,9** — Flächen-Hebel Richtung ZIELBILD-Glow,
  bewusst UNTER dem verworfenen 1,2 (art-director-FAIL „Kleckseffekt", Korrektur 2 der
  requisiten-farben-Lane: 3-stufige Toon-Plastizität bleibt sichtbar).
- `PROP_ZIEL_PILZ_HUT` (0x62d6cc, Hue ≈ 175°, in der Familie) und alle Call-Sites in
  `propsGltf.ts` UNVERÄNDERT — Stand der requisiten-farben-Lane bleibt, keine
  Geometrie/GLB-/Rezept-Änderungen, keine Schmiede-Runde.

## K2 — Irrlicht als Punktlichter (lights.ts)

Nach dem Muster `selectFireflyLights` (deterministisch: Distanz aufsteigend, Index-
Tiebreak, vorallokierte Auswahl-Puffer — 0 Allokationen im Frame):

- **4 türkis Punktlichter, verteilt 2+2**: 2 dem SPIELER nächste (Spielersicht — Offen-
  Punkt 3 der tuerkis-irrlichter-Lane: welt-feste Cluster garantieren keine Sicht aus
  jeder Spielerposition) + 2 **frame-nah am ground-Referenz-Frame** (WISP_VIEW_CENTER =
  CAM_SETUP.ground.target — Mess-/Abnahme-Frame). Doppel-Belegung einer Basis
  vermieden (Spieler-Picks vorrangig), Beleg-Markierung in vorallokiertem Puffer.
- **Nacht-Tor** (SSOT `daynight.ts`, Spiegel `wispNightK`): Intensität =
  `WISP_LIGHT_INTENSITY · wispGlow(t) · wispNightK(t)` — zur Dämmerung sind ALLE
  Lichter aus, synchron zu den WISP-Punkten (details.ts, unverändert).
- **Lichtfarbe** `WISP_LIGHT_COLOR = 0x59ffe6` — flache türkis Farbe (Licht-Ausnahme
  der Palette-Regel wie WISP_TINT_ON), NICHT aus dem warmen Glow-Sprite-RGB abgeleitet.
- **Fragment-Wrap** `WISP_GLSL` (Muster FIREFLY_GLSL): komponiert NACH dem Firefly-Wrap
  (Andockpunkt immer der letzte `void main()`), Verify wie #18368 — nach dem Wrap genau
  ein main, sonst Rollback + dauerhaft übersprungen. Cool-Tint + flacher additiver
  türkis Rest, Neutral außerhalb der Reichweite.
- **Licht-Budget (§10, ehrlich notiert):** +4 Lichter, NUR nachts aktiv (Intensität 0
  bei Dämmerung), Reichweite klein gegen Laterne (15 m) und Akzente (11 m).
- Greift NUR über Shader-Wrap auf Welt-Materialien (Terrain/Wasser/Boden-Detail) —
  `water.ts` selbst nicht angefasst (fremd, Karte m11-render3d-water-glint).

## Probe + Messung (K1-Baseline, K3-Gate)

`node scripts/m11-tuerkis-korridor-probe.mjs --label before|after [--gate] [--shots dir]`
(ohne flock — keine FPS-Messung). Kopie der eingefrorenen dichte-Probe, gleiche
gepinnte Definitionen (türkis Hue 165–200°, sat ≥ 0.25, val ≥ 50; near-white minRGB ≥
200, worst < 4 %). Mess-Frame: welt-fester **ground**-Frame (CAM_SETUP.ground) —
der wandernde „game"-Shot ist NICHT als Mess-Frame geeignet (Konvention der
tuerkis-Lane, K2-Befund dokumentiert). Belege:
`~/games/.evidence/m11-render3d-tuerkis-korridor/tuerkis-korridor-{before,after}.json`.

**Baseline (before, Probe-Lauf 1):** ground **4,04 %** (37193 px), game 0,00 %,
overview 28,52 %, Near-White-worst 2,38 %, RPL-S, 0 JS-Fehler. (Hinweis: der Weltstand
hat sich seit dem dichte-Merge durch parallele Lanes verschoben — dichte-Lane maß
3,71 %; die Worktree-Baseline 4,04 % ist verbindlich. Erster Probe-Lauf verstarb im
Screenshot-Schritt (Browser closed) — Wiederholung nach Mess-Regel, dann rc=0.)

| Frame | Vorher (K1-Baseline) | 1. after-Messung | Korrektur 1 | **Gate (after, final)** | Zielband |
|---|---|---|---|---|---|
| game | 0,00 % | 0,14 % | 0,01 % | **0,01 %** | Zusatz-Blick (nicht Gate) |
| **ground (Gate-Frame)** | **4,04 %** | **24,02 %** ✗ | 8,64 % | **8,23 %** ✓ | **Korridor 3–12 % PASS** |
| overview | 28,52 % | 28,99 % | 28,57 % | **28,57 %** | Zusatz-Blick |
| Near-White-Chaos-worst | 2,38 % | 2,38 % | 2,40 % | **2,40 %** ✓ | < 4 % PASS |
| Renderer | Mesa Intel RPL-S | RPL-S | RPL-S | **Mesa Intel(R) Graphics (RPL-S)** | Pflicht erfüllt |
| JS-Fehler | 0 | 0 | 0 | **0** | Pflicht erfüllt |

Hinweis: die drei Gate-Läufe nach Korrektur 1 + Smoothstep-Fix + reviewer-Refactor
(8,64 / 8,31 / 8,23 %) streuen leicht, weil die Irrlichter pulsieren (Sample zur
Laufzeit) — alle mitten im Korridor; verbindlich ist der finale Commit-Stand. Die
Zwischen-JSONs wurden von der Probe (fester Dateiname je Label) überschrieben; die
Probe-Logs der Zwischenläufe liegen als Beleg im Evidence-Dir
(`tuerkis-korridor-after-{1-verschossen-24pct,2-korrektur1-8p64}.log`).

### Korrektur 1 (begründet, kein Hand-Loop)

Die 1. after-Messung überschoss den Korridor (ground **24,02 %** > 12 %): 4 Licht-Pools
bei r = 7 m mit Tönungsstärke 0,7/0,12 tönten große Boden-/Wasserflächen. EINE
begründete Korrektur aus der Geometrie statt Stellräder-Drehen: **Reichweite 7 → 3,5 m**
(Pool-Fläche ∝ r² ⇒ ~¼) und **Stärke halbiert** (`WISP_LIGHT_GAIN` 0,7 → 0,4,
`WISP_LIGHT_ADD` 0,12 → 0,06) — zusammen ~⅙ der türkis Fläche pro Pool, Zielwert
Mitte des Korridors (ZIELBILD 8,39 %). Ergebnis: **8,64 %** — Gate PASS, praktisch
auf dem ZIELBILD-Wert. Probe-Skript blieb dabei eingefroren (0 Edits).

### Nachbesserung art-director Runde 1 → Runde 2 (Lane-Scope)

art-director Runde 1: **PASS, Note 3** — Kritikpunkte getrennt nach Scope:
- **In dieser Lane behoben (lights.ts):** „flache Ellipsen mit harter Kante" bei den
  Licht-Pools — der lineare Falloff des WISP-GSL-Wraps ging hart auf 0. Fix:
  **Smoothstep-Falloff** (`1.0 − smoothstep(0.0, uWispRadius, d)`, GLSL-ES-1.00-Builtin)
  — Pools gehen weich auf 0, Kante frei. Re-Messung: ground **8,64 % → 8,31 → 8,23 %** ✓
  Korridor PASS — nahe am ZIELBILD-Wert 8,39 %.
- **NICHT in dieser Lane (details.ts = eingefrorene tuerkis-Lane-Basis, Briefing):
  Quad-artige Irrlicht-Kerne, Rausch-Dither im Halo, gleichmäßige Verteilung statt
  Cluster an Props.** Diese Ausführung (WISP_FRAG Kern/Band/Dither, makeWisps-
  Platzierung) ist der Stand der dichte-Lane, deren art-director-Abnahme (K3/K4) die
  Kern-/Halo-/Dither-Ausführung mit PASS Note 4,0 abnahm. Hier als Folge-Karten-Bedarf
  dokumentiert (Werkzeug: details.ts-Lane), nicht als Defekt dieser Lane.
- **Scope-fremd notiert:** game-Frame 0,01 % türkis (Sim-Kamera, s. „Offen“ Punkt 2),
  flat-green-Boden (env-Lane), Gegner-Lesbarkeit im ground-Frame (figuren-Lane).

## Abnahme (K3)

- **Shots (git):** `shots/abnahme/m11-tuerkis-korridor-after-{ground,overview,game}.png`
  (ground = Nahaufnahme/Gate-Frame mit Irrlichtern + türkis Licht-Pools; overview =
  Übersicht mit türkis Punkten auf Wasser + Cluster).
- **Kontaktbogen neben ZIELBILD:**
  `~/games/coding-brain/Wissen/zielbild/m11-tuerkis-korridor-kontaktbogen.png`
  (ZIELBILD | ground | overview), Kopie im Evidence-Dir.
- **art-director Runde 2: PASS, Note 4/5** für den Lane-Beitrag (Emissive-Tönung +
  Punktlicht-Pools; „Runde-1-Befund ‚harte Platten-Kanten‘ sauber gelöst“, hue-sauber,
  korrekt gemessen). Rest-Note 3 für den eingefrorenen details.ts-Stand = Folge-Karten-
  Bedarf (s. „Offen“ Punkte 4–5), von der AD für diese Lane-Abnahme als Scope
  akzeptiert. Runde 1: PASS, Note 3 — harte Pool-Kanten (behandet: Smoothstep-Falloff).
- **reviewer: PASS** (Befunde umgesetzt: „sollte“ — Closures im Frame-Pfad entfernt,
  updateWispLights arbeitet inline wie updateFireflyLights; nits — überzählige Klammer
  props.ts-Kommentar entfernt, Beleg-Lücke der Korrektur-1-Messung geschlossen
  (Probe-Logs im Evidence-Dir), npm-test-Flakiness 1. Lauf 3 fails / 2. Lauf 376 Files
  / 3955 Tests grün — nicht Lane-betroffen, beim Commit-Gate als Fluke werten).
  Scope: `git diff main...HEAD --name-only` = genau die erlaubten Dateien;
  details.ts/water.ts/sprites.ts/propsGltf.ts = 0 Zeilen Diff; tsc rc=0.

## Tests / Build

- `tests/render3d-tuerkis-korridor.test.ts` — 15 Pins: K1 Hue-Familie/wispTint-AN/
  Intensität < 1,2/Call-Sites unverändert; K2 Deckel 4 (2+2)/Radius 3,5/flache
  Lichtfarbe/WISP_GLSL (ein main, flacher Tint, kein Warm-Tint, Stärke 0,40/0,06)/
  Rig-Picks im Radius/Determinismus/Frame-Picks am WISP_VIEW_CENTER ohne Doppel-Belegung/
  Nacht-Tor (t = 1800 ⇒ alle aus)/patchWispReaction (Andock, idempotent, Mut-Rollback).
- `tests/render3d-props-farben.test.ts` — **2 Literal-Pins minimal angepasst** (fremde
  Datei, unvermeidbar, begründet: die geänderten Konstanten waren dort exakt gepinnt;
  alle übrigen Pins referenzieren die Konstanten symbolisch und folgen automatisch).
- `npx tsc --noEmit` rc=0 · `npm test` **376 Files / 3955 Tests grün** ·
  `npm run build` rc=0 (je Karte vor dem Commit).
- `details.ts` byteidentisch zur tuerkis-dichte-Basis (git-Diff: keine Änderung).

## Offen / Empfehlungen (hier bewusst NICHT umgesetzt)

1. **Teich-Glow (water.ts):** Empfehlung an die water-Lane (m11-render3d-water-glint,
   Datei fremd): ein schwacher türkis Emissive-Term auf Wasserzellen nahe der
   WISP-Cluster würde den ZIELBILD-Eindruck „ türkis schimmert aus dem Wasser“
   verstärken — im overview-Frame liegen die meisten türkis Pixel bereits auf dem
   Wasser (dort kommen sie aus den additiven WISP-Punkten); ein GLINT-/Glow-Term
   könnte die 3–12-%-Unterkante auch ohne Cluster-Nähe halten. NICHT gebaut.
2. **Game-Frame (Sim-Kamera) zeigt kaum türkis (0,01 %):** bekanntes Muster der
   Vorgänger-Lanes — die welt-festen Cluster/Punktlichter treffen die wandernde
   Sim-Kamera nicht verlässlich. Die 2 Spieler-nahen Punktlichter wirken, sobald
   der Spieler nahe einer WISP-Basis ist (Spielersicht-Lösung, Offen-Punkt 3 der
   tuerkis-irrlichter-Lane); für eine garantierte Spielersicht wäre ein
   spieler-relativer WISP-Spawn eine eigene Karte (nicht Teil dieses Briefings).
3. **Pilz-Emissive-Wert:** 0,9 bleibt unter dem verworfenen 1,2 — falls eine spätere
   Abnahme den Pilz-Kleckseffekt wieder kritisch sieht, ist 0,7 ein dokumentierter
   Rückweg (Korridor bleibt bei den Licht-Pools allein gesichert: K1-Anteil ≈ +0,5 %).
4. **WISP-Kerne/-Halos/-Verteilung (details.ts) — offiziell notierter Bedarf** (art-
   director Runde 1+2, Note 3 für den eingefrorenen Stand): Quad-artige Irrlicht-Kerne
   durch rundes Kern-Sprite ersetzen, Rausch-Dither im Halo auf 1–2 px Übergangsband
   verengen, Verteilung zu 2–4 Clustern an Props/Pilzen/Ruinen. Werkzeug: eine
   details.ts-Lane (in dieser Lane per Briefing eingefroren).
5. **Billboard-Beleuchtung (art-director Runde 2, Note 4 statt 5):** die türkis Licht-
   Pools wirken nur auf Terrain/Wasser (Shader-Wrap), nicht auf Billboards — Gras-Tuffs
   in Pools bleiben dunkel, das Licht liest sich leicht „draufgemalt". Folge-Karte:
   Billboard-Tint im Punktlicht-Radius (billboards.ts, fremd — Bedarf melden).
