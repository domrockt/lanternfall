# Lane m11-assets-boot-404-kette — APK-Boot-Assets: 404s + ASTC-Checksum (P6)

Anlass: Claude-Befund 2026-11-30T15:28Z (APK 20261130-1525-8133bf1):
`/hero-sheets/kael.png` → 404 (Hero-Layer unvollständig), ASTC-Checksum ≠ Runtime-Bake →
RGBA8-Fallback, zwei weitere 404 beim Boot. Dup-Check Argus 17:07Z: kein Job, `public/hero-sheets/`
existiert nicht auf main.

## K1 — Boot-404-Liste + ASTC-Checksum IST (Vorher) — #26646

Methode: `scripts/m11-boot-404-probe.mjs` (neu, Muster `m11-ruinen-gltf404-probe.mjs`) —
dist-Baum roh bedient (`python3 -m http.server -d dist`), Game-Entry
`render3d/index.html?res=host&sim=bind`, nichts interceptet, alle Responses ≥ 400 gezählt,
11 s Nachlauf für den ASTC-Upgrade-Pfad (40 × 250 ms Wartefenster). Kein flock (keine FPS-Messung).

Beleg: `~/games/.evidence/m11-assets-boot-404-kette/boot404-k1-vorher.json`
(Build/Commit-Stand dieser Lane, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
= echte iGPU, nicht SwiftShader, 0 pageerrors).

Befund (IST auf JETZT, ≠ Stichtag APK 1525):

| # | URL | Status | Folge |
|---|-----|--------|-------|
| 1 | `/hero-sheets/kael.png` | 404 | `[main] Hero-Layer unvollständig geladen: kael: … HTTP 404`; heroLoad = `loaded:[mira], failed:[kael]` — Kael-Layer komplett weg |
| 2 | `/render3d/gen/fx-bake.json` | 404 | fx-bake-Asset für den render3d-Entry fehlt im dist-Baum; gen-fx.ts hat pixelidentischen prozeduralen Fallback (nur langsamer, gen-fx.ts Doku) |

**ASTC-Checksum: MATCH, K3 entfällt.** Console: `[sprites] ASTC-Atlas gebunden (4x4):
7078048 B komprimiert statt 28311552 B RGBA8+Mipmaps`; Atlas-Hook `compressed.format = "ASTC"`,
`textureKind = CompressedTexture(ASTC)`, `sheetsReady = true`. Der Re-Bake der Lane
m11-assets-gegner-nachbesserung-w2 (Commit 43510250, gemergt 16:56) hat den Mismatch aus dem
15:25-APK bereits entkräftet — kein RGBA8-Fallback mehr, VRAM-Verhältnis 7,08 MB / 28,31 MB
(≈ 25 %). Kein Re-Bake nötig, keine dritte Bake-Anlauf-Bremse berührt.

Neu gegen den Claude-Befund: von „zwei weiteren 404" ist lokal auf aktuellem main nur EIN
weiterer übrig (`fx-bake.json`) — die übrigen (u. a. Ruinen-GLBs) wurden zwischenzeitlich
behoben (Merge-Lane m11-props-ruinen-gltf-404).

## K2 — Hero-Sheets nach public/hero-sheets/ — #26647

Quelle (SSOT laut src/render3d/hero.ts Dateikopf):
`~/games/.evidence/m11-kael-figures/m11-kael-figures-retouch-albedo.png` (2240², Zelle 280²,
8 Richtungen × 8 Walk-Frames; exakt das Sheet, das auch `scripts/m11-hero-gameentry-probe.mjs`
an der Route serviert). Kopie nach `public/hero-sheets/kael.png`.

**Kein Build-Kopierlisten-Eingriff nötig:** der erste Vite-Pass kopiert `public/` 1:1 nach
`dist/` → `/hero-sheets/kael.png` ist ab dem Build als absolute URL erreichbar (der zweite
render3d-Pass mit `publicDir:false` leert nur `dist/render3d`, fasst `dist/hero-sheets/`
nicht an). Mira lädt bereits über `/v2/figures/mira/…` (kein hero-sheets-Bedarf); weitere
Hero-IDs gibt es nicht (`HERO_IDS = ["kael","mira"]`).

Ergebnis: Probe `boot404-k2-kael.json` — `/hero-sheets/kael.png` 200, heroLoad
`loaded:[kael,mira]`, verbleibende 404: nur noch `fx-bake.json` (fremd, siehe unten).

## K3 — ASTC-Checksum-Fix — ENTFÄLLT (#26648)

K1 belegt Match (siehe oben): kein Mismatch → kein Re-Bake. VRAM nachher (Zahlen aus dem
gebundenen Hook): 7 078 048 B ASTC 4×4 (12 Mip-Level) statt 28 311 552 B RGBA8+Mipmaps.

## FOLGEBEDARF (fremd): `/render3d/gen/fx-bake.json` 404 im dist-Lauf

`public/gen/fx-bake.json` existiert im Repo, wird aber vom zweiten Build-Pass nicht nach
`dist/render3d/gen/` kopiert (dort `publicDir:false`, Muster wie bei den Prop-GLBs in
`copyPropsGlbsToDist`). Hebel wäre eine Kopierzeile in `vite.config.ts`
(`buildRender3dEntry`) — fremder Claim (Build-Konfiguration), laut Lane-Regeln nicht geclaimed,
sonst per requests.md gemeldet: siehe `~/games/.dispatch/requests.md` (2026-11-30,
m11-assets-boot-404-kette). Bis zum Fix läuft gen-fx.ts auf dem pixelidentischen prozeduralen
Fallback (kein Spielfehler, nur Kaltstart-Kosten).

## K4 — Abnahme — #26649

(gesammelt am Ende der Lane)
