# Lane m11-render3d-hud-safe-banner — Safe-Area-fähiges Boss-Banner + "KAEL"-Optik

Stand: 2026-11-29 (Versuch 1). Owner: ui-dev (Lea). Basis: main 321ae34e (Worktree
`/home/ai/games/lf-lanes/m11-render3d-hud-safe-banner`, Branch `m11-render3d-hud-safe-banner`).

## Ziel
Offene Punkte 1 + 4 der Lane m11-render3d-hud-boss-banner (docs/lanes/m11-render3d-hud-boss-banner.md):
(1) `bossBannerViewModel` ist safe-blind (`bossBarGeometry`/`bossNamePlateRect` sind hud-core-API
ohne safe) — bei `top > 0` wandert die Evo-Hint-Zone in die Boss-Platte, der 0-Überlappungs-AC
bricht. (2) art-director R2 (4,3/5) Optik-Nachtrag: „KAEL" 1 px in der Platte zentrieren,
Kerning „KA|EL" prüfen.

**Bereich (Disponent):** nur `src/render3d/hud.ts`, `tests/render3d-hud-safe-banner.test.ts`,
diese Doku, `shots/m11-render3d-hud-safe-banner-*`, `.lane-done`. `main.ts` bleibt UNBERÜHRT
(Demo-Countdown 300-s-Zyklus bleibt; echte Sim-Anbindung gehört der wartenden Lane
m11-render3d-scene-abnahme). `tests/render3d-hud-boss-banner.test.ts` bleibt UNVERÄNDERT
(bestehender Vertrag muss grün bleiben).

## Karten
| Karte | Inhalt | Ergebnis |
|---|---|---|
| #17911 K1 | Vorher-Beleg: Banner-Geometrie × Evo-Hint-Zone je safe-Tripel | b0cabb07 — top>0 bricht AC (864/540/432 px²) |
| #17912 K2 | Fix: `bossBannerViewModel` safe-aware (Legacy-Aufruf bitgleich) | 59053a7b — Legacy byte-identisch belegt |
| #17913 K3 | Optik: „KAEL" in der Platte zentrieren + Kerning „KA\|EL" | dcb4566e — art-director R4 PASS 4,7/5 |
| #17914 K4 | Guard-Test `tests/render3d-hud-safe-banner.test.ts` | f618e1b3 — 5/5 grün, AC erfüllt |
| #17915 K5 | Doku final + `.lane-done` | |

## K1 — Vorher-Beleg (#17911)
Beleg-JSON: `~/games/.evidence/m11-render3d-hud-safe-banner/k1-before.json`
(gerechnet mit dem ECHTEN hud-core-Code via Temp-Vitest-File; Mess-Skript ist Werkzeug,
nicht Deliverable — nach dem Lauf gelöscht. Evidenz liegt gemäß Lane-Regeln außerhalb des
Repos, daher statt `shots/*-before.json` dieser Pfad).

Geometrie (640er-Referenz-HUD, `hudAnchorBoxes(640, 360, {iconCount:4}, safe)`):
Evo-Hint-Zone y `15+topOff..30+topOff` (topOff = `max(1, top) - 1`), x `330+sideShift..450+sideShift`;
Boss-Banner safe-blind: Platte 202..438 × 30..42, Bar 202..438 × 44..56, Countdown 202..438 × 58..65.

| Triple | topOff | Evo-Hint y | Überlappungen (Zone: px²) |
|---|---|---|---|
| top=0 side=0 | 0 | 15..30 | keine (bündig, AC grün) |
| top=20 side=0 | 19 | 34..49 | Platte 864, Bar 540 |
| top=47 side=0 | 46 | 61..76 | Countdown 432 |
| top=20 side=12 | 19 | 34..49 (x 342..462) | Platte 768, Bar 480 |
| top=47 side=12 | 46 | 61..76 (x 342..462) | Countdown 384 |

**Befund bestätigt:** der 0-Überlappungs-AC bricht bei jedem `top > 0`-Inset — genau die
Lücke, die der bisherige Vertrag („3D-HUD rendert `safe=undefined`") nur per Konvention
zugedeckt hat. Unit-Stand vor dem Fix: `npx vitest run tests/render3d-hud*.test.ts` grün
(28/28, Stand b90b85ba..321ae34e unverändert).

## K2 — Fix: `bossBannerViewModel` safe-aware (#17912)
Umsetzung in `src/render3d/hud.ts`:
- Neu `bossBannerTopOffset(safe)` = `hudTopMargin(HUD_TOP_Y, safe?.top ?? 0) - HUD_TOP_Y`
  (derselbe topOff, um den hud-core ALLE oberen Zonen verschiebt).
- `bossBannerViewModel(width, boss, safe?)`: Platte/Bar/Countdown/Block-Glyphen wandern um
  diesen topOff — die Relativgeometrie zur Evo-Hint-Zone bleibt exakt wie bei top=0, damit
  ist der 0-Überlappungs-AC je Inset-Kombination strukturell erhalten (Guard-Test K4).
  Seiten-/Boden-Insets ändern die Y-Trennung nicht (x-Überlappung Platte/Evo-Hint existiert
  schon bei top=0 bündellos und ist harmlos — der AC trennt über y; belegt in K1 top=0-Zeile).
- **Vertraglicher Fallback:** `safe = undefined` (oder top=0) → topOff 0 → BITGLEICH.
  Beleg byte-genau: Legacy-VM + Ops (3 Phasen + Legacy-Demo) vor/nach dem Fix via
  `git stash`-Lauf verglichen — `diff` leer
  (`~/games/.evidence/m11-render3d-hud-safe-banner/k2-legacy-before.json` ==
  `k2-legacy-after.json`).
- **`hudViewModelWithBoss` leitet `safe` bewusst NICHT an den Banner weiter:** der
  bestehende Vertrag „3D-HUD rendert `safe=undefined`" bleibt gepinnt
  (tests/render3d-hud-boss-banner.test.ts, unverändert grün — 27/27 mit hud-bind).
  Safe-aware Pfad für die Verkabelungs-Lane: `bossBannerViewModel(w, state, safe)` direkt
  rufen und als 3. Arg an `planHudOverlay` geben (K4 testet genau diesen Pfad).
- `npx tsc --noEmit` rc=0.

## K3 — Optik: „KAEL"-Zentrierung + Kerning (#17913)
- **1-px-/Vertikalzentrierung (2 Runden art-director):** `BOSS_TITLE_DY` 5 → 4 in
  `src/render3d/hud.ts` (Platte 12 px, Glyph 7: vorher bodenbündig oben 5/unten 0).
  art-director **R3: FAIL 3,7/5** — DY 4 = Margins 4:1, „KAEL" klebte an der Oberkante;
  Vorgabe: DY 3 (oben 3/unten 2 = optische Zentrierung, typografisch ½ px über der
  geometrischen Mitte, korrekt für Cap-Text ohne Descender). Umgesetzt: `BOSS_TITLE_DY = 3`.
  Nur Text-Layout, keine Farben/Phasen.
- **Kerning „KA|EL" geprüft** (echtes GLYPHS-Raster, Advance 6, Glyph 5):
  Beleg `~/games/.evidence/m11-render3d-hud-safe-banner/k3-kerning.json` — leere Spalten
  zwischen Nachbar-Glyphen je Zeile: K|A min 1, A|E min 1, E|L min 1 → **keine Kollision,
  gleichmäßiges Kerning** (uniformer 1-px-Spalten-Abstand im Zeilenkörper), kein Fix nötig.
  art-director R3: Kerning/Lesbarkeit 5,0/5.
- **Abnahme-Shots (960×540, über echter 3D-Welt via m11-render3d-hudboss-probe):**
  `shots/m11-render3d-hud-safe-banner-announce-960x540.png` (Platte + „KAEL" + Countdown),
  `shots/m11-render3d-hud-safe-banner-active-960x540.png` (Platte + HP-Blöcke); Kopien in
  `~/games/.evidence/m11-render3d-hud-safe-banner/`. Probe pass=true (12/12 Kombis,
  auditHudOps leer, 0 Überlappungen). Die vom Probe überschriebenen fremden
  `shots/abnahme/m11-render3d-hud-boss-banner-*.png` wurden per `git checkout --` restauriert
  (nicht meine Claims).
- **Fremd-Touch begründet (Disponent):** eine Zeile in `.gitignore`
  (`!shots/m11-render3d-hud-safe-banner-*`) — ohne Whitelist sind meine claim-listigen
  Abnahme-Shots nicht commitbar (`shots/*` global ignoriert); sonst keine Fremd-Datei
  angefasst.
- `npx tsc --noEmit` rc=0.
- **art-director-Sichtung (Verlauf):** R3 FAIL 3,7/5 (DY 4 = Margins 4:1, Oberkanten-Kleber)
  → DY 3 umgesetzt → R4 **FAIL 3,1/5 mit berechtigtem Belegketten-Einwand**: die Shots
  belegten noch den alten DY=5-Stand — Ursache war KEIN Cache, sondern ein Pipeline-Fehler
  dieser Lane (nach dem Probe-Lauf wurde `git checkout -- shots/abnahme/` ausgeführt und
  damit die frischen Shots durch die committeten alten Stände ersetzt, BEVOR sie kopiert
  wurden). Belegkette repariert (Probe rc=0/pass, erst Kopie, dann Restaurierung der fremden
  shots/abnahme-Dateien), eigene Pixel-Messung als Evidenz
  (`~/games/.evidence/m11-render3d-hud-safe-banner/k3-dy3-pixelmessung.json`: beide Phasen
  Tinte y 66–79 Device, Gap oben 6/unten 4 Device-px = 3/2 logisch, Tinten-BBox x 936–981
  identisch zu allen Runden) → **R4: PASS 4,7/5** (Zentrierung 4,7, Kerning 5,0, Rest 4,6).
  Feldnotiz des art-director (NICHT diese Lane): Welt hinter dem HUD helles Tagesgrün statt
  Moor/Nacht — bei der nächsten Welt-/Licht-Karte gegen v2-Kriterien prüfen.

## K4 — Guard-Test (#17914)
`tests/render3d-hud-safe-banner.test.ts` — 5 Tests:
1. **0 Überlappungen je safe-Tripel:** 6 Tripel (top 0/47/20 × Seiten-Inset 0/12) × 3 Phasen ×
   3 Breiten (640/960/1280) = 54 Kombinationen — Boss-Op-Differenz gegen ALLE Kern-HUD-Zonen
   (mit demselben safe gerechnet), `auditHudOps` leer, Banner-Kanten exakt am
   hud-core-topOff.
2. **Legacy-Bitgleich:** `bossBannerViewModel(w, state)` === explizite Null-Insets (struktur-
   und op-identisch); `hudViewModelWithBoss` leitet safe NICHT weiter (Platte bleibt bei
   BOSS_PLATE_Y auch bei top=47, Kern-Strip wandert — Vertrag gepinnt).
3. **Platten-Zentrierung:** Titel oben 3/unten 2 (topPad ≥ (12−7)/2, bottomPad ≤ topPad),
   horizontal Textmitte ±0,5 px um die Plattenmitte.
4. **bossBannerTopOffset:** undefined/0/1 → 0 (Legacy bitgleich), 2 → 1, 20 → 19, 47 → 46.
5. **Kerning-Pin „KAEL":** min. 1 leere Spalte zwischen je zwei Nachbar-Glyphen (K|A, A|E, E|L).

Ergebnis: tsc rc=0; 5/5 grün; `tests/render3d-hud-boss-banner.test.ts` unverändert (14/14 grün).
Full-Suite unter Parallel-Last (load avg 38, 43 fremde Prozesse): 3275–3276/3277 grün, 1–2
Last-Flakes pro Lauf (wechselnd: `render3d-fx-layer` Heap-Budget 5,76 MB > 4 MB,
`sim-parity-guard` 30-s-Live-Lauf) — **beide einzeln grün** (fx-layer 14/14, sim-parity 1/1),
beide berühren `hud.ts` nicht (fx-layer.ts/Sim-Kette); kein Hinweis auf Regression durch diese
Lane. Bei ruhiger Maschine (Merge-Gate) erneut zu prüfen.

## K5 — Abschluss (#17915)
Alle 5 Karten committed (eine Karte = ein Commit, Präfix
`M11-m11-render3d-hud-safe-banner:`). Abnahmekriterien erfüllt:
- 0 Überlappungen je getestetem safe-Tripel (54 Kombis, Guard-Test K4); Legacy-Aufruf
  byte-identisch (K2-Beleg + Test-Pin).
- tsc rc=0; gezielte Tests grün (safe-banner 5/5, boss-banner-Vertrag 14/14 unverändert,
  hud-bind 13/13); Full-Suite unter Parallel-Last 3275–3276/3277 mit Last-Flakes fremder
  Mess-Tests (einzeln grün, siehe K4).
- art-director-Sichtung Banner-Optik: **PASS 4,7/5** (R4, Shots 960×540, pixel-verifiziert).
- Grenzen eingehalten: nur `src/render3d/hud.ts`, eigener Test, Lane-Doku, eigene Shots,
  `.gitignore`-Whitelist-Zeile (begründet, einziger Fremd-Touch). `main.ts` und
  `tests/render3d-hud-boss-banner.test.ts` UNBERÜHRT.

Belege (außerhalb des Repos): `~/games/.evidence/m11-render3d-hud-safe-banner/`
(k1-before.json, k2-legacy-before/after.json, k3-kerning.json, k3-dy3-pixelmessung.json,
Shots-Kopien). In git: `shots/m11-render3d-hud-safe-banner-{announce,active}-960x540.png`.

## Offene Punkte (geführt, NICHT von dieser Lane gelöst)
1. **main.ts-Verkabelung:** gehört der wartenden Lane `m11-render3d-scene-abnahme` — dort
   `bossBannerViewModel(w, state, safe)` direkt rufen und das Ergebnis als 3. Arg an
   `planHudOverlay` geben (oder `hudViewModelWithBoss` weiter nutzen, solange der
   `safe=undefined`-Vertrag gelten soll). Diese Lane fasst main.ts NICHT an.
2. **Demo-Countdown (300-s-Zyklus) bleibt:** echter Wert kommt aus der Sim
   (BossSpawn-Intervall 5 min = 300 s, Dom) — gleiche Verkabelungs-Lane.
3. Countdown-Wert/Phase-Hysterese: siehe m11-render3d-hud-boss-banner.md Offener Punkt 2.
