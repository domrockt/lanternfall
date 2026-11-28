# Lane m11-data-freeze — v1-Datenbasis einfrieren

Ziel (Dom 20:40Z): Die v1-Datenbasis (30 Gegner, 6 Waffen, 6 Powerups, 6
Evolutionen, 6 Bosse, 2 Figuren + Skalierungs-/Wellen-/XP-Parameter) als
maschinenlesbare Referenz einfrieren, damit jeder M11-Umbau (Split, HD-2D,
M11-gate) content- und balance-gegenprüfbar ist. Die Lane verändert KEINE
Spieldaten: `src/data/**` wurde nur gelesen (git diff leer), die area-Liste
dient als Claim-Schutz.

## Was ist eingefroren

`docs/reference/v1-content-snapshot.json` (Schema `m11-data-freeze/v1`,
deterministisch: sortierte Keys, kein Zeitstempel, 2 Läufe byte-identisch):

| Tabelle | Inhalt |
|---|---|
| `enemies` | alle 30 Gegner mit Kernwerten (tier, hp, speed, damage, radius, xp, archetype, …) |
| `weapons` | 6 Basiswaffen inkl. aller 8 Level-Stufenwerte |
| `evolutionWeapons` | 6 evolvierte Waffen inkl. Level-Stufenwerte |
| `evolutions` | 6 Evolutionen (Basiswaffe + Powerup-Kombination) |
| `passives` | 6 Powerups mit Stufen-Multiplikatoren |
| `bosses` | 6 Bosse (atSecond, hp, speed, touchDamage, Mechanik-Text) |
| `characters` | Mira + Kael (Startwerte, mods) |
| `waves` | TIER_MIXES, MID_GAME_MIX, LATE_GAME_MIX, alle 30 Wellen (spawnRate, mix, special, elitePack, bossIndex), Balance-Konstanten (Spawn-Dämpfung 18–24, Late-Game ab 25, FINAL_BOSS_INDEX) |
| `xpScaling` | Gems, Gem-Farbrampe, XP-Konstanten, `xpToNext` Level 1–40, Skalierungs-Konstanten + HP/Damage/Speed-Kennlinien je Minute 0–30 |

Je Tabelle ein stabiler sha256-Hash (über kanonisches JSON, sortierte Keys).
Zählung: 30/6/6/6/6/2.

## Guard: Drift-Erkennung in künftigen M11-Gate-Jobs

```bash
node scripts/m11-data-freeze.mjs --check   # exit 0 = keine Drift, exit 1 = Drift
node scripts/m11-data-freeze.mjs           # Snapshot regenerieren (nur bei beabsichtigter Änderung)
```

`--check` vergleicht den Ist-Stand (per Vite-SSR geladen, Muster
`scripts/acceptance-count.mjs`) gegen den committeten Snapshot:

- Zählung gegen Soll 30/6/6/6/6/2 (Snapshot und Ist),
- Hash je Tabelle: Ist vs. Snapshot,
- Snapshot-Integrität: committete Hashes müssen zu committeten `tables` passen
  (Schutz vor Teil-Edits am Snapshot selbst).

Bei Drift exit 1 mit Diff-Ausgabe je Tabelle (Blatt-Pfade `alt -> neu`,
max. 40 Zeilen je Tabelle). **Empfehlung für M11-Gate-Jobs:** vor und nach
jeder Sim-/Render-Umbau-Karte `--check` laufen lassen; der Umbau muss
`--check ok` halten. Ist eine Inhaltsänderung beabsichtigt (neue Balance),
Snapshot regenerieren, die Diff der Hashes im Karten-Commit begründen und
beide Dateien zusammen committen.

## Grenzen des Freezes

Der Hash erkennt **Werte-Drift** (geänderte Zahlen, entfernte/hinzugefügte
Einträge), aber **nicht Drift in der Balancing-Interpretation**: Wenn eine
M11-Karte dieselben Zahlen über andere Formeln/Zeitpunkte wirken lässt
(z. B. Skalierungsfunktionen umgestellt, Spawn-Logik geändert, Effekte
anders angewendet), bleibt der Snapshot grün. Solche Karten brauchen eigene
Verhaltens-Tests und sim-gleiche Vergleiche (M11-split-Kriterium: gleicher
Seed = gleiche Statistik) — der Freeze ersetzt das nicht, sondern macht
nur den Content-Bestand gegenprüfbar.

## Belege

- Snapshot-Lauf: `ok:true`, Zählung 30/6/6/6/6/2, 60119 bytes
  (`~/tmp/m11-data-freeze/k1-run1.json`)
- Determinismus: 2 Läufe byte-identisch (`diff` leer)
- `node scripts/acceptance-count.mjs`: `ok:true`
- Guard positiv: `--check` rc=0 (9 Tabellen byteidentisch)
- Guard Negativprobe A (Snapshot-Tables manipuliert): rc=1, „Snapshot
  inkonsistent: hashes.enemies passt nicht zu tables.enemies"
- Guard Negativprobe B (echte Quell-Drift bog_rat hp 8→9, danach
  byte-identisch restauriert): rc=1 mit Diff `~ .bog_rat.hp: 8 -> 9`
- `npm run build` rc=0; `npm test` rc=0 (Stand nach K3, kein src-Code geändert)
- `git diff src/data/**` leer (nur lesend)

## Karten

- #14858 K1 Skript (Commit a7afdffe)
- #14859 K2 Snapshot + Abgleich (Commit e21b4bf7)
- #14860 K3 Guard `--check` + Doku (dieser Commit)
- #14861 K4 Lane-Doku + `.lane-done`

Reviewer-PASS (ses ddbe545c): Umfang/Disponent ok (0 Zeilen src/data), Determinismus live bestätigt (Regeneration byte-identisch), Guard-Logik + eigene Tamperprobe rc=1 bestätigt, 0 Secrets. Nits (kosmetisch, kein Blocker): (1) Fail-Zeile bei reiner Tampering-Erkennung nennt leere Drift-Liste "0 Tabelle(n)"; (2) fehlende Tabelle im Snapshot wird als Hash-Mismatch statt "fehlt" gemeldet — beide rc=1 korrekt.
