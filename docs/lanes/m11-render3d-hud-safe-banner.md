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
| #17911 K1 | Vorher-Beleg: Banner-Geometrie × Evo-Hint-Zone je safe-Tripel | s. u. |
| #17912 K2 | Fix: `bossBannerViewModel` safe-aware (Legacy-Aufruf bitgleich) | |
| #17913 K3 | Optik: „KAEL" 1 px in der Platte zentrieren + Kerning „KA\|EL" | |
| #17914 K4 | Guard-Test `tests/render3d-hud-safe-banner.test.ts` | |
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
(folgt)

## K4 — Guard-Test (#17914)
(folgt)

## Offene Punkte (geführt, NICHT von dieser Lane gelöst)
1. **main.ts-Verkabelung:** gehört der wartenden Lane `m11-render3d-scene-abnahme` — dort
   `bossBannerViewModel(w, state, safe)` direkt rufen und das Ergebnis als 3. Arg an
   `planHudOverlay` geben (oder `hudViewModelWithBoss` weiter nutzen, solange der
   `safe=undefined`-Vertrag gelten soll). Diese Lane fasst main.ts NICHT an.
2. **Demo-Countdown (300-s-Zyklus) bleibt:** echter Wert kommt aus der Sim
   (BossSpawn-Intervall 5 min = 300 s, Dom) — gleiche Verkabelungs-Lane.
3. Countdown-Wert/Phase-Hysterese: siehe m11-render3d-hud-boss-banner.md Offener Punkt 2.
