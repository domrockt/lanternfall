# Lane m11-assets-wisp-zellbleed-import

Ziel: AD-Bedarf aus der Re-Sichtung der Lane m11-assets-wisp-flame-op (K4 #26585,
requests.md 2026-11-30) — der 96er-Zell-Import des wisp-Atlasses schneidet die Figur an
der Zell-Oberkante an (13/16 Zellen TOP). Kein Forge-Re-Render; Hebel ist der
Zell-Inset/Bleed der Import-Kette, danach Neuimport aus der Flammen-OP-Quelle.

Quelle: `.assetforge/done/20261130-151029-wisp-f83d/` (Albedo-Kontaktbogen 2232²,
8×8 = 279 px Zellen; Flammen-OP-Albedo `wisp_albedo_flame.png`), Atlas-Konvention
REBIND/m11-atlas-cell96 (384²-Atlas, 4×4 Zellen à 96 px, framesSource [0,2,4,6],
dirsSource [0,2,4,mirror(2)]). Import-Werkzeug repo-seitig NEU:
`scripts/m11-wisp-zellbleed-import.mjs`.

## K1 (#26898) — Zellrand-Befund verifizieren

Werkzeug: `scripts/m11-wisp-zellbleed-import.mjs --probe` (repo-eigener zlib-PNG-Pfad,
kein node_modules-Decoder). Soll: 0 opake Pixel (alpha ≥ 8) an y=0 und y=ZellPx−1 je Zelle.

Ist an der auf main gelandeten Ausgabe `public/v2/enemies/wisp/atlas.png`
(sha256_16 aus dem Probe-JSON):

| Messwert | Soll | Ist |
|---|---|---|
| Zellen mit opaken Pixeln an y=0 (TOP) | 0/16 | **13/16** |
| Zellen mit opaken Pixeln an y=95 (BOT) | 0/16 | **10/16** |
| Pixel-Summe TOP / BOT | 0 / 0 | 111 / 41 |

Beleg: `~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-vorher.json`
(16 Zellen einzeln, `pass:false`). Der AD-Befund (13/16 TOP, 10/16 BOT) ist damit exakt
reproduziert; die Flammen-OP selbst ist nicht die Ursache (gleiche Zahlen am
Vorher-Atlas), sondern der Zell-Crop der Import-Kette.

Querprobe Alpha-Schwelle: ≥1 → 14/16 TOP (149 px), ≥32 → 13/16 TOP (98 px) — der
13/16-Befund ist schwellenstabil.
