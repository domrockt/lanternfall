# Lane m11-proc-anim-palette-snap-fix — Emissive-Kanten-Fix im geteilten Palette-Snap (Glow-Augen-Rand)

**Auftrag:** Zwei dokumentierte Restpunkte derselben Ursache bündeln: (1) 1-px-Olivrand an
den vorstehenden Glow-Augen der Flieger (flieger-Lane „Offene Punkte": bat 44 px, crow 31 px,
Wolf-Referenz 33 px), (2) blobs-Lane-Anmerkung „Glow-AA-Rand" (mudling). Der Palette-Snap
(`+dither -remap`) quantisiert emissive-adjazente Anti-Aliasing-Kantenpixel ins Moor-Grün
statt auf die Warm-Rampe. **Board-Karten:** #16371 K1 (Fix) · #16372 K2 (Belege) ·
#16373 K3 (Abnahme) · #16374 K4 (Verifikation) · #16375 K5 (Doku). Versuch 2 (Versuch 1
brach vor dem Karten-Start ab, Board/Kommit-Historie belegen keine Vorarbeit).

## K1 — Fix im geteilten Palette-Snap (Commits fc3f2779, 6f4c4021)

**Root Cause (gemessen):** Der Remap mapt jeden Pixel auf die nächste Palettenfarbe (RGB-
Euklid). Die Anti-Aliasing-Blends an den Glow-Augen (Glow #ffeeb0 × dunkle Kopf-/Himmel-
fläche) haben Grautöne mit knappem Grün-Überschuss, für die **marsh/marshLight näher liegt
als jede Nacht-Schiefer-Stufe** — daraus wird der 1-px-Olivrand:
- Glow × Nacht (Kopf): Blends mit t≈0,2–0,35 → marsh (crow/bat/Wolf-Rand am dunklen Kopf),
- Glow × fog (Himmel): Blends mit t≈0,15–0,25 → marshLight (Rand „gegen den hellen Himmel",
  Mustererkenntnis 7 der flieger-Lane),
- Glow × mossDark (mudling-Kuppe): Blends mittleren t → marshLight (blobs-„Glow-AA-Rand").

**Fix (in allen 3 Probe-Skripten konsistent, `scripts/m11-wolf-proc-probe.mjs`,
`scripts/m11-proc-anim-blob-probe.mjs`, `scripts/m11-proc-anim-flyer-probe.mjs`):**
Nach dem Remap werden deterministisch genau diese Pixel umgebettet:
1. gesnapptes Pixel ∈ Grün-Familie (mossNight/mossDark/marsh/marshLight),
2. UND 8-nachbarschaftlich an ein Glow-Pixel (#ffeeb0),
3. UND Vor-Snap-Wert warm-dominant (**g−r ≤ 12** — Glow×Nacht/Himmel-Blends haben g−r ≤ 12,
   reines Körper-Grün hat g−r ≥ 16),
4. → nächste Warm-Rampe-Farbe (emberShadow..glow) zum **Vor-Snap-Wert** (vor dem Remap
   gesichert, P6-Pipeline über ImageMagick).

Alle übrigen Pixel bleiben **bitgleich** mit dem reinen Remap (Silhouetten-Regel).
**Rezepte (`assets/recipes/enemies/*-prop.json`) unverändert** — der Defekt war, wie die
flieger-Lane belegte, rezeptseitig nicht sauber lösbar.

**Schwellen-Lernkurve (2 Mess-Iterationen, belegt):** Wächter 1 (`r ≥ g`) ließ die dunklen
Glow×Nacht-Blends (g−r 0–7) liegen (crow frame 2 noch 4 Restpixel); Wächter 2 (`g−r ≤ 8`)
ließ die Glow×Himmel-Blends (g−r 7,5–12) liegen — beides per Pixelanalyse belegt, dann
Wächter 3 (`g−r ≤ 12`) messbar randfrei. Körpergrün-Schutz bleibt intakt (mudling-Marsh-
Blends mit g−r > 12 bleiben grün, slime 0 fixierte Pixel = bitgleich).

## K2 — Belege regeneriert (Commit 6f4c4021)

Probe-Läufe crow/bat + slime/mudling auf der Intel-iGPU (`ANGLE (Intel, Mesa Intel(R)
Graphics (RPL-S), OpenGL ES 3.2)`, kein SwiftShader), 0 JS-Fehler. Wolf-Probe nicht neu
gerendert (eigene gemergte Lane, fremde Abnahme-Shots) — nur der Code-Konsistenz halber
gefixt. Belegstruktur:

- Vorher-Kopien zuerst gesichert: `~/games/.evidence/m11-proc-anim-palette-snap-fix/before/`
- Nachher + Zoom-Paare (Augen-Region, 4× nearest, oben=vorher/unten=nachher):
  `~/games/.evidence/m11-proc-anim-palette-snap-fix/after/` (`paar-*.png`)
- Probe-Evidence-JSONs (Renderer-String, fixierte Pixel je Datei):
  `~/games/.evidence/m11-proc-anim-flieger/m11-proc-anim-flieger-probe-evidence.json`,
  `~/games/.evidence/m11-proc-anim-blobs/m11-proc-anim-blobs-probe-evidence.json`
- Abnahme-Shots im Repo: `shots/abnahme/m11-proc-anim-flieger-*`, `shots/abnahme/m11-proc-anim-blobs-*`

Messwerte je Typ (Grün-Pixel 8-nachbarschaftlich an Glow, über 4 Frames):
| Typ | vorher | nachher | fixierte Pixel/Frame (byte-diff/3 = exakt) |
|---|---|---|---|
| crow | 27–31 | **0** | 27–32 |
| bat | 38–44 | **0** | 38–44 |
| slime | 0 | 0 | 0 (bitgleich) |
| mudling | 28–78 | **0** | 28–78 |

**Silhouetten-Regel belegt:** Pixel-Diff vor/nach = exakt 3 × fixierte Pixel je Frame
(nur RGB der Randpixel, keine Positions-/Geometrie-Änderung). GIF-Delay crow/bat bleibt
**12 cs/Frame** (Regression aus dem flieger-FAIL nicht zurückgebaut); blob-GIF-Delays
130/170 cs wie gemergt.

## K3 — Abnahme

**art-director (2026-11-29): PASS — crow 5/5, bat 5/5, slime 5/5, mudling 4/5** (Schwellwert
≥ 4 je Typ). Kernkriterium „kein Oliv-/Grün-Rand an den Glow-Augen sichtbar" je Typ in allen
4 Frames mit 8×-Crops bestätigt; Warm-Rim liest sich als Glow-Falloff (mudling: Rim liegt auf
dem dunklen Navy-Gesichtspanel, nicht am grünen Körper); Silhouette/Toon-Licht/Schatten
unverändert. Beobachtung (nicht blockierend, keine Korrektur nötig): Rust-Rahmen am rechten
Mudling-Auge minimal dominant, bei 1× subtil. Muss/nachbessern: nichts.
**Palette-Check:** 16/16 Frames off-palette NONE (0 Pixel außerhalb der 32 Palette).
**Kontrolleure:** reviewer (Code-Fix) + art-director (Grafik) — Urteile in den Karten-Notizen.

## K4 — Verifikation

- `npx vitest run tests/crow-bat-proc.test.ts` → **17/17 grün** (Datei seit b8640292
  unverändert; die „21 Tests" aus dem Briefing waren die Zählung der flieger-Lane-Doku,
  vitest meldet 17 parametrisierte Fälle — ehrlich dokumentiert statt nachgeguckt).
- Full-Suite `npm test` → **272 Dateien / 2914 Tests grün**; `npx tsc --noEmit` rc=0;
  `npm run build` rc=0 (445 ms).
- iGPU-Renderer-String im Beleg (`k4-verification.json`), kein SwiftShader.

## K5 — Doku-Auswirkung

- flieger-Lane „Offene Punkte": Olivrand-Punkt abgehakt (→ gelöst durch diese Lane).
- blobs-Lane: „Glow-AA-Rand"-Anmerkung im Muster-Kapitel ergänzt.
- Mustererkenntnis für künftige Probe-Skripte (Neue Probe-Skripte kopieren den Snap-Block
  EINSCHLIESSLICH `fixEmissiveEdgePixels` — nicht mehr den nackten Remap).

## Offene Punkte

- Mudling-Rust-Rim rechts minimal dominant (art-director 4/5, „bei 1× unkritisch — keine
  Korrektur nötig"). Falls je Auge asymmetrische Rim-Stärke stört: Hebel wäre per-Auge-
  Glow-Falloff im Renderer — nicht diese Lane.
- Der Wolf behält den alten Rand in den gemergten Belegen (Rand dort 33 px); sein Probe-
  Skript ist gefixt — bei der nächsten Gelegenheit, die Wolf-Belege ohnehin anzufassen,
  einfach neu rendern (kein eigener Bedarf).
