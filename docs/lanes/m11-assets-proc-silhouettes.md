# Lane m11-assets-proc-silhouettes — Rezept-Silhouetten-Korrektur wolf/slime/crow + Schmiede-Re-Render

Stand: 2026-11-29. Owner: asset-smith (Nora), Kontrolleure: art-director, commit-gate.
Bedarfsmeldung aus m11-render3d-billboard-atlas K5-Abschluss (art-director Runde 1,
Punkte 2/3/4/6): Wolf-Front/Back-Beine falsch, Slime rendert als grüne gerahmte Paneele
statt Blob, Crow-Seitenreihen vertauscht. Debug-Beweise:
`~/games/.evidence/m11-render3d-billboard-atlas/` (atlas-block-*.png, zoom-*.png).

Board: #18152 (K1), #18153 (K2), #18154 (K3), #18155 (K4), #18156 (K5).
**Renderer/Shader UNBERÜHRT** (billboards.ts/sprites.ts bleiben fremden Claims
vorbehalten) — nur Rezepte + Probe/Test/Doku. Belege: `~/games/.evidence/m11-assets-proc-silhouettes/`.

## K1 — Wolf-Rezept Front/Back-Beine (#18152, Commit be426d34)

Befund: in den Seitenreihen des Atlas-Blocks lasen sich die Beinpaare als mittelbändig
(Front-Beine z 0.26 / Hint-Beine z -0.28 bei 0.68 m Korpuslänge — zu nah an der Mitte).
Korrektur in `assets/recipes/enemies/wolf-prop.json`:
- Front-Beine an klarer Front-Position: offset/pivot z **0.30** (Korpus-Frontkante 0.32)
- Hint-Beine hinten: z **-0.32** (Korpus-Rückkante -0.36)
- Pivots exakt synchron zu part-offsetM (Bake-Match `kindOf` in sprites.ts vergleicht x/z bitgleich)
- Phasen-Doku ergänzt: Diagonal-Paare (frontLeft+hindRight gegen frontRight+hindLeft),
  Block-Reihe 3 = gespiegelte Reihe 1 (Shader-Flip), Phasen damit richtungsunabhängig paarweise synchron.
Geprüft: tests/wolf-proc.test.ts 6/6, tsc, build, Full-Suite (1 bekannter sim-parity-Flake, Retry grün).

## K2 — Slime-Rezept Blob-Lesbarkeit (#18153, Commit d711b6d6)

Befund: "grüne gerahmte Paneele statt Blob-Pyramide" — das Grün war der **Mock-Fallback-Block**
(atlas-block-mock.png: grüne gerahmte Paneele), das Panel-Lesen riskierte zusätzlich der
kistenartige Stufen-Körper. Korrektur: **Schmiede-Prompt** (`description`) im Rezept positiv als
EIN gerundeter Blob gefasst (3 Kuppel-Stufen, fogBlue/blueGrey-Farbwörter explizit, Glow-Augen
am Mittel-Tier) + Verbots-Klauseln `no rectangular panels, no framed or bordered shapes`.
Forge-Felder `name/move:walk/px:512/dirs:8/frames:8/elev:35` ergänzt. Keine Code-Änderung.

## K3 — Crow-Rezept Seitenreihen (#18154, Commit 366f0775)

Befund: "Seitenreihen vertauscht (Links/Rechts-Flügel)". Wurzel im Rezept: die Flügel-Notiz
behauptete "Renderer negiert links" — tatsächlich negieren sprites.ts UND die approbierten
Probe-Skripte (m11-proc-anim-flyer-probe.mjs: "Renderer negiert beide Seiten gleich, sonst
Doppel-Spiegelung") **beide Seiten gleich**. Eine nur-links-Negation invertiert die linke
Flügel-Phase und vertauscht optisch Links/Rechts. Korrektur:
- Flügel-Konvention im Rezept korrigiert (wingLeft = -wingRight bitgleich je Frame, Renderer
  negiert beide Seiten gleich)
- Seitenreihen-Ordnung dokumentiert: Reihe 1 (Kamera +x) = rechte Körperseite, Blick nach
  LINKS, naher Flügel wingRight; Reihe 3 = gespiegelte Reihe 1 (linke Seite, Blick RECHTS)
- Schmiede-Prompt ergänzt (wie K2).
Geprüft: tests/crow-bat-proc.test.ts 17/17, tests/render3d-billboard-atlas.test.ts 14/14.

## K4 — Gestaffelte Schmiede-Submits (#18155, Commit a651f43c)

Queue-Check vor jedem Submit, `wait --timeout 600` (kein Blockier-Wait > 600 s), EIN Job aktiv
(nach m11-enemies-humanoid-16-r2, deren 2. Pass war abgeschlossen, Queue/running leer).

| Typ | Job-ID | Status | Dauer | Belege |
|---|---|---|---|---|
| wolf | 20261129-070641-wolf-9323 | **FAILED NOT_ANIMATED** | ~120 s | `~/games/.evidence/m11-assets-proc-silhouettes/wolf/wolf-failed.json` |
| slime | 20261129-071006-slime-4459 | done | 280 s | `~/games/.evidence/m11-assets-proc-silhouettes/slime/` (contact/albedo/normal/result) |
| crow | 20261129-071541-crow-b030 | done | 226 s | `~/games/.evidence/m11-assets-proc-silhouettes/crow/` |

**INFRA-Befund (gemeldet, kein zweiter Submit — Submit-Disziplin eingehalten):** der Wolf
failt mit `NOT_ANIMATED: Preset moves are for humanoids only for now: four-legged and other
creatures can be rigged, not animated` (AssetFurnace-Antwort, Schritte picture/model/finished/
rigged fertig). Vierbeiner sind in der Schmiede NICHT animierbar — deckt die Grenze in
`Wissen/Asset-Schmiede.md` ("Auto-Rig nur Menschenähnliche; Vierbeiner/Flieger brauchen einen
eigenen Weg") zu. Hebel liegt beim Lead/forge_worker (eigener Rig-Pfad), nicht im Rezept.
Der Wolf ist daher über den Runtime-Bake-Kontaktbogen (K5-Probe) belegt — derselbe Weg, den
die Billboard-Atlas-Lane im Spiel nutzt.

Überraschung: slime und crow wurden erfolgreich animiert (walk) und liefern 8×8-Sheets.

## K5 — Probe + Test + Kontaktbögen + Abnahme (#18156, Commit e3df9383)

- `scripts/m11-proc-silhouette-probe.mjs`: rendert die dist/render3d-Page headless (Playwright,
  `--use-angle=gles-egl`), liest Status + Atlas-Canvas (DataTexture → in-page Canvas → PNG) und
  schneidet je Typ den 512²-Klassen-Block aus dem kombinierten Atlas — Zuschnitt bitgleich zu
  `atlasCellOrigin` (sprites.ts). **iGPU-PASS**: Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)` (kein SwiftShader), 3/3 Klassen gebacken, 0 Mock-Rest,
  `~/games/.evidence/m11-assets-proc-silhouettes/probe.json`.
- Kontaktbögen: `shots/abnahme/m11-proc-silhouettes-{wolf,slime,crow,atlas}.png` (4 Richtungs-
  Reihen × 4 Frames à 128²) + Kopien in `~/games/.evidence/m11-assets-proc-silhouettes/`.
- `tests/proc-silhouette.test.ts` (15 Tests): Rezept-Schema (Schmiede-Felder px 512/8 dirs,
  Tri-Budget), Pivot-Part-Bindung bitgleich (Beine/Schwanz per offset x/z, Flügel per
  name+colorRole — der echte `kindOf`-Vertrag), Befund-Korrekturen als Assertions (wolf
  Front-Position/Diagonal-Paare/Passing-Frames, slime Blob-Prompt + Kuppel-Stufen +
  Volumen-Erhalt, crow Flügel-Spiegel-Convention + Reihen-Doku), Atlas-Zuschnitt bitgleich
  (planAtlasBlocks 3+1 → 2 Blöcke/1024², exakte Zell-Ursprünge).
- Full-Suite: 310 Dateien / 3321 Tests grün; tsc + build grün.

## art-director-Abnahme (Runde 2, 2026-11-29)

**Gesamturteil: PASS — 3/3 Typen ≥ 4/5 ("muss neu: nichts").**

| Typ | Note | Urteil | Beleg |
|---|---|---|---|
| wolf (Runtime-Bake) | 4/5 | PASS | Front/Hint-Beinpaare an korrekten Positionen, z-Zuordnung (0.30/−0.32) wirkt; Frontalansicht okkludiert Hinterbeine korrekt. 2-Pose-Verdacht Frames 1/3 testlich widerlegt (tests/proc-silhouette.test.ts: `frames[1].frontLeft = -frames[3].frontLeft`, ±6° gegenläufig). |
| slime (Bake) | 4/5 | PASS | Befund "gerahmtes Paneel" behoben — gestufte Kuppel ohne Rahmen; Seitenreihen-Augen-Okklusion korrekt (Reihe 1 links, Reihe 3 rechts). |
| crow (Bake) | 4/5 | PASS | Seitenreihen-Konvention sauber (Reihe 1 Blick links, Reihe 3 gespiegelt), synchroner Flap mit 4 distinkten Phasen. |
| slime (Schmiede 8×8) | 4/5 | PASS | Runder organischer Blob, kein Paneel-Rahmen. |
| crow (Schmiede 8×8) | 4/5 | PASS | Stärkstes Asset der Lane; auslieferungsnah. |

Wolf-Schmiede-Job (NOT_ANIMATED) wurde vom AD als INFRA-Befund bestätigt, nicht als Asset-Defekt
gewertet. Nicht-blockierende Nachbesserungen (Folge-Lane/Politur, hier bewusst NICHT anfasst —
Mess-/Politisierungs-Loop-Regel): wolf Beindruckdicke + Schnauzen-Block im Seitenprofil;
slime 1-px-Ecken-Abschrägung an den Kuppel-Stufen + Rand-Auge 1 px nach innen;
crow Frontal-Flügel 2 px breit + Seiten-Flügelkante 1 px Stufe; Downscale-Check der
Schmiede-Sheets auf Halbton-Pixel beim Billboard-Einsatz.

## Offene Punkte (nicht in dieser Lane)

- **Schmiede-Vierbeiner-Rig** (Lead/forge_worker): NOT_ANIMATED für wolf — vierbeinige/sonstige
  Kreaturen brauchen einen eigenen Animations-Preset-Pfad. Bis dahin ist der Runtime-Bake aus
  den Prop-Rezepten der Render-Weg für wolf (und die anderen 10 Nicht-Humanoide).
- Slime-Schmiede-Sheet liest sich als Blob mit Arm-Flossen (walk-Rig) — falls der Lead den
  Forge-Weg für den Slime will, wäre eine 2. Prompt-Runde nötig (Blob OHNE Gliedmaßen-Rig).
- Facings/Directions-Finalisierung bleibt bei m11-render3d-sim-bind (wie im Atlas-Lane-Doku).
