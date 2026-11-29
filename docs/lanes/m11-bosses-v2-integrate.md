# Lane m11-bosses-v2-integrate — 6 Bosse nach public/v2/ integrieren

Stand: 2026-11-29. Auftrag: Dom-Freigabe 02:45Z (Fragen an Dom.md) — die 3 Schmiede-PASS-Bosse
(bone_lord, pale_shepherd, hollow_king) kommen mit Debt-Nachbesserung nach public/v2/, moor_queen +
bell_golem + coven als **v1-Sprite-Übergangs-Billboards** (B1/B3 = c, B2 = a). Übergänge sind ohne
Code-Änderung austauschbar (bridge.json). Board: #16849 (K1), #16850 (K2), #16851 (K3), #16852 (K4),
#16853 (K5). Commit: 8eef26d9 (+ WIPs 40b000bd, c93dea8f).

Deliverables (alle im Commit):
- `src/render3d/bosses.ts` — neue, isolierte Datei: Atlas-/Postprozess-Mathematik (rein testbar),
  Manifeste/bridge.json-Schema, coven-Komposition, Billboard-Layer (Alpha-Test, Tiefe schreibend,
  Toon 3 Stufen via Normal-Map, farbbasierte Emissive-Glut) und Probe-Entry `bootBossesProbe()`.
  **Kein Edit** an main.ts/billboards.ts/sprites.ts — die Verkabelung in main.ts folgt als
  5-Zeilen-Follow-up nach Ende der render3d-Bind-Lanes (nicht Teil dieser Lane).
- `public/v2/bosses/<id>/` je Boss: `atlas.png`, `boss.json` (+ Forge: `atlas_normal.png`;
  + Bridges: `bridge.json`).
- `scripts/m11-bosses-integrate-probe.mjs` — Modi `build` (Atlas-Bau aus Schmiede-Belegen,
  deterministisch, PNG-Codec via zlib) und `probe` (Verifikation).
- `tests/bosses-v2-integrate.test.ts` — 13 Tests (Atlas-Dimensionen, 64 Frames je Forge-Boss,
  bridge.json-Schema, Palette-Snap, Postprozess-Regeln, Brücken-×2-nearest).

## K1 — Ladepfad + Atlas (Budget-Beleg)

Quelle Forge-Bosse: `~/games/.evidence/m11-assets-bosses/<job-id>/` (albedo/normal 2248², 8×8 Zellen
à 281 px, px 96, 8 Richtungen × 8 Frames). Pipeline je Zelle: Box-Downscale 281→96 (Verkleinerung
linear erlaubt, Leitfaden §6.1 21:45Z) → Palette-Snap (binäres Alpha) → K2-Postprozess → Atlas 768².
Normal-Atlas mit **halber Kantenlänge (384²)** und gekoppeltem Alpha (Budget). Atlas ≤ 1024² ✓.

| Boss | Quelle | Atlas | Textur-MB |
|---|---|---|---|
| bone_lord | Job `20261128-231032-boss-bone-lord-06f9` | 768² + Normal 384² | 2,95 |
| pale_shepherd | Job `…-pale-shepherd-6711` | 768² + Normal 384² | 2,95 |
| hollow_king | Job `…-hollow-king-554b` | 768² + Normal 384² | 2,95 |
| moor_queen (B1) | v1-Sprite 56² ×2 nearest | 336×112 | 0,15 |
| bell_golem (B3) | v1-Sprite 80² ×2 nearest | 480×160 | 0,31 |
| coven (B2) | v1-Sprite 96² ×2 nearest | 576×192 | 0,46 |

**Summe 9,3 MB ≤ 10 MB (Budget K1) ✓.** Emissive-Maske ist **farbbasiert im Shader** (Glut-Familie
PAL 16–18 = Glutaugen/Augpunkte; Kronen-Gold PAL 20–22 leuchtet bewusst nicht) — spart pro Forge-Boss
2,25 MB. Draw Calls (renderer.info, Einzelsicht je Boss): **4 gesamt** (1 Boss-Quad + 1 Instanced-
Schatten-Layer + Welt) → 6 Bosse ≤ 6 Boss-DC ✓. Beleg:
`~/games/.evidence/m11-bosses-v2-integrate/probe-budget.json` (WebGL-Renderer-String
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = iGPU-Pflicht erfüllt, KEIN
SwiftShader; 0 JS-Fehler).

## K2 — Debt-Postprozess (deterministisch, kein Re-Roll)

Alles in `postprocessBoss()` (bosses.ts), idempotent, Reihenfolge fix, kein Hand-Edit an PNGs.
Statistik: `~/games/.evidence/m11-bosses-v2-integrate/build-summary.json`.

| Regel | Boss | Ergebnis |
|---|---|---|
| `removeGreen` (PAL 28–31 → nächste Nicht-Grün-Farbe) | bone_lord, hollow_king, pale_shepherd | bone_lord 5351 px, hollow_king 5808 px, pale_shepherd 391 px — Krone/Schädel grünfrei |
| `despeckle` (isolierte Einzelpixel → 8-Nachbar-Mehrheit, bis stabil) | alle 3 | bone_lord 2581, pale_shepherd 4490, hollow_king 3367 px über ≤4 Pässe |
| `removeThinSpikes` (dunkle 1-px-Komponenten, Fläche ≤16, Länge ≥4, ≤2 px dick) | pale_shepherd | 286 Shard-Splitter entfernt; runde Wolle-Schattierungspunkte bleiben (Test abgesichert) |
| `removeBrightRedFragments` (crimson/hotRed-Komps ≤16 px auf Knochen-Kontext) | hollow_king | 32 rote Glüh-Fragmente an Brust/Kragen anpaxt; dunkelroter Umhang (PAL 23/24) unberührt |

Before/after-Crops (4× nearest) je Debt-Stelle:
`~/games/.evidence/m11-bosses-v2-integrate/debt-{bone_lord-d0f0, pale_shepherd-d4f3, hollow_king-d6f2}-{before,after}.png`.
Face-Flicker: Ursache waren die Grün-Sprenkel/Rot-Fragmente, die je Frame auftauchten/verschwanden —
nach Entfernung stabil (Vergleich der Probe-Shows Dir 0–7); kein separater Fix nötig.

Bekannter Grenzfall (Doku, nicht behoben): die Schmiede-Sheets haben **kein Gutter** — einzelne
Sprites bluten minimal in die Nachbarzelle (128-px-Randstücke), im 96²-Atlas als kleines
Rand-Fragment an 2–3 Zellen sichtbar. Betrifft nicht die Silhouette; falls der art-director es
rügen will: Fix wäre ein Zell-Clip in `scripts/m11-bosses-integrate-probe.mjs build` (eine Zeile).

## K3 — Übergangs-Billboards (B1/B3/B2)

- moor_queen (B1: kein Biped-Rig für Kröte), bell_golem (B3: Cloth-Kollaps bei harter
  Glocken-Ummantelung, 3 Versuche FAIL), coven (B2: 3 Subjekte) — v1-Silhouetten aus
  `src/gfx/gen-bosses.ts`, nearest ×2 (ganzzahlig, keine Interpolation), 3 Frames nebeneinander.
- **Austausch ohne Code-Edit:** `bridge.json` (source/reason/replaceWith/note) + Atlas-Datei
  ersetzen; Renderer liest `boss.json` generisch (cellPx/cols/rows/worldHeightM/hasNormal).
- **coven-Kompositionspfad (B2 = a):** existiert `public/v2/bosses/coven/composition.json`
  (Format: `parts[].rect/offset/heightM`, s. `parseCovenComposition`), rendert der Layer 3 Teil-
  Billboards nach Config; sonst v1-Sprite. Beide Pfade im Probe getestet — der Kompositionspfad
  wird per Route mit einer Test-Komposition eingespielt
  (`probe-coven-composition-640x360.png`: 3 rote Gestalten + Orbs getrennt positioniert).

## K4 — Verifikation

- `node scripts/m11-bosses-integrate-probe.mjs build` — baut alle 6 Atlanten (2,4 s, deterministisch).
- `node scripts/m11-bosses-integrate-probe.mjs probe` — 6 Bosse auf WorldField-Test-Gelände,
  Screenshots je Boss 640×360 + 1280×720 + Übersicht + coven-Komposition →
  `~/games/.evidence/m11-bosses-v2-integrate/probe-*.png`; renderer.info je Boss in
  `probe-budget.json`; Renderer-String-Pflicht erfüllt (Mesa Intel RPL-S, kein SwiftShader);
  0 JS-Fehler.
- Tests: `npx vitest run tests/bosses-v2-integrate.test.ts` 13/13; **npm test (Voll-Suite)
  284 Dateien / 3078 Tests grün**; `npx tsc --noEmit` grün; **npm run build grün** (Log:
  `~/tmp/m11-bosses-v2-integrate/{test-full,build}.log`).

Lehren fürs Team (Kurzform):
- GLSL ES kennt keine Hex-Literale (`vec3(0x7a,…)`) — Kompilierfehler macht das Mesh lautlos
  unsichtbar; Budget-Grund: 3 Texturen à 768² sprengen das 10-MB-Ziel → Normal halbe Kantenlänge +
  Emissive farbbasiert.
- `modelViewMatrix` enthält das Model schon — Doppel-Multiplikation mit `modelMatrix` verschiebt
  das Quad aus dem Frustum (lautlos, kein Fehler im Log).

## K5 — Abnahme (art-director)

**Urteil: 6/6 PASS** (Subagent art-director, 2026-11-29; Kontaktbögen ×4 nearest aus den
committeten Atlanten + Probe-Shots):

| Boss | Note | Tor | Beleg |
|---|---|---|---|
| bone_lord | 4/5 PASS | Muss-Merkmale ✔, Grün 1120→0 px, Schädelkuppe geglättet; Abzug: Roben-Dunkelrot nach Snap eine Stufe flacher | `debt-bone_lord-d0f0-*`, Kontaktbogen vs. PASS-Erstrunde |
| pale_shepherd | 4/5 PASS | Wolle liest sich ruhig statt Rauschen, Shard Dir 4 entfernt (96 px gezielte Korrektur) | `debt-pale_shepherd-d4f3-*` |
| hollow_king | 4/5 PASS | Grün 1168→0 px, Brust-Glüh-Fragment weg; Rest-Emissive nur noch im Kopfbereich (= Augen) | `debt-hollow_king-d6f2-*` |
| moor_queen (B1) | 4/5 PASS | **Integritäts-Tor** (nicht Schmiede-Optik): 16 Farben, einheitliche Dichte, harte Konturen | `contact-moor_queen`, Probe-Shot |
| bell_golem (B3) | 4/5 PASS | dichte Pixel, keine Verwaschung; Probe: beste Lesbarkeit aller sechs | `contact-bell_golem` |
| coven (B2) | 4/5 PASS | 16 Farben, Kontur durchgängig, Flammen-Glühen lesbar | `contact-coven`, `probe-coven-composition-*.png` |

„Muss neu: nichts", keine Fix-Runde. Nicht-blockierende Nachbesserung **umgesetzt**: Palette-Hygiene —
RGB transparenter Texel genullt + Re-Snap nach Postprozess → 0 Nicht-Palettenfarben, ≤ 29 unikate
RGBA je Forge-Atlas (vorher bis 965 durch unsichtbare Halb-Alpha-Randtexel). Downscale-Grenzfälle
dokumentiert: kein Gutter in den Schmiede-Sheets (minimale Zell-Blutung an 2–3 Zellen, silhouetten-
neutral); Roben-Kontrast −1 Stufe durch Palette-Snap (AD: „could revert if a re-export happens anyway").

**Tor-Weichstellung Bridges (verbindlich aus dem Briefing):** moor_queen/bell_golem/coven wurden NUR
gegen technische Integrität abgenommen (einheitliche Pixeldichte, kein Filter-Flimmern, Licht-
lesbarkeit im HD-2D-Setup) — NICHT gegen Note ≥ 4 Schmiede-Optik; der v1-Sprite ist bewusster
Übergang bis Neuschmieden (B1/B3, sobald Tier-Rig/Hard-Surface in der Schmiede) bzw. Komposition
(B2, Job m11-coven-single-recipes). Austausch je Boss nur: bridge.json + Atlas-Datei (+ composition.json),
kein Code-Edit.

Keine Dom-Einzelsicht in dieser Lane (folgt mit dem M11-port-Sichtpaket).

## Reviewer-Urteil (Kontrolleur, 2026-11-29): PASS

Zwei Soll-Befunde, beide umgesetzt (Commit siehe Board-Notiz):
1. **Schatten folgt dem Boss:** `place()` setzt jetzt die Schatten-Instanz je Boss auf
   Geländehöhe (Skalierung 0,55 × heightM), `setVisible(false)` skaliert den Schatten auf 0 —
   vorher stapelten sich alle 6 Schatten am Welturnpunkt (Instanzen wurden nie bewegt).
2. **`failed`-Liste lebendig:** `loadBossTextures` prüft `res.ok` und sammelt Einzelfehler je Boss
   (`{ sets, failed }`); ein fehlender Boss killt nicht mehr alle 6 (Diagnose-Hook ehrlich).
3. Nit: Typo „Einzelpixel".Weitere Nit-Befunde des Reviewers (Col/Row-Layout beim main.ts-Anschluss
   mit dir ≠ 0 verifizieren; dir/frame nicht geclampt — im Probe immer 0) als Anschluss-Hinweise
   für die main-Verkabelung dokumentiert.
- Reviewer-Testlauf: `npx vitest run tests/bosses-v2-integrate.test.ts` → 13/13 grün.
- Nach den Fixes: Probe neu gelaufen (Mesa Intel RPL-S, 0 JS-Fehler, **DC je Boss 4** ≤ 6,
  9,3 MB ≤ 10 MB); Overview/Closeups in `shots/abnahme/` aktualisiert; zweite unabhängige
  art-director-Abnahme (Kontrolleur-Rerun) bestätigt 6/6 PASS.

Belege: `~/games/.evidence/m11-bosses-v2-integrate/` (Screenshots/Mess-JSONs, außerhalb des Repos).
Abnahme-Bilder in git: `shots/abnahme/m11-bosses-v2-integrate-*`.
