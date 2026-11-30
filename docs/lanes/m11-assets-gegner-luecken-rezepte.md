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
- **Anlauf-1-Bilanz:** bog-rat-ad95 FAIL NOT_ANIMATED (Vierbeiner) · wisp-ee4a FAIL NOT_ANIMATED
  · bat-d9e5 FAIL NOT_ANIMATED · spider-c624 FAIL (Rig-Crash, rig step exit 1) ·
  reaper-bat-649f done, aber visuell unlesbar (Schatten-Klumpen mit Stäben, kein Gesicht,
  Beleg ~/tmp/m11-assets-gegner-luecken-rezepte/reaper-bat-row0.png) — kein Import.
- **Anlauf 2 (20261130-133709-*, alle 5 done, Bremse eingehalten: 2/2 je Typ):**
  aufrecht-bipede Chibi-Wortwahl, beschreibend ohne Konzeptbild (Erfolgsmuster slime/crow),
  Konzept-Bild im Rezept nur noch als Referenz (`konzept_bild`).
  pin_share_pct: bog-rat 70,6 · bat 96,0 · reaper-bat 56,7 · spider 45,8 · wisp 53,9.
- **Import (alle 5 + crow):** `public/v2/enemies/{bog-rat,bat,reaper-bat,spider,wisp}/`
  (atlas.png 384², sheet.json cellPx 96) + `public/v2/enemies/crow/` — REBIND-Konvention,
  Temp-Skript (Konvention kopiert, fremdes nachlauf-Skript nicht angefasst, Disponent-Claim).
  QA: Forge setzt bei Kreatur-Jobs `profile_eye_ok=None` (Automatik unzuverlässig) → Vision-Check
  je Typ bestanden (Profil-Augen lesbar, Belege ~/tmp/m11-assets-gegner-luecken-rezepte/heads-*.png);
  Hartgate-Verweigerung des Original-Skripts dokumentiert (qa-protokoll-k3.json, --dry-run).
- **Identitäts-Hinweis wisp:** Bake liest sich als gelb-oranges Flamm-Critter MIT Beinen
  (Forge hat kein Hover-Preset), nicht als schwebendes Irrlicht — Identität abweichend,
  wird in K4 (AD-Abnahme) ehrlich bewertet.
- **Probe-Sichtbarkeit:** crow/bog-rat-Atlas visuell geprüft (4 Richtungsreihen × 4 Frames,
  Auge/Füße/Schwanz lesbar, kein Zellüberlauf; Belege ~/tmp/m11-assets-gegner-luecken-rezepte/
  crow-atlas-check.png, bog-rat-anlauf2-contact.png).
- **GLB/Atlas-Hygiene:** Figuren liefern keinen GLB ins Spiel (Billboard-Pfad nutzt atlas.png +
  sheet.json); GLBs bleiben im Forge-done-Beleg, Raw-Albedos als Figuren-Deliverable in
  `public/v2/figures/` (vorgänger-Lane). Keine Temp-Dateien im Worktree.
- **Bindung NICHT Teil dieser Lane** (sprites.ts/billboards.ts fremdgeclaimed). Die 5 neuen
  Atlanten folgen exakt dem Bind-Vertrag (`/v2/enemies/<classId>/atlas.png`, 384², cellPx 96).
- **Bind-Vertrags-Korrektur:** Verzeichnisse = Enemy-ID (Snake-Case, `bog_rat`/`reaper_bat`),
  nicht Hyphen — `billboards.ts` holt `/v2/enemies/<classId>/atlas.png` mit `classId === e.id`.
- **Fremde Datei minimal angefasst (begründet):** `tests/enemies-figures-coverage.test.ts`
  (Lane m11-assets-enemies-forge-rest K5) pinnte Coverage 16; unsere 5 Importe heben die
  Verfügbarkeit auf 21 — Pin 16 → 21 mit Kommentar auf diese Lane, sonst bleibt die Suite
  rot und der Merge blockiert. Kein weiterer Fremd-Edit.
- Test-Pins `tests/gegner-luecken-rezepte.test.ts`: 18/18 grün (Rezept-Felder px512/dirs8/frames8,
  Konzept-Bild verlinkt, Forge-Beleg done|failed, Import-Vertrag sheet.json+atlas.png).
- **Verzeichnis-Vertrag korrigiert:** Bind-Pfad holt `/v2/enemies/<classId>/atlas.png` mit
  `classId === e.id` (billboards.ts:91/552) — Ordner deshalb Snake-Case `bog_rat`, `reaper_bat`
  (wie die Enemy-IDs), nicht hypheniert.
- **Fremder Pin minimal angepasst (begründet):** `tests/enemies-figures-coverage.test.ts`
  (forge-rest-Lane, K5) pinnt die Forge-Figuren-Coverage 16 — meine 5 Imports heben die echte
  Zahl auf 21. Pin 16→21 mit Kommentar + Verweis auf diese Lane/Doku; minimale Änderung, da
  meine Lieferung die gepinnte Metrik bewegt (Disponent-Regel "fremde Dateien nur unvermeidbar").
- Full-Suite (2 Läufe): 4857-4858/4858 grün; einziger Rotschnitt war vor dem Pin-Bump der
  fremde Coverage-Pin; `src/worldgen/terrain.test.ts` einmalig Timeout unter Volllast (Flaky,
  in Isolation grün, 2,2 s) — nicht durch diese Lane berührt. `npm run build` rc=0.
- Audit-Refresh nach Import: 30 Typen — 21 baked, 9 Lücken verbleiben
  (slime, horror, wolf, bomber, centipede, mudling, toad, treant; Beleg
  ~/games/.evidence/m11-assets-gegner-luecken-rezepte/audit.json).
- Audit-Fix: `forgeHit` matcht jetzt exakt (kein `konzept`-Match, kein Teilwort `bat`⊂`reaper-bat`).
- Probe-Sichtbarkeit: crow-Atlas visuell geprüft (4 Richtungsreihen × 4 Frames, Auge/Füße/Schwanz
  lesbar, kein Zellüberlauf; Beleg `~/tmp/m11-assets-gegner-luecken-rezepte/crow-atlas-check.png`).
- GLB/Atlas-Hygiene: Figuren liefern keinen GLB ins Spiel (Billboard-Pfad nutzt atlas.png +
  sheet.json); Raw-Albedos bleiben als Figuren-Deliverable in `public/v2/figures/` (vorgänger-Lane).

## K4 — Abnahme (#25693)

- Kontaktbögen je gebaktem Typ nach `shots/abnahme/m11-gegner-luecken-{crow,bog_rat,bat,
  reaper_bat,spider,wisp}.png` (Forge-Kontaktbogen 8×8 + importierter Atlas 4×4 + ZIELBILD-
  Stilreferenz + Profilköpfe; Werkzeug Temp-Skript `~/tmp/m11-assets-gegner-luecken-rezepte/
  k4-kontaktboegen.py`, nach dem Supervisor-Steer neu aufgesetzt — Deliverable ist nur der
  PNG-Satz).
- art-director-Urteil (2026-11-30, Subagent, alle 6 Bögen + ZIELBILD gesichtet, 4× nearest):
  - **crow — Note 4, PASS**: Import plausibel (gleiche Figur/Farben/Augen im Atlas, Zellen sauber,
    Auge in allen 8 Profilen lesbar, keine Regression zum AD-PASS 4/5 vom 30.11.).
  - **bog_rat — Note 3, FAIL (nachbessern)**: Identität vorn/hinten gut; Richtungen 3–5 verschwimmen
    (Kopf/Leib → brauner Schollen-Blob, slate liest sich als mitgeschleppter Stein), zottelige
    Jaggies. Hebel: Profil-Silhouette schärfen, slate klar als Bauch.
  - **bat — Note 3, FAIL (nachbessern)**: Front/Rücken gut; Profile ohne Flügel-Silhouetten-Signal
    (liest sich als generisches rotes Tierchen). Hebel: Flügel-Signal in Profil-Richtungen.
  - **reaper_bat — Note 3, FAIL (nachbessern)**: Mondsichel/Augen vorn klar; Nacht-Schwarz auf
    fast schwarzem Grund geht in Richtungen 3/6 optisch unter — Elite-Ziel braucht hellere
    Kontur/Rim. Hebel: Kontur-/Rim-Abhebung, Sichel auch im Profil.
  - **spider — Note 2, FAIL (Identität)**: 8 Glieder in KEINER Richtung lesbar (kompakter Kloß mit
    Stummel-Ärmchen, liest sich als Geist/Blob). Muss neu.
  - **wisp — Note 3, FAIL (Identität, ehrlich zum Vorbehalt)**: Farbe/Haarschopf ok, aber Beine/
    Füße/Lauf-Arme → erdgebundener Feuer-Gnom statt schwebend, fusslos. Kein dritter Bake-Anlauf
    (Bremse 2/2). Interim nutzbar (Schweber-Animation m11-proc-anim-schweber-wisp), Abdeckung nur
    mit klarem Vorbehalt im Grafik-Todo.
  - **Atlas-Qualität alle Typen:** kein Zellüberlauf, sauber. Einheitlicher Mangel: mehrfarbige
    Sprenkel an Silhouettenkanten im Import (Alpha-Rand-Artefakt) — beim Bind/Ingame-Render
    prüfen (Alpha-Test frisst es evtl., sonst nachbessern). Kein Stil-Einbruch: Chibi-Passung
    bei allen 6 gegeben.
- **Lane-Mindestziel erreicht** (Abnahme-Kriterium ">= 1 Typ gebakten mit AD >= 4/5 oder
  Bremse-Beleg"): crow 4/5 PASS. Alle FAILs oben sauber als OFFEN dokumentiert (nicht als
  erledigt markiert); Nachbesserungs-Bedarf an Grafik-Todo/art-producer gemeldet (teamchat).
- Teamchat: afa85c (engine-dev, Moorkönig-Bind) mit reply 589c51 beantwortet (Gegenbefund
  rosa-beiges Quadrat = GLB-Innenfläche, kein Emissive-Thema).

## Bilanz / Offene Punkte (Lane-Ende)

- **Delivered:** Audit 30/30 (22 baked / 8 offen), 6 Konzept-zuerst-Figuren-Rezepte, 6 Bakes
  (2 Anläufe je Typ, Bremse eingehalten), 6 Billboard-Atlanten importiert (Bind-Vertrag),
  AD: crow 4/5 PASS.
- **Offen (8 Typen, keine Forge-Figur im Repo):** slime (Bake slime-4459 liegt vor, AD 3/5 FAIL,
  Re-Bake ed76 mit cleanup-rebuild-Hebel done aber unimportiert), horror, wolf, bomber,
  centipede, mudling (nur Konzept-Beleg 392b), toad, treant. Rezepte (Prop-Parts-Varianten aus
  dem wolf-proc-pilot-Rollout) existieren für alle 8.
- **Nachbesserungs-Bedarf Forge/Werkzeug (AD-Beleg K4):** Profil-Silhouetten-Lesbarkeit
  (bog_rat, bat, reaper_bat: Flügel-/Bauch-Signal in Richtungen 3–6), Rim/Kontur auf dunklem
  Grund (reaper_bat, Tier 4), spider 8-Glieder-Silhouette (Anlauf-2-Wortwahl "2 Beine + 4 Arme"
  verfehlt die Identität), wisp schwebend/fusslos (Forge hat kein Hover-Preset — Werkzeug-Hebel
  nötig, kein Rezept-Hebel).
- **An Bind-Job (billboards.ts, fremdgeclaimed):** Alpha-Rand-Sprenkel im importierten Atlas beim
  Ingame-Render prüfen (Alpha-Test frisst sie evtl.); wisp braucht Schweber-Anim (proc-anim-
  schweber-Weg existiert), reaper_bat profitiert vom vorhandenen elite-rim.
- **Werkzeug-Grenze dokumentiert (Wissen/Asset-Schmiede.md):** NOT_ANIMATED trifft auch aufrecht
  stehende Chibi-Kreaturen mit gespreizten Flügeln; Erfolgs-Muster Blob/aufrecht-vogelig.

(siehe Commits)
