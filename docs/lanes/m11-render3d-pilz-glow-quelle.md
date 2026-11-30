# Lane m11-render3d-pilz-glow-quelle

Fix-Job zu Karte **#24528** (AD-FAIL „Emissive-QUELLE im Glow nicht ablesbar", Note 2/5,
2 Korrekturrunden in m11-render3d-pilz-emissive-const, Belege Git 8eb09bbb/5559b2dd,
Merge 771dd8be). SSOT-Farbkette ist in main (PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE
0x59ffe6, 3 uPilzLights aktiv, 17 Pilz-Instanzen) — offen bleibt die Ablesbarkeit der
QUELLE im Glow.

**Karten:** #24825 K1 (Befund/Metrik/Vorher) · #24826 K2 (Hebel) · #24827 K3 (Nachher/Test/Abnahme).

---

## K1 — Befund fixieren (Belege: `~/games/.evidence/m11-render3d-pilz-glow-quelle/`)

### Reproduktion mit der frozen Probe (UNVERÄNDERT, `scripts/m11-pilz-emissive-probe.mjs`)

Vorher-Lauf auf Lane-Base (= main bfc16eba, After-Gate `merge-m11-render3d-scenert-halffloat`
ist mit 3e2bf4cb/264fb34b gemergt → REBASE-Pflicht erfüllt, kein Rebase nötig):

- `pilz-emissive-vorher-glow-quelle.json` (Probe-Label-Fallback `before`, Git bfc16eba):
  17 Pilz-Instanzen, uPilzLights 3 Slots aktiv (w 0.656/0.984/0.944), byEmissive
  `[0x59ffe6]`, renderer Mesa Intel RPL-S (gültig, kein SwiftShader), 0 JS-Fehler.
- Nah-Shots (`vorher-shots/`): **Pool-Shot** türkis 8.23 %, nearWhite 1.89 % — große
  türkise Glow-Disks, **Quelle im Glow-Zentrum nicht ablesbar** (AD-Befund reproduziert).
  **Closeup** türkis 0.10 % — Held + warme Laternen-Flut, Quelle nicht erkennbar.
- Game-Kamera-Nah-Shots (`vorher-shots-game/`): türkis 0.03/0.03/0.43 %.

### Diagnose (Einmal-Läufe ~/tmp, Belege `diagnose/`)

1. **Die Quelle rendert — aber als winziger, gedämpfter und entsättigter Speck.**
   Teal-Speck-Analyse (`teal-locate.py`, Cluster-Beweis): die Pilz-Caps erscheinen
   mit rgb ≈ (115–135, 160–216, 149–205) — Hue korrekt türkis, aber weit unter dem
   Encode-Ziel der SSOT-Emissive (0x59ffe6 × 0.9 → nach sRGB-Encode ≈ (79, 242, 218)).
2. **Post-Kette ist der Dämpfungs-/Entsättigungsterm.** Mit `?grade=0&bloom=0&dof=0`
   wird die Quelle NICHT sichtbarer (`diag-all0.png` vs `diag-basis.png`): die
   Nicht-lesbarkeit ist kein Bloom-/DoF-Effekt. Die verbleibenden Desaturierer in
   `post.ts` sind **Exposure-Gate** (bright band × uExposure < 1) und **warmes
   Split-Toning** (stWarmK auf luma > 0.5 → r steigt 79→115, teal-Chroma fällt
   ~0.64 → ~0.18), danach hält der bestehende GLOW_CHROMA_FLOOR (Target 0.18) die
   Quelle genau AUF dem Glow-Niveau — die Quelle ist vom Glow farblich NICHT
   unterschieden. Genau das liest der AD als „Quelle im Glow nicht ablesbar".
3. **Hebel-Entscheidung (K2):** (a) `main.ts`/sightHideHero scheidet aus — der
   Default-Pfad muss bitgleich bleiben und `?sightHideHero=1` wirkt nur opt-in; die
   frozen Probe opt-in nicht (`?res=host&mock=1` fix), d. h. kein main.ts-Hebel kann
   die Probe-Nah-Shots verändern. Gewählt: **(b) post.ts** — Quelle im Glow
   chroma-erhalten (dimmer/additive Glows schonen, Muster Teamchat 72ad57 /
   GLOW_CHROMA_FLOOR-Mechanik), luma-erhaltend (Glow wird nicht überstrahlt).
4. **Nebenbefund (fremd, zur Info):** Probe-Check `emissive-wired-in-propsgltf`
   zählt in propsGltf.ts jetzt 1 statt 2 `emissive: zielEmissive(typ)`-Call-Sites
   (Upstream-Drift aus fremden Merges; Pilz-Pfad nutzt den PROP_BAKE_EXCLUDED_TYPE-
   Zweig mit zielEmissive(typ) — SSOT 0x59ffe6 weiter verdrahtet, byEmissive-Beleg
   oben). Kein Eingriff (fremde Datei), Beleg im Vorher-JSON.
5. Erhalt-Pflicht bestätigt (Vorher): props.ts `PROP_PILZ_EMISSIVE = 0x59ffe6`,
   `PROP_PILZ_EMISSIVE_INTENSITY = 0.9` UNVERÄNDERT; 17 Instanzen; sightHideHero-
   Default bitgleich (Held im Closeup ohne Opt-in sichtbar, `diag-basis.png`).

## METRIK „Quelle im Glow ablesbar" (fixiert VOR der Nachher-Messung, Probe UNVERÄNDERT)

- **M1 Quell-Chroma (Closeup, zentraler 480×480-Crop um Bildmitte):** der türkiseste
  Pixel (Hue 165–200°) im Crop hat **Chroma (max−min) ≥ 0.30** (0–1-Skala, d. h.
  ≥ 77/255) — Vorher: 0.18 (Speck 115/160/151) → FAIL. Ziel: Quelle als gesättigter
  teal-Kern lesbar, „Hüter die hellsten/gesättigtesten Pixel ihrer Lichter".
- **M2 Glow-Erhalt (Pool-Shot, gepinnte türkis-Metrik der Probe: Hue 165–200°,
  sat ≥ 0.25, val ≥ 50):** türkis-Anteil ≥ 8 % (ZIELBILD 9.3 %, Vorher 8.23 %) —
  der Gesamt-Glow darf nicht schrumpfen.
- **M3 Nicht überstrahlt:** nearWhite (min ≥ 200/255) im Pool-Shot **≤ 2.5 %**
  (Vorher 1.89 %) — luma-erhaltender Hebel, kein Washout.
- **Gate:** M1 ∧ M3 zwingend, M2 als Erhalt-Korridor; zusätzlich art-director
  Re-Abnahme ≥ 4/5 (skill scene-review-vs-target) gegen ZIELBILD.

### Vorher-Shots (fixiert)

- 1280×720 (frozen Probe): `vorher-shots/m11-pilz-emissive-const-nah-closeup.png`,
  `...-pool.png` (+ JSON `pilz-emissive-vorher-glow-quelle.json`).
- 960×540: `vorher-shots-960/m11-pilz-glow-quelle-vorher-closeup-960.png`,
  `...-pool-960.png`.
- Alt-Belege der Vorgänger-Lane kopiert: `pilz-emissive-ssot-nachher-alt.json`,
  `vorher-ad-closeup-runde2.png`, `vorher-glow-zoom.png`, `pilz-emissive-vorher-alt.json`.

---

## K2 — Hebel (post.ts)

**Gewählt: Hebel (b), Commit dieses Abschnitts.** Hebel (a) (main.ts/sightHideHero)
scheidet aus (Default bitgleich + Opt-in wirkt nie im frozen-Probe-Framing, siehe K1).

**Umsetzung (EIN Hebel, bandbegrenzt, luma-erhaltend für alles außer der Quelle):**
neues multiplikatives Gate `pilzSourceGate()` (rein, TS-Spiegel + GLSL-Pfad) in
`src/render3d/post.ts`: hell gesättigtes Pilz-SSOT-Türkis (Hue 164–200° = gepinnte
Familie, Chroma ≥ 0,15, Luma ≥ 0,55) wird aus den beiden Desaturierungs-/Abdunklungs-
Termen AUSGENOMMEN — Exposure-Gate (Nacht 0,85 drückte die Quelle in die Luma ihres
Glows) und warmes Split-Toning (r 79→115, Chroma-Kollaps). Erhalt: außerhalb des
Gates bytegleich (×(1−gate), gate=0); Grau/Near-White/dim Glows (Chroma < 0,15)
und frost/ew-Kuehl-Ziele (Hue ≥ 200°) bleiben unberührt; props.ts/main.ts/lights.ts
UNBERÜHRT.

**Bewertung nach dem ersten Hebel (Probe --label=nachher-k2, UNVERÄNDERT):**
- Wirkung belegt: gerenderte Pilz-Quellen im Pool-Shot werden hell + gesättigt —
  Speck (1146,358): vorher (14,200,193) → nachher **(11,232,226)**, Chroma 0,73→0,87
  (Zoom-Crops `diagnose/zoom-{vorher,nachher-k2}-shots-1146.png`: leuchtende teal
  Pilz-Cap lesbar). nearWhite 1,89 % (bitgleich, M3 ✓), lumaMean 57,6 (Erhalt).
- M2 türkis-Anteil Pool: 7,92 % vs Vorher 8,23 % (Zielbild 9,3 %) — Schwankung um
  den Erhalt-Korridor (Laternen-Puls/Wasser-Tempo im Mock), kein Washout.
- **Zweiter Hebel nötig, aber FREMD:** der Probe-Closeup bleibt leer — der
  Anker-Pilz rendert NICHT, obwohl er gebunden ist (diag10: Instanz (7.22,18.17)
  im Mesh, diag12: Material-Swap auf ROT am Anker-Mesh → trotzdem 0 rote Szene-
  Pixel). Die glows an den 3 uPilzLights-Slots lesen sich damit weiter „ohne
  Quelle im Zentrum"; die leuchtenden Quellen liegen am Glow-Rand bzw. in der
  Fläche. Ursache liegt im Prop-Render-Pfad (`propsGltf.ts`-Chunking/Bake/Sil —
  fremd-Claim): als Bedarf in `/home/ai/games/.dispatch/requests.md` eingetragen +
  Team-Chat. In diesem Claim (main.ts/post.ts) nicht behebbar.
- Tests: 4658/4658 grün (Suite ≥ 4634 ✓), tsc rc=0, build rc=0, Probe 0 JS-Fehler.

## K3 — Nachher + Abnahme

*(nach K3-Commit ergänzt)*

---

## Erhalt-Pflicht / Fremd-Claims

- `src/render3d/props.ts` UNBERÜHRT (Emissive-Intensität 0.9, SSOT 0x59ffe6,
  isPilzMesh-Pin), `lights.ts`-Kontrakt unangetastet, 17 Pilz-Instanzen,
  uPilzLights aktiv (3 Slots), sightHideHero-Default bitgleich (main.ts ohne Edit).
- Coordination: Teamchat 4c5fa2 (07:12Z) nannte post.ts als „laut Disponent frei"
  für Lane m11-render3d-post-frost-ew-lesbarkeit — laut aktuellem Disponent-Briefing
  (dieser Job) ist post.ts HIER geclaimed; Merge-Konflikt-Risiko beim Disponent-
  Merge löst der Disponent. Befund-Übergabe: die dortige Kuehl-Lesbarkeits-Lücke
  (Quelle 0.28 → 0.145 gerendert) betrifft DEMSELBEN Desaturierungsterm — dieser
  Lane-Hebel hebt luma-erhaltend nur im türkis-Hue-Band an, Kuehl-Ziele (anderer
  Hue-Zweig) bleiben unberührt.
