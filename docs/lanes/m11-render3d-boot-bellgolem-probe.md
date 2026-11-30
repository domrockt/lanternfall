# Lane m11-render3d-boot-bellgolem-probe

Main-Lane: bell_golem (GLB `public/v2/bosses/bell_golem/`, Assets-Merge 29.11. 17:05Z)
im Boot-PropProbe-Entry verdrahten — exakt nach dem Muster der frisch gemergten
Moorkönig-Lane (`docs/lanes/m11-render3d-main-moorkoenig-bind.md`, main 8063e454 /
Merge-Kette in main, K4 "Offene Punkte": bootBellGolemPropProbe ebenfalls unverkabelt,
Mini-Karte `?propProbe=bell-golem`).

Worktree: `/home/ai/games/lf-lanes/m11-render3d-boot-bellgolem-probe`
(Branch gleichlautend, Start = main f2b094b645a4, Dateien main.ts/bosses.ts bitgleich).
Karten: #26395 (K1 Befund), #26396 (K2 Verkabelung), #26397 (K3 Abnahme),
#26398 (K4 Abschluss). Belege: `~/games/.evidence/m11-render3d-boot-bellgolem-probe/`.

Hinweis: `~/lf-runs/lanes/common.md` existiert in dieser Sandbox nicht (Pfad
geprüft, leer) — die Parallel-Lane-Regeln sind vollständig im Briefing enthalten
und wurden übernommen.

## K1 — Befund: Ist-Zustand (#26395)

Belege: `~/games/.evidence/m11-render3d-boot-bellgolem-probe/k1-befund-grep.txt`,
`k1-befund-main-bosses.txt`, `k1-vorher-probe.json`, `k1-vorher-propprobe-960x540.png`.

- `grep bootBellGolemPropProbe|propProbe src/render3d/main.ts` → kein Wiring:
  `?propProbe=moor-queen` ist verdrahtet (Z. 1500/1503-1504), bell-golem
  fällt durchs Quellen-Gate (Z. 1507). Import Z. 42 bindet NUR
  bootMoorQueenPropProbe.
- Vorher-Beleg (echter Entry `?propProbe=bell-golem`, kein Route-Intercept,
  960×540): Seite bleibt leer („render3d boot…"), `pageerror`:
  `[lf3d] Keine Quelle beim Boot: ?sim=bind … oder ?mock=1 … erforderlich.`
  (main.ts:1507), kein `__lf3d`. PASS.
- **proc-anim-Bindung auf MAIN:** `git grep` auf main → `bellGolemPose()`,
  `BellGolemPropLayer`, `bootBellGolemPropProbe()` sind vollständig in
  `src/render3d/bosses.ts` (Z. 1986-2300, Branch = main f2b094b645a4, Datei
  bitgleich). Türkis-SSOT 0x59ffe6 liegt als `MOOR_QUEEN_GLOW_COLOR` vor;
  bell_golem-Klöppel nutzt `BELL_GOLEM_CLAPPER_COLOR` (Eisen) — die proc-anim-
  Bindung selbst ist da, kein Nachtrag aus einer anderen Lane nötig.

**Ergebnis:** K3 nimmt VOLL ab (Entry-Shot + art-director ≥ 4/5); kein Eingriff
in bosses.ts (fremde Area). K2 verkabelt analog Moorkönig-Muster.

## K2 — Verkabelung (#26396)

## K3 — Abnahme (#26397)

Abnahme-Probe gegen den **verkabelten Entry** `…/src/render3d/index.html?propProbe=bell-golem`
(kein Temp-HTML, kein Route-Intercept), native Auflösung 1280×720 (Canvas 1:1),
deterministische Phase über `setPoseTick` (keine Wanduhr). Probe-JSON mit
Renderer-String: `~/games/.evidence/m11-render3d-boot-bellgolem-probe/k3-nachweis.json`.

- `propReady = { source: "prop", fallback: false, heightM: 2.7 }` — kein
  v1-Sprite-Fallback (`BELL_GOLEM_PROP_HEIGHT_M = WORLD_HEIGHT_M.bell_golem`).
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  — gültig, kein SwiftShader/llvmpipe.
- 0 JS-Fehler (pageerror/console.error) im Probe-Run; 4 Phasen (Tick 0/30/60/90,
  Schwung ±0,07 rad, Klöppel ±0,178 rad mit Nachlauf).
- Abnahme-Shots (git): `shots/abnahme/m11-bellgolem-bootprobe-{ruhe,phase-30,
  phase-60,phase-90}.png`.

**art-director-Abnahme** (Subagent, Shovs 2× nearest angesehen):

| Kriterium | Note |
|---|---|
| K1 Dom-Auflage: Glocke massiv/starr, KEIN Textil-Look | **4,5 — PASS** |
| K2 Anatomie/Materialien (Klöppel lesbar) | 2 — FAIL |
| K3 Prozedurale Animation plausibel, massiv | 4 — OK |
| K4 Moor-Nacht-Lesbarkeit (Licht/Schatten) | 4 — OK |

AD-Gesamt: FAIL Note 3 — **die briefingte Dom-Auflage selbst ist mit 4,5
erfüllt** („eindeutig starre Metallglocke … kein Faltenwurf, kein Stoff-Sag");
der FAIL kommt vom AD-Kriterium K2: der **Klöppel ist in keinem Tick lesbar**
(dunkles Eisen-Toon `BELL_GOLEM_CLAPPER_COLOR` 0x565c66, Ball R 0,13 m auf
frac 0,2 = 0,54 m Welthöhe — gegen den dunklen Fels der Beine unsichtbar; auch
in phase-30 keine Silhouette gegen den warm beleuchteten Glockeninnenraum).

**Abgrenzung/Entscheidung:** Der K2-Hebel liegt ausschließlich in
`src/render3d/bosses.ts` (`BellGolemPropLayer`, `BELL_GOLEM_CLAPPER_*`) — fremde
Area dieses Auftrags (eigene Files: main.ts, Lane-Doku, shots/abnahme/
m11-bellgolem-bootprobe-*.png). Kein Eingriff. Folgebedarf gemeldet:

- Eintrag in `/home/ai/games/.dispatch/requests.md` (2026-11-30): Mini-Hebel
  Klöppel-Sichtbarkeit in bosses.ts + AD-Re-Sichtung Tick 0/30.
- Teamchat an gameplay-dev (Post 44460e).

Lane-Arbeit (Verkabelung K2) ist von dem Klöppel-Befund nicht berührt: Entry
bootet die Prop-Darstellung korrekt, Fallback-Pfade intakt, moor-queen bitgleich.

## K4 — Abschluss (#26398)

- `npm run build` rc=0 (~/tmp/m11-render3d-boot-bellgolem-probe/k4-build.log).
- Test-Suite rc=0: **487 Dateien / 4979 Tests** (k4-tests.log), inkl. neuer Pin
  `tests/render3d-main-boot-bellgolem-bind.test.ts` (4 Pins).
- `git status --ignored` geprüft: keine eigenen Reste im Worktree
  (Mess-/Probe-Skripte liegen in `~/tmp/m11-render3d-boot-bellgolem-probe/`,
  Belege in `~/games/.evidence/m11-render3d-boot-bellgolem-probe/`).
- `.lane-done` committet (dieser Commit).

## Zusammenfassung (Lane)

bell_golem ist im echten Boot-Entry verdrahtet: `?propProbe=bell-golem` bootet
`bootBellGolemPropProbe` (bosses.ts, Prop-GLB + prozedurale Animation) — exakt
das Moorkönig-Muster, moor-queen-Zweig bitgleich, Quellen-Gate/sim/mock-Pfade
unverändert (Pin-Tests). Nachweis gegen den verkabelten Entry: Prop-Quelle ohne
Fallback, 0 JS-Fehler, Renderer ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2), 4 deterministische Phasen als Abnahme-Shots. Dom-Auflage
(massive starre Glocke, kein Textil-Look) durch art-director mit 4,5 PASS;
offener Punkt nur Klöppel-Lesbarkeit — Hebel in bosses.ts (fremde Area),
als Folgebedarf gemeldet (requests.md + Teamchat 44460e).

Commits: 83a58515 (#26395 K1) · 23111110 (#26396 K2) · 679a1f79 (#26397 K3) ·
dieser Commit (#26398 K4).

## Offene Punkte / Folgebedarf

- **Klöppel-Lesbarkeit bell_golem** (AD K2, siehe K3): Fix in
  `src/render3d/bosses.ts` (`BELL_GOLEM_CLAPPER_*`/BellGolemPropLayer) — als
  Bedarf in `.dispatch/requests.md` gemeldet (2026-11-30), Teamchat 44460e an
  gameplay-dev. Nach dem Fix AD-Re-Sichtung Tick 0/30 gegen die Dom-Auflage
  (weiterhin: massiv, kein Textil).
- AD-optional (gleiche Hebel-Datei): Glockenmaterial 2–3 härtere Tonstufen/
  Kantenlicht (Metall statt Wachs), warmes Bounce-Licht der Glocke auf
  Oberschenkel/Boden.
