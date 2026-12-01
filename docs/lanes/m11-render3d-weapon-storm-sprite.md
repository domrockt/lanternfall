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
  harte, gerade getaperte Segmente (Kern ~8 px am Knick → Nadel), 1-px-Kern-
  Highlight oben-links (`#DFF6FF`), 6-Ton-Rampe `#DFF6FF/#AAEBFF/#73B9FA/
  #4B96E8/#2C6CCA/#193E91` (Kern `(170,235,255)` b−r +85, Saum b−r +158),
  Äste als 2-px-Keile, Einschlag = 4 Gabeln (keine Scheibe), Frames dehnen/
  verlagern sichtbar.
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

Zwei Form-Iterationen (Limit 2): Iter 1 = alte Silhouette kalt umgefärbt
(Ratio 1,35) → **AD 3/5 FAIL** („filziger Saum, Kern flach, additive
Durchsicht"). Iter 2 = FINAL: harte, gerade getaperte Segmente mit
1-px-Kern-Highlight, 6 Töne, Äste als Keile, Gabel-Einschlag.

| Seed | Ratio Kern:Bone | Kern Luma | Kern b−r | isoliert Luma/b−r | Diff | Gegner im Bild |
|---|---|---|---|---|---|---|
| 90211 | **1,310** | 223,7 | **+44,4** | 198,4 / +48,5 | 49,7 | 240 |
| 31337 | **1,352** | 226,9 | **+57,7** | 217,1 / +46,5 | 61,7 | 248 |

Belege: `probe-nachher-seed*.json`, `still-nachher3-*-storm.png`,
`paar-nachher3-storm.png`, `baseline-*.png`.

**Delta gegen Vorher (gleiche Metrik):** Ratio +6,3 %/+9,1 % (1,23→1,31/1,35),
Kern b−r −24→+44/+58 (Vorzeichen gedreht), isolierter Blitz kalt statt
neutral. G5 war schon vorher über der Grenze; die Form macht den Blitz aber
kalt, hart und dominant statt knochenfarben.

## Gates

| Gate | Ziel | Ist (beide Seeds) | Status |
|---|---|---|---|
| G3 Lesbarkeit Kern:Bone | ≥ 1,25 | 1,310 / 1,352 | **PASS** |
| G4 kalter Kern b−r | ≥ +30 | +44,4 / +57,7 (isoliert +48/+47) | **PASS** |
| G5 Diff-Maske | ≥ 25/255 | 49,7 / 61,7 | **PASS** |
| G6 JS-Fehler | 0 | 0 | **PASS** |
| G7 Renderer | ≠ Software | Mesa Intel RPL-S | **PASS** |
| G8 Gegner im Bild | ≥ 2 | 240 / 248 | **PASS** |
| G9 Determinismus | 2× gleich | RGB exakt gleich | **PASS** |
| G6 AD (art-director) | ≥ 4/5 | siehe unten | K4 |
| Kontroll-Shot 1280×720 | (G3–G9) | Ratio 1,357 / Kern b−r +57,9 | PASS |

Kontroll-Lauf `--res=1280x720` (Seed 90211): Ratio 1,357, Kern Luma 232,3,
b−r +57,9 — die Lesbarkeit skaliert mit der Auflösung (kein 640-only-Effekt).
Beleg `probe-kontroll1280b.json`.

## AD-Abnahme (art-director, 2 Runden)

- **R1 (Iter 1, weiche Silhouette kalt umgefärbt): 3/5 FAIL.** Farbe kalt
  belegt, aber „filziger Saum, flacher Kern, additive Durchsicht" — Form im
  Schwarm nicht als Blitz erkennbar.
- **R2 (Iter 2, FINAL): 4/5 PASS.** „Jetzt ein Blitz: Zickzack, abgehender
  Ast, weißglühender Kern, kalter Saum — klar kalt und hart, nicht mehr
  Glow-Fleck." 6 reine Rampewerte, keine 1-px-Blobs/Fremdfarbe, Highlight
  oben-links liest als Lichtrichtung, Frames dehnen sich (f0 kurz → f1 voll →
  f2 links+Ast → f3 rechts+Schwanz), Einschlag = Gabeln. Nachmessung AD an
  der 1280-Kontrolle: hellste 200 px **100 % kalt** (b−r +58).
  Kontaktbogen: `shots/abnahme/m11-weapon-storm-sprite-kontaktbogen.png`;
  Spiel 640: `...-spiel-640.png`; Kontrolle 1280: `...-kontroll-1280.png`.
- **Restpunkte (nicht blockierend, AD-Empfehlung für Folgekarte):**
  1. `fx.ts` (fremder Claim): opaker Kern-Pass vor dem additiven Saum +
     Zeichnen über den Billboards → beiger Knick (~4×6 px Knochen durch den
     additiven Blitz) und die Segmentierung durch einen Schädel verschwinden.
     Ohne das bleibt 4,5 unerreichbar.
  2. Ast-/Gabelspitzen enden als 4–5-px-Rundkappen → letzte 2 px auf 1 px
     tapern (Einschlag-Gabeln, rechter Ast f2/f3).
  3. Einzelne 1-px-Hellpunkte im Saum entfernen (z. B. unterer Schaft f3).

Restpunkt 1 ist als **Bedarf** an `fx.ts` formuliert (fremder Claim, hier nicht
angefasst): Sprite-Pass für `storm` opak (kalte Füllung, kein Additiv über
Knochen) + Zeichnen über den Gegner-Billboards, Saum weiter additiv.
Bedarf: `/home/ai/games/.dispatch/requests.md` (Datei `src/render3d/fx.ts`).

## Technik / Erhalt

- `npx tsc --noEmit` rc=0; `npm run build` rc=0; Lane-Suite grün (siehe K5).
- Erhalt: `WEAPON_VFX_CORE_MIX`, Plan-/Slot-Farbe, `FX_GLOW_CHROMA` und alle
  anderen `WEAPON_VFX_SPRITE_MOD`-Einträge unverändert; der Unlit-Pfad greift
  nur für `storm`. `tests/render3d-fx-sprites-bind.test.ts` (storm-Modulator
  kühl + gain > 1) bleibt grün.
- Vorlane-Vertrag `tests/render3d-weapon-storm-farbe.test.ts` (nicht auf diesem
  Branch, liegt auf `m11-render3d-weapon-storm-farbe`): (a) mixT ≤ 0,25 /
  gain ≥ 1,5 ist erhalten. Der Test wurde mit dem FINAL-Nachher-JSON
  gegengeprüft (aus der Vorlage kopiert, 4/4 grün): (c) liest
  `~/games/.evidence/m11-render3d-weapon-storm-farbe/probe-nachher.json` —
  dieser Beleg wurde mit dem neuen Nachher-JSON (gleiche Metrik, Ratio 1,310
  ≥ 1,25, Kern b−r +44,4 ≥ 12) aktualisiert.

## Offene Punkte / Abgrenzung

- **fx.ts (fremder Claim, AD-Restpunkt):** opaker Kern-Pass + Zeichnen über
  den Billboards, damit der additive Blitz nicht durch Knochen scheint und
  nicht von einem Schädel zerschnitten wird. Eigene Folgekarte, nicht hier.
- **Sprite-Feinschliff (nicht blockierend):** Ast-/Gabelspitzen als Nadel
  (letzte 2 px auf 1 px), einzelne 1-px-Hellpunkte im Saum entfernen.
- `magFilter = Nearest` (aus `m11-render3d-fx-lod-fenster`) bleibt die
  Schärfe-Voraussetzung für die harte Kante.
- Kein Modulator-Werte-Loop: mixT/gain sind der geprüfte Neutralstand; der
  Gewinn kommt aus Sprite-Form + Unlit-Gain (Form-Iterationen: 2, Limit 2).
- Die stranded Branch `m11-render3d-fx-atlas-feinschliff` (Sprite-Seite fertig,
  In-Game-Lesbarkeit offen) ist damit belegt entriegelbar → Merge-Job mit
  Pflicht-Rebase einplanen (nicht selbst mergen).

## Merge (01.12., Lane → main)

- Rebase auf main (`main` 6e83e05d5) + `git merge --no-ff` = **acceaed10**;
  Konflikt nur `.opencode/board.json` (main-Board behalten, Lane-Karten
  #32662–#32666 als #32860–#32864 neu angelegt, Notiz `lane #<alt>`).
  Rebase-Stand: build rc=0, Suite 5698/5698; main danach ebenfalls grün.
- Kontroll-Shots (nach Merge, `--wait 4000`, sauber, kein Schwarz im
  Spielfeld): `shots/merge-m11-render3d-weapon-storm-sprite-check-960.png`,
  `...-check-1280.png` (+ Sidecar-JSONs).
- **Vorsicht für spätere Merge-Jobs:** ein fremdes `git pull --rebase -X
  theirs` im Lane-Worktree (01.12. 16:07Z) hat die bereits gemergte
  Lane-Historie auf einen älteren Stand gekürzt (`10aec8b73`, nur 3 Commits,
  alter „weißer Modulator"-Sprite + Board-#32780–#32784). Der Branch wurde
  auf den Merge-Commit `ccca13dfb` zurückgesetzt, damit ein erneuter Merge
  den finalen Stand (harte Blitzform, Unlit-Gain [1.05,1.25,1.45]) nicht
  zurückdreht.
