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
| Kael (Korrektur-Rezept, 1 Submit) | 20261128-232718-kael-c87d | **done** (264 s) | `~/games/.assetforge/done/20261128-232718-kael-c87d/` |

- Genau **ein** Submit, **kein** Run-Error, kein forge_worker-Fail (`animated` 7,2 s gelaufen — die
  „no separate or dangling objects"-Klausel + feste Gürtelschnalle haben gegriffen). Schritte:
  picture 6,0 s, model 109,7 s, finished 40,6 s, rigged 71,0 s, animated 7,2 s (Steps-Summe ~235 s
  + Queue-Wartezeit hinter den 5 Voraufträgen; wait-Rückkehr 23:49Z).
- Sheet-Layout: **px 280** (Request 512 — bekannter Schmiede-px-Drift, INFRA-Punkt; 280 = exakt
  Kael-v2-Referenz → Set-intern konsistent). 8 Richtungen × 8 Walk-Frames, Normal-Sheet vorhanden.
- Belege: `~/games/.evidence/m11-kael-figures/` (result.json, kael.json, concept.png, kael_contact.png,
  kael_albedo.png, kael_normal.png, kael_preview.gif).
- Eigene Vor-Sicht (Lane-Runner): Kapuze kurz/rund ohne Kegel in allen 8 Richtungen; Gesicht mit
  grauem Bart lesbar; amber Laterne-Schnalle als fester Teil sichtbar. Beobachtung für den Kontrolleur:
  rötliche Sprenkel-Patches um Augen/Wangen in mehreren Frames trotz „no speckles"; Kettenhemd-
  Schimmer-Textur weiterhin vorhanden (vgl. Kael-v2-Befund).

## K3 — Kontakt-/View-Shots + art-director-Abnahme (#15593)

Probe-Skript `scripts/m11-kael-figure-probe.mjs` (Job-Ordner als Arg) erzeugt in `shots/`:
`m11-kael-figures-contact.png` (1:1), `m11-kael-figures-view-{front,diag,side,back}@3x.png` (nearest),
`m11-kael-figures-56px-sim@3x.png` (nearest-Downscale 56 px, dann 3x — Kriterium des art-directors).
Abnahme-Kopien: `shots/abnahme/m11-kael-figures-*.png` (git-getrackt; `shots/*` ist ignoriert).
Beleg-Kopien: `~/games/.evidence/m11-kael-figures/`.

**art-director-Urteil: FAIL — Note 3,5** (Schriftliches siehe unten; Belege wie oben).

| # | Kriterium | Note | Beleg (Kontrolleur) |
|---|---|---|---|
| 1 | Kapuzen-Geometrie | **4 PASS** | rund, schädelnah, zurückgeschoben; kein Kegel/keine Spitze in allen 64 Frames; kein Protrudieren > Kopf-Breite (Mira-Lehre gegriffen) |
| 2 | Identität vs v1 | **4 PASS** | Chibi-Proportionen (Kopf ~40 %), grauer Bart, Kettengewand mit Mittelgrau-Bändern, amber Buckle einteilig im Gürtel; wiedererkennbar als v1-Kael |
| 3 | Lesbarkeit 56 px | **4 PASS** | Augen+Brauen+Barthauch lesbar, Buckle sichtbar, Seitenansicht kein Blob (Nasenprofil+Bartkante trennen) |
| 4 | Dichte-Textur | **2 FAIL** | rötliche Patches um Augen/Wangen (`#FF8A6B`/`#7A331A`, ~600–950 px/Frame im Gesicht) trotz „no red patches"; weiße Einzelpixel-Speckle-Cluster auf Kettengewand/Arm/Knöchel (`#FFF8E6` ~157 px Frame 0/0); kein Schachbrett-Dither (positiv) |
| 5 | Sheet-Konsistenz | **5 PASS** | 2240×2240 = 8×8 à 280 px exakt, alle 64 Frames belegt, Walk konsistent, Normal-Map plausibel |

**Kontrolleur-Fazit:** FAIL begründet allein über Kriterium 4. Behebung **ohne Neu-Render**:
Albedo-Retouch (rote Haut-Patches → warme Haut-3-Stufen-Rampe, Speckle-Cluster tilgen,
Aufhellung nur 1–2 px an Übergangskanten), danach erneute 56-px-Sim + Re-Check.



