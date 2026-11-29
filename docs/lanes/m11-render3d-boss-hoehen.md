# Lane m11-render3d-boss-hoehen — Boss-Welthöhen 2,4–3,0 m (K1–K5)

**Briefing:** Dom/Claude 2026-11-29, ~12:20Z. **Verbindliche Entscheidungsgrundlage:**
Claude 2026-11-29 **12:15Z** im Auftrag Doms (coding-brain/Lead/Fragen an Dom.md,
Eintrag „Dora: Zielbild-Bänder“, Antwort-Zeilen):

> (b) Die Bänder gelten für die 1,1-m-Normalklasse; andere Klassen skalieren
> proportional zu ihrer Welthöhe (Band = 6–8 % × heightM/1,1). Große Gegner
> (lich, abom, golem) DÜRFEN größer wirken — das ist gewollt, kein Fehler.
> (a) Bosse müssen dominieren: Boss-Welthöhen auf 2,4–3,0 m anheben
> (moor_queen ≥ 2,44 m …), keiner unter 15 % Bildhöhe, Kontaktschatten und
> Atlas-Zelle mitziehen. Kamera bleibt beim gemessenen Kompromiss
> (dist ~25, Sichtfeld ~19,7 m). Zielbild-Regel 09:45Z ist hiermit präzisiert.

Karten: #20299 K1 · #20300 K2 · #20301 K3 · #20302 K4 · #20303 K5.

## K1 — Ist-Messung (Commit 60d5d4f4, #20299)

Probe `scripts/m11-boss-hoehen-probe.mjs` am echten Game-Entry
(`src/render3d/index.html?sim=bind&res=host&probe=1`), alle 6 Bosse via
Debug-Spawn (Slots 0–5), Stichproben über ~2 s je Viewport.

**Beleg:** `~/games/.evidence/m11-render3d-boss-hoehen/ist.json` (+ `ist-1280x720.png`,
`ist-960x540.png`), Probe rc=0, PASS, **0 JS-Fehler**,
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein SwiftShader).

1280x720, dist ~25 (Framebuffer lowRes 1280x720):

| Boss | Welthöhe Ist (WORLD_HEIGHT_M) | Bildhöhe-% gemessen (med) | camDist med |
|---|---|---|---|
| moor_queen | 1,75 m | **10,72 %** (Band-Verletzung) | 25,0 m |
| bone_lord | 3,0 m | 19,14 % | 25,0 m |
| pale_shepherd | 3,0 m | 19,14 % | 25,0 m |
| bell_golem | 2,5 m | 15,09 % | 23,1 m |
| coven | 3,0 m | 16,98 % | 21,4 m |
| hollow_king | 3,0 m | 15,34 % | 21,0 m |

→ Bestätigt das gemeldete Abbruchkriterium: nur moor_queen verletzt das
Boss-Band 15–25 % (10,72 %); ~6,38 %/m bei dist 25.

## K2 — Fix: WORLD_HEIGHT_M auf 2,4–3,0 m (Commit 4de3060c, #20300)

`src/render3d/bosses.ts` Z. 64: Entscheidungsbeleg (Claude 12:15Z) im Kommentar,
Werte (Korridor 2,4–3,0 m, nicht alle exakt gleich — Boss-Mix bleibt erkennbar):

| Boss | vorher → nachher | Bildhöhe-% Soll (gemessen, soll.json) |
|---|---|---|
| moor_queen | 1,75 → **2,6** (≥ 2,44 ✓) | 16,37 % @ 25,0 m |
| bell_golem | 2,5 → **2,7** | 16,41 % @ 23,1 m |
| coven | 3,0 → **2,8** | 15,71 % @ 21,4 m |
| pale_shepherd | 3,0 → **2,9** | 18,44 % @ 25,0 m |
| bone_lord | 3,0 (bleibt) | 19,14 % @ 25,0 m |
| hollow_king | 3,0 (bleibt) | 15,32 % @ 21,0 m |

**Beleg Soll-Messung:** `~/games/.evidence/m11-render3d-boss-hoehen/soll.json`
(+ `soll-1280x720.png`, `soll-960x540.png`), Probe rc=0, PASS, 0 JS-Fehler,
Mesa Intel RPL-S. Alle 6 Bosse ≥ 15 % und ≤ 25 % bei dist ~25 ✓, alle
Welthöhen im Korridor 2,4–3,0 m ✓.

- Mesh-Scale folgt automatisch (`heightM` → `mesh.scale`, bosses.ts Z. 1083) —
  von `render3d-boss-presenz`/`-stage`-Tests gepinnt (scale = worldHeightM), grün.
- Kontaktschatten folgt automatisch (`heightM × 0,55`, Z. 1088/1098). Plausibel:
  Schatten-Durchmesser 0,55 × heightM bleibt innerhalb der quadraten
  Billboard-Breite (= heightM, PlaneGeometry 1×1) — Schatten nie größer als der
  Bildbereich. Sichtprüfung soll-1280x720.png: Schatten lesbar, unter dem Boss.

## K3 — Verifikation + Testanpassung MIT Beleg (Commit 40123be0, #20301)

`tests/render3d-kamera-zielbild.test.ts`:

- **Boss-Band 15–25 % je Boss** (alle 6, `h < 3 continue` entfernt): zusätzlich
  Welt-Korridor-Clamp 2,4–3,0 m je Boss. Grenzänderung im Testkommentar belegt
  („Claude 2026-11-29 12:15Z“) — **kein stiller Fix** (Lehre 11:33).
- **Nicht-Boss-Bänder auf proportional 6–8 % × heightM/1,1** umgestellt: trifft
  voidcaller 1,35 m (Band 7,36–9,82 %, Ist 8,2 %), lich 1,4 m (7,64–10,18 %,
  Ist 8,51 %), abom 1,5 m (8,18–10,91 %, Ist 9,12 %), golem 1,6 m (8,73–11,64 %,
  Ist 9,72 %). Die > 8 %-Werte sind **gewollt** (Claude 12:15Z: „DÜRFEN größer
  wirken“); die Ist-Messung bleibt als Regressions-Wächter gepinnt.
- alter moor_queen-Wächter (10,63 % Modell) ersetzt durch: 2,6 m → Modell
  15,8 %, ≥ 15 %; gemessen 16,37 % (soll.json).
- Band „Held“ (8–10 %) und „kleine Typen“ (≥ 4 %) unverändert (eigene
  09:45Z-Bänder, von der Präzisierung nicht betroffen).

`npx tsc --noEmit` rc=0; `npm test` **354 Dateien / 3773 Tests grün** (rc=0,
Log `~/tmp/m11-render3d-boss-hoehen-k3-full.log`).

## K4 — Atlas-Zellen-Check (nur messen + melden, Commit dieser Doku, #20302)

Forge-Atlas-Zelle **CELL_PX = 96 px** (8×8, forge-Manifest 96 px/8×8, gepinnt in
bosses.ts Z. 617) vs. sichtbare Boss-Sprite-Pixelgröße im Framebuffer
(**lowRes fest 1280x720**, unabhängig vom CSS-Viewport — res=host/Quality-Cap,
Beleg soll.json spec.lowResW/H):

| Boss | Quad-Nennhöhe (NDC × 720) | sichtbare Pixel-BBox (hollow_king, nah) |
|---|---|---|
| moor_queen 2,6 m | 16,37 % → ~118 px | — |
| bone_lord/pale_shepherd ~2,9–3,0 m | 18,4–19,1 % → ~132–138 px | — |
| hollow_king 3,0 m @ ~23 m | ~134 px | **111 px** hoch × 201 px breit |

→ Boss-Quads messen ~**97–138 px** im 1280x720-Framebuffer vs. **96 px Zelle** =
Vergrößerung **1,0–1,4×** (nearest, nicht-ganzzahlig → leichte Pixel-
Größenvarianz innerhalb des Sprites; im Shot sichtbar, aber stimmig im
Pixel-Art-Look; keine Minimierung/Unschärfe).

**Urteil:** Bei der aktuellen Abnahme-Auflösung (720p-Framebuffer) bleibt die
96-px-Zelle **ausreichend** — kein Umbau in dieser Lane. Bei künftigen
Framebuffern > 720p (1080p: ~1,5–2,1×) wird die Zelle zum Engpass → Bedarf als
eine Zeile in `~/games/.dispatch/requests.md` eingetragen (Folge-Karte
Schmiede/Atlas 128 px/8×8; laufende Lane `m11-render3d-atlas-compress` ist
fremd und wurde NICHT beansprucht).

## K5 — Abnahme (dieser Commit, #20303)

- `npx tsc --noEmit` rc=0 ✓
- `npm test` grün (354/3773, rc=0) ✓
- Probe rc=0, 0 JS-Fehler, Renderer `Mesa Intel(R) Graphics (RPL-S)` ✓
- alle 6 Bosse ≥ 15 % Bildhöhe bei dist ~25 und Welthöhe 2,4–3,0 m
  (JSON-Beleg `~/games/.evidence/m11-render3d-boss-hoehen/soll.json`) ✓
- Sichtprüfung soll-1280x720.png: Bosse dominieren erkennbar, Schatten plausibel ✓
- main.ts NICHT angefasst (Kamera-Hebel unberührt: dist 25, fov 25 → Sichtfeld
  19,71 m, im Band 18–22 m) ✓; hero.ts/chest.ts nicht editiert (fremd-claimed;
  grep-Beleg: beide lesen eigene Konstanten HERO_WORLD_HEIGHT_M/CHEST_CELL_PX,
  nicht WORLD_HEIGHT_M/CELL_PX — Verhalten via bestehende Tests mitgeprüft, grün).

Offene Punkte: K4-Bedarf (Atlas-Zelle > 720p) liegt bei Dora (requests.md).

## Kontrolleure (2026-11-29, vor K5-Commit)

- **test-auditor: PASS** — tsc rc=0; Zielbild-Tests 9/9 (Boss-Band je Boss +
  Korridor, proportionale Bänder, Regressions-Wächter); Presenz/Stage/V2/Bind
  41/41 (Mesh-Scale = worldHeightM gepinnt); keine .skip/.only; geänderte
  WORLD_HEIGHT_M direkt abgedeckt, Mesh/Schatten folgen gepinnt.
- **reviewer: PASS** — Diff-Scope nur bosses.ts/test/probe/lane-doc/board.json
  (main.ts/hero.ts/chest.ts/src/data unangetasst); Werte im Korridor,
  Entscheidungsbeleg im Kommentar; Probe nur Lese-/Messpfad; Kamera-Hebel
  unverändert gepinnt. Hinweis: `separation-crowd.test.ts` flaky unter Last
  (einzeln 13/13 grün, Lane toucht keine Sim-/Separation-Dateien — unrelated).
  Nit (nicht blockierend): Kommentar-Messwert coven (15,71 % gemessen) vs.
  Modellwert ~17,0 % weichen per CAL-Kalibration ab — Test selbst konsistent.
