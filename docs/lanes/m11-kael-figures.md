# Lane m11-kael-figures — Kael als 3D-Figur in der Asset-Schmiede (Präzedenz Mira r2/r3)

Stand: 2026-11-28. Worktree `/home/ai/games/lf-lanes/m11-kael-figures` (Branch `m11-kael-figures`).
Owner: asset-smith-Präzedenz (Lane-Runner), Kontrolleur: art-director. Vorlagen: `docs/lanes/m11-assets-figures.md`
(Kael v2 4/5 PASS, Job 20261128-221152-kael-262c) und `docs/lanes/m11-assets-figures-r2.md` (Mira-Korrekturmuster).

Board: #15591 (K1 Rezept), #15592 (K2 Submit), #15593 (K3 Shots + art-director), #15594 (K4 Doku/.lane-done).

## K1 — Rezept-Diff (#15591)

`assets/recipes/kael.json` war der Stand des 4/5-PASS-Renderings (px 64) — Diff gegen das Mira-r3-Muster:

1. **px 64 → 512** (Dom 21:45Z, Billboards 128 Texel/m; Leitfaden §6.1-Update — gleicher Schritt wie Mira r2).
2. **Mönch-Kapuze geometrisch statt adjektivisch** (Mira-Muster, Lehre „Hexenhut-Prior"): „a close-fitting
   rounded dark grey cowl hugging the skull, pushed back clear of the face, the fabric ends at the neck,
   nothing of the hood extends more than 20 percent of head width away from the skull, absolutely no cone,
   no pointed tip, no hat, no tall pointed hat, no hood protruding behind or beside the body".
3. **Gesicht explizit** (befund aus Kael v2: Gesichtssprenkel): „clean flat warm skin with even tone,
   no speckles, no dots, no red patches".
4. **Kettenhemd-Dither** (befund Kael v2: Schachbrett-Dither): „smooth solid mid-grey metal bands …
   no checkerboard dither".
5. **Laternen-Gürtelschnalle** bleibt fester Teil des Gürtels + neue Worker-Schutz-Klausel
   „no separate or dangling objects" (Lehre Mira-KeyError-`animated`).

Nicht angefasst: `assets/recipes/mira.json` (läuft bei m11-assets-figures-r3), `assets/recipes/props/**`,
`assets/recipes/bosses/**`.

Belege: Rezept-Diff im Commit `#15591`; Schmiede-Lehren-Quellen `Wissen/Asset-Schmiede.md`,
`docs/lanes/m11-assets-figures.md` K3, `docs/lanes/m11-assets-figures-r2.md` K1/K3.
