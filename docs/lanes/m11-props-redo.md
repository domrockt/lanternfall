# Lane m11-props-redo — Nachlieferung der beiden FAIL-Props (moor-findling v3, ruinen-obelisk)

Owner: env-artist (Theo); Prompt-Regeln mit asset-smith (Nora). Kontrolleur: art-director.
Board: #16595 K1 moor-findling v3 · #16596 K2 obelisk-Bedarf + Ersatzobjekt · #16597 K3 Doku + Abnahme.
Ausgangslage: Lane m11-props-recipes endete 4/7 Rezepte PASS (docs/lanes/m11-props-recipes.md, "Finale Abnahme");
moor-findling (2/5: Kugelform, blasse Steinfarbe) und ruinen-obelisk (2/5: ~30–40° Kippung + dunkle Bodenebene,
beides im GLB-Export) sollen nachgeliefert werden, damit Moor 12/12 und Ruinen 12/12 nutzbare Objekte haben
(Dom 21:50Z: je Biom mind. 12 Objekte). Regeln: nur `kind: "prop"`, px 512, finish 1500, ein submit je Objekt
und Runde, Ergebnisse bleiben Vorschau in `~/games/.assetforge/done/`, nichts ins Repo kopieren.

## K1 moor-findling v3

- Rezept neu geschrieben (assets/recipes/props/moor-findling.json) mit den art-director-Formulierungen:
  unregelmäßiger kantiger Findling ("glacial erratic, irregular and angular, clearly not a sphere and not a
  ball"), chunky facets + deep crevices, **flattened top surface**, Moos **nur an schattierten Seiten/Kerben**
  ("none on the flattened top"), Steinfarbe **bright saturated warm grey-brown, light ochre and tan tones**,
  "three distinct shading tones, no speckles" (Prompt-Regel 1 der Lane-Doku m11-props-recipes).
- Kein drittes Rendern des alten Rezeptworts — das alte Wording ("large round boulder") wurde ersetzt.

## K2 ruinen-obelisk + Ersatzobjekt

- (a) Bedarfsmeldung: Kippung + dunkle Bodenebene sitzen im GLB-Export (belegt 23e9 und c3b4, Rezept-Korrektur
  v2 wirkte nicht: "unverändert") → Eintrag in `~/games/.dispatch/requests.md` (Vera/Infra: Mesh-Ausrichtung
  geradeziehen, Ground-Plane aus dem Export entfernen; Escalation ops/escalations.md 2026-11-28T23:5xZ Argus).
  Rezept ruinen-obelisk.json bleibt unverändert stehen (rezeptseitig nicht korrigierbar, nicht Teil des Claims
  dieser Lane, Fix kommt als Export-Fix).
- (b) Ersatzobjekt Kategorie Ruinen (§7.2): **ruinen-mauer-fragment** (Ruinenmauer-Fragment, geborstene Mauer
  mit ausgebrochener Ecke), `kind: "prop"`, px 512, finish 1500 → assets/recipes/props/ruinen-mauer-fragment.json.
- Bedarfsmeldung belegt in `~/games/.dispatch/requests.md` (Zeile `[m11-props-redo]`), Ersatzobjekt läuft parallel.

## Ergebnisse

| Objekt | Job-ID | .glb | Kontaktbogen | Dreiecke (≤ 1500) | art-director Note |
|--------|--------|------|--------------|-------------------|-------------------|
| moor-findling v3 | 7b80 (20261129-020209-moor-findling-7b80) | `~/games/.assetforge/done/20261129-020209-moor-findling-7b80/moor-findling.glb` | `…/moor-findling_contact.png` | 1500 ✓ (`~/games/.evidence/m11-props-redo/k3-tris.json`) | läuft |
| ruinen-mauer-fragment | 5d3f (20261129-020209-ruinen-mauer-fragment-5d3f) | `~/games/.assetforge/done/20261129-020209-ruinen-mauer-fragment-5d3f/ruinen-mauer-fragment.glb` | `…/ruinen-mauer-fragment_contact.png` | 1481 ✓ (dito) | läuft |

Dreieck-Belege: `~/games/.evidence/m11-props-redo/` (außerhalb des Repos).
