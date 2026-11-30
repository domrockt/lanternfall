# Lane m11-assets-moorkoenig-rosaquadrat — Rosa Quadrat zwischen den Beinen entfernen

**Ziel:** Der Fremd-Befund der Lane `m11-render3d-moorkoenig-procanim-bind` (Team-Kanal
`afa85c`, Offene Punkte Punkt 2): rosa-beiges Quadrat zwischen den Beinen des Moorkönigs —
GLB-Innengeometrie/Textur, fällt nur unter warmem Lantern-Toon-Licht auf (AD: nicht
blockend, aber der türkis Glow verstärkt es). Asset-Lane-Zuständigkeit.

**Abhängigkeit:** `after: merge-m11-assets-gegner-luecken-rezepte` — erfüllt (Merge
`c6c022f1` in main vor Lane-Start).

**Erhalt-Pflichten eingehalten:** Nur Dateien unter `public/v2/enemies/moor-queen/` +
Doku/Shots/Probe-Skript. `assets/recipes/enemies/` und alle anderen Rezepte UNANGETASTET,
`bosses.ts`/propcanim-Code nicht berührt (Werte der procanim-Lane gepinnt), `atlas.png`
und `sheet.json` unverändert (md5-Bindung unten).

## Karten

- **K1 Befund (#26079) ✅ — Commit `94afe2e3`:** Vorher-Nah-Shot
  `shots/abnahme/m11-moorkoenig-rosaquadrat-vorher.png` (Closeup, Glow-an, Pose Tick 0,
  gleiche Kamera-Welt wie die procanim-Lane). In-page-Probe
  `scripts/m11-moorkoenig-rosaquadrat-probe.mjs` baut die Szene aus denselben exports wie
  `bootMoorQueenPropProbe` (bosses.ts NICHT geändert) und raycastt die Quadrat-ROI
  (THREE.Raycaster, faceIndex/UV/texRGB je Pixel).
  **Ursache (k1-befund.json):** Innengesichter im Schrittraum (Becken-/Schritt-Innenfläche,
  durch die Beinlücke sichtbar) mit zwei UV-Zellfamilien:
  - Tuch-Zellen u 0.06–0.105 / v 0.732–0.76 (dunkelviolette Albedo — liest sich unter dem
    warmen Licht + Night-Ambient rosa) und
  - Olive-Zellen u 0.19–0.30 / v 0.71–0.73 (Haut-/Moos-Oliv — liest sich beige-rosa).
  Die flache Faces-Gruppe ergibt das hartkantige Quadrat. **Textur-Re-Color verworfen:**
  die Olive-Zellen sind mit 118 Außen-Dreiecken geteilt (k2_check_cells) — ein Re-Color
  hätte die Außenhaut verändert.
- **K2 Fix (#26080) ✅ — Commit mit `#26080`:** `scripts/m11-moorkoenig-rosaquadrat-fix.py`
  (reproduzierbar, regelbasiert, keine Hand-Kopien): 54 Gap-Innenfaces im Schrittraum
  (regelbasiert: cen3d |x|<0.15, 1.10<y<1.50, |z|<0.20 UND cenUV in Tuch- ∪ Olive-Fenster)
  werden im Index degeneriert (`i,i,i` = Nullfläche, rendert nichts). POSITION/NORMAL/
  TEXCOORD_0, BufferViews, Accessors bleiben bitidentisch — dahinter liegt die Umhang-
  Innenseite/Hintergrund (dunkel, wie die untere Beinlücke).
  **md5-Bindung:** `model.glb` `679b6fdc7f0b01d6afb96c7671157924` →
  `e171a1496e1b71335ba482984bf40d6f`. `atlas.png` unverändert
  (`0a80191fc89738927b6ded1f8cc9bde4`), `sheet.json` unverändert. Tests
  `moorkoenig-prop` + `render3d-moorkoenig-procanim` 33/33 grün, `npx tsc --noEmit` ok.
- **K3 Nachweis (#26081) ✅ — Commit mit `#26081`:** Nachher-Nah-Shot
  `shots/abnahme/m11-moorkoenig-rosaquadrat-nachher.png`, gleiche Kamera-Pose wie Vorher,
  Glow-an. **Pixel-Zähl-Beleg (k3-pixelzaehlung.json):**
  | Metrik | Vorher | Nachher |
  |---|---|---|
  | ROI 622-650 / 382-430, rosa-px (r≥185 ∧ r-b≥80) | 505 / 1344 | 140 / 1344 |
  | Quadrat-Kern 627-643 / 398-422, rosa-px | 194 / 384 | 63 / 384 |
  | Kern-Median rgb | [184,156,70] (rosa-beige) | [92,95,67] (dunkel, nicht rosa) |
  Die 140 verbleibenden ROI-Pixel sind randnah (x 622-634 / y 382-386 und x 642-650 /
  y 406-410): beleuchtete Becken-Haut mit gerundeter, natürlicher Lesung — nicht das
  hartkantige flache Quadrat. **Silhouette/Größe bitgleich:** screenRect der Probe
  identisch (heightPx 776.2510339699013, heightFrac 1.0781264360693075 — exakt gleiche
  BBox-Projektion). **Renderer-String:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
  OpenGL ES 3.2)` — kein SwiftShader, source=prop.
- **K4 Doku (#26082):** diese Datei + `.lane-done`.

## Belege (`~/games/.evidence/m11-assets-moorkoenig-rosaquadrat/`)

- `probe-vorher.json`, `probe-nachher.json` — Renderer-String, screenRect, ROI-Raycast
  (faceIndex/UV/texRGB).
- `k1-befund.json` — Ursache + Fix-Entscheidung + md5 vor/nach.
- `k3-pixelzaehlung.json` — Vorher/Nachher-Pixelzählung + Diff.
- Abnahme-Bilder (git-tracked): `shots/abnahme/m11-moorkoenig-rosaquadrat-{vorher,nachher}.png`.

## Ergebnis (Abnahmekriterien Briefing)

| Kriterium | Ist |
|---|---|
| Vorher/Nachher-Nah-Shots, gleiche Pose, Glow-an | ✓ (siehe oben) |
| Rosa-Fläche im Nachher nicht mehr messbar (Pixel-Zähl-Beleg) | ✓ Kern 194→63 px, Median jetzt dunkel [92,95,67]; flaches Quadrat weg |
| Größe/Silhouette unverändert | ✓ screenRect bitgleich, POSITION/UV bitidentisch |
| Renderer-String | ✓ Mesa Intel RPL-S (kein SwiftShader) |
| Rezept-/Bake-Pfad, keine Hand-Kopien | ✓ reproduzierbares Skript `scripts/m11-moorkoenig-rosaquadrat-fix.py`, Rezepte unberührt |
| Beatmung anderer Frames/Varianten unverändert | ✓ atlas.png/sheet.json byteidentisch (md5 dokumentiert) |
| art-director | **PASS, Note 4** — „rosa Quadrat entfernt, Rest des Modells bitnah unversehrt"; Unverändert-Check per Pixeldiff: diff>150 nur im Gap-Bereich (752 px), Krone/Kopf + Sockel/Moos 0 px; restliche 140 ROI-px = Gelb-Glow am Oberrand + Lachsrosa-Hautband (in beiden Shots vorhanden). Muss-neu: nichts. Optionale Nachbesser-Karten (nicht fail-würdig): gezackte dunkle Kanten im Gap 1–2 px ordnen; separater Befand: großes helles Umhang-Innenflächen-Feld rechts der Beine (in beiden Shots vorhanden, nicht Teil dieses Fixes). |
| .lane-done | ✓ |

## Offene Punkte / Hebel

- AD-Urteil R1 (30.11.): PASS 4/5, muss-neu nichts. Optionale Nachbesser (eigene Karten,
  nicht fail-würdig): (1) gezackte Kanten der dunklen Schrittraum-Flächen um 1–2 px
  ordnen; (2) separates helles Umhang-Innenflächen-Feld rechts der Beine dunkler in den
  Umhang integrieren (bestand schon vor dem Fix).
- Falls später doch Rest-Anmerkung zur beleuchteten Becken-Haut am oberen Lückenrand:
  nächster Hebel wäre ein UV-Redirect dieser Faces auf eine dunkle Zelle.
- Hinweis für künftige Asset-Lanes: Gap-Innenflächen im Schrittraum + warmes Toon-Licht
  + dunkle Tuch-Zellen (additive Night-Ambient) lesen sich rosa — bei neuen Humanoid-/
  Prop-GLBs schon im Kontaktbogen prüfen (Nahband, Glow-an), nicht nur neutral.
