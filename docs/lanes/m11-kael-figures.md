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

## K2 — Submit + Render (#15592)

| Figur | Job-ID | Status | Output |
|---|---|---|---|
| Kael (Korrektur-Rezept, 1 Submit) | 20261128-232718-kael-c87d | queued (Submit 23:27Z) | `~/games/.assetforge/done/<id>/` nach Lauf |

- Genau **ein** Submit (Lane-Regel). Queue beim Submit: 5 Voraufträge (boss-pale-shepherd, ruinen-obelisk,
  ruinen-set-steine, ruinen-torbogen, mira-83ec der r3-Lane) + 1 running (boss-hollow-king) — Wartezeit
  ~20–30 min ist Schmiede-Auslastung, kein Fehlerfall.
- Bei Run-Error: **kein zweiter Submit**, Bedarfsmeldung in `~/games/.dispatch/requests.md` (folgt hier,
  sobald der Job durch ist).
- Probe-Skript für K3 bereits fertig und gegen den Alt-Job getestet: `scripts/m11-kael-figure-probe.mjs`
  (Commit `93e8e02e`): 4 View-Shots (front/diag/side/back @3x nearest), 56-px-Spielfenster-Sim, Kontakt-Bogen 1:1.

