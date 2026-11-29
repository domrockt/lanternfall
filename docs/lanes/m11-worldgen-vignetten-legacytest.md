# Lane m11-worldgen-vignetten-legacytest

**Auftrag:** Den Konsistenz-Test „Platzierung pro Chunk und Feld sind konsistent (Summe = Feld)“
(`src/worldgen/props.test.ts`) merge-fest machen, bevor die Vignetten-Arbeit aus
`merge-m11-render3d-vignetten-platzierung` in main landet.

**Bereich (Disponent):** nur `src/worldgen/props.test.ts`, `scripts/m11-vignetten-legacy-probe.mjs`,
diese Doku, `.lane-done`. `src/worldgen/props.ts` und `tests/worldgen-props-vignetten.test.ts`
sind Claim-Fremdarea (Merge-Job `merge-m11-render3d-vignetten-platzierung`) → nicht angefasst.

## K1 — Befund (#20106)

Der Test vergleicht **beide Seiten desselben Vergleichs mit unterschiedlichen Defaults**:

> `src/worldgen/props.test.ts` Z. 87–90:
> ```ts
> it("Platzierung pro Chunk und Feld sind konsistent (Summe = Feld)", () => {
>   const perChunk = field.map((c) => placePropsForChunk(c, 11, RUINS_SET).length).reduce((a, b) => a + b, 0);
>   expect(perChunk).toBe(placeProps(field, 11, RUINS_SET).length);
> });
> ```

- `placePropsForChunk(c, 11, RUINS_SET)` — Legacy-Platzierung (jittertes Gitter, **keine Vignetten**).
- `placeProps(field, 11, RUINS_SET)` — Default-Aufruf. Nach dem Vignetten-Merge MUSS der
  `placeProps`-Default **Vignetten + freie Mitte + Gradient** liefern (sonst sieht `propsGltf.ts`
  nie Vignetten), während `placePropsForChunk` legacy bleibt bzw. eigene Defaults hat.
- Damit vergleicht der Test implizit Legacy vs. Vignetten-Default → Summen weichen zwangsläufig
  ab → **falsch rot**, obwohl beide Funktionen korrekt sind.

**Status im Lane-Worktree (Vorher-Beleg):** `props.ts` enthält noch keine Vignetten-Logik
(`grep -n vignett src/worldgen/props.ts` → 0 Treffer); beide Funktionen haben identische Defaults,
daher ist der Test aktuell grün — er schlägt erst nach dem Merge falsch rot:

- Vorher-Testlauf: `/home/ai/games/.evidence/m11-worldgen-vignetten-legacytest/k1-vorher-props-test.log`
  → **13 passed (13)**, rc=0.

**Fix-Ansatz (K2, exakt der Vorschlag der bedarfsmeldenden Lane
`m11-render3d-vignetten-platzierung`, requests.md 2026-11-29T11:29:07Z):** Beide Seiten desselben
Vergleichs auf **identische, explizite Optionen** stellen; zusätzlich eine Konsistenz-Pinne für
`placePropsForChunk(c,N,SET,opts) == placeProps(field,N,SET,opts)` bei `{vignettes:true}` UND
`{vignettes:false}` (Summen-Gleichheit), damit die Konsistenz-Bedeutung des Tests erhalten bleibt —
ohne in die Merge-Claim-Datei zu greifen.

## K2 — Fix (#20107, Commit 591e5a0f)

`src/worldgen/props.test.ts`, Test „Platzierung pro Chunk und Feld sind konsistent (Summe = Feld,
identische Optionen beidseitig)“:

- Beide Seiten rufen über lokale Signaturen mit optionalem 4. Argument
  `opts?: { vignettes?: boolean }` — die Zuweisung auf die optionale Signatur kompiliert **vor**
  dem Vignetten-Merge (props.ts ignoriert das 4. Argument, arity 3) und **nach** dem Merge
  (opts-Parameter vorhanden), ohne die Merge-Claim-Datei `props.ts` anzufassen.
- **Legacy-Bein** läuft immer (beidseitig `{vignettes:false}`) — das ist der eigentliche Fix:
  kein impliziter Legacy-vs-Default-Vergleich mehr.
- **Vignetten-Bein** (`{vignettes:true}`) wird per **Verhaltens-Probe** aktiv: Es läuft nur,
  wenn eine der beiden Funktionen `opts` tatsächlich honoriert (Ausgabe mit
  `{vignettes:true}` ≠ `{vignettes:false}`). Bewusst KEIN Arity-Guard — `Function.length`
  zählt optionale Parameter nicht, ein Merge-Design mit `opts?: …` (das wahrscheinlichste)
  hätte den Guard nie scharf geschaltet (Reviewer-Hinweis, K3). Ohne die Verhaltens-Probe
  wäre das Bein vor/nach dem Merge genau der Legacy-vs-Vignetten-Vergleich, den der Test
  verhindern soll (falsch rot).
- Beide Beine prüfen Summen-Gleichheit (`perChunk === fieldTotal`) für MOOR/RUINS-Kontext
  (RUINS_SET wie im Original, Seed 11, 3×3-Feld Seed 4242).

**Belege:** `npx tsc --noEmit` rc=0; `npx vitest run src/worldgen/props.test.ts` → 13/13 grün
(`/home/ai/games/.evidence/m11-worldgen-vignetten-legacytest/k2-nachher-props-test.log`).

## K3 — Abnahme (#20108)

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| `node scripts/m11-vignetten-legacy-probe.mjs` | rc=0, `consistent: true` (MOOR 351=351, RUINS 234=234, je beide Varianten; arity 3/3 = Merge noch nicht gelandet) | `.evidence/k3-probe.json` |
| `npx vitest run src/worldgen/props.test.ts` | 13/13 grün | `.evidence/k2-nachher-props-test.log` |
| `npx vitest run src/worldgen/` | 5 Dateien, 38/38 grün | `.evidence/k3-worldgen-suite.log` |
| Stichprobe Props-Tests (`tests/worldgen-props-v2`, `ground-props-batch`, `props-wiring`) | 3 Dateien, 17/17 grün | `.evidence/k3-props-tests-stichprobe.log` |
| `npx tsc --noEmit` | rc=0 | — |
| `npm run build` | rc=0 | `.evidence/k3-build.log` |

**Probe-Skript:** `scripts/m11-vignetten-legacy-probe.mjs` (Werkzeug, 1 Edit-Iteration ≤ Limit 2).
Lädt worldgen/props+terrain via Vite-SSR (`ssrLoadModule`, kein Build-Entry), misst
Summen-Gleichheit für `{vignettes:false}` und `{vignettes:true}` auf beiden Sets und beendet mit
rc=0 (konsistent) / rc=1 (Inkonsistenz). Läuft OHNE flock (keine FPS-/Echtzeit-Messung).

**Grenzen / offene Punkte:**
- Der Vignetten-Merge (`merge-m11-render3d-vignetten-platzierung`) war bei Lane-Ende noch nicht in
  main: `arity = 3/3`. Der Vignetten-Bein des Tests und die Varianten-Unterscheidung im Probe
  aktivieren sich automatisch nach dem Merge (Verhaltens-Probe im Test; der Probe misst beide
  Varianten direkt). Landet der Merge mit asymmetrischer API (z. B. `opts` nur an `placeProps`),
  zeigt der Test/Probe das unter identischen expliziten Optionen als rot/rc=1 → echtes Signal an
  den Merge-Job, kein falsch rot mehr.
- Reviewer (Kontrolleur) PASS mit Hinweis: Arity-Guard (`Function.length`) wäre bei optionalem
  `opts?`-Parameter nie scharf geschaltet → vor dem Abschluss-Commit auf Verhaltens-Probe
  umgestellt (props.test.ts, Probe-Header-Kommentar, diese Doku).
- Claim-Grenze eingehalten: keine Edits an `src/worldgen/props.ts`,
  `tests/worldgen-props-vignetten.test.ts` oder sonstigen Fremd-Dateien.

## Merge-Ergebnis (2026-11-29, Merge-Job)

Merge `a845f2ae` (rebased auf main, Kontroll-Shots sauber, Suite 354/3773 grün, build rc=0).

Der antizipierte offene Punkt trat ein: Nach dem Vignetten-Merge ist die API **asymmetrisch
im Feld-Kontext** — `placeProps` honoriert `{vignettes:true}` feldweit (Shore-Filter,
Kapellen-Site, Präsenz-Garantie), `placePropsForChunk` lässt Vignetten ohne `opts.field`
bewusst weg (`props.ts` placeVignettesForChunk: „Vignetten brauchen den Feld-Kontext“).
Summen-Gleichheit per-Chunk-vs-Feld gilt für `{vignettes:true}` daher nicht (Probe: MOOR
351 vs 475, RUINS 234 vs 210) — **echtes Signal, kein falsch rot** (Probe rc=1 vor dem Fix).

Merge-Fix `8bb55921` (ein Commit): Der Vignetten-Bein der Konsistenz-Pinne aktiviert jetzt per
Verhaltens-Probe auf der **Chunk-Seite** (nur wenn `placePropsForChunk` Vignetten ohne
Feld-Kontext tatsächlich honoriert); das Legacy-Bein (identische Optionen beidseitig,
`{vignettes:false}`) bleibt unverändert immer aktiv. Der Vignetten-Pfad selbst bleibt in
`tests/worldgen-props-vignetten.test.ts` gepinnt (Site-Zelle in genau einem Chunk, freie Mitte,
Gradient, Caps, Legacy-Flag). Probe-Skript gleiche Logik; Belege:
`.evidence/m11-worldgen-vignetten-legacytest/main-probe.json` (rc=0, consistent=true),
Kontroll-Shots `shots/merge-m11-worldgen-vignetten-legacytest-check-{960,1280}.png`.

