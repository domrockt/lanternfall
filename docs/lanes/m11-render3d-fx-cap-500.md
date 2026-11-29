# Lane m11-render3d-fx-cap-500 — FX-Ebene im 500er-Chaos: Entfernungs-LOD + Nutzungs-Cap

Ziel: Effekt-Ebene bei Minute-25-Dichte bezahlbar UND lesbar halten (Dom-Kurs
„Effekte ausgereift“, hoechster Vorrang). Quad-/Ring-Nutzung im Chaos messen
und staffen: Entfernungs-LOD + Nutzungs-Cap in `src/render3d/fx.ts`. Keine
Balance-Aenderung, keine fremden Dateien.

## Methode

Probe `scripts/m11-fx-cap-probe.mjs` auf dem ECHTEN Game-Entry
(`dist/render3d/index.html?sim=bind&probe=1&res=host`) — echte FxLayer am
echten Fx-Ring (`__lf3d.fx.ring`), echte Kamera, echte Draw-Calls.

Ehrliche Eingrenzung: die Bind-Sim (`src/render3d/simSource.ts`) hat keinen
Kampf — die Ereignisbrücke emittiert nur SPAWN/DEATH aus SoA-Deltas, HIT gibt
es dort nicht. Die Minute-25-Ereignislast wird deshalb deterministisch am
VERTRAGSRAND in den echten Ring gepusht (Lastmodell „500-Gegner-Chaos“):
je Frame 30 HIT + 10 DEATH (haelfte nah 2–9 m, haelfte fern 12–40 m um den
Spieler, goldener-Winkel-Verteilung ohne RNG) plus LevelUp-Ring alle 120
Frames. Bei TTL hit 0.12 s / death 0.45 s ist die Billboard-Gruppe gesaettigt
(Ring-Cursor wrappt staendig). Keine FPS-Messung → ohne flock.

Belege: `~/games/.evidence/m11-render3d-fx-cap-500/` (JSON + PNG, ausserhalb
des Repos), Abnahme-Shots in `shots/abnahme/`.

## K1 — Vorher-Messung (Commit: Probe + Baseline)

`fx-cap-before.json` / `chaos-before.png`, Renderer `ANGLE (Intel, Mesa
Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

| Metrik | Vorher (Cap/LOD aus) |
|---|---|
| liveQuads Mittel/Max | **128,0 / 128** (FX_QUAD_CAPACITY 128 → 100 % gesaettigt) |
| liveRings Mittel/Max | 0,44 / 1 |
| consumed | 2407,8 Events/s |
| Draw-Calls-Delta (FX an vs. idle) | 2 (Vertrag §10: 1 je Attribut-Gruppe) |
| Triangles-Delta | 258 (= 128 Quads·2 + 1 Ring·2) |
| fx.update JS | max 1,3 ms |
| JS-Fehler | 0 |

Befund: bei Chaos-Dichte ist die Nutzung **am harten Cap**, die gezeichneten
Glows sind zur Haelfte fern (12–40 m) — Overdraw/Unruhe im Chaos ohne
Lesbarkeitsgewinn. Genau hier setzen LOD + nutzungs-Cap an (K2).

## K2 — Cap/LOD (Implementierung)

`src/render3d/fx.ts` (nur diese Datei, keine Balance-Aenderung):
- **Entfernungs-LOD** für Billboard-Glows: zwischen `FX_LOD.nearM` (9 m) und
  `FX_LOD.farM` (18 m) linear ausblenden, jenseits von `farM` Instanz
  entfallen (Slot bleibt aktiv und altert weiter).
- **Nutzungs-Cap**: `FX_CAP_DEFAULT` (quads 64 von Kapazitaet 128, rings 12
  von 16) als harte Grenze GERENDERTER Instanzen. Ueber dem Cap entfaellt der
  fernste zuerst — deterministisch ueber Distanzbaender (`lodBandM` 2 m),
  innerhalb eines Bands Slot-Index-Reihenfolge. Kein RNG, keine Allokation
  (Band-Zaehler als Konstruktor-`Int32Array`, Struktur-Guard des K4-Tests
  bleibt gruen).
- Ringe bewusst OHNE Distanz-LOD (Boss-/Level-Up-Signale), nur Cap.
- Ohne Kamera (`update(dt)`) kein LOD, Cap nach Slot-Index (Tests/Probe).
- Konfigurierbar via `FxLayerOptions` (capQuads/capRings/lodNearM/lodFarM).
- Metrik-Vertrag: `liveQuads`/`liveRings` zaehlen weiter ALLE aktiven Slots
  (K1-Lane-Vertrag, alte Tests unverhalten gruen); neu `renderedQuads`/
  `renderedRings` (Instanzen) + `lodSkippedQuads`/`capSkippedQuads`/
  `capSkippedRings`.

Tests `tests/render3d-fx-cap.test.ts` (10 Pins): Cap deterministisch
(bit-identische Instanz-Arrays ueber zwei frische Layer), Reihenfolge stabil
(update mit dt=0 bit-identisch), ueber dem Cap bleiben genau die naechsten
(fernste entfallen), LOD-Fenster blendet ab / jenseits farM kein Render,
Options-Override, Ring-Cap, Klemmen degenerierter Optionen, Kapazitaet-Identitaet.
`npx vitest run` fuer fx-cap + fx-layer + weapon-vfx: **42/42 gruen**.

Vor dem Commit `npm test` (voll): **3581/3582 gruen** — der eine Fail
(`tests/bog-rat-toad-proc.test.ts`, Toad-Dreiecksbudget 180 > 156) ist
**vorexistent** (auf dem Ausgangs-Commit via `git stash` verifiziert rot,
fremder Bereich proc-anim/Assets, nicht diese Lane). `npm run build` gruen.

## K3 — Nachher-Messung

Gleiche Probe gegen den Fix-Build, identische Chaos-Last (Renderer erneut
`Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader, 0 JS-Fehler):

| Metrik | Vorher | Nachher | Delta |
|---|---|---|---|
| gerenderte Quads (Mittel/Max) | 128 / 128 | **64 / 64 = im Cap** | −50 % |
| FX-Triangles-Delta | 258 | **130** | **−49,6 %** |
| Draw-Calls-Delta (FX) | 2 | 2 (Vertrag §10 hält) | ±0 |
| lodSkipped / capSkipped je Frame | — | 54,1 / 9,9 | Staffelung aktiv |
| consumed | 2407,8/s | 2401/s | gleiche Last |
| fx.update JS avg | 0,019 ms | 0,033 ms | +0,014 ms (3 Pässe + sqrt) |
| fx.update JS max | 1,3 ms | 7,3 ms (Einzelspitze, Host-Last) | ehrlich gemeldet |

Abnahmeziel erreicht: Nutzung IM CAP (64 von 64) UND −49,6 % ≥ −30 %.

**Lesbarkeits-Freeze-Burst** (K3-Erweiterung der Probe, dokumentiert): ein
statischer Satz von 128 CHEST-Glows an fixen Positionen im sichtbaren
Grundband (8 Reihen × 16 Spalten, 5,5–13,5 m ab Kamera) wird in beiden Läufen
identisch gepusht:
- `shots/abnahme/m11-fx-cap-freeze-before.png` — Cap/LOD aus: geschlossener
  Glow-Teppich, Szene/HUD/Gegner kaum lesbar (live 128, alle gerendert,
  Tris 258).
- `shots/abnahme/m11-fx-cap-freeze-after.png` — Cap 64 greift fernste-Band-
  zuerst: obere (ferne) Hälfte entfaellt (rendered 64, capSkipped 64),
  Szene und Gegner in der fernen Bildhälfte wieder lesbar.
- Chaos-Shots waehrend der Lauflast: `shots/abnahme/m11-fx-cap-chaos-before.png`
  / `-after.png` (gleiche deterministische Chaos-Last, fx.update aktiv).
- Rohdaten: `~/games/.evidence/m11-render3d-fx-cap-500/fx-cap-{before,after}.json`

Methoden-Notiz (ehrlich): die Bind-Sim hat keinen Kampf — die Minute-25-
Last wird am Vertragsrand des echten Rings erzeugt (K1). Der erste
Before-Re-Lauf fuer den Freeze-Burst lief versehentlich gegen den Fix-Build
(Stash griff nicht, Build-Typecheck scheiterte am neuen Test) und wurde
verworfen; die committeten Vorher-Belege stammen aus dem kontrollierten
Re-Lauf gegen `git show 55db80e6:src/render3d/fx.ts` (Test temporaer
ausgelagert, danach Fix + Test restauriert, neu gebaut, 11/11 Pins gruen).

## K4 — Belege / art-director

Abnahme-Shots (in git, `shots/abnahme/`):
- `m11-fx-cap-freeze-before.png` / `-after.png` — Freeze-Burst (128 fixe
  CHEST-Glows, identischer Satz in beiden Builds): Vorher Glow-Teppich (Szene
  unlesbar), Nachher ferne Haelfte genuened (Szene lesbar, nahe Glows voll).
- `m11-fx-cap-chaos-before.png` / `-after.png` — dynamische Minute-25-Chaos-
 last vor/nach.
- Rohdaten: `~/games/.evidence/m11-render3d-fx-cap-500/` (fx-cap-before.json,
  fx-cap-after.json, chaos-*.png).

art-director-Urteil (Subagent, 2026-11-29): **PASS** — Notentabelle A 4 /
B 4 / C 4 / D 4 (Ziel ≥ 4/5 erreicht), "muss neu: nichts".

Befund (belegbasiert, mit Helligkeitsmessung der Bänder):
- freeze-before: 128 Glows waschen die obere Bildhaelfte flächig aus
  (Oberband 109/255), Szene kaum lesbar.
- freeze-after: obere ~45 % wieder mit echtem Inhalt (Oberband 38,6/255),
  Nahband unverändert dicht (102,8) — **nahe Glows voll erhalten, keine
  verlorene Wirkung**; harte wellige Grenze bei y≈290 zeigt die Cap-Wirkung.
- chaos before/after: ferne Glows sichtbar abgedunkelt (49,3→45,6), nahe
  unverändert (50,7→49,8), Gegner/Zaun/Spieler-Glow identisch präsent,
  **keine Pop-Kante im dynamischen Chaos** — fernes Abblenden wirkt als Fade.

Nicht-blockierende Nachesser-Empfehlungen (für spätere Karten, nicht diese
Lane): 1) LOD-Ramp großzügiger beginnen (ab ~7 m), damit der Freeze-Schnitt
weicher liest; 2) optionales Überlappendämpfen (Additiv-Alpha pro Pixel
begrenzen) falls der 64er-Sättigungsfall im echten Spiel häufiger auftritt.

## Fazit

Die Lane hat das Lane-Ziel erreicht: Die Effekt-Ebene ist im 500er-Chaos
**bezahlbar UND lesbar** —
- Nutzung im Cap: gerenderte Quads 64/64 (vorher 128/128 am harten Cap),
- Kosten: FX-Triangles-Delta −49,6 % (258→130), Draw-Calls-Delta unverändert
  2 (Vertrag §10), fx.update avg +0,014 ms (0,019→0,033 ms),
- Determinismus: kein RNG, keine Hot-Path-Allokation; Reihenfolge stabil
  (11 Pins in tests/render3d-fx-cap.test.ts, fx-layer/weapon-vfx-Verträge
  unverändert grün),
- Lesbarkeit: art-director PASS (4/4/4/4), nahe Effekte voll erhalten,
- keine Balance-Aenderung; nur src/render3d/fx.ts (+ neue Tests/Probe/Doku).

Offene Punkte (fremd/nicht blockierend):
- `tests/bog-rat-toad-proc.test.ts` (Toad-Dreiecksbudget) war VOR dieser
  Lane bereits rot (stash-verifiziert auf dem Ausgangs-Commit) — fremder
  Bereich proc-anim/Assets, hier nicht angefasst.
- Die beiden art-director-Empfehlungen oben als Backlog-Kandidaten.
- Bind-Sim hat keinen Kampf — die Chaos-Last wird am Vertragsrand des echten
  Rings erzeugt (Methoden-Notiz K1/K3); sobald Kampf-/Boss-Systeme in den
  3D-Entry pushen, misst dieselbe Probe die echte Last.

.lane-done ist gesetzt (Signal für den Scheduler).
