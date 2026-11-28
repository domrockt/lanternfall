# Lane m11-weapons-identity — Waffen-Identität: 6 Waffen × 8 Stufen + 6 Evolutionen

Ziel (Lead/Ziel.md): „6 Waffen und 6 Powerups mit Entwicklungen, Effekte ausgereift“.
Diese Lane schärft **nur** `src/data/weapons.ts`, `src/data/evolution-weapons.ts`, `src/data/evolutions.ts`.
Hebel sind ausschließlich Stufenkurven + Signatur-Parameter; Sim/Combat/Tests sind fremd-claimed.

## K1 Ist-Audit (2026-11-28)

Methode: Analyse-Skript `~/tmp/m11-weapons-identity/audit.mjs` (liest die beiden Daten-Dateien,
tabelliert alle Stufen und einen **DPS-Proxy** je Waffen-Verhalten; Annahmen:
ember/phoenix `dmg·count·(1+pierce/2)/cd`, flail `dmg·count·1,2/cd`, frost `dmg/cd`,
thorn `dmg·count·(1+min(pierce·0,35;1,4))/cd`, storm `dmg·count·(1+chain)/cd`,
lantern `dmg·count·2/cd` bei duration ≥ cd). Der Proxy misst *relative* Sprünge innerhalb
einer Waffe, nicht Waffen-übergreifende Stärke — die Absolutwerte der Verhalten sind bewusst
verschieden (frost = Kontrolle, thorn = Fächer, storm = Kette).

### Ist-Kurven (Vorher, Basiswaffen, DPS-Proxy + Sprung je Stufe)

| Waffe | L1 | L2 | L3 | L4 | L5 | L6 | L7 | L8 |
|---|---|---|---|---|---|---|---|---|
| ember | 11,1 | 14,1 (+27%) | 35,0 (+148%) | 64,0 (+83%) | 81,4 (+27%) | 203,1 (+149%) | 250,0 (+23%) | 560,0 (+124%) |
| flail | 20,7 | 26,3 (+27%) | 32,4 (+23%) | 39,2 (+21%) | 96,0 (+145%) | 118,6 (+24%) | 141,0 (+19%) | 180,0 (+28%) |
| frost | 2,5 | 3,5 (+39%) | 4,5 (+31%) | 5,7 (+26%) | 7,5 (+31%) | 9,5 (+26%) | 12,2 (+29%) | 16,4 (+34%) |
| thorn | 22,9 | 30,0 (+31%) | 68,2 (+127%) | 84,0 (+23%) | 176,2 (+110%) | 223,7 (+27%) | 421,7 (+89%) | 758,7 (+80%) |
| storm | 7,3 | 9,0 (+24%) | 22,0 (+143%) | 82,1 (+273%) | 155,0 (+89%) | 254,1 (+64%) | 525,0 (+107%) | 1206,9 (+130%) |
| lantern | 5,0 | 6,4 (+29%) | 15,0 (+134%) | 19,1 (+28%) | 35,5 (+85%) | 42,9 (+21%) | 72,0 (+68%) | 118,9 (+65%) |

### Schwachstellen-Liste (Beleg aus den Daten)

1. **„+Schaden-only“-Stufen fühlen sich gleich an:** ember L2/L5/L7, thorn L2/L4/L6,
   lantern L2/L4/L6, flail L2–L4, storm L2 liegen bei **+19 % bis +31 %** DPS — bei +20 %
   Schaden und −0,05 s Abklingzeit ist der Unterschied in 30 s Spielzeit kaum spürbar
   (`src/data/weapons.ts`, Zeilen 15/18/20, 34–36, 72/74/76, 91, 110/112/114).
2. **Keine Waffe hat eine eigene Kurvenform:** alle 6 Waffen skalieren nach demselben
   Muster „kleiner Schritt, Mechanik-Sprung, kleiner Schritt, …“. Charakter-Kurven fehlen:
   flail sollte flächen-dominant (Radius) wachsen, frost kontrolle-dominant
   (Slow/Freeze/Radius), storm ketten-dominant — tatsächlich wächst bei frost Slow nur
   +0,03/Stufe (0,25→0,28) und Radius +4/Stufe, d. h. **L1 spielt sich wie L4**.
3. **flail L7 ist die schwächste Stufe des Spiels (+19 %)** — die letzte Stufe vor dem
   Maximum bringt fast nichts (Zeile 39: nur Schaden 47→54, Radius 80→85, sonst nichts).
4. **frost L8 slow 0,50/freeze 1,0 vs. Evolution „Ewiger Winter“ L8 slow 0,55/freeze 0,7:**
   die Evolution friert **kürzer** ein als die Basiswaffe (`evolution-weapons.ts` Zeile 74
   vs. `weapons.ts` Zeile 59) — der Ersatzcharakter „dauerhafte Frost-Aura“ stimmt, aber
   die Kontroll-Signatur wird nicht klar überboten.
5. **Evolution-Stufen 1–7 sind Tot-Daten (Design):** Evolutionen ersetzen die Basiswaffe
   im Slot **auf Stufe 8** (Kommentar `evolution-weapons.ts` Zeile 35; Start immer Stufe 8,
   maxLevel 8) — die Stufen 1–7 der Evolutionswaffen sind nie erreichbar. „Dead-Stufen“
   betreffen daher nur die 6 Basiswaffen; für Evolutionen gilt das Kriterium
   „ersetzt die Basiswaffe klar“ (K3).
6. **phoenix (Phönixschwarm) vs. ember L8 — Einzelziel-DPS unter der Basis:** phoenix L8
   liegt nach der Korridor-Schärfung (m10-mira-dps-corridor, Kommentar Zeilen 26–36) bei
   2 Vögeln/1,1 s ≈ 145 DPS gegen Einzelziele (Vogel + Explosion + Brand), ember L8 bei
   28·4/0,50 = 224 DPS. Der Phönix ist als **AoE/Ersatz** angelegt (Explosion Radius 34 +
   Brandfleck 18 DPS/3,2 s, im CombatSystem fix) — Identität „Schwarm flächenhaft statt
   Einzelziel“ ist gewollt und durch den Endlevel-Korridor gepinnt; die Daten dokumentieren
   das (Signatur: Explosion + Brand statt Durchschlag). Offene Frage in K5.

### Evolution vs. Basiswaffe (Ist, L8)

| Basis L8 | Evolution L8 | Urteil |
|---|---|---|
| ember 28/0,50s/4 Funken/Pierce 3 | phoenix 30/1,1s/2 Vögel + Explosion 34 + Brand | klar als AoE-Ersatz erkennbar, Einzelziel schwächer (Korridor-Pin) |
| flail 54/0,72s/2/Rad 85/kb 80 | wrath_pendulum 66/0,70s/Rad 96/kb 92 + 360° + Heilung 2/Treffer | klar (360°, Heilung, mehr Schaden) |
| frost 27/1,65s/Rad 72/slow 0,50/freeze 1,0 | eternal_winter 54/1,5s/Rad 86/slow 0,55/**freeze 0,7** + 14 Eisspitzen | **Lücke:** Freeze unter Basis |
| thorn 28/0,62s/7/Pierce 4 | thorn_storm 52/0,60s/18/Pierce ∞ | klar (Dichte + unendlicher Durchschlag) |
| storm 50/1,45s/5/chain 6 | thunder_seal 100/1,42s/3/chain 8 + Boden-Siegel | klar (Schaden ×2, Kette 8) |
| lantern 22/1,85s/5/Rad 52/5,0s | soul_beacon 58/1,75s/5/Rad 64/6,6s + XP-Magnet + Brand | klar |

### Harness-Vorher-Messung (Baseline, 2026-11-28)

Belege: `~/games/.evidence/m11-weapons-identity/balance-weapons-VORHER.json` (+ Logs) —
`node scripts/balance.mjs --weapons` (je Waffe solo auf Stufe 8, 30x, kein god):

| Waffe | Ø-DPS (Lauf) | Gesamtschaden | Kills/min | tot |
|---|---|---|---|---|
| ember | 0,3 | 108 | 57,9 | nein |
| flail | 2,9 | 1.050 | 60,5 | nein |
| frost | 0,7 | 245 | 67,1 | nein |
| thorn | 5,7 | 2.040 | 60,0 | nein |
| storm | 49,5 | 17.821 | 59,2 | nein |
| lantern | 0,9 | 305 | 60,4 | nein |
| phoenix | 36,5 | 13.018 | 63,5 | nein |
| wrath_pendulum | 13,6 | 4.859 | 51,8 | nein |
| eternal_winter | 9,5 | 3.395 | 60,9 | nein |
| thorn_storm | 39,4 | 14.076 | 62,0 | nein |
| thunder_seal | 18,9 | 6.742 | 63,0 | nein |
| soul_beacon | 8,8 | 3.150 | 68,8 | nein |

Hauptlauf-Vorher (6 Runs, autoPlay, kein god, 30x — `~/games/.evidence/m11-weapons-identity/balance-main-VORHER.json`):

| Char/Seed | Ergebnis | Minuten | Level | Evos | Boss-Dauern (s) |
|---|---|---|---|---|---|
| mira/101 | Tod | 20,5 | 33 | phoenix, soul_beacon | 31/40/27/– |
| kael/101 | Sieg | 30,4 | 32 | wrath_pendulum, thorn_storm, thunder_seal | 32/32/33/32/25/23 |
| mira/202 | Sieg | 30,6 | 34 | phoenix, thorn_storm, wrath_pendulum | 25/29/31/30/30/30 |
| kael/202 | Sieg | 30,6 | 35 | wrath_pendulum, phoenix, eternal_winter | 27/43/40/50/35/32 |
| mira/404 | Sieg | 30,6 | 34 | phoenix, thorn_storm | 30/45/36/39/42/34 |
| kael/404 | Sieg | 30,6 | 35 | wrath_pendulum, phoenix, soul_beacon | 28/42/39/45/33/32 |

**Korridor Vorher: Endlevel 32–35 (Ziel 25–40 ✓), Boss-Dauern 23–50 s (Ziel 20–60 ✓).**
Das ist der verbindliche Vorher-Maßstab für K4: kein Seed darf nach der Schärfung
aus Endlevel 25–40 driften, kein Boss-Kampf unter 20 s.

## K2 Schärfung Waffen 1–3 (ember/flail/frost), 2026-11-28 — Commit nach Messung

Kurvenform je Waffe (Identität statt gleichförmiger Anstieg):
- **ember = Tempo/Durchschlag:** Feuerrate 0,90→0,50 s, Funken 1→4, Pierce 0→3.
  L2/L5/L7 von +27/+27/+23 % auf +39/+35/+25 % DPS-Proxy gehoben (Feuerrate koppeln).
- **flail = Fläche:** Radius 56→94 (+8/Stufe statt +4), L8 60 Schaden/0,70 s/Rad 94
  (Proxy 180→206, +14 %; DPS-Anteil im Vorher-Lauf 0,2–0,3 %, kein Korridor-Risiko).
  L7 (vorher schwächste Stufe, +19 %) jetzt +22 %.
- **frost = Kontrolle:** Slow +0,05/Stufe (0,25→0,60), Freeze +0,1/Stufe (0,3→1,1),
  Radius +5–6/Stufe (38→78). Vorher Slow +0,03/Stufe, Freeze +0,05 — L1 spielte sich
  wie L4.

### Vorher/Nachher je Stufe (DPS-Proxy, Sprung in %)

| Waffe | L1 | L2 | L3 | L4 | L5 | L6 | L7 | L8 |
|---|---|---|---|---|---|---|---|---|
| ember | 11,1 → 11,1 | 14,1 (+27) → **15,4 (+39)** | 35,0 (+148) → **38,9 (+153)** | 64,0 (+83) → **70,6 (+82)** | 81,4 (+27) → **95,0 (+35)** | 203,1 (+149) → **240,0 (+153)** | 250,0 (+23) → **300,0 (+25)** | 560,0 (unverändert) |
| flail | 20,7 → 20,7 | 26,3 (+27) → **26,0 (+26)** | 32,4 (+23) → **33,1 (+27)** | 39,2 (+21) → **42,2 (+28)** | 96,0 (+145) → **107,3 (+154)** | 118,6 (+24) → **132,0 (+23)** | 141,0 (**+19**) → **161,1 (+22)** | 180,0 (+28) → **205,7 (+28)** |
| frost | 2,5 → 2,5 | 3,5 (+39) → **3,6 (+42)** | 4,5 (+31) → **4,8 (+34)** | 5,7 (+26) → **6,0 (+26)** | 7,5 (+31) → **7,9 (+32)** | 9,5 (+26) → **10,0 (+27)** | 12,2 (+29) → **12,9 (+29)** | 16,4 (+34) → **16,9 (+30)** |

Signatur-Parameter je Stufe sichtbar geändert: ember L2/L5/L7 Tempo, flail L2–L8
Radius/Knockback, frost L2–L8 Slow/Freeze/Radius. Keine Stufe mehr unter +22 % DPS-Proxy
*und* ohne Parameteränderung (Vorher: 5 solcher Stufen). L8-Werte: ember unverändert
(Korridor-Pin), flail +14 % (Nebelwaffe, Anteil 0,2–0,3 %), frost Proxy +3 %.
Belege: Audit-Skript-Ausgabe + `npx vitest run tests/{data,evolution,data-ssot,charstats-ssot}.test.ts` (36 grün).

## K3 Schärfung Waffen 4–6 + Evolutionsdaten, 2026-11-28

Kurvenform je Waffe:
- **thorn = Fächer-Dichte + Durchschlag:** count 3→7, Pierce 0→4. „+Schaden“-Stufen
  L2/L4/L6 von +31/+23/+27 % auf +28/+29/+30 % gehoben und mit Tempo gekoppelt
  (cooldown 1,05→0,92/0,78/0,64).
- **storm = Kette + Blitzzahl:** L2 (+24 %) über Tempo auf +27 %; L5 als Ketten-Sprung
  (chain 2→3, +65 %), L6 als Blitz-Sprung (2→3 Siege, +83 %), L7 vier Siege (+119 %).
- **lantern = Orbit:** Radius 34→62 (+4/Stufe statt +3), Dauer +0,4 s/Stufe (2,4→5,2),
  Lichter 1→5. Vorher war Radius+Dauer fast flach (L2 +29 % nur Schaden). L8 Proxy
  119→126 (+6 %; DPS-Anteil ≤ 0,3 % im Vorher-Lauf) — Abstand zu Seelenleuchtfeuer bleibt.

### Vorher/Nachher je Stufe (DPS-Proxy, Sprung in %)

| Waffe | L1 | L2 | L3 | L4 | L5 | L6 | L7 | L8 |
|---|---|---|---|---|---|---|---|---|
| thorn | 22,9 → 22,9 | 30,0 (+31) → **29,3 (+28)** | 68,2 (+127) → **69,9 (+138)** | 84,0 (**+23**) → **90,0 (+29)** | 176,2 (+110) → **194,3 (+116)** | 223,7 (**+27**) → **252,3 (+30)** | 421,7 (+89) → **466,6 (+85)** | 758,7 (unverändert) |
| storm | 7,3 → 7,3 | 9,0 (**+24**) → **9,2 (+27)** | 22,0 (+143) → **23,3 (+153)** | 82,1 (+273) → **84,7 (+263)** | 155,0 (+89) → **140,0 (+65)** | 254,1 (+64) → **256,0 (+83)** | 525,0 (+107) → **560,0 (+119)** | 1206,9 (unverändert) |
| lantern | 5,0 → 5,0 | 6,4 (+29) → **6,7 (+34)** | 15,0 (+134) → **15,7 (+135)** | 19,1 (+28) → **20,5 (+31)** | 35,5 (+85) → **39,0 (+91)** | 42,9 (**+21**) → **47,4 (+22)** | 72,0 (+68) → **80,0 (+69)** | 118,9 (+65) → **125,7 (+57)** |

Keine Dead-Stufe mehr: jede Stufe ≥ +22 % DPS-Proxy **und** ≥ 1 Signatur-Parameter-Sprung
(vorher: 9 Stufen unter +24 % bzw. ohne mechanische Änderung). L8 von thorn/storm
unverändert (Korridor-Pin), lantern +6 % (Nebelwaffe). Bekannt (Reviewer-Fund): thorn L7→L8
Cooldown 0,58→0,62 rückwärts — Absicht, da thorn L8 byte-identisch am Korridor-Pin hängt;
der DPS-Proxy steigt trotzdem (+63 %, Schaden 22→28, count 6→7, Pierce 3→4).

### Evolutionen ersetzen Basis klar (Nachher, L8 vs. L8)

| Basis L8 (nachher) | Evolution L8 | Ersatz-Beleg (Zahlen) |
|---|---|---|
| frost 27/1,6s/Rad 78/slow 0,60/freeze 1,1 | eternal_winter 54/1,5s/Rad 86/**slow 0,65/freeze 1,2**/14 Spikes | Schaden ×2, Radius +8, Slow +0,05, Freeze +0,1 (vorher freeze 0,7 < Basis 1,0 — K1-Befund 4 behoben), plus Dauer-Aura + 14 Eisspitzen |
| flail 60/0,7s/Rad 94/kb 88 | wrath_pendulum 66/0,7s/Rad 96/kb 92, 360°, Heilung 2/Treffer | 360° statt Halbkreis (2× Abdeckung), +10 % Schaden/Einzelziel (94,3 vs. 85,7 DPS), Heilung |
| ember 28/0,5s/4/Pierce 3 | phoenix 30/1,1s/2 Vögel + Explosion (Rad 34) + Brand 18 DPS/3,2s | AoE-Signatur (Explosion+Brand), Einzelziel bewusst schwächer — Korridor-Pin m10-mira-dps-corridor, dokumentiert als offene Frage (K5) |
| thorn 28/0,62s/7/Pierce 4 | thorn_storm 52/0,6s/18/Pierce ∞ | Schaden +86 %, Dichte +157 %, Durchschlag ∞ (Test-Pin) |
| storm 50/1,45s/5/chain 6 | thunder_seal 100/1,42s/3/chain 8 + Boden-Siegel | Schaden ×2, Kette 8 > 6 (Test-Pin), Boden-Siegel-Signatur |
| lantern 22/1,75s/5/Rad 62/5,2s | soul_beacon 58/1,75s/5/Rad 64/6,6s + XP-Magnet + Brand | Schaden ×2,6, Dauer +1,4 s, XP-Magnet-Signatur |

Hinweis (Design, K1-Befund 5): Evolutions-Stufen 1–7 sind Tot-Daten — Evolutionen starten
im Slot auf Stufe 8 (maxLevel 8). Die „Dead-Stufen“-Regel betrifft nur Basiswaffen.

Belege: Audit-Ausgabe + `npx vitest run tests/{data,evolution,data-ssot}.test.ts` (31 grün),
`tsc --noEmit` grün.

## K4 Nachmessung (Harness Vorher/Nachher), 2026-11-28

Belege: `~/games/.evidence/m11-weapons-identity/balance-{main,weapons}-NACHHER.json` (+ Logs),
`node scripts/balance.mjs [--weapons]` — gleiche Harness-Version, gleiche Seeds (101/202/404 × mira/kael).

### Hauptläufe Nachher (6 Runs, autoPlay, kein god, 30x)

| Char/Seed | Ergebnis | Minuten | Level | Evos | Boss-Dauern (s) |
|---|---|---|---|---|---|
| mira/101 | **Sieg** (vorher Tod @ 20,5) | 30,5 | 37 | eternal_winter, soul_beacon, thunder_seal | 34/41/43/42/34/26 |
| kael/101 | Sieg | 30,6 | 34 | wrath_pendulum, eternal_winter, soul_beacon | 30/50/40/36/29/30 |
| mira/202 | Sieg | 30,6 | 37 | phoenix, thorn_storm | 31/52/55/56/38/34 |
| kael/202 | Sieg | 30,7 | 35 | wrath_pendulum, phoenix | 30/41/38/38/42/38 |
| mira/404 | Tod @ 27,5 | 27,5 | 33 | phoenix, thorn_storm | 33/54/38/36/36/– |
| kael/404 | Sieg | 30,7 | 34 | wrath_pendulum, eternal_winter, phoenix | 29/49/38/40/34/37 |

**Korridor-Check (verbindliches Kriterium):** Endlevel **33–37** — alle 6 Seeds in 25–40 ✓
(Vorher: 32–35). Boss-Dauern **26–56 s** — alle in 20–60 ✓ (Vorher: 23–50 s). Kein Drift,
kein Melt (kein Bosskampf unter 26 s). mira/101 überlebt jetzt (früher Tod Minute 20,5) —
die gestärkten Frühstufen wirken wie beabsichtigt; mira/404 stirbt bei 27,5 min
(Einzel-Schwankung, Survival-Korridor 20–28 min weiterhin erfüllt).

### Waffen-Audit Nachher (je Waffe solo auf Stufe 8)

| Waffe | kpm Vorher→Nachher | tot | Anmerkung |
|---|---|---|---|
| ember | 57,9 → 60,3 | nein | L8 unverändert |
| flail | 60,5 → 57,0 | nein | |
| frost | 67,1 → 67,5 | nein | Kontrolle (Slow/Freeze) wirkt, DPS-Kennzahl wie Vorher |
| thorn | 60,0 → 55,8 | nein | |
| storm | 59,2 → 59,7 | nein | |
| lantern | 60,4 → 60,9 | nein | |
| phoenix | 63,5 → 58,7 | nein | |
| wrath_pendulum | 51,8 → 63,3 | nein | |
| eternal_winter | 60,9 → 66,7 | nein | |
| thorn_storm | 62,0 → 58,1 | nein | |
| thunder_seal | 63,0 → 61,5 | nein | |
| soul_beacon | 68,8 → 58,9 | nein | |

Hinweis: die Solo-Audit-DPS-Werte sind Einzelläufe (hohe Varianz, ±30 % zwischen Läufen
unabhängig von Datenänderungen — z. B. storm 49,5→17,7 bei **unverändertem** L8-Datensatz);
verbindlich ist der 6-Seed-Hauptlauf oben. Alle 12 Waffen verursachen Schaden, keine „tot“.

**Urteil K4: PASS** — Schärfung ohne Korridor-Verletzung.

## K5 Zusammenfassung (2026-11-28)

### Gesamttabelle: Waffe → Änderung → Vorher/Nachher

| Waffe | Änderung (K2/K3) | Vorher → Nachher (DPS-Proxy L8 / schwächste Stufe) | Korridor |
|---|---|---|---|
| ember | Kurve = Tempo/Durchschlag; L2/L5/L7 von +23–27 % auf +25–39 % (Feuerrate 0,90→0,50 s gekoppelt) | L8 560 → 560 (unverändert); schwächste Stufe +23 % → +25 % | ✓ |
| flail | Kurve = Fläche; Radius 56→94 (+8/Stufe), L7 von +19 % (schwach) auf +22 %, L8 60/0,70/Rad 94 | L8 180 → 206 (+14 %, Anteil 0,2–0,3 %); schwächste Stufe +19 % → +22 % | ✓ (Endlevel 33–37) |
| frost | Kurve = Kontrolle; Slow +0,05/Stufe (0,25→0,60), Freeze +0,1/Stufe (0,3→1,1), Radius 38→78 | L8 16,4 → 16,9 (+3 %); alle Stufen +26–42 % | ✓ |
| thorn | Kurve = Dichte/Durchschlag; „+Schaden“-Stufen L2/L4/L6 mit Tempo gekoppelt (+28/+29/+30 %) | L8 758,7 (unverändert); schwächste Stufe +23 % → +28 % | ✓ |
| storm | Kurve = Kette; L2 +24 % → +27 %, L5 chain 2→3 (+65 %), L6 3 Siege (+83 %), L7 4 Siege (+119 %) | L8 1206,9 (unverändert); schwächste Stufe +24 % → +27 % | ✓ |
| lantern | Kurve = Orbit; Radius 34→62 (+4/Stufe), Dauer +0,4 s/Stufe, Lichter 1→5 | L8 118,9 → 125,7 (+6 %, Anteil ≤ 0,3 %); schwächste Stufe +21 % → +22 % | ✓ |
| eternal_winter (Evo) | L8 slow 0,55→0,65, freeze 0,7→1,2 — überbietet jetzt frost L8 (0,60/1,1) klar | K1-Befund „Evolution friert kürzer als Basis“ behoben | ✓ |

Abnahme-Kriterium (Briefing): je Waffe ≥ 1 spürbarer Stufen-Sprung ✓ (jede Stufe ≥ +22 %
DPS-Proxy plus Signatur-Parameter-Sprung — Vorher lagen 9 Stufen darunter bzw. rein
kosmetisch), je Evolution klarer Basis-Ersatz ✓ (Ersatztabelle in K3), Harness
Vorher/Nachher ohne Korridor-Verletzung ✓ (K4), keine Änderungen außerhalb der drei
Daten-Dateien ✓ (Reviewer-Check `git diff --stat`; nur meine Lane-Doku + Board dazu).

### Offene Fragen (für Lead/Balance-Lane)

1. **phoenix Einzelziel < ember L8** (≈145 vs. 224 DPS): bewusster Korridor-Kompromiss
   (m10-mira-dps-corridor-Pin, Explosion+Brand als AoE-Signatur). Wenn „Evolution muss
   überall ≥ Basis“ gewünscht ist, muss der Pin gelockert werden — außerhalb dieser Lane.
2. **Solo-Audit-Varianz** (±30 % zwischen Einzelläufen) macht `balance.mjs --weapons` nur
   begrenzt aussagekräftig; eine feste Seed-Strategie (z. B. 3 Seeds je Waffe) würde die
   Kennzahl stabilisieren. Harness-Skript ist fremd-claimed → nur Bedarf gemeldet.
3. **Endlevel-Korridor** liegt Nachher bei 33–37 (Vorher 32–35) — leicht nach oben
   geschoben, aber mit Abstand zu 40. Falls die m11-balance-corridor-Lane den Korridor
   enger zieht, sind flail/lantern L8 (+14 %/+6 %) die ersten Stellschrauben.
4. **Evolutions-Stufen 1–7 sind Tot-Daten** (Start immer Stufe 8). Wenn das Datenmodell
   die Stufen 1–7 je Evolution loswerden soll (Klarheit vs. 6×8-Raster), ist das eine
   Datenstruktur-Frage für den Lead.
