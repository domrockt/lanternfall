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
