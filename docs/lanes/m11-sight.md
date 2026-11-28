# Lane m11-sight — Dom-Sicht des HD-2D-Prototyps (Plan v2 P3, kritischer Pfad)

Stand 2026-11-28, 22:00Z. Lane-Branch `m11-sight`, Worktree `/home/ai/games/lf-lanes/m11-sight`.
Auftrag: Den Prototyp für Doms Entscheidung aufbereiten — **Video + Zahlen + EINE klare Frage** in
`Lead/Fragen an Dom.md`. **Kein Vollumbau** (Leitfaden §13); der Vollumbau startet erst nach Dom-OK.

Quelle des Prototyps: m11-proto-spike (HEAD 745cf11f), Vite-Dev-Entry `src/render3d/index.html`.
Der 3D-Renderer ist Stand jetzt **dev-only** (kein Vite-Build-Input, nicht in einer APK erreichbar —
Befund m11-proto-device K1, m11-proto-spike K5).

## Karten

| # | Karte | Ergebnis |
|---|---|---|
| #15042 K1 | Proto-Video 5–10 s | **fertig** — 8 s Gameplay, 0 JS-Fehler, Renderer RPL-S (iGPU), Beleg unten |
| #15043 K2 | Zahlen-Tabelle | **fertig** — Host-Belege unten; Gerätewerte LÜCKE (proto-device blocked), offen markiert |
| #15044 K3 | Frage in Lead/Fragen an Dom.md | **fertig** — EINE Frage, Verweise auf Video + Zahlen |
| #15045 K4 | Doku + .lane-done | **fertig** |

## K1 — Video

- **Beleg:** `~/games/.evidence/m11-sight/proto-gameplay-8s-abnahme.mp4` (8 s, 1280×720)
  - (`shots/*` ist git-ignoriert; Regel „Belege nach ~/games/.evidence/" — Video liegt außerhalb des Repos)
- Rohlauf (20,7 s inkl. Warmup) + GIF (12 fps, 440 px): `~/games/.evidence/m11-sight/proto-gameplay-full.gif`
- Aufnahme-Skript: `~/tmp/m11-sight/capture-proto-video.mjs` (Playwright, Vite-Dev-Server im Spike-Worktree, 2 Iterationen)
- **0 JS-/Console-Fehler** im Aufnahme-Lauf (`capture-proto-video.json`)
- **Renderer-String:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader
- FPS-Median im 8-s-Aufnahmefenster: **59,9** (481 Frames, Median-Frame 16,7 ms)

Inhalt des Videos: HD-2D-Proto-Szene — 3D-Gelände-Chunk mit Toon-Licht (Mond + Laterne am Spieler), Billboard-Gegner
(Mock-Sprites, bewusst grob — für Urteil über Look/Stimmung, nicht über Asset-Qualität), Requisiten, Nebel, HUD-Zeile.
Mock-Spieler ohne Eingabesteuerung (Proto-Scope).

## K2 — Zahlen (Host-Belege, NICHT neu gemessen)

**Quelle 1:** `~/games/.evidence/m11-proto-spike/verify-3d.json` (verify-3d, m11-proto-spike K4, 21:48Z)
**Quelle 2:** `~/games/.evidence/m11-sight/capture-proto-video.json` (eigener Aufnahme-Lauf, 22:00Z)
**Quelle 3:** `docs/lanes/m11-proto-device.md` + `~/games/.evidence/m11-proto-device/k1-preflight.json` (Geräte-Versuch)

| Metrik | Stufe A: 640×360 @ 32 T/m (Host) | Stufe B: 1280×720 @ 64 T/m (Host) | Gerät (Adreno 710) |
|---|---|---|---|
| FPS-Median | **59,9** (5-s-Fenster, verify-3d) | 59,9 (960×540-Variante gemessen; 1280×720 selbst nicht) | **LÜCKE** |
| Draw Calls | 19 (Budget ≤ 120) | 19 | LÜCKE |
| Dreiecke | 19 488 (Budget ≤ 250 k) | 19 488 | LÜCKE |
| JS/Frame | 0,44 ms avg (Budget ≤ 5 ms; 214 ms max = Warmup-Shader-Compile) | gleich (Auflösung ändert JS nicht) | LÜCKE |
| JS-Fehler | 0 (verify-3d) / 0 (eigener Lauf) | 0 | LÜCKE |
| Text-Lesbarkeit | Screenshot 640×360 + 960×540 in `shots/abnahme/` des Spike-Worktrees; Sprite-HUD mock | wie links | LÜCKE |
| Renderer | Mesa Intel RPL-S (iGPU) — kein SwiftShader | wie links | WebView (nicht erreichbar) |

**Gerätelücke (offen, nicht durch Host-Zahlen substituierbar):** m11-proto-device endete **blocked** — es gab
keinen Build-Pfad für den 3D-Entry am Gerät (kein zweiter Vite-Input in `vite.config.ts`, also keine
m11-Lane-APK mit render3d; K1-Preflight, Beleg `k1-preflight.json`). K2/K3 dort wurden nicht gegen einen
falschen Build gemessen. Die Frage „schafft der Adreno 710 Stufe B (1280×720)?" ist damit **weiterhin offen**;
Messprotokoll + Hebelliste stehen in `docs/lanes/m11-proto-device.md` bereit.

Einordnung (ausdrücklich KEINE Gerätemessung, Zitat proto-device K4): Host-Ist liegt für beide Stufen im
Budget (§10); der Engpass auf Adreno 710 ist Füllrate/Overdraw — Stufe B hat 4× die Pixel. Zusätzlich hat Dom
21:45Z die Richtung „512px Look" (128 Texel/m, natives Rendering) vorgegeben, was die 32/64-T/m-Frage
teilweise überholt — siehe `Wissen/V2-HD2D-Leitfaden.md` Update 21:45Z.

## K3 — Frage an Dom

`Lead/Fragen an Dom.md` (neu angelegt in dieser Lane): **EINE** Entscheidungsfrage — Vollumbau starten
ja/nein — mit Verweisen auf Video + Zahlen. Produktentscheidung liegt bei Dom; keine Optionen erfunden,
kein Vollumbau vorher (Leitfaden §13).

## Offene Punkte (nach dieser Lane)

1. **Gerätelücke:** Build-Pfad für den 3D-Entry am Gerät (zweiter Vite-Input oder bridge-`/launch` einer
   Dev-URL) — Bedarf steht in `.dispatch/requests.md` (22:1xZ, proto-device); danach Messprotokoll
   proto-device K2/K3 EINMAL ausführen. Unabhängig davon möglich: Dom kann den Proto per Dev-URL/Streaming
   am Gerät sehen, bevor die Messung läuft.
2. **Dom-Urteil** abwarten (Vollumbau ja/nein) — nichts in Richtung Umbau vorbereiten außer dem Prototyp.
3. Doppel-Gamma im Billboard-Shader (offener Punkt aus proto-spike K6) — bleibt für die Umbau-Lane notiert.
