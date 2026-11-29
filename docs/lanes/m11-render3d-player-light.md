# Lane m11-render3d-player-light — Sichtbare Lichtquelle am Spieler (M11, HD-2D-Proto)

Ziel (art-director-Bedarf 2026-11-29T04:00Z, R1 „muss neu", Nah-Shot game-Kamera): Der Spieler
sitzt im Moor-Nacht-Mood ohne eigene, klar ablesbare Lichtquelle. Hebel laut Disponent:
`src/render3d/lights.ts` + `src/render3d/materials.ts` (seit Merge m11-render3d-lighting-mood
claim-frei). Nacht-Exposure (`post.ts`, gemergt) bleibt unangetastet.

**Dateien (Disponent):** `src/render3d/lights.ts`, `src/render3d/materials.ts`,
`scripts/m11-render3d-playerlight-probe.mjs`, `tests/render3d-player-light.test.ts`, diese Doku,
`shots/m11-render3d-player-light-*`, `.lane-done`.

## Methode (Probe-Skript, K1)

`scripts/m11-render3d-playerlight-probe.mjs` (Muster `m11-render3d-night-probe.mjs` — gelesen,
nicht geändert): `?res=host&sim=bind` (echte Sim-Kette, Seed 90210, Nacht-Exposure-Stand),
640×360 Viewport 1:1 → Screenshot = Bufferpixel, Spieler am Anker eingefroren
(`sight.setPose(anchor)`), 90 Frames settle. Kameras: game (nah, Spiel-Kamera), closeup (nah),
overview (fern). Metrik je Shot:

- `lumaMeanNah` / `lumaMeanFern`: Luminanz im Disk um den Spieler (Screen-Mitte, Radius
  0,22·h — Spiel-/Referenz-Kamera zielt auf den Spieler) vs. äußerer Ring (≥ 0,55·h),
- `lumaKontrastNahFern` = Differenz,
- `warmRBNah` / `warmRBFern` / `warmFleckNah` = mean(R−B) — die Laterne ist warm (PAL[21]);
  ohne sichtbare Quelle ist (R−B) nahe ≈ fern,
- Near-White-% (M10-Tor ≤ 4,16 %, min(R,G,B) ≥ 200).

Aufruf OHNE Mess-Sperre (Screenshot-/Statistiklauf, kein FPS-Beleg):
`node scripts/m11-render3d-playerlight-probe.mjs --label before|after`

Belege (außerhalb des Repos, Dom 27.11.): `~/games/.evidence/m11-render3d-player-light/`
(`playerlight-before.json`, `playerlight-before-{game,nah,fern}.png`).
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echte iGPU,
kein SwiftShader.

## K1 Vorher (Baseline, verbindlich)

| Metrik | game (nah) | fern (overview) | nah (closeup) |
|---|---|---|---|
| lumaMeanNah | 99,99 | 36,07 | 99,78 |
| lumaMeanFern | 69,99 | 48,92 | 76,57 |
| warmRBNah (R−B) | 23,54 | −28,18 | 24,26 |
| warmRBFern (R−B) | 4,11 | −26,98 | 12,25 |
| warmFleckNah | 19,43 | −1,20 | 12,01 |
| Near-White worst | 0,07 % | 0,07 % | 0,07 % |

Sichtprüfung (2× nearest vergrößert, `~/tmp/m11-render3d-player-light/playerlight-before-*-2x.png`):

- **game (nah):** flaches grünes Moor, NOCH KEINE ablesbare Lichtquelle am Spieler — kein
  warmer Lichtpool, kein Leuchtkern, der Held (Billboard, Lane m11-render3d-hero-billboard
  läuft) nicht sichtbar. Die Mitte ist kaum heller als das Umfeld (lumaKontrastNahFern 30
  stammt überwiegend aus Terrain-Patches/Nebel, nicht aus einer Quelle).
- **fern (overview):** schwach grünlicher Fleck unten (Lantern-Term des Terrain-Shaders),
  entsättigt, nicht als Laterne lesbar; keine warme Farbe (warmRBNah −28 — kalt).
- **Befund:** Der bestehende `LightsRig.lantern` (PointLight PAL[21], Intensität 2,8,
  Distance 14) wird zwar auf die Spielerposition gesetzt, ist aber im Nacht-Exposure-Stand
  (NIGHT_EXPOSURE 0,85) am Boden/Werk nicht als Quelle ablesbar. R1 „muss neu" bestätigt.

## K2 Lichtquelle am Spieler (lights.ts)

Anschluss-Punkt Heldenposition: Der Held kommt mit der Lane m11-render3d-hero-billboard
(`src/render3d/hero.ts` — durch die laufende Lane belegt, NICHT editiert). Bis deren Export
existiert, konsumiert `LightsRig.update(px, pz, t)` die Position über den BESTEHENDEN Pfad
(`sim.playerX/Z` in `src/render3d/main.ts` → `lights.update(...)`); `src/render3d/main.ts`
ruft `lights.update(sim.playerX, sim.playerZ, tSec)` — der Anschluss an eine künftige
`hero.ts`-Position ist genau diese eine Stelle (Dokumentation, kein Code-Änderungsbedarf in
main.ts: die Laterne folgt bereits dem Helden-World-Pos über die bestehende API).

(Stand K2 — wird bei Umsetzung aktualisiert.)

## K3 Material-Reaktion (materials.ts)

(Stand: offen.)

## K4 Nachher + Urteil

(Stand: offen.)
