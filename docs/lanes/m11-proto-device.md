# Lane m11-proto-device — Gerätemessung Proto-Stufe A/B (Adreno 710 / Redmi Pad Pro)

Stand 2026-11-28, 22:1xZ. Lane-Branch `m11-proto-device`, Worktree `/home/ai/games/lf-lanes/m11-proto-device`.
Auftrag (Dom 21:40Z, px-Faktor 2): Antwort auf die wichtigste Prototyp-Frage — schafft der Adreno 710 beide internen
Auflösungs-/Texeldichte-Stufen? Gemessen wird am GERÄT (device-bridge, API 172.17.0.1:5181 / CDP 9333) der
Proto-Stand von m11-proto-spike:

- **Stufe A:** intern 640×360 @ 32 Texel/m
- **Stufe B:** intern 1280×720 @ 64 Texel/m (px-Faktor 2, verbindlich bis zur nächsten Dom-Entscheidung, Leitfaden §6.1/§10)

Szene je Stufe: Kartenstück + Spieler + 300 Billboard-Gegner; 3D-Gelände-Chunk + ~150 Requisiten mit Schatten,
soweit der Spike-Stand sie hergibt. Diese Lane deckt die Gerätemessung des Prototyps EINMALIG ab; Container-Messungen
des proto-spike sind Vorarbeit. **Keine src/**-Änderung** (Area nur Mess-/Verify-Skripte); Hebel-Bedarf geht über
`.dispatch/requests.md` an Dora.

## Karten

| # | Karte | Ergebnis |
|---|---|---|
| #14943 K1 | Preflight (Lane-APK + Kennzeichen, Spieler-Sperre, CDP) | **BLOCKED auf Bedingung (a)** — kein Build-Pfad für den 3D-Entry auf dem Gerät. Beleg: `~/games/.evidence/m11-proto-device/k1-preflight.json` |
| #14944 K2 | Stufe A am Gerät (10 min) | **nicht angefangen** — strukturell durch K1 blockiert |
| #14945 K3 | Stufe B am Gerät (10 min) | **nicht angefangen** — strukturell durch K1 blockiert |
| #14946 K4 | Auswertung A vs B + FIX-Empfehlungen | Messvergleich entfällt (keine Stufen-Messung); Messprotokoll + Tor-Kriterien + Hebel-Liste für den Neuanstoß dokumentiert (unten) |

## K1 Preflight — Befund (BLOCKED)

Geprüft am 2026-11-28 ~22:0xZ, vollständiger Beleg `~/games/.evidence/m11-proto-device/k1-preflight.json`:

| Bedingung | Ergebnis | Beleg |
|---|---|---|
| (a) Lane-APK des Spike-Stands mit render3d-Entry | **FAIL** | `.apkbuild-lane/` enthält kein m11-*-APK; `vite.config.ts` hat in main (7167b999) **und** Spike-HEAD (745cf11f) keinen zweiten Build-Input (grep „render3d“ = 0 Treffer); `vite build` baut nur die Phaser-Entry (Wurzel-`index.html`) — der Spike-`dist` enthält keinen render3d-Verweis, „WebGLRenderer“ im Bundle stammt aus Phaser-Code |
| (b) Spieler-Sperre | PASS (frei) | `/status`: `dom_playing=false`, `user_idle_s=2520`, Thermal 0, Akku 32,0 °C |
| (c) CDP `/json/list` | PASS | Target „Lanternfall“ (http://127.0.0.1:18517/index.html, 2560×1600) sichtbar |
| (d) GENAU EIN /install-Versuch | **bewusst nicht verbraucht** | Es existiert kein Lane-APK-Kandidat mit render3d-Entry; jeder installierbare Build (Main, lane=…, Spike-HEAD) kann die Messfrage strukturell nicht beantworten. Ein Install wäre genau der verbotene stille Main-APK-Fallback (Muster m10-fps-pacing-fix 17:52Z / Vera-Eskalation 18:5xZ) und würde den Geräte-APK-Stand ohne Messgewinn überschreiben |

Deckungsgleich mit m11-proto-spike K5 (device-probe, 1 Versuch verbraucht, Bedarf 21:5xZ in `requests.md`):
dort derselbe Blocker (a) plus Spieler-Sperre. **Wurzel: der 3D-Renderer ist dev-only** —
`src/render3d/index.html` ist kein Vite-Build-Input, also in keiner APK erreichbar. `?r=three` gehört
ohnehin erst in die Anbindungs-Karte (Leitfaden §3) und existiert nicht.

**Konsequenz:** K2/K3 werden NICHT gegen einen falschen Build gemessen. Lane endet geordnet blocked;
Bedarf unten. Die 1280×720-Frage existiert nur in dieser Lane — sie ist damit **weiterhin offen**.

## Bedarf (erneuert, übernimmt Spike-Bedarf 21:5xZ)

1. **Build-Pfad für den 3D-Entry auf dem Gerät** — eine von zwei Varianten:
   - zweiter Vite-Input `src/render3d/index.html` in `vite.config.ts` (Spike-Stand 745cf11f als Quelle,
     plus px-Faktor-Schalter für Stufe A/B), danach Lane-APK bauen + installieren
     (`/install?lane=…`, Kennzeichen via Telemetrie `__LF_BUILD__` verifizieren); **oder**
   - device-bridge-`/launch` einer für das Gerät erreichbaren Dev-Server-URL mit dem render3d-Entry.
   Beide Varianten sind nicht in meinem Claim (`vite.config.ts`, bridge-/APK-Seite) → Anfrage in
   `.dispatch/requests.md` (Zeile 22:1xZ) an Dora/Vera.
2. **Freies Geräte-Fenster** (`dom_playing=false`, Spieler-Sperre abgelaufen) — aktuell gegeben; nach
   Build-Pfad-Fix Lane EINMAL erneut anstoßen.

## Messprotokoll für den Neuanstoß (K2/K3, unverändert gültig)

Vorbereitet aus diesem Briefing + Android-Praxis (`coding-brain/Wissen/Android-Optimierung-Praxis.md`) —
Fixpunkte, damit der Folgelauf direkt messen kann:

- Reihenfolge **A→B fixiert**, je Stufe ein 10-min-Lauf, dazwischen App-Neustart (`/stop` + `/launch`, kein
  `connectOverCDP`-Reuse über Relaunch hinweg — janky-remeasure-Falle).
- Szene je Stufe: Kartenstück + Spieler + 300 Billboard-Gegner + 3D-Chunk + ~150 Requisiten mit Schatten
  (Spike-Stand 745cf11f: alles vorhanden, Mock-Sprites bewusst grob — für Lastmessung ausreichend).
- Metriken: FPS avg/median, rAF p50/p95/p99 (In-Page-rAF), `dumpsys gfxinfo` janky % als **Diff über das
  Messfenster** (kumulativ vor/nach), JS-/WebGL-Fehlerzähler, Renderer-String (Hartpflicht, `unknown` = FAIL —
  kein SwiftShader), Telemetrie-Build-Kennzeichen `__LF_BUILD__` (= installierter Lane-HEAD), Akkutemperatur
  vor/nach 10 min, Text-Lesbarkeit per Screenshot (`POST /screenshot`, adb screencap 2560×1600 — CDP-Screenshots
  sind auf dem WebView leer).
- Laufsicherung: Run endet bei Minute 30 → Messfenster segmentieren (`skipTo`-Rewind alle ~4 min) oder
  Szene-Guard; WebView kann unter Volllast sterben → Session-Recovery einbauen.
- Belege: je Stufe `shots/m11-proto-device-stage-{a,b}*.json` + Screenshots/Video-Snippets als
  Abnahme-Belege; Rohdaten nach `~/games/.evidence/m11-proto-device/`.
- **Tor je Stufe:** 60 FPS, gfxinfo janky < 5 %, 0 JS-Fehler, Text lesbar ohne Auflösungs-Teiler.
  gfxinfo-janky allein ist nicht unterscheidend (0 % trotz 50 FPS bei 2-Vsync-Pacing, m10-janky-remeasure) —
  FPS avg + rAF-p95 führen.
- Mess-Sperre: `flock games/.lf-perf.lock` (FPS-/Echtzeitmessung).

## K4 Auswertung — Stand

Der Vergleich A vs B (FPS, rAF p95/p99, gfxinfo janky %, JS-Fehler, Text-Lesbarkeit, Akkutemperatur) **entfällt**:
keine Stufe wurde am Gerät gemessen, ein Vergleich gegen Container-/Host-Zahlen (Mesa-iGPU 59,9 FPS median,
19 DC, 19,5k Tris, JS 0,78 ms — `~/games/.evidence/m11-proto-spike/verify-3d.json`) wäre kein Gerätebeleg.

**Empfehlung „Stufe B gerätetauglich ja/nein + Hebel“: kann auf dieser Basis NICHT ausgesprochen werden.**
Zur Einordnung (ausdrücklich KEINE Gerätemessung): Host-Ist liegt für beide Auflösungsstufen im Budget
(§10, 19 DC / 19,5k Tris / 0,78 ms JS), der Engpass auf Adreno 710 ist Füllrate/Overdraw — Stufe B hat
4× die Pixel (1280×720 vs 640×360) bei halber Texeldichte-pro-Pixel-Deckung … die tatsächliche Antwort
liefert erst der Geräte-Lauf nach Bedarf 1.

**FIX-Empfehlungen (Vorab-Hebelliste für Lead/Dora — Hebel, keine Messwerte):**

| # | Datei | Hebel | Erwarteter Gewinn (Hypothese, zu belegen nach Neuanstoß) |
|---|---|---|---|
| 1 | `vite.config.ts` (+ APK-Seite Vera) | zweiter Vite-Input für `src/render3d/index.html` → überhaupt messbar (Blocker) | enabled: alle weiteren Hebel werden erst prüfbar |
| 2 | `src/render3d/post*.ts` (Bloom/DoF im Spike) | Stufe B: Bloom-/DoF-Pässe zuerst abschaltbar machen (`setBloomEnabled` existiert schon) | größter ADD-/Füllraten-Hebel auf Tile-Based GPU |
| 3 | `src/render3d/terrain.ts` / Requisiten | Schattenmap 1024² nur wenn Stufe B; Chunk-/Requisiten-Budget via `renderer.info` je Stufe loggen | DC/Tris-Anteil sichtbar machen |
| 4 | `src/render3d/main.ts` (Low-Res-RT) | px-Faktor als URL-Parameter (A/B-Schalter) statt hartkodiert | A/B-Vergleich in EINEM Build |

Der letzte Punkt ist Voraussetzung für einen sauberen A/B-Vergleich (gleicher Build, zwei Stufen).

## Offene Punkte

- Stufe-A/B-Messung: **offen**, blockiert nur auf Bedarf 1 (Build-Pfad). Nach Fix Lane EINMAL erneut anstoßen
  (kein Polling, kein Warten — Android-Praxis-Regeln).
- Die Ergebnis-Tabelle dieses Laufs ist die Grundlage für m11-sight (Dom-Entscheid, Plan v2 P3) — bis dahin
  ruht die 1280×720-Frage hier.
