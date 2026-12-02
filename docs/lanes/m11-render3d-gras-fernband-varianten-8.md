# Lane m11-render3d-gras-fernband-varianten-8

**Auftrag (Briefing):** Fernband-Wiederholung der Gras-Silhouetten brechen —
`GRASS_VARIANTS` 4 → 8 (eigene Silhouetten statt neues Asset). Belegt als naechster
echter Hebel von `m11-render3d-gras-kronen-r4` (AD 4,0, „Fernband-Wiederholung der
8 Silhouetten noch erkennbar"). Startbedingung: `merge-m11-render3d-gras-kronen-r4`
ist auf main (`a988573a9`), Worktree-Basis enthaelt die R4-Kronenform.

**Karten:** #36488 K0 · #36489 K1 · #36490 K2 · #36491 K3.

**Probe:** `scripts/m11-gras-fernband-probe.mjs` — Messdefinitionen von
`m11-gras-optik-r3-probe.mjs` uebernommen (green/edge/value_steps, Spitzen,
foot_rect_share, Draw-Calls/Tris, Renderer-Guard), NEU die Wiederholungs-Kennzahlen:

| Kennzahl | Definition (vor der Messung fixiert) | besser = |
|---|---|---|
| `near_repeat` (**primaer**) | Anteil der Gras-Instanzen im Fernring 6–30 m um den Spieler, deren naechster Nachbar < 0,9 m dieselbe Silhouette traegt (`aVariant` + Shader-Spiegelbit) | niedriger |
| `acf_rep` (sekundaer, Briefing-ACF) | Mittel der positiven Hochpass-ACF r(d), d = 2..32, horizontal+vertikal, Grasband Bildzeilen 75–210; Signal = Luma − 7×7-Boxmittel auf Gras-Pixeln (`g > r+8 && g > b+4`) | niedriger |
| `acf_peak` / `@lag` | hoechster r(d) fuer d = 4..32 (Periode der Wiederholung) | niedriger |
| `variant_hist` | Verteilung der `aVariant`-Indizes im Fernring | 0..7 gleichverteilt |

**Pfad/Flags:** Default-Pfad `src/render3d/index.html?sim=bind` (= ausgelieferter
v2/Three-Stand; `?r=three` ist der gleichwertige Haupt-Entry-Pfad), Spiel-Kamera,
Pose p0 (Spawn-Anker). Renderer in allen Laeufen:
**ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** — gueltig, kein
SwiftShader. 0 JS-Fehler.

**Belege:** `~/games/.evidence/m11-render3d-gras-fernband-varianten-8/`
(`m11-gras-fernband-8-before-*-summary.json`, Bilder + JSON je Lauf, `perf-before/`).

---

## K0 — Baseline VOR Code (#36488)

Stand: main-Basis (R4-Kronenform, `GRASS_VARIANTS = 4`, Atlas 64×16 px = 4 KB).

**p0-Serie (`--label before --runs 3`, 640×360):**

| Lauf | green | edge | steps | Luma | `acf_rep` | `acf_peak`@lag | `near_repeat` | Instanzen Fernring | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|
| before-r1 | 12,3 | 10,8 | 5 | 35,1 | 0,0635 | 0,1587@5px | 30,97 % | 2415 | 33,6 | 410 919 |
| before-r2 | 11,5 | 11,3 | 5 | 35,1 | 0,0515 | 0,1363@6px | 30,75 % | 2413 | 33,5 | 410 789 |
| before-r3 | 11,6 | 11,3 | 5 | 35,1 | 0,0580 | 0,1691@6px | 30,87 % | 2416 | 33,5 | 410 671 |
| **Mittel** | **11,8** | **11,1** | **5** | **35,1** | **0,0577** | – | **30,86 %** | 2415 | 33,5 | 410 793 |

`variant_hist` Fernring (r3): `0:626 1:943 2:507 3:340` — NICHT gleichverteilt,
weil die Zuteilung patchweise ueber 3 Archetypen laeuft (R2-Erbe). Genau das ist
der Grund fuer die hohe Nachbar-Wiederholung: 30,9 % statt der 1/8 = 12,5 %, die
bei freier Wahl zu erwarten waeren.

**Textur:** 4 Varianten, `single_px_spikes = 0`, `foot_rect_share = 0`,
kleinste paarweise Silhouetten-Differenz 30 px, Atlas 64×16, 4096 Byte.

**fpsMin-Baseline** (`flock /home/ai/games/.lf-perf.lock`,
`m11-grasebene-einbau-perf.mjs --seconds 6`, Mesa RPL-S):
grass-on **59,0 / 58,0**, grass-off 55,1 (Kontrollfenster), avg 59,6–59,8,
0 JS-Fehler. JSON: `perf-before/grasebene-perf.json`.

**Wiederholungs-Befund:** Die ACF ist mit ±10 % von Lauf zu Lauf verrauscht
(0,0515…0,0635) und ihr Peak liegt bei 5–6 px = Halmgroesse, also innerhalb einer
Silhouette — sie misst Formglattheit, nicht die Wiederholung ueber die Flaeche.
Deshalb ist `near_repeat` die primaere, stabile Kennzahl (Streuung < 0,5 %);
`acf_rep` bleibt als Briefing-Kennzahl im Beleg und muss ebenfalls sinken.
