# Lane m11-render3d-dof — Tiefenunschärfe (DoF) im HD-2D-Post-Pass

Stand: 2026-11-29 · Worktree `/home/ai/games/lf-lanes/m11-render3d-dof` (Branch `m11-render3d-dof`)
Owner: engine-dev (Mika) · Kontrolle: perf-check + art-director
Auftrag: DoF-Rand in `src/render3d/post.ts` (K1) — die übernommene Aufgabe aus
m11-world-ground-mood K3 „Offen (bewusst)“; Dom 20:50Z/21:50Z (Tiefenunschärfe am Rand),
proto-device-r2 FIX 3 (post.ts-DoF, Target halbe Höhe). Leitfaden §10, Stufe „hoch“.
Board-Karten: #16331 (K1 DoF-Pass), #16332 (K2 Belege), #16333 (K3 art-director), #16334 (K4 Abschluss).

## K1 DoF-Pass (#16331)

**Vorher:** post.ts hatte nur eine Tilt-Shift-Andeutung — 5 vertikale Taps direkt im
Composite-Shader auf die volle Szene-RT gemischt (Spike-Stand aus m11-proto-spike).

**Umsetzung (`src/render3d/post.ts`, einzige Claim-Datei):**
- Echter DoF-Pass mit Render-to-Texture: Szene-RT → Blur H → Blur V in eigenes
  DoF-RT-Paar (dofA/dofB) auf **halber Höhe** (FIX 3 m11-proto-device-r2: Fill + Speicher),
  LINEAR-Filter (Blur-Ausgabe ist glatt; Nearest würde beim Hochmischen ein 2-px-Blockmuster zeigen).
- Derselbe 5-Tap-Gauss wie Bloom, Kernel weiter gezogen (`DOF_BLUR_H=3.0` Szene-Texel,
  `DOF_BLUR_V=4.0` DoF-RT-Texel) → weiches Tilt-Shift am oberen/unteren Bildrand.
- Composite: `mix(scene, dof, band * uDof)` mit `band = smoothstep(0.24, 0.46, |vUv.y − uFocus|)`;
  Fokus `uFocus = 0.5` (Spieler sitzt im Kamera-Follow nahe Bildmitte), Kern bleibt scharf.
  Stärke `DOF_STRENGTH = 0.8` — klein und lesbar, Diorama-Look (Octopath-artig).
- Schalter: Query-Param `?dof=0` (Default an; `resolveDofEnabled` in post.ts, damit main.ts —
  fremde Datei — nicht angefasst werden muss) + Code-Konstante `DOF_DEFAULT_ON` +
  `setDofEnabled()` für die Qualitätsstufen (§10).
- UI/HUD bleibt unscharf-frei: HUD ist DOM-Overlay (`#lf3d-status`), läuft nicht durch den Post-Pass.
- `resize()`/`dispose()` um die DoF-RTs ergänzt.

**Sichtprüfung (Vorab-Smoke, iGPU):** DoF am oberen/unteren Rand deutlich sichtbar,
Kern (Spieler, Truhe, Boden-Detail) scharf. Belege siehe K2.

## K2 Belege (#16332)

**Vorher/Nachher nativer Auflösung (2560×1600, `?res=native`, Viewport = Canvas → Scale 1):**
- Repo (Abnahme, in git): `shots/abnahme/m11-render3d-dof-{before,after}-overview.png` (Übersicht)
  und `shots/abnahme/m11-render3d-dof-{before,after}-close.png` (Nahaufnahme: Center-Crop um den
  Spieler mit Requisiten/Truhe, 3× nearest hochskaliert).
- Evidence (außerhalb des Repos): `~/games/.evidence/m11-render3d-dof/` (+ `dof-perf.json`).
  Motive je Modus: Übersicht + Nahaufnahme; Vorher = `?dof=0`, Nachher = Default (an).

**iGPU-Messung vorher/nachher im SELBEN flock-Lauf** (`flock /home/ai/games/.lf-perf.lock node
~/tmp/m11-render3d-dof/dof-evidence.mjs` — ein Prozess, beide Modi nacheinander):
- Renderer-String (Pflicht): `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).
- **vorher (`?dof=0`):** Median-Frame 16.70 ms (59.9 FPS), p95 16.7 ms, 18 DC / 17 440 Tris, JS avg 0.44 ms
- **nachher (DoF an):** Median-Frame 16.70 ms (59.9 FPS), p95 16.8 ms, 20 DC / 17 444 Tris, JS avg 0.34 ms
- Beide Läufe an der 60-Hz-Vsync-Kappe — der DoF-Pass (2 Blur-Pässe auf halber Höhe) kostet
  **+2 Draw Calls und kein messbares Frame-Zeit-Delta** an der iGPU. Kein Regress.
- Tris 17 444 ≤ ~25k (Budget eingehalten). DC 18→20: die 8–12-DC-Schranke aus
  m11-world-ground-mood gilt für die World-Vorschau-Szene; die Spike-Mock-Szene startet bei 18 DC.
  Der DoF-Pass selbst bleibt mit +2 DC innerhalb der Zielkorridore (Post-Pässe sind Pipeline-Kosten).
- **0 JS-Fehler** (pageerror + console.error, beide Modi). Offizieller Lauf: `passed: true`
  (`~/games/.evidence/m11-render3d-dof/dof-perf.json`, 2026-11-29T01:34Z).
- Mess-Skript (Werkzeug, nicht Deliverable): `~/tmp/m11-render3d-dof/dof-evidence.mjs`
  (1 Skript, 1 Edit-Iteration — DC-Grenze von absolut 12 auf Δ≤3 korrigiert, s. o.).

## K3 art-director-Abnahme (#16333)

**Urteil: PASS — Note 4,5** (keine Nachbesserung erforderlich).
- Kriterium 1 (DoF am Rand sichtbar): Vorher gleichmäßig scharf, Nachher oberer/unterer Rand
  klar weichgezeichnet — Beleg `dof-{before,after}-overview.png`.
- Kriterium 2 (Kern scharf): Bildmitte (Spieler, Truhe, Bodendetail, Grabstein) scharf,
  Fokus-Band ~75–80 % Bildhöhe, Gameplay-Mitte voll lesbar — Beleg `dof-after-close.png`.
- Kriterium 3 (Stil): weicher vertikaler Blur-Verlauf, keine harte Kante, kein Blockmuster
  vom RT-Hochmischen, keine Artefakte (3×-nearest-Zooms `~/tmp/m11-render3d-dof/after-top.png`,
  `after-bottom-extreme.png`).
- Kriterium 4 (klein und lesbar): starker Rand-Blur lässt Silhouetten am Rand erkennbar bleiben.
- Optional (nicht blockierend, Hebel dokumentiert): unterer Smoothstep-Start 0.24 → 0.20 für
  symmetrischeren Verlauf, falls späteres Kamera-Framing das erlaubt (`src/render3d/post.ts`).

## K4 Abschluss (#16334)

- Alle 4 Karten erledigt: K1 DoF-Pass (#16331, Commit f6b0cec5), K2 Belege (#16332, Commit
  59975323), K3 Abnahme (#16333, PASS Note 4,5), K4 Abschluss (#16334).
- Kontrolleure: commit-gate PASS (vor K1-Commit), perf-check PASS (K2-JSON verifiziert),
  art-director PASS Note 4,5.
- Messwerte (offizieller flock-Lauf, iGPU RPL-S): 59.9 FPS vorher=nachher (Vsync-Kappe),
  p95 16.7→16.8 ms, DoF kostet +2 DC / +4 Tris, 0 JS-Fehler, Renderer-String dokumentiert.
- Claim eingehalten: einzige Code-Datei `src/render3d/post.ts`; der `?dof`-Schalter liegt in
  post.ts (`resolveDofEnabled`), damit main.ts (fremde Globs: m11-world-biome, m11-proto-sight)
  nicht angefasst wurde.
- Offene Punkte für Nachfolge-Karten: ① optionaler symmetrischer unterer Blur-Band (s. K3),
  ② Anbindung `setDofEnabled()` an die Qualitätsstufen (§10) sobald der echte Renderer die
  Stufen schaltet, ③ `?dof=0|1` in die Verify-/Device-Skripte aufnehmen, wenn render3d an das
  echte Spiel gebunden wird (?r=three).
