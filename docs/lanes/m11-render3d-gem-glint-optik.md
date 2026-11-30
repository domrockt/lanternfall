# Lane m11-render3d-gem-glint-optik (Versuch 2)

**Auftrag:** Verify-first Bedarf aus der AD-/Reviewer-Bilanz von m11-render3d-wisp-glimmer-dither:
im AD-Belegbild fielen „weiße/amber Strichel“ auf (Hypothese: XP-Gem-Pickup-Glints aus
pickups.ts, Sparkle candleWhite, „GENAU 1 px nahe der Achse“, ~30 % Duty). Frage: Rezept-konform
oder zu groß/dicht/hart? Erst messen, dann fixen oder dokumentiert freigeben.

## K1 — Verifikation (Probe scripts/m11-gem-glint-probe.mjs, --tag=vorher)

Belege: `~/games/.evidence/m11-render3d-gem-glint-optik/gem-glint-vorher.json`,
Crops `gem-glint-vorher-{nah,mitte,fern}.png` (4x/3x/3x nearest), Spiel-Frame
`gem-glint-vorher-game-full.png` + Zooms `gem-glint-vorher-game-zoom-{a..d}.png`.
Renderer beider Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
kein SwiftShader, 0 JS-Fehler.

### Befund 1 — PickupsLayer ist NICHT im Spiel-Entry verdrahtet (G7, grundlegend)

`src/render3d/main.ts` instanziert nur `PowerupsLayer`; `PickupsLayer`
(src/render3d/pickups.ts) wird nirgends importiert (`__lf3dPickups === undefined` im
Spiel-Frame, Probe-Beleg JSON partB2.pickupsWired=false). Im Spiel-Frame existieren
also KEINE Gem-Glints. Die Hypothese der Wisp-Lane („Strichel = XP-Gem-Pickups,
pickups.ts:227“) ist damit ausgeschlossen.

### Befund 2 — Was die Strichel im Spiel-Frame WIRKlich sind (B2)

Temporale Blink-Track-Messung im echten Spiel-Frame (?sim=bind, ground-Kamera,
16 Frames × 90 ms): 178 blinkende Tracks + 408 statische helle Tracks.
Zoom-Belege identifizieren die Quellen:
- **Waffen-/Treffer-VFX:** weiße Slash-Striche + amber Striche (zoom-b, fx.ts/weaponsVfx.ts).
- **Held/Feuer-VFX:** weiße/amber Flammen-Pixel (zoom-c, hero/fx-Kette).
- **Gegner-Auge-Glints** (zoom-a, weiße Augen-Pixel am frost-getönten Gegner).
- **Helle Prop-Facetten** an der Ruinenmauer (zoom-d, Kamerashimmer).
Keine der Quellen ist pickups.ts. Der Optik-Bedarf gehört in die FX-/Waffen-VFX-Lane.

### Befund 3 — Die Gem-Glints am Layer selbst sind REZEPT-KONFORM (Teil A + B1)

Gemessen am Layer-Niveau (eigener Probe-Entry wie Vorgänger-Lane m11-render3d-pickups-gems-bind;
main.ts = fremder Claim, unangetastet), deterministische Bestückung über den echten
Ereignisvertrag (drainEvents, DEATH/CHEST), 4 Anker (nah 4.5 m / nah2 6.5 m mit Herz /
mitte 14 m / fern 26 m), 16 Frames × 90 ms ≈ 2.16 Blink-Perioden:

| Gate | Ergebnis | Pass |
|---|---|---|
| G1 Atlas-Sparkle | Gems 1/1/1 px bei (8,5) nahe Achse (±2 Texel), Elite 1 px (16,9), Herz 2 Rim-px (2,9)/(13,9) | ✅ |
| G2 Duty (Quelle) | Shader `step(0.7, fract(uTime*1.5+…))` → nominelle Duty 0.30, f = 1.5 Hz | ✅ |
| G3 Duty (gerendert) | 0.25–0.375 je Glint-Track (Gate 0.15–0.45 um 0.30) | ✅ |
| G4 Glint-Größe | maxDim-Median 1 px (fern, texelPx 0.89) / 2 px (mitte, 1.64) / 3–4 px (nah, 3.44–4.92) — exakt 1 Texel, Skala folgt der Gem-Zelle (Gate ≤ 2×texelPx+2) | ✅ |
| G5 Dichte | 0.001 % Glint-Pixel-Anteil am Frame (Gate ≤ 1 %) | ✅ |
| G6 Renderer/Fehler | Mesa Intel RPL-S, 0 JS-Fehler (Layer + Spiel) | ✅ |

Kontrast: Glint-ON-Luma 208–250 vs. Umfeld-Ring 18–23 (fern/mitte) — der Glint ist als
1-Texel-Punkt designgemäß der hellste Punkt im Crop; „Strichel“-Lesung entsteht nur durch
die nahen Distanzen (1 Texel = bis ~5 Screen-px bei 4.5 m — nearest-Upscale des gesamten
Gem-Sprites, nicht ein Glow-Defekt). Herz-Rim-Glints (2 px, unverbunden gemessen ~6–8 px
bei texelPx 6.46) verhalten sich identisch (duty 0.19–0.25).

## K2 — Entscheidung: **K2b dokumentiertes Ok** (kein src-Edit)

- Keine belegte Abweichung vom gepinnten Rezept an pickups.ts (G1–G5 alle PASS):
  Sparkle GENAU 1 px, duty ~30 %, Dichte vernachlässigbar. Ein Hebel hätte das Rezept
  gebrochen (Bremse: max. 2 Anläufe — nicht verbraucht, nicht nötig).
- Die Strichel im Spiel-Frame stammen nicht aus pickups.ts (Befund 1/2) — ein Fix in
  pickups.ts könnte sie nicht beeinflussen.
- **Folge-Bedarf (fremd, an FX/Kette):** „weiße/amber Strichel“ im Spielgeschehen = Waffen-/
  Treffer-VFX-Slashes + Held-Flammen + Gegner-Augen-Glints. Lesbarkeits-Bedarf in
  `.dispatch/requests.md` gemeldet (→ Job m11-render3d-fx-strichel-lesbarkeit, P6), NICHT hier
  fixen (Erhalt-Pflicht: fx.ts/weaponsVfx.ts fremd, Hebel nach deren Merge).

## K3 — Bestätigungslauf (--tag=nachher) + AD-Urteil

`--tag=nachher` läuft gegen denselben (unveränderten) Stand als Stabilitätsbeleg:
G1–G6 erneut PASS, Werte identisch zum Vorher-Lauf (Dutys 0.25–0.375, maxDim-Median
1/2/3–4 px, Dichte 0.001 %) — siehe `gem-glint-nachher.json`.

**art-director-Abnahme: PASS 4,4/5** (Tor ≥ 4/5 erfüllt), Beleg je Crop:
- nah (4x): Glints 1–4 Texel, punktadig, kein Streich/Konfetti; kleiner Abzug —
  Glint am unteren Rand liest sich bei 4,5 m als 4×2-Texel-Blob eher Mini-Block als
  reiner Punkt (innerhalb der Rezept-Spanne maxDim 4 px). Optionale Politur (nicht
  zwingend, keine Karte): unteres Glint-Texel-Paar um 1 px stauchen.
- mitte (3x): exakt 1 weißer 1-px-Punkt über der Achse am amber-Gem, Bild ruhig.
- fern (3x): sauberer Einzel-Punkt-Glint, klar vom amber-Körper getrennt.
- game-full: kein PickupsLayer sichtbar — Strichel nachweislich fremder Quellen.
- Kriterien: punktadig ✓, Duty ruhig (max. 1 Glint je Gem) ✓, trennbar von
  Körperfarben ✓, keine Verfärbungs-Artefakte ✓. Probe-Zahlen decken sich mit dem
  Bildeindruck.

Suite 475 Dateien / 4840 Tests grün, `npm run build` rc=0.

## Offene Punkte

- PickupsLayer-Wiring in main.ts fehlt weiterhin (fremde Lane, Anbindung steht aus) —
  bis dahin sichtbar nur im Probe-Entry.
- FX-Strichel-Lesbarkeit: siehe requests.md-Eintrag (nicht diese Lane).

## Merge-Nachtrag (30.11., Merge 87a6c71f auf main)

- Rebase auf main (Pflicht) vor Merge: rc=0, 5 Commits replays, 1 leer gedroppt.
  Lane-Diff danach nur `.lane-done`, Lane-Doku, Probe-Skript — **0 src-/test-Dateien**.
- Merge --no-ff ohne Konflikt; `.lane-done` im Merge-Commit entfernt. Lane-Karten
  #25730-#25732 fehlten auf main und wurden als **#25975-#25977** nachgetragen
  (`lane #<alt>`), Board-`next` 25975 → Commit d8a21e92.
- Kontroll-Screenshots (Pflicht): shots/merge-m11-render3d-gem-glint-optik-check-960.png
  und -check-1280.png (+ .json-Sidecars, Commit 4493534c) — Spiel-Canvas sauber
  (Held/Laternen-Pool, Terrain, Props, Wasser, HUD), **kein reines Schwarz**,
  0 JS-Fehler. Merge gilt.
- Test-Failures nach Merge (#25978): 13 → 4 wechselnde FAILs, alle
  `TestTimeoutError` (5 s) bei voller Worker-Isolation (481 Dateien) und
  load average 38 auf 20 Cores (parallele Lanes). Kein Regression des Merges
  (0 src-Änderungen; Lane selbst 4840/4840 grün). Die 4 betroffenen Dateien
  (hazard-tex-cap, main-bossmirror-live, menu-art-crisp, worldgen/terrain)
  3x isoliert 49/49 PASS (14:04:26-14:04:29Z), terrain allein 1,17 s.
  **Kein Code-Fix nötig**; Empfehlung für eine fremde Infra-Karte: Suite unter Last
  mit `--isolate=false` oder erhöhtem `testTimeout` laufen lassen.

