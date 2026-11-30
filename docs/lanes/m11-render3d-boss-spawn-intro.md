# Lane m11-render3d-boss-spawn-intro — spawnIntro-Anbindung an den echten Game-Entry (Versuch 2)

**Ziel (Briefing):** Offener Punkt der Lane m11-render3d-boss-spawn-komposition:
`BossBillboardLayer.spawnIntro` war Default AUS — im echten Spiel (`?r=three`)
erschien der Boss ohne Intro direkt auf der Sim-Ringposition (380 px = 11,875 m,
lief oben aus dem Bild). Die gepinnte Spawn-Komposition (Banner oben unter der
HP-Leiste, Boss im Frame, Anker front 0,5 / side 2,6) wird damit ANGEBUNDEN.

Board-Karten: #25205 (K1 Anbindung), #25206 (K2 Pins), #25207 (K3 Kontaktbogen +
AD-Stichprobe), je 1 Commit (Präfix `M6-m11-render3d-boss-spawn-intro:`).
Dateien (Disponent): `src/render3d/main.ts`, `tests/render3d-boss-spawn-intro.test.ts`,
diese Doku, `shots/abnahme/m11-boss-spawn-intro-*.png`. Neu (uniquely named, kein
fremder Claim): `scripts/m11-boss-spawn-intro-probe.mjs` (Probe-Pattern frozen von
`m11-main-bossmirror-probe.mjs` übernommen).

---

## K1 (#25205) — Anbindung

- `src/render3d/main.ts`: `bossLayer.spawnIntro = true` direkt nach der Layer-
  Konstruktion (kommentiert auf die Herkunfts-Lane). Klassens-Default bleibt
  `false` (Bestandsvertrag tests/render3d-boss-stage/-presenz, beide unverändert
  grün). Sim-getriebene Position via `syncMirror` unverändert — der Boss gleitet
  im bestehenden Korridor 4→2 m vom Anker auf die Sim-Position. Keine neuen
  Kamera-Hebel (CAM_SETUP.game dist 25 unangetastet, Guard-Pin im K2-Test).

## K2 (#25206) — Pins: tests/render3d-boss-spawn-intro.test.ts (15 Tests, grün)

- **main.ts-Verkabelung** (Quell-Pin, Muster render3d-main-attribution):
  `bossLayer.spawnIntro = true;` + Herkunfts-Kommentar; Klassens-Default false.
- **Intro-Trigger je Boss-Spawn 6/6** (echte SimBindSource): Spawn → Anker,
  Rise-Start 0,35, Alpha-Start 0,15, Ring-Abstand > Glide-Start (4 m); kein
  Re-Trigger (Rise steigt monoton).
- **Banner-Position wie boss-spawn-komposition gepinnt**: Banner-Union
  (Platte ∪ HP-Leiste, Phase active) x 202–438, Boden y ≤ 56 bei 640 logisch;
  HP-Leiste = `bossBarGeometry(640)` nur gelesen (x = left 202, w = barW 236) —
  HUD-Pins aus m10-boss-banner-layout NICHT gelockert.
- **Teleport-Frame-Korridor** (coven „Teleport-Wechsel“, BossSystem-Ziel
  105 px = 3,28125 m): Ziel liegt IM Glide-Korridor (2–4 m), w ≈ 0,36 > 0 →
  kein Anker-Stuck; Intro terminiert am Sim-Ziel; Teleport NACH Intro-Ende:
  kein Re-Intro (seen-Set), Teleport-Frame exakt auf Sim-Position.
- Test-Lehre: der Sim-Spieler driftet je Tick — Mirror in Layer-Tests an der
  AKTUELLEN Laterne festhalten, sonst terminiert das Intro nie (w rutscht
  unter 1).

## K3 (#25207) — Kontaktbogen + AD-Stichprobe

- Probe `scripts/m11-boss-spawn-intro-probe.mjs` (frozen Pattern
  main-bossmirror): echtes Entry `?sim=bind&res=host`, frischer Page-Load je
  Boss×Modus (debugSpawnBoss respawnt geparkte Slots nicht — Lehre Komposition),
  Modus „vor“ legt `layer().spawnIntro=false` VOR dem Spawn (Intro-State
  entsteht beim ersten Sichten), „nach“ = main.ts-Anbindung. 12/12 Runs PASS,
  0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL
  ES 3.2)` = echte iGPU (kein SwiftShader). Beleg:
  `~/games/.evidence/m11-boss-spawn-intro/probe.json` — Korrektur vs. Vorlage:
  `bosses.ready` ist die Promise selbst (immer truthy), gewartet wird auf
  `bosses.layer() !== null` (1 Probe-Edit, Limit 2 eingehalten).
- Shots: `shots/abnahme/m11-boss-spawn-intro-{vor,nach}-<boss>-t045.png`
  (6/6 Bosse, Spawn-Moment ~0,45 s). Sichtprobe: „vor“ = Boss NICHT im Bild
  (nur Banner + Held) — genau der Briefing-Mangel; „nach“ = Boss im Feld neben
  dem Held unter dem Banner.
- art-director-Stichprobe: siehe Karten-Notiz #25207 (Tor ≥ 4/5).
- `npm run build` rc=0; Suite 4725/4727 grün — **2 Fremd-Failures** (tests/
  render3d-ruinen-props.test.ts Instanz-Matrizen-Jitter 306 vs 313,
  tests/render3d-pilz-tris-budget.test.ts Golden 125 ≥ 128): identisch zur
  Meldung im Team-Kanal (gameplay-dev 10:43Z, Lane m11-worldgen-props-
  placeprops-marge, placeProps-Feldrand-Merge aac89d4f…); Stash-Gegenprobe
  ohne meine Änderungen ebenfalls rot — NICHT meine Karten, Merge-Job zieht
  die Baselines mit.

## Ergebnis

| Kriterium (Briefing) | Ist |
|---|---|
| spawnIntro-Default AN (main.ts), sim-getriebene Position | ✓ (#25205) |
| Pins: Intro-Trigger 6/6, Banner-Komposition, Teleport-Korridor | ✓ 15/15 grün |
| Komposition-Pins nicht gelockert (Komp-/HUD-Tests) | ✓ grün |
| Kontaktbogen 6/6 vor/nach (?r=three, frozen Probe) | ✓ 12/12 Runs, iGPU, 0 Fehler |
| AD-Stichprobe ≥ 4/5 | siehe Karten-Notiz |
| 0 JS-Fehler / iGPU-Pflicht | ✓ / ✓ |

## Offene Punkte

- Fremde Test-Baselines (s. o.) — Bedarf liegt bei m11-worldgen-props-placeprops-marge /
  Merge-Job, nicht in dieser Lane.
- AD-Anmerkungen aus der Komposition-Lane bestehen fort: Spawn-Flash/Ring
  Frame-0 (VFX-Karte), moor_queen-Kontur-Pixel (Asset-Karte) — nicht kriterienrelevant.
