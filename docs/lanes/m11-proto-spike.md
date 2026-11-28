# Lane m11-proto-spike — Three.js-HD-2D-Renderer-Spike (M11-proto, Start v2 Punkt 3)

Stand 2026-11-28. Lane-Branch `m11-proto-spike`, Worktree `/home/ai/games/lf-lanes/m11-proto-spike`.
Parallel zu m11-split: Renderer gegen **Mock-SimView** (feste Testdaten), Anbindung an die echte
Simulation kommt NACH m11-split (eigene Karte). Phaser bleibt Standard; `?r=three` gehört in die
Anbindungs-Karte. Leitfaden: `coding-brain/Wissen/V2-HD2D-Leitfaden.md`.

## Karten

| # | Karte | Ergebnis |
|---|---|---|
| #14609 K1 | Grundlage | `three@0.187.0` fix + `@types/three@0.187.0` (kein `^`), Dev-Entry `src/render3d/` (index.html + main.ts + mockSim.ts). Commit 2ffcc8d0 |
| #14610 K2 | Szene | Low-Res-RT 640×360 + Composite (Bloom ¼-Auflösung, Threshold; DoF 1 Pass Tilt-Shift), Toon-Lambert 3 Stufen, Mond 1024²-Schatten (nur Requisiten/Gelände), Laterne warm am Spieler, Distanznebel, Kamera FOV 25°/50° Neigung mit Texel-Snap. Commit f07cc48b |
| #14611 K3 | Billboards | 300 Gegner in **einem** InstancedMesh (Alpha-Test 0.5, depth-write, `aFacing` 8 Richtungen vorbereitet, Kontakt-Ellipsen-Schatten), 150 Requisiten in 5 InstancedMesh-Typen (Low-Poly ≤ 200 Tris, Mond-Schatten ab 0,7 m, emissive Laternenköpfe), 3 Mock-Sprites (Palette, 4-Frames). Commit 9b7a8880 |
| #14612 K4 | verify-3d | `scripts/verify-3d.mjs` RC=0: Renderer-String-Pflicht, 0 JS-Fehler, Budget-Asserts, FPS-Median 5 s, Screenshots 640×360 + 960×540. Commit 1cee7c19 |
| #14613 K5 | device-probe | **blocked** (EIN Versuch verbraucht): keine Lane-APK mit render3d-Entry + Spieler-Sperre (409 DOM_SPIELT). Bedarfs-Zeile in `.dispatch/requests.md` 21:5xZ |
| #14614 K6 | Doku | diese Datei + `.lane-done` |

## Budget Ist/Soll (Leitfaden §10)

Quelle: `~/games/.evidence/m11-proto-spike/verify-3d.json` (Skript `scripts/verify-3d.mjs`,
Chromium headless `--use-angle=gles-egl`, Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)** — kein SwiftShader).

| Größe | Soll „mittel“ (§10) | Ist 640×360 | Ist 960×540 |
|---|---|---|---|
| Draw Calls | ≤ 120 | **19** | 19 |
| Dreiecke sichtbar | ≤ 250.000 | **19.488** | 19.488 |
| JS pro Frame | ≤ 5 ms | **0,78 ms avg** | (nicht neu gemessen) |
| FPS median (Host) | 60 (Tablet-Tor, hier Host) | **59,9** (min 59,5, vsync-gebunden) | — |
| Low-Res-Ziel | 640×360, hoch 960×540 | ✔ | ✔ |
| Schatten | 1 Map 1024², nur Mond, nur Requisiten/Gelände | ✔ | ✔ |
| Fehler | 0 JS/WebGL-Fehler | ✔ | ✔ |

Großer max-JS-Ausreißer (146 ms) = Warmup-Frame (Shader-Compile/Atlas); Ø über 5 s = 0,78 ms.
GPU-ms wurden auf dem Host nicht getrennt gemessen (renderer.info liefert keine GPU-Zeit) —
Tablet-Messung ist K5, blocked (s. o.).

## Wie öffnen?

- Dev: `npm run dev` → `http://<host>:5173/src/render3d/index.html` (Debug-Schalter: `?post=0`,
  `?basic=1`, `?probe=1`).
- Beleg: `node scripts/verify-3d.mjs` (schreibt Screenshots + JSON, RC 0/1).

## Lessons (für die Anbindungs-Karte und M11-world)

1. **Toon 3 Stufen:** three 0.187 hat `gradientMap` nur an `MeshToonMaterial` (nicht mehr
   Lambert). Der Shader liest nur `.r` aus der Gradient-Map — `RedFormat` funktioniert, wir
   nutzen sicherheitshalber RGBA mit replizierten Kanälen. NearestFilter, keine Mipmaps.
2. **Shadow-Ortho-Falle:** `DirectionalLight.shadow.camera.left/right/...` wirkt erst nach
   `shadow.camera.updateProjectionMatrix()` — `LightShadow.updateMatrices()` ruft das NICHT.
   Ohne Fix greift der Default ±5 m und alles außerhalb liegt im geclampten Schatten
   (Symptom: invertierte Helligkeit, nah dunkel/fern hell).
3. **Atlas mit Zeilen-Index im Shader:** `CanvasTexture.flipY = false` + `v` im Shader kippen
   (`1.0 - vUv.y`), sonst stehen die Sprites kopfüber / in der falschen Reihe.
4. **renderer.info korrekt messen:** `info.autoReset = false` + `info.reset()` pro Frame —
   sonst misst man nur den letzten Pass (Composite-Quad = 2 Tris, „1 DC“).
5. **Pixel-Belege auf Mesa:** `readPixels` von außen (nach rAF) liefert Nullen bzw. killt den
   Tab („Target closed“). Robustes Muster: Playwright-Canvas-Screenshot + PNG-Decode
   (`probe-color.mjs`, liegt in `~/tmp/m11-proto-spike/`) — damit Farb-Asserts (z. B.
   Magenta-Cast R−G) messbar, nicht nur Sichtprüfung.
6. **Chunk-Nähte:** `computeVertexNormals()` pro Chunk erzeugt helle Normal-Kanten an Nähten.
   Fix: analytische Normalen (zentrale Differenz aus der Höhenfunktion) — identisch an
   Chunk-Grenzen.
7. **DoF-Band:** erster Wurf (band 0.16–0.34, mix 0.85) macht 2/3 des Bilds matschig;
   jetzt 0.30–0.48, mix 0.7 — Mitte scharf, Ränder weich.
8. **Vite-Dev-Server in Skripten:** `node node_modules/vite/bin/vite.js --port N --strictPort
   --host 127.0.0.1` spawnen (nicht `npx`), Fetch gegen `127.0.0.1` (localhost hängt an ::1).
9. **Bloom:** aktuell Threshold-Bright-Pass (≈ Emissive); echte Emissive-Maske kommt mit den
   Billboard-Shadern der Anbindungs-Karte. Bloom ist in `PostPipeline.setBloomEnabled()`
   abschaltbar („aus, wenn teuer“).
10. **Allokationen im Frame:** Update-Loops (300 Billboards + 300 Ellipsen) schreiben in
    wiederverwendete Matrix4/Vector3-Objekte; 0 neue Objekte pro Frame im Hot-Pfad.

## Offene Punkte (ehrlich)

- **Device-Probe (K5) offen:** ohne Lane-APK mit 3D-Entry und bei Spieler-Sperre nicht
  messbar. Bedarf: Build-Pfad für `src/render3d/index.html` auf dem Gerät (zweiter Vite-Input
  in `vite.config.ts` — Datei liegt NICHT im Claim dieser Lane) + freies Geräte-Fenster.
- Mock-Sprites sind bewusst grob (3 Typen, 1 Seite + Spiegel); 8-Direction-Sheets und
  Normal-Maps kommen aus der Asset-Schmiede (M11-assets).
- Höhen beeinflussen keine Logik (Kulisse); blockierte Zellen/Wasser sind nicht Teil des
  Spikes (M11-world).
- Licht-Stimmung ist Spike-Niveau; Feintoning (Mond-Farbe, Nebeldichte, Boden-Palette) ist
  M11-world (env-artist).
- GPU-ms/Texatspeicher (§10) auf dem Host nicht getrennt messbar; Tablet-Messung steht aus.
- Billboard-Shader sampelt die sRGB-Atlas-Textur ohne Decode und der Composite re-encodiert
  (Doppel-Gamma auf Gegnern, visuell abgenommen); saubere Lösung mit den Billboard-Shadern
  der Anbindungs-Karte (Reviewer-Nit).
- Frame-Pfad allokiert pro Terrain-Update 9 Template-Keys + ein Set — für den Spike okay,
  in der Anbindungs-Karte auf Integer-Keys umstellen (Reviewer-Nit).
