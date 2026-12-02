# Lane m11-render3d-gras-optik-r2

**Auftrag (Argus 2026-12-02T02:03Z):** Gras-Optik von AD **3,7/5** auf das Tor
**4,0/5** heben — die drei dokumentierten Resthebel aus
`docs/lanes/m11-render3d-gras-optik-tonwert.md` (#35155/#34922), jeder mit eigener
Messung:

1. **Warmton statt Helligkeit** — Hue des Grundtons (nicht der Spitzen) Richtung
   `PAL[19]/[20]`; Messgroesse **R/B-Quotient** auf Graspixeln innen (60–150 px um
   den Laternenpool) vs. aussen (≥ 240 px). Ziel innen **> 1,05**, aussen
   **≤ 1,00**; Luma-Diff ≥ 6 (nicht unter Vorgaenger 12,1).
2. **Wiederhol-Muster** — grobe 4–8-m-Dichtemaske (Faktor 0,4–1,0) + 2–3
   Silhouetten-Archetypen; Instanzen ~3752 ±15 %, Draw-Calls ≤ 36, Tris +≤ 2 %.
3. **Fussform** — `GRASS_FOOT_DARK`-Kante als Gradient/weichere Kante statt
   flacher dunkler Keile; dunkel bleibt.

**Karten:** #35213 K1 · #35214 K2 · #35215 K3 · #35216 K4.
**Werkzeug:** `scripts/m11-gras-optik-r2-probe.mjs` = KOPIE der eingefrorenen
`scripts/m11-gras-optik-probe.mjs` (FROZEN, nicht angefasst) **plus
R/B-Quotient**; Evidence `~/games/.evidence/m11-render3d-gras-optik-r2/`,
Abnahme-Bilder `shots/abnahme/m11-gras-optik-r2-*`. 640×360, Default-Pfad
(`?sim=bind`), Spiel-Kamera, Anker-Pose. Keine FPS-Messung → ohne flock.

**Harte Tore (alle im selben Lauf):** AD ≥ 4,0/5 (bei 3,8–3,9 ehrlich Teil-PASS) ·
green 10–14 % (jeder Lauf) · edge ≥ 5,5 % · value_steps ≥ 5 · Luma-Diff ≥ 6
(nicht unter 12,1) · Draw-Calls ≤ 36 · Tris +≤ 2 % · fpsMin 640×360 ≥ 58 ·
0 JS-Fehler · Pixel-Diff ausserhalb Graszone ≤ 0,5 % (sonst Ersatzbeleg).

---

## K1 — Probe-Kopie + Baseline (#35213)

3 unabhängige Läufe, Mesa Intel (RPL-S), Renderer-String gueltig, 0 JS-Fehler,
`grass-mesh visible, count 3750`.

| Lauf | green | edge | steps | luma | Crop green | Crop edge | Crop steps | p10/p50/p90 | std | dark | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 10,4 | 7,5 | 6 | 55,4 | 9,8 | 3,9 | 8 | 20/66,5/122,7 | 35,1 | 29,1 % | 12,1 | **1,438** | 1,008 | 34 | 695 353 |
| base-r2 | 10,5 | 7,5 | 6 | 55,3 | 9,7 | 3,9 | 8 | 20/66,2/120,9 | 35,0 | 29,7 % | 12,0 | **1,437** | 1,008 | 34 | 695 442 |
| base-r3 | 10,6 | 7,5 | 5 | 55,3 | 9,6 | 3,8 | 8 | 19,3/66,3/123,3 | 35,8 | 30,1 % | 12,7 | **1,457** | 1,004 | 34 | 695 767 |

**Einordnung der neuen Metrik:** Der R/B-Quotient innen liegt in der Basis
bereits bei 1,44 — die warme Tint-Multiplikation aus K2 der Vorgaenger-Lane
(`r 1,22 / b 0,74`) wirkt also auf beleuchtetem Gras. Aussen liegt er mit
1,004–1,008 knapp **über** dem Ziel ≤ 1,00. Der AD-Kritikpunkt „Laterne wirkt
als Helligkeit, nicht als warme Farbe" misst sich damit so: innen ist es schon
warm, aber **aussen ist es nicht kühl genug** und der Warmton sitzt auf *allen*
Rampenstufen (auch den Spitzen). Der R2-Hebel muss daher (a) den Grundton
(k < 0,83) gezielt wärmer Richtung `PAL[19]/[20]` ziehen, (b) die Spitzen
(k ≥ 0,83) unangetastet lassen und (c) den Aussenrand leicht kühler stellen,
damit `aussen ≤ 1,00` stabil fällt.

**Abweichung zur Vorgaenger-Lane:** green 10,4–10,6 / edge 7,5 / Steps 5–6
(Vorgaenger 10,5–10,8 / 6,4–8,2 / 6–7), Calls 34 (Vorgaenger 35,1), Tris
695 k (699 k) — gleicher Code-Stand, nur anderer Frame/Sim-Moment; Baseline
dieser Lane ist der heutige Lauf.

**Belege:** `~/games/.evidence/m11-render3d-gras-optik-r2/m11-gras-optik-r2-base-*`
und `shots/abnahme/m11-gras-optik-r2-base-*`.
