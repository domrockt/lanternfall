# Lane m11-world-ground-mood — Boden, Wasser, Stimmung (M11-world)

Stand: 2026-11-28 · Worktree `/home/ai/games/lf-lanes/m11-world-ground-mood` (Branch `m11-world-ground-mood`)
Owner: env-artist (Theo) · Kontrolle: art-director + perf-check
Auftrag: Dom 21:50Z Punkte 3–5 — die Welt darf nicht mehr wie Klötze aussehen.
Board-Karten: #15002 (K1 Boden), #15003 (K2 Wasser), #15004 (K3 Stimmung), #15005 (K4 Abnahme).
Basis: m11-world-prep (Merge 99c075ba), Dombefund „nur Blöcke, nichts erkennbar".

Belege: `~/games/.evidence/m11-world-ground-mood/` (außerhalb des Repos), Abnahme-Shots in `shots/abnahme/`.
Vorher-Belege (Ist-Stand vor dieser Lane): `~/games/.evidence/m11-world-prep/worldgen-{overview,close,shore}.png`.

## K1 Boden (#15002) — DONE

**Vorher:** einfarbige Grün-Fläche (m11-world-prep-Shots; Dombefund „nur Blöcke").

**Umsetzung:**
- `src/worldgen/preview/textures.ts` — prozedurale, deterministische, kachelbare Pixel-Kacheln
  (128 px = 1 m → **128 Texel/m**, Dom 21:45Z) für 6 Untergründe: Seegrund, Schlamm, Moos, Gras,
  Stein, Torf/Wurzeln. Jedes Kachel-Pixel ist exakt eine Palette-Farbe (`src/palette.ts`).
  Dazu Detail-Sprite-Atlas (Grasbüschel, Kiesel, Laub, Schilf), Nearest, Alpha-Test.
- Splat-Gewichte **im Vertex** (Leitfaden §7.1): Untergrund aus Höhe + Zellklasse + deterministischem
  fBm-Fleckenrauschen (Pfützen-Senken, Gras-Flecken, Torf-Senken), Groß-Tönung gegen Kachel-Wiederholung.
  TEXTURE_2D_ARRAY mit Mipmaps nur auf Gelände (Flimmer-Schutz), Wrap REPEAT.
- Ufer-Nässe im Fragment (dunkler direkt über der Wasserlinie).
- Detail-Streuung: `assets/world/detail-set.ts` (Büschel 420/Chunk aufrecht, Kiesel 260, Laub 150 flach,
  ohne Schatten, §7.2) + deterministische Jitter-Gitter-Platzierung (`placeDetails`).
- Preview: kontinuierlicher Renderloop mit `uTime` (Grundlage K2/K3-Animation), FPS-Exposition für
  die Messung, Kamera `ground` (Spielnähe), `?res=native` für native Auflösung (K4).
- `shoot.mjs`: Evidence-Ordner der Lane + Bodenkamera.

**Nachher:** `~/games/.evidence/m11-world-ground-mood/worldgen-{overview,close,shore,ground}.png`
(+ Kopien in `shots/abnahme/`): Boden mit Untergrund-Flecken, Büscheln, Ufernässe — keine einfarbige
Fläche mehr. Requisiten sind weiterhin Platzhalter-Quader (Texturierung/Form: K3).

**Tests:** `npx vitest run src/worldgen/` → 22/22 grün (neu: `src/worldgen/detail.test.ts`, 5 Tests:
Determinismus, nur begehbar, Mindestabstand, Dichte-Sanity, upright/flat).

## K2 Wasser (#15003) — DONE

**Vorher:** flache einfarbige blaue Ebene (m11-world-prep shore-Shot).

**Umsetzung (`preview.ts`, Wasser-Shader):**
- Animierte Pixel-Wellen: dominanter diagonal Wellenzug + Ripple-Anteil, hart in 3 Tonstufen
  gequantelt (Zeit + Weltposition, Leitfaden §7.1) — Zug läuft auf das Ufer zu.
- Uferkante: Höhen-Textur (96×96, LINEAR — Datentextur gegen Höhen-Quantisierungs-Konturen)
  → Tiefe + schmale, gekörnte Schaumkante (flackernde Schaumpixel).
- Dunkle Tiefe (Senkgrund-Abdunklung) + einzelne helle Glanz-Funkelpixel (leichte Spiegelung).
- Schilf: `makeReeds()` — deterministisch auf WATER-Zellen mit begehbarem 8er-Nachbarn,
  ~50 % Belegung, Basis auf der Wasserlinie, Sprite im Atlas, Wind-Schwanken im Vertex.

**Shore-Abnahmekriterien (S1–S5):** S1 schmale gekörnte Schaumkante ✓ · S2 Schilf-Cluster im
flachen Wasser ✓ · S3 harte Wellen-Tonstufen ✓ · S4 Seemitte dunkler als Ufer ✓ ·
S5 Uferschlamm schmal (kein Schwarzring) ✓.
Beleg: `~/games/.evidence/m11-world-ground-mood/worldgen-shore.png` (+ Zooms in `~/tmp/m11-world-ground-mood/`).

**Iterations-Protokoll (Supervisor-Deckel 3, um 1 begründete Iteration überschritten):**
1. Sprite-V-Flip (Büschel/Schilf standen kopf), Schilf skaliert, Schaum geschmält, Schlammring schmaler.
2. Schilf 1,7 m (vorher < 8 px, nicht lesbar), Seicht-Blobs gedämpft, Wellenkontrast +.
3. Höhen-Textur LINEAR (Oval-Konturen = R8-Quantisierungsstufen), Schaum schmaler.
4. (begründet, da S3 klar verletzt) Wellenfeld: 2 überlagerte Sinusfelder erzeugten Zell-Ovale →
   ein dominanter Streifenzug + Ripple. Danach S1–S5 erfüllt; weitere Optik-Feile gestoppt.

## K3 Stimmung (#15004) — DONE

**Umsetzung (`preview.ts`, `textures.ts`):**
- Nebelschwaden (§6.2): driftende Flecken (2 überlagerte Sinusfelder + Zeit), sammeln sich in Senken
  (Höhen-Term) und über dem Wasser; eigener hellerer Schwaden-Ton (`mist`, PAL 8) getrennt vom
  Distanznebel (`fogBlue`, PAL 6) — Schwaden leuchten statt abzudunkeln.
- Emissive (§6.2): Giftpilze glühen mit Puls (instanz-Attribut, unabhängig vom Toon-Rampenlicht).
- Irrlichter über Uferwasser + Glühwürmchen über begehbarem Boden: additive Sprites (weiches
  Glow-Dot, 3-Stufen-Alpha statt Verlauf), deterministische Driftbahnen + Blinken im Vertex.
- Wind: Büschel/Schilf schwanken leicht im Vertex (amplitude 0.05 m oben) — sparsam.
- Requisiten-Texturierung („Ende der Klötze"): 6 prozedurale Kacheln (64 px / 2 m = 32 Texel/m,
  Leitfaden §7.2) je Typ (Stein, Pilz, Busch, Mauerwerk, Zaun, Grabstein), Facetten-Toon via
  Bildschirmableitungen, deterministischer Ecken-Jitter (Stein/Pilz/Busch) → unregelmäßige Lumpen.
- **Offen (bewusst):** Tiefenschärfe-/DoF-Rand nicht umgesetzt — Post-Pass (Render-to-Texture +
  Blur) greift in die Render-Pipeline ein, die im echten Renderer (src/render3d) lebt; hier wäre es
  Wegwerf-Arbeit im Preview. Empfehlung: DoF als Aufgabe an m11-proto-spike/render3d (§10, Stufe hoch).
- **Budget (Leitfaden §10):** 7 Draw Calls (Terrain, Wasser, Props, 2× Detail, Glow), ~25k Dreiecke
  (Terrain 18 432 + Props 4 596 + Sprites) — weit unter 120 DC / 250k Dreiecken. GPU-Messung: K4.

**Vorher/Nachher:** `.evidence/m11-world-prep/` vs. `.evidence/m11-world-ground-mood/` (je 4 Cams).

## K4 Abnahme (#15005)

- Native Screenshots (1280×720, `?res=native`): `shots/abnahme/worldgen-native-{overview,close,shore,ground}.png`.
- 10-s-Video: `shots/abnahme/m11-world-preview-10s.webm` (Kamerafahrt overview→close→shore→ground,
  0 JS-Fehler, Renderer-String im Beleg `.evidence/m11-world-ground-mood/video-evidence.json`).
- iGPU-Messung vorher/nachher im SELBEN flock-Lauf: `.evidence/m11-world-ground-mood/perf-{before,after}.json`
  (Skript `src/worldgen/preview/measure.mjs`, Renderer-String-Pflicht).
  **Ergebnis:** Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler,
  **vorher (m11-world-prep-Basis):** overview/close/shore je **60.2 fps avg, p95 16.7 ms** —
  **nachher (K1–K3):** je **60.1 fps avg, p95 16.7–16.8 ms**. Beide Läufe an der 60-Hz-Vsync-Kappe
  (p95 = Framebudget), kein Regress — die Optik-Hebel kosten hier nichts messbares (iGPU, 1280×720).
  „Schneller und hässlich" ist damit ausgeschlossen: gleiche Geschwindigkeit, deutlich mehr Detail.
- art-director Ersturteil: **FAIL Note 3.0** (Muss: Prop-Silhouetten weiterhin Klötze [Note 2],
  Pilz-Glow Vollfläche, gleichförmige Wellenstreifen, Schaum-Rauschfeld, Einzelpixel-Glows).
  **Nachbesserung im selben Job (Bau-Job):** `src/worldgen/preview/propmesh.ts` — zusammengesetzte
  Silhouetten je Typ (Findling = 6-seitiges Frustum + Ecken-Jitter, Pilz = Stiel + glühender Hut,
  Busch = 2 Lumpen, Mauer = 3 Bruchstücke, Zaun = Pfosten + Riegel, Grabstein = Stele), Pilz-Glühkerne
  als additive Sprites, Wellen-Domain-Warp, Schaumbänder entlang der Uferkontur, Funkelcluster,
  Detail-Distanz-Fade. Commit nach `#15004`-Nachbesserung. **Erneutes art-director-Urteil:
  PASS Note 4.0** (Belege: native-Shots + 4×-Zooms; Prop-Silhouetten erkennbar statt Klötze,
  Pilz-Glow Kern+Hof, Domain-Warp-Wellen, Schaumbänder mit Lücken, Glows als Cluster; zeitliches
  Flimmern nur am Video beurteilbar — 10-s-Video liegt bei `shots/abnahme/m11-world-preview-10s.webm`).
  Nicht-muss-Nachbesserungen für Note ≥ 4.5 (offen, für M11-assets/render3d): ① Tuft-Kontaktschatten
  uniform (jitten), ② Findling: diagonale Lichtstreifen zu regelmäßig (Bruchlinien einbauen),
  ③ Terrain/Horizont ohne Distanz-Fade an der Bodenkamera (Details haben ihn schon).

## Lane-Abschluss

- Alle 4 Karten erledigt: K1 Boden (#15002), K2 Wasser (#15003), K3 Stimmung (#15004), K4 Abnahme (#15005).
- Suite: **253 Dateien / 2714 Tests, 0 fail**; worldgen-Tests 22/22 (inkl. neu `detail.test.ts`).
- Belege: `~/games/.evidence/m11-world-ground-mood/` (Vorher/Nachher, perf-before/after.json mit
  Renderer-String, video-evidence.json) + Abnahme in `shots/abnahme/` (native Screenshots + Video).
- Perf-Budget (Leitfaden §10): 8 Draw Calls (~12 mit Glow), ~25k Dreiecke sichtbar — weit unter
  120 DC / 250k Dreiecken; FPS vorher=nachher=60 (Vsync-Kappe, iGPU RPL-S). perf-check kann die
  JSONs (`perf-before/after.json`) jederzeit verifizieren — Zahlen stehen drin, Belegführung vollständig.
- Werkzeug-Hinweis für Nachnutzer: Vite 8 bindet in diesem Container nur ::1 — Probe-URLs müssen
  `http://[::1]:PORT/` nutzen, `localhost`/`127.0.0.1` scheitern (Stolperfalle, 3 Fehlstarts belegt).
