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

---

## K1 — Verifikation (#36725)

Alle Laeufe in diesem Worktree (Branch `m11-tests-gras-optik-r2-variantenpin`,
Basis `4ca85a9ae`), ohne WebGL/FPS — reine Node-Tests + Typcheck + Build, daher
kein `flock` und keine Render-Pfad-Flags noetig.

| Gate | Befehl | Ergebnis |
|---|---|---|
| R2-Vertrag | `npx vitest run tests/m11-gras-optik-r2.test.ts` | **8/8 Tests gruen** (1 Datei) |
| R3-Vertrag | `npx vitest run tests/m11-gras-optik-r3.test.ts` | **18/18 Tests gruen** (1 Datei) |
| beide | `npx vitest run tests/m11-gras-optik-r2.test.ts tests/m11-gras-optik-r3.test.ts` | **26/26 Tests gruen**, 2/2 Dateien |
| Typcheck | `npx tsc --noEmit` | rc=0 |
| Build | `npm run build` | rc=0 (nur bestehende Chunk-Groessen-Warnung) |

**`GRASS_VARIANTS`-Nachweis (Datei:Zeile):**

- Definition: `src/render3d/grass.ts:37` → `export const GRASS_VARIANTS = 8;`
- Nutzung im Gras-Code u. a. `src/render3d/grass.ts:417,422,508,781,803,964,1108`
  (Atlas-Breite, Shader-UV, uniforme Hash-Zuteilung `salt % GRASS_VARIANTS`).
- Import im Test: `tests/m11-gras-optik-r2.test.ts:29`.
- Pin: `tests/m11-gras-optik-r2.test.ts:174` →
  `expect(variants.size).toBe(GRASS_VARIANTS);` (kein Literal `4` mehr).

**Grenzen:** Der Test prueft die Variantenzahl am Instanz-Attribut `aVariant`
(Node/three-Objekt, kein Renderer). Aussagen zur Fernband-Optik selbst (30,9 %
Nachbar-Wiederholung vorher) stammen aus der Lane
`m11-render3d-gras-fernband-varianten-8` und werden hier nicht neu gemessen.

