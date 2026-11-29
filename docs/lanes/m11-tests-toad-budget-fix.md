# Lane m11-tests-toad-budget-fix — Verifikation toad-Dreiecksbudget-Test

**Auftrag (Ausgangslage):** `tests/bog-rat-toad-proc.test.ts` (Toad-Dreiecksbudget) sei auf main ROT — gemeldet in
`docs/lanes/m11-render3d-fx-cap-500.md` und `docs/lanes/m11-render3d-hud-icons-bind.md` („gehört zur Lane
m11-proc-anim-quadrupede/toad — dort beheben"). Root-Cause und Fix, nicht Budget wegschalten.

## Befund: Der Fix existiert bereits auf main — Lane ist eine Verifikation

- **K1 Repro (Karte #20411):** `npx vitest run tests/bog-rat-toad-proc.test.ts` auf diesem Worktree (Branch
  `m11-tests-toad-budget-fix`, Branch-Basis 2eecf9ce liegt auf main) → **3× 21/21 passed, 0 failed, kein
  Flake.** Der Test ist **nicht mehr rot.** (Reviewer-Gegenprobe: keine der späteren main-Commits berührt
  `toad-prop.json`, ein anderes Rezept oder den Test — die Grünerwartung hält auch nach Rebase auf
  aktuelles main.)
- **Grund:** Lane `m11-toad-triangle-budget` (#18905–#18908, Commit **f8ab12aa**, 2026-11-29 09:15Z, auf main
  gemergt) hat genau diesen Fail behoben: `assets/recipes/enemies/toad-prop.json` `triangleBudget` 156→180,
  Parts unangetastet. Ihre Lane-Doku `docs/lanes/m11-toad-triangle-budget.md` enthält die vollständige
  Root-Cause (36b06309 wuchs 13→15 Parts, Budget blieb 156) und die art-director-Re-Abnahme (PASS 14/14,
  7d24f0a8).
- Die beiden Meldungen in fx-cap-500/hud-icons-bind stammen von Läufen **vor** f8ab12aa — der „Offene Punkt"
  ist damit erledigt, die Verweise können beim Merge als gelöst gelten.

## K2 Eigenständige Verifikation (Probe, einmaliger Lauf)

Probe `scripts/m11-toad-budget-probe.mjs` (einmal gebaut, einmal gelaufen; identische Test-Logik
`TRI_PER_SHAPE = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 }`):

```
toad-prop.json:      parts={"box":15}                triSum=180 budget=180 -> OK (Differenz 0)
bog-rat-prop.json:   parts={"box":10,"cone":2,"cylinder":1} triSum=168 budget=168 -> OK (Differenz 0)
spider-prop.json:    parts={"box":15}                triSum=180 budget=180 -> OK (Differenz 0)
centipede-prop.json: parts={"box":25}                triSum=300 budget=300 -> OK (Differenz 0)
```

- **Ist vs. Soll:** 15 Parts × 12 (box) = **180** = deklariertes Budget → Differenz 0.
- **Hebel-Bewertung gegen Schwester-Rezepte:** bog-rat 168, spider 180, centipede 300 — toads 180 liegt
  exakt im Familienband. Der gewählte Hebel (Budget an Ist-Summe anpassen, Mesh nicht vereinfachen) war
  **richtig**: ein Absenken des Toad-Mesh auf 156 hätte die 15-Part-Silhouette (marsh-Kopf/Augenhöhle/
  Pupille aus 36b06309) verschlechtert und wäre unter bog-rat/spider gefallen.
- **Vergleichswert für „klein-groß":** Differenz war 24 Dreiecke (2 Parts à 12) — klein, aber principiell:
  der Test vergleicht Part-Summe vs. Deklaration, jede Rezept-Erweiterung ohne Budget-Nachzug reißt ihn rot.

## K3 Nachher

- `npx vitest run tests/bog-rat-toad-proc.test.ts` → **3/3 Läufe 21/21 passed** (stabil, kein Flake).
- `npm test` (Gesamtsuite) → **355 Files / 3782 Tests passed** (2026-11-29 ~13:07Z).
- Silhouetten-Kontakt-Shot: **nicht neu erzeugt** — Toad-Rezept wurde in dieser Lane nicht verändert
  (einzige Änderung war f8ab12aas Budget-Zeile), die Re-Abnahme der Fix-Lane (art-PASS 14/14, Beleg
  7d24f0a8) bleibt gültig. Kein doppelter art-director-Lauf für ein unverändertes Rezept.

## Entscheidung

**Kein eigener Code-Fix.** Ursache und Hebel sind durch Lane m11-toad-triangle-budget belegt und gemergt;
diese Lane dokumentiert die Verifikation, damit der Blocker aus fx-cap-500/hud-icons-bind formell als
erledigt abgehakt werden kann. Geänderte Dateien: nur Lane-Doku + Probe-Skript (Claim) + Board. Keine
anderen Rezepte/Tests angefasst.

## K4 Abschluss

- **Reviewer: PASS** (Kontrolleur, 2026-11-29): Scope sauber (3 Dateien), alle Zahlen gegengeprüft
  (Test 21/21, main-Budget 180, f8ab12aa per `git merge-base --is-ancestor` auf main, Probe-Ausgabe
  deckungsgleich, Schwester-Doku existiert), Entscheidung „kein doppelter Fix" bestätigt.
- **Karte #20411:** review → done nach Reviewer-PASS, Commit 1b235173 (+ Nit-Korrektur).
