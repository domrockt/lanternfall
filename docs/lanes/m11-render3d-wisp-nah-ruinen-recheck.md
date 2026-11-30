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

(siehe AD-Urteil unten)
