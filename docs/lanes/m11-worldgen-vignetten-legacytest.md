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
