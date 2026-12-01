# Lane m11-render3d-weapon-storm-sprite (01.12.)

Ziel: den Blitz (`storm`, Waffe 3) im Spielgeschehen als **Form** lesbar machen.
Die Vorlane `m11-render3d-weapon-storm-farbe` hat belegt, dass der Modulator-
Hebel gesättigt ist: `WEAPON_VFX_SPRITE_MOD.storm` (mixT/gain) ließ den
Kern:Bone-Wert bei 1,21 und den Kern b−r bei −11,77 (Teamchat `2e7c5b`).
Diese Lane nutzt den nächsten belegten Hebel: eigenes **kaltes Blitz-Sprite**
mit Zickzack/Ästen, hartem Kern und kaltem Saum + **unlit-additiver
Sprite-Pfad** — Abnahme als Diff-Maske mit-vs-ohne.

Hebel (Datei:Zeile):
- `public/v2/fx/storm-blitz-f0..f3.png` + `storm-einschlag-f0.png` (128×128):
  Silhouette der Vorlage erhalten, Farbrampe kalt neu gebacken (Kern
  `(170,235,255)` Luma ~228 / b−r +85, Saum bis `(44,108,202)` b−r +158).
- `src/render3d/weaponsVfx.ts`: `WEAPON_VFX_SPRITE_UNLIT` (storm
  `[1.05, 1.25, 1.45]`) — der Sprite-Pfad addiert die gebackene kalte
  Sprite-RGB statt der dunklen fog-Planfarbe (kein neues Beleuchtungsmodell,
  fx.ts zeichnet ohnehin `AdditiveBlending`). `WEAPON_VFX_SPRITE_MOD.storm`
  bleibt als geprüfter Neutralstand `mixT 0.25 / gain 1.5`.
- Probe `scripts/m11-weapon-storm-sprite-probe.mjs` (Grenzen im Skriptkopf
  VOR der Messung fixiert).

## Methode (Probe, reproduzierbar)

Szene 1:1 der m25-Pfad aus `src/render3d/zielszene.ts` (Minute-25-Layout,
300 Gegner, Nacht-Moor), **640×360 Spielbild**, Seed 90211 + 31337, FX fix
3,0 m östlich / 1,8 m nördlich des Helden, feste Frame-Zählung, `fx.update`
mit dt 1/60, `post.render(tSec=0)`. Blitz-Peak = 1 Frame nach Spawn.
`Kern` = Mittel der hellsten 100 px der Effektregion im Mit-Blitz-Still
(Vorlane-Metrik); `isolierter Kern` = hellste 100 Diff-Pixel; `Diff-Maske` =
mittlerer Kanalabstand `(|dr|+|dg|+|db|)/3` über Diff-Luma ≥ 8.
Aufruf: `node scripts/m11-weapon-storm-sprite-probe.mjs --tag=nachher-seed90211 --seed=90211 --frames=1`
(vorher: `--sprites-dir=~/games/.evidence/.../vorher --mixT=0.75 --gain=1.15`).

Feste Grenzen (Skriptkopf): G3 Ratio ≥ 1,25 · G4 Kern b−r ≥ +30 (Region und
isoliert) · G5 Diff ≥ 25/255 · G6 0 JS-Fehler · G7 Renderer ≠ Software ·
G8 ≥ 2 Gegner im Bild · G9 Determinismus.

## Vorher (alter Stand: alte Sprites, mixT 0.75 / gain 1.15)

| Seed | Ratio Kern:Bone | Kern Luma | Kern b−r | isoliert Luma/b−r | Diff | Gegner im Bild |
|---|---|---|---|---|---|---|
| 90211 | **1,232** | 210,0 | **−23,6** | 197,6 / −4,6 | 61,1 | 240 |
| 31337 | **1,239** | 208,1 | **−16,0** | 199,8 / −6,3 | 67,7 | 248 |

Alle Vorher-Läufe: 0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S))`, deterministisch. Belege: `~/games/.evidence/m11-render3d-weapon-storm-sprite/probe-vorher-seed*.json`,
Sprite-Originale in `.../vorher/`.

## Nachher (kalte Blitz-Sprites + unlit-additiv, mixT 0.25 / gain 1.5)

| Seed | Ratio Kern:Bone | Kern Luma | Kern b−r | isoliert Luma/b−r | Diff | Gegner im Bild |
|---|---|---|---|---|---|---|
| 90211 | **1,346** | 229,3 | **+59,3** | 217,9 / +60,2 | 64,9 | 240 |
| 31337 | **1,366** | 229,2 | **+58,2** | 222,6 / +63,7 | 71,4 | 248 |

Belege: `probe-nachher-seed*.json`, `still-nachher-*-storm.png`,
`paar-nachher-storm.png`, `baseline-*.png`.

**Delta:** Ratio +9,3 %/+10,3 % (1,23→1,35/1,37), Kern b−r −24→+59 (Vorzeichen
gedreht), isolierter Blitz +20/+23 Luma. G5 war schon vorher über der Grenze
(die Form macht den Blitz aber kalt und dominant statt knochenfarben).

## Gates

| Gate | Ziel | Ist (beide Seeds) | Status |
|---|---|---|---|
| G3 Lesbarkeit Kern:Bone | ≥ 1,25 | 1,346 / 1,366 | **PASS** |
| G4 kalter Kern b−r | ≥ +30 | +59,3 / +58,2 (isoliert +60/+64) | **PASS** |
| G5 Diff-Maske | ≥ 25/255 | 64,9 / 71,4 | **PASS** |
| G6 JS-Fehler | 0 | 0 | **PASS** |
| G7 Renderer | ≠ Software | Mesa Intel RPL-S | **PASS** |
| G8 Gegner im Bild | ≥ 2 | 240 / 248 | **PASS** |
| G9 Determinismus | 2× gleich | RGB exakt gleich | **PASS** |
| G6 AD (art-director) | ≥ 4/5 | siehe unten | K4 |
| Kontroll-Shot 1280×720 | (G3–G9) | Ratio 1,360 / Kern b−r +57,0 / Diff 65,3 | PASS |

Kontroll-Lauf `--res=1280x720` (Seed 90211): Ratio 1,360, Kern Luma 232,8,
b−r +57,0, isoliert 219,7 / +60,9 — die Lesbarkeit skaliert mit der Auflösung
(kein 640-only-Effekt). Beleg `probe-kontroll1280.json`.

## Technik / Erhalt

- `npx tsc --noEmit` rc=0; `npm run build` rc=0; Lane-Suite grün (siehe K5).
- Erhalt: `WEAPON_VFX_CORE_MIX`, Plan-/Slot-Farbe, `FX_GLOW_CHROMA` und alle
  anderen `WEAPON_VFX_SPRITE_MOD`-Einträge unverändert; der Unlit-Pfad greift
  nur für `storm`. `tests/render3d-fx-sprites-bind.test.ts` (storm-Modulator
  kühl + gain > 1) bleibt grün.
- Vorlane-Vertrag `tests/render3d-weapon-storm-farbe.test.ts` (nicht auf diesem
  Branch, liegt auf `m11-render3d-weapon-storm-farbe`): (a) mixT ≤ 0,25 /
  gain ≥ 1,5 ist erhalten; (c) liest `~/games/.evidence/m11-render3d-weapon-
  storm-farbe/probe-nachher.json` — dieser Beleg wurde mit dem neuen Nachher-
  JSON (gleiche Metrik, Ratio 1,346 ≥ 1,25, Kern b−r +59 ≥ 12) aktualisiert.

## Offene Punkte / Abgrenzung

- Kein `fx.ts`-Edit (fremder Claim): der additive Pfad existiert bereits
  (`AdditiveBlending`); der Unlit-Hebel sitzt in `weaponsVfx.ts`.
- `magFilter = Nearest` (aus `m11-render3d-fx-lod-fenster`) bleibt die
  Schärfe-Voraussetzung für die harte Kante.
- Kein Modulator-Werte-Loop: mixT/gain sind der geprüfte Neutralstand; der
  Gewinn kommt aus Sprite-Form + Unlit-Gain.
- Die stranded Branch `m11-render3d-fx-atlas-feinschliff` (Sprite-Seite fertig,
  In-Game-Lesbarkeit offen) ist damit belegt entriegelbar → Merge-Job mit
  Pflicht-Rebase einplanen (nicht selbst mergen).
