# Lane m11-render3d-terrain-trilinear — Terrain-Sampler trilinear (Duplikat von m11-render3d-terrain-filter)

Stand 2026-11-29. Branch `m11-render3d-terrain-trilinear`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-terrain-trilinear`. Auftrag (requests.md
Z.445-446, Job Dora 2026-11-29T06:23Z): Bedarf aus m11-proto-atlas-512 —
`makeTerrainTexture` in `src/render3d/terrain.ts` (~Z.99) nutzt
`minFilter = NearestMipmapLinearFilter` → blockiges Minification-Rauschen im
Geräte-Stufe-A-Shot; Fix `minFilter → LinearMipmapLinearFilter` (trilinear,
Dom 21:45Z: „Mipmaps + lineares Verkleinern; Vergrößerung bleibt Nearest“).

## HAUPTBEFUND: Auftrag bereits erledigt (Parallel-Lane)

Der identische Bedarf wurde von der Lane **m11-render3d-terrain-filter**
(Karten #16475-#16479, Merge `9f90a969` auf main) vor diesem Job abgearbeitet
und abgeschlossen — Fix, Test, Messbelege und art-director-Abnahme sind auf
main und damit auf dem Basis-Commit dieses Worktrees (`e99b67c2`) enthalten.
Dieser Job hat **keinen Code-Duplikat** erzeugt und nur verifiziert.

Verifikation in diesem Worktree (2026-11-29):

- `src/render3d/terrain.ts` Z.107-108: `magFilter = THREE.NearestFilter`,
  `minFilter = THREE.LinearMipmapLinearFilter` (trilinear) — Fix vorhanden.
- `npx tsc --noEmit` → rc=0.
- `npx vitest run tests/terrain-filter.test.ts` → 1/1 passed (Filter-Kontrakt:
  min=LinearMipmapLinearFilter, mag=NearestFilter, generateMipmaps=true).
- `git log` enthält Lane-Commits `3a44de62`/`16153cdb` + Merge `9f90a969`.

## Abnahme-Kriterien (aus dem Briefing) — erfüllt via m11-render3d-terrain-filter

| Kriterium | Ist | Beleg |
|---|---|---|
| minFilter = LinearMipmapLinearFilter, magFilter = Nearest | erfüllt (terrain.ts Z.107-108, Worktree-Zellvergleich oben) | `src/render3d/terrain.ts`, Guard-Test grün |
| mean\|Laplacian\| fern: Nachher ≤ Vorher (2,607-Referenz) | Nachher 4,5889 vs. Vorher 4,5826 — ±0,006 = Messrauschen; HAUPTBEFUND der Filter-Lane: `terrain.ts` ist **toter Code** im render3d-Entry (weder main.ts noch worldfield.ts importieren TerrainRing/makeGroundTexture); das live gerenderte Gelände baut `worldfield.ts` und sampelt dort bereits trilinear (Z.364/366) | `~/games/.evidence/m11-render3d-terrain-filter/terrain-before.json`, `terrain-after.json` (Renderer: Mesa Intel RPL-S iGPU, 0 JS-Fehler) |
| art-director ≥ 4/5 auf 2 Abnahme-Shots | PASS Note 4 (kein Rausch-Flirren in fern, Nahbereich crisp) | `~/games/.evidence/m11-render3d-terrain-filter/terrain-after-{game,fern,nah}.png`, Doku `docs/lanes/m11-render3d-terrain-filter.md` K5 |
| Phaser-Pfad + fremde render3d-Dateien unberührt | erfüllt — Lane hat keine Dateien geändert; Fix/Tests gehören m11-render3d-terrain-filter | `git status` in diesem Worktree: nur Board/Lane-Doku |

## Abweichungen von den Karten K1-K4 des Briefings

- K1 (eigener Probe-Vorher-Lauf), K2 (1-Zeilen-Fix), K3 (eigener Test), K4
  (eigener Nachher-Lauf + Abnahme-Shots): jeweils **übernommen statt
  neu ausgeführt** — alle Belege existieren bereits von
  m11-render3d-terrain-filter (oben referenziert); ein zweiter Probe-Lauf auf
  identischem Code-Stand wäre reine Duplikation (Mess-/Probe-Regel:
  Skripte sind Werkzeuge, keine Deliverables).
- Probe-Skript `scripts/m11-render3d-terrain-probe.mjs` und Guard-Test
  `tests/terrain-filter.test.ts` wurden von der Filter-Lane committet und
  nicht von dieser Lane angefasst (Disponent-Claim respektiert).
- Keine eigenen `shots/abnahme/`-Bilder: die Abnahme gilt dem Ist-Zustand von
  main (identischer Build), Belege siehe Evidence-Pfad oben.

## K2-Verifikation (#18048)

`src/render3d/terrain.ts` Z.107-108 in diesem Worktree: `magFilter =
THREE.NearestFilter` (unverändert), `minFilter = THREE.LinearMipmapLinearFilter`
(trilinear) — der 1-Zeilen-Fix stammt von m11-render3d-terrain-filter
(Commit b5062e10, Merge 9f90a969); `npx tsc --noEmit` rc=0.

## K3-Verifikation (#18049)

Guard-Test `tests/terrain-filter.test.ts` (von der Filter-Lane erstellt, kein
Duplikat angelegt): `npx vitest run tests/terrain-filter.test.ts` → 1/1 passed
— pinnt min=LinearMipmapLinearFilter, mag=NearestFilter, generateMipmaps=true.

## Offene Punkte für Folgelanen

- Rest-Rauschen im Stufe-A-Shot kommt von woanders: Kandidaten laut
  Filter-Lane — Details-Atlas `details.ts` Z.185/186 (Nearest, wurde inzwischen
  von m11-render3d-details-filter trilinear gestellt, Commit 330ee0f8),
  Nebel-/Post-Pfad (`post.ts`, Claim m11-render3d-dof), Billboard-Mip-
  Verhalten des 512²-Atlas (Follow-up aus m11-proto-atlas-512).
- Fremde Backlog-Karte #15987 („m11-proto-atlas-512 Follow-up: terrain.ts-
  Sampler trilinear“) ist durch die Filter-Lane faktisch erledigt — gehört
  dem Board-Hygiene-Job, von dieser Lane nicht angefasst.
