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

---

## K2 (#24461) — Anker einfrieren: front 1,45/3,8 → **0,5/2,6**

Aus dem K1-Sweep (Rang: worst Kopf-Overlap → Körper-Overlap → Clearance → im
Bild; alle 10 Varianten erreichen 0 px + voll im Bild) als Bester eingefroren:

| Anker (front/side) | Clearance unter Banner (bone_lord worst t0+t05) | im Bild |
|---|---|---|
| 1,45 / 3,8 (Ist) | 24 px | ja |
| 1,2 / 3,2 | 30 px | ja |
| 0,9 / 3,2 | 37 px | ja |
| **0,5 / 2,6 (neu)** | **47 px** | ja |

- `BOSS_SPAWN_ANCHOR_FRONT_M = 0.5`, `BOSS_SPAWN_ANCHOR_SIDE_M = 2.6`
  (`src/render3d/bosses.ts`, Begründung im Kommentar). An der dist-25-Kamera
  trägt die Vertikal-Clearance allein — der laterale Versatz (3,8 m) ist für
  die Banner-Freiheit nicht mehr nötig; 2,6 m hält den Bosskörper neben dem
  Spieler.
- **Nachher (Phase active, je Boss 3 Läufe, bitgleich):** 0 px Kopf-Overlap
  mit Banner-Union/HP-Leiste/Top-Zone, Clearance bone_lord t05 **47 px**
  (vorher 24), pale_shepherd **54 px** (vorher 32), moor_queen **81 px**
  (vorher 59); alle Momente voll im Bild. Beleg
  `~/games/.evidence/m11-render3d-boss-spawn-komposition/boss-spawn-komp-nach.json`,
  Shots `shots/abnahme/m11-boss-spawn-komp-nach-*.png`.
- Sim unangetastet: `src/logic/bosses.ts` (bossSpawnTimes), `simSource.ts`,
  `WORLD_HEIGHT_M`, `CAM_SETUP.game` (dist 25) — kein Commit berührt sie.

## K3 (#24462) — Pins: tests/render3d-boss-spawn-komp.test.ts (9 Tests, grün)

- Anker-Pins `front 0,5 / side 2,6` (Änderung nur mit neuem Sweep + Doku).
- Kamera-Guard: Probe-Konstanten `BOSS_SPAWN_KOMP_GAME_CAM` == `CAM_SETUP.game`
  (main.ts in node side-effect-frei importierbar), dist 25 explizit gepinnt.
- Kopf-Freiheit je Boss (alle 6 `WORLD_HEIGHT_M`-Höhen, beide Seiten-
  vorzeichen): analytische BBox-Projektion am Anker mit worst-case grow = max
  der Rise-Kurve (Overshoot ~1,06) → 0 px Kopf-Overlap mit der Banner-Union
  (Platte ∪ HP-Leiste aus dem echten hud-ViewModel, Phase active), Kopf
  unterhalb der Banner-Zone, vollständig im Bild; Clearance-Pin bone_lord ≥ 40 px.
- Bestehende Pins NICHT angehoben: tests/render3d-boss-stage.test.ts
  (front < 1,7 ✓ 0,5; headAngle > 12,5° ✓ atan(2,6/9,5) = 15,3°) bleiben
  unverändert grün — der Anker verschiebt sie faktisch nicht.

## K4 (#24463) — Abnahme

- Shots: `shots/abnahme/m11-boss-spawn-komp-{vor,nach}-<boss>-{t0,t05,t15}.png`
  (Knochenfürst + pale_shepherd + moor_queen, Spawn-Moment Phase active).
- Pixel-Zählbeleg: 0 verdeckte Kopf-Pixel (BBox-obere Schranke) je Boss und
  Moment, 3 Läufe je Boss bitgleich (`boss-spawn-komp-nach.json`).
- art-director: **PASS 4/5** ( bone_lord 4/5, pale_shepherd 4/5, moor_queen 4/5;
  „Kopf frei von Platte und Leiste, Spawn-Moment im Feld gut inszeniert").
  AD-Anmerkungen (nicht kriterienrelevant): t0 zeigt nur Partikel — Wunsch
  (a) kurzer Spawn-Flash/Ring für Frame-0-Lesbarkeit (VFX-Karte); (b)
  moor_queen-Sprite braucht 1–2 helle Kontur-Pixel (Asset-Karte, nicht Anker).
  AD-Notiz ehrlich: auch „vor" hatte keinen Overlap mehr — der Anker-Hebel
  war Vorsorge (Clearance 24 → 47 px) und rückt den Boss tiefer ins Feld.

## Gesamtergebnis

| Kennzahl | Vorher (1,45/3,8) | Nachher (0,5/2,6) |
|---|---|---|
| Kopf-Overlap Banner/Leiste/Top-Zone (je Boss × 3 Läufe) | 0 px | **0 px** |
| Clearance unter Banner, bone_lord t05 (worst) | 24 px | **47 px** |
| Clearance pale_shepherd t05 / moor_queen t05 | 32 / 59 px | **54 / 81 px** |
| Voll im Bild (alle Bosse/Momente) | ja | **ja** |
| art-director | — | **PASS 4/5** |

Abnahme erfüllt: 0 verdeckte Boss-Kopf-Pixel (je Boss 3 bitgleiche Läufe),
AD ≥ 4/5, Suite 453 Dateien / 4619 Tests grün, build rc=0, Sim-Zeiten und
Kamera/WORLD_HEIGHT_M unangetastet.

## Offene Punkte / Bedarf

- **main.ts-Verkabelung (fremd):** `BossBillboardLayer.spawnIntro` ist Default
  **aus** — im echten Spiel (`?r=three`) erscheint der Boss ohne Intro direkt
  auf der Sim-Ringposition (11,9 m, oben aus dem Bild laufend). Die hier
  gepinnte Spawn-Komposition greift, sobald eine Anbindungs-Lane
  `spawnIntro = true` setzt (boss-stage-Lane hatte das der scene-abnahme-Lane
  zugeordnet). Bedarf nicht in requests.md eingetragen (main.ts-Claim
  m11-render3d-hero-gameentry-bind aktiv); bei Gelegenheit Karten-Bedarf melden.
- Probe-Harness-Lehre: `debugSpawnBoss` respawnt geparkte Slots nicht
  (`bossFlags`, simSource.ts:763) — Probe arbeitet mit frischem Page-Load je
  Lauf; `waitForVite` verifiziert den eigenen Export (Port-Kollision mit
  fremden Dev-Servern paralleler Lanes, Port-Range 6600+300).
