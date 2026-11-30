# Lane m11-render3d-sight-hidehero

Bedarf (requests.md 2026-11-30, aus Lane m11-render3d-wisp-ruinen-anker K4 /
Offener Punkt 1): Der sight-lookat-Hook framet das Ziel-Prop korrekt, aber der
Held (Billboard am Sicht-Anker) verdeckt den Ankerpunkt im Closeup —
AD-FAIL 2/5 auf dem Kontaktbogen "Prop + Effekt" (3 Framing-Versuche dort
dokumentiert). Diese Lane: den Held im Sight-/Probe-Pfad versteckbar machen
(?sightHideHero=1), Spielverhalten unverändert.

Karten: #24193 K1 Vorher-Beleg · #24194 K2 Option · #24195 K3 Nachher + Tests.

## K1 — Vorher-Beleg (#24193)

Probe: `scripts/m11-sight-hidehero-probe.mjs --label vorher` (OHNE flock — nur
Screenshots/Geometrie, keine FPS). **Eingefroren nach Supervisor-Steuerung**
(Seed fix, EIN Frame je Anker, roher Messwert, kein Route-Mocking):

- Setup: Mock-Entry `?res=host&mock=1` (deterministisch), `sight.setPose`
  am LOOK-AT-ZIEL − 1 m kameraseitig (dieselbe Quelle wie die Kamera —
  samples; die ruinAnchors-Koordinaten des details-Layers weichen davon
  ~2,5 m ab, erster Setup-Versuch lieferte den Held am Bildrand statt am
  Anker), closeup + `sight.setLookAt(Rezept)`.
- Rezept-Mapping gepinnt (PROP_GLB_BINDINGS): ruin_statue→ruinen-statue,
  ruin_well→ruinen-brunnen, ruin_stairs→ruinen-treppe,
  ruin_fallen_arch→ruinen-bogen-gestuerzt. (Die Vorher-Lane rief setLookAt
  mit der TypeId auf — löste zu null auf → Kamera blieb auf der Spieler-Pose;
  das war ihr Framing-Fehler.)
- **Messwert (gepinnt):** Held-Überdeckung des Anker-Fensters in % —
  HeroBillboard-Quad (1×1, uniform skaliert → quadratisch, Seite
  s = heightFrac × 720 px aus dem kamera.hero()-Hook) mittig im Frame,
  Anker-Fenster = zentrales 512×288 (40 % × 40 % von 1280×720);
  heroCoverPct = Fläche(Quad ∩ Fenster) / Fensterfläche × 100.

**Ergebnis Vorher (Seed fix, 1 Frame je Anker):**

| Anker | Rezept | heightFrac | heroCoverPct |
|---|---|---|---|
| ruin_well | ruinen-brunnen | 0.393 | **54.37 %** |
| ruin_statue | ruinen-statue | 0.399 | **56.10 %** |
| ruin_fallen_arch | ruinen-bogen-gestuerzt | 0.392 | **54.00 %** |
| ruin_stairs | ruinen-treppe | 0.395 | **54.76 %** |

Der Held (+ Laternen-Glow) verdeckt in allen 4 Closeups die Anker-Mitte —
deckt den AD-Befund („Held verdeckt den Ankerpunkt", Ruine nicht erkennbar).

- Anker→Cluster-Zentrum bitgleich zur Vorher-Lane (wisp-ruinen-anker-after.json):
  0.355 / 0.481 / 0.418 / 0.338 m — Band „0,34–0,48 m" unverändert (Gate:
  Bitgleichheit ±0.001 m).
- Renderer: ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) —
  kein SwiftShader. 0 JS-Fehler.
- Belege: `~/games/.evidence/m11-render3d-sight-hidehero/sight-hidehero-vorher.json`
  + Belegframes/Zooms im selben Verzeichnis.
- Abnahme-Bilder (git): `shots/abnahme/m11-sight-hidehero-vorher-<typ>.png`,
  `-<typ>-zoom.png` (3× nearest) + `m11-sight-hidehero-vorher-kontaktbogen.png`
  (2×2, nearest).

Probe-Iterationen (ehrlich): 4 Edits am Skript vor dem ersten grünen Lauf
(2 Hook-Pfad-Bugs — Hero-Hook lebt im kamera-Namespace, Fenster-Args —,
1 Gate-Pin auf Bitgleichheit statt Rundungsband, 1 Pose-Quelle auf das
Look-at-Ziel). Danach eingefroren; der Lauf ist deterministisch reproduzierbar.
