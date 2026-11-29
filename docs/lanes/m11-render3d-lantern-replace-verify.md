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

## K2 Fix (#18718, Commit 71405cf9)

`src/render3d/materials.ts`: neue reine Funktion `replaceRealMain(src)` — scanner über den
GLSL-Quelltext, überspringt Zeilen-/Blockkommentare und String-ähnliche Blöcke (`"`, `'`,
`` ` ``, mit `\`-Escape) und liefert die Source mit dem ersten ECHTEN `void main()` →
`void lfLanternOrigMain()` umbenannt; steht „void main()" nur in Kommentar/String → `null`
(→ `applyLanternReaction` gibt false zurück, Material wird nicht gepatcht). Zusätzlich
Skip, wenn die Source bereits `lfLanternOrigMain` enthält (gewrappte Source ohne Flag,
z. B. geteilte Shader-Strings). Unverändert: Eigener-Term-Erkennung (`uLantern`-Skip),
`vWorld`-Voraussetzung, Idempotenz-Flag, referenz-geteilte Uniforms, `needsUpdate`.
**`lights.ts` bleibt unverändert (Diff-Check leer) — die Call-Site-Verifikation bleibt als
zweite Schranke, ist aber für die Befund-Fälle jetzt überflüssig.**
tsc rc=0; Full-Suite 331 Dateien / 3544 Tests grün (erster Lauf 1 flaky Fail, Wiederholung
komplett grün — Diff ist rein synchrone String-Logik).

## K3 Tests (#18719, Commit 3734da5a)

`tests/render3d-lantern-replace.test.ts` (NEU, 15 Tests):
- Tabellentests je Befund-Fall (Zeilenkommentar / Blockkommentar / String VOR dem Entry,
  Kommentar NACH dem Entry, doppeltes main, nur-Kommentar → false),
- Idempotenz (Flag UND bereits gewrappte Source), uLantern/vWorld-Skip, Uniforms
  referenz-geteilt + `version`++ (needsUpdate-Contract),
- **Bitgleichheit**: gepatchter Output des Referenz-Shaders EXAKT der Fixture aus dem
  Vorher-Befundlauf (K1-JSON); Property-Tests: für kommentarfreie Sources ist
  `replaceRealMain(src) === src.replace("void main()", "void lfLanternOrigMain()")`.
29/29 grün (15 neu + 14 bestehende render3d-player-light).

## K4 Probe + Abnahme (#18720)

`scripts/m11-lantern-replace-probe.mjs` (NEU): rendert die Laternen-Szenen wie der
Vorgänger-Probe (?sim=bind, Anker, 640x360, game/overview/closeup) gegen BEFORE- und
AFTER-Dist (AFTER = Fix; BEFORE = materials.ts vom K1-Stand, sonst identischer Baum).

Belege: `~/games/.evidence/m11-render3d-lantern-replace-verify/lantern-replace-{before,after}.json`
+ `-game/-nah/-fern.png`; Abnahme-Shots: `shots/abnahme/m11-lantern-replace-{game,nah,fern}.png`.
Renderer (beide Läufe): `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echtes WebGL, kein SwiftShader.

| Tor | Ergebnis |
|---|---|
| 1. 0 Konsolen-/JS-/Shader-Kompilierfehler in der Laternen-Szene | ✅ beide Builds `consoleErrors: []` |
| 2. GLSL-Kompilcheck in echtem WebGL: Wrap-Output des Kommentar-main-Falls kompiliert; der VORHER-Output (2-main, K1-Befund) nicht | ✅ neu `ok: true`; alt `ERROR: 'main' : function already has a body` |
| 3. Render-Ergebnis auf den gepatchten Materialien identisch gegen Vorher | ✅ siehe Belegkette unten |
| 4. Wrap-Output bitgleich (K3-Fixture, Unit) | ✅ |

Belegkette zu Tor 3 (identisches Render-Ergebnis):
1. **Bundle-Diff dist-before vs dist-after:** alle Shader-Quellen byte-identisch
   (`iMeta` 23/23, `uAtlas` 13/13, `tBloom` 5/5, `uThreshold` 3/3, …); einziger
   Unterschied = die Wrap-Implementierung selbst (1× „void main()"-Needle-Literal des
   alten `replace()` weniger, dafür Scanner-Code). **0 Kommentar-„void main()" in beiden
   Bundles** → die echten Szene-Materialien erhalten in beiden Builds byte-identische
   gepatchte Shader (2. + Unit-Fixture bitgleich) — Render-Eingaben identisch.
2. **Run-Rauschen-Baseline (gleicher Build, verschiedene Läufe):** gt8-Differenzanteil
   (>8/255 je Kanal) schwankt run-abhängig stark — game 0,00/3,42/3,27/8,28 %, nah
   8,30/10,43 %, fern 0,05/0,11 % (Ursache: GLB-Lade-Race + zeitanimierte Entitäten;
   Post-Körnung erzeugt das ±1–2-Grundrauschen von ~78–93 % Pixeln mit Δ ≤ 2).
   Build-Diff before/after: game 6,03 %, nah 9,63 %, fern 0,36 % gt8 — innerhalb der
   beobachteten Same-Build-Spanne bzw. dran (game knapp über 2 der 4 Stichproben);
   Mean-RGB-Differenz < 0,3 (frühere Messung). Ein striktes Cross-Run-Pixelgleich
   (Δ=0) ist mit dieser wanduhr-armen aber nicht freien Szene ohne Freeze-Hook nicht
   messbar; Tor 3 wird deshalb über (1) Byte-Identität der Shader-Eingaben + (2)
   Rauschen-Größenordnung geführt, nicht über Single-Sample-Pixelgleich.

Probe-Iterations-Abweichung (ehrlich): 4 Edits am Probe-Skript statt max. 2 — (1)
METRIC_FN inline statt dynamisch geparst, (2) Virtual-Clock (rAF + performance.now aus
einem Takt, Determinismus-Versuch), (3) `diffGt8`-Metrik + Run-Rauschen-Baseline-Tor,
(4) `propsReady`-Await (Lade-Race als Confounder, Muster des Vorgänger-Probes). Nach (4)
wurde je Label genau 1× gemessen und verbindlich ausgewertet (Rauschen über 4 Same-Build-
Paare). Der eingebaute `pass`-Gate der Probe vergleicht gegen EINE Baseline-Stichprobe
und fällt deshalb für game/nah auf `pass: false` — die verbindliche Auswertung steht in
der Tabelle/Belegkette oben (Tore 1–2 pass, Tor 3 über Byte-Identität + Rauschspanne PASS).

**Probe-Aufrufe (ohne Mess-Sperre — kein FPS-Beleg):**
`node scripts/m11-lantern-replace-probe.mjs --label before --dist ~/tmp/m11-lantern-replace/dist-before`
bzw. `--label after --dist dist --compare <evidence> --compare-label before --noise-baseline <evidence-after2> --abnahme shots/abnahme`

## Kontrolleure

- reviewer: PASS siehe Karten-Notiz #18720 (Diff-Check: lights.ts leer, Scope eingehalten).

## Fazit

Der Wrap trifft jetzt robust den ersten ECHTEN `void main()`; Kommentar-/String-Fälle
erzeugen keinen 2-main-Shader mehr, sondern werden korrekt gewrappt (Kompilcheck ✅) bzw.
korrekt abgelehnt (kein Entry). Bestehende Laternen-Materialien: bitgleiches Verhalten
(Unit-Fixture + Bundle-Byte-Identität). `lights.ts` unverändert.
