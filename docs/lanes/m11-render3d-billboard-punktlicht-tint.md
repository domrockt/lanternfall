# Lane m11-render3d-billboard-punktlicht-tint

Ziel: Türkis Licht-Pools (WISP-/Pilz-Punktlichter, lights.ts SSOT) sollen auch
Billboards färben. Quelle: „Offene Punkte" Nr. 5 der Lane-Doku
`docs/lanes/m11-render3d-tuerkis-korridor.md` (art-director Runde 2, Note 4
statt 5: „die türkis Licht-Pools wirken nur auf Terrain/Wasser (Shader-Wrap),
nicht auf Billboards — Gras-Tuffs in Pools bleiben dunkel, das Licht liest sich
leicht draufgemalt").

Bereich (Disponent): nur `src/render3d/billboards.ts` + Probe/Test/Doku/Shots.
lights.ts, worldfield.ts, details.ts, post.ts, props.ts sind draußen
(details.ts arbeitet parallel in m11-render3d-wisp-form-details).

---

## K1 — Vorher: Nah-Shot eingefroren + Baseline-Pins

Belege: `~/games/.evidence/m11-render3d-billboard-punktlicht-tint/`
(`billboard-tint-before.json`, Shots `m11-billboard-tint-before-*.png`).
Probe: `scripts/m11-billboard-tint-probe.mjs` (entry `?sim=bind` für den
deterministischen ground-Frame; `--pose-near-wisp` für den Mock-Nah-Shot am
WISP-Cluster; A/B durch Ersetzen der Billboard-Uniform-OBJEKTE durch
Nullwert-Klone — das Rig schreibt nur seine eigenen Objekte, dadurch sind die
Pools dauerhaft NUR am Billboard aus).

### Befund 1 — Der WISP-Wrap hängt bereits am Billboard-Material (Überraschung)

Die Material-Traverse der Probe (Fingerprints `uAtlas,uNormal,uBlocks,uLantern,…`
= BILLBOARD_FRAG) zeigt am Gegner-Billboard-Material:
`lfFireflyApplied/lfPilzApplied/lfWispApplied = true`, Shader enthält
`uWispLights`, Uniforms referenzgeteilt, **0 Shader-Compile-Fehler**. Dasselbe
gilt für Details (Gras-Tuffs, DETAIL_FRAG), Props, Held, Terrain, Wasser.

Schlussfolgerung: die generische `patchWispReaction`-Traverse von lights.ts
(Korridor-Lane) erreicht das Billboard-Material bereits — die AD-Note „wirkt
nicht auf Billboards" kann daher ZWEI Ursachen haben:
1. In den Abnahme-Frames war schlicht kein Billboard im Pool (ground-Frame:
   nur 2 Billboard-Instanzen sichtbar, beide > 1,4 r außerhalb — Probe-JSON
   `ab.in = null`), die AD hat den Tint also nie an einem Billboard SEHEN können.
2. Der multiplikative Tint (Gain 0,4 × mix zu TINT) auf sehr dunklen
   Billboard-Pixeln liest sich kaum (dunkel × Faktor = dunkel) — Verdacht,
   in K3/K4 zu prüfen.

### Befund 2 — Aktive Lichter / Metrik-Stand (Vorher)

- ground-Frame: 4 WISP-Lichter aktiv um WISP_VIEW_CENTER (52.8/57.6), Pilz 0.
- Pose-Nah-Shot (Mock, Spieler ~1,4 m neben dem Cluster): 3 WISP-Lichter
  aktiv; 6 Billboards im Radius (≤ 0,7 r), 16 im Randband (≤ 1,4 r),
  88 außerhalb. `meanAbs/dGmR = null` — **Probe-Metrik-Defekt**: die Screen-
  Projektion (px/py) liefert im Probe-String-Eval NaN für alle Instanzen
  (isoliertes Debug-Skript in ~/tmp projiziert dieselben Instanzen FEHLERFREI —
  Verdacht: Kamera-/Timing-Snapshot im A/B-Schritt). Feintuning gehört nach
  K3 (Guard-Messung), nicht in K1 (Supervisor-Steer 30.11.).
- Pilz-Lichter in beiden Probe-Läufen 0 aktiv (GLB-Routing gesetzt) —
  Verdacht: Pilz-Cluster-Bind braucht das Prop-Feld/Laufzeit; beobachtet,
  nicht behoben (Pilz-Wrap ist ohnehin am Material).
- A/B „out"-Billboards (ground-Frame): meanAbs 0,86/255 ≈ Restrauschen der
  Frame-Animation — konsistent mit „außerhalb neutral".

### Befund 3 — Mock-Game-Kamera schwarz

`--pose-near-wisp` + `setCamera("game")` liefert ein schwarzes Frame
(vermutlich Chunk-Streaming nach setPose noch nicht durch; 60 Frames). Der
deterministische ground-Frame funktioniert und zeigt die Pools. Lösung gehört
in K3 (Nah-Shot-Inszienierung), nicht K1.

### Baseline-Pins bestehender billboard-Tests (nur notiert, unverändert)

- `npx vitest run tests/render3d-billboard-kanten.test.ts` — 5/5 grün.
- `npx vitest run tests/render3d-billboards-compile.test.ts
  tests/render3d-billboard-licht.test.ts` — 16/16 grün (uBlocks-Pins,
  Toon/Laterne-Pins, contactShadow-Doppel-Umrechnungs-Regression).

### Renderer / Build

- WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader/llvmpipe).
- `npm run build` rc=0 (Worktree-Stand vor K2).

## K2 — WISP-/Pilz-Tint im Billboard-Shader (umgesetzt, Commit 0e0f678b)

Umsetzung in `src/render3d/billboards.ts` (einzige Code-Datei der Lane):
- `BILLBOARD_FRAG` deklariert `uWispLights`/`uWispRadius`/`uPilzLights`/
  `uPilzRadius` selbst und wendet den türkis Tint INTERN an — der
  „schon gepatcht"-Guard von `patchWispReaction`/`patchPilzReaction`
  (lights.ts, nur gelesen) hält den Doppel-Wrap dadurch automatisch aus.
- Uniform-Quelle bleibt die Rig-SSOT: `bindWispUniforms()` traversiert die
  Szene sparsam (alle 30 Frames bis zum Fund, Muster RETRY_INTERVAL_FRAMES)
  und referenz-teilt die Vector4-LISTE eines bereits gepatchten Welt-
  Materials (`userData.lfWispApplied`); die Radius-Zahl wird kopiert (Rig-
  Konstante). Ohne LightsRig bleiben Nullwert-Defaults aktiv = neutral.
- Falloff/Stärke 1:1 aus dem Terrain-Wrap (WISP_GLSL): `w * (1 − smoothstep
  (0, uWispRadius, dist))`, Summe min 1,0; Tint `col·(1+GAIN·wf)·mix(1,TINT,wf)
  + TINT·wf·ADD` mit GAIN 0,4 / ADD 0,06 / TINT (0.35,1.00,0.90) — importiert
  aus lights.ts, keine Kopie der Werte. Pilz-Pool 1:1 aus PILZ_GLSL (q²,
  Luma-Gegenkoppelung `k = f·(1−clamp(luma·1.6))`, additives (0.25,0.85,0.78)
  ·k·0.55).
- **Dunkel-Pixel-Kompensation (das eigentliche AD-Thema „Gras-Tuffs bleiben
  dunkel")**: zusätzlicher additiver türkis Term `TINT·wf·DARK·(1−luma)` mit
  `BILLBOARD_WISP_DARK_ADD = 0.30` (begründete Festlegung: Muster der Pilz-
  Gegenkoppelung — dunkle Silhouetten lesen den Pool relativ stark, helle
  werden nicht gewaschen; kein Hand-Loop, EINE Wahl, AD-Abnahme ist das
  Konvergenzkriterium). Test-Pin: relative Stärkung dunkel > hell.
- **Bitgleichheits-Guard**: der Tint steht hinter
  `if (lfWf > 0.0 || lfPzF > 0.0) { … }` — außerhalb beider Radien läuft der
  Originale-Shader-Pfad bytegleich weiter (Branch statt Mix-Arithmetik).
- Grenze (dokumentiert): die generische lights.ts-Wraps komponieren auf dem
  Billboard jetzt in der Reihenfolge [WISP/PILZ innen (eigener Code),
  FIREFLY außen (Wrap)] — auf dem Terrain ist WISP äußerst. Firefly-Pools
  (amber) überlagern türkis also minimal anders als am Boden; visuell
  irrelevant (keine räumliche Überlappung beobachtet), ehrlich notiert.

## K3 — Probe + Tests

- `tests/render3d-billboard-tint.test.ts` — 13 Pins: Uniform-Deklaration je
  genau 1×, Licht-Zahlen = lights.ts-SSOT, GUARD-Branch, Falloff-Spiegel,
  Stärke-Pins (GAIN/ADD/TINT/DARK), GLSL-Smoke (ein main, Balancen), reine
  Spiegel-Funktionen (smoothstep, Falloff 0 am Rand, GUARD `===`-neutral bei
  wf ≤ 0, türkis-Verschiebung G−R ↑, relative Stärkung dunkel > hell,
  Dunkel-Boost linear ∝ (1−luma) mit Klemme).
- Bestehende Pins unverändert grün: `render3d-billboards-compile` (uBlocks)
  + `render3d-billboard-licht` + `render3d-billboard-kanten` — 21/21.
- **Volle Suite: 425 Dateien / 4411 Tests grün** (vor lane-done, einmalig).
- `npx tsc --noEmit` rc=0; `npm run build` rc=0.
- Shader-Compile-Nachweis im echten Game-Entry: Probe-Lauf `?sim=bind` nach
  K2 — **0 JS-Fehler, 0 Shader-Compile-Fehler**, 1024 Billboard-Instanzen
  gerendert, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
  OpenGL ES 3.2)` (gültig, kein SwiftShader).
- **Probe-Metrik-Defekt (offen, ehrlich)**: die A/B-Billboard-Metrik
  (`meanAbs/dGmR` je Distanzklasse) liefert NaN — Diagnose: die im Probe-
  Moment erfasste Kamera hat eine NaN in `projectionMatrix.elements[0]`,
  alle Projektionen → NaN. Kontroll-Lauf mit VOR-K2-Build zeigt dasselbe
  Bild (schwarzes Frame, mean Luma 0,3 vs. 47,5 im K1-Erste-Lauf) — der
  Defekt ist **unabhängig von K2** (Prä-K2-Kontrollbeleg
  `billboard-tint-prae-k2.json`/`-ground.png` im Evidence-Verzeichnis) und
  trat im K1-Erste-Lauf NICHT auf (dort funktionierende Metrik: out n=2,
  meanAbs 0,86 ≈ Animations-Rauschen — konsistent mit „außerhalb neutral").
  Verdacht: Rennzustand Kamera/Resize im Probe-Umfeld oder Umgebungs-
  Einfluss (parallel laufende Jobs); main.ts ist fremd geclaimed → Bedarf
  in requests.md gemeldet. Der GUARD selbst ist unit-gepinnt (===-Neutralität).

## K4 — Abnahme

**NICHT durchgeführt** (Zeitbudget der Lane erschöpht — Supervisor-Stopp
30.11.). Hinweis Commit-Split: der Supervisor-Snapshot 0e0f678b enthält K2-Code
(billboards.ts) UND den K3-Test (render3d-billboard-tint.test.ts) in einem
Commit — Abweichung von „eine Karte = ein Commit" ist durch den Snapshot-
Mechanismus entstanden und hier dokumentiert. Offene Restpunkte:
1. **AD-Abnahme gegen Vorher/Nachher-Nah-Shots fehlt** — Ziel Note ≥ 4/5
   nicht bewertet. Bedarf als eine Zeile in `~/games/.dispatch/requests.md`
   gemeldet (AD-Abnahme + Nah-Shot-Inszienierung, siehe Punkt 2).
2. **Nah-Shot mit Billboards IM Pool fehlt**: der deterministische ground-
   Frame enthält 0–2 Billboard-Instanzen, beide außerhalb der Pools; der
   Mock-Nah-Shot (`--pose-near-wisp`, Spieler ~1,4 m neben dem WISP-Cluster)
   renderte im Probe-Umfeld schwarz (NaN-Kameraprojektion, s. K3). Beide
   Baustellen sind Werkzeug-/Umgebungsfragen, keine billboard.ts-Fragen.
3. **Pilz-Lichter in beiden Probe-Läufen 0 aktiv** (GLB-Routing gesetzt,
   Verdacht: Pilz-Cluster-Bind braucht Prop-Feld/Laufzeit) — der Pilz-Tint
   ist implementiert und unit-gepinnt, aber am lebenden Objekt unbelegt.
4. **Sicht-Effekt des Tints am lebenden Objekt unbelegt** — der Shader ist
   kompiliert (0 Fehler) und der Mechanismus unit-gepinnt; ob die Stärke
   (insbesondere DARK 0.30) dem ZIELBILD genügt, entscheidet die offene
   AD-Abnahme. Rückweg dokumentiert: DARK ist eine benannte Konstante.
5. **Probe-Metrik (NaN-Projektion)** — root-cause in main.ts/Probe-Umfeld,
   fremd geclaimed, requests.md.
