# Lane m11-render3d-entry-spielerkampf

**Ziel (Dom):** Der 3D-Entry ("Lanternfall 3D", APK-Verknüpfung) startet mit dem
Guard-Bot der Bind-Quelle — 6 Evo-Grundwaffen auf L8 + Passiv-Mods L5. Tier-0
stirbt mit einem Treffer, meist bevor es ins Bild kommt: „der Test-Charakter
tötet die Gegner zu schnell, er sieht kaum Gegner".

**Soll:** Der 3D-Entry startet mit einem **Spieler-Build** (Startwaffe des
sichtbaren Helden Kael auf L1, Level-ups über die bestehende Grant-Kette,
v1-HP-Skalierung inkl. Elite ×3). Der Guard-Bot bleibt **bitgleich**, aber nur
noch auf ausdrückliche Anforderung (`?combat=bot` / `{combat:true}` /
`{combat:"bot"}` / `enableBindCombat()` ohne Argument).

Nicht Ziel: Phaser-Balance, Helligkeit, Spieler-Input im 3D-Entry,
Touch-Pick im Level-up-Panel, Spieler-Schaden/Tod (existiert im 3D-Pfad nicht).

## Ursache (belegt, nicht neu diagnostiziert)

`src/render3d/main.ts` (Stand main 15397526 / Zeile 2027):

```ts
if (simBind && q.get("combat") !== "0") enableBindCombat();
```

Seit Commit `29295821` (Lane m11-render3d-weapon-vfx-live) ist der Bot damit
der **Default** des Entries; Ausstieg nur über `?combat=0`. Der Bot feuert
6 Evolutionswaffen (L8) mit Passiv-Mods auf L5 (`simSource.ts`
`buildWeapons`/`COMBAT_MODS`) gegen Gegner mit **ungeskalierter** Def-HP
(`spawnAt`: `hp: def.hp`) — rund 2400 Schaden/s gegen ~17 Schaden/s beim
normalen v1-Start (Kael, flail L1 19/1,10 s).

## K1 — VORHER-Messung (Probe, kein Spielcode)

`scripts/m11-entry-spielerkampf-probe.mjs` — headless **ohne WebGL**
(direkt `createSimBindSource`, Tick für Tick, Seeds 101/202/404, 0:00–2:00).
Beleg: `~/games/.evidence/m11-render3d-entry-spielerkampf/vorher.json`.

Messmethode:

- Zugriff auf `entities`/`px`/`py` per Cast (TS-privat, Muster
  `tests/render3d-simsource-elite.test.ts`).
- Recycling markiert: `removeAt` im Probe per Monkeypatch gewrappt — entfernte
  uids gelten als „recycelt" und zählen **nicht** als Kill.
- Kill = uid verschwindet ohne `removeAt`. `trefferBisTod` = Anzahl beobachteter
  Ticks mit hp-Abnahme **+ 1** (der tödliche Tick ist wegen der Kompaktierung in
  `stepCombat` 3a nicht beobachtbar). Nie beobachtete uids zählen nicht.
- Tier-0 = `ENEMY_LIST[defIndex].tier === 0`.
- `lebendeImBild` = lebende Gegner mit |x−px| ≤ 320 und |y−py| ≤ 180
  (`GAME_WIDTH/2`, `GAME_HEIGHT/2`), 1-s-Samples, Mittel 0:30–2:00.

### Vorher (3 Seeds gepoolt)

| Lauf | Waffen | trefferBisTod Tier-0 0:00–1:00 | 1:00–2:00 | TTK Median ab Spawn | lebendeImBild Ø (0:30–2:00) | bei 1:00 | bei 2:00 | Kills/min | Kills außerhalb Bild |
|---|---|---|---|---|---|---|---|---|---|
| **V** `{combat:true}` (heutiger Entry-Default = Bot) | 6 | **1,00** | **1,00** | **0,89 s** | **0,03** | 0 / 0 / 0 | 0 / 0 / 0 | 22,7 | 78,7 % |
| **0** combat aus (Referenz ohne Kills) | 0 | – | – | – | **19,65** | 19/15/17 | 31/27/38 | 0 | – |

Je Seed (V): trefferBisTod 1,00 / 1,00 / 1,00; TTK 0,883 / 0,900 / 0,883 s;
lebendeImBild 0,033 / 0,044 / 0,022; Kills 45 / 45 / 46 (alle Tier-0).

**Lesart:** Der Bot one-shottet jeden Tier-0-Gegner (1,00 Treffer — Tier-0-HP
8–34, flail-L1-Abgleich 1,31–1,46 wäre der Spielerwert). Ein Gegner lebt im
Schnitt 0,89 s ab Spawn, und weil der Spawnring 380 px weit ist, stirbt der
Großteil (78,7 %) **außerhalb** des Bildes. Auf dem Schirm stehen im Schnitt
**0,03** Gegner (bei 1:00 und 2:00 exakt 0) — das ist Doms Befund in Zahlen.

## K2 — Spielermodus in der Bind-Quelle

(wird hier nach Umsetzung eingetragen)

## K3 — Test-Pin

## K4 — Nachher + Abnahme

## K5 — Offene Punkte / Folgebedarf
