# Lane m11-proto-atlas-512 — Atlas-/Sampler-Infrastruktur 512² (Dom „512px Look“)

Stand 2026-11-29. Lane-Branch `m11-proto-atlas-512`, Worktree
`/home/ai/games/lf-lanes/m11-proto-atlas-512`. Auftrag: FIX-Empfehlung 1 aus
`docs/lanes/m11-proto-device-r2.md` — Billboard-Atlas des HD-2D-Protos von
128×128 (32×32-Sprites, Nearest, keine Mipmaps) auf **512²-Atlas mit
128²-Zellen (128 Texel/m), trilineare Mipmaps beim Verkleinern, magFilter
weiterhin Nearest** umstellen (Dom-Entscheidung 21:45Z „512px Look“).
`main.ts`/`post.ts` gehören explizit NICHT in diese Lane.

**Hinweis:** `~/lf-runs/lanes/common.md` existiert nicht (auch nicht unter
anderem Pfad auffindbar) — die Parallel-Lane-Regeln wurden aus dem Lane-Briefing
übernommen.

## K1 — Umstellung `src/render3d/sprites.ts` (Commit 1047cd37, #15832)

- `CELL = 128` (128 Texel/m), `ATLAS_ROWS = 4` (3 Typen + 1 Reserve-Reihe →
  Atlas exakt 512², POT, mipmap-freundlich). `ATLAS_COLS = 4` unverändert.
- Gezeichnet wird weiterhin in 32²-Quellzellen (identischer Placeholder-Inhalt)
  und nearest ×4 in die 128²-Zellen geblittet — echte 512-px-Sprite-Inhalte
  kommen später aus der Asset-Schmiede (`m11-assets-*`, px:512). Diese Lane
  liefert nur die Atlas-/Sampler-Infrastruktur.
- `minFilter = LinearMipmapLinearFilter` (trilinear), `generateMipmaps = true`,
  `magFilter = NearestFilter` (Vergrößerung bleibt pixelig).
- Shader-UVs in `billboards.ts` teilen über die Import-Konstanten
  (`ATLAS_COLS`/`ATLAS_ROWS`) — **keine Änderung** in fremden Dateien nötig;
  Weltgrößen der Billboards hängen an `TYPE_HEIGHT`, nicht an `CELL`
  (Sprite-Auflösung ändert die Texeldichte, nicht die Meter).
- Kein Umbau anderer Render-Teile; `tsc --noEmit` rc=0.
- Fix-Notiz: 1. Blit-Version hatte `floor(x/UPSCALE)` (Schrumpfen → Gegner
  unsichtbar, nur Schatten sichtbar) — im Nachher-Lauf 1 belegt und korrigiert
  (`x * UPSCALE`). Beleg des Fehlbilds: `~/games/.evidence/m11-proto-atlas-512/`
  (after-Run vor Fix wurde überschrieben; Fehlerbild im 1. after-Lauf der
  Session-Historie).

## K2 — Build + dist-Smoke (Commit 4d4670fb, #15833)

`npm run build` rc=0, `dist/render3d/index.html` + Assets entstehen.
dist-Smoke (Probe aus `~/tmp/m11-proto-atlas-512/hostshot.mjs`, **kein**
`scripts/**`-Edit): lädt `dist/render3d/index.html` per HTTP, schaltet alle 3
Stufen über `__lf3d.setResolution` (A 2560×1600 native / B 1920×1200 / C
1280×800), zählt rAF-Frames und JS-Fehler:

| Stufe | Buffer | FPS (Host, 3 s) |
|---|---|---|
| A | 2560×1600 | 60,7 |
| B | 1920×1200 | 60,7 |
| C | 1280×800 | 60,7 |

JS-/Console-Fehler: **0** in allen Stufen. WebGL-Renderer-String:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echte iGPU,
kein SwiftShader (Guard grün). Beleg:
`~/games/.evidence/m11-proto-atlas-512/after-512-mipmaps.json`.

## K3 — Vorher/Nachher-Belege (Host, iGPU) (#15834)

Belege: `~/games/.evidence/m11-proto-atlas-512/` —
`before-128-nearest-{json,stage-a.png}` (Pre-Fix-Build, Commit-Parent von
1047cd37) vs. `after-512-mipmaps-{json,stage-a.png}`, je Crop 2× nearest
(`crop-*.png`). Metrik: mean |Laplacian| (Hochfrequenz-Energie, In-Page-2D-
Canvas auf dem Stufe-A-Screenshot, Schrittweite 2):

| Metrik | Vorher 128²/Nearest | Nachher 512²/Mipmaps |
|---|---|---|
| mean\|Lap\| full | 2,339 | 2,340 |
| mean\|Lap\| ferne Bildhälfte | 2,607 | 2,654 |
| mean\|Lap\| nahe Bildhälfte | 2,065 | 2,014 |
| Renderer | Mesa Intel(R) Graphics (RPL-S) | dito |
| JS-Fehler | 0 | 0 |

**Ehrlicher Hauptbefund — die Erwartung aus dem Briefing hält der Messung
nicht stand:** Das Nearest-Minification-Rauschen im **Terrain** ist nach der
Atlas-Umstellung **messbar unverändert** (Metrik full ±0,001). Ursache: das
Terrain sampelt seine eigene Textur (`src/render3d/terrain.ts`, Z. 99:
`minFilter = NearestMipmapLinearFilter` — Nearest INNERHALB der Mip-Stufe) und
nicht den Gegner-Atlas. Der Atlas-Hebel wirkt nur auf die Billboards; dort sind
die Kanten im Nachher etwas sauberer (trilinear statt Nearest-Dropout, s.
Crops), im Placeholder-Inhalt (32² ×4) aber begrenzt sichtbar.

**Bedarf gemeldet** (`/home/ai/games/.dispatch/requests.md`, 2026-11-29):
`terrain.ts`-Sampler auf `LinearMipmapLinearFilter` (trilinear, von Dom
„lineares Verkleinern erlaubt“ gedeckt) — 1-Zeilen-Hebel außerhalb meines
Claims, für `m11-render3d-res-query` bzw. Folgelane.

art-director-Vergleich beider Shots (Abnahme 2026-11-29, Maßstab „kommerziell
auslieferbar“): **PASS** — Vorher **Note 3** → Nachher **Note 4** (Schwelle ≥ 4
erreicht). Belege: Treppenstufen an rotierten Kanten deutlich reduziert,
trilineares Minification ohne Zerbröseln/Mip-Popping, `magFilter Nearest` hält
den Pixel-Look beim Vergrößern, kein Atlas-Zell-Bleeding; Draw-Calls/Tris
identisch (HUD: `calls 18 tris 17448`, `sim 500 enemies` in BEIDEN Shots —
sauber vergleichbar). Nachbesser-Hinweis (eigene Karte, nicht diese Lane): beim
ersten echten 128²-Asset-Lieferstopp (`m11-assets-*`) verifizieren, dass
Trilinear 1-px-Outlines bei Spielzoom-Distanz nicht zu weich zeichnet (ggf.
mipBias/LOD-Clamp). Out-of-Scope bestätigt: Terrain-Rauschen in beiden Shots
identisch.

## K4 — Absicherungs-Remessung Stufe A am Gerät (#15835) — **BLOCKED**

`/status` (Bridge 172.17.0.1:5181) vor Messbeginn: **`dom_playing=true`**
(Spieler-Sperre aktiv, `user_idle_s=169`, Thermal 0, Akku 33,0 °C). Gemäß
Briefing: geordnet blocked, kein Warten/Looping, kein Retry. Kein
`/install?lane=m11-proto-atlas-512` verbraucht, kein Messlauf gestartet.
Vorgehen bei Freigabe: Mess-Skript `scripts/m11-proto-device.mjs` als Kopie
unter `~/games/.evidence/m11-proto-atlas-512/` fahren (EVIDENCE/lane-Konstanten
auf diese Lane umgeschrieben, `scripts/**` bleibt unverändert), Stufe A, 10 min,
unter `flock /home/ai/games/.lf-perf.lock`, GFX-Diff wie m11-proto-device-r2.

## Abweichungen & offene Punkte

- K4 blockiert an der Spieler-Sperre (siehe oben) — Remessung offen.
- Terrain-Minification-Rauschen: Hebel liegt in `terrain.ts` (fremd), Bedarf
  gemeldet; die Erwartung „Rauschen per Atlas-Fix weg“ war physikalisch falsch
  angesetzt (Atlas wird nur von den Billboards gesampelt).
- Mip-Verhalten (Reviewer-Nit präzisiert): ab Mip-Stufe ~2 beginnt der
  Alpha-Test, den nur die oberen 32 px der 128er-Zelle füllenden Placeholder-
  Inhalt auszudünnen (Inhaltsgröße = Mip-2-Zellgröße); echtes Zell-zu-Zell-
  Bleed setzt erst später ein. Für den Mock unkritisch; echte 512-px-Sheets
  (m11-assets-*) sollten Gutter-Padding bekommen.
- Reviewer (PASS, 2026-11-29): 2818 Tests grün, Scope sauber, Doku-Zahlen mit
  Belegen deckungsgleich. Sollte-Punkte als Follow-up: (1) Blit-Logik
  (sprites.ts) hat keinen Unit-Test — Folgekarte angelegt; (2) K1-Fehlbild-
  Beleg (1. Nachher-Lauf vor Blit-Fix) wurde überschrieben und ist nicht mehr
  vorlegbar — der Fix ist im finalen Nachher-Lauf sichtbar verifiziert. Nit:
  `billboards.ts:18`-Kommentar („32 Texel/m“) ist überholt, gehört in eine
  billboards.ts-Lane.
- `~/lf-runs/lanes/common.md` fehlt (siehe oben).
