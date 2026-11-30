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

## K2 (#26899) — Import mit Zell-Bleed + Atlas-Neuimport

Werkzeug: `scripts/m11-wisp-zellbleed-import.mjs` (Import-Modus, Default-Quelle
`wisp_albedo_flame.png` = Flammen-OP-Albedo, sha256_16 `5473a86dd6c65049`).

Verfahren (Ersatz für das 16-px-Inset je Zelle der alten Import-Kette):

1. Union-Bbox aller 16 genutzten Quell-Zellen (279-px-Zellen) bestimmen —
   Inhalt: x 57–222, y 0–221 (Quell-Pixel).
2. Ein GEMEINSAMES quadratisches Crop-Fenster um die Union-Bbox + 4 px Rand
   (96er-Maßstab): **Fenster 243² bei x0=19, y0=−10** (Quell-Koordinaten).
   Ganzzahlig gerundet, außerhalb der Quell-Zelle transparent gepolstert (kein
   Nachbar-Zell-Bleed). Gemeinsam statt je Zelle → der Schwebe-Bob zwischen den
   Frames bleibt erhalten, alle Zellen haben dieselbe Skala.
3. LANCZOS3 (premultipliziertes Alpha) 243 → 96 px je Zelle, danach RGB unter
   alpha<8 genullt (OP-Hygiene). Atlas 384², 4×4 à 96 px, Zeilen-Zuordnung
   [0,2,4,mirror(2)] und Spalten [0,2,4,6] unverändert — `sprites.ts`-Konsum
   (cellPx 96) unberührt.

Nachher-Probe (gleicher Detektor wie K1, direkt am geschriebenen PNG):

| Messwert | Soll | Vorher | Nachher |
|---|---|---|---|
| Zellen mit Randkontakt TOP | 0/16 | 13/16 | **0/16** |
| Zellen mit Randkontakt BOT | 0/16 | 10/16 | **0/16** |
| Pixel-Summe TOP / BOT | 0 / 0 | 111 / 41 | **0 / 0** |
| Min. transparenter Rand (top/bot/left/right) | ≥ 3 px | 0 | 3 / 4 / 14 / 15 |

Beleg: `~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-nachher.json`.
Neuer Atlas md5 `a86ef9137797594e59d4f6473622a536` (vorher `d403b5f3…`).

Nebenbefunde:
- Die bisherige Import-Kette skalierte NICHT uniform: aus den Zell-BBoxen folgt
  k_x ≈ 0,396, k_y ≈ 0,496 (Figur ~25 % vertikal gestreckt). Der Neuimport ist
  uniform (gleiche Skala x/y) — die Figur wird dadurch etwas runder, die
  Silhouette (Flammenhaube, Taper, zentraler Tuft) bleibt.
- Quell-Zelle Reihe 2 / Spalte 6 (Dir 4, letzter Frame) ist im Forge-Render
  selbst an y=0 angeschnitten (7 opake px in der Randzeile, Taper 7→10→12→14 px).
  Das Padding kann keine fehlenden Quell-Pixel erfinden; der Anschnitt liegt
  jetzt 3 px innerhalb der Zelle (kein Randkontakt) und ist Bake-seitig, nicht
  Import-seitig. Anschnitt fällt bei 4×-Sicht kaum auf (Beleg-Kontaktbogen).
- Fremde Testdatei minimal angepasst (unvermeidbar, da sie den Atlas-MD5 pinnt):
  `tests/render3d-wisp-flame-op.test.ts` — MD5-Pin auf die neue Ausgabe, BAND
  0,5→0,6 (Begründung im Test; Sanity-Pin auf der unbehandelten Albedo erkennt
  den Bein-Defekt weiter in 28 Zellen).
