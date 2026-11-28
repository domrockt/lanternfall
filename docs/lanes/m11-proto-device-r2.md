# Lane m11-proto-device-r2 — Gerätemessung Proto-Stufen A/B/C (Adreno 710, Redmi Pad Pro)

Stand 2026-11-28 (Lauf ~22:40–23:40Z). Lane-Branch `m11-proto-device-r2`, Worktree
`/home/ai/games/lf-lanes/m11-proto-device-r2`. Neuanstoß von m11-proto-device (geordnet blocked
22:1xZ), Dom-Stufen-Update 21:45Z „512px Look" — **ERSETZT die Vorgänger-Stufen 640×360@32 /
1280×720@64**.

**Frage des Auftrags:** Schafft der Adreno 710 (Redmi Pad Pro) NATIVE Auflösung (2560×1600) mit
512-px-Schmiede-Atlanten?

## K1 Preflight — PASS

| Bedingung | Ergebnis | Beleg |
|---|---|---|
| (a) Build-Pfad render3d-Entry | **PASS** (Abweichung dokumentiert) | Der Merge von m11-render3d-build-entry war auf main noch PENDING — die lane-done-Branch-Spitze hatte die Lieferung aber fertig (Probe PASS, 0 JS-Fehler). `vite.config.ts` wurde **exakt aus diesem Branch übernommen** (Commit 059bcd9e; Begründung: Datei claim-frei, Lane lieferfähig, nur diese Datei statt Branch-Merge). Lokal: tsc rc=0, Build rc=0, `dist/render3d/index.html` entsteht, dist-Smoke schaltet alle 3 Stufen (Beleg `~/tmp/m11-proto-device-r2/k1-dist-smoke.json`). |
| (b) Spieler-Sperre | PASS | `/status`: `dom_playing=false`, `user_idle_s=1419`, Thermal 0, Akku 38,0 °C |
| (c) CDP `/json/list` | PASS | Page `http://127.0.0.1:18517/render3d/index.html` nach `/launch?path=render3d/index.html&hz=max` |
| (d) GENAU EIN `/install?lane=m11-proto-device-r2` | PASS, verbraucht | rc=200 „Performing Streamed Install / Success" (Beleg `~/tmp/m11-proto-device-r2-install.json`) |
| APK-Identität (kein stiller Main-APK-Fallback) | PASS | Funktionale Kontrolle: render3d-Entry lädt + `__lf3d` vorhanden — main-APK enthält kein `dist/render3d`. Chunk-Hashes `phaser-D8At0iQG`/`sprites-uMWX8Dkt`/`gfx-BuBZ8pVT` **bytegleich** mit lokalem Build des Lane-HEAD 4030024d. Der `__LF_BUILD__`-Stamp liegt nur im lazy debug-Chunk (nicht von index.html referenziert) → Regex dort null, dokumentiert, nicht per `-f` erzwungen. Beleg `~/games/.evidence/m11-proto-device-r2/k1-device-verify.json` |
| Renderer am Gerät | **Adreno (TM) 710** | k1-device-verify.json; SwiftShader-Guard: rendererValid=true |

Stufen werden zur **Laufzeit** über `__lf3d.setResolution(w,h)` geschaltet (Existenz im Spike-Stand
geprüft, dist-Smoke am Host + Buffer-Kontrolle am Gerät) — keine src-Änderung nötig:

- **Stufe A:** Buffer 2560×1600 (native), CSS fullscreen 1280×800 @ dpr 2 = 1:1 Gerätepixel
- **Stufe B:** Buffer 1920×1200 (0,75), uniform gestreckt auf fullscreen
- **Stufe C:** Buffer 1280×800 (0,5), exakt 2× integer Upscale

## K2/K3 Messergebnis — Vergleichstabelle A/B/C

Je Stufe 10-min-Lauf am Gerät (Lane-APK, render3d-Entry, Szene: Kartenstück + Spieler +
300 Billboard-Gegner + 3D-Gelände-Chunk + 150 Requisiten mit Mond-Schatten — Spike-Stand 745cf11f
via m11-proto-spike, vollständig vorhanden), App-Neustart je Stufe (`/launch`, frische CDP-Session).
Belege: `shots/abnahme/m11-proto-device-r2-stage-{a,b,c}.json` (im Repo) + Rohdaten/9 Screenshots in
`~/games/.evidence/m11-proto-device-r2/`. Mess-Sperre `flock /home/ai/games/.lf-perf.lock`.

| Kennzahl | Stufe A (native 2560×1600) | Stufe B (0,75 → 1920×1200) | Stufe C (0,5 → 1280×800) |
|---|---|---|---|
| FPS avg | **119,97** (Panel-Cap 120, hz=max) | **119,98** | **119,99** |
| rAF p50 | 8,3 ms | 8,3 ms | 8,3 ms |
| rAF p95 | 8,4 ms | 8,4 ms | 8,4 ms |
| rAF p99 | 8,4 ms | 8,5 ms | 8,4 ms |
| gfxinfo janky % (Diff über Fenster) | **0 %** (4/146 055) | **0 %** | **0 %** |
| gfxinfo Frame-Time p50/p95 (kumulativ) | 12/14 ms | 7/12 ms | 12/13 ms |
| JS-/WebGL-Fehler | **0** (5× 404 = Probe-Artefakt, s. u.) | **0** (dito) | **0** |
| Draw Calls / Tris / Texturen | 20 / 21 536 / 9 | 20 / 21 536 / 9 | 20 / 21 536 / 9 |
| GPU-Render-Target-Volumen (analytisch: sceneRT + 2× Bloom halbe Höhe + 1024²-Shadow + Atlas <1 MB) | **≈ 29 MB** | ≈ 14 MB | ≈ 7 MB |
| Ladezeit (/launch → `__lf3d`) | 5,3 s | 5,3 s | 5,4 s |
| Text-Lesbarkeit (Abnahme-Shot) | **scharf** (`…stage-a-2560x1600.png`) | scharf (`…stage-b-1920x1200.png`) | lesbar, leicht weich durch 2×-Upscale (`…stage-c-1280x800.png`) |
| Akkutemperatur vor → nach 10 min | 38,0 → 41,0 °C | 41,0 → 41,0 °C | 41,0 → 40,0 °C |
| Thermal-Status (Timeline je 60 s) | 0 (alle) | 0 | 0 |

**404-Klassifikation (wichtig):** In Stufe A/B wurden 5 „Failed to load resource 404" als
Console-Errors mitgezählt — URL-Beleg zeigt: Quelle ist der **Stamp-Probe des Mess-Skripts selbst**
(fetch der Phaser-Assets relativ zur render3d-Page → `/render3d/assets/index-*.js` → 404), nicht die
App. Nach Fix (absolute Pfade): Stufe C **0** Fehler; Reload-Probe in Stufe A: 0 fehlgeschlagene
Requests, 0 pageerror. Tor „0 JS-Fehler" ist für alle Stufen erfüllt.

## Tor-Urteil je Stufe (Tore: 60 FPS, gfxinfo janky < 5 %, 0 JS-Fehler, Text lesbar)

| Stufe | Urteil |
|---|---|
| A native 2560×1600 | **PASS — mit Vorbehalt** (Vorbehalt: Atlas-Realität, unten) |
| B 0,75 | **PASS** |
| C 0,5 | **PASS** |

**Hauptbefund:** Der Adreno 710 ist in **keiner** der drei Stufen GPU-bound — alle Läufe sitzen am
120-Hz-Panel-Cap (rAF p95 8,4 ms = eine 120-Hz-Vsync-Periode, keine Streuung nach oben), janky 0 %,
Thermal 0, Akku ±1 K über 10 min. Native Auflösung (4,4× die Pixel von 1280×720) kostet gegenüber
0,5 kein messbares FPS im Proto.

## Antwort auf die Prototyp-Frage

**Native Auflösung gerätetauglich: JA — für die Proto-Szene, mit zwei klaren Einschränkungen:**

1. **Die „512-px-Atlanten (128 Texel/m)"-Frage ist NICHT gemessen:** Der Spike-Stand hat
   Billboard-Atlas **128×128** (32×32-Sprites), `NearestFilter`, `generateMipmaps=false`
   (`src/render3d/sprites.ts`). Dom-Ziel „Mipmaps + lineares Verkleinern" ist im gemessenen Build
   nicht enthalten (Briefing: Fehlendes belegt dokumentieren, kein Ersatz bauen). Sichtbar im
   Stufe-A-Shot als Nearest-Minification-Rauschen im Terrain. Die Last-Frage (512-px-Atlanten +
   Mipmaps bei nativ) bleibt offen — Erwartung: 512²-Atlas ≈ 1 MB VRAM (+ Mipmaps ~33 %), das ist
   gegen ≈29 MB Target-Volumen unkritisch; das Risiko liegt nicht im Speicher, sondern ggf. im
   Sampler-Verhalten (worst case lineare Filter = minimal mehr Bandbreite).
2. **Die Szene ist der Proto, nicht das Spiel:** Mock-Sim ohne Waffen-FX/Schadenszahlen/Phaser-UI;
   Draw Calls 20 / Tris 21,5 k sind niedrig. Das Tor sagt „Proto-Schwellenwert gerätetauglich", nicht
   „Endspiel-Szene gerätetauglich".

**Empfehlung für die m11-sight-Frage an Dom (Plan v2 P3):** Native Auflösung + 120 Hz ist auf dem
Redmi Pad Pro für den HD-2D-Proto ohne jede Messung-Abstrich erreichbar; Stufen-Schalter
(Render-Skala 0,75/0,5) sollten trotzdem konfigurierbar bleiben (Not-Stufe für spätere
Vollspiel-Szenen), haben aber im Proto keine Messgrundlage als Zwang.

## FIX-Empfehlungen (Folge-Jobs für Lead/Dora — diese Lane implementiert nichts)

| # | Datei | Hebel | Erwarteter Gewinn |
|---|---|---|---|
| 1 | `src/render3d/sprites.ts` | Atlas auf 512² hochziehen (Sprite-Auflösung 128 Texel/m), `minFilter=LinearMipmapLinearFilter` + `generateMipmaps=true`, Nearest nur `magFilter` — Dom-„512px Look" überhaupt messbar machen | Optik: Minification-Rauschen weg; Risiko gering (VRAM +~1 MB). Danach Stufe-A-Remessung (1 Lauf) als Absicherung |
| 2 | `src/render3d/main.ts` | Stufen-Schalter als Query-Param (`?res=native|75|50`) statt nur `__lf3d.setResolution` — Messläufe ohne CDP-Hook reproduzierbar; langfristig ersetzt das den LF_3D_PX-Build-Transform (Vorschlag schon in m11-render3d-build-entry) | Reproduzierbarkeit, kein Build-Transform mehr |
| 3 | `src/render3d/post.ts` | Target-Volumen bei nativ im Blick behalten: sceneRT volles Format (≈16,4 MB) + 2× Bloom (halbe Höhe) — falls spätere Szenen fill-rate-bound werden: DoF-Target auf halbe Höhe (Gewinn ≈ 8 MB + Fill), Bloom bleibt halb | Luft im 512-MB-Budget; kleiner Fill-Gewinn |
| 4 | `scripts/m11-proto-device.mjs` (diese Lane) | Stammt nur aus Probe-Artefakt: Stamp-Verifikation künftig über den Phaser-Debug-Chunk-URL direkt (Name via dist-Replik) statt Asset-Scan | saubere 0-Fehler-Läufe ohne Klassifikationsaufwand |

Keine gefundene Notwendigkeit: Auflösungs-Teiler, FPS-Cap, Thermal-Drossel — nichts davon war im
Proto nötig.

## Abweichungen & offene Punkte

- **vite.config.ts aus lane-done-Branch übernommen** (Merge auf main pending) — Begründung siehe
  Commit 059bcd9e; beim Merge dieser Lane ist die Datei deckungsgleich mit m11-render3d-build-entry.
- `dumpsys meminfo` via Bridge `/shell` verweigert (`{"error":"unknown"}`) → GPU-Textur-MB analytisch
  (Target-Rechnung + renderer.info.memory), JS-Heap-Fallback im Skript. Ein echte PSS-Messung fehlt;
  Budget 512 MB ist mit ≈29 MB analytisch aber weit fern.
- Telemetrie (device-bridge `/latest`) zeigt nur den Phaser-Entry (render3d postet nicht) —
  Kennzahlen kommen aus In-Page-rAF + gfxinfo-Diff + Bridge-Status (Protokoll wie Vorgänger-Lane).
- screenrecord auf dem Gerät liefert 0/39-Byte-Stümpfe (bekannt, Infrastruktur 28.11.) — Belege als
  Screenshots (3 je Stufe).
- Offen: 512-px-Atlas-Messung (FIX-Empfehlung 1) — Bedarf ist als Karte für Dora/Lead geschnitten,
  nicht in dieser Lane.
- Reviewer-Nits (PASS vom 28.11., nicht laufrelevant): Recovery-Pfad hängt keinen `response`-Listener
  an die neue Page (404-Zählung danach still), Stamp-Regex hat 2026 hartkodiert, `nb`-CDP-Verbindung
  nach Recovery wird nicht geschlossen — für künftige Läufe des Skripts korrigieren.
