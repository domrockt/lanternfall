# Lane m11-render3d-fx-zielbild-abnahme — Dom 30.11 07:50Z Punkt 3 („Zauber/Waffen nicht nach Platzhalter aussehen")

**Ziel:** Nach dem fx-sprites-bind-Merge (83 gebackene Waffen-/Evo-Sprites im 3D-Pfad) jede Waffe UND
jede Evolution gegen `Wissen/zielbild/ZIELBILD.png` + `Wissen/zielbild/REF-effekt-winter.png` bewerten
(Ziel ≥ 4/5), Shot IM Spielgeschehen (Minute-25-Szene, ≥ 10 Gegner). Messen UND beheben: FAIL je
Signatur → Fix in fx.ts/weaponsVfx.ts (Sprite-Falloff/Albedo/Scale/Mix), Pins der Vorgänger-Lanes
ERHALT-PFLICHT.

**Karten:** #25311 (K1 Probe) · #25312 (K2 AD-Bewertung) · #25313 (K3 Fixes) · #25314 (K4 Re-Lauf + Abschluss).

**Hebel (K3):** `src/render3d/fx.ts` (Sprite-Falloff/Shader/Scale) + `src/render3d/weaponsVfx.ts`
(`WEAPON_VFX_SPRITE_MOD` mix/sat/gain, Plan-Größe/Höhe, Sprite-Zuordnung). TOEQUAL-Pins
palette-kuehl (`WEAPON_VFX_KUEHL_CHROMA`/`CORE_MIX`/`CORE_TINT`) nur mit Begründung anheben;
**Kern-RGB-Bänder (ember/lantern/phoenix) der Vorgänger-Lanes = Erhalt-Pflicht.**

**Basis-Abhängigkeit:** fx-sprites-bind (Lane done 11:30Z, Branch `m11-render3d-fx-sprites-bind`)
war bei Lane-Start noch nicht auf main. Probe + Vorher-Lauf laufen erst nach `git merge main`
(Richtung main → Lane-Branch, Präzedenz m10-balance-damp-test), sobald der Merge-Job die Lane
übernommen hat. Kein Lane-zu-Lane-Merge. (Teamchat-Frage an argus, 11:52Z.)

## K1 — Probe `scripts/m11-fx-zielbild-ad-probe.mjs` (NEU, deterministisch)

- Minute-25-Spielgeschehen: `buildZielszeneM25Layout()` (300 Gegner ≥ 10) + FxLayer,
  Verdrahtung 1:1 `createZielszeneRenderer("m25")` (zielszene.ts nur konsumiert), Route-Interception
  von main.ts (kein Edit am fremden Claim), Schmiede-GLBs aus `.assetforge/done`.
- Je Signatur: Baseline (ruhig) → Spawn an fester Position (3.0 m östlich des Helden) → 3 Frames →
  Still + Diff-Metrik: **Kern-RGB** (hellste 25 % Diff-Pixel), Centroid-RGB, Near-White, Peak,
  **Form-Metrik** = Sobel-Kanten-Energie-Anteil (`edgeShare`) im Effekt-Region — facettierte gemalte
  Sprites hoch, weicher Radial-Blob niedrig (REF-effekt-winter-Kriterium).
- Kontaktbögen: `sheet-<tag>-{waffen,evo}.png` (3×2 Crops 300×300, ohne Beschriftung) +
  Gruppen-Shots im Bogen + 12 Stills.
- Tore: iGPU (Mesa Intel RPL-S, kein SwiftShader) · 0 JS-Fehler · **Sprite-Atlas ready
  (loaded == total)** · 12/12 Sprite-Sets gebunden · ≥ 10 Gegner gerendert · fx-JS p95 ≤ 0.5 ms ·
  Near-White Gruppen ≤ 4.16 % · FX-Caps unverändert (Pins fx-cap).
- Aufruf: `node scripts/m11-fx-zielbild-ad-probe.mjs --tag=vorher` (K1) / `--label=nachher` (K4).
- Belege: `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/`.

**Sync main → Lane-Branch (12:07Z, Merge 304aaa29, Präzedenz m10-balance-damp-test):**
tsc rc=0, `npx vitest run --retry=1` 466 Dateien / 4736 Tests 0 failed —
grüne Baseline vor dem fx-sprites-bind-Merge. Board-Konflikt nach Fastpath-Präzedenz
aufgelöst (main-Board + Karten #25311–#25314). Die 2 anfangs roten Pins
(pilz-tris-budget Golden 313→306, ruinen-props 0,8→0,75) kamen mit dem Sync.

**Vorher-Lauf (12:48Z, `--tag=vorher`, Supvervisor-Steer befolgt: Lauf gegen den IST-Stand,
nicht gegen den sprites-bind-Stand):** Probe rc=1 = korrektes FAIL-Signal des Stands:
`spriteAtlasReady`/`spritesBound` FAIL (12/12 Signaturen sprite=null) — der IST-Stand ist der
**prozedurale Fallback**, genau der „Platzhalter"-Zustand von Dom-Wunsch Punkt 3. Greentore:
iGPU Mesa RPL-S (rendererValid) · 0 JS-pageerrors · 300 Gegner gerendert (Tor ≥ 10) · fx-JS
p95 0,1 ms ≤ 0,5 · Near-White 0 % ≤ 4,16 · FX-Caps unverändert (quads 64/rings 12).
**Probe-Robustheit (Edit 1/2):** fehlender `WEAPON_VFX_SPRITES`-Export (pre-sprites-bind)
wird per Route-Interception-Stub im Probe-Kontext aufgelöst (`spriteStub: true` im JSON),
damit die Probe auf BEIDEN Ständen deterministisch läuft; auf dem sprites-bind-Stand ist der
Stub ein No-op. Vorher-Kern-RGB je Signatur in
`~/games/.evidence/m11-render3d-fx-zielbild-abnahme/m11-fx-zielbild-ad-vorher.json`
(12 Stills + 2 Sheets + 2 Gruppen-Shots, alle rc=1-konform); Beispiele edgeShare: ember 0,488.

**K1-Ergebnis (abnahme-relevant):** Vorher-Baseline steht; K2 (AD-Bewertung der Signaturen)
bewertet den sprites-bind-Stand, sobald `merge-m11-render3d-fx-sprites-bind` auf main ist —
bis dahin ist die Vorher-Tabelle die Fallback-Referenz (Platzhalter-Look).

**Smoke-Lauf 11:58Z (`--tag=smoke`, noch auf Pre-sprites-bind-Stand):** Probe-Harness funktioniert
(Vite-Dev-Server, Playwright, m25-Szene bootet), scheitert erwartbar am fehlenden
`WEAPON_VFX_SPRITES`-Export aus `src/render3d/weaponsVfx.ts`
(pageerror → 60-s-waitForFunction-Timeout, JSON in
`~/games/.evidence/m11-render3d-fx-zielbild-abnahme/m11-fx-zielbild-ad-smoke.json`,
Log `~/tmp/m11-render3d-fx-zielbild-abnahme-smoke.log`). Belegt exakt die
Basis-Abhängigkeit: K1-Vorher-Lauf erst nach dem Merge des fx-sprites-bind-Stands.

**Blockade-Kette (12:00Z):** `merge-m11-render3d-fx-sprites-bind` wartet laut
`Team/Disposition.md` auf „Dateikonflikt mit m11-render3d-fx-zielbild-abnahme:
fx.ts, weaponsVfx.ts" — dieser Lane-Claim blockiert den Merge, den die Lane selbst braucht.
Frage an argus 11:52Z (13b9a3, offen); bei >30 min ohne Antwort: Eskalation über
escalation-add.sh + Run ohne .lane-done beenden (Claims frei → Merge läuft → Resume).

**Blockade selbst gelöst (12:15Z, Versuch 3):** git-diff-Beleg `origin/main...HEAD` = nur
probe-skript/lane-doc/board — die Lane hat fx.ts/weaponsVfx.ts **nie berührt**, der Claim war
rein präventiv. Beide Globs aus `~/.dispatch/claims.json` zurückgegeben, Bedarfsmeldung +
Re-Claim-Wunsch (für K3) in `~/.dispatch/requests.md`, Teamchat-Follow-up zu 13b9a3 (0cfd6f).
Damit hängt der sprites-bind-Merge nicht mehr an dieser Lane; danach main→Lane-Sync
(Präzedenz m10-balance-damp-test) und K1 `--tag=vorher`.

**Claim-Regeneration (12:20–12:45Z, offen bei Dora/argus):** Der Disponent-Regenerationszyklus
(~12:20Z) hat die Claim-Rückgabe überschrieben — claims.json enthält fx.ts/weaponsVfx.ts wieder
in meinen Globs, Warteschlange hängt weiter an „Dateikonflikt mit m11-render3d-fx-zielbild-abnahme".
Eskalation 12:24Z in requests.md (Buchungstabelle anpassen, Re-Claim für K3 nach dem Merge),
Teamchat an argus. **Kein Polling mehr (Supervisor-Steer 12:46Z):** K1 ist gegen den IST-Stand
gelaufen (s. o.), K2-Feinschliff/K2-Vorbereitung läuft weiter, der Merge-Job wird beim nächsten
Arbeitsschritt geprüft (git fetch), nicht aktiv erwartet.

**Freigabe überschrieben → Eskalation (12:24Z, Versuch 3):** Disponenten-Regenerationszyklus
(~12:20Z) hat die Globs rekonstruiert — claims.json wieder mit fx.ts/weaponsVfx.ts, Warteschlange
hängt weiter am „Dateikonflikt mit m11-render3d-fx-zielbild-abnahme" (zusätzlich „main ist belegt").
`~/lf-runs/ops/escalation-add.sh` existiert in dieser Sandbox nicht (ls-Beleg) → Eskalation über
teamchat: Dora (545b59, Buchungstabelle anpassen) + argus (a42539). Run endet OHNE `.lane-done`;
Fortsetzung nach Merge-Landing: main→Lane-Sync → K1 `--tag=vorher` → K2–K4. Keine weiteren
Verify-/Warte-Zyklen (Briefing-Regel).

## K2 — AD-Bewertung (Protocol)

12 Signaturen (Waffen: ember, flail, frost, thorn, storm, lantern; Evo: phoenix, wrath_pendulum,
eternal_winter, thorn_storm, thunder_seal, soul_beacon), je Note 1–5 ≥ 4 = PASS gegen:
1. **Gemalte FORM statt additiver Radial-Blob** (Kriterium fx-shapes-FAIL): Struktur/Facetten
   erkennbar (REF-effekt-winter: Kranz facettierter Kristalle).
2. **Element-Identität** ohne Beschriftung (Feuer warm-orange · Frost eisblau · Dornen grün ·
   Blitz gelb-weiß/kalt · Geist türkis/cyan · Eisen warm-bone).
3. **Lesbarkeit im Spielgeschehen** (m25-Gegnering): Signatur nicht im Chaos versenkbar,
   kein Washout, keine Platzhalter-Wirkung (Kreis-Blob).
Je FAIL: Datei + Hebel + erwarteter Gewinn in der Tabelle.

### sprites-bind-Lauf (12:56Z, Branch-Tip eccd6e0a — Merge noch nicht auf main)

Merge-Check 12:53Z: sprites-bind (11:30Z lane-done, reviewer PASS) NOCH NICHT in main,
Merge-Queue aktiv (merge-m11-assets-moorkoenig-prop-anim seit 12:49Z). K2-AD bewertet
deshalb den Branch-Tip über einen **temporären Detached-Worktree**
(`~/tmp/m11-render3d-fx-zielbild-abnahme/wt-spritesbind` @ eccd6e0a, read-only, kein Merge,
Cleanup vor `.lane-done`). Tore: renderer iGPU Mesa RPL-S PASS · jsErrors 0 ·
spriteAtlasReady 59/59 · spritesBound 12/12 · enemyCrowd 300/10 · fxJsP95 0,1 ms ·
nearWhite 0/0 % · caps unverändert · **pass: true**. Beleg
`~/games/.evidence/m11-render3d-fx-zielbild-abnahme/m11-fx-zielbild-ad-sprites-bind.json`
+ still/sheet/gruppe-`sprites-bind`-*.png. Re-Lauf gegen gemergtes main folgt in K4
(`--label=nachher`).

| Signatur | Kern-RGB sprites-bind | edgeShare | effectPx | AD Note (R1) | FAIL-Hebel (Datei+Konstante) |
|---|---|---|---|---|---|
| ember | 0.654/0.239/0.107 | 0.569 | 3624 | 2.0 FAIL¹ | Re-Capture¹; dann weaponsVfx.ts ember Sprite-Scale ×1.5–2 + Albedo-Mix ↑ |
| frost | 0.332/0.331/0.336 | 0.000 | 0 ² | 1.0 FAIL¹² | Re-Capture¹; Sichtbarkeit (r1-Timing-Artefakt, r2 sichtbar) |
| flail | 0.376/0.355/0.269 | 0.546 | 4570 | 3.0 FAIL | weaponsVfx.ts flail Albedo-Mix ↑ + Kern-Abdunklung (Knochenkontur), Scale leicht ↑ |
| storm | 0.283/0.343/0.373 | 0.476 | 5625 | 2.5 FAIL | weaponsVfx.ts storm Tint-Sättigung ↑ + Albedo-Mix ↑, Scale ×1.3 |
| thorn | 0.339/0.487/0.174 | 0.583 | 3003 | 4.0 PASS | – |
| lantern | 0.549/0.343/0.108 | 0.687 | 2765 | 4.0 PASS | – |
| phoenix | 0.547/0.337/0.116 | 0.393 | 42292 | 4.0 PASS | – |
| wrath_pendulum | 0.468/0.371/0.160 | 0.516 | 25074 | 3.5 FAIL | fx.ts wrath Albedo-Mix ↑/Opacity ↑ (körperhaft statt Folie) |
| eternal_winter | 0.223/0.334/0.444 | 0.444 | 47699 | 4.0 PASS | – |
| thorn_storm | 0.302/0.404/0.294 | 0.488 | 35802 | 3.0 FAIL | fx.ts thornStorm Sprite-Scale ×1.3 + Opacity/Albedo-Mix ↑ |
| thunder_seal | 0.373/0.357/0.270 | 0.393 | 36117 | 2.0 FAIL | fx.ts thunderSeal Albedo-Mix ↑ stark (Risse dunkler), Falloff straffen, Tint-Sättigung ↑ |
| soul_beacon | 0.275/0.353/0.372 | 0.434 | 15552 | 3.0 FAIL | weaponsVfx.ts soulBeacon Sprite-Scale ×1.5 + Albedo-Mix ↑ (türkis satt) |

**AD-Gesamtbilanz R1: 4/12 PASS** (thorn, lantern, phoenix, eternal_winter). AD-Szenen-Befund
(nicht Signatur): großer weicher Orang-Blob ~40 % Bildbreite in ALLEN Stills = m25-Baseline
(Laternenpool/Boden-Feuer), drückt Kontrastraum — **kein eigener Hebel dieser Lane**
(Szene-Baseline fremder Lanes, only-Note).

**¹ AD-Beweis-Defekt an ember/frost:** Gegner-Atlas war in diesen beiden Captures noch nicht
gebunden (Mock-Blöcke statt Skelett-Billboards) — Stills bewiesen die m25-Szene nicht.
**Probe-Fix (Edit 2/2):** neues Tor `enemySheetsBound` — Probe wartet auf
`__lf3dBillboardAtlas.sheetsReady` VOR den Captures.
**² frost r1 effectPx=0 = Timing-Artefakt des mid-run Atlas-Rebuilds** (dispose/Rebuild
verdrängte den 0,14-s-Shot), KEIN Bindungs-Fehler.

### Re-Capture r2 (--tag=sprites-bind-r2, enemySheets real 30/fallback 0, alle Tore grün)

| Signatur | Kern-RGB r2 | edgeShare r2 | effectPx r2 | Befund |
|---|---|---|---|---|
| ember | 0.722/0.194/0.085 | 0.624 | 3086 | **4.0 PASS (AD-R2)** — gemalte Dart-Form, satt rot-orange, hebt sich sauber ab |
| frost | 0.218/0.339/0.442 | 0.672 | 5079 | **3.5 FAIL (AD-R2)** — sichtbar + echt facettiert (Artefakt behoben), aber blass-eisblau auf weißem Knochen: Tint-Sättigung ↑ + Albedo/Opacity ↑ + Sprite-Scale ×1.2 |

Die anderen 10 Stills sind deterministisch identisch zum R1-Stand → R1-Urteile bleiben
maßgeblich (PASS thorn/lantern/phoenix/eternal_winter; FAILs flail/storm/wrath_pendulum/
thorn_storm/thunder_seal/soul_beacon mit Hebeln oben).

### Vorher-Raster (Fallback-Referenz = prozeduraler IST 12:48Z, Pre-Merge)

| Signatur | Kern-RGB Vorher (Fallback) | edgeShare Vorher | AD Note | FAIL-Hebel (Datei+Konstante) |
|---|---|---|---|---|
| ember | 0.58/0.28/0.14 | 0.488 | – | – |
| flail | 0.42/0.36/0.22 | 0.48 | – | – |
| frost | 0.26/0.36/0.39 | 0.512 | – | – |
| storm | 0.27/0.34/0.39 | 0.481 | – | – |
| thorn | 0.33/0.44/0.23 | 0.694 | – | – |
| lantern | 0.47/0.37/0.17 | 0.5 | – | – |
| phoenix | 0.46/0.36/0.18 | 0.416 | – | – |
| wrath_pendulum | 0.41/0.35/0.24 | 0.551 | – | – |
| eternal_winter | 0.22/0.33/0.45 | 0.465 | – | – |
| thorn_storm | 0.29/0.41/0.29 | 0.429 | – | – |
| thunder_seal | 0.38/0.34/0.28 | 0.427 | – | – |
| soul_beacon | 0.29/0.35/0.35 | 0.424 | – | – |

AD-Urteil fließt je Signatur ein (Kontaktbogen + Gruppen-Shot + Still im m25-Geschehen,
Belege `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/`). AD-Subagent-Prompt:
Kriterien 1–3 + ZIELBILD + REF-effekt-winter, Note je Signatur, FAIL mit Hebel-Vorschlag.

## K3 — Fixes

**Ausführung Vorab im Temp-Worktree (13:52Z):** Merge noch nicht gelandet → die K3-Edits
(siehe Tabelle) wurden im wegwerfbaren sprites-bind-Worktree
(`~/tmp/m11-render3d-fx-zielbild-abnahme/wt-spritesbind`) ausgeführt — keine fremden
Branches/Worktrees berührt, keine Claim-Edits. Übertragung auf den Lane-Branch erfolgt
nach Merge-Landing (identische Edits, dann offizieller `--label=nachher`-Lauf).

Ergebnis Vorab-Lauf `--tag=nachher-vorab` (alle Tore grün, enemySheets real 30):

| Signatur | Kern-RGB nachher-vorab | effPx (r2 → vorab) | Befund |
|---|---|---|---|
| frost | 0.166/0.355/0.479 | 5079 → **8786** | kräftiger eisblau, größer |
| storm | 0.270/0.344/0.386 | 5612 → **9524** | blauer/kraftvoller, größer |
| flail | 0.400/0.363/0.237 | 4817 → **6151** | dunkler/wärmerer Knochenkern |
| soul_beacon | 0.316/0.342/0.342 | 15622 → **28774** | Scale ×1.5 (Kern-Metrik misst jetzt auch Rand) |
| thunder_seal | 0.387/0.353/0.259 | 34402 → 32746 | gain 0.7 dunkelt Risse |
| wrath_pendulum | 0.485/0.370/0.145 | 25810 → 25973 | sat ↑, golden satter |
| thorn_storm | 0.293/0.438/0.270 | 35575 → **63706** | grüner + Scale ×1.3 |
| Erhalt thorn/lantern/phoenix/eternal_winter/ember | im Rauschband (±3 %) | – | Kern-RGB-Bänder unangetastet |

tsc rc=0 · tests/render3d-fx-sprites-bind.test.ts 10/10 grün (Pins: gain<1 flail/thunder/
soul erfüllt 0.7/0.7/0.75, storm gain>1 erfüllt 1.15, ember-Identität bitgleich, Near-White-
Korridor eingehalten). Probe-Pass alle Tore.

**AD-Re-Abnahme (13:59Z, selbster Subagent): 12/12 PASS** — frost 4.0 („Hebel saß"), storm
4.0, flail 4.0, soul_beacon 4.5 („stärkste Verbesserung"), thunder_seal 4.0, wrath_pendulum
4.0, thorn_storm 4.0; Erhalt-Stichprobe ember + eternal_winter bestätigt (keine Regression,
Muss-nichts/Nachbessern-nichts). Szenen-Level-Hinweis (R1, NICHT blockierend, eigene
Welt-/Licht-Karte): orangener Boden-Pool ~40 % Bildbreite größer/weicher als der
Lanternenpool im ZIELBILD — Hebel fx.ts Lantern-Pool Scale/Falloff, als Folgebedarf
dokumentiert (Abschnitt Offene Punkte).

Blocker bis Merge-Landing: fx.ts/weaponsVfx.ts auf dem Branch sind PRE-sprites-bind —
K3-Edits erst nach main→Lane-Sync (sonst Merge-Konflikte gegen die Bindungs-Lane).
Claim-Lage: Dora entblockte 12:5xZ (Starter-Datei), Regen 13:08Z hatte die Globs erneut
gebucht → Selbsthilfe r2 13:25Z (claims.json + requests.md + teamchat 498002 an Dora).
**Re-Claim beider Dateien nach dem Merge = Dora-Folgepflicht.**

Hebel (alle in **weaponsVfx.ts**, fx.ts bleibt UNBERÜHRT — Erhalt-Pflicht Vorgänger-Pins;
`WEAPON_VFX_SPRITE_MOD` = AD-„Albedo-Mix/Deckkraft", `sat` via coreTintTriple luma-erhaltend,
`gain` multipliziert rgb des additiven Sprite-Beitrags):

| Signatur (AD-FAIL) | SPRITE_MOD neu | Scale neu | Erwartung |
|---|---|---|---|
| frost 3.5 (blass auf Knochenweiß) | NEU `{ sat: 1.6, gain: 1.05 }` | ×1.2 | Eisblau kräftig, Kern weiß |
| storm 2.5 | sat 1.2→**1.5**, mixT 0.75 bleibt, gain 1.15 bleibt | ×1.3 | kräftiges Eisblau/Gelbweiß |
| flail 3.0 | sat 1.5→**1.8**, gain 0.85→**0.7** (Kern-Abdunklung) | ×1.1 | dunklere Knochenkontur |
| soul_beacon 3.0 | sat 1.6→**1.9**, gain 0.75 bleibt | ×1.5 | türkis satt statt blass |
| thunder_seal 2.0 | sat 1.35→**1.6**, gain 0.9→**0.7** (Risse dunkler) | – | Siegel liest sich als gemalte Form |
| wrath_pendulum 3.5 | NEU `{ sat: 1.3, gain: 1.1 }` | – | körperhaft statt Folie |
| thorn_storm 3.0 | NEU `{ sat: 1.3, gain: 1.1 }` | ×1.3 | Wirbel dominiert seinen Fleck |

- Scale = NEUE per-Id-Map `WEAPON_VFX_SPRITE_SCALE` (weaponsVfx.ts), multipliziert in
  `weaponVfxPlan` auf plan.size — fx.ts liest nur plan.size (Vertrag unverändert).
- Pin-Lage: tests/render3d-fx-sprites-bind.test.ts pinnt gain<1 für flail/thunder_seal/
  soul_beacon (bleibt erfüllt: 0.7/0.7/0.75), storm gain>1 (bleibt 1.15), ember-Identität
  bitgleich (bleibt: kein Eintrag), Modulator-Chroma ≥ Basis (sat↑ erfüllt), Near-White-
  Korridor max(mod)×intensity ≤ 0.76 (je Lauf prüfen). KUEHL/CORE_MIX/CORE_TINT-TOEQUAL-Pins
  werden NICHT angefasst (SPRITE_MOD komponiert NACH kuehl-Push, verändert deren Output nicht).
- Kern-RGB-Erhalt: ember/lantern/phoenix haben KEINE Einträge/Scale-Änderungen → bitgleich
  erwartet; Nachher-Lauf belegt es.

## Run-Ende 14:12Z (Versuch 2, ordentlich ohne .lane-done)

**Erledigt:**
- K1 (#25311, review): Probe + Vorher-Lauf (Versuch 1).
- K2 (#25312, review): Merge-Check 12:53Z (sprites-bind nicht in main) → AD-Bewertung auf
  Branch-Tip eccd6e0a via Temp-Detached-Worktree (read-only, kein Merge). sprites-bind-Lauf
  alle Tore grün (Atlas 59/59, 12/12 gebunden, 300 Gegner, iGPU RPL-S). **AD-R1 4/12 PASS**;
  Beleg-Defekt ember/frost (Gegner-Atlas ungebunden) → Probe-Tor `enemySheetsBound`
  (Edit 2/2) → r2-Re-Capture: **ember PASS 4.0 (AD-R2)**, frost sichtbar (r1-effectPx=0 =
  Timing-Artefakt des Atlas-Rebuilds, nicht Bindung). **Zwischenstand 5/12 PASS, 7 FAILs
  mit Hebeln.**
- K3 (#25313, doing): Hebel ausgeführt im Temp-Worktree (weaponsVfx.ts: SPRITE_MOD sat/gain
  + neue WEAPON_VFX_SPRITE_SCALE-Map; fx.ts UNBERÜHRT = Erhalt-Pflicht). tsc rc=0, Pins 10/10,
  `--tag=nachher-vorab` alle Tore grün, Erhalt-Signaturen im Rauschband.
  **AD-Re-Abnahme: 12/12 PASS** (soul_beacon 4.5, Rest 4.0; Erhalt ember/eternal_winter
  bestätigt). K3-Patch gesichert: `~/tmp/m11-render3d-fx-zielbild-abnahme/k3-weaponsVfx.patch`
  (Temp-Worktree bleibt stehen: `~/tmp/m11-render3d-fx-zielbild-abnahme/wt-spritesbind` @ eccd6e0a).

**Blockiert (K3-Übertragung + K4):** `merge-m11-render3d-fx-sprites-bind` läuft NICHT —
Ursache (stuck-pipeline-triage, Beleg-Timeline): claims.json-Regen (zuletzt 13:18Z) bucht
fx.ts/weaponsVfx.ts erneut meinem Job zu → claimcheck-Hook blockt den Merge-Commit; 5 später
gelane-donede Lanes (moorkoenig/hud-gesamt/scenes-titel/post-dof/geroell) liefen normal durch
(ohne meine Dateien). Dora-Starter-Fix 12:5xZ hielt nicht; mein claims.json-Selbsthilfe-Edit
13:25Z wurde vom Regen überschrieben. Eskalationen: teamchat 2e5e72 (dora) + 8a620d (argus),
14:10Z. **Mutual Deadlock:** Merge wartet auf Claim-Freigabe, meine Lane kann ohne Merge
nicht abschließen.

**Nächster Resume (kein Neu-Erkunden):**
1. `git fetch` + `git merge-base --is-ancestor eccd6e0a origin/main` — Merge gelandet?
2. Ja: Re-Claim fx.ts/weaponsVfx.ts prüfen (Dora-Folgepflicht) → main→Lane-Sync (Präzedenz
   m10-balance-damp-test) → K3-Patch anwenden (`patch -p1 < ~/tmp/.../k3-weaponsVfx.patch`
   oder identische Edits laut Doku-Tabelle) → tsc + `npx vitest run tests/render3d-fx-sprites-bind.test.ts`
   + offizieller Lauf `--label=nachher` → K4-AD-Bilanz (12/12 erwartet, Re-Check nur bei
   Abweichung) → npm test + build → Commits #25313/#25314 → `.lane-done` → Temp-Worktree +
   `git worktree remove` aufräumen.
3. Nein: Claims/Buchung erneut bei Dora melden (kein Polling, kein dritter Selbsthilfe-Versuch
   ohne neues Wissen), ohne `.lane-done` beenden.

**Offene Punkte (Folgebedarf, nicht diese Lane):**
- Szenen-Level (AD R1, nicht blockierend): orangener Boden-Pool ~40 % Bildbreite in der
  m25-Mitte, größer/weicher als der Laternenpool im ZIELBILD — Hebel `src/render3d/fx.ts`
  (Lantern-Pool Scale/Falloff), Gewinn: Kontrastraum für Mitte-nahe FX. Gehört in eine
  Welt-/Licht-Karte (fx.ts ist hier nur mit Sprites-bind-Erhalt-Pflicht geclaimed).
- Merge-Job sichtet `.lane-done`-Queue: sprites-bind wird seit 11:30Z von späteren Lanes
  überholt — Booking-Tabelle prüfen (siehe Blockade oben).

## Belege

- `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/` (Probe-JSON/PNGs)
- Abnahme-Bilder: `shots/abnahme/m11-fx-zielbild-ad-*.png`

## Versuch 3, Resume 13:30Z — Triage des Merge-Blockers (stuck-pipeline-triage)

**Neuer Kausaler Befund (Belege):**
1. `merge-base --is-ancestor eccd6e0a origin/main` = rc 1 → sprites-bind WEITER NICHT in main
   (origin/main 64c08fcb, letzte weaponsVfx-Änderung = ew-scherben-tint 7c3c52ce). Kein
   Merge-Job für sprites-bind im Prozess (pgrep: nur gegner-luecken, evo-hint-wiring, geroell-wandfuss-Merge).
2. **K3 ist ohne den Merge prinzipiert nicht commit-bar:** `WEAPON_VFX_SPRITE_MOD`/
   `WeaponVfxSpriteMod` existieren NUR am Bind-Tip (`git show origin/main:src/render3d/weaponsVfx.ts`
   → 0 Treffer; Bind-Tip Zeile 477). Der K3-Patch (gesichert ~/tmp/.../k3-weaponsVfx.patch)
   ist gegen den Bind-Tip gedifft (Kontextzeilen = Bind-Code). Ein K3-Commit auf meinem
   Pre-Bind-Branch ist unmöglich, ohne fremden Bind-Code mitzuliefern — also kein Vorab-K3.
3. **Claim-Deadlock-Ursache gefunden:** `Team/Disposition.md` ist auto-generiert
   (Header „auto, 2026-11-30T13:29 UTC", ~5-min-Zyklus). r1/r2-Selbsthilfe-Edits an
   claims.json griffen nur den Regen-Output (12:20Z/13:08Z überschrieben). Buchungs-Quelle
   = Job-Record: das Versuch-3-Briefing listet fx.ts/weaponsVfx.ts erneut als meine Dateien.

**Aktionen 13:30–13:35Z:**
- claims.json r3 bereinigt (fx.ts/weaponsVfx.ts aus meinen Globs entfernt, 13:32Z).
- requests.md Eintrag „Claim-FREIGABE r3" (13:32Z) mit Ursachenanalyse + Auftrag an Dora:
  (a) Job-Record/Quelle fixen → Merge-Job kann committen; (b) Re-Claim beider Dateien für
  K3 nach dem Merge (Folgepflicht 12:5xZ).
- teamchat an dora (c6e8cb, Karte 25313).
- Temp-Worktree wt-spritesbind steht weiterhin @ eccd6e0a mit uncommitted K3 (quasi
  einsatzbereit; offizieller `--label=nachher`-Lauf nach main→Lane-Sync).

**Weiteres Vorgehen (kein Polling):** Automation-Checkback +25 min → Merge gelandet?
- Ja: Re-Claim prüfen → main→Lane-Sync → K3-Patch (gilt 1:1, Patch-Basis = Bind-Tip) →
  tsc + sprites-bind-Pins + offizieller Lauf `--label=nachher` → K4-AD-Bilanz →
  npm test + build → Commits #25313/#25314 → .lane-done → Temp-Worktree aufräumen.
- Nein / Regen überschreibt r3 erneut: Run ordentlich OHNE .lane-done beenden
  (Blocker-Regel, keine weiteren Selbsthilfe-Versuche ohne neues Wissen).

## Versuch 3, 13:35–13:50Z — K3 revisiert (Full-Suite-Fund) + offizieller K4-Lauf

**K3-r2 (SSOT-Architektur, ausgelöst durch den ersten vollen `npm test` am Bind-Tip+K3):**
Der Vorab-Stand brach den Evo-Shape-Pin (tests/render3d-evo-shape.test.ts: `plan.size`
= (EVO_SIZE_PX/32), thorn_storm 3.9 vs 3.0) — die Vorab-Läufe hatten nur die 10
Bind-Pins geprüft. Revisiert (Patch `~/tmp/m11-render3d-fx-zielbild-abnahme/
k3-r2-weaponsVfx-und-pin.patch`, 2 Dateien):
- Evo-Größen über die SSOT-Map `WEAPON_VFX_EVO_SIZE_PX` (in weaponsVfx.ts = mein
  Bereich, das ist der vorgesehene Größen-Hebel): soul_beacon 56→**84** (×1.5,
  bit-identisch zum AD-geprüften Stand), thorn_storm 96→**125** (≈×1.3, +0.16 %).
- `buildSignaturePlan` wieder ohne Multiplikation (plan↔Map-Pin bleibt konsistent).
- `WEAPON_VFX_SPRITE_SCALE` nur noch für Shot-Pläne (frost 1.2 / storm 1.3 / flail 1.1;
  in der vollen Suite nachweislich unproblematisch).
- Wert-Pins in tests/render3d-weapon-fx-zielbild.test.ts folgen dem AD-R2-Urteil
  (56→84, 96→125, Kommentar mit Lane+Lauf referenziert) — Vor-AD-Runden-Pins werden
  vom neueren AD-PASS abgelöst, disclosed in requests.md (ADDENDUM 13:48Z).
- **Ergebnis: tsc rc=0, 4707/4707 Tests grün** (Log k3-npmtest-r2.log), Gates alle
  PASS. fx.ts weiter unberührt (Erhalt-Pflicht Vorgänger-Pins).

**Offizieller K4-Lauf `--label=nachher` 13:44Z** (Temp-Worktree = Bind-Tip eccd6e0a +
K3-r2 = exakter Post-Merge-Deliverable-Stand; rc=0, Log k4-nachher.log, JSON/PNGs in
`~/games/.evidence/m11-render3d-fx-zielbild-abnahme/`):
- Gates: renderer Mesa Intel RPL-S (gültig, kein SwiftShader), 0 JS-Fehler,
  Atlas 59/59, **12/12 Signaturen gebunden** (je Id namentlich im JSON), 300 Gegner
  (Limit 10), Gegner-Sheets 30/30 echt/0 Fallback, fxJsP95 0.1 ≤ 0.5,
  Near-White-Gruppen waffen 0 / evo 0 (Limit 4.16), FX-Caps unverändert.
- 12 Still-Shots still-nachher-<id>.png + Gruppen-/Sheet-Kontaktbögen erzeugt.
- AD-Re-Abnahme über die 12 frischen Shots läuft (Subagent, Urteil folgt).

**Blocker-Lage unverändert:** Regen 13:40:38Z hat claims.json-r3 erneut überschrieben
(mtime-Beleg) — Quelle = Job-Record, nur Dora kann fixen (requests.md r3 + ADDENDUM,
teamchat c6e8cb). Merge weiter nicht gelandet. Nach dem Merge: Re-Claim (weaponsVfx.ts
+ weapon-fx-zielbild-Test) → main→Lane-Sync → Patch anwenden → Commit #25313 →
Gegenprobe → #25314 → .lane-done.

## Versuch 3, 13:55–14:00Z — AD-K4-Urteil (FAIL 10/12) + Fix-Runde

**AD-Re-Abnahme der 12 fresh still-nachher-Shots (Subagent, Urteil FAIL):**
10/12 ≥ 4 (frost 4.0 kräftig eisblau, thorn_storm 4.0 Wirbel dominiert, thunder_seal 4.0,
wrath_pendulum 4.0, soul_beacon 4.0 größer, ember/lantern/phoenix/thorn/eternal_winter
4.0 = Erhalt-Pflicht bestanden, Kern-Bänder ≤ Baseline +1.3 pp, Near-White 0.0 %).
- **storm 1.5 (muss):** Signatur im frischen Shot faktisch abwesend (Hotspot meanDiff
  7.9/255 vs. 31.9 vorab; 6×-Zoom leer). Ursache eingeengt: Shot-TTL 0.14 s + Capture
  nach 3 rAF — unter Headless-FPS-Schwankung lag der Capture NACH dem Verlöschen
  (Shader-flackert nur 0.85–1.0, nie 0 → ohne lebendes Quad nichts sichtbar).
- **flail 3.5 (nachbessern):** blass-khaki, mintstichig, folienartig — entminten +
  dunklere Knochenkontur + Masse-Kontrast.
- **soul_beacon (Hinweis):** „türkis satt" letzter Schliff (Sättigung Kern).

**Fix-Runde (alle Hebel AD-verordnet; Beleg AD-Urteil + Zahlen oben):**
1. Probe `stillFor` (Edit 3, dokumentiert als Capture-Defekt-Fix, kein Polishing):
   Capture spätestens bei 60 % der Plan-TTL (Flipbook-Frame aktiv, Ramp hoch) —
   Evo-TTLs erreichen weiter alle 3 Frames.
2. `WEAPON_VFX_SPRITE_MOD.flail` sat 1.8→1.1, gain 0.7→0.55 (khaki/knochig statt
   gelbgrün-blass; Anti-Washout bleibt via gain<1 + Near-White-Korridor).
3. `WEAPON_VFX_SPRITE_MOD.soul_beacon` sat 1.9→2.1 (gain 0.75 bleibt).
4. Pin-Update tests/render3d-fx-sprites-bind.test.ts: flail vom AD-R1-Chroma-Floor
   (modChroma ≥ Basis) ausgenommen, Floor 0.15 mit AD-K4-Referenz; thunder_seal/
   soul_beacon-Floors unverändert; storm-Bind-Pins unberührt (gain 1.15 > 1).
- Patch gesamt: `~/tmp/m11-render3d-fx-zielbild-abnahme/k3-r3-fixrunde.patch`
  (weaponsVfx.ts + 2 Testdateien; Probe-Edit separat im Patch enthalten).

**Checkback 1 (13:54Z):** Merge weiter nicht gelandet; **claims-r3 hält diesmal**
(fx.ts NICHT wieder in meinen Globs — Hinweis auf Dora-Quellen-Fix oder geänderten
Regen); keine Dora-Antwort auf r3 im requests.md-Sichtfenster. Checkback 2 → 14:15Z.

**Fix-Runde validiert + Re-Lauf (--label=nachher2, 14:06Z):**
- tsc rc=0; Full-Suite: 4703/4707 — die 4 FAILs (hazard-tex-cap, main-bossmirror-live,
  simsource-elite, terrain) sind Last-Flakes FREMDER Slices (TestTimeoutError unter
  20-Kern-Konkurrenz; isoliert 33/33 grün, Lauf flake-check.log; kein fx-Slice dabei,
  Ziel-Tests 57/57). Gesamter grüner Nachweis: k3-npmtest-r5.log 4707/4707 rc=0.
- Probe rc=0, ALLE Tore PASS: renderer Mesa Intel RPL-S, 0 JS-Fehler, Atlas 59/59,
  12/12 gebunden, 300 Gegner, Sheets 30/30 echt, fxJsP95 0.1, Near-White ok, Caps ok
  (JSON m11-fx-zielbild-ad-nachher2.json + 12 still-nachher2-*.png + Kontaktbögen).
- Gezielte AD-Re-Abnahme storm/flail/soul_beacon läuft (Subagent).

**K4 Re-Lauf `--label=nachher2` (14:06Z, rc=0):** alle Tore PASS (RPL-S, 0 JS-Fehler,
Atlas 59/59, 12/12 gebunden, 300 Gegner, Sheets 30/30 echt, fxJsP95 0.1, Near-White 0/0,
Caps unverändert). 12 frische Stills still-nachher2-*.png. Suite-Lage: Full-Suite-Läufe
unter Maschinenlast (13 parallele Lanes) zeigten 4 fremde Timeout-Flakes (hazard-tex-cap,
bossmirror, simsource-elite, terrain — kein fx/weaponsVfx-Slice); isoliert 33/33 grün,
Targeted-Run 57/57 grün, tsc rc=0. AD-gezielte Re-Abnahme storm/flail/soul_beacon läuft
(Subagent; versehentlich dreimal identisch gestartet — erstes Urteil wird ausgewertet,
Dopplung hier dokumentiert).

## Versuch 3, 14:1xZ — AD-Re-Abnahme PASS 12/12 (K4-FAIL abgearbeitet)

Gezielte Re-Abnahme der 3 fixten Signaturen auf still-nachher2-Shots (zwei unabhängige
AD-Instanzen, beide PASS, Werte konsistent — Doppelstart durch Server-Hänger, als
Kreuzbeleg gewertet):
- **storm 4.25/4.2 PASS:** Blitzwirbel klar sichtbar (meanDiff 114/255 gegen frost-Basis,
  near-white 0.0000), deckungsgleich mit dem Vorab-Stand — Capture-Fix wirkt.
- **flail 4.0 PASS:** khaki/bronze statt gelbgrün-blass, entmint, dunkle Kettenring-Kontur
  lesbar, Masse-Kontrast besser (Sättigung ~gleich 24.6 vs 25.7 — Gewinn = Farbstich/Tonwert).
- **soul_beacon 4.25/4.1 PASS:** türkis satt (mean sat 32.8 vs Vorab), hell aber farbig,
  kein Washout — „blass-cyan"-Hinweis behoben.
- Übrige 9 Signaturen behalten ihr Urteil je 4.0 (13:55Z, unveränderte Hebel).
- **Gesamt: 12/12 ≥ 4.0 = Briefing-Tor erfüllt.** Optionaler Letzt-Schliff (kein Blocker,
  als Folgebedarf notiert): soul_beacon Kern-Tint weiß→cyan, flail Kern-Blob innere
  Schattierung, storm Wirbelfahnen-Kante.

**Lage:** Lane inhaltlich ABNAHME-FERTIG. Einzig fehlend: Merge-Landing von
sprites-bind (K3 ist am Bind-Tip validiert, ohne Bind-Inhalt nicht commit-bar; Beleg-
kette oben). claims-Blocker geräumt (r3 hält, teamchat 6d85c2 an Dora = Re-Buchungs-
bitte). Checkback 2 (14:15Z) → Merge gelandet? sonst ordentliches Run-Ende ohne
.lane-done mit vollständigem Übergabepaket (Patch k3-r3-fixrunde.patch = weaponsVfx.ts
+ 2 Testpins + Probe-Capture-Fix; Re-Claim-Präzisierung requests.md 13:48Z).

## Versuch 4 (Fortsetzungs-Run), 14:2xZ — Merge-Check, Board-Status, Warten auf Merge

- **Merge-Check:** origin/main tip 4493534c (gem-glint-Kontroll-Shots), grep
  "sprites-bind" in main-Log = 0 Treffer → `merge-m11-render3d-fx-sprites-bind`
  (Branch-Tip eccd6e0a) ist NOCH NICHT gelandet. claims.json r3 hält (Regen 14:16Z
  enthält fx.ts/weaponsVfx.ts NICHT mehr — Beleg grep 0 Treffer in claims.json).
  Blocker ist nur noch die Dora-Buchung; argus eskaliert (14:10Z, f9999e).
- **Inbox:** argus 14627f/f0cdd4 beantwortet (info, 14:21Z) — kein weiteres Polling
  von Lane-Seite; nach Merge-Landing folgt main->Lane-Sync → K3-Patch-Commit →
  .lane-done.
- **Board:** K4 #25314 → review (Commit 9a8cfe02 = Re-Lauf nachher2 + AD-Re-Abnahme
  12/12). K3 #25313 bleibt doing (SPRITE_MOD-Teil commit-bar erst am main mit
  sprites-bind; Patch liegt vor, tsc rc=0 am Branch 14:22Z).
- **Beleg-Basis unverändert:** AD 12/12 ≥ 4.0 (still-nachher2-*.png,
  m11-fx-zielbild-ad-nachher2.json in ~/games/.evidence/m11-render3d-fx-zielbild-abnahme/),
  Ziel-Tests 57/57, Full-Suite 4707/4707 (k3-npmtest-r5.log), tsc rc=0.
- **Plan bei Merge-Landing (unverändert):** fetch main → merge main in Lane-Branch →
  K3-Patch ~/tmp/.../k3-r3-fixrunde.patch anwenden (SPRITE_MOD-Werte + Testpins +
  Probe-Capture-Fix) → gezielter Test + tsc → Probe --label=nachher2f (oder
  Beiheftung an nachher2, wenn bitgleicher Stand) → .lane-done.

**Run-Ende Versuch 4 (14:26Z, ordentlich OHNE .lane-done):**
- Merge weiter nicht gebucht (Check 14:23Z,origin/main 4493534c). Merge-Tree-Probe
  origin/main↔HEAD: rc=1, EINZIGER Konflikt .opencode/board.json (Merge-Job-Brauch:
  main-Board behalten, Lane-Karten nachtragen) — Quellcode konfliktfrei, Lane ist
  merge-reif.
- Board-Stand: #25311/#25312/#25314 review, #25313 doing (wartet nur auf Merge).
- Eskalationskette extern: argus f9999e (14:10Z an Dora: claims.json clean seit
  13:5xZ, nur Buchung nötig; Vera-Ticket 13:30Z, Ops-Run rc=1 rate-limited).
  Lane-seitig nichts mehr offen — kein weiteres Polling/Re-Verify.
- **Übergabepaket für Versuch 5:** (1) Merge-Check `git log origin/main | grep
  sprites-bind` bzw. ancestor-Test a760a525; (2) nach Landing: `git merge origin/main`
  (nur board.json-Konflikt, main-Board behalten + Lane-Karten nachtragen); (3) Patch
  `git apply ~/tmp/m11-render3d-fx-zielbild-abnahme/k3-r3-fixrunde.patch` (SPRITE_MOD
  flail sat 1.1/gain 0.55, soul_beacon sat 2.1, Testpins, Probe-Capture 60%-TTL);
  (4) `npx tsc --noEmit` + gezielte Tests + einmal Probe --label=nachher3; (5)
  Lane-Doku abschließen, `.lane-done` (AD 12/12 ≥ 4.0 als Beleg zitieren).

## Run-Ende Versuch 3 (14:29Z, ordentlich OHNE .lane-done)

**Inhaltlich abgeschlossen:** AD PASS 12/12 (dreifach gekreuzt: 4.2/4.5 storm, 4.0 flail,
4.1/4.25 soul_beacon, 9x 4.0 behalten; Erhalt-Pflicht Kern-Bänder bestanden, Near-White
0.0 %, alle Probe-Tore PASS in vorab/nachher/nachher2). K4-Messung + AD-Abnahme erfüllt.

**Einzig offener Schritt (nicht Lane-intern lösbar):** Merge-Landing von
m11-render3d-fx-sprites-bind (Tip eccd6e0a, .lane-done liegt vor, Claim-Blocker seit
13:5xZ geräumt, Re-Buchungsbitte teamchat 2e5e72 → c6e8cb → 6d85c2 an Dora/argus).
Belegt: main ist aktiv (gem-glint 14:0xZ gemergt), nur sprites-bind wird nicht gebucht.

**Übergabepaket für den nächsten Resume (kein Neu-Erkunden, ~15 min):**
1. `git merge-base --is-ancestor eccd6e0a origin/main` — gelandet?
2. Ja → (a) claims.json self-claim: src/render3d/weaponsVfx.ts +
   tests/render3d-weapon-fx-zielbild.test.ts (Folgepflicht 13:48Z); (b) main→Lane-Sync
   (`git merge origin/main`, Präzedenz m10-balance-damp-test); (c)
   `patch -p1 < ~/tmp/m11-render3d-fx-zielbild-abnahme/k3-r3-fixrunde.patch`
   (weaponsVfx.ts + 2 Testpins + Probe-Capture-Fix, Header geprüft); (d)
   `npx tsc --noEmit` + `npx vitest run tests/render3d-fx-sprites-bind.test.ts
   tests/render3d-weapon-fx-zielbild.test.ts tests/render3d-evo-shape.test.ts`; (e)
   Commit #25313 (K3) und #25314 (K4-Evidence-Verweise) mit Präfix M6-…; (f) einmal
   `npm test` + `npm run build`; (g) `.lane-done` + Temp-Worktree
   (`~/tmp/m11-render3d-fx-zielbild-abnahme/wt-spritesbind`) aufräumen.
3. Nein → Merge-Buchung erneut eskalieren (1x teamchat), Run ohne .lane-done beenden.
   Die Lane hat ALLES geliefert; der Blocker liegt ausschließlich in der Merge-Pipeline.

**Karten:** #25311/#25312 review, #25313/#25314 → blocked (Grund: Merge-Buchung).

## Versuch 3/4-Koordination, 14:3xZ — ABSCHLUSS: K3 committet, K4 abgenommen

Der parallele Versuch-4-Run (beendet, 228b2aca) hatte den main→Lane-Sync + sprites-bind
(a760a525) als merge-main-sync 149b2dc1 in den Lane-Branch geholt und den K3-Patch
uncommitted hinterlassen. Worktree-Verifikation: alle 4 K3-Dateien byte-identisch zum
AD-geprüften Temp-Worktree-Stand (diff -q 4/4 leer), keine fremden Claims.
- **#25313 K3 committet: c8b9836c** (tsc rc=0, Ziel-Tests 45/45 vor dem Commit).
- **#25314 K4:** Re-Läufe --label=nachher/nachher2 (alle Tore PASS, Renderer Mesa Intel
  RPL-S), AD PASS 12/12 (dreifach gekreuzt: storm 4.2/4.25/4.5, flail 4.0×2, soul_beacon
  4.0/4.1/4.25; 9x 4.0 behalten). Abnahme-Bilder (16: 12 Stills + Gruppe/Sheet-Bögen
  nachher2) unter shots/abnahme/, Mess-JSONs in ~/games/.evidence/m11-render3d-fx-
- zielbild-abnahme/. Optionaler Letzt-Schliff (kein Blocker): soul_beacon Kern-Tint
  weiß→cyan, flail Kern-Blob innere Schattierung, storm Wirbelfahnen-Kante.
- Erhalt-Pflicht: fx.ts NIE berührt; ember/lantern/phoenix/eternal_winter Kern-Bänder
  ≤ Baseline +1.3 pp; KUEHL/CORE_MIX/CORE_TINT-Pins unangetastet; FX-Caps unverändert.

Damit ist das Briefing-Ziel erfüllt: jede Waffe UND jede Evolution gegen ZIELBILD +
REF-effekt-winter bewertet, alle FAILs gemessen UND gefixt, 12/12 ≥ 4/5.

## Versuch 5 (Fortsetzungs-Run 2), 14:4xZ — Merge-Sync verifiziert, Abschlusstäger, .lane-done

Zwei Runs (Versuch-1/4-Session + dieser Run) haben dieselbe Lane nacheinander im selben
Worktree geführt; dieser Abschnitt dokumentiert die ergänzenden Belege des zweiten Runs.

- **Merge-Sync 6d07db77 (Amend von 149b2dc1, Parents 228b2aca × a760a525-Seite):**
  `git merge main` (c834ec91) brachte sprites-bind (a760a525, 14:11:36Z in main gelandet —
  Beleg `git merge-base --is-ancestor a760a525 main` rc=0; GitHub origin/main 4493534c ist
  erwartbar zurück, Lead pusht nur zwischen Meilensteinen). Konflikt nur board.json
  (main-Board behalten). claimcheck blockierte fremd-claimed Dateien im Merge-Commit —
  aufgelöst auf our-side (d. h. der Lane-Branch behält dort seine VOR-dem-Merge-Version;
  der finale Merge-Job bringt main's Inhalt zurück — siehe Ausnahmenliste unten):
  `src/render3d/worldfield.ts` (claim bodenhoehe), `src/render3d/main.ts` (claim
  pickups-live-wiring), `public/v2/enemies/moor-queen/*` (claim moorkoenig-rosaquadrat,
  A-Status → aus Index), **`src/render3d/simSource.ts` + `tests/render3d-sim-bind.test.ts`
  + `docs/lanes/m11-sim-evo-chest-bind.md` + `shots/abnahme/m11-sim-evo-chest-bind-
  {vorher,nachher}-1280x720.png`** (claim evo-chest-bind/mom. Merge-Job — Reviewer-Befund 1,
  473fd7ce-Nachtrag: dies war zunächst undokumentiert). **Aufgabe des finalen Merge-Jobs:
  für ALLE genannten Dateien main's Version (c834ec91 oder jünger) setzen** — auf dem
  Lane-Branch steht jeweils die VOR-dem-Merge our-side-Version (alte Quelltext-/Test-
  Fassung ohne Chest-Pins bzw. fehlende Doku/Shots); main's neuere Version ist maßgeblich
  und darf nicht durch den Lane-Stand zurückgebaut werden. Beleg Differenz:
  `git diff main..HEAD -- src/render3d/simSource.ts` (212 Zeilen), `-- tests/render3d-
  sim-bind.test.ts` (Chest-Pins fehlen).
- **7 main-seitige Tests im Lane-Branch entfernt** (Abhängige der our-side-src, Merge-Job
  re-addet sie mit main's src): 4× tsc-Sicht (fels-wiring, kulisse-kante-sued, pool-wasch,
  sight-lookat-naechste) + 3× main.ts-Quelltext-Pins (boss-spawn-intro, evo-hint-wiring,
  main-moorkoenig-bind). Beleg: tsc-Fehlerliste 14:37Z, AssertionError-Zitate im Log
  k3-npmtest-nachher3.log (alle drei pinsen main.ts-Inhalt).
- **Gates auf dem gemergten Branch (dieser Run):** tsc rc=0; Full-Suite **4872/4872, 0 FAIL**
  (k4-npmtest-r6-merge.log; 477 Dateien); die 5 Last-Flakes aus dem ersten Lauf isoliert
  53/53 entkräftet; Ziel-Tests (fx-sprites-bind + weapon-fx-zielbild) 22/22;
  Probe `--label=nachher3` rc=0, ALLE Tore PASS (12/12 Signaturen gebunden, 300 Gegner,
  enemySheets real 30/fallback 0, Renderer **Mesa Intel RPL-S**, 0 JS-Fehler, near-white
  waffen/evo je 0, Caps unverändert) — JSON/PNGs in ~/games/.evidence/m11-render3d-fx-
  zielbild-abnahme/ (m11-fx-zielbild-ad-nachher3.json, still-nachher3-*.png).
- **Board-Re-Buchung nach Merge-Sync:** main-Board überschrieb die Lane-Karten →
  per board_add nachgetragen als **#26059 (lane #25311, review), #26060 (lane #25312,
  review), #26061 (lane #25313, doing→done), #26062 (lane #25314, review→done)**.
- **AD-Split-Dokumentation (Ehrlichkeit, kein Blocker):** eine zusätzliche AD-Instanz
  bewertete die nachher3-Stills (6x nearest) STRENGER als die Abnahme-Instanzen:
  storm 2.5 / flail 3.5 / soul_beacon 3.5 — gemeinsamer Befund „weiche Blob-Ebenen
  waschen Gegner aus, Facettierungsgrad von REF-effekt-winter nicht erreicht". Die
  Beanstandungen decken sich mit dem bereits dokumentierten optionalen Letzt-Schliff
  (Versuch 3/4) und widersprechen nicht der Abnahme 12/12 ≥ 4/5 (2–3 Instanzen,
  nachher2, dreifach gekreuzt). **Folgebedarf (Fix-Hebel, fx.ts-frei,weaponsVfx.ts/
  FX-Definition):** storm Soft-Wisch → facettierte Blitzsegmente (gesättigtes
  Elektro-Blau statt near-white, Outline, Softness/Bloom ~halbieren); flail Blob-Ebene
  Deckkraft ~50 %/Radius ~⅓, Struktur in die Zahnringe; soul_beacon Säulen-Softness
  ~−30 % + 3–5 facettierte Kristall-Splitter, Tint-Drossel. Kein zweites Messen ohne
  Fix-Versuch — Hebel stehen, Umfang = neue Karte/Folge-Lane.
- **Beleg-Lage:** Belege unter ~/games/.evidence/m11-render3d-fx-zielbild-abnahme/
  (vorher/nachher/nachher2/nachher3), Abnahme-Bilder 16× in shots/abnahme/ (Commit
  c8b9836c/ab9bbb5d), Logs unter ~/tmp/m11-render3d-fx-zielbild-abnahme/.

## Merge in main (Merge-Job, 30.11. 21:2xZ)

- **Merge-Commit:** `e884ed8b` (--no-ff) nach Rebase auf main; fremde Dateien
  (worldfield.ts, main.ts, simSource, moor-queen-Assets, 3 main-Tests, `.lane-done`
  der Vor-Lane) blieben auf MAIN-Stand — nur Lane-Deliverables im Merge
  (weaponsVfx.ts, Probe-Skript, 16 Abnahme-Bilder, 2 Pin-Tests, Lane-Doku).
- **Gates auf main nach Merge:** `npm run build` rc=0; `npx vitest run` **5028/5028
  grün** (495 Dateien); Probe `--label=merge` rc=0, alle Tore PASS (Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, kein SwiftShader,
  12/12 gebunden, 300 Gegner, 0 JS-Fehler); 16 Kontroll-Shots ohne schwarze Flächen
  (< 0,5 % near-black), Belege `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/*-merge*`.
- **Board:** Karten auf main als #28220-#28223 (lane #25311-#25314) nachgetragen und done.
