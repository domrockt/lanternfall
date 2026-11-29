# Lane m11-render3d-res-query — Query-Param `?res=native|75|50` (FIX 2, m11-proto-device-r2)

**Datum:** 2026-11-29 · **Branch:** `m11-render3d-res-query` · **Worktree:** `/home/ai/games/lf-lanes/m11-render3d-res-query`
**Karten:** #15892 (K1 Query-Param) · #15893 (K2 Transform entfernt) · #15894 (K3 Beleg) · #15895 (K4 lane-done)

## Auftrag

FIX-Empfehlung 2 der Geräte-Messung m11-proto-device-r2: die Stufen-Schaltung
(nativ 2560×1600 / 0,75 → 1920×1200 / 0,5 → 1280×800) lag nur auf
`__lf3d.setResolution` (CDP-Hook). Sie ist jetzt per Query-Param reproduzierbar,
und der LF_3D_PX-Build-Transform in vite.config.ts (aus m11-render3d-build-entry)
entfällt. Geräte-Remessung nicht nötig: dieselben Puffergrößen wie setResolution.

## K1 — Query-Param in src/render3d/main.ts (Commit 25d83952)

Stufen-Map (dieselben Puffergrößen wie der Stufen-Test über `__lf3d.setResolution`,
siehe docs/lanes/m11-proto-device-r2.md):

| Query-Wert | Stufe (device-r2) | Puffer (lowRes) |
|---|---|---|
| `?res=native` **(Default ohne Param)** | A — native | **2560×1600** |
| `?res=75` | B — 0,75 | **1920×1200** |
| `?res=50` | C — 0,5 | **1280×800** |

- Default ohne Param = native; unbekannter Wert → native + `console.warn`
  (kein stilles Verhalten).
- `resStage` ist im `__lf3d`-Hook exposiert (Beleg-Erhebung ohne Rückschluss).
- Umsetzung über die initialen `LOW_RES_W/H` (Post-Pipeline, Kamera-Texelraster,
  probe-readPixels erben die Stufe automatisch) — kein weiterer Verhaltenswechsel,
  keine Änderung an sprites.ts (separater Job m11-proto-atlas-512).
- Hinweis (unverändert zu device-r2): CSS-Fullscreen macht wie bisher der
  APK-/Mess-Host (`scripts/m11-proto-device.mjs` setzt canvas style separat);
  der Param schaltet nur den Render-Puffer.

## K2 — LF_3D_PX-Transform entfernt (Commit 30b7b74d)

- `lf3dPxPlugin()` (Quelltext-Replace 640×360 → 1280×720 per Build) aus
  vite.config.ts entfernt, Begründung im Kommentar hinterlassen: **ersetzt durch
  Query-Param** — Stufen-Schaltung zur Laufzeit, ohne CDP-Hook reproduzierbar,
  kein Build-Hack mehr (FIX 2, „langfristig ersetzt das den LF_3D_PX-Build-Transform“,
  Vorschlag war schon in m11-render3d-build-entry dokumentiert).
- `npm run build` rc=0, `npm test` rc=0 (264 Dateien / 2818 Tests grün).
- **Phaser-Chunks bytegleich** (Default-Build unverändert), Isolation: Build A =
  vite.config.ts@HEAD (mit Transform), Build B = ohne Transform, sonst identischer
  Stand. Methode wie m11-render3d-build-entry (Stamp-/HashRef-Normierung, da
  `__LF_BUILD__` Commit+Zeit jedes Build einbettet): **14/17 bitgleich**,
  Run/debug/index „gleich nach Stamp/HashRef-Normierung“, 0 abweichend.
  Beleg: `~/games/.evidence/m11-render3d-res-query/k2-phaser-bitgleich.json`
- **dist-Smoke** (statischer Server auf dist/, Chrome, Viewport 1280×800): alle
  3 Query-Werte schalten lowRes korrekt, ohne Param = native, `res=foo` → native
  + Warnung, Phaser-Entry bootet, **0 JS-Fehler**. Renderer-String:
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).
  Beleg: `~/games/.evidence/m11-render3d-res-query/k2-dist-smoke.json`

## K3 — Host-Belege (Renderer-String mitschreiben)

3 Host-Shots je Stufe (Viewport = Puffergröße, CSS 1:1, Label mit Query-Wert,
lowRes und Renderer-String im Bild), Szene: Kartenstück + Spieler + Requisiten:

| Shot | Stufe | Puffer | Renderer-String |
|---|---|---|---|
| `…/m11-render3d-res-query-host-native-2560x1600.png` | native | 2560×1600 | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| `…/m11-render3d-res-query-host-75-1920x1200.png` | 0,75 | 1920×1200 | dito |
| `…/m11-render3d-res-query-host-50-1280x800.png` | 0,5 | 1280×800 | dito |

Pfad: `~/games/.evidence/m11-render3d-res-query/` (Belege liegen außerhalb des
Repos; `shots/*` ist gitignored — Claim `shots/m11-render3d-res-query-*` wurde
nicht genutzt, stattdessen .evidence gemäß Beleg-Regel 28.11.). Werte-JSON:
`…/k3-host-shots.json` (lowRes, resStage, jsMs, 0 JS-Fehler je Stufe).
Sichtprüfung: native sichtbar schärfer als 50 (2×-Upscale), beide Szenen korrekt.

**Keine Geräte-Remessung nötig:** die Query-Werte setzen exakt dieselben Puffer
wie `__lf3d.setResolution` in der device-r2-Messung (2560×1600 / 1920×1200 /
1280×800); die device-r2-Tore (Stufe A/B/C PASS, 0 JS-Fehler) bleiben gültig,
die Belegpflicht aus m11-proto-device-r2 (Reproduzierbarkeit ohne CDP) ist
damit erbracht. Für künftige Geräte-Läufe: APK-URL
`render3d/index.html?res=native|75|50` statt CDP-`setResolution` aufrufen.

## Offene Punkte

- `scripts/verify-3d.mjs` nutzt `setResolution(960, 540)` weiterhin — unberührt
  (anderer Zweck, Qualitätsstufen-Spike), kein Konflikt.
- Langfristig (M11-gate): Default-Stufe (heute native) ggf. konfigurierbar über
  Settings statt Query-Param — gehört in die Anbindungs-/Options-Karten, nicht hier.
