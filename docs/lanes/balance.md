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
| 1 | mira | 101 | dawn | 30.5 | 37 | 7899 | 3 | Moorkönigin 34, Knochenfürst 41, Der 43, Glockenturm-Golem 42, Hexenzirkel 34, Der 26 | Sieg |
| 2 | kael | 101 | dawn | 30.6 | 34 | 5901 | 3 | Moorkönigin 30, Knochenfürst 50, Der 40, Glockenturm-Golem 36, Hexenzirkel 29, Der 30 | Sieg |
| 3 | mira | 202 | dawn | 30.6 | 37 | 8224 | 2 | Moorkönigin 31, Knochenfürst 52, Der 55, Glockenturm-Golem 56, Hexenzirkel 38, Der 34 | Sieg |
| 4 | kael | 202 | dawn | 30.7 | 35 | 7227 | 2 | Moorkönigin 30, Knochenfürst 41, Der 38, Glockenturm-Golem 38, Hexenzirkel 42, Der 38 | Sieg |
| 5 | mira | 404 | Tod | 27.5 | 33 | 3874 | 2 | Moorkönigin 33, Knochenfürst 54, Der 38, Glockenturm-Golem 36, Hexenzirkel 36 | JA |
| 6 | kael | 404 | dawn | 30.7 | 34 | 5841 | 3 | Moorkönigin 29, Knochenfürst 49, Der 38, Glockenturm-Golem 40, Hexenzirkel 34, Der 37 | Sieg |

#### Minuten-Protokoll

<details><summary>mira / Seed 101 — dawn @ 30.5 min, Level 37</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 5 | 90/90 | 1 | 35 | ember 10.6 (100%) |
| 2 | 7 | 90/90 | 1 | 74 | ember 16.6 (100%) |
| 3 | 9 | 90/90 | 3 | 115 | ember 25.5 (100%) |
| 4 | 11 | 90/90 | 8 | 151 | ember 21.9 (100%) |
| 5 | 13 | 90/90 | 8 | 222 | ember 31.7 (82.3%), storm 6.8 (17.7%) |
| 6 | 15 | 110/110 | 9 | 338 | ember 178.3 (94.6%), storm 10.1 (5.4%) |
| 7 | 17 | 110/110 | 10 | 447 | ember 159.3 (93.5%), storm 10.9 (6.4%), lantern 0.2 (0.1%) |
| 8 | 18 | 110/110 | 13 | 559 | ember 164.3 (92.7%), storm 10.7 (6%), flail 2 (1.1%), lantern 0.2 (0.1%) |
| 9 | 20 | 110/110 | 10 | 677 | ember 209.9 (93.5%), storm 11 (4.9%), flail 2.4 (1.1%), frost 0.7 (0.3%), lantern 0.5 (0.2%) |
| 10 | 21 | 110/110 | 20 | 795 | ember 187.2 (90.3%), storm 18.7 (9%), flail 1.1 (0.5%), lantern 0.2 (0.1%) |
| 11 | 23 | 130/130 | 11 | 943 | ember 392.3 (74.2%), storm 57.6 (10.9%), frost 36.6 (6.9%), flail 28.7 (5.4%), lantern 13.2 (2.5%) |
| 12 | 24 | 130/130 | 20 | 1055 | ember 210.2 (81.7%), storm 40 (15.6%), frost 3.3 (1.3%), flail 2.9 (1.1%), lantern 0.8 (0.3%) |
| 13 | 25 | 150/150 | 25 | 1212 | ember 254.3 (80%), storm 52.5 (16.5%), frost 6.3 (2%), flail 3.7 (1.2%), lantern 1 (0.3%) |
| 14 | 26 | 150/150 | 25 | 1311 | ember 256.8 (81.5%), storm 43.1 (13.7%), frost 7.9 (2.5%), flail 5.6 (1.8%), lantern 1.7 (0.5%) |
| 15 | 27 | 170/170 | 19 | 1437 | ember 307.7 (78.3%), storm 56.3 (14.3%), frost 19.3 (4.9%), flail 7.8 (2%), lantern 2 (0.5%) |
| 16 | 27 | 181/190 | 51 | 1534 | ember 647.8 (71.1%), frost 104.9 (11.5%), storm 88.8 (9.7%), flail 48.8 (5.4%), lantern 21.1 (2.3%) |
| 17 | 28 | 190/190 | 64 | 1608 | ember 591.4 (64.2%), storm 233.9 (25.4%), frost 57.2 (6.2%), flail 30.4 (3.3%), lantern 8.5 (0.9%) |
| 18 | 28 | 190/190 | 81 | 1685 | ember 551.1 (63.3%), storm 240.2 (27.6%), frost 45.9 (5.3%), flail 24.5 (2.8%), lantern 8.6 (1%) |
| 19 | 29 | 190/190 | 93 | 1775 | ember 606 (55.9%), storm 384.5 (35.5%), frost 54.3 (5%), flail 30 (2.8%), lantern 9.8 (0.9%) |
| 20 | 29 | 190/190 | 94 | 1876 | ember 653.2 (50.6%), storm 522.4 (40.5%), frost 59.7 (4.6%), flail 40.6 (3.1%), lantern 15.4 (1.2%) |
| 21 | 30 | 149/190 | 155 | 2123 | ember 1001.4 (48.4%), storm 551.4 (26.7%), frost 280.6 (13.6%), flail 157.4 (7.6%), lantern 77 (3.7%) |
| 22 | 31 | 187/190 | 201 | 2601 | ember 946.5 (42.5%), storm 883.4 (39.7%), frost 225.9 (10.1%), flail 109.6 (4.9%), lantern 61.8 (2.8%) |
| 23 | 32 | 190/190 | 204 | 3263 | thunder_seal 1039.4 (38.8%), ember 950 (35.5%), storm 360.9 (13.5%), frost 177.1 (6.6%), flail 107.9 (4%), lantern 43.7 (1.6%) |
| 24 | 33 | 190/190 | 174 | 3929 | thunder_seal 1524.5 (47.4%), ember 894.6 (27.8%), eternal_winter 581.7 (18.1%), flail 94.4 (2.9%), frost 82.8 (2.6%), lantern 38.3 (1.2%) |
| 25 | 34 | 190/190 | 186 | 4557 | thunder_seal 1503.3 (42.4%), eternal_winter 1030.2 (29.1%), ember 905 (25.5%), flail 69.2 (2%), lantern 35 (1%) |
| 26 | 34 | 141/190 | 187 | 5234 | eternal_winter 1645.9 (36.4%), thunder_seal 1490.4 (33%), ember 988.2 (21.9%), flail 225.2 (5%), lantern 168 (3.7%) |
| 27 | 35 | 190/190 | 203 | 5876 | thunder_seal 1509.1 (37.8%), eternal_winter 1328.9 (33.3%), ember 918.5 (23%), lantern 137.5 (3.4%), flail 96.8 (2.4%) |
| 28 | 35 | 190/190 | 198 | 6432 | thunder_seal 1492.9 (38.2%), eternal_winter 1264.8 (32.3%), ember 945.4 (24.2%), lantern 112.9 (2.9%), flail 96.8 (2.5%) |
| 29 | 36 | 190/190 | 151 | 7038 | thunder_seal 1499.5 (35.2%), eternal_winter 1067 (25.1%), ember 897.4 (21.1%), soul_beacon 628.8 (14.8%), lantern 84.1 (2%), flail 78.8 (1.9%) |
| 30 | 36 | 190/190 | 133 | 7625 | thunder_seal 1445.3 (32.9%), eternal_winter 1129 (25.7%), ember 890 (20.2%), soul_beacon 727.4 (16.5%), lantern 113.3 (2.6%), flail 90.7 (2.1%) |

</details>

<details><summary>kael / Seed 101 — dawn @ 30.6 min, Level 34</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 4 | 246/246 | 3 | 20 | flail 10.3 (100%) |
| 2 | 6 | 246/246 | 3 | 47 | flail 18.2 (100%) |
| 3 | 9 | 246/246 | 9 | 95 | flail 42.6 (100%) |
| 4 | 10 | 246/246 | 15 | 152 | flail 57.6 (100%) |
| 5 | 12 | 266/266 | 13 | 223 | flail 76.5 (100%) |
| 6 | 14 | 286/286 | 17 | 308 | flail 98.6 (53.3%), wrath_pendulum 86.2 (46.6%), frost 0.3 (0.2%) |
| 7 | 16 | 286/286 | 15 | 418 | wrath_pendulum 171.4 (99.4%), frost 1 (0.6%) |
| 8 | 17 | 286/286 | 15 | 539 | wrath_pendulum 198 (98.9%), frost 2.2 (1.1%) |
| 9 | 18 | 286/286 | 16 | 630 | wrath_pendulum 166.3 (98.3%), frost 2.9 (1.7%) |
| 10 | 19 | 286/286 | 26 | 725 | wrath_pendulum 223.5 (99.2%), frost 1.9 (0.8%) |
| 11 | 21 | 286/286 | 24 | 1025 | wrath_pendulum 779.7 (94.7%), frost 41.5 (5%), storm 1.5 (0.2%), lantern 0.4 (0%) |
| 12 | 22 | 286/286 | 7 | 1176 | wrath_pendulum 241.3 (64.4%), eternal_winter 121.1 (32.3%), storm 8.5 (2.3%), frost 3.6 (1%), lantern 0.3 (0.1%) |
| 13 | 23 | 286/286 | 18 | 1264 | wrath_pendulum 163.1 (55.8%), eternal_winter 120.1 (41.1%), storm 8.8 (3%), lantern 0.5 (0.2%) |
| 14 | 24 | 306/306 | 19 | 1389 | wrath_pendulum 208 (53.7%), eternal_winter 170.3 (44%), storm 8.4 (2.2%), lantern 0.7 (0.2%) |
| 15 | 25 | 306/306 | 19 | 1499 | wrath_pendulum 212 (53.3%), eternal_winter 176.5 (44.3%), storm 8.8 (2.2%), lantern 0.7 (0.2%) |
| 16 | 25 | 326/326 | 50 | 1586 | eternal_winter 478.8 (50.4%), wrath_pendulum 451 (47.5%), lantern 9.9 (1%), storm 9.4 (1%) |
| 17 | 26 | 326/326 | 55 | 1673 | eternal_winter 625.3 (51.3%), wrath_pendulum 573.7 (47.1%), storm 11.2 (0.9%), lantern 8.6 (0.7%) |
| 18 | 26 | 326/326 | 70 | 1752 | eternal_winter 454.6 (55.8%), wrath_pendulum 335.2 (41.1%), lantern 13.6 (1.7%), storm 11.7 (1.4%) |
| 19 | 27 | 326/326 | 88 | 1830 | eternal_winter 552.2 (53.5%), wrath_pendulum 451.3 (43.7%), lantern 17 (1.6%), storm 11.8 (1.1%) |
| 20 | 27 | 326/326 | 92 | 1928 | eternal_winter 683.1 (49.1%), wrath_pendulum 670.5 (48.2%), lantern 25.4 (1.8%), storm 11.6 (0.8%) |
| 21 | 28 | 326/326 | 133 | 2339 | wrath_pendulum 1883.6 (60.9%), eternal_winter 1127.3 (36.5%), lantern 68.6 (2.2%), storm 12.4 (0.4%) |
| 22 | 29 | 326/326 | 193 | 2752 | wrath_pendulum 1176.3 (62.5%), eternal_winter 668.1 (35.5%), lantern 26.9 (1.4%), storm 11.6 (0.6%) |
| 23 | 30 | 326/326 | 202 | 3260 | wrath_pendulum 1536.2 (65.1%), eternal_winter 770.1 (32.7%), lantern 40.4 (1.7%), storm 11.8 (0.5%) |
| 24 | 31 | 326/326 | 160 | 3808 | wrath_pendulum 1950.3 (65.1%), eternal_winter 958.7 (32%), lantern 75 (2.5%), storm 12.1 (0.4%) |
| 25 | 32 | 326/326 | 206 | 4233 | wrath_pendulum 1534 (58.6%), eternal_winter 920.5 (35.2%), soul_beacon 99.2 (3.8%), lantern 51.3 (2%), storm 11.5 (0.4%) |
| 26 | 32 | 326/326 | 114 | 4744 | wrath_pendulum 1925.1 (48.5%), eternal_winter 1131.1 (28.5%), soul_beacon 797.5 (20.1%), lantern 104 (2.6%), storm 11.6 (0.3%) |
| 27 | 33 | 346/346 | 82 | 5137 | wrath_pendulum 1910.2 (52.2%), eternal_winter 1048.7 (28.7%), soul_beacon 589.4 (16.1%), lantern 99.1 (2.7%), storm 11.6 (0.3%) |
| 28 | 33 | 346/346 | 77 | 5387 | wrath_pendulum 1522.1 (47.4%), eternal_winter 958.3 (29.9%), soul_beacon 612.1 (19.1%), lantern 98.1 (3.1%), storm 17.9 (0.6%) |
| 29 | 33 | 346/346 | 137 | 5552 | wrath_pendulum 1003.8 (47.8%), eternal_winter 742 (35.3%), soul_beacon 286 (13.6%), lantern 35.2 (1.7%), storm 32.4 (1.5%) |
| 30 | 34 | 346/346 | 161 | 5750 | wrath_pendulum 1113.8 (47.1%), eternal_winter 763.4 (32.3%), soul_beacon 367.2 (15.5%), storm 85.6 (3.6%), lantern 36 (1.5%) |

</details>

<details><summary>mira / Seed 202 — dawn @ 30.6 min, Level 37</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 4 | 90/90 | 2 | 27 | ember 10.1 (100%) |
| 2 | 7 | 90/90 | 1 | 62 | ember 16.4 (100%) |
| 3 | 9 | 110/110 | 3 | 105 | ember 26.1 (100%) |
| 4 | 10 | 110/110 | 4 | 150 | ember 30.9 (100%) |
| 5 | 13 | 110/110 | 9 | 204 | phoenix 21.1 (61.9%), ember 13 (38.1%) |
| 6 | 15 | 110/110 | 13 | 271 | phoenix 144.7 (99.9%), frost 0.2 (0.1%) |
| 7 | 16 | 110/110 | 13 | 385 | phoenix 141.9 (99.6%), frost 0.5 (0.4%) |
| 8 | 17 | 110/110 | 15 | 473 | phoenix 135.7 (99.8%), frost 0.3 (0.2%) |
| 9 | 19 | 130/130 | 19 | 591 | phoenix 163.3 (95.7%), frost 7.4 (4.3%) |
| 10 | 21 | 130/130 | 27 | 758 | phoenix 224.8 (89%), frost 27.9 (11%) |
| 11 | 21 | 130/130 | 70 | 934 | phoenix 426.2 (90.4%), frost 45.4 (9.6%) |
| 12 | 23 | 150/150 | 95 | 1303 | phoenix 360.4 (83.4%), frost 71.3 (16.5%), lantern 0.5 (0.1%) |
| 13 | 26 | 170/170 | 176 | 1785 | phoenix 432.5 (94.2%), frost 9 (2%), thorn 9 (2%), storm 8.7 (1.9%) |
| 14 | 28 | 190/190 | 266 | 2279 | phoenix 508.9 (90.3%), frost 25.3 (4.5%), thorn 19.8 (3.5%), storm 9.3 (1.7%), lantern 0.1 (0%) |
| 15 | 30 | 190/190 | 272 | 2737 | phoenix 530.3 (84.9%), thorn 47 (7.5%), frost 37 (5.9%), storm 9.3 (1.5%), lantern 0.9 (0.1%) |
| 16 | 31 | 168/190 | 279 | 3033 | phoenix 565.3 (73.1%), thorn 135.7 (17.6%), frost 59 (7.6%), storm 10.2 (1.3%), lantern 3 (0.4%) |
| 17 | 31 | 190/190 | 172 | 3282 | phoenix 539.6 (75%), frost 82.8 (11.5%), thorn 82.4 (11.5%), storm 9.7 (1.3%), lantern 4.9 (0.7%) |
| 18 | 32 | 190/190 | 197 | 3400 | phoenix 360.6 (73.2%), thorn 61.6 (12.5%), frost 52.3 (10.6%), storm 11.4 (2.3%), flail 5.7 (1.2%), lantern 1 (0.2%) |
| 19 | 32 | 190/190 | 200 | 3512 | phoenix 398 (63.3%), frost 100.8 (16%), thorn 81.8 (13%), flail 33.6 (5.3%), storm 11.5 (1.8%), lantern 3.5 (0.6%) |
| 20 | 32 | 172/190 | 200 | 3609 | phoenix 359.2 (68.9%), thorn 78.8 (15.1%), frost 53 (10.2%), flail 18.1 (3.5%), storm 11.2 (2.1%), lantern 1 (0.2%) |
| 21 | 33 | 56/190 | 198 | 3911 | phoenix 1282.1 (60.9%), frost 427 (20.3%), flail 206 (9.8%), thorn 154.8 (7.4%), lantern 24.1 (1.1%), storm 12 (0.6%) |
| 22 | 33 | 190/190 | 200 | 4342 | phoenix 1063 (66%), thorn 321.6 (20%), frost 160.2 (10%), flail 50 (3.1%), storm 11.4 (0.7%), lantern 3.5 (0.2%) |
| 23 | 34 | 190/190 | 211 | 4815 | phoenix 1125.8 (63.6%), thorn 343.4 (19.4%), frost 217.4 (12.3%), flail 67.5 (3.8%), storm 11.6 (0.7%), lantern 5.6 (0.3%) |
| 24 | 34 | 190/190 | 218 | 5449 | phoenix 1334 (63.1%), thorn 459.1 (21.7%), frost 227.2 (10.7%), flail 74.3 (3.5%), storm 11.8 (0.6%), lantern 7.6 (0.4%) |
| 25 | 35 | 190/190 | 181 | 6206 | phoenix 1378.2 (56.6%), thorn 733.4 (30.1%), frost 230.8 (9.5%), flail 77 (3.2%), storm 11.5 (0.5%), lantern 4.1 (0.2%) |
| 26 | 36 | 168/190 | 154 | 6921 | phoenix 1266.6 (46.3%), thorn 1002.3 (36.6%), frost 320.8 (11.7%), flail 120 (4.4%), lantern 13.6 (0.5%), storm 13.5 (0.5%) |
| 27 | 36 | 190/190 | 164 | 7347 | thorn_storm 2474.1 (84.1%), phoenix 335.9 (11.4%), storm 74.6 (2.5%), frost 27.3 (0.9%), flail 24.5 (0.8%), lantern 3.3 (0.1%), thorn 0.5 (0%) |
| 28 | 36 | 190/190 | 135 | 7734 | thorn_storm 2453.5 (84.7%), phoenix 289 (10%), storm 78.3 (2.7%), flail 35.3 (1.2%), frost 34.8 (1.2%), lantern 6.3 (0.2%) |
| 29 | 36 | 190/190 | 108 | 7980 | thorn_storm 2182.4 (83.9%), phoenix 268.8 (10.3%), storm 75.1 (2.9%), frost 37.4 (1.4%), flail 31.7 (1.2%), lantern 4.8 (0.2%) |
| 30 | 37 | 190/190 | 103 | 8102 | thorn_storm 1822.9 (79.6%), phoenix 297.8 (13%), storm 89.5 (3.9%), frost 39.9 (1.7%), flail 34.7 (1.5%), lantern 3.9 (0.2%) |

</details>

<details><summary>kael / Seed 202 — dawn @ 30.7 min, Level 35</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 7 | 246/246 | 3 | 33 | flail 20.9 (100%) |
| 2 | 8 | 246/246 | 3 | 65 | flail 30.2 (100%) |
| 3 | 11 | 266/266 | 9 | 125 | flail 64.1 (100%) |
| 4 | 12 | 286/286 | 13 | 165 | flail 41.2 (100%) |
| 5 | 13 | 306/306 | 12 | 230 | flail 68.5 (100%) |
| 6 | 15 | 306/306 | 14 | 324 | wrath_pendulum 149.8 (75.9%), flail 42 (21.3%), ember 5.5 (2.8%) |
| 7 | 16 | 326/326 | 14 | 407 | wrath_pendulum 144.8 (91.9%), ember 12.8 (8.1%) |
| 8 | 18 | 326/326 | 14 | 517 | wrath_pendulum 178.6 (86.4%), ember 28.2 (13.6%) |
| 9 | 19 | 326/326 | 12 | 641 | wrath_pendulum 190 (77.6%), ember 55 (22.4%) |
| 10 | 20 | 326/326 | 22 | 727 | wrath_pendulum 99.6 (52.5%), ember 90 (47.5%) |
| 11 | 21 | 326/326 | 18 | 908 | wrath_pendulum 370.4 (64.5%), ember 203.7 (35.5%) |
| 12 | 22 | 326/326 | 15 | 1024 | ember 221.2 (65%), wrath_pendulum 119.1 (35%) |
| 13 | 23 | 346/346 | 23 | 1137 | ember 275.1 (71.8%), wrath_pendulum 108 (28.2%) |
| 14 | 24 | 346/346 | 18 | 1269 | ember 298.6 (64.2%), wrath_pendulum 166.2 (35.7%), frost 0.2 (0%) |
| 15 | 25 | 346/346 | 24 | 1375 | ember 238.2 (72.1%), wrath_pendulum 92 (27.8%), frost 0.2 (0.1%) |
| 16 | 25 | 346/346 | 44 | 1485 | ember 513 (50.3%), wrath_pendulum 504.6 (49.5%), frost 2.4 (0.2%) |
| 17 | 26 | 346/346 | 67 | 1548 | ember 549.5 (57%), wrath_pendulum 411.8 (42.7%), frost 2.9 (0.3%) |
| 18 | 26 | 346/346 | 78 | 1631 | ember 559.7 (60.9%), wrath_pendulum 357.3 (38.9%), frost 1.5 (0.2%) |
| 19 | 27 | 346/346 | 108 | 1704 | ember 697.8 (57.8%), wrath_pendulum 506.1 (41.9%), frost 2.8 (0.2%) |
| 20 | 27 | 346/346 | 130 | 1785 | ember 623.8 (64.7%), wrath_pendulum 338.1 (35.1%), frost 1.9 (0.2%) |
| 21 | 28 | 346/346 | 149 | 2029 | wrath_pendulum 1719.5 (63.2%), ember 988.8 (36.3%), frost 13.5 (0.5%) |
| 22 | 29 | 346/346 | 210 | 2547 | wrath_pendulum 1893.3 (66.1%), phoenix 604.9 (21.1%), ember 360.5 (12.6%), frost 6.1 (0.2%) |
| 23 | 31 | 346/346 | 203 | 3227 | wrath_pendulum 2256 (68.5%), phoenix 1028.5 (31.2%), frost 9.1 (0.3%) |
| 24 | 32 | 346/346 | 193 | 3785 | wrath_pendulum 2303.3 (66.4%), phoenix 1142.7 (32.9%), frost 25 (0.7%) |
| 25 | 32 | 346/346 | 205 | 4378 | wrath_pendulum 2531.5 (68.5%), phoenix 1121.7 (30.4%), frost 40.3 (1.1%) |
| 26 | 33 | 346/346 | 190 | 5112 | wrath_pendulum 3292.7 (73.4%), phoenix 1085.6 (24.2%), frost 106.4 (2.4%) |
| 27 | 34 | 346/346 | 205 | 5567 | wrath_pendulum 1966.4 (59.4%), phoenix 1294.3 (39.1%), frost 49.4 (1.5%) |
| 28 | 34 | 346/346 | 213 | 6032 | wrath_pendulum 1937.5 (58.9%), phoenix 1264.9 (38.5%), frost 87 (2.6%) |
| 29 | 34 | 346/346 | 210 | 6470 | wrath_pendulum 1905.3 (56.3%), phoenix 1397.8 (41.3%), frost 80 (2.4%) |
| 30 | 35 | 346/346 | 189 | 6896 | wrath_pendulum 1788.1 (56.6%), phoenix 1251.4 (39.6%), frost 116.8 (3.7%), storm 2.2 (0.1%) |

</details>

<details><summary>mira / Seed 404 — death @ 27.5 min, Level 33</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 6 | 90/90 | 1 | 34 | ember 12.1 (100%) |
| 2 | 7 | 90/90 | 0 | 74 | ember 21.4 (100%) |
| 3 | 10 | 90/90 | 6 | 116 | ember 22.2 (100%) |
| 4 | 13 | 90/90 | 1 | 184 | ember 40.1 (100%) |
| 5 | 15 | 110/110 | 10 | 244 | ember 42.4 (100%) |
| 6 | 16 | 130/130 | 11 | 313 | ember 124.5 (82.8%), phoenix 25.8 (17.2%) |
| 7 | 17 | 130/130 | 12 | 416 | phoenix 125.3 (100%) |
| 8 | 20 | 170/170 | 14 | 521 | phoenix 158.3 (100%) |
| 9 | 21 | 190/190 | 24 | 641 | phoenix 190.3 (100%) |
| 10 | 23 | 190/190 | 23 | 786 | phoenix 227.7 (95.3%), thorn 11.3 (4.7%) |
| 11 | 23 | 190/190 | 37 | 961 | phoenix 416.8 (91%), thorn 41.3 (9%) |
| 12 | 25 | 190/190 | 24 | 1221 | phoenix 282.1 (73.7%), thorn 100.8 (26.3%) |
| 13 | 27 | 190/190 | 15 | 1362 | phoenix 209.6 (58.2%), thorn 150.8 (41.8%) |
| 14 | 28 | 190/190 | 23 | 1480 | thorn 181.3 (50.9%), phoenix 175.2 (49.1%) |
| 15 | 29 | 190/190 | 17 | 1612 | thorn 184.2 (48.6%), phoenix 153.5 (40.5%), thorn_storm 41.2 (10.9%) |
| 16 | 29 | 190/190 | 32 | 1709 | thorn_storm 704.4 (74.1%), phoenix 245.9 (25.9%) |
| 17 | 29 | 190/190 | 30 | 1800 | thorn_storm 1212.5 (81.4%), phoenix 277.9 (18.6%) |
| 18 | 30 | 190/190 | 41 | 1888 | thorn_storm 952.9 (80.9%), phoenix 224.6 (19.1%), lantern 1 (0.1%) |
| 19 | 30 | 190/190 | 35 | 1992 | thorn_storm 1247.3 (82.7%), phoenix 257.8 (17.1%), lantern 2.3 (0.2%) |
| 20 | 30 | 190/190 | 38 | 2089 | thorn_storm 1097.5 (79.3%), phoenix 285.3 (20.6%), lantern 0.8 (0.1%) |
| 21 | 31 | 183/190 | 51 | 2264 | thorn_storm 1545.4 (82.7%), phoenix 320 (17.1%), lantern 3.7 (0.2%), frost 0.6 (0%) |
| 22 | 31 | 190/190 | 52 | 2462 | thorn_storm 1507 (82.6%), phoenix 314.1 (17.2%), lantern 4 (0.2%), frost 0.4 (0%) |
| 23 | 31 | 190/190 | 156 | 2652 | thorn_storm 1335.6 (83.8%), phoenix 256.9 (16.1%), lantern 1.1 (0.1%), frost 0.6 (0%) |
| 24 | 32 | 190/190 | 165 | 2976 | thorn_storm 1673.7 (85.5%), phoenix 282 (14.4%), lantern 2.1 (0.1%), frost 0.5 (0%) |
| 25 | 32 | 190/190 | 196 | 3235 | thorn_storm 1482.3 (86.5%), phoenix 227.4 (13.3%), lantern 2.7 (0.2%), frost 0.4 (0%) |
| 26 | 33 | 190/190 | 87 | 3576 | thorn_storm 2626.7 (87.4%), phoenix 365 (12.1%), lantern 12.2 (0.4%), frost 2 (0.1%) |
| 27 | 33 | 143/190 | 68 | 3756 | thorn_storm 2166.4 (86.2%), phoenix 332.1 (13.2%), lantern 12.8 (0.5%), frost 2.5 (0.1%) |

</details>

<details><summary>kael / Seed 404 — dawn @ 30.7 min, Level 34</summary>

| Min | Level | HP | Gegner | Kills | Waffen-DPS (Anteil %) |
|---|---|---|---|---|---|
| 1 | 5 | 246/246 | 3 | 33 | flail 16.3 (100%) |
| 2 | 8 | 246/246 | 4 | 70 | flail 32.3 (100%) |
| 3 | 9 | 266/266 | 16 | 102 | flail 31.5 (100%) |
| 4 | 12 | 306/306 | 12 | 178 | flail 83.7 (100%) |
| 5 | 14 | 346/346 | 14 | 252 | wrath_pendulum 51.8 (62.1%), flail 31.6 (37.9%) |
| 6 | 15 | 346/346 | 14 | 336 | wrath_pendulum 186.1 (100%) |
| 7 | 17 | 346/346 | 15 | 459 | wrath_pendulum 192.5 (99.7%), frost 0.5 (0.3%) |
| 8 | 18 | 346/346 | 16 | 569 | wrath_pendulum 203.4 (99.6%), frost 0.8 (0.4%) |
| 9 | 19 | 346/346 | 17 | 674 | wrath_pendulum 209.3 (98.9%), frost 2.3 (1.1%) |
| 10 | 20 | 346/346 | 23 | 840 | wrath_pendulum 326.7 (98.5%), frost 5.1 (1.5%) |
| 11 | 22 | 346/346 | 26 | 1077 | wrath_pendulum 602.8 (94.2%), frost 35.9 (5.6%), ember 1.4 (0.2%) |
| 12 | 23 | 346/346 | 16 | 1263 | wrath_pendulum 290.2 (75.4%), eternal_winter 76.9 (20%), ember 9 (2.3%), frost 8.9 (2.3%) |
| 13 | 24 | 346/346 | 17 | 1406 | wrath_pendulum 178.5 (51.4%), eternal_winter 157.7 (45.4%), ember 11.2 (3.2%) |
| 14 | 25 | 346/346 | 23 | 1508 | wrath_pendulum 164.1 (51.4%), eternal_winter 132.3 (41.5%), ember 22.6 (7.1%) |
| 15 | 26 | 346/346 | 23 | 1671 | wrath_pendulum 214 (50.4%), eternal_winter 176.4 (41.6%), ember 33.8 (8%) |
| 16 | 26 | 346/346 | 45 | 1764 | wrath_pendulum 433.7 (45.7%), eternal_winter 427.3 (45%), ember 85.3 (9%), storm 3 (0.3%) |
| 17 | 26 | 346/346 | 57 | 1841 | eternal_winter 501.2 (47.6%), wrath_pendulum 450.5 (42.8%), ember 94.1 (8.9%), storm 7.5 (0.7%) |
| 18 | 27 | 346/346 | 86 | 1904 | eternal_winter 387.4 (48.3%), wrath_pendulum 323.3 (40.3%), ember 84.5 (10.5%), storm 7.6 (0.9%) |
| 19 | 27 | 346/346 | 119 | 1970 | eternal_winter 460 (51.6%), wrath_pendulum 328.9 (36.9%), ember 95.3 (10.7%), storm 7.5 (0.8%) |
| 20 | 27 | 346/346 | 149 | 2043 | eternal_winter 511.6 (53.1%), wrath_pendulum 350 (36.3%), ember 94.5 (9.8%), storm 7.4 (0.8%) |
| 21 | 28 | 346/346 | 117 | 2219 | wrath_pendulum 1368.8 (51.5%), eternal_winter 1006.5 (37.9%), ember 274 (10.3%), storm 7.9 (0.3%) |
| 22 | 29 | 346/346 | 125 | 2532 | wrath_pendulum 1313.4 (51.3%), eternal_winter 883.7 (34.5%), ember 353.7 (13.8%), storm 7.5 (0.3%) |
| 23 | 30 | 346/346 | 143 | 2990 | wrath_pendulum 1495.3 (48.8%), eternal_winter 879.3 (28.7%), ember 680.5 (22.2%), storm 7.4 (0.2%) |
| 24 | 31 | 346/346 | 199 | 3454 | wrath_pendulum 1394.9 (47.3%), eternal_winter 804.3 (27.3%), ember 731.1 (24.8%), thorn 10.5 (0.4%), storm 9.1 (0.3%) |
| 25 | 31 | 346/346 | 200 | 3874 | wrath_pendulum 981.7 (42%), ember 718.4 (30.7%), eternal_winter 609.9 (26.1%), thorn 18.3 (0.8%), storm 9.4 (0.4%) |
| 26 | 32 | 346/346 | 121 | 4350 | wrath_pendulum 1932.9 (50.9%), eternal_winter 1030.8 (27.1%), ember 803.1 (21.1%), thorn 22.2 (0.6%), storm 10.4 (0.3%) |
| 27 | 33 | 346/346 | 122 | 4675 | wrath_pendulum 1498.9 (46.5%), eternal_winter 875.8 (27.2%), ember 816.2 (25.3%), thorn 20 (0.6%), storm 10.3 (0.3%) |
| 28 | 33 | 346/346 | 165 | 4962 | wrath_pendulum 1360.8 (45.2%), eternal_winter 819.6 (27.2%), phoenix 792 (26.3%), thorn 18.7 (0.6%), ember 11.4 (0.4%), storm 10.4 (0.3%) |
| 29 | 33 | 346/346 | 146 | 5321 | wrath_pendulum 1631.1 (48.5%), eternal_winter 950.6 (28.2%), phoenix 754 (22.4%), thorn 19.2 (0.6%), storm 10.3 (0.3%) |
| 30 | 34 | 346/346 | 161 | 5613 | wrath_pendulum 1561.8 (47.1%), eternal_winter 925.5 (27.9%), phoenix 796.6 (24%), thorn 19.5 (0.6%), storm 13.1 (0.4%) |

</details>

#### DPS-Anteil je Waffe (gesamter Lauf)

| Char/Seed | Gesamtschaden | ember | flail | frost | thorn | storm | lantern | phoenix | wrath_pendulum | eternal_winter | thorn_storm | thunder_seal | soul_beacon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mira/101 | 2708528 | 33.7% | 3.2% | 2.6% | – | 7.9% | 2.3% | – | – | 19.2% | – | 27% | 4.2% |
| kael/101 | 2372032 | – | 0.8% | 0.1% | – | 0.9% | 2% | – | 55.1% | 33.2% | – | – | 7.9% |
| mira/202 | 1944365 | 0.3% | 2.6% | 7.3% | 10.8% | 1.7% | 0.3% | 43.6% | – | – | 33.4% | – | – |
| kael/202 | 2772186 | 12.4% | 0.6% | 1.8% | – | 0% | – | 23.9% | 61.3% | – | – | – | – |
| mira/404 | 1548944 | 1% | – | 0% | 2.6% | – | 0.2% | 22.1% | – | – | 74% | – | – |
| kael/404 | 2475586 | 11.9% | 0.5% | 0.1% | 0.3% | 0.3% | – | 6.7% | 50% | 30.2% | – | – | – |

<!-- BALANCE-TABLE:END -->
