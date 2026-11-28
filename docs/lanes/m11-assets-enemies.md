# Lane m11-assets-enemies — Gegner-Familien als HD-2D-Billboards (Plan v2 A2)

Stand: 2026-11-28. Worktree `/home/ai/games/lf-lanes/m11-assets-enemies`, Branch `m11-assets-enemies`.
Auftrag: Die 30 Gegner-Typen (GAME.md) in menschenähnliche Familien clustern und als HD-2D-Billboards
über die Asset-Schmiede produzieren (gleiche Rezept-/Rig-Pipeline wie m11-assets-figures, „Erste Lehren").

**Dom-OK-Status (kritisch):** `Lead/Fragen an Dom.md` Frage 1 (Vollumbau v2 starten?) — **Antwort ausstehend**
(Stand 22:00Z). Leitfaden §13: Kein Vollumbau vor M11-sight. Folge laut Briefing: **Doku-only-Abschluss** —
K1 (Cluster + Rezepte) + K4 (Rig-Grenze) + K5, **KEINE Masse-Produktion** (K2–K3 blockiert, Karte #15397 backlog).

Board: #15394 (K1 doing), #15395 (K4), #15396 (K5), #15397 (K2-K3 backlog, blockiert bis Dom-OK).

## K1 — Familien-Cluster (Karte #15394)

30 Gegner-Typen → **16 humanoid-fähige Typen in 4 Familien** + **14 Nicht-Humanoide** (Rig-Grenze, K4).
Pro Familie ein Archetyp-Rezept (`assets/recipes/enemies/<familie>.json`, A1-Muster); Typ-Identität entsteht
später per Palette/Prop-Varianten (wie v1 elite-tier-families).

### F1 „Moorsche Unruh" — `undead.json` (Archetyp: bogzombie)
Stochnend, lumpige Grabkleider, blasse Moor-Haut, hohle Augen.
| Typ | Name | Archetyp | Familien-Farbe/Identität |
|---|---|---|---|
| bogzombie | Moorleiche | chaser | Vertreter: olivbraun, Moosflecken |
| skeleton | Knochenwächter | chaser | Knochenweiß, keine Haut, Rippen-Bänder |
| ghoul | Ghul | charger | häutig-grau, stark vorgebeugt, krallenhände |
| wraith | Wiedergänger | phaser | transluzent hellblau, Umhang statt Beine (Walk bleibt) |
| banshee | Klageweib | phaser | Geist wie wraith, langsames fließendes Gewand, fahles Grün |

Zusammen mit banshee 5 Typen; beide phaser teilen den Geist-Look (transluzent, kein Bein-Schwung im Walk).

### F2 „Orden der Nacht" — `cult.json` (Archetyp: cultist)
Gewandte Ritualisten, Kapuze eng anliegend (kein Kegel — Mira-Lektion), Amber-Sigil als Stoffdetail.
| Typ | Name | Archetyp | Familien-Farbe/Identität |
|---|---|---|---|
| cultist | Kultist | summoner | Vertreter: violett-navy, Amber-Saum |
| witchling | Hexenlehrling | ranged | Rezept **ohne** „witch" (Prior-Falle): junger Akolyth, tiefgrün |
| lich | Kleiner Lich | ranged | entkalkt, Elfenbein + Goldsaum, Krone flach aufliegend |
| voidcaller | Leerenrufer | summoner | schwarzblau mit kaltem Cyan-Sigil |

### F3 „Panzerwächter" — `wardens.json` (Archetyp: knight)
Schwere Panzer/Chitin, breite Silhouette, tank/chaser.
| Typ | Name | Archetyp | Familien-Farbe/Identität |
|---|---|---|---|
| knight | Verfluchter Ritter | tank | Vertreter: dunkles Eisen, blauer Augspalt |
| scarecrow | Strohmann | tank | Stroh + Sackleinen statt Metall, Knopfaugen |
| golem | Torfgolem | tank | Torfplatten als „Rüstung", Moos-Nähte |
| gargoyle | Wasserspeier | orbiter | Stein-Grau, gefaltete Flügel am Rücken |

### F4 „Wildnis-Bestien" — `bestiary.json` (Archetyp: imp)
Klein, gedrungen, tropenfarben, krumme Läufe.
| Typ | Name | Archetyp | Familien-Farbe/Identität |
|---|---|---|---|
| imp | Glutimp | exploder | Vertreter: Glutorange, kleine Hörner + Faltflügel |
| harpy | Moorharpyie | orbiter | gefiederte Arme, braun-grün, größere Flügel |
| abom | Fleischkoloss | splitter | 2× Skalierung desselben Rigs, fleischrot, vernähte Nähte |

**Zuordnung: 16/16 humanoid-fähige Typen erfasst** (restliche 14 → K4). Zähl-Nachweis: F1=5, F2=4,
F3=4, F4=3 → 16; 30 − 16 = 14 Nicht-Humanoide (Tabelle K4, 14 Zeilen).

### Rezept-Lehren aus m11-assets-figures, angewendet
- chibi-Proportionen, großer Kopf, gedrungen, klare Silhouette, A-Pose, Hände offen — in allen 4 Rezepten.
- **Keine abgetrennten/hängenden Objekte** (Lantern-Lektion): Schild flach am Unterarm „as part of the armor",
  Sigil als Stickerei, Stab explizit verboten (`no staff, no separate or dangling objects`).
- **Kein „witch"** (Hexenhut-Prior): F2 heißt „hooded ritualist", Verbots-Klausel zur Kapuze geometrisch
  an den Anfang (r2-Lektion, Commit 42b27a62-Muster).
- Hell/satt + „three distinct shading tones, no speckles" (Kael-Beweis).
- `px: 512` statt 64 (Dom 21:45Z „512px Look", 128 Texel/m; r2-Lane hat px:512 bereits etabliert).
- Walk-Cycle: `move: "walk"`, 8 Richtungen × 8 Frames, `elev: 35` — identisch zu kael/mira.

## K4 — Rig-Grenze: Nicht-Humanoide (Karte #15395)

Die 14 Typen, die die Schmiede-Pipeline (Humanoid-Biped-Rig, 8-Richtungs-Walk) **nicht sauber trifft**:

| Typ | Klasse | Rig-Problem |
|---|---|---|
| bog_rat | Quadrupede | 4-Bein-Gang, kein Biped-Rig; Walk-Cycle kollabiert |
| wolf | Quadrupede | dito, dazu Sprint (charger) statt Walk |
| spider | Multi-Bein | 8 Beine, invertierte Kinematik, kein Rig-Pfad |
| centipede | Multi-Bein | Segmentkette, kein Skelett-Rig |
| toad | Hüpfer | Sprung- statt Gang-Zyklus, squat-Animation |
| crow | Flieger | Flug-Zyklus + Höhe, kein Boden-Walk |
| bat | Flieger | dito |
| reaper_bat | Flieger | dito (größer, Sense-Flügel) |
| slime | Blob | keine Gliedmaßen, Splitter-Tod braucht Blob-Morph |
| mudling | Blob | dito (Splitter) |
| wisp | Schweber | schwebendes Licht, kein Körper zum Riggen |
| horror | Schweber | schwebendes Auge, kein Biped |
| bomber | Pilz-Wesen | stummelbeinig, Explosion-Pose kein Walk |
| treant | Pflanze | Baum mit Wurzelgang, starres Rig unpassend |

**Rig-Weg-Optionen (Entscheid bei Lead/Dom):**
1. Prop-Rezepte ohne Rig + prozedurale Animation (Bounce/Hover/Morph) im Renderer — am nächsten an
   Leitfaden §7.2 (Props ohne Rig), kein Rig-Risiko.
2. Quadrupeden-/Vogel-Rigs in der Schmiede testen (1 Pilot je Klasse, wie figures-Lane) — Kosten: 2–3 Jobs.
3. Diese 15 Typen bleiben in v2 auf v1-Sprites (Billboard mit v1-Textur) — Mischpixeldichte-Risiko, nur Übergangslösung.

Bedarf ist in `~/games/.dispatch/requests.md` eingetragen (2026-11-28T22:57Z, m11-assets-enemies).

## K2–K3 — blockiert (Karte #15397 backlog)

Sheets (8 Richtungen × Walk je Familien-Vertreter) + done/<id>/-Belege + art-director-Note ≥ 4 je Familie:
**nicht gestartet** — Leitfaden §13 (kein Vollumbau vor Doms OK); `Lead/Fragen an Dom.md` Antwort ausstehend.
Sobald Dom-OK: Rezepte aus K1 submitten (1 Job je Familie = 4 Jobs, ~4–5 min/Job nach figures-Lane), dann
art-director-Abnahme gegen v1-Referenz (`~/games/.evidence/m9-art-enemies*`, dom-sight-Screens).

## K5 — Ergebnis / offene Punkte (Karte #15396)

- K1 fertig: 4 Familien-Rezepte committed, Zuordnung 16/16 humanoid (F1=5, F2=4, F3=4, F4=3) + 14 Rig-Grenze dokumentiert.
- K2–K3 blockiert bis Dom-OK (keine Produktion, kein Sheet-Submit — bewusst nicht verbraucht).
- K4 fertig: Befundliste + Rig-Weg-Bedarf gemeldet.
- Kontrolleur commit-gate: **PASS** (2026-11-28, Belege: Commits b34f891e/e46c9f30, Scope nur Claim-Dateien, 4/4 JSONs valide, keine Secrets).
- Offen: (1) Dom-Entscheid Vollumbau → dann #15397; (2) Rig-Weg-Entscheid für Nicht-Humanoide;
  (3) Schmiede-px-Skalierung modellabhängig (figures-Befund) — Texeldichte-Erzwingung bleibt Lead-Hebel.
