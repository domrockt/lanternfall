# Lane m11-build-fxbake-copy — Build-Fix: fx-bake.json nach dist/render3d/gen/ kopieren

Datum: 2026-11-30 · Branch `m11-build-fxbake-copy` · Karten #26818–#26821

## Ziel

Der render3d-Entry fetcht relativ `"gen/fx-bake.json"` (`src/gfx/gen-fx.ts:43`) →
`/render3d/gen/fx-bake.json`. `public/gen/fx-bake.json` ist Repo-Bestandteil
(2 164 456 B, Commit 1a124001, Lane m11-gfx-ladezeit-bake), aber Build-Pass 2
(`buildRender3dEntry`, `publicDir: false`) kopierte es NICHT nach
`dist/render3d/gen/` → 404 bei jedem dist-/APK-Boot; gen-fx lief auf dem
pixelidentischen prozeduralen Fallback (nur Kaltstart-Kosten, kein Spielfehler).

Hebel: Kopierzeile in `vite.config.ts` nach dem `copyPropsGlbsToDist`-Muster.
Tabus eingehalten: `src/gfx/gen-fx.ts`, `scripts/m11-atlas-ktx2-bake.mjs`,
`public/v2/textures/**`, `public/hero-sheets/**` unangetastet; kein Verhalten am
Spiel-Entry.

## Karten

| Karte | Was | Commit | Beleg |
|---|---|---|---|
| #26818 K1 | Vorher: `npm run build` rc=0, `dist/render3d/gen/fx-bake.json` fehlt (`destExists: false`, Quelle 2 164 456 B vorhanden) | 7ff794c4 | `~/games/.evidence/m11-build-fxbake-copy/k1-vorher-dist.json` |
| #26819 K2 | Fix: `FX_BAKE_COPY`-Liste + `copyFxBakeToDist()` in `buildRender3dEntry` (stiller Skip, wenn Quelle fehlt — Export-/CI-Maschine) | 726711ab | `~/games/.evidence/m11-build-fxbake-copy/k2-nachher-dist.json` |
| #26820 K3 | `tests/build-fxbake-copy.test.ts` pinnt Kopierliste + fetch-Pfad-Vertrag + Nachher-Bytegleichheit; `scripts/m11-fxbake-copy-probe.mjs` (3/3 PASS) | 6d8064ed | `~/games/.evidence/m11-build-fxbake-copy/k3-probe.json` |
| #26821 K4 | Diese Doku | siehe letzter Commit | — |

## Abnahme (erfüllt)

- Nach `npm run build` (rc=0) existiert `dist/render3d/gen/fx-bake.json` und ist
  **bytegleich** mit der Quelle: 2 164 456 B = 2 164 456 B, `bytegleich: true`
  (`k2-nachher-dist.json`, Probe `k3-probe.json`: 3/3 PASS).
- Tests: gezielte Suite 4/4 grün; **Full-Suite 493 Files / 5 017 Tests grün**
  (`~/tmp/m11-fxbake-k3-tests.log`), `npx tsc --noEmit` rc=0.
- Bestands-Build-Ausgaben unverändert: der Fix fügt ausschließlich eine
  `copyFileSync`-Kopie einer bestehenden Repo-Datei hinzu; Build-Log identisch
  bis auf die neue Datei im Ziel-Baum (keine weiteren Entries, kein
  `publicDir`-/Input-Verhalten geändert).

## Kaltstart-Relevanz

Mit dem Fix lädt der render3d-Entry `gen/fx-bake.json` im dist-/APK-Boot
erfolgreich → `createFxTextures` nimmt den **Fast-Path** (putImageData aus dem
Bake) statt ~2,1 Mio 1×1-fillRects des prozeduralen Fallbacks. Der Fallback
bleibt unverändert und pixelidentisch (Node-Tests decken ihn weiter ab) — es
entfallen nur die Kaltstart-Kosten des Fallback-Bakes im dist-/APK-Lauf. Dev
 serviert `public/` direkt, dort ändert sich nichts.

## 404-Liste der boot-404-Kette — um diesen Punkt gekürzt

`docs/lanes/m11-assets-boot-404-kette.md` (Tabelle Zeile 2 + REST-Zeilen) führte
`/render3d/gen/fx-bake.json` als letzten verbleibenden 404 („REST — fremd,
Hebel vite.config.ts"). Genau dieser Punkt ist mit #26819 behoben: Nach dem
Merge dieses Branches listet der K4-Beleg-Lauf der Kette
(`boot404-k4-abnahme.json`-Nachfolger) für fx-bake **0× 404**; die Kette kann
ihren Abschluss-Beleg (0 pageerrors / 0 404 im dist-Lauf) damit fahren.
Die Datei der Kette ist fremd geclaimed — ich habe sie nicht angefasst; dies
hier ist der Verkürzungs-Nachweis für den Merge.

## Vorher-Belege der Ausgangs-Kette (wiederverwendet)

- `~/games/.evidence/m11-assets-boot-404-kette/boot404-k1-vorher.json`
- `~/games/.evidence/m11-assets-boot-404-kette/boot404-k2-kael.json`
- Commits der Kette: 63b62cd7 / c130c3db; Renderer Mesa Intel RPL-S; 0 pageerrors.
- Der Kael-404 selbst ist mit Karte #26647 behoben (nicht Teil dieser Lane).
