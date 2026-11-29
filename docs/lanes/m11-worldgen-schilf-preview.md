# Lane m11-worldgen-schilf-preview — Schilf-Farbe im Preview-Atlas an SCHILF_RAMP gebunden

Datum: 2026-11-29 · Branch: `m11-worldgen-schilf-preview` · Grafik-Todo 1.3 (Folge-Lane zu
m11-worldgen-schilf-farbe, lane-done 15:29)

## Auftrag

Die oliv/braun-Rampe (`SCHILF_RAMP` / `schilfTintFor`, `assets/world/detail-set.ts`) war fertig,
aber die Preview-Textur war NICHT die Quelle des Kommandos: `paintTuft` (Z. 251) und `paintReed`
(Z. 299) in `src/worldgen/preview/textures.ts` malten mit eigenen hellgrünen Halmfarben
(Tuft ~25 % marshLight `PAL[31]`). Diese Lane bindet beide Mal-Funktionen an die gepinnte Rampe,
damit Preview-Atlas und Spielwelt dieselbe Schilf-Farbe zeigen (der `DetailLayer` in
`src/render3d/details.ts` nutzt denselben Atlas — kein Instanz-Tint nötig).

## Umsetzung

- `scripts/m11-schilf-preview-probe.mjs` — Mess-Skript mit identischer Metrik wie die
  Vorher-Messung der Farbelane (hellgrün: hue 80–160°, sat ≥ 0.25, val ≥ 0.5; oliv/braun-Band:
  hue 15–120°, val ≤ 0.45, sat ≥ 0.15), Kontaktbild 4× nearest, optional `--shots` (echte Szene).
- `src/worldgen/preview/textures.ts` — `paintTuft`/`paintReed` holen die Halmfarbe je Halm
  (= Instanz) über `schilfTintFor("detail_tuft"/"detail_reed", …, SCHILF_ATLAS_SEED)` aus
  `assets/world/detail-set.ts` (Import, **keine Duplikat-Rampe**). Fester Atlas-Seed
  `SCHILF_ATLAS_SEED = 0x5eed1` → deterministisch (2 Läufe byte-identisch, Test gepinnt).
  Dunkle Basis `PAL[28]` mossNight und Kolben (`PAL[16]`/`PAL[17]`) sind Bestandteil bzw.
  daneben in der Rampe verankert.
- `tests/schilf-preview-farbe.test.ts` — 5 Tests: Atlas-Determinismus, Tint-Determinismus
  je Kachel/Seed, 0 hellgrüne Pixel, alle Pixelfarben ⊆ `SCHILF_RAMP` (+ emberOrange-Spitze),
  alte Halmfarbe marshLight `PAL[31]` nicht mehr vorhanden.

## Messwerte (Vorher/Nachher)

Quelle: `~/games/.evidence/m11-worldgen-schilf-preview/schilf-preview-{before,after}.json`
(Metrik identisch zu `~/games/.evidence/m11-worldgen-schilf-farbe/schilf-farbe-before.json`,
Tuft-Wert 55,17 % exakt reproduziert).

| Sprite | hellgrün vorher | hellgrün nachher | oliv/braun nachher |
|---|---|---|---|
| Tuft (Sprite 0) | **55,17 %** | **0 %** | 42,17 % (Rest mossNight, val < 0.45-Band-Grenze) |
| Reed (Sprite 3) | 0 % | **0 %** | 55,95 % |

Gate (Vor der Messung festgelegt): hellgrün < 15 % je Sprite → **pass**.

Belege (außerhalb des Repos):
`~/games/.evidence/m11-worldgen-schilf-preview/` — before/after-JSON, Kontaktbilder,
`schilf-preview-after-uebersicht.png` (echte Szene, Renderer `Mesa Intel(R) Graphics (RPL-S)`,
nicht SwiftShader).
Abnahme-Bilder (git): `shots/abnahme/m11-schilf-preview-after-kontakt.png`,
`shots/abnahme/m11-schilf-preview-after-uebersicht.png`.

## Qualitäts-Tore

- `npx tsc --noEmit` grün
- `npx vitest run tests/schilf-preview-farbe.test.ts` 5/5; volle Suite 386 Dateien / 4062 Tests grün
- `npm run build` grün
- Sichtprüfung: Kontaktbild (oliv/braune Halme statt hellgrün) + Übersicht-Shot der echten Szene

## Commits

- `9521fcca` #21531 Vorher-Messung (Tuft 55,17 % hellgrün)
- `cc429514` #21532 paintTuft/paintReed → `schilfTintFor` (0 % hellgrün)
- `91a8833b` #21533 Test `schilf-preview-farbe`
- #21534 Nachher-Belege + diese Doku

## Offene Punkte

- Keine. Der Sprite ist ein gemeinsamer Atlas (alle Instanzen teilen die 8 Halmtöne); je-Tile-
  Variation der Halmtöne wäre nur über einen Instanz-Tint im Shader möglich — Bestand:
  Rampe mit 8 Stichproben je Sprite ergibt im Mittel die Rampen-Gewichte (0 % hellgrün).
