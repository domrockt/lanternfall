# Lane m11-tests-scene-probe-404-fix (2026-11-29)

**Auftrag:** Route-Interception in `scripts/m11-render3d-scene-probe.mjs` (Z. 160–166) beantwortete jede
`/v2/props/*.glb`-Anfrage, die nicht in der alten `glbJobs`-Liste stand, selbst mit 404 — auch die inzwischen
nach `dist/v2/props` importierten Props (Merge `m11-render3d-props-dist-404`). Folge: gefälschte 404 +
Fallback-Klötze in Szenen-Abnahmen (Befund claude 15:27Z, Kanal `[50f539]`; engine-dev 15:44Z LATER → Fix-Job,
kein Owner). Karten #21749 (Baseline) / #21750 (Fix).

## Fix (Karte #21750, nur die eine Stelle, kein Spiel-Code)

Vorher (Z. 160–166): `if (!dir) return route.fulfill({status: 404})` / fehlende Forge-Datei → `fulfill 404`.
Nachher: Forge-GLB (falls vorhanden) wird serviert, **sonst `route.continue()`** — der statische Server liefert
dann `dist/v2/props/<name>.glb` bzw. einen *echten* 404. `glbJobs` bleibt als **Vorrang-Quelle** für die
Schmiede-GLBs erhalten (Z. 169 nutzt es priorisiert, mit dynamischem `glbJobDir`-Fallback).
Zusätzlich (Edit 1, für den Vorher/Nachher-Beleg): Probe listet alle `*.glb`-Antworten ≥ 400 in `result.glb404`.

## Belege (Vorher/Nachher, gleicher Build 89d6db39, gleicher Entry-Pfad `render3d/index.html?res=host&sim=bind`)

JSON: `~/games/.evidence/m11-tests-scene-probe-404-fix/scene-{before,after}.json`
Shots: `shots/abnahme/m11-scene-probe-fix-{before,after}-{gameentry,uebersicht,nah,ufer}.png` (8 Stück, in git)

| Messgröße | before | after |
|---|---|---|
| GLB-404-Antworten (route-seitig fälschend) | **14** (7 eindeutige Namen) | **0** |
| `propsStatus.failed` | 7 Props („HTTP 404") | **[]** |
| `propsStatus.fallback` | 8 ruin_*-Arten | **1** (`ruin_fence`) |
| glbInstances / fallbackInstances | 43 / 55 | 56 / 42 |
| Probe rc / JS-Fehler | 0 / 0 | 0 / 0 |
| Renderer (Pflicht) | Mesa Intel(R) RPL-S (iGPU, gültig) | Mesa Intel(R) RPL-S |

Vorher-404-Liste (alle 7 im Build **vorhanden** → 100 % gefälscht): `ruinen-kapellenwand`, `ruinen-mauer-fragment`,
`ruinen-saeule-geborsten`, `ruinen-bogen-gestuerzt`, `ruinen-treppe`, `ruinen-statue`, `ruinen-brunnen`
(je 2× angefordert = 14 Responses; Beleg JSON `glb404`).

## Abgleich mit engine-dev-Stand 16:29Z

engine-dev nannte 5 „echte" 404: `leuchtpilz`, `mooskiesel`, `bogen-gestuerzt`, `brunnen`, `obelisk`.
Ist-Stand nach dem Fix: **0 echte 404** — alle 5 GLBs liegen inzwischen in `dist/v2/props` und laden
(leuchtpilz/mooskiesel/obelisk schon im Vorher-Lauf geladen, bogen-gestuerzt/brunnen laden nach dem Fix).
Der Bestand hat seit 16:29Z gedriftet; die Eskalation der 404 an die Import-Pipeline ist damit gegenstandslos.
Zeile in `~/games/.assetforge/requests.md` (2026-11-29, Import-Pipeline P0) dokumentiert das Ergebnis + den
verbleibenden Bedarf: **`ruin_fence` hat kein GLB im Build** (42 Fallback-Instanzen, kein 404) — Import-Pipeline-Thema,
von dieser Lane bewusst NICHT gefixt (Abnahme-Punkt 2).

## Abnahme-Kriterien

1. Vorher/Nachher-Beleg als JSON + Shot: ✅ (Pfade oben; Kriterium „0 gefälschte 404 für im Build vorhandene
   GLBs" erfüllt — after-Liste leer; fehlende Dateien: keine, `ruin_fence` ist ein fehlendes GLB-Binding ohne 404).
2. Keine Spiel-Code-Änderung: ✅ nur `scripts/m11-render3d-scene-probe.mjs` + Belege; Meldung in
   `~/games/.assetforge/requests.md` + Lane-Doku.
3. Probe-Lauf rc=0, 0 JS-Fehler: ✅ (before und after).
4. Build + Tests grün: siehe Commit-Nachricht (`npm run build` rc=0, Full-Suite vor Commit).
5. Keine Änderung an anderen Probe-Skripten; Routen-Logik nur an der einen Stelle: ✅ `glbJobs`-Liste als
   Vorrang-Quelle erhalten, `fulfill 404` entfallen.

## Offen / Hinweise für den Merge

- Andere Probe-Skripte mit demselben Muster (z. B. `m11-render3d-light-probe.mjs` nutzt ähnliche Route-Logik)
  wurden NICHT angefasst (fremde Dateien). Falls dort dieselbe fulfill-404-Logik steht, dürfte derselbe Fix
  nötig sein — Bedarf als Fund gemeldet, nicht selbst repariert.
- Board: #21749/#21750 → done nach Review.
