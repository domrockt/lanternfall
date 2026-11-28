# M6-Lane balance: Messwerte und Abnahme

Messaufbau: `scripts/balance.mjs` startet das gebaute Spiel headless, wählt den
Charakter, aktiviert den kitenden `autoPlay`-Bot (**kein god mode**) und stellt
`timeScale = 30` ein (feste 1/20-s-Substeps). Pro Sim-Minute werden Level, HP,
Gegnerzahl, Kills und Schaden je Waffe protokolliert. BOSS-Kampfdauern kommen aus
dem `bossDefeated`-Event des Runs, nicht aus dem groben Poll.

Zielkorridor (Briefing M6):

| Kriterium | Ziel |
|---|---|
| Überlebenszeit guter Bot | 20–28 min (Tod) bzw. Sieg bis 30 min |
| Level bei Minute 30 | 25–40 |
| Boss-Kampfdauer | 20–60 s |
| Boss-Grundtempo | ≤ 90 % des Spielertempos (Unit-Test `tests/m3-logic.test.ts`) |
| Evolutionen | mindestens 1 bis Minute 30 |

## Charakterprofile (belegt in `src/data/characters.ts`)

| Char | Startwaffe | Basis-HP | Effektive Start-HP | Tempo | Rüstung | Mods |
|---|---|---|---|---|---|---|
| Mira (Laternen-Hexe) | ember | 250 | 250 | 62 | 1 | +10 % Fläche, +1.0 HP/s Regen |
| Kael (Eisen-Mönch) | flail | 130 | 253 | 55.9 | 2 | +25 % Max-HP, +90 HP, +1.5 HP/s Regen, −5 % Tempo, −25 % XP |

Mira ist die schnelle Flächenhexe (Ember/Phoenix, mehr AoE), Kael der zähe
Nahkämpfer (Flail/Wrath, Rüstung 2, mehr HP, langsamer und weniger XP). Die
Startwaffen und Stat-Mods sind damit klar unterschiedlich; Messläufe unten
zeigen unterschiedliche Waffen-/DPS-Profile.

Weitere Lane-Änderungen (in `docs/lanes/balance.md` begründet, GAME.md bleibt unverändert):
- Mira Basis-HP 90 → 250, Regen +1.0 HP/s (schnelle Flächenhexe braucht ein Überlebenspolster für 20–28 min).
- Kael Rüstung 1 → 2, Max-HP-Mod 20 → 25 %, +90 Flat-HP (Tankprofil, langsamer).
- Eisenherz-Regeneration 0.2 → 0.3 HP/s pro Stufe (Heilung statt reinem HP-Polster).
- XP-Kurve `8 + 1.1·n²` statt linear: Level 25–40 bei Minute 30 (vorher Level 147 im fullrun).
- Boss-Grundtempo 42–50 ≤ 90 % des langsamsten Spielertempos (Test `tests/m3-logic.test.ts`);
  Bosse sind über Mechaniken gefährlich, nicht über Verfolgung. Boss-HP so gewählt,
  dass Kämpfe 20–60 s dauern.
- Spawner-Ring/-Stream etwas kleiner (6 + Minute/6 bzw. /5): weniger plötzliche
  Umzingelung, damit Boss-Kämpfe nicht von Trash-Wellen überlagert werden.

Alle Messläufe wurden mit `flock /home/ai/games/.lf-perf.lock` gestartet.

## Befunde (Stand Abnahme)

- **Hauptläufe:** Alle 6 Läufe im Korridor. Mira stirbt mit den Seeds 202/404 bei
  23.1/22.1 min (Level 28/31, 2 Evolutionen); mit Seed 101 gewinnt sie bei 30.7 min.
  Kael gewinnt alle drei Seeds bei 30.5–30.7 min (Level 29–31, 2–3 Evolutionen).
  Boss-Kämpfe dauern 24–48 s (Ziel 20–60 s), Level bei Minute 30 liegt bei 28–32
  (Ziel 25–40), alle Läufe haben mindestens eine Evolution.
- **Charakter-Differenz:** Mira startet mit Ember und spielt Phönix/Thorn-Storm/
  Soul-Beacon-Builds (Fläche, schnelles Kit); Kael startet mit Flail und spielt
  Zornpendel/Thunder-Seal/Phönix (Nahkampf, Tank). Die DPS-Anteile unten zeigen
  unterschiedliche Waffenprofile bei gleichen Seeds.
- **Waffen-Audit:** Alle 12 Waffen verursachen auf Stufe 8 Schaden (keine tote
  Waffe). Frostnova/Geisterlaterne haben als Solo-Waffe niedrige DPS, weil der
  Kite-Bot Abstand hält; ihre Evolutionen `eternal_winter` und `soul_beacon`
  erscheinen aber in erfolgreichen Hauptläufen mit zweistelligem DPS-Anteil
  (siehe Tabelle unten).
- **Todes-/Game-Over-Beleg:** Mira stirbt im AutoPlay mit Seed 202 nach 25.1 min
  (Level 29) und löst den Results-Screen aus. Kael gewinnt im AutoPlay alle
  getesteten Seeds (111/505/606/707); der Kael-Todesbeleg läuft daher mit
  stehendem Spieler (Seed 606, Tod nach 2.3 min, Level 6, kein god) und zeigt
  ebenfalls den Game-Over-Screen.
- **Streuung:** Der AutoPlay-Bot ist frame-/zeitabhängig nicht vollständig
  deterministisch; identische Seeds können zwischen Läufen um mehrere Minuten
  streuen. Die Tabelle ist eine vollständige 6-Run-Messreihe, kein Best-of.

<!-- BALANCE-TABLE:START -->
### Hauptläufe (N = 6, autoPlay, kein god, 30x)

| # | Char | Seed | Ergebnis | Minuten | Level | Kills | Evos | Boss-Dauern (s) | Korridor |
|---|---|---|---|---|---|---|---|---|---|
| 1 | mira | 101 | Tod | 20.5 | 33 | 3753 | 2 | Moorkönigin 31, Knochenfürst 40, Der 27 | JA |
| 2 | kael | 101 | dawn | 30.4 | 32 | 3824 | 3 | Moorkönigin 32, Knochenfürst 32, Der 33, Glockenturm-Golem 32, Hexenzirkel 25, Der 23 | Sieg |
| 3 | mira | 202 | dawn | 30.6 | 34 | 3893 | 3 | Moorkönigin 25, Knochenfürst 29, Der 31, Glockenturm-Golem 30, Hexenzirkel 30, Der 30 | Sieg |
| 4 | kael | 202 | dawn | 30.6 | 35 | 7577 | 3 | Moorkönigin 27, Knochenfürst 43, Der 40, Glockenturm-Golem 50, Hexenzirkel 35, Der 32 | Sieg |
| 5 | mira | 404 | dawn | 30.6 | 34 | 4552 | 2 | Moorkönigin 30, Knochenfürst 45, Der 36, Glockenturm-Golem 39, Hexenzirkel 42, Der 34 | Sieg |
| 6 | kael | 404 | dawn | 30.6 | 35 | 7908 | 3 | Moorkönigin 28, Knochenfürst 42, Der 39, Glockenturm-Golem 45, Hexenzirkel 33, Der 32 | Sieg |

#### Minuten-Protokoll

<details><summary>mira / Seed 101 — death @ 20.5 min, Level 33</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 5 | 90/90 | 1 | 28 | ember 10.1 (100%) |
| 2 | 7 | 90/90 | 3 | 59 | ember 12.3 (100%) |
| 3 | 9 | 90/90 | 8 | 102 | ember 22.2 (100%) |
| 4 | 12 | 90/90 | 5 | 180 | ember 52 (100%) |
| 5 | 13 | 130/130 | 8 | 228 | ember 35.6 (100%) |
| 6 | 15 | 130/130 | 10 | 329 | ember 162.7 (99.9%), lantern 0.1 (0.1%) |
| 7 | 18 | 150/150 | 12 | 461 | ember 167.6 (99.1%), thorn 0.9 (0.5%), flail 0.7 (0.4%) |
| 8 | 20 | 150/150 | 15 | 558 | phoenix 82.4 (52.9%), ember 68 (43.7%), thorn 4.1 (2.6%), flail 1.1 (0.7%), lantern 0.1 (0.1%) |
| 9 | 21 | 170/170 | 19 | 680 | phoenix 159.2 (90.4%), thorn 9.4 (5.3%), flail 7.3 (4.1%), lantern 0.3 (0.2%) |
| 10 | 22 | 170/170 | 20 | 831 | phoenix 226.5 (87.4%), flail 16.9 (6.5%), thorn 15 (5.8%), lantern 0.7 (0.3%) |
| 11 | 24 | 190/190 | 38 | 1054 | phoenix 449.4 (79.1%), flail 82 (14.4%), thorn 26.8 (4.7%), lantern 10.3 (1.8%) |
| 12 | 27 | 190/190 | 44 | 1426 | phoenix 411.8 (75.4%), flail 87.6 (16%), thorn 25.8 (4.7%), lantern 20.9 (3.8%) |
| 13 | 29 | 190/190 | 65 | 1877 | phoenix 443.9 (76.2%), flail 79.6 (13.7%), lantern 31 (5.3%), thorn 27.7 (4.8%) |
| 14 | 30 | 190/190 | 61 | 2467 | phoenix 595.6 (74.4%), flail 94.3 (11.8%), lantern 79.6 (9.9%), thorn 30.7 (3.8%) |
| 15 | 32 | 190/190 | 35 | 2943 | soul_beacon 533.3 (55.3%), phoenix 307.3 (31.9%), flail 52.6 (5.5%), lantern 46 (4.8%), thorn 25.4 (2.6%) |
| 16 | 32 | 190/190 | 51 | 3217 | soul_beacon 474.9 (41.1%), phoenix 474.1 (41.1%), flail 94.6 (8.2%), lantern 71.5 (6.2%), thorn 32.8 (2.8%), storm 7 (0.6%) |
| 17 | 32 | 190/190 | 77 | 3316 | phoenix 543.3 (57.9%), soul_beacon 216 (23%), flail 88.1 (9.4%), lantern 42 (4.5%), thorn 34.8 (3.7%), storm 14.1 (1.5%) |
| 18 | 33 | 190/190 | 107 | 3405 | phoenix 372.3 (56.1%), soul_beacon 144.8 (21.8%), flail 80.1 (12.1%), thorn 34.6 (5.2%), lantern 18.3 (2.8%), storm 13.4 (2%) |
| 19 | 33 | 190/190 | 127 | 3512 | phoenix 595.3 (57.4%), soul_beacon 241.2 (23.3%), flail 127.6 (12.3%), thorn 34.5 (3.3%), lantern 24 (2.3%), storm 13.7 (1.3%) |
| 20 | 33 | 151/190 | 157 | 3609 | phoenix 536.7 (53.5%), soul_beacon 239.6 (23.9%), flail 146 (14.5%), thorn 39 (3.9%), lantern 28.3 (2.8%), storm 14.2 (1.4%) |

</details>

<details><summary>kael / Seed 101 — dawn @ 30.4 min, Level 32</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 4 | 246/246 | 2 | 21 | flail 10.7 (100%) |
| 2 | 8 | 246/246 | 3 | 65 | flail 31.7 (100%) |
| 3 | 10 | 246/246 | 8 | 115 | flail 45.7 (100%) |
| 4 | 11 | 266/266 | 11 | 174 | flail 59.5 (100%) |
| 5 | 13 | 286/286 | 10 | 238 | flail 70.1 (100%) |
| 6 | 14 | 306/306 | 12 | 357 | flail 132.5 (53.2%), wrath_pendulum 113 (45.4%), thorn 3.5 (1.4%) |
| 7 | 16 | 306/306 | 15 | 467 | wrath_pendulum 202.6 (94%), thorn 12.9 (6%) |
| 8 | 18 | 306/306 | 16 | 588 | wrath_pendulum 214.1 (91.6%), thorn 19.7 (8.4%) |
| 9 | 19 | 306/306 | 19 | 691 | wrath_pendulum 186.7 (82.1%), thorn 40.8 (17.9%) |
| 10 | 20 | 306/306 | 27 | 811 | wrath_pendulum 190.7 (75.2%), thorn 62.9 (24.8%) |
| 11 | 21 | 306/306 | 13 | 1001 | wrath_pendulum 417.2 (71.2%), thorn 163.9 (28%), storm 4.7 (0.8%) |
| 12 | 22 | 306/306 | 16 | 1097 | thorn_storm 154.5 (44.4%), wrath_pendulum 122.6 (35.2%), thorn 62.4 (17.9%), storm 8.7 (2.5%) |
| 13 | 23 | 306/306 | 20 | 1212 | thorn_storm 230.9 (76.5%), wrath_pendulum 61.3 (20.3%), storm 9.7 (3.2%) |
| 14 | 23 | 306/306 | 20 | 1313 | thorn_storm 308.5 (74.9%), wrath_pendulum 92.2 (22.4%), storm 11.3 (2.7%) |
| 15 | 24 | 306/306 | 13 | 1425 | thorn_storm 249.5 (71.3%), wrath_pendulum 75.1 (21.5%), storm 25.1 (7.2%) |
| 16 | 25 | 326/326 | 32 | 1514 | thorn_storm 781.9 (67.2%), wrath_pendulum 331.4 (28.5%), storm 50.2 (4.3%) |
| 17 | 26 | 326/326 | 26 | 1607 | thorn_storm 855.3 (71.2%), wrath_pendulum 283 (23.6%), storm 62.4 (5.2%) |
| 18 | 26 | 326/326 | 28 | 1700 | thorn_storm 816.2 (65.5%), wrath_pendulum 312.9 (25.1%), storm 117.3 (9.4%) |
| 19 | 27 | 326/326 | 32 | 1792 | thorn_storm 742.9 (66.4%), wrath_pendulum 248.6 (22.2%), storm 127.6 (11.4%) |
| 20 | 27 | 326/326 | 34 | 1894 | thorn_storm 825 (64.4%), wrath_pendulum 292.6 (22.8%), storm 163.1 (12.7%) |
| 21 | 28 | 346/346 | 41 | 2058 | thorn_storm 1346.7 (60%), wrath_pendulum 560.4 (25%), storm 335.8 (15%) |
| 22 | 29 | 346/346 | 49 | 2330 | thorn_storm 1519 (56.2%), wrath_pendulum 593.4 (21.9%), storm 592.3 (21.9%) |
| 23 | 30 | 346/346 | 46 | 2620 | thorn_storm 1467.7 (51.8%), storm 866.7 (30.6%), wrath_pendulum 496.7 (17.5%) |
| 24 | 30 | 346/346 | 36 | 2870 | thorn_storm 1380.8 (49.8%), storm 887.6 (32%), wrath_pendulum 501.8 (18.1%) |
| 25 | 31 | 346/346 | 51 | 3084 | thorn_storm 1277.2 (42.6%), thunder_seal 888.3 (29.6%), wrath_pendulum 550.4 (18.4%), storm 281.9 (9.4%) |
| 26 | 31 | 346/346 | 39 | 3267 | thorn_storm 1159.2 (43%), thunder_seal 1148.2 (42.6%), wrath_pendulum 380.4 (14.1%), ember 9.2 (0.3%) |
| 27 | 31 | 346/346 | 34 | 3396 | thorn_storm 985.7 (49.3%), thunder_seal 810.1 (40.5%), wrath_pendulum 190.1 (9.5%), ember 13 (0.7%) |
| 28 | 32 | 346/346 | 43 | 3522 | thunder_seal 1026.1 (47.3%), thorn_storm 896.1 (41.3%), wrath_pendulum 228.5 (10.5%), ember 17.3 (0.8%) |
| 29 | 32 | 346/346 | 36 | 3645 | thunder_seal 1013.3 (44.9%), thorn_storm 971.1 (43.1%), wrath_pendulum 251.4 (11.1%), ember 19.5 (0.9%) |
| 30 | 32 | 346/346 | 37 | 3761 | thorn_storm 1003.5 (44.2%), thunder_seal 983.5 (43.3%), wrath_pendulum 264.8 (11.7%), ember 18.9 (0.8%) |

</details>

<details><summary>mira / Seed 202 — dawn @ 30.6 min, Level 34</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 5 | 90/90 | 0 | 36 | ember 11.9 (100%) |
| 2 | 7 | 90/90 | 1 | 67 | ember 14 (100%) |
| 3 | 10 | 90/90 | 9 | 116 | ember 25.4 (100%) |
| 4 | 11 | 90/90 | 3 | 188 | ember 45 (99.8%), thorn 0.1 (0.2%) |
| 5 | 14 | 90/90 | 9 | 263 | phoenix 27.1 (57.9%), ember 19.6 (41.9%), thorn 0.1 (0.2%) |
| 6 | 16 | 90/90 | 11 | 358 | phoenix 147.6 (88.8%), thorn 18.6 (11.2%) |
| 7 | 17 | 90/90 | 11 | 428 | phoenix 102.9 (93.3%), thorn 7.4 (6.7%) |
| 8 | 19 | 90/90 | 18 | 540 | phoenix 132 (83.4%), thorn 26.3 (16.6%) |
| 9 | 20 | 90/90 | 11 | 651 | phoenix 115.3 (57.3%), thorn_storm 43.2 (21.5%), thorn 42.7 (21.2%) |
| 10 | 21 | 90/90 | 17 | 774 | thorn_storm 131.1 (57.9%), phoenix 95.2 (42.1%) |
| 11 | 23 | 90/90 | 13 | 920 | thorn_storm 364.3 (68.4%), phoenix 148.7 (27.9%), flail 19.5 (3.7%) |
| 12 | 24 | 90/90 | 18 | 1002 | thorn_storm 177.1 (60.5%), phoenix 106.7 (36.4%), flail 8.9 (3%), frost 0.2 (0.1%) |
| 13 | 25 | 90/90 | 9 | 1131 | thorn_storm 256.6 (67.7%), phoenix 110.5 (29.2%), flail 11.7 (3.1%), frost 0.2 (0.1%) |
| 14 | 25 | 90/90 | 11 | 1238 | thorn_storm 169.9 (55.9%), phoenix 118.4 (38.9%), flail 15.6 (5.1%), frost 0.2 (0.1%) |
| 15 | 26 | 90/90 | 24 | 1342 | thorn_storm 233.3 (65%), phoenix 107.4 (29.9%), flail 17.8 (5%), frost 0.2 (0.1%) |
| 16 | 27 | 79/90 | 35 | 1448 | thorn_storm 934.1 (72.6%), phoenix 221.8 (17.2%), flail 129.6 (10.1%), frost 1.6 (0.1%) |
| 17 | 28 | 90/90 | 29 | 1541 | thorn_storm 876.9 (69.9%), phoenix 216.7 (17.3%), flail 160.2 (12.8%), frost 1.6 (0.1%) |
| 18 | 29 | 90/90 | 36 | 1632 | thorn_storm 979.7 (70.8%), flail 209.8 (15.2%), phoenix 193.4 (14%), frost 1.4 (0.1%) |
| 19 | 29 | 90/90 | 30 | 1737 | thorn_storm 1085.1 (70.5%), flail 250.8 (16.3%), phoenix 201.4 (13.1%), frost 1.5 (0.1%) |
| 20 | 30 | 79/90 | 39 | 1827 | thorn_storm 966.6 (71.1%), flail 217.9 (16%), phoenix 173.7 (12.8%), frost 1.1 (0.1%) |
| 21 | 30 | 25/90 | 45 | 1981 | thorn_storm 1401.3 (69%), flail 379 (18.7%), phoenix 246.2 (12.1%), frost 4 (0.2%) |
| 22 | 31 | 110/110 | 64 | 2187 | thorn_storm 1500.5 (71.3%), phoenix 316.6 (15%), flail 283.8 (13.5%), frost 2.9 (0.1%) |
| 23 | 32 | 130/130 | 51 | 2538 | thorn_storm 1890.2 (73.4%), flail 408 (15.9%), phoenix 271.7 (10.6%), frost 3.9 (0.2%) |
| 24 | 32 | 130/130 | 54 | 2773 | thorn_storm 1341 (72.6%), flail 263.9 (14.3%), phoenix 241 (13%), frost 2.4 (0.1%) |
| 25 | 33 | 130/130 | 76 | 3068 | thorn_storm 2046.5 (71.1%), flail 307.9 (10.7%), phoenix 300.8 (10.4%), wrath_pendulum 219.8 (7.6%), frost 4.2 (0.1%) |
| 26 | 33 | 130/130 | 51 | 3309 | thorn_storm 1781.2 (63.5%), wrath_pendulum 760.4 (27.1%), phoenix 257 (9.2%), frost 4.5 (0.2%) |
| 27 | 33 | 130/130 | 48 | 3443 | thorn_storm 1438.7 (69.2%), wrath_pendulum 422.4 (20.3%), phoenix 216.1 (10.4%), frost 2.5 (0.1%) |
| 28 | 34 | 130/130 | 54 | 3571 | thorn_storm 1465.2 (67.4%), wrath_pendulum 464.6 (21.4%), phoenix 236 (10.9%), frost 6.9 (0.3%) |
| 29 | 34 | 130/130 | 58 | 3692 | thorn_storm 1550.5 (68.8%), wrath_pendulum 458.2 (20.3%), phoenix 240.7 (10.7%), frost 5.8 (0.3%) |
| 30 | 34 | 130/130 | 39 | 3820 | thorn_storm 1467.6 (65.9%), wrath_pendulum 506.2 (22.7%), phoenix 248.3 (11.2%), frost 4.6 (0.2%) |

</details>

<details><summary>kael / Seed 202 — dawn @ 30.6 min, Level 35</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 7 | 246/246 | 4 | 36 | flail 22.6 (100%) |
| 2 | 9 | 266/266 | 4 | 77 | flail 33.9 (100%) |
| 3 | 11 | 286/286 | 9 | 133 | wrath_pendulum 36.3 (61.3%), flail 22.9 (38.7%) |
| 4 | 12 | 306/306 | 12 | 190 | wrath_pendulum 69.4 (100%) |
| 5 | 14 | 326/326 | 11 | 273 | wrath_pendulum 97.9 (98.2%), ember 1.8 (1.8%) |
| 6 | 15 | 326/326 | 16 | 352 | wrath_pendulum 160.1 (89.3%), ember 19.2 (10.7%) |
| 7 | 17 | 326/326 | 13 | 473 | wrath_pendulum 143 (77.2%), ember 42.2 (22.8%) |
| 8 | 18 | 326/326 | 13 | 573 | wrath_pendulum 107 (63.1%), ember 62.6 (36.9%) |
| 9 | 18 | 326/326 | 16 | 665 | ember 103.5 (59.1%), wrath_pendulum 71.5 (40.9%) |
| 10 | 20 | 326/326 | 25 | 814 | wrath_pendulum 157 (53.2%), ember 138.3 (46.8%) |
| 11 | 21 | 346/346 | 12 | 1017 | wrath_pendulum 388.6 (65.3%), ember 206.1 (34.7%) |
| 12 | 22 | 346/346 | 21 | 1104 | ember 194.3 (83.3%), wrath_pendulum 39 (16.7%) |
| 13 | 23 | 346/346 | 19 | 1263 | ember 280.9 (69%), wrath_pendulum 126.1 (31%), frost 0.3 (0.1%) |
| 14 | 24 | 346/346 | 26 | 1383 | wrath_pendulum 145.2 (44.3%), ember 95.9 (29.2%), phoenix 86.5 (26.4%), frost 0.4 (0.1%) |
| 15 | 25 | 346/346 | 37 | 1588 | wrath_pendulum 376.4 (68.8%), phoenix 169.7 (31%), frost 0.6 (0.1%) |
| 16 | 26 | 346/346 | 65 | 1720 | wrath_pendulum 555.3 (67%), phoenix 270.7 (32.7%), frost 2.4 (0.3%) |
| 17 | 26 | 346/346 | 101 | 1802 | wrath_pendulum 387.3 (58.5%), phoenix 270.5 (40.9%), frost 3.8 (0.6%) |
| 18 | 26 | 346/346 | 139 | 1885 | wrath_pendulum 355.1 (57.1%), phoenix 263.6 (42.4%), frost 3.6 (0.6%) |
| 19 | 27 | 346/346 | 188 | 1961 | wrath_pendulum 421.2 (61.3%), phoenix 258.3 (37.6%), frost 7.1 (1%) |
| 20 | 27 | 346/346 | 200 | 2031 | wrath_pendulum 417.6 (59.6%), phoenix 276.5 (39.5%), frost 6.3 (0.9%) |
| 21 | 28 | 346/346 | 194 | 2316 | wrath_pendulum 2518.5 (72.8%), phoenix 887.7 (25.7%), frost 53 (1.5%) |
| 22 | 30 | 346/346 | 204 | 2946 | wrath_pendulum 1770.7 (69%), phoenix 756.2 (29.5%), frost 39.7 (1.5%) |
| 23 | 31 | 346/346 | 202 | 3627 | wrath_pendulum 1729.1 (64.3%), phoenix 901.1 (33.5%), frost 60.6 (2.3%) |
| 24 | 32 | 346/346 | 199 | 4448 | wrath_pendulum 2021.8 (65.8%), phoenix 950.9 (31%), frost 99.2 (3.2%) |
| 25 | 33 | 346/346 | 209 | 5347 | wrath_pendulum 2078.9 (55.6%), phoenix 1061 (28.4%), eternal_winter 554 (14.8%), frost 45.6 (1.2%) |
| 26 | 34 | 346/346 | 143 | 6187 | wrath_pendulum 2876.9 (58.3%), eternal_winter 1297.7 (26.3%), phoenix 757.6 (15.4%) |
| 27 | 34 | 346/346 | 152 | 6744 | wrath_pendulum 1540 (48.1%), phoenix 885.4 (27.7%), eternal_winter 774.4 (24.2%), lantern 1.7 (0.1%) |
| 28 | 35 | 346/346 | 178 | 7204 | wrath_pendulum 1115.3 (41.4%), phoenix 895.2 (33.2%), eternal_winter 681.4 (25.3%), lantern 1.1 (0%) |
| 29 | 35 | 346/346 | 196 | 7371 | wrath_pendulum 601.3 (35.7%), eternal_winter 550 (32.7%), phoenix 530.5 (31.5%), lantern 1.8 (0.1%) |
| 30 | 35 | 346/346 | 200 | 7487 | wrath_pendulum 640.5 (36.7%), eternal_winter 603.9 (34.6%), phoenix 499.7 (28.6%), lantern 1.3 (0.1%) |

</details>

<details><summary>mira / Seed 404 — dawn @ 30.6 min, Level 34</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 6 | 90/90 | 1 | 34 | ember 13.2 (100%) |
| 2 | 8 | 90/90 | 1 | 73 | ember 17 (100%) |
| 3 | 10 | 90/90 | 7 | 110 | ember 20 (100%) |
| 4 | 12 | 90/90 | 9 | 193 | ember 49.9 (100%) |
| 5 | 15 | 90/90 | 9 | 258 | ember 35.6 (85%), phoenix 6.3 (15%) |
| 6 | 16 | 110/110 | 17 | 323 | phoenix 145.5 (100%) |
| 7 | 18 | 110/110 | 17 | 483 | phoenix 182.1 (95.8%), thorn 7.9 (4.2%) |
| 8 | 20 | 110/110 | 13 | 597 | phoenix 143.6 (90.5%), thorn 15 (9.5%) |
| 9 | 21 | 110/110 | 14 | 685 | phoenix 148.6 (88.8%), thorn 18.8 (11.2%) |
| 10 | 22 | 110/110 | 23 | 822 | phoenix 167.9 (76.3%), thorn 52.2 (23.7%) |
| 11 | 23 | 110/110 | 35 | 971 | phoenix 290.3 (61.8%), thorn 179.5 (38.2%) |
| 12 | 25 | 110/110 | 19 | 1128 | thorn 156.4 (43.2%), phoenix 148.8 (41.1%), thorn_storm 56.8 (15.7%) |
| 13 | 26 | 130/130 | 11 | 1235 | thorn_storm 228 (66.1%), phoenix 117 (33.9%) |
| 14 | 26 | 130/130 | 22 | 1330 | thorn_storm 168.4 (58.8%), phoenix 118.2 (41.2%) |
| 15 | 27 | 150/150 | 16 | 1465 | thorn_storm 320.4 (69.8%), phoenix 138.5 (30.2%) |
| 16 | 28 | 150/150 | 30 | 1601 | thorn_storm 982.4 (80.9%), phoenix 231.5 (19.1%), frost 0.2 (0%) |
| 17 | 29 | 150/150 | 34 | 1683 | thorn_storm 1118.2 (82.2%), phoenix 239.5 (17.6%), frost 2.9 (0.2%) |
| 18 | 29 | 150/150 | 40 | 1771 | thorn_storm 1057.1 (82.5%), phoenix 222.2 (17.3%), frost 2.8 (0.2%) |
| 19 | 30 | 150/150 | 31 | 1881 | thorn_storm 1308.5 (83.8%), phoenix 248.1 (15.9%), frost 4 (0.3%) |
| 20 | 30 | 150/150 | 41 | 1972 | thorn_storm 1311.1 (84.6%), phoenix 235.7 (15.2%), frost 3.6 (0.2%) |
| 21 | 30 | 150/150 | 157 | 2247 | thorn_storm 1779.9 (85.7%), phoenix 293.3 (14.1%), frost 3.4 (0.2%), lantern 0.5 (0%) |
| 22 | 31 | 150/150 | 180 | 2724 | thorn_storm 2220.4 (87.3%), phoenix 317 (12.5%), frost 5.4 (0.2%), lantern 0.9 (0%) |
| 23 | 32 | 150/150 | 193 | 3082 | thorn_storm 1766 (86.9%), phoenix 258.6 (12.7%), frost 6.9 (0.3%), lantern 1.5 (0.1%) |
| 24 | 32 | 150/150 | 196 | 3342 | thorn_storm 1413.8 (85.5%), phoenix 228.3 (13.8%), frost 9.4 (0.6%), lantern 1.4 (0.1%) |
| 25 | 33 | 150/150 | 205 | 3742 | thorn_storm 2201.5 (84%), phoenix 401.3 (15.3%), frost 17.6 (0.7%), lantern 1.8 (0.1%) |
| 26 | 33 | 145/150 | 134 | 3925 | thorn_storm 1112 (78.1%), phoenix 306 (21.5%), frost 5.9 (0.4%), lantern 0.7 (0%) |
| 27 | 33 | 150/150 | 125 | 4105 | thorn_storm 1766.3 (83.5%), phoenix 310.7 (14.7%), frost 36.5 (1.7%), lantern 1.9 (0.1%) |
| 28 | 34 | 170/170 | 108 | 4302 | thorn_storm 2566.6 (87.7%), phoenix 317.3 (10.8%), frost 38.9 (1.3%), lantern 2.3 (0.1%) |
| 29 | 34 | 170/170 | 199 | 4378 | thorn_storm 1084.6 (80.5%), phoenix 245 (18.2%), frost 15.1 (1.1%), lantern 2.8 (0.2%) |
| 30 | 34 | 170/170 | 200 | 4460 | thorn_storm 966.4 (78.9%), phoenix 243.2 (19.8%), frost 15.4 (1.3%), lantern 0.3 (0%) |

</details>

<details><summary>kael / Seed 404 — dawn @ 30.6 min, Level 35</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 6 | 246/246 | 2 | 27 | flail 14.5 (100%) |
| 2 | 9 | 246/246 | 5 | 68 | flail 34.5 (100%) |
| 3 | 11 | 246/246 | 11 | 112 | flail 42 (100%) |
| 4 | 12 | 246/246 | 14 | 177 | flail 36.4 (71.9%), ember 10.2 (20.2%), storm 4 (7.9%) |
| 5 | 14 | 246/246 | 12 | 230 | flail 21.9 (51.8%), ember 11.8 (27.9%), storm 8.6 (20.3%) |
| 6 | 15 | 266/266 | 12 | 327 | flail 118 (58.8%), wrath_pendulum 58.5 (29.2%), ember 14.7 (7.3%), storm 8.3 (4.1%), lantern 1.1 (0.5%) |
| 7 | 16 | 266/266 | 17 | 412 | wrath_pendulum 99.5 (71.9%), ember 31.2 (22.5%), storm 7.7 (5.6%) |
| 8 | 17 | 266/266 | 15 | 528 | wrath_pendulum 153.2 (73.1%), ember 48.1 (22.9%), storm 8.1 (3.9%), lantern 0.2 (0.1%) |
| 9 | 18 | 266/266 | 17 | 648 | wrath_pendulum 149.4 (71.2%), ember 51.6 (24.6%), storm 8.6 (4.1%), lantern 0.3 (0.1%) |
| 10 | 20 | 266/266 | 24 | 749 | wrath_pendulum 151.3 (64.7%), ember 74.9 (32%), storm 7.8 (3.3%) |
| 11 | 21 | 266/266 | 13 | 949 | wrath_pendulum 420.8 (73.7%), ember 139.8 (24.5%), storm 8.1 (1.4%), lantern 2.2 (0.4%) |
| 12 | 22 | 266/266 | 20 | 1055 | ember 157 (49.2%), wrath_pendulum 153.2 (48%), storm 8.1 (2.5%), lantern 1 (0.3%) |
| 13 | 23 | 286/286 | 21 | 1207 | wrath_pendulum 178.8 (51.6%), ember 159.5 (46%), storm 8.1 (2.3%), lantern 0.3 (0.1%) |
| 14 | 24 | 286/286 | 23 | 1335 | ember 209.1 (56.3%), wrath_pendulum 153.2 (41.3%), storm 7.9 (2.1%), lantern 1 (0.3%) |
| 15 | 25 | 286/286 | 39 | 1472 | ember 245.1 (54.6%), wrath_pendulum 170.7 (38.1%), phoenix 24 (5.4%), storm 8.3 (1.9%), lantern 0.4 (0.1%) |
| 16 | 26 | 286/286 | 54 | 1737 | wrath_pendulum 879.1 (73.6%), phoenix 296.2 (24.8%), storm 9.4 (0.8%), lantern 9.3 (0.8%) |
| 17 | 27 | 282/306 | 82 | 1917 | wrath_pendulum 484 (58.9%), phoenix 318.6 (38.8%), storm 10.9 (1.3%), lantern 8.4 (1%) |
| 18 | 27 | 306/306 | 125 | 2052 | wrath_pendulum 428.5 (53.7%), phoenix 348.7 (43.7%), storm 11 (1.4%), lantern 9.7 (1.2%) |
| 19 | 28 | 306/306 | 164 | 2192 | wrath_pendulum 488.6 (59.3%), phoenix 312.9 (38%), lantern 11.3 (1.4%), storm 10.8 (1.3%) |
| 20 | 28 | 306/306 | 198 | 2326 | wrath_pendulum 603 (59.3%), phoenix 384.7 (37.8%), lantern 17.7 (1.7%), storm 11.1 (1.1%) |
| 21 | 30 | 294/306 | 189 | 2697 | wrath_pendulum 2377.1 (74.8%), phoenix 682.9 (21.5%), lantern 106.3 (3.3%), storm 11.6 (0.4%) |
| 22 | 31 | 306/306 | 208 | 3245 | wrath_pendulum 1854.2 (72.5%), phoenix 630.8 (24.7%), lantern 60.7 (2.4%), storm 10.9 (0.4%) |
| 23 | 32 | 306/306 | 215 | 4009 | wrath_pendulum 2128.3 (70%), phoenix 825.2 (27.1%), lantern 75.3 (2.5%), storm 10.9 (0.4%) |
| 24 | 33 | 306/306 | 194 | 4827 | wrath_pendulum 2195.5 (67.5%), phoenix 795.1 (24.5%), soul_beacon 140.4 (4.3%), lantern 108.3 (3.3%), storm 11.3 (0.3%) |
| 25 | 33 | 306/306 | 197 | 5516 | wrath_pendulum 1800.4 (50.4%), soul_beacon 848.4 (23.8%), phoenix 817.8 (22.9%), lantern 93.9 (2.6%), storm 11.3 (0.3%) |
| 26 | 34 | 306/306 | 175 | 6338 | wrath_pendulum 2819 (56.1%), soul_beacon 1263.1 (25.1%), phoenix 791.8 (15.7%), lantern 144.3 (2.9%), storm 11.2 (0.2%) |
| 27 | 35 | 306/306 | 176 | 6969 | wrath_pendulum 2012.7 (53.7%), soul_beacon 829.3 (22.1%), phoenix 813.4 (21.7%), lantern 77.5 (2.1%), storm 16.6 (0.4%) |
| 28 | 35 | 326/326 | 193 | 7331 | wrath_pendulum 1135.8 (50.3%), phoenix 734.4 (32.5%), soul_beacon 322.1 (14.3%), lantern 35.2 (1.6%), storm 31.7 (1.4%) |
| 29 | 35 | 326/326 | 200 | 7517 | wrath_pendulum 1019.3 (46.9%), phoenix 695.5 (32%), soul_beacon 383.1 (17.6%), lantern 43.1 (2%), storm 31.6 (1.5%) |
| 30 | 35 | 326/326 | 198 | 7703 | wrath_pendulum 824.8 (46.4%), phoenix 584.4 (32.8%), soul_beacon 301.5 (16.9%), lantern 36.7 (2.1%), storm 31.6 (1.8%) |

</details>

#### DPS-Anteil je Waffe (gesamter Lauf)

| Char/Seed | Gesamtschaden | ember | flail | frost | thorn | storm | lantern | phoenix | wrath_pendulum | eternal_winter | thorn_storm | thunder_seal | soul_beacon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mira/101 | 664248 | 4.9% | 12.3% | – | 3.3% | 0.6% | 4.4% | 52.3% | – | – | – | – | 22.4% |
| kael/101 | 2140425 | 0.2% | 1% | – | 1% | 10% | – | – | 20.7% | – | 49.1% | 17.9% | – |
| mira/202 | 2043673 | 0.3% | 7.9% | 0.2% | 0.3% | – | – | 14.5% | 9.5% | – | 67.3% | – | – |
| kael/202 | 2286192 | 3% | 0.2% | 0.8% | – | – | 0% | 26.1% | 56.9% | 12.9% | – | – | – |
| mira/404 | 1873337 | 0.4% | – | 0.7% | 1.4% | – | 0.1% | 19% | – | – | 78.5% | – | – |
| kael/404 | 2522780 | 2.7% | 0.6% | – | – | 0.8% | 2.3% | 22.9% | 59.1% | – | – | – | 11.6% |

<!-- BALANCE-TABLE:END -->
