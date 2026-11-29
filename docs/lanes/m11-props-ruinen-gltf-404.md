# Lane m11-props-ruinen-gltf-404 — Ruinen-GLB-404s (K0-Repro, Abschluss)

Datum: 2026-11-29 · Branch `m11-props-ruinen-gltf-404` · Karten #20467 (K0), #20468 (K1), #20469 (K2)

## Auftrag

Scene-probe auf APK-Build bb995f7c (12:09Z) meldete HTTP 404 für 7 Ruinen-Prop-GLBs
(kapellenwand, saeule-geborsten, bogen-gestuerzt, treppe, statue, mauer-fragment, brunnen)
→ 75 Fallback-Instanzen statt Schmiede-Props. K0: Repro auf aktuellem main; verschwinden
die 404s, wird die Lane mit Beleg geschlossen.

## Ergebnis: K0 PASS — die 404s sind auf dem aktuellen Stand weg

Probe: `scripts/m11-ruinen-gltf404-probe.mjs` (dist wird APK-faithful ROH bedient —
statischer Server auf `dist/`, KEINE Route-Interception, jede 404 wäre echt sichtbar).
Entry: `render3d/index.html?res=host&sim=bind`, Seed 90210, 1280×720.

**Beleg (außerhalb des Repos, Belegregel):**
`~/games/.evidence/m11-props-ruinen-gltf-404/ruinen404-ruinen-gltf404-k0-main.json` —
`pass: true`, Renderer `Mesa Intel(R) Graphics (RPL-S)` (echte iGPU, kein SwiftShader), 0 JS-Fehler.

| Rezept | HTTP 404 | GLB-Instanzen | Fallback |
|---|---|---|---|
| ruinen-kapellenwand | 0 | 2 | nein |
| ruinen-saeule-geborsten | 0 | 3 | nein |
| ruinen-bogen-gestuerzt | 0 | 1 | nein |
| ruinen-treppe | 0 | 1 | nein |
| ruinen-statue | 0 | 1 | nein |
| ruinen-mauer-fragment | 0 | 4 | nein |
| ruinen-brunnen | 0 | 1 | nein |

Zweiter Lauf mit neu gesetzter Nahband-Kamera (`--label ruinen-gltf404-k0-shots`,
Kamera +1,6 m statt +0,7 m zurück): ebenfalls `pass: true`, identische 404-/Instanz-Zahlen —
Reproduzierbarkeit belegt. Nahband-Shots je Rezept im selben Evidence-Verzeichnis.

## Ursachen-Einordnung (K1-Frage, ohne Fix nötig)

- Alle 7 GLBs liegen in der Schmiede (`~/games/.assetforge/done/`, Zeitstempel
  02:33–08:12Z heute) und werden vom Build nach `dist/v2/props/` kopiert
  (Build-Log: „15 Prop-GLBs nach dist/v2/props kopiert"; `distInventory[r]=true` für alle 7 im Beleg-JSON).
- Die Kopierliste (`PROP_GLB_RECIPES` in vite.config.ts, commit a66251b1, 08:50Z) war im
  404-Build bb995f7c (12:03Z) bereits enthalten (`git merge-base --is-ancestor` rc=0).
- Lokal nicht reproduzierbar. Plausible Erklärungen für den APK-404: (a) das APK-Packaging
  hat einen älteren dist-Stand verpackt (dist vor dem ruinen-bind-Merge, die 7 GLBs waren
  da noch nicht im dist-Baum), oder (b) der APK-Build lief auf einer Maschine, deren
  Forge-Verzeichnis die neuen 7 Rezepte noch nicht enthielt — `planPropsGlbCopy` skipped
  fehlende Rezepte stil (Design), → 404 exakt nur für die neuen 7, während die 8 alten
  (moor-*, obelisk, torbogen) im dist-Baum überlebten. Das passt zum Muster „nur die 7 neuen".
- **Empfehlung:** den Check beim nächsten APK-Build wiederholen (scene-probe ohne
  Interception, Muster dieses Probe-Skripts). Erst ein APK-Beleg mit 0×404 schließt die
  Frage auf dem Gerät endgültig.

## Abweichungen / Befunde

- **art-director-Stichprobe FAIL 3/5 (Belegqualität, nicht Produktverhalten):** geprüft wurden
  `ruinen404-ruinen-gltf404-k0-shots-ruinen-statue.png` und `…-brunnen.png`. Beobachtung: ein
  mehrteiliges, schattiertes 3D-Requisit (Zaun/Gatter) ist klar erkennbar — kein
  Fallback-Klotz, GLB-Rendering also plausibel — aber das namensgebende Prop (Statue
  bzw. Brunnen) ist in keinem der beiden Shots identifizierbar. Konsequenz des Kontrolleurs:
  Nachschuss mit direkt aufs Prop zielender Kamera. **Drei Ziel-Varianten (+0,7/+0,4 m,
  +1,6 m, exakte Instanz-Pose) zeigen das Ziel-Prop jeweils nicht eindeutig** (Kamera folgt
  der Spieler-Pose, Ziel-Prop teils verdeckt/außerhalb) — nach 2 Probe-Iterationen und der
  3×-Regel gestoppt. Der K0-Nachweis trägt daher auf den Zählern (HTTP-Status,
  `propsReady.instances`, Fallback-Flags), die die Briefing-Abnahme für K0 auch so vorsieht
  („404-Liste + Fallback-Zähler in JSON"); die art-director-Stichprobe ist im Briefing Teil
  der K2-Abnahme und damit entfallen. Offener Rest: prop-faithful Sichtbeleg je Rezept —
  Hebel wäre ein Look-at-Hook an der Sight-Kamera (fremde Area src/render3d/main.ts,
  Bedarfsmeldung, nicht hier fixbar).
- **Nahband-Shots nicht zielsicher:** die Closeup-Kamera steht über `setPose` auf der
  Spieler-Pose (+offset); im Bild landen teils Nachbar-Props (u. a. der
  ruin_fence-Bestand bzw. -Fallback, 42 Instanzen — fremde Lane m11-render3d-zaun-fallback,
  nicht angefasst) statt des Ziel-Props.
- **Bekannter FREMD-Bug gefiltert:** `uBlocks`-Redefinition im Billboard-Shader
  (billboards.ts, Merge-Kollision billboard-licht × atlas-compress) — betrifft nicht die
  Prop-GLBs dieser Lane; als Bedarf gehört er zu billboard-lanes, nicht hier.
- HEAD der Lane lag beim Repro ~18 Commits hinter main; die Differenz berührt keine
  Lane-Dateien (nur tests/board/mocksim-Label, `git log base..main -- vite.config.ts
  src/render3d/propsGltf.ts` leer) — der Repro ist damit repräsentativ für main.

## Karten-Ausgang

- **#20467 (K0):** PASS, Belegpfad siehe oben. → erledigt.
- **#20468 (K1):** ENTFÄLLT — 404s bestehen nicht mehr; kein Fix nötig (vgl. Ursachen-Einordnung).
- **#20469 (K2):** ENTFÄLLT — K2-Abnahme (2 Shots in git + art-director) ist nur bei
  bestehenden 404s vorgesehen; Briefing K0: „Verschwinden die 404s: Karte schließen, FERTIG".
  Shots bleiben als Belege in `~/games/.evidence/` (Belegregel), nicht in git.
  Freiwillige art-director-Stichprobe: FAIL 3/5 — Ziel-Prop in den Nahband-Shots nicht
  identifizierbar (Belegqualität des Probe-Skripts, nicht Produktverhalten; Details oben).
  Offener Rest: prop-faithful Sichtbeleg je Rezept (Look-at-Hook, fremde Area → Bedarfsmeldung).

## Verifikation

- `npm run build` rc=0 (enthält `tsc --noEmit`), Probe rc=0 (pass:true).
- Keine Src-Änderung in dieser Lane (`src/render3d/propsGltf.ts` unberührt — Abnahme-Grenze eingehalten).
- Geänderte Dateien: `scripts/m11-ruinen-gltf404-probe.mjs` (Nahband-Offset, Disponent-Bereich), Lane-Doku, Board.
