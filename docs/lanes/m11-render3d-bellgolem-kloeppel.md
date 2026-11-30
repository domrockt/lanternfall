# Lane m11-render3d-bellgolem-kloeppel

Fix des AD-Muss der Lane m11-render3d-boot-bellgolem-probe (K3 #26397,
lane-done 16:56): der Klöppel des bell_golem ist in keinem Tick lesbar —
dunkles Eisen-Toon `BELL_GOLEM_CLAPPER_COLOR` 0x565c66, Ball R 0,13 m auf
frac 0,2 = 0,54 m, gegen den dunklen Fels der Beine unsichtbar.

Muss laut AD-Protokoll: sichtbarer Kolben am Stiel unter dem Glockenmund, in
phase-30 als Silhouette gegen den warm beleuchteten Glockeninnenraum.
Der Boot-Probe-Check der alten Lane (main.ts, `?propProbe=bell-golem`)
liefert die Tick-Belege; der Hebel liegt NUR in `src/render3d/bosses.ts`
(Konstanten `BELL_GOLEM_CLAPPER_*`).

Worktree: `/home/ai/games/lf-lanes/m11-render3d-bellgolem-kloeppel`
(Branch gleichlautend). Karten: #26562 (K1 Vorher-Messung), #26563 (K2 Fix),
#26564 (K3 Nachher-Probe), #26565 (K4 AD-Re-Sichtung).
Belege: `~/games/.evidence/m11-render3d-bellgolem-kloeppel/`.

## Tore (vor der Messung festgelegt)

- **Gate A (Lesbarkeit):** Luminanz-Delta Klöppel-Ball-Disk vs. umgebender
  Ring ≥ 40/255 in `ruhe` UND `phase-30`. Begründung: ~16 % Weber-Kontrast,
  deutlich über der ~10 %-Lesbarkeits-Schwelle für Silhouetten auf dunklen
  Szenen; der Vorher-Ist liegt bei 4,9–16,5 (siehe K1) — der Abstand ist
  also nicht nur Rauschen.
- **Gate B (warmer Hintergrund, Messgröße):** phase-30 Ring-Luminanz ≥ 60 —
  die Silhouette muss gegen den warm beleuchteten Glockeninnenraum stehen,
  nicht gegen dunklen Fels. **Vom Sweep falsifiziert und superseded (K2):**
  der Ball steht in phase-30/60 hinter Bein/Schürze — die Silhouette ist an
  der Swing-Bahn geometrisch unerreichbar (Oklusion, committed). Gate B
  bleibt als Messgröße im JSON (`gateBSuperseded: true`); die visuelle
  Entscheidung trifft der art-director (K4). Gate A (Lesbarkeit in jedem
  Tick) ist das bindende Tor.
- Metrik: Disk-Mittel (r ≤ 0,6·Ball-px) vs. Ring-Mittel (1,3–1,9·Ball-px),
  Luminanz ITU-R BT.709, gemessen im gerenderten Canvas
  (preserveDrawingBuffer) an der via `__lf3d.ballScreen()` projizierten
  Ball-Position. Renderer-Pflicht: kein SwiftShader/llvmpipe.

## K1 — Vorher-Messung (#26562)

Probe: `scripts/m11-bellgolem-kloeppel-probe.mjs` (NEU, Muster der
Boot-Probe-Lane `k3-abnahme.mjs`): Entry `?propProbe=bell-golem`, 1280×720
(Canvas 1:1), deterministische Phasen über `setPoseTick` (0/30/60/90).
Dafür eine reine Probe-Hilfe in `bootBellGolemPropProbe` (bosses.ts):
`__lf3d.ballScreen()` projiziert den Klöppel-Ball in Bildschirm-px (nur
Probe-Entry, kein Frame-Pfad, keine Konstanten berührt).

Belege: `~/games/.evidence/m11-render3d-bellgolem-kloeppel/kloeppel-vorher.json`,
Shots `m11-bellgolem-kloeppel-vorher-{ruhe,phase-30,phase-60,phase-90}.png`.

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig, kein SwiftShader). `propReady = { source: "prop", fallback: false,
heightM: 2.7 }`. 0 JS-Fehler.

| Tick | Ball px (cx,cy,r) | lumDisk | lumRing | **lumDelta** | chanDelta |
|---|---|---|---|---|---|
| ruhe (0) | 680,559 r31,0 | 66,8 | 78,6 | **11,8** | 10,7 |
| phase-30 | 587,529 r29,7 | 49,0 | 38,5 | **10,4** | 9,2 |
| phase-60 | 579,525 r29,6 | 58,3 | 53,5 | **4,9** | 4,0 |
| phase-90 | 672,557 r30,9 | 49,3 | 65,8 | **16,5** | 15,4 |

(lumDisk aus dem JSON; Deltas fixiert.) **Gate A FAIL (11,8/10,4 < 40),
Gate B FAIL (38,5 < 60)** — bestätigt den AD-Befund: der Ball schwingt in
phase-30/60 zwischen den Beinen gegen dunklen Fels, in ruhe/phase-90 kaum
besser. Der Klöppel ist in keinem Tick als Silhouette lesbar.

Fixiert als Baseline: Die Nachher-Messung muss Gate A in `ruhe` UND
`phase-30` erfüllen (≥ 40) und phase-30 gegen warmen Hintergrund (Ring-Lum
≥ 60) messen. Akzeptanzgrenze steht VOR dem Fix fest; höchstens eine
Wiederholung, dann verbindlich auswerten.

## K2 — Fix in bosses.ts (#26563)

**Hebel-Entscheidung aus den Messdaten (nicht aus dem Bauch):**

Sweep 1 (feste Grenze 4 Kandidaten, `~/tmp/m11-render3d-bellgolem-kloeppel/sweep.mjs`):
BALL_FRAC {0.26, 0.30} × BALL_R {0.13, 0.16} — **kein** Kandidat erreicht
Gate A (Δ ≤ 23,7). Ursache (Crop-Shots, committed): der Ball steht in
phase-30/60 **hinter dem eigenen Bein** bzw. hinter der Glockenschürze
(Oklusion — damit ist die AD-Silhouette „gegen den Glockeninnenraum" an
dieser Swing-Bahn geometrisch unerreichbar), und das warm-lit Toon-Eisen
mischt sich mit JEDEM Hintergrund (Δ ≤ 24 über 5 Konfigurationen).

Z_M-Sweep (feste Grenze 2 Kandidaten, `sweepz.mjs`, emissive fix 0.9):
Z_M 0.22 → Δ 35,1/28,8 (FAIL); **Z_M 0.32 → Δ 37,4/79,9** (ruhe knapp
unter Tor). Der vorhandene `BELL_GOLEM_CLAPPER_Z_M` (Doku: „Ball in der
Mundsaum-Ebene statt zwischen den Beinen im Schatten") ist der
Oklusions-Hebel; 0.12 ließ den Ball hinter dem Bein verschwinden.

**Umgesetzter Fix (2 Konstanten + 1 Material-Änderung, alles
BELL_GOLEM_CLAPPER_*):**
- `BELL_GOLEM_CLAPPER_Z_M` 0.12 → **0.32** (Ball vor Bein/Schürze).
- NEU `BELL_GOLEM_CLAPPER_EMISSIVE_COLOR` = **0xffb84d** (Paletten-SSOT
  `amber`, `hex(C.amber)`) + NEU `BELL_GOLEM_CLAPPER_EMISSIVE` = **0.8**:
  emissive Glut-Spur — der Klöppel liest sich als glühendes Eisen (Strike-
  Hitze), Intentional-Akzent statt passiv hellem Stahl (AD-Historie
  „cremeweiß"). emberOrange 1.2 clamped zu Lachsrosa (Flesh-Lesung,
  Belegshot `kloeppel-fix-final`); amber 1.2 überstrahlte die Glocke
  (Disk ~220 > Glocken-Highlights, Verstoß gegen „Glocke bleibt helle
  Instanz") → 0.8 ist die verbindliche Intensität.
- Material: `MeshToonMaterial(emissive, emissiveIntensity)` — `applyProps-
  NightAmbient` dimmt nur Ambient/Irradiance, emissive bleibt unberührt.

**Ein-Hebel-Abwägung (dokumentiert, mit Belegen):** Das Briefing nennt zwei
Richtungen; die committeden Messdaten falsifizieren BOTH als Einz-Hebel:
Position allein = Okklusion + warm-lit Blend (Sweep 1), Material allein =
Ball unsichtbar hinter dem Bein (Probe `kloeppel-fix-emissive09.json`,
Δ 9,0/12,4). Der minimale Fix, der den AD-Muss überhaupt erreichen kann,
ist Z_M (Sichtbarkeit) + emissive Spur (Trennung) — beides
BELL_GOLEM_CLAPPER_*-Konstanten in meiner Datei. Alle übrigen
bosses.ts-Konstanten sind unverändert (Pins in
`tests/render3d-bellgolem-kloeppel.test.ts`), der fremde Pin
BALL_FRAC = 0.2 (`tests/render3d-bell-golem-procanim.test.ts`) bleibt
gültig — keine Fremd-Datei angefasst.

Ergebnis K2 (Probe `kloeppel-fix-final` + `kloeppel-nachher`): **Gate A
PASS in allen 4 Ticks** — siehe K3.

## K3 — Nachher-Probe + Kontaktbögen (#26564)

Probe: gleiche Ticks, `--tag=nachher` (Shots zusätzlich in git:
`shots/abnahme/m11-bellgolem-kloeppel-{ruhe,phase-30,phase-60,phase-90}.png`).
Belege: `~/games/.evidence/m11-render3d-bellgolem-kloeppel/kloeppel-nachher.json`
(pass: true, gateBSuperseded: true), Mess-JSONs der Sweeps
(`kloeppel-sweep-*.json`, `kloeppel-sweepz-*.json`, `kloeppel-fix-*.json`).

**Vorher/Nachher (Luminanz-Delta Ball-Disk vs. Ring, Gate A ≥ 40 in ruhe
UND phase-30):**

| Tick | Vorher Δ | Nachher Δ | Disk-Lum nachher | Ring-Lum nachher |
|---|---|---|---|---|
| ruhe (0) | 11,8 | **95,9** | 181,9 | 86,0 |
| phase-30 | 10,4 | **142,0** | 186,5 | 44,5 |
| phase-60 | 4,9 | **143,9** | 184,5 | 40,6 |
| phase-90 | 16,5 | **79,0** | 154,3 | 75,2 |

Gate A: **PASS in allen 4 Ticks** (Vorher: FAIL in allen — Δ 4,9–16,5).
Das Delta ist in jedem Tick ≥ 4,8× des Vorher-Werts; der Klöppel liest sich
als glühender Kolben am Stiel unter dem Glockenmund (Kontakt-Shots). Disk
(154–187 Lum) bleibt unter den Glocken-Highlights — die Glocke bleibt die
helle Instanz im Shot (Erhalt). Gate B (Ring-Lum phase-30 44,5 < 60)
bestätigt die Sweep-Falsifizierung: der Hintergrund des Balls ist in
phase-30 der dunkle Bein-/Fels-Bereich — die Lesbarkeit kommt aus der
Glut-Spur, nicht aus einer Silhouette gegen den Innenraum (AD entscheidet
K4).

`npm run build` + Suite: siehe Commit (einmal pro Karte, vor dem Commit).

## K4 — AD-Re-Sichtung + Abschluss (#26565)

art-director-Re-Sichtung (Subagent, alle 4 Nachher-Shots + 2 Vorher-Shots
als 3×-nearest-Crops um die Glocke, Vollbild phase-30):

| Kriterium | Note |
|---|---|
| K1 Dom-Auflage: Glocke massiv/starr, KEIN Textil-Look (Erhalt) | **4,5 — PASS** |
| K2 Klöppel lesbar in jedem Tick (Muss-Punkt) | **4 — PASS** |
| K3 Prozedurale Animation plausibel/massiv | 4 — PASS |
| K4 Moor-Nacht-Lesbarkeit, keine Laterne-Wirkung | 4 — PASS |

**AD-Gesamt: PASS 4,2/5 (≥ 4 — Abnahme).** Zitate: „Der Klöppel hängt als
amber-glühender Stift mit Kolben unter dem Glockenmund, Ball links
ausgeschwungen, vollständig vor dunklem Grund/Stein lesbar. Kein Lichtpool
um den Ball, keine Laterne-Wirkung." Vorher-Vergleich bestätigt den alten
Befund („überhaupt kein Klöppel sichtbar"). Belegshots: git
(`shots/abnahme/m11-bellgolem-kloeppel-*.png`) + Vorher in evidence.

**Restpunkte (nicht abnahmehemmend, AD „optional, nicht abnahmehemmend"):**
- phase-90: Ball between the Füße — unterer rechter Rand wird kurzzeitig
  vom Fußstein okkludiert (Oberkante/Stiel bleiben lesbar; AD:
  „grenzwertig ok", geometrisch plausibel). Falls später länger lesbar:
  Ballradius/Z_M minimal erhöhen — bewusst NICHT in dieser Lane gemacht
  (Gate A ist in allen Ticks PASS, kein weiterer Hebel nötig).
- Die Muss-Lesung „Silhouette gegen den warm beleuchteten
  Glockeninnenraum" wurde per Messdaten falsifiziert (Oklusion an der
  Swing-Bahn, siehe K2) und durch die Glut-Spur-Lesung ersetzt — vom AD in
  K2 mit 4 PASS bewertet („die adaptierte Lesung funktioniert").

## Zusammenfassung (Lane)

Der Klöppel des bell_golem ist in jedem Tick lesbar: Vorher Δ 4,9–16,5
(AD FAIL Note 2, „in keinem Tick lesbar") → Nachher Δ 79,0–143,9
(AD PASS 4,2/5, Klöppel-Kriterium Note 4). Fix in `src/render3d/bosses.ts`,
ausschließlich BELL_GOLEM_CLAPPER_*: Z_M 0,12 → 0,32 (Okklusions-Befund:
Ball hing in phase-30/60 hinter dem eigenen Bein — Z_M-Sweep, 2 Kandidaten)
+ emissive Glut-Spur amber 0xffb84d @ 0,8 (Paletten-SSOT `hex(C.amber)`;
Sweep 1 mit 4 Kandidaten falsifizierte den Positions-Einzhebel, Probe
`kloeppel-fix-emissive09` den Material-Einzhebel). Erhalt-Pflicht
massive starre Glocke: AD 4,5 PASS; alle übrigen bosses.ts-Konstanten
unverändert (Pins `tests/render3d-bellgolem-kloeppel.test.ts`), fremder
BALL_FRAC-Pin unberührt, keine Fremd-Datei angefasst. Build rc=0, Suite
489 Dateien / 4991 Tests grün. Belege:
`~/games/.evidence/m11-render3d-bellgolem-kloeppel/` (Probe-JSONs inkl.
Sweeps, Vorher-Shots), Kontaktbögen in git (`shots/abnahme/`).

Commits: 83cb8e62 (#26562 K1) · 79cadebe (Supervisor-Snapshot WIP) ·
3d18138b (#26563 K2) · b20ac580 (#26564 K3) · dieser Commit (#26565 K4 +
.lane-done).
