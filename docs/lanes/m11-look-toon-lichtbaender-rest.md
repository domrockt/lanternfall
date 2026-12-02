# Lane m11-look-toon-lichtbaender-rest (Fortsetzung: AD 3,5/5 → Tor 4)

**Anlass:** Die Lane `m11-look-toon-lichtbaender` endete am 01.12. 23:16 ohne `.lane-done`
(Karte #34000 blocked, Branch `d62ecc3a3` ungemergt). AD-Urteil war **3,5/5** (Tor ≥ 4).
Dokumentierter Resthebel: `post.ts` (Bandkanten + Pool-Farbe) + `player-view-check`.
Diese Lane holt die Arbeit nach main und setzt GENAU diesen Resthebel um.

**Vorgänger-Doku (Volltext, Branch-Stand):** `docs/lanes/m11-look-toon-lichtbaender.md`
(K0-Messung, K1 Band-Licht, K2 Mond-Bänder, AD-Runden, Belege). Diese Doku führt nur die
Fortsetzung; Zahlen des Vorgängers werden hier NICHT abgeschrieben, sondern neu gemessen.

**Argus-Nachtrag 01:59Z:** Die Voraussetzung `merge-m11-look-konturen-atmosphaere` entsteht nie
(Lane 01:45:20 bewusst ohne `.lane-done` beendet, Branch `ab9b660f0` ungemergt). Start daher auf
main (`61d6fd67b`), `post.ts` ist frei. Basis (Bloom-/DoF-Kantenbreite, Pool-Farbe) wird im selben
Lauf neu gemessen; Konturen-Belege nur als Vorbild gelesen (kein Rebase/Cherry-Pick).

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 2
(`~/games/.lookdev/lookdev.js` → `LIGHT_GLSL`/`band3`). Zielbild: `~/games/.lookdev/shots/lookdev-stage2.png`.

**Claims:** `src/render3d/lights.ts`, `src/render3d/materials.ts`, `src/render3d/post.ts`,
`tests/m11-look-toon-lichtbaender.test.ts`, `scripts/m11-look-toon-probe.mjs`, diese Doku,
`shots/abnahme/m11-look-toon-*`.

**Belege:** `~/games/.evidence/m11-look-toon-lichtbaender-rest/` (nicht in git).

---

## K0 — Rebase auf main (#35044)

- Basis: `d62ecc3a3` (Tip der Vorgänger-Lane), rebased auf main `61d6fd67b` (nach
  `merge-m11-look-paletten-lut`, `2b19e2800`). Konflikt nur in `.opencode/board.json`
  → main-Stand behalten (Board führt diese Lane).
- Diff gegen main danach: genau die 6 Lane-Dateien des Vorgängers
  (`lights.ts +133`, `materials.ts +123`, Test +180, Probe +174, Doku +188, Vergleichs-PNG);
  keine Fremddatei, keine AGENTS.md/common.md-Änderung.
- Gates: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
  `npx vitest run tests/m11-look-toon-lichtbaender.test.ts` 16/16 grün.
- Board: Karten dieser Lane #35044–#35047 (der Board-Rewriter hat den reservierten Block
  #35110–#35129 nicht übernommen; IDs sind fortlaufend und eindeutig, Präfix
  `m11-look-toon-lichtbaender-rest`).

Status: K0 erledigt.

---

## K1 — Resthebel aus post.ts (#35111)

**Auftrag (aus der Vorgänger-Doku, AD-R2):** (a) Bandkanten härter — die 20–40 px
Weichheit kommt nicht aus dem Band-Shader (der quantisiert hart), sondern aus Bloom/DoF;
(b) Pool-Farbe liest „Feuer" statt „Laterne". DoF ist im Fokus-Band um die Bildmitte
exakt 0 (Pool liegt dort) → der Weichzeichner ist der **Bloom** (Bright-Pass 1/4 Auflösung
+ 2×5-Tap-Blur ≈ 13–26 px @1280).

**Umsetzung (nur `post.ts`, bestehende Maske wiederverwendet):**
1. `BAND_EDGE_R = 187/720` (5,4 m ≡ `TOON_POOL_RADIUS_M`, deckungsgleich mit dem Laternen-Pool),
   `BAND_EDGE_KEEP = 0.20`: zweite Maske auf `bloomAdd` im Laternen-Radius. Szene/DoF/Grade/LUT
   unberührt; `?bloommask=0` schaltet sie mit der alten Pool-Maske ab → A/B im selben Build.
   Runde 1 stand auf 0,45 (nur Glanzrand weg, Kanten blieben weich) → Runde 2: 0,20.
2. `POOL_CHROMA_DESAT = 0.27`: im Laternen-Radius werden WARM-Pixel (r>b) luma-erhaltend
   entsättigt; 0,27 = (77−56)/77 aus der Messung gegen das Zielbild. Die Laternenfarbe selbst
   (2,5/1,55/0,55, Test-Pin) und der Welt-Tint (`worldfield.ts`, fremder Claim) bleiben unangetastet.
- Test-Pin: 5 neue Tests (Maske monoton/0 außen/aus=0, Term nur auf bloomAdd, ein main,
  KEEP-Korridor, Chroma-Mix) → **21/21** in `tests/m11-look-toon-lichtbaender.test.ts`.

**Messung (1280x720, Spiel-Kamera, Mesa Intel RPL-S, 0 JS-Fehler, Draw-Calls 38/37/38):**

| Metrik | Vorher p0/p1/p2 | Nachher p0/p1/p2 | A/B `?bloommask=0` p0 | Zielbild Stufe 2 |
|---|---|---|---|---|
| warm_pct | 11,9 / 9,2 / 10,1 | **10,8 / 8,4 / 8,3** | 11,6 | 3,3 |
| luma_mean | 36,2 / 34,9 / 36,1 | 36,2 / 34,9 / 36,2 | 36,1 | 33,6 |
| focal_ratio | 1,34 / 1,32 / 1,25 | 1,34 / 1,32 / 1,24 | 1,31 | 1,38 |
| value_steps | 6 / 6 / 6 | 6 / 6 / 6 | 6 | 3 |
| edge_pct | 10,3 / 9,9 / 9,5 | 10,3 / 9,9 / 9,5 | 10,4 | 2,8 |
| **Pool-Sättigung** (radial, warme Pixel r<260 px) | 79,1 / 68,6 / 79,0 | **66,2 / 59,7 / 67,1** | 78,8 | 56,4 |
| Pool-Hue ° | 24,9 / 32,5 / 23,8 | 24,0 / 30,3 / 23,2 | 25,5 | 21,5 |
| Draw-Calls/Frame | 38 / 37 / 38 | 38 / 37 / 38 (+0) | 38 | – |

**Ehrlich zur Kantenbreite:** die radiale 10–90-%-Breite (Median über 36 Winkel) streut
pose-zu-pose 6–20 px, weil Props/Gegner/Gras einzelne Winkelstrahlen kreuzen (auch der
Albedo-Lauf ohne Lichtterm zeigt „breite Kanten") — die Zahl ist **kein Gate**, nur Indikator.
Entscheidend ist der 2x-A/B-Crop derselben Pose (`?bloommask=0` vs. Default): der Bloom-Schleier
über dem Pool ist sichtbar zurückgenommen, die Stufenkanten liegen frei. AD entscheidet (K3).

**Gates gehalten:** warm_pct 8,3–10,8 (Korridor 4–12) · Draw-Calls +0 · 0 JS-Fehler ·
Renderer Mesa Intel RPL-S (gültig) · 640x360 ebenfalls 0 Fehler, warm 10,7/8,4/8,5.

Belege: `~/games/.evidence/m11-look-toon-lichtbaender-rest/looktone-rest-{vorher,r1,r2,r2-640}.json`
+ PNGs, A/B-Crop `r2-ab-2x.png` (dort), Kontaktbogen `shots/abnahme/m11-look-toon-lichtbaender-rest-vergleich.png`.

---

## K2 — Vorher/Nachher-Belege 1280 + 640 (#35112)

**Shots (Spielerperspektive, `src/render3d/index.html?mock=1`, Spiel-Kamera, Seed fest):**
- 1280x720: 3 Posen je Stand (`vorher`, `r1`, `r2`) + A/B `?bloommask=0` (`maskoff`) + `?post=0` + `?dbg=albedo`.
- 640x360: 3 Posen `r2-640` (logische Ziel-Auflösung des Tablets).
- 0 JS-Fehler in allen Läufen, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` (gültig).
- Draw-Calls/Frame (60-Frame-Mittel): 37–38 in allen Ständen → **+0**.

**640x360 (Nachher):** warm_pct 10,7 / 8,4 / 8,5 · luma_mean 36,8 / 35,6 / 36,8 ·
focal_ratio 1,29 / 1,25 / 1,20 · value_steps 6 · edge_pct 10,4 / 10,1 / 9,7 ·
palette_pct 1,8 (LUT im Default aus, Karte #34916) · 0 JS-Fehler · Calls 38.

**Kontaktbogen (Abnahme-Bild in git):** `shots/abnahme/m11-look-toon-lichtbaender-rest-vergleich.png`
Zeile 1: VORHER | NACHHER | Zielbild Stufe 2 (je 1280x720 → 640x360, Nearest);
Zeile 2: dieselben drei als 1,5x-Crop auf den Pool.

**Belege (JSON/PNG, ausserhalb von git):** `~/games/.evidence/m11-look-toon-lichtbaender-rest/`
`looktone-rest-{vorher,r1,r2,r2-640}.json`, `looktoon-rest-*.png`, `r2-ab-2x.png`.

**player-view-check (ehrlich):** gemessen ist der echte v2-Renderpfad
(`src/render3d/index.html`, Spiel-Kamera) — genau die Sicht, die nach dem M11-gate der
Default ist. Der APK-Default bleibt bis M11-gate der Phaser-v1-Pfad (v2 hinter `?r=three`);
ein APK-Beleg würde den Default umstellen (fremde Entscheidung), siehe Vorgänger-Doku K3.
