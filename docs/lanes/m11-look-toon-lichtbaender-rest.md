# Lane m11-look-toon-lichtbaender-rest (Fortsetzung: AD 3,5/5 → Tor 4)

**Anlass:** Die Lane `m11-look-toon-lichtbaender` endete am 01.12. 23:16 ohne `.lane-done`
(Karte #34000 blocked, Branch `d62ecc3a3` ungemergt). AD-Urteil war **3,5/5** (Tor ≥ 4).
Dokumentierter Resthebel: `post.ts` (Bandkanten + Pool-Farbe) + `player-view-check`.
Diese Lane holt die Arbeit nach main und setzt GENAU diesen Resthebel um.

**Vorgänger-Doku (Volltext, Branch-Stand):** `docs/lanes/m11-look-toon-lichtbaender.md`
(K0-Messung, K1 Band-Licht, K2 Mond-Bänder, AD-Runden, Belege). Diese Doku führt nur die
Fortsetzung; Zahlen des Vorgängers werden hier NICHT abgeschrieben, sondern neu gemessen.

**Argus-Nachtrag 01:59Z:** Die Voraussetzung `merge-m11-look-konturen-atmosphaere` entsteht nie
(Lane 01:45:20 bewusst ohne `.lane-done` beendet, Branch `ab9b660f0` ungemergt). Start daher auf
main (`61d6fd67b`), `post.ts` ist frei. Basis (Bloom-/DoF-Kantenbreite, Pool-Farbe) wird im selben
Lauf neu gemessen; Konturen-Belege nur als Vorbild gelesen (kein Rebase/Cherry-Pick).

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 2
(`~/games/.lookdev/lookdev.js` → `LIGHT_GLSL`/`band3`). Zielbild: `~/games/.lookdev/shots/lookdev-stage2.png`.

**Claims:** `src/render3d/lights.ts`, `src/render3d/materials.ts`, `src/render3d/post.ts`,
`tests/m11-look-toon-lichtbaender.test.ts`, `scripts/m11-look-toon-probe.mjs`, diese Doku,
`shots/abnahme/m11-look-toon-*`.

**Belege:** `~/games/.evidence/m11-look-toon-lichtbaender-rest/` (nicht in git).

---

## K0 — Rebase auf main (#35044)

- Basis: `d62ecc3a3` (Tip der Vorgänger-Lane), rebased auf main `61d6fd67b` (nach
  `merge-m11-look-paletten-lut`, `2b19e2800`). Konflikt nur in `.opencode/board.json`
  → main-Stand behalten (Board führt diese Lane).
- Diff gegen main danach: genau die 6 Lane-Dateien des Vorgängers
  (`lights.ts +133`, `materials.ts +123`, Test +180, Probe +174, Doku +188, Vergleichs-PNG);
  keine Fremddatei, keine AGENTS.md/common.md-Änderung.
- Gates: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
  `npx vitest run tests/m11-look-toon-lichtbaender.test.ts` 16/16 grün.
- Board: Karten dieser Lane #35044–#35047 (der Board-Rewriter hat den reservierten Block
  #35110–#35129 nicht übernommen; IDs sind fortlaufend und eindeutig, Präfix
  `m11-look-toon-lichtbaender-rest`).

Status: K0 erledigt.
