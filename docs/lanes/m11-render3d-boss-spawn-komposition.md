# Lane m11-render3d-boss-spawn-komposition — Boss-Spawn-Komposition tiefer/ins Feld (A10-Restpunkt)

**Ziel (Briefing):** art-director-Restpunkt ACCEPTANCE A10: „Boss spawnt am oberen
Rand HINTER seiner HP-Leiste, Banner überdeckt die Mitte" — Spawn-Komposition
tiefer / ins Feld, Spawn-Moment lesbar. Nur Render-/Kompositions-Hebel im
3D-Pfad; KEINE Sim-Spawn-Zeiten (`src/logic/bosses.ts` unangetastet), Kamera-
Distanz unverändert (Urteil m11-render3d-kamera-zielbild), `WORLD_HEIGHT_M`
unverändert (Band-Regel 2.4–3.0 m Erhalt).

Board-Karten: #24460 (K1 Vorher) … #24463 (K4 Abnahme), je 1 Commit
(Präfix `M6-m11-render3d-boss-spawn-komposition:`). Dateien (Disponent):
`src/render3d/bosses.ts`, `scripts/m11-boss-spawn-komp-probe.mjs`,
`tests/render3d-boss-spawn-komp.test.ts`, diese Doku,
`shots/abnahme/m11-boss-spawn-komp-*.png`.

**Messbasis (K1-Probe, `scripts/m11-boss-spawn-komp-probe.mjs`):**
- ECHTE game-Kamera: `main.ts CAM_SETUP.game` nur gelesen — **dist 25** (seit
  m11-render3d-kamera-zielbild), tilt 50°, fov 25, lift 0.6. Die alte
  boss-stage-Probe (`bootBossStageProbe`) hielt noch dist 14 — genau diese
  Verschiebung ist der Kompositions-Bruch des A10-Restpunkts. Neuer Boot
  `bootBossSpawnKompProbe()` in `bosses.ts` (Guard-Test K3 pinnt die Werte
  gegen `CAM_SETUP.game`).
- HUD in Phase **„active"** (beim echten Spawn-Moment ist der 10-s-Announce
  abgelaufen): Platte + HP-Leiste sichtbar; Banner-Union = Platte ∪ Leiste
  (x 202–438, y 30–56 bei 640 logisch), HP-Leiste = `bossBarGeometry` nur
  gelesen (x 202, y 44, 236×12), Top-Zone zusätzlich mit Announce-Countdown-
  Rect (y 30–65).
- Kopf-Rect = **oberes Drittel** der Boss-BBox (BBox-Projektion, Canvas
  640×360). 0 px² geometrische Überlappung ⇒ 0 verdeckte Kopf-Pixel (BBox ist
  obere Schranke).
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  echte iGPU, kein SwiftShader. Belege: `~/games/.evidence/m11-render3d-boss-spawn-komposition/`.

---

## K1 (#24460) — Vorher-Beleg (Anker-Stand 1,45/3,8 aus m11-render3d-boss-stage)

**Serien (Phase „active", je Boss 3 Läufe, frischer Page-Load je Lauf —
deterministisch, alle 3 Läufe bitgleich):**

| Boss | t | Rect (x0,y0–x1,y1) | Kopf-Overlap Banner | Kopf-Overlap Leiste | Clearance unter Banner | im Bild |
|---|---|---|---|---|---|---|
| bone_lord (Forge ~3 m) | t05 (Overshoot) | 133,80–250,156 | **0 px** | 0 px | **24 px** | ja |
| pale_shepherd (Forge) | t05 | 390,88–503,112 | **0 px** | 0 px | 32 px | ja |
| moor_queen (Bridge 1,75) | t05 | 163,115–230,157 | **0 px** | 0 px | 59 px | ja |

- **Befund:** Mit dem aus der boss-stage-Lane eingefrorenen Anker
  (front 1,45 / side 3,8) ist der Kopf an der dist-25-Kamera NICHT mehr
  verdeckt (0 px in Banner/Leiste/Top-Zone) — aber die Komposition hängt mit
  nur **24 px Clearance** (bone_lord t05, Kopf bis y=80, Banner-Boden y=56)
  knapp unter der Banner-Zone und der Boss wirkt am oberen Rand klebend; genau
  die A10-Lesbarkeit „Spawn-Moment im Feld" ist damit grenzwertig. Der alte
  Kompromiss (side 3,8, ~18 px Kantenanschnitt links) existiert an der
  dist-25-Kamera nicht mehr — alles ist vollständig im Bild.
- **Sweep (max. 10 Varianten, festes Limit, bone_lord worst t0+t05):** alle 10
  Varianten erfüllen 0 Kopf-/Körper-Überlappung + vollständig im Bild; kleiner
  `front` = Boss tiefer im Feld = mehr Clearance. Bester: **front 0,5 /
  side 2,6, Clearance 47 px** (Beleg `boss-spawn-komp-sweep.json`).
- **Lehre (Harness):** `debugSpawnBoss` ignoriert den Respawn eines geparkten
  Slots (`bossFlags` bleiben gesetzt, simSource.ts:763) — Serien/Sweep arbeiten
  deshalb mit frischem Page-Load je Lauf (deterministisch, Seed 90210).

Vorher-Shots (r1 je Boss): `shots/abnahme/m11-boss-spawn-komp-vor-*.png`,
Rohdaten `~/games/.evidence/m11-render3d-boss-spawn-komposition/boss-spawn-komp-vor.json`.
