# Lane m11-worldgen-mushlight-tint

Die 102 sichtbaren `detail_mushlight`-Pilze (Zähler `countsByKind["mushlight"] = 102`,
Probe-Befund) waren Legacy-GIFTPILZ: crimson-Hut + **gelbes** Glow-Halo
(lanternWhite/glow/lantern, Hue 42–47°) — gegenüber ZIELBILD (hell türkis
selbstleuchtende Hüte) der falsche Akzentfarbton. Beleg: Zoom-Shots
`~/games/.evidence/m11-render3d-leuchtpilz-glow/zoom-pilz-{rechts,oben}.png`
(requests.md m11-render3d-leuchtpilz-glow, dritter Root-Cause).

## Karten

| # | Karte | Ergebnis |
|---|-------|----------|
| #22338 | Vorher-Probe | Probe `scripts/m11-mushlight-tint-probe.mjs` (Teil A): gebackener Atlas, Halo-Region **65.4 % gelb** (0xffd77a/0xffeeb0/0xfff8e6, Hue 42–47°), **türkis 0 %** → `~/games/.evidence/m11-mushlight-tint/mushlight-before.json`. Commit a5e33eb6. |
| #22339 | Fix | `paintMushlight` (src/worldgen/preview/textures.ts) auf türkis wispTint-Familie (Hue 165–200°) umgestellt. **Fix-Ort nur textures.ts** — `detail-set.ts` enthält nur das Platzierungs-Rezept (sizeM/density), keine Farben; kein doppelter Fix. Commit 5ebb3d9d. |
| #22340 | Unit-Test | `tests/worldgen-mushlight-tint.test.ts`, 8 Tests: Halo komplett Hue 165–200°, 0 Gelb-Pixel, MUSHLIGHT-Töne + Stiel gepinnt, Determinismus, Nachbar-Pins (SCHILF_RAMP, Sprite-Indizes) unverändert. Commit 7f53d5b7. |
| #22341 | Nachher + Abnahme | Probe `mushlight-after.json`: **0 Gelb-Pixel**, türkis 78.2 % (Halo-Region 87.7 %), alle Töne Hue 169.7–195.7°. Zoom-Shot `shots/abnahme/m11-mushlight-tint-nachher.png` (+ `-3x.png`, nearest). art-director-Stichprobe, build rc=0, Suite grün. |

## Fix im Einzelnen (neue Töne, alle Hue 165–200°)

| Ton | Hex | Rolle |
|-----|-----|-------|
| MUSHLIGHT_KERN | 0xc8fffa | heißester Kern (Hut-Spitze), Hue 174.5° |
| MUSHLIGHT_LEUCHT | 0x59ffe6 | Leuchtstufe = WISP_TINT_ON / PROP_PILZ_EMISSIVE, Hue 170.8° |
| MUSHLIGHT_HALO | 0x2fbfae | Halo-Rand (3-Stufen-Halo bleibt), Hue 173° |
| MUSHLIGHT_HUT | 0x62d6cc | Hut = PROP_ZIEL_PILZ_HUT, Hue 174.8° |
| MUSHLIGHT_HUT_DUNKEL | 0x1a5f57 | Hutunterseite, Hue 173° |
| MUSHLIGHT_HUT_PUNKT | 0xaee8de | helle Hut-Punkte, Hue 169.6° |

Stiel (bone/paleMist) unverändert (Hue ~170°/~196°, kein Gelb). Licht-Ausnahme der
Palette-Regel wie WISP-/PROP-Pilz-Emissive — im 32-Farben-Set existiert kein Ton im
Hue-Fenster 165–200°. Familie = gemergte tuerkis-korridor-Palette; die Leuchtstufe
0x59ffe6 ist exakt `PROP_PILZ_EMISSIVE` (src/render3d/props.ts) bzw. `WISP_TINT_ON`
(src/render3d/details.ts), der Hut exakt `PROP_ZIEL_PILZ_HUT` — Details- und
Prop-Leuchtpilze tragen jetzt dieselbe Akzentfarbe.

## Belege

- Probe-JSON: `~/games/.evidence/m11-mushlight-tint/mushlight-before.json` /
  `mushlight-after.json`; Render-Shots `mushlight-after-{nah,zoom}.png`.
- Sichtbeleg: `shots/abnahme/m11-mushlight-tint-nachher.png` (+ `-3x.png`, nearest 3x)
  — Nacht-Festzeit-Frame t=7.25, Pilz-Nahaufnahme dist 2.5, Renderer
  `Mesa Intel(R) Graphics (RPL-S)` (gültig, nicht SwiftShader).
- Probe-Methode: Teil A backt `src/worldgen/preview/textures.ts` per rolldown
  (~/tmp) und wertet die Atlas-Zelle SPRITE_MUSHLIGHT pixelweise; Teil B rendert
  die Mini-Szene aus den echten Modulen (Muster ambientlife-probe, ohne flock —
  Festzeit-Frames, kein FPS-Messskript). 2 Probe-Iterationen (Laterne bleibt beim
  Spieler-Anker statt auf dem Pilz — sonst Orange-Flut), dann verbindlich.

## Kontrolleure

- reviewer: **PASS** (Commit-Range a5e33eb6..d6740856 geprüft: nur paintMushlight + MUSHLIGHT_*-Block geändert, Töne gegen SSOT props.ts/details.ts verifiziert, 8/8 Tests grün, keine Secrets/Temp-Dateien, eine Karte = ein Commit). Nits nicht blockierend.
- art-director: Stichprobe 5 Kriterien (türkis-Hut, selbstleuchtend, türkis-Halo,
  Form/Lesbarkeit, Kontext-Akzent) — **PASS 5/5 Kriterien ≥ 4**; Nachbesserungs-Hinweis
  (nicht blockierend): eine hellere Halo-Stufe mehr, damit der Glow auch auf
  Spieldistanz die 3 Stufen zeigt.

Zahlen-Note (reviewer-Nit b): „39.9 % gelb" (mushlight-before.json) = GANZES
Sprite; „65.4 % gelb" = nur die Halo-Region (Kreis r ≤ 5 um die Hut-Spitze) —
verschiedene Regionen, derselbe Befund.

## Offen / Bedarf (fremde Lanes)

- lights.ts:370 behauptet `PROP_PILZ_EMISSIVE (0x3fd0c9)`, real 0x59ffe6
  (props.ts:254) — veralteter Kommentar in fremder Datei, als Bedarf in
  `~/games/.dispatch/requests.md` gemeldet.

Ansonsten nichts offen. (Legacy-Begriffe "Giftpilz/Pilzlicht" in Kommentaren
aktualisiert; die großen Prop-Pilze der Zielszene waren bereits türkis — nur das
Detail-Sprite war übrig.)
