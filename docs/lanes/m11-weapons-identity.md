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
