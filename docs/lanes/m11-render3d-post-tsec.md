# Lane m11-render3d-post-tsec — post.render-Zeit-Signatur (tSec)

2026-11-29 · Worktree `lf-lanes/m11-render3d-post-tsec` · Karten #18950–#18953
(Block #18950–#18969). Bedarfsmeldung der Lane `m11-render3d-main-bossmirror-live`
(`/home/ai/games/.dispatch/requests.md`, 09:1xZ) + dawn-cycle „Offen/Bedarf“:
die Dawn-Zyklus-Tonung hängt an der Sim-Uhr, die animierte Körnung (uTime im
Composite) aber an der Wanduhr — bei `timeScale != 1` und in Determinismus-Runs
läuft der Tagesverlauf auseinander.

## Vorher / Nachher

| | Vorher | Nachher |
|---|---|---|
| `post.render`-Signatur | `render(scene, camera)` | `render(scene, camera, tSec?)` — optional, rückwärtskompatibel |
| uTime-Quelle | immer Wanduhr `performance.now()/1000` | Reihenfolge: **Argument tSec > main-Lane-Messwert `__lf3d.post.tSec` (nur gelesen) > Wanduhr-Fallback** |
| tSec = 0 | — | bleibt 0 (`??`/`Number.isFinite`-Semantik, kein Fallback) |
| Verhalten ohne Sim-Zeit | Wanduhr | bitgleich Wanduhr (kein Verhalten-Change ohne Argument/Messwert) |
| NaN/∞ (Argument oder Messwert) | — | → Wanduhr-Fallback (keine Infektion des Uniforms) |

**Urteil:** uTime folgt exakt der Sim-Zeit, wenn eine geliefert wird; ohne
Sim-Zeit exakt das Vorher-Verhalten. Belegt durch Unit-Test (13/13) und Probe
(rc=0, `exact=true` je Step 0/10/600, Fallback-Weg an der Wanduhr).

## Änderungen (je Karte ein Commit)

- **K1 #18950** (6c03c70e): `src/render3d/post.ts` — Signatur
  `render(scene, camera, tSec?)`, reiner Export `resolvePostTimeSeconds(tSec,
  hostTSec?, wallClock?)`; im Composite `uTime = resolvePostTimeSeconds(...)`.
- **K2 #18951** (346e4a59): Feed über den main-Lane-Messwert —
  `readPostTSecFromHost()` liest `window.__lf3d.post.tSec` (K3 #18843 der Lane
  `m11-render3d-main-bossmirror-live`; akzeptiert die Hauptform Funktion
  `() => postTSec` und schlichte Zahlen). **NUR LESEN — main.ts ist NICHT
  angerührt** (grep-Beleg: 0 Änderungen in main.ts; `__lf3d.post.tSec` selbst
  liegt auf deren Branch). Beleg-Hook `window.__lf3dPost` (Muster
  `__lf3dHero`/`__lf3dDetails`): `{ lastTSecArg, lastHostTSec, lastUTime }`,
  Feldzugriffe, keine Allokation je Frame.
- **K3 #18952** (c7ad11a9): `tests/render3d-post-tsec.test.ts` — 13 Tests:
  gleiche tSec → gleiche uTime; fehlendes Argument ohne Messwert → Wanduhr;
  tSec=0 bleibt 0; NaN/∞ → Fallback; Feed-Formen (Funktion/Zahl, Host 0);
  Rangfolge Argument > Messwert > Wanduhr. `npx vitest run` 13/13 grün.
- **K4 #18953** (dieser Commit): Probe + Abnahme-Shots + diese Doku.

## Abnahme-Belege

- `npx tsc --noEmit` → rc=0. Vitest: neue Datei 13/13 grün; Full-Suite
  3571/3572 — der eine FAIL (`tests/bog-rat-toad-proc.test.ts`, Toad-
  Dreiecksbudget 180 > 156) ist **fremd und vorbestehend**: er schlägt isoliert
  ebenso fehl, meine Diff (post.ts + Test + board.json) berührt weder
  props/worldgen noch das Toad-Rezept (gehört in die Area der
  ruinen-props/asset-Lanes, Bedarf dort).
- `node scripts/m11-post-tsec-probe.mjs` → **rc=0, pass=true, 0 JS-Fehler**,
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader — Mess-Sperren-Regel).
  - Log: `fallback: hostTSec=null uTime=2.500 wall=2.502 withinWallClock=true`
  - `tSec=0: hostTSec=0 uTime=0 exact=true` · `tSec=10: … exact=true` ·
    `tSec=600: … exact=true` — uTime folgt EXAKT tSec (inkl. 0, kein Fallback).
  - JSON: `/home/ai/games/.evidence/m11-render3d-post-tsec/post-tsec-probe.json`
- Shots (Abnahme, committed): `shots/m11-post-tsec-fallback.png`,
  `m11-post-tsec-0.png`, `m11-post-tsec-10.png`, `m11-post-tsec-600.png`
  (Kopien auch im Evidence-Pfad oben; `.gitignore`-Whitelistzeile ergänzt —
  minimaler Fremd-Kontakt, Muster der bestehenden `!shots/…`-Ausnahmen).

## Verhalten nach Merge der main-Lane

Die Lane `m11-render3d-main-bossmirror-live` misst tSec je Frame am
post.render-Aufruf und exponiert `__lf3d.post.tSec` (K3 #18843,
commit 9f947684 — hier nur gelesen, nicht gemergt). Nach beiden Merges gilt:
- post.ts liest den Messwert je Composite-Frame → Körnung an der Sim-Uhr,
  deterministisch bei fixem Seed und `timeScale != 1`.
- Offen beim main-Lane-Merge (nicht diese Lane): sie setzt `postTSec` NACH dem
  `post.render`-Aufruf → post.ts liest den Wert des VORframes (1 Frame Verzug
  in der Körnungs-Phase — visuell unbedeutend, determinismus-relevant nur
  frame-exakt; Behebung: deren `postTSec = tSec` VOR den Aufruf ziehen oder
  `post.render(scene, camera, tSec)` direkt übergeben).

## Offene Punkte

- Keine auf Lane-Seite. Wer die Signatur künftig direkt nutzen will:
  `post.render(scene, camera, tSec)` aus main.ts ist ein Einzeiler, aber
  main.ts war in dieser area explizit nicht — Feed läuft über den Messwert.
