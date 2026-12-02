# Lane m11-tests-gras-optik-r2-variantenpin

**Auftrag (Argus/Bedarf 2026-12-02T09:50Z):** Der R2-Gras-Test pinnte die Zahl der
genutzten Textur-Varianten hart auf **4**. Die Lane
`m11-render3d-gras-fernband-varianten-8` hat `GRASS_VARIANTS` auf **8** gehoben
(8 eigene Kronen, 30,9 % Nachbar-Wiederholung im Fernband), damit war der Literal-Pin
falsch. Soll: Der Test folgt der Konstante (`GRASS_VARIANTS`), Bedeutung
"alle Varianten werden genutzt" bleibt — kein anderes Gate wird abgeschwaecht.
Diese Lane aendert **nur** die Testdatei (plus Doku), keinen Produktcode.

**Karten:** #36724 K0 (Pin) · #36725 K1 (Verifikation + Doku + `.lane-done`).

---

## K0 — Pin folgt `GRASS_VARIANTS` (#36724)

### Befund: Aenderung lag bereits vor (Fremd-Commit)

Beim Lane-Start stand der Pin in diesem Worktree schon auf `GRASS_VARIANTS`. Er wurde
vom anfordernden Job selbst mitgeliefert:

- Commit `447de1dec` (`M11-m11-render3d-gras-fernband-varianten-8: #36489 K1
  GRASS_VARIANTS 8 …`) aendert `tests/m11-gras-optik-r2.test.ts` in genau 2 Stellen:
  Import von `GRASS_VARIANTS` und die eine Pin-Zeile (+ Begruendungskommentar).
- Die Commit-Message begruendet die Vertragsanhebung (alt: `variants.size === 4`
  an `GRASS_VARIANTS = 4` gebunden; neu: "alle `GRASS_VARIANTS` genutzt").
- Kein weiteres Gate dieser Datei wurde angefasst (Diff zeigt nur diese Stelle).

Deshalb **keine Doppel-Aenderung** in dieser Lane: Ist-Stand geprueft, Pin-Semantik
verifiziert, Ergebnis hier dokumentiert.

### Vorher / Nachher

| | Datei:Zeile | Assertion |
|---|---|---|
| Vorher (`675016099`) | `tests/m11-gras-optik-r2.test.ts:169` | `expect(variants.size).toBe(4);` |
| Nachher (`447de1dec`, Ist) | `tests/m11-gras-optik-r2.test.ts:174` | `expect(variants.size).toBe(GRASS_VARIANTS);` |

Konstante: `src/render3d/grass.ts:37` → `export const GRASS_VARIANTS = 8;`
Import im Test: `tests/m11-gras-optik-r2.test.ts:29` (`GRASS_VARIANTS,`).
Testtitel: `tests/m11-gras-optik-r2.test.ts:160` ("alle Textur-Varianten genutzt",
das "4" ist entfernt).

### Warum die Semantik erhalten bleibt

Die Assertion prueft weiterhin, dass **jede** Atlas-Spalte von einer Instanz
gesampelt wird (`variants.size` == Anzahl Varianten, also keine tote Spalte) — nur
die Bezugsgroesse ist jetzt die Konstante statt der Literalzahl. Mit
`GRASS_VARIANTS = 8` fordert der Test 8 genutzte Varianten; haette der Gras-Code
weiter nur 4 zugeteilt, faellt der Test (Set-Groesse 4 < 8). Der Pin ist damit
scharf, nicht abgeschwaecht.

**Beleg (K0):** `tests/m11-gras-optik-r2.test.ts:174` + `src/render3d/grass.ts:37`,
Fremd-Commit `447de1dec`.
