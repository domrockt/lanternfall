# Lane m11-assets-gegner-luecken-rezepte

Ziel (Dom 07:50Z, "Gegner dürfen nicht nach Platzhalter aussehen"): alle 30 Gegner-Typen als
Forge-Figuren (512 px, 8 Richtungen), keine v1-Sprites als Dauerlösung. Diese Lane macht die
Bestandsaufnahme über ALLE 30 Typen und schließt die größten Lücken mit Konzept-zuerst-Rezepten
+ Forge-Bake. Bindung in den Renderer (sprites.ts) ist NICHT Teil dieser Lane.

## K1 — Audit (#25690)

Skript: `scripts/m11-gegner-luecken-audit.mjs` — gleicht die 30 Typen aus `src/data/enemies.ts`
gegen `public/v2/enemies/*/sheet.json`, Rezept-Status (`assets/recipes/enemies/`) und Forge-done-Beleg
(`/home/ai/games/.assetforge/done/`) ab. Sichtbarkeits-Score = Summe der Wellen-Mix-Gewichte über
alle 30 Minuten (`TIER_MIXES` × Minuten im Tier) + 3× Late-Game-Mix (Minute 25–30, `LATE_GAME_MIX`).

**Ergebnis (2026-11-30, Beleg `~/games/.evidence/m11-assets-gegner-luecken-rezepte/audit.json`):**
30/30 Typen klassifiziert — 16 baked, 14 Lücken (keine Forge-Figur im Repo).

Priorisierte Lücken (Sichtbarkeit abwärts):

| Typ | Tier | Score | Chaos M25 | Status |
|---|---|---|---|---|
| bog_rat | 0 | 120 | nein | recipe-only (bog-rat-prop.json) |
| wisp | 0 | 90 | nein | recipe-only (wisp-prop.json) |
| bat | 1 | 75 | nein | recipe-only (bat-prop.json) |
| crow | 0 | 60 | nein | bake-ready (Forge 20261129-071541-crow-b030, nicht importiert) |
| spider | 2 | 60 | nein | recipe-only (spider-prop.json) |
| reaper_bat | 4 | 60 | **ja** | recipe-only (reaper-bat-prop.json) |
| slime | 1 | 50 | nein | bake-ready (Forge 20261130-085548-slime-ed76, nicht importiert) |
| horror | 4 | 50 | ja | recipe-only (horror-prop.json) |
| wolf | 2 | 40 | nein | recipe-only (wolf-prop.json) |
| bomber | 2 | 40 | nein | recipe-only (bomber-prop.json) |
| centipede | 4 | 35 | ja | recipe-only (centipede-prop.json) |
| mudling | 0 | 30 | nein | bake-ready (nur Konzept-Beleg 20261130-084422, kein Figuren-Bake) |
| toad | 0 | 30 | nein | recipe-only (toad-prop.json) |
| treant | 3 | 15 | nein | recipe-only (treant-prop.json) |

Baked (16): abom, banshee, bogzombie, cultist, gargoyle, ghoul, golem, harpy, imp, knight, lich,
scarecrow, skeleton, voidcaller, witchling, wraith.

Info (nicht Teil der 30): `moor-queen` — **in Arbeit, fremds-Claim** m11-assets-moorkoenig-prop-anim
(baked im Repo, AD PASS 4,25/5). Diese Lane fasst `assets/recipes/enemies/moor-queen.json` NICHT an.

Anmerkung: Die bestehenden Lücken-Rezepte sind großteils Prop-Parts-Rezepte aus dem
wolf-proc-pilot-Rollout (prozeduraler Weg). K2 dieser Lane folgt dem Forge-Standard
"Konzept zuerst" (Dom 2026-11-29) mit Figuren-Rezepten (px 512, dirs 8, frames 8).

## K2 — Konzept-zuerst-Rezepte (#25691)

(siehe Commits)

## K3 — Bake + Import (#25692)

- **crow importiert** aus dem bereits abgenommenen Bake 20261129-071541-crow-b030
  (AD 4/5 PASS, m11-assets-enemies-forge-rest K3): `public/v2/enemies/crow/` (atlas.png 384²,
  sheet.json cellPx 96). Ableitung in der REBIND-Konvention (Temp-Skript, siehe unten) —
  QA-Hinweis: das Hartgate-Automatik-Urteil des nachlauf-Skripts verlangt `profile_eye_ok==true`;
  der crow-Job predates die QA-Automatik (`profile_eye_ok=null`). Vision-Check ersetzt:
  `crow_profile_heads.png` zeigt das helle Auge in allen 8 Profilen (Belege
  `~/tmp/m11-assets-gegner-luecken-rezepte/crow-heads-{l,r}.png`). Das fremde Skript
  `scripts/m11-humanoid16-nachlauf-bake.py` wurde NICHT angefasst (Disponent-Claim).
- **5 Figuren-Bakes eingereicht** (Konzept-zuerst, Anlauf 1 je Typ):
  bog-rat-ad95, wisp-ee4a, bat-d9e5, spider-c624, reaper-bat-649f (20261130-131325, sequentiell).
  Import via `scripts/m11-humanoid16-nachlauf-bake.py --types ...` sobald done.
- **Anlauf 1 bat-d9e5: FAIL `NOT_ANIMATED`** — Forge-Preset-Moves sind humanoid-limitiert
  ("four-legged and other creatures can be rigged, not animated"). Bekannte Grenze
  (Wissen/Asset-Schmiede.md, wolf 29.11.); neu: trifft auch aufrecht stehende Chibi-Fledermaus
  mit gespreizten Flügeln zu. Erfolgs-Muster aus dem Beleg: Blob (slime) und aufrecht-vogelige
  Silhouette mit arm-artigen Flügeln (crow). Anlauf 2 je FAIL-Typ mit aufrecht-bipeder Wortwahl
  (Bremse: max 2 Anläufe), danach dokumentiert offen.
- Audit-Fix: `forgeHit` matcht jetzt exakt (kein `konzept`-Match, kein Teilwort `bat`⊂`reaper-bat`).
- Probe-Sichtbarkeit: crow-Atlas visuell geprüft (4 Richtungsreihen × 4 Frames, Auge/Füße/Schwanz
  lesbar, kein Zellüberlauf; Beleg `~/tmp/m11-assets-gegner-luecken-rezepte/crow-atlas-check.png`).
- GLB/Atlas-Hygiene: Figuren liefern keinen GLB ins Spiel (Billboard-Pfad nutzt atlas.png +
  sheet.json); Raw-Albedos bleiben als Figuren-Deliverable in `public/v2/figures/` (vorgänger-Lane).

## K4 — Abnahme (#25693)

(siehe Commits)
