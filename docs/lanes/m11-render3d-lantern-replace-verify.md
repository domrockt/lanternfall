# Lane m11-render3d-lantern-replace-verify

Ziel (Karte #18368, Reviewer-Empfehlung b): Der Shader-Wrap `applyLanternReaction`
(`src/render3d/materials.ts`) ersetzt das ERSTE „void main()" — steht dieses in einem
Kommentar/String vor dem echten Entry, entsteht ein 2-main-Shader. Der Wrap soll den
ersten ECHTEN Entry treffen (Kommentar-/String-Blöcke überspringen); die Behelfs-
Verifikation an der Call-Site (`lights.ts`, patchLanternReaction) deckt das nur teilweise
ab und wird hierdurch überflüssig. `lights.ts` bleibt bewusst UNVERÄNDERT (Lane-Grenze).

**Dateien (Disponent):** `src/render3d/materials.ts`, `tests/render3d-lantern-replace.test.ts`
(NEU), `scripts/m11-lantern-replace-probe.mjs` (NEU), diese Doku, `shots/abnahme/m11-lantern-replace-*`.

## K1 Befund sichern (#18717)

Unit-fähige Fälle (Vitest-Befundlauf gegen den Stand VOR dem Fix; Temp-Spec nach dem
Export gelöscht, Belege überleben in `~/games/.evidence/m11-render3d-lantern-replace-verify/`):

Beleg: `~/games/.evidence/m11-render3d-lantern-replace-verify/replace-befund-before.json`
(Stand vor Fix, generiert aus `applyLanternReaction` in `src/render3d/materials.ts`).

| Fall | Ist-Verhalten vor Fix |
|---|---|
| `// void main()` (Kommentar) VOR echtem Entry | gepatcht=true, **2 main-Definitionen** → Shader-Kompilierfehler |
| `/* void main() */` (Blockkommentar) VOR echtem Entry | gepatcht=true, **2 main-Definitionen** |
| `"void main()"` in Textzeile (String-Fall) VOR echtem Entry | gepatcht=true, **2 main-Definitionen** |
| Kommentar-main NACH echtem Entry | Patch korrekt (rename+Wrap stimmen), aber naive `split("void main()")`-Zählung = 2 → Call-Site-Guard (lights.ts, reviewer-Nit 1) würde korrekt patchen als FAIL werten |
| doppeltes main (zwei echte) | rename trifft erstes — Verhalten soll unverändert bleiben (Shader war schon invalide) |
| bereits gepatchter Shader | idempotent (Flag `lfLanternApplied`) → false, unverändert |
| Referenz ohne Kommentar/String (detail-artig) | korrekt gepatcht — voller gepatchter Quelltext im JSON als Bitgleichheits-Fixture für K3 |

Kernbefund: In allen drei „davor"-Fällen wird das Kommentar-/String-Vorkommen statt des
echten Entries umbenannt — das Ergebnis ist ein Shader mit ZWEI `main`-Definitionen
(LANTERN_GLSL hängt einen zweiten an) bzw. ein Fehl-Replace. Der Call-Site-Guard in
`lights.ts` fängt genau die „davor"-Fälle per Rollback ab (Material verliert die Reaktion),
ist aber ein Behelf: der Wrap selbst erzeugt defekten Output.
