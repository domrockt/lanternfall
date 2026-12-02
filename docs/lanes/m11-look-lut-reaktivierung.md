# Lane m11-look-lut-reaktivierung — Hebel 3, zweite Chance auf neuer Basis

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skills `hd2d-look-ladder`, `vorbild-zuerst`), Messen mit `python3 ~/games/.tools/lookmetrics.py`.
Vorbild-Bild dieser Bewertung: `~/games/.lookdev/shots/lookdev-stage3.png` (LUT-Stand, NICHT das KI-Zielbild).

**Anlass:** K4 der Lane `m11-look-paletten-lut` hat den LUT-Bau als technisch abnehmbar
belegt, aber AD nur 2,0/2,5 erreicht — die **Basis** war zu hell/flach (Luma 52,5, flat_run 45,2 %).
Empfehlung: Default `?lut=0`, Reaktivierung sobald Hebel 1 (Lichtung/Relief) und Hebel 2
(Toon-Lichtbänder) die Basis auf Luma ~33-39 mit Relief bringen. Beide Hebel sind inzwischen
gemergt; diese Lane prüft die Reaktivierung, **ohne** am LUT, an der Palette oder an `post.ts` zu drehen.

---

## K0 — Basis-Check (Verify-first, Produktionsdateien unberührt)

### Belege, dass Hebel 1 und 2 in der Basis stecken

```
$ git log --oneline HEAD | grep -i "lichtung\|toon"
72dd85bd7 Merge branch 'm11-look-toon-lichtbaender-rest'
70b82638c Merge branch 'm11-look-lichtung-komposition-r2'
61d6fd67b merge-merge-m11-look-lichtung-komposition-r2: Kontroll-Screenshots (fast-path)
```

Beide Merges sind Vorfahren von HEAD (`git merge-base --is-ancestor 61d6fd67b HEAD` = 0,
`72dd85bd7` = 0). Der Anti-Hunger-Fall des Briefings (Merge fehlt) ist damit nicht eingetreten.

### Messaufbau (fixiert VOR der Messung)

| Punkt | Festlegung |
|---|---|
| Echter Pfad | `src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1` (`+&lut=0`) |
| Auflösung | 1280×720 (`setResolution(1280,720)`), Welt-Canvas ohne HUD/DOM (Statuszeile + Overlay-Canvas aus) |
| Seeds | 90210 (Repo-Default), 90211, 90212 — `simSource.ts` nur im Browser per Route-Interception gepatcht |
| Frame | Echtzeit-rAF bis `simSource.animTime()` ≥ 14 s; Determinismus-Nachweis separat in K1 (900 synthetische Frames, Diff 0,00 %) |
| Metrik | `python3 ~/games/.tools/lookmetrics.py` (unverändert) |
| Probe | `scripts/m11-look-lut-probe.mjs` (Werkzeug der Palette-Lane, unverändert) |
| Belege | `~/games/.evidence/m11-look-lut-reaktivierung/lut0-seed*.png`, `base-lut0-seed90210*.png` |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader ✓ |
| JS-Fehler | 0 in allen 3 Läufen |

### Ist-Zahlen Basis `?lut=0` (3 Seeds, Welt ohne HUD)

| Seed | palette_pct | luma_mean | flat_run_pct | value_steps | edge_pct | warm_pct | green_pct |
|---|---|---|---|---|---|---|---|
| 90210 | 0,0 | 33,0 | 0,0 | 5 | 7,7 | 2,7 | 12,6 |
| 90211 | 0,0 | 33,4 | 0,0 | 5 | 8,0 | 2,5 | 13,7 |
| 90212 | 0,0 | 33,4 | 0,0 | 5 | 8,1 | 2,5 | 13,7 |

`drawCalls` 39 (Echtzeit-Frame), `enemyCount` 1024, `jsMs.avg` ≈ 1,6 ms.

**Band-Check des Briefings:** Luma 30–48 → **33,0–33,4 PASS** (vor Hebel 1/2: 56,2 / mit LUT 52,5).
Relief „flat_run deutlich unter 45" → **0,0 PASS** (vorher mit LUT 45,2; ohne LUT 0,0 bei edge 1,2 —
jetzt edge 7,7–8,1, d. h. die Fläche hat echte Kanten statt Sticker-Details).
`value_steps` 5 (≥ 4). Die Basis ist damit im Korridor → **LUT darf geprüft werden, ohne an ihm zu drehen.**

Hinweis: `warm_pct` liegt auf der Basis bei 2,5–2,7 (unter dem Gate 4–12) — das warme Band
entsteht erst durch den LUT (K1) bzw. den Laternenpool; kein Defekt der Basis.

---

