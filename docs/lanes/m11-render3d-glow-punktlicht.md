# Lane m11-render3d-glow-punktlicht — Blink-Boden + echte Punktlichter für Glühwürmchen/Pilze

Zwei dokumentierte Folge-Karten aus der Ambient-Life-Lane (art-director R2 PASS 4/5,
`docs/lanes/m11-render3d-ambient-life.md`):

1. **Blink-Boden 0.3 → 0.45 / wärmere AUS-Tönung** (R2-Restpunkt): der AUS-Zustand
   las sich matt-braun, nur 1 von 3 Glühwürmchen im Ufer-Still sofort lesbar.
2. **Echte Punktlichter** für Glühwürmchen/Pilze (Licht streuend auf Boden/Umgebung) —
   in der Ambient-Life-Lane bewusst nicht umgesetzt (`lights.ts` war fremd, jetzt frei).

Determinismus-Vertrag bleibt: reine Shader-Funktionen aus uTime + Welt-Hash,
gleicher Tick ⇒ bitgleiches Frame.

## Karten

### K1 (#18737) — Bestandsaufnahme + Baseline

**Bestandsaufnahme lights.ts/LightsRig** (Licht-Typen/Budgets, Stand 2026-11-29):

| Licht | Typ | Werte | Quelle |
|---|---|---|---|
| Mond | Directional + Shadow 1024² | paleMist 0.9, Frame ±28 m | MOON_DIR flacher NW-Mond |
| Laterne (Spieler) | PointLight | lantern 4.5 / dist 15 / decay 1.6, Flicker 7 Hz ±0.16 | LANTERN_* |
| Laternenpfahl-Akzente | PointLight × ≤ 6 (MAX_ACCENTS) | 3.4 / dist 11 / decay 2, Lazy-Bind | §10: Mond + Laterne + ≤ 8 Effekt-Lichter |
| *neu K3* | PointLight × ≤ 4 (FIREFLY_LIGHT_COUNT) | Radius begrenzt, nur Spielernahbereich | diese Lane |

- Material-Reaktion des Bodens läuft NICHT über Three-PointLights (Terrain/Boden
  sind eigene Shader), sondern über Shader-Patches: `applyLanternReaction`
  (materials.ts, fremd — wird nur konsumiert) + eigener Patch-Mechanismus in
  lights.ts (Replace-Verifikation + Rollback nach Muster #18368).
- Budget-Abweichung dokumentiert: mit +4 Glühwürmchen-Lichtern stehen
  6 Akzente + 4 Effekt-Lichter = 10 gegen Leitfaden §10 („≤ 8 Effekt-Lichter").
  Akzente sind Bestand (player-light-Lane), die 4 Glühwürmchen-Lichter sind der
  Briefing-Deckel; Empfehlung für eine spätere Karte: MAX_ACCENTS 6 → 4.

**details.ts-Regalstand der Ambient-Life-Lane** ist im Lane-Basis-Stand vollständig
enthalten: Wind (detailSwayPhase/swayAmplitude, Reed 0.075), 15 Glühwürmchen an
Schilf-Halmen (FIREFLY_COUNT, additive Mesh-Ebene, Kern 0.25·scale), Pilzlicht-
Emissive (Sprite 6, mist/fog-Teilausnahme, Boost 1.1). Zähler der Probe bestätigt
(total 5332: tuft 1950, pebble 1207, leaf 541, clod 895, mushlight 102, bone 528,
reed 109, glow 15).

**Probe** `scripts/m11-glow-punktlicht-probe.mjs` (Muster ambient-life-Probe:
vite-Middleware + Mini-Szene aus den echten Modulen LightsRig + WorldField +
DetailLayer, Kamera-Mathematik 1:1 aus main.ts, Festzeit-Frames):

- Ufer-Still + Nah-Still 640×360 @ 32 Texel/m.
- Ablesbarkeit je Tier: projizierte Bildposition (Weltformel 1:1 aus GLOW_VERT),
  Kern-Luma (9×9) − Umfeld-Ring (r=11 px, 8 Punkte) ≥ 15 UND Kern ≥ 40 = lesbar.
  Schwelle VOR der Messung festgelegt. Gemessen an 5 Festzeit-Punkten (6.0–7.5 s),
  Minimum zählt („gleichzeitig").
- p95 JS-Frame-Zeit (update+render, 240 Frames nach 30 Warmup), Draw-Calls
  (renderer.info), JS-Heap (expose-gc), Determinismus 2× frameAt(7.25) bitgleich.

**Vorher-Baseline** (flock `/home/ai/games/.lf-perf.lock`, iGPU, Renderer-String im
JSON): `~/games/.evidence/m11-render3d-glow-punktlicht/glow-punktlicht-before.json`

| Metrik | Vorher (K1, floor 0.3) |
|---|---|
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) — gültig, kein SwiftShader |
| p95 JS-Frame (update+render, Nah-Still, n=240) | **0.20 ms** (p50 0.10, mean 0.09, max 0.50) |
| Draw-Calls / Tris | **7 / 29 132** |
| JS-Heap | **31.57 MB** |
| Lesbare Glühwürmchen Ufer-Still (min über 5 t) | **1** — deckt den art-director-R2-Befund (1 sofort, 2 schwach) |
| Determinismus (2× frameAt) | bitgleich (nah + ufer) |
| JS-Fehler | 0 |

Abgrenzung ehrlich notiert: die Probe ist die Mini-Szene ohne GLB-Requisiten
(fehlende Props sind messneutral) — die Perf-Tore K4 sind darauf bezogen (vor/nach
gleiche Szene, gleicher Lauf-Typ); das Geräte-Budget (Leitfaden §10) bleibt
Sache der Geräteläufe (Android-Proxy/Telemetrie), nicht dieser Lane.

- AK erfüllt: Probe rc=0, Baseline-JSON + Renderer-String + Vorher-Shots in
  `~/games/.evidence/m11-render3d-glow-punktlicht/`.

## Ergebnisse K2/K3/K4

### K2 (#18738) — Blink-Boden 0.45 + wärmere AUS-Tönung + sRGB-Intensität (Commit e3f65f0c)

Änderungen nur in `src/render3d/details.ts` (Details-Ebene, kein lights.ts-Eingriff):

1. `GLOW_FLOOR = 0.45` (vorher 0.3 im Shader-Literal), im GLOW_VERT gepinnt.
2. **AUS-Tönung wärmer**: `fireflyTint(glow)` — im Blink-Tiefpunkt (1, 0.70, 0.38)
   Richtung Glut, im AN-Zustand unverändert die R1-Tönung (1, 0.85, 0.55).
3. **Korrektur der eigentlichen Ursache (K2-Iteration 2):** `toLinear(warm * vGlow)`
   linearisierte die Puls-Intensität mit — der Boden 0.45 renderete perceptuell
   0.45^2.2 ≈ **0.17** (daher matt-braun). Jetzt `toLinear(warm) * vGlow`: die
   Intensität wirkt im sRGB-Raum, der AN-Zustand (vGlow = 1) bleibt bitgleich,
   der AUS-Zustand ist ~2,6× heller. Mess-Skript dabei UNVERÄNDERT (nur der
   Shader-Fix, keine Schwellen-Anpassung).

Nachweis Ufer-Still (Probe, RPL-S iGPU, Schwellen a priori: Kontrast ≥ 15, Kern ≥ 40;
`glow-punktlicht-k2.json`):

| t | lesbar (vorher) | lesbar (nachher) | Kern-Werte nachher |
|---|---|---|---|
| 6.0 | 1 | **3** | 172.7 / 84.0 / 66.9 (Ring 10.9–18.6) |
| 7.0 | 1 | **3** | 124.8 / 66.1 / 64.5 |
| 7.25 (Still) | 1 | **3** | 115.9 / 67.9 / 67.4 — Kontrast 50–105 |
| 6.5 / 7.5 | 1 | 2 | 3. Tier core 14/10 = **Schilf-Verdeckung** durch den bestehenden R1-Drift (core < Ring), kein Helligkeitsproblem |

Sichtprüfung (2× nearest, `~/tmp/m11-glow-punktlicht/k2-ufer-2x.png`): 3 warme
Glutpunkte ohne Rätselraten lesbar, AUS-Punkte amber statt matt-braun. Interim-Perf
im selben Lauf unverändert (p95 0.1–0.2 ms, 7 Draw-Calls, Heap 31.57 MB).

Test-Pins: `tests/render3d-glow-punktlicht.test.ts` (5 Tests — floor im Source,
fireflyGlow-Bereich/Determinismus/Stetigkeit, Tönungs-Endpunkte + Monotonie,
Regalstand 15 Tiere/bitgleiche Platzierung).

### K3 (#18739) — ≤ 4 echte Punktlichter (Commit baa7b005 + Nachtrag)

**Umsetzung** (lights.ts + reine Funktionen in details.ts; main.ts unberührt):

- `FIREFLY_LIGHT_COUNT = 4` (Briefing-Deckel), Auswahl-Radius 16 m um den Spieler
  (`FIREFLY_LIGHT_SELECT_RADIUS` — kein Welt-Licht), Licht-Reichweite 7 m,
  Farbe amber (PAL 20), kein Schatten (§10). 4 PointLights im Rig vorallokiert;
  außerhalb der Auswahl: Intensität 0.
- **Determinismus:** Position = Tier-Basis + `fireflyDrift(t, Phase)`, Intensität
  = `fireflyGlow(t, Phase)` — reine Funktionen aus t + Welt-Hash, derselbe
  Formel-Spiegel wie im GLOW_VERT (Test pinnt die Shader-Literale). Kein
  Live-Clock, 0 Allokationen im Frame (Auswahl schreibt in vorallokierten Puffer).
- **Streuung auf Boden/Umgebung:** eigene Shader-Patch-Stufe in lights.ts
  (`patchFireflyReaction`, Muster #18368): dockt IMMER an den letzten
  `void main()` an (komponiert Laterne → Glühwürmchen → orig in beliebiger
  Reihenfolge), Verify „genau 1 main" sonst Rollback + dauerhaft überspringen.
  Term: Aufhellung +0.7·f × Warm-Tint + additiver Rest 0.12·f (f = Σ Intensität
  × linearer Falloff, gedeckelt 1) — bei f = 0 bitgleiches Material.
  Terrain/Wasser/Boden-Detail reagieren so auf die Lichter; GLB-Requisiten
  direkt über die echten PointLights.
- **Bug aus dem Refactor (durch die Probe aufgedeckt, behoben):** `fireflyBaseY`
  hatte Boden + Schwebehöhe zusammen in iPos.y geschrieben, während GLOW_VERT
  zusätzlich iMeta.x (Schwebehöhe) addiert → Sprites ~1 m zu hoch, Projektion
  daneben. Jetzt `fireflyGroundY` + `fireflyHover` getrennt (eine Definition je
  Formel, genutzt von buildGlowData UND lights.ts).

**Nachweis Ufer-Still** (`glow-punktlicht-k3d.json`, RPL-S iGPU, flock):

| Metrik | vorher (K1) | nachher (K3) |
|---|---|---|
| Lesbare Tiere Ufer-Still (t=7.25) | 1 | **3** (Kern 88–145 vs Ring 29–46) |
| Lesbar min über 5 t (6.0–7.5 s) | 1 | 2–3 (Einbrüche = Schilf-Verdeckung des R1-Drifts, core < Ring) |
| Aktive Punktlichter am Ufer-Still | 0 | **4** (Positionen/Intensitäten im JSON; Deckel eingehalten) |
| Streulicht auf Boden | — | sichtbar (Kontakt-Shot vor/nach, s. Abnahme K4) |
| Determinismus (2× frameAt) | bitgleich | bitgleich |

Probe-Lauf-Geschichte (ehrlich): k3 = Doppel-Hover-Bug (0 lesbar, Projektion
daneben) → Fix; k3b/c = funktional korrekt; k3d = endgültiger Beleg (Snapshot
des Licht-Zustands am Ufer-Still statt am Nah-Endzustand; Ursache war ein
doppelter JSON-Key im Probe-Return, Mess-Skript-Logik unverändert).
Test-Pins: 11 Tests in tests/render3d-glow-punktlicht.test.ts (Deckel/Auswahl/
Determinismus, Patch-Verify/Rollback, Drift-Spiegel, Höhen-Trennung).

### K4 (#18740) — Perf-Tore + Abnahme

**Perf-Tore** (gleicher flock-Lauf-Typ wie K1-Baseline: `flock /home/ai/games/.lf-perf.lock`,
Probe-Skript identisch, iGPU; Renderer-String in beiden JSONs:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader):

| Tor | Vorher (K1) | Nachher (`glow-punktlicht-after.json`) | Grenze | Urteil |
|---|---|---|---|---|
| p95 JS-Frame-Zeit (update+render, n=240, Nah-Still) | 0.20 ms | 0.20 ms | Δ ≤ +0.5 ms | **PASS (Δ +0.00)** |
| Draw-Calls | 7 | 7 | Δ ≤ +2 | **PASS (Δ +0)** |
| JS-Heap | 31.57 MB | 31.57 MB | Δ ≤ +2 MB | **PASS (Δ +0.00)** |
| JS-Fehler | 0 | 0 | 0 | **PASS** |

(Die Zwischenläufe k3b/k3c zeigten p95 0.4 ms — der endgültige Stand nach dem
Doppel-Hover-Fix liegt wieder bei 0.2 ms; max 2.9–4.1 ms sind einmalige
Shader-Recompile-Spitzen im Warmup-übergreifenden Fenster, p95 unberührt.)

**Tests:** `tests/render3d-glow-punktlicht.test.ts` 11/11 grün; Full-Suite
3555/3555 grün (ein Suite-Lauf zeigte 1 FAIL — Wiederholung voll grün; der
bekannte `sim-parity-guard`-Flaky (Temp-Kollision Parallel-Lane) läuft
einzeln grün als Beleg). `npm run build` rc=0. tsc rc=0.

**Abnahme-Bilder (git):** `shots/abnahme/m11-glow-punktlicht-{vor,nach}-{ufer,nah}.png`
(2× nearest) + `m11-glow-punktlicht-kontakt-ufer-vor-nach.png`.
Mess-Belege: `~/games/.evidence/m11-render3d-glow-punktlicht/glow-punktlicht-{before,k2,k3,k3b,k3c,k3d,after}.json`.

**art-director-Abnahme Runde 1: FAIL 3,5/5 → Fix-Runde** (Belege oben):
- Ufer-Still **4,5/5 (PASS-Niveau)**: Streulicht mit sauberem Toon-Abfall,
  3/3 Tiere lesbar, AUS-Zustand warm rostorange statt matt-braun (VOR #4a3828
  → NACH #a05a30), kein Washout, Laterne bleibt dominant.
- FAIL nur auf den Nah-Stills: vor/nah **pixelidentisch (AE = 0)** — Ursache:
  die Nah-Kamera fokussierte auf den Pilz (15.4, 82.5), dort kein Glühwürmchen
  in Licht-Reichweite → 4 Lichter korrekt AUS → alt/neu identisch. Kein
  Render-Bug, falsches Kamera-Ziel für den Nachweis.
- **Fix:** Nah-Ziel = das dem Pilz nächste Glühwürmchen (deterministisch,
  d2 + Index-Tiebreak); VORHER-Bilder mit demselben Skript gegen den alten
  Code-Stand (git 97da73ee, floor 0.3, keine Punktlichter) neu gerendert —
  gleiche Kamera/Zeit, danach AE = 213 101 (nicht mehr identisch).

**art-director-Abnahme Runde 2 (Nah-Paar + Konsistenz): PASS — Note 4/5**
(Gesamt-Szene 4/5; Ufer-Paar 4,5/5). Befunde:
- Nah-Still: radialer, stufiger Licht-Falloff um das Glühwürmchen, Pilze/Schilf/
  Boden reagieren warm, Wasser-Seite bleibt nacht-dunkel (kein Washout),
  AUS-Punkt warm-weiß lesbar. AE 213 101 vs VORHER bestätigt.
- Kein FAIL, keine Fix-Pflicht. Optionale Kann-Anmerkungen (in „Offene Punkte"):

## Offene Punkte

- **Halo-Ring-Banding (Kann, art-director R2):** das AN-Halo zeigt ~4 sehr
  regelmäßige konzentrische Ringe — wirkt leicht synthetisch. Hebel (falls
  angefasst wird): Falloff-Kurve leicht entstufen oder innerste Ringe 1 px
  zusammenziehen. Reizschwellen-Fix, kein Blocker.
- **Ambient-Falloff stufiger (Kann, art-director R2):** der warme Ambient ist
  weit reichend und relativ gleichmäßig — 2–3 harte Toon-Level statt weichem
  Gradient würden die Pixel-Ästhetik stärken.
- **Budget-Abweichung §10** (aus K1): 6 Akzente + 4 Glühwürmchen-Lichter = 10
  Effekt-Lichter gegen „≤ 8" — Empfehlung für eine spätere Karte:
  `MAX_ACCENTS` 6 → 4 (lights.ts).
- Blinkrate 0.45 ist aus einem Still nicht belegbar (nur ON-Zustand sichtbar) —
  falls je gefordert: 1–2-s-GIF als Beleg (art-director R1, kein Abzug).
