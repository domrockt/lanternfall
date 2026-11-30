# Lane m11-tests-poolwasch-gate-audit — Unabhängige Gate-Integritätsprüfung der Lane m11-render3d-pool-wasch

**Zweck:** Supervisor-Steers 12:46:37 + 13:16:51 belegen: das Probe-Skript der Lane
m11-render3d-pool-wasch wurde in K3 11× editiert, während K1 die Gates VOR den Edits
fixiert hatte — Verdacht „Lineal angepasst, um zu bestehen" (Lehren 13:16: Fixierte
Gates sind Vertragspunkte). Diese Lane prüft NUR die Gate-Ehrlichkeit nach
(evidence-cross-check, zweiter unabhängiger Beleg): K1-Gates extrahieren, mit den
K1-Werten hartcodiert EINMAL am gemergten Stand nachmessen, PASS/FAIL je Gate.

**Owner:** Audit-Agent · **Karten:** #25955 (K1 Extraktion), #25956 (K2 Nachmessung),
#25957 (K3 Doku/Urteil)
**Geprüfte Lane:** m11-render3d-pool-wasch (Karten #25585–#25587, Merge 20676060,
Lane-Ende 2ae3ef09 + Kontroll-Shots 7bc83182)

## K1 — Gate-Extraktion (#25955)

### Wo stehen die Gates?

Die Gate-Werte stehen NICHT im Probe-Skript, sondern in der Lane-Doku
`docs/lanes/m11-render3d-pool-wasch.md`, Abschnitt „K1 — Vorher-Probe + fixierte
Gates" (Abs. Zeilen 57–70) und in der Commit-Message von 5f13f680 („GATES vor Edit
fixiert (POOL-STRUKTUR hp-std >= 12,0 + lit.mean ±5%; ERHALT fern bitgleich
Δ<=0,05; ERHALT game Δ<=0,5/1,0; Suite-Pins)"). Die erste committed Version von
`scripts/m11-pool-wasch-probe.mjs` (5f13f680) enthält keine Gate-Konstanten — sie
definiert nur die **Struktur-Metrik**:

- `litHighpass.std` („hp-std") in der lit-Maske: Luma ≥ 102 (40 %), 9-px-Box
  (dx/dy −4..4, Schritt 2), 4 Cams pool/nah/game/fern am Helden-Anker (Seed fix,
  gemessen: Anker 64/64 in ALLEN Beleg-JSONs vor+nach).

### Gate-Tabelle (K1-Stand, fixiert vor dem K2-Hebel-Edit)

| # | Gate | K1-Wert (fixiert) | Beleg |
|---|---|---|---|
| 1 | POOL-STRUKTUR | pool-Cam `litHighpass.std` ≥ 12,0 **UND** pool-Cam `lit.mean` ∈ 122,54 ± 5 % (= 116,41–128,67) | Lane-Doku Abs. K1; Commit-Message 5f13f680 |
| 2 | ERHALT fern (bitgleich) | fern-Cam Δ `lit.mean`, Δ `lit.std`, Δ `litHighpass.std` ≤ 0,05 gegen Baseline | Lane-Doku Abs. K1; Commit-Message 5f13f680 |
| 3 | ERHALT game (Original!) | game-Cam Δ `lit.mean` ≤ 0,5 **UND** Δ `litHighpass.std` ≤ 1,0 | Lane-Doku Abs. K1; Commit-Message 5f13f680 |
| 4 | ERHALT-Pins (Suite) | boden-flatgreen K4 (MOOR_NEAR/FAR 36/88, MOOR_CHROMA_KEEP 0,65, Rampen-Formel), fels-wiring + fels-wiring-rest Pins, kulisse-fix-sued G1–G6 — alle unverändert grün | Lane-Doku Abs. K1; Commit-Message 5f13f680 |

### Baseline (K1, `pool-wasch-probe-vor.json`, Beleg ~/games/.evidence/m11-render3d-pool-wasch/)

| Cam | lit.mean | lit.std | hp.std | hp.mean |
|---|---|---|---|---|
| pool | 122,54 | 15,57 | 7,78 | 1,58 |
| nah | 111,72 | 15,52 | 12,68 | 3,57 |
| game | 112,23 | 15,52 | 13,86 | 3,88 |
| fern | 118,31 | 15,69 | 17,56 | 5,32 |

### Git-Audit der Gate-/Messkonstanten (5f13f680 → 2ae3ef09 = Lane-Ende)

| Prüfung | Befund | git-Beleg |
|---|---|---|
| Gate-Konstanten im Probe-Skript | **keine vorhanden** (weder K1 noch Head) — Gates lebten ausschließlich in Doku + Commit-Message | `git show 5f13f680:scripts/m11-pool-wasch-probe.mjs` (324 Z., keine Gate-Sektion); `grep gate/12.0/0.05` → 0 Treffer |
| Messlogik `shot()` (lit-Maske 102, 9-px-Highpass-Box, Quantile) | **zeilengleich identisch** K1 → Lane-Ende | Extraktionsvergleich beider Stände (Byte-Identität des Funktionskörpers) |
| Messlogik `lumaGrid()` | **identisch** | dito |
| Cam-Definitionen (pool 6 / nah 12 / game 14 / fern 22, Anker) | **identisch** | dito (`const CAMS = [...]` byte-identisch) |
| Diff 5f13f680→2ae3ef09 gesamt | +177/−17 — NUR Additions-Modi (`mode` shot/sweep/dbg, `DBG`, `AMOUNTS/CLAMPS/GRAINS`, `dbgShot/dbgRel/sweepShot`); die 17 gelöschten Zeilen sind das umgestellte Main-Loop-Shot-Speichern (Identikum in shot-Mode) | `git diff 5f13f680 2ae3ef09 -- scripts/m11-pool-wasch-probe.mjs` |
| **Gate-Änderung nach Fixierung** | **JA — Gate 3:** in K2 (Commit 185b83a9, „GATE3 game-Korrektur dokumentiert") wurde der Original-Gate 3 (game Δ lit.mean ≤ 0,5 / Δ hp-std ≤ 1,0) **nach der Messung** ersetzt durch „fern bitgleich + boden-flatgreen-Pin". Gemessen war Δ lit.mean 0,58 > 0,5 — der Original-Gate war verletzt und wurde dann umformuliert. Die Begründung (Bandrand-Auslauf „by design", game-Cam sei in K1 schon als „Bandrand-Auslauf" eingereiht) steht in der Lane-Doku K2; **faktisch ist das eine Gate-Lockerung nach Messung** und damit der zentrale Audit-Befund | Commit 185b83a9; Lane-Doku Abschnitt „GATE-3-KORREKTUR (ehrlich dokumentiert)" |

**K1-Zwischenurteil:** Die Struktur-Metrik und die fixierten Gates 1, 2, 4 sind über
alle Runden (R1→R3) unverändert geblieben — die Nachher-Messungen behaupten
durchgängig „K1-Messlogik unverändert", was der git-Beleg bestätigt. **Ein Gate
(Gate 3) wurde nach der ersten Messung ersetzt** — transparent dokumentiert, aber
eben eine Vertragsänderung nach Messung. K2/K3 messen deshalb gegen den
**Original-Gate 3** und vermerken den Unterschied.

## K2 — Nachmessung am gemergten Stand (#25956)

*(folgt)*

## K3 — Audit-Urteil (#25957)

*(folgt)*
