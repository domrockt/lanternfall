# Lane m11-render3d-shader-wrap-rest

Ziel (Briefing): Alle Fragment-Shader-Kompilier-Fehler der Reaktions-Wraps
(Lantern/Firefly/Pilz/Wisp an Welt-Materialien) auf main beseitigt;
Standard-Probe-Harness mit 0 jsErrors, betroffene Requisiten rendern nicht schwarz.

## K1 — Vorher-Probe + Wrap-Site-Inventar (#22793)

**Werkzeug:** `scripts/m11-shader-wrap-rest-probe.mjs` (eigener Harness, Muster
`m11-fx-kern-sat-probe`: ZIELSZENE seed 90211, gefrorene Szene, Playwright-Chromium
`--use-angle=gles-egl`). Misst: jsErrors, THREE-Shader-Kompilierfehler (console.error-
Hook auf `Shader Error / undeclared identifier`), Material-Audit (je ShaderMaterial:
`vWorld`-Refs per Wortgrenze vs. `varying vec3 vWorld;`-Deklaration + Wrap-Flags +
void-main-Zählung), Guard-grep über materials.ts/lights.ts, Requisiten-Diff
(Props an/aus) im Spieler-Ausschnitt UND auf ein bekanntes Requisit gezielte
Kamera (moor-laternenpfahl, nächste GLB-Instanz zum Spieler, 6,2 m).

**Vorher-Befund auf aktuellem Lane-Stand (HEAD 9bca3e1c): ALLE Tore grün.**

| Tor | Wert |
|---|---|
| jsErrors | **0** |
| Shader-Kompilierfehler | **0** |
| kaputte Materialien (refs ohne decl) | **0** von 24 geprüften |
| Wrap-Sites mit Grenz-Guard | 4/4 (materials.ts:187, lights.ts:1219/1253/1280) |
| Requisiten-Diff (Prop-View) | 171 085 Diff-Px, mittlere Luma 21,4 (nicht schwarz) |

Belege: `~/games/.evidence/m11-render3d-shader-wrap-rest/`
(`shader-wrap-vorher.json`, `still-vorher.png`, `props-still-vorher.png`).

**Cross-Check Vorgänger-Harness:** `m11-fx-kern-sat-probe.mjs --tag crosscheck`
auf aktuellem Stand: **pass:true, 0 errors** (23:07Z). Kopie:
`kern-sat-probe-crosscheck-auf-aktuellem-head.json`.

**Zeitlinie der 4 jsErrors der Lane m11-render3d-fx-kern-sat:** deren Probe-Läufe
20:59–21:48Z meldeten 4 Fehler — aber deren Basis **d4aaacff (20:03Z) enthält den
vWorld-Grenz-Regex-Fix NICHT** (`git merge-base --is-ancestor 384b84f5 d4aaacff`
→ rc=1). Der Fix 384b84f5 (Lane m11-render3d-vworld-shader-fehler, 18:54Z) wurde
erst mit Merge **4c0856e4 (20:32Z)** auf main. Die Abschluss-Angabe der kern-sat-Lane
„Basis d4aaacff = NACH dem vWorld-Grenz-Regex-Merge" ist damit **falsch** — ihre 4
jsErrors waren der Prä-Fix-Stand. Auch die Meldung von claude 19:02Z („mond-rim
ohne sichtbare Wirkung, Requisiten schwarz") lag vor dem Merge.

## K2 — Root-Cause je Fehlerstelle (#22794)

Ursprüngliche 4 Fehler (Beleg: `~/games/.evidence/m11-render3d-fx-kern-sat/kern-sat-probe-nachher2.json`,
console.error-Dump):

1. **Fehlerursache:** der alte Guard `includes("varying vec3 vWorld")` matchte das
   Präfix von `varying vec3 vWorldW;` (MOON_SIL_FRAG, `src/render3d/eliteRim.ts:1155`
   — deklariert KEIN vWorld). Dadurch hängten alle 4 Wrap-Sites (Lantern via
   `applyLanternReaction` in materials.ts + Firefly/Pilz/Wisp in lights.ts) ihre
   GLSL-Wraps an ein Fragment **ohne** `vWorld`-Deklaration.
2. **Fehlerbild:** `ERROR: 0:98: 'vWorld' : undeclared identifier` — Zeile 98 ist
   LANTERN_GLSL (`float lfD = length(vWorld - uLanternPos);`), das angehängte
   Wrapper-Fragment kompiliert nicht → Material rendert schwarz/tot; 2
   Kompilier-Stufen (Shader Error 0 nach Lantern-Wrap, 1282 nach
   Firefly/Pilz/Wisp-Wraps, Zeilen 98–140 weitere vWorld-Errors) = 4 console-Errors.
3. **Fix (bereits auf main, Merge 4c0856e4):** Grenz-Regex
   `LF_VWORLD_DECL_RE = /\bvarying\s+vec3\s+vWorld\s*;/` (materials.ts:175) an allen
   4 Sites (materials.ts:187, lights.ts:1219/1253/1280); `vWorldW` matcht nicht mehr
   (`\s*;` scheitert am `W`), exaktes `varying vec3 vWorld;` matcht.
4. **Grep über ALLE Wrap-Sites (Probe `wrapGuard`, Beleg im Vorher-JSON):** keine
   Code-Stelle matcht noch vWorldW-Präfix oder ist ungeschützt; der einzige
   `includes("varying vec3 vWorld")`-Treffer ist der Dok-Kommentar
   materials.ts:170-174, der den alten Bug beschreibt (Kommentarzeilen sind keine
   Wrap-Site). Es gab keine neue/ungenügend abgesicherte Wrap-Stelle — der Defekt
   war vollständig der Prä-Merge-Stand.
5. **Falsche Betroffenheits-Annahme des Briefings korrigiert:** „eine Site matcht
   weiter vWorldW-Präfix" trifft auf dem aktuellen Stand NICHT zu (Probe:
   wrapGuard pass:true, 0 Kompilierfehler, 0 jsErrors in beiden Harnessen).

## K3 — Guard-Fix / Nebenfund (#22795)

Guard/Regex: bereits auf main (Merge 4c0856e4, Fix 384b84f5), durch K1/K2 belegt —
kein Codeeingriff in die Wrap-Logik nötig; Verhalten der funktionierenden Wraps
bleibt bytegleich (kein Tuning an Lichtfarben/Intensitäten, nur Kommentar geändert).
Nebenfund lt. Briefing erledigt: Kommentar `src/render3d/lights.ts:370`
`PROP_PILZ_EMISSIVE (0x3fd0c9)` → `(0x59ffe6, props.ts)` — SSOT ist
`props.ts:254` (`export const PROP_PILZ_EMISSIVE = 0x59ffe6;`). Reiner
Kommentar-Fix, kein Verhaltensunterschied (`isPilzMesh` vergleicht gegen
`PILZ_LIGHT_COLOR`, nicht gegen den Kommentar). Nachtrag: auch die zweite
Kommentarstelle lights.ts:31 nennt jetzt 0x59ffe6 (im selben Commit cdfd07f8).
`PILZ_LIGHT_COLOR = 0x3fd0c9` (Licht-Farbe, lights.ts:343) bleibt legitime SSOT.

## K4 — Tests + Nachher-Probe + Abnahme (#22796)

- `tests/render3d-shader-wrap-rest.test.ts` (9 Tests, grün): Grenz-Regex-Pin
  (vWorldW/vWorldX/vec4/„avarying" matchen NIE, exaktes vWorld incl.
  Whitespace-Varianten matcht), Site-Pin (materials.ts 1× + lights.ts 3×
  LF_VWORLD_DECL_RE.test, geteilter Import aus materials.ts), Quell-grep ohne
  `includes("varying vec3 vWorld")` in Code-Zeilen, Wrap-GLSL je Site
  (LANTERN/FIREFLY/PILZ/WISP: referenziert vWorld, kein vWorldW-Leak,
  Ein-main-Vertrag, ruft umbenannten Orig-Main), Nebenfund-Pin (Kommentare
  nennen 0x59ffe6, genau ein legitimes 0x3fd0c9 = PILZ_LIGHT_COLOR) und
  Probe-Tor-Pin (GATE_JS_ERRORS=0, GATE_BROKEN_MATERIALS=0, GATE_PROPS_DIFF_PX=200).
- Kleinigkeit dafür: `LANTERN_GLSL` in materials.ts exportiert (Test-Bindung,
  kein Verhaltensunterschied).
- **Nachher-Probe** (`node scripts/m11-shader-wrap-rest-probe.mjs --tag nachher`,
  Beleg `~/games/.evidence/m11-render3d-shader-wrap-rest/shader-wrap-nachher.json`):
  **pass:true** — renderer Mesa Intel RPL-S (gültig), jsErrors 0, Shader-
  Kompilierfehler 0, kaputte Materialien 0/24, wrapGuard 4/4 Sites, Requisiten-
  Diff Spieler-View UND Prop-View nicht schwarz.
- **Kontroll-Shots** (`shots/abnahme/`, explizit added):
  `m11-shader-wrap-rest-nachher.png` (Spieler-Umfeld) und
  `m11-shader-wrap-rest-props-nachher.png` (Laternenpfahl-Umfeld: Pfahl mit
  leuchtender Laterne, Mooskissen/Kiesel, Zaun, Baum, Billboard — nicht schwarz,
  mittlere Luma 42,6).
- `npm run build` rc=0; `npm test` **413 Dateien / 4310 Tests grün** (0 Fails —
  auch die 7 als flaky gemeldeten Fremd-Fails traten nicht auf).
- **Reviewer: PASS** (ses_dd654e2, 2026-11-30): Tests/Pins belastbar, Harness
  sound (kein FPS → keine Mess-Sperre), Diff-Disziplin sauber (nur Kommentare +
  `export const LANTERN_GLSL`), Doku-Zeilenangaben verifiziert. Nicht-blockierende
  Anmerkungen fürs spätere Anfassen des Probes: Gate `propsNotBlack` ist ODER-
  verknüpft über beide Views (Doku-Aussage „UND" ist im Nachher-JSON trotzdem
  erfüllt — beim nächsten Anfassen auf UND tighten); `propsReady`-Await ist
  zeitbasiert (4 s) statt zustandsbasiert; `codeLines`-Filter fängt nur führende
  Kommentare (Trailing-Kommentar-Fall existiert aktuell nicht).

## Abschluss

- Alle 4 Karten done (Reviewer-PASS je Karte). Ziel des Briefings auf dem
  Lane-Stand erreicht und belegt: 0 jsErrors, 0 Shader-Kompilierfehler,
  Requisiten rendern nicht schwarz (Prop-View-Diff 171 085 Px, Luma 21,4;
  Kontroll-Shot Laternenpfahl-Umfeld, Luma 42,6).
- Die ursprünglichen 4 Shader-Fehler waren der Prä-Fix-Stand (Basis d4aaacff
  der kern-sat-Lene enthielt Fix 384b84f5 nicht, Merge 4c0856e4 20:32Z) — auf
  main seit dem Merge behoben; diese Lane hat den Nachweis, das Test-Tor und
  den Nebenfund geliefert.




