# Lane m11-render3d-res-param — Query-Param `?res` (FIX 2, m11-proto-device-r2)

**Datum:** 2026-11-29 · **Branch:** `m11-render3d-res-param` · **Worktree:** `/home/ai/games/lf-lanes/m11-render3d-res-param`
**Karte:** #17160 (Doku-only Abschluss) · **Ergebnis: DUP – Ziel bereits von `m11-render3d-res-query` geliefert, keine src-Änderung**

## Auftrag (Briefing)

FIX-Empfehlung 2 aus m11-proto-device-r2: Stufen-Schalter der Render-Auflösung
als Query-Param (`?res=native|75|50`) in `src/render3d/main.ts` — statt nur
`__lf3d.setResolution(w,h)`; langfristig Entfall des LF_3D_PX-Build-Transforms.

## K1 — Verfügbarkeit + zentraler Befund: bereits geliefert (DUP)

Geprüft am 2026-11-29 gegen `origin/main`:

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| `merge-m11-render3d-sim-bind` in main | `git merge-base --is-ancestor m11-render3d-sim-bind origin/main` | **rc=0** — Merge 075c3d45 (`Merge branch 'm11-render3d-sim-bind'`) + ac3d7709 (Kontroll-Screenshots) in main |
| `m11-render3d-hud-bind` in main | `git merge-base --is-ancestor m11-render3d-hud-bind origin/main` | **nicht in main** — Branch-Tip e2a9b09b (K1–K5 done), wartet auf Merge |

**Aber:** Die K1-Abhängigkeit ist gegenstandslos, denn das **Ziel der Lane ist
bereits vollständig in main** — geliefert von der Lane **`m11-render3d-res-query`**
(#15892–#15895, Worktree `/home/ai/games/lf-lanes/m11-render3d-res-query`,
Doku `docs/lanes/m11-render3d-res-query.md`):

- `git merge-base --is-ancestor 25d83952 origin/main` → **rc=0**
- Commit 25d83952: „#15892 K1 – Query-Param ?res=native|75|50 in render3d/main.ts“
- Merge 08d7718b (`Merge branch 'm11-render3d-res-query'`) + 90716708 (Kontroll-Screenshots) in main
- Lane abgeschlossen (8c847c53 „#15895 K4 – Lane abgeschlossen“)

### Ist-Stand in main (verifiziert im Worktree-Stand, identisch zu origin/main für die relevanten Dateien)

- `src/render3d/main.ts` enthält `RES_STAGES` (native 2560×1600 / „75“ 1920×1200 /
  „50“ 1280×800 / zusätzlich `host` 1280×720 für Host-Aufnahmen), `resolveResStage()`
  mit Default **native** ohne Param, unbekannter Wert → native + `console.warn`
  (`main.ts:34-56`), und exposiert `resStage` im `__lf3d`-Hook (`main.ts:316`).
  Dieselben Puffergrößen wie `__lf3d.setResolution` in der device-r2-Messung.
- `vite.config.ts:57-60`: LF_3D_PX-Build-Transform ist **ENTFERNT** (K2 von
  res-query, Commit 30b7b74d) — Begründungskommentar verweist auf den Query-Param.
  Der Befund „Transform redundant“ aus dem Briefing ist damit bereits umgesetzt
  (Entfall erfolgt, nicht nur befounden); `vite.config.ts` wurde von dieser Lane
  nicht angefasst.
- Host-Belege + dist-Smoke (0 JS-Fehler, Renderer-String Mesa Intel RPL-S):
  `~/games/.evidence/m11-render3d-res-query/` (`k2-dist-smoke.json`,
  `k2-phaser-bitgleich.json`, `k3-host-shots.json` + 3 Stufen-Shots).

## Abgrenzung zu den geplanten Karten K2–K5

| Geplant | Befund |
|---|---|
| K2 Query-Param-Parsing | **existiert** (res-query #15892) — kein Duplikat gebaut |
| K3 Guard-Test `tests/render3d-res-param.test.ts` | **existiert nicht**; res-query hat stattdessen dist-Smoke (alle 3 Stufen + Default + `res=foo`→native+Warn) als Beleg. Ein Vitest-Guard wäre ein kleines Nachzieh-Karten-Thema (offener Punkt unten) |
| K4 Probe-Skript | **existiert funktional** in res-query (dist-Smoke + Host-Shots, `~/games/.evidence/m11-render3d-res-query/`) — kein eigenes `scripts/m11-render3d-res-probe.mjs` gebaut (Duplikat-Vermeidung) |
| K5 Doku + Screenshots | diese Doku; Screenshots liegen als res-query-Belege vor |

## Offene Punkte

- **Guard-Test nachziehen (klein):** Parsing-Logik `resolveResStage()` (main.ts)
  ist reine Logik, aber via `location.search` gekoppelt — ein Test müsste die
  Map/Default/Warn-Regeln gegen die exportierte Stufen-Map prüfen. Nicht in
  dieser Lane (Doku-only, keine src/test-Änderung laut K1-Regel), als
  Eine-Zeile-Bedarf an eine Folge-Lane gemeldet.
- **`m11-render3d-hud-bind` wartet weiter auf Merge in main** (Branch-Tip
  e2a9b09b, Lane intern done). Das Briefing hatte main.ts als von hud-bind
  belegt geführt — für den Query-Param irrelevant (res-query hat ohne
  hud-bind gemerged und ist in main), für künftige HUD-/main.ts-Lanes aber
  relevant: main.ts wird von hud-bind nochmal geändert (Stage-Div, HUD-Overlay,
  vereintes resize()).

## Fazit

Keine src-Änderung, kein Duplikat-Commit, kein Warten auf fremde Lanes
(K1 einmalig geprüft, Beleg oben). Lane als **DUP/Doku-only** abgeschlossen.
