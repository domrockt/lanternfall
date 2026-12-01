# Lane m11-render3d-nahband-decals — Boden-Detail-Instanzen im Nahband

Doms Bodendetail-Wunsch (2026-11-29 17:05Z, Punkt 3): „Bodentextur deutlich
detaillierter: Risse, nasse Pfützen, Fußrinnen, Moos-Inseln mit Rand, Wurzeln,
Kiesel, Laub/Halme als Decals" — bearbeitet wird hier NUR der Anteil, der NICHT
in der Bodentextur liegt: die Detail-Instanz-Ebene (`DetailLayer` in
`src/render3d/details.ts`) im Nahband (Sichtfeld ≤ 20 m).

**Tabu (Briefing):** `terrain.ts`, `worldfield.ts`, `props.ts`, `propsGltf.ts`,
`water.ts`, `post.ts`, `lights.ts`, `billboards.ts`, `fx.ts`, `main.ts`,
`public/v2/**` — dieser Job arbeitet ausschließlich in `details.ts` und hängt
sich an den bestehenden Atlas (kein Rebake).

**Karten:** #32914 K0 Inventur · #32915 K1 Kachel-Prüfung · #32916 K2 Einbau ·
#32917 K3 Messung · #32918 K4 Sicht-Abnahme · #32919 K5 Doku.

**Werkzeug:** `scripts/m11-nahband-decals-probe.mjs` (vite-Middleware + echte
Module LightsRig + WorldField + DetailLayer, Kamera-Mathe 1:1 aus `main.ts`,
Festzeit-Frames). Renderer-String wird mitgeschrieben; Belege (JSON/PNG) liegen
außerhalb von git in `~/games/.evidence/m11-render3d-nahband-decals/`.

---

## K0 (#32914) — Inventur: alle Wunsch-Arten sind schon da (verify-first)

Probe `--label before`, 2026-12-01T16:23:55Z, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — **gültig**
(kein SwiftShader), 0 JS-Fehler, Determinismus `same: true`.

Beleg: `~/games/.evidence/m11-render3d-nahband-decals/nahband-decals-before.json`
+ `nahband-decals-before-{game,boden}-{640x360,1280x720}.png` + `…-boden-crop4x.png`.

`DetailLayer.countsByKind` (Welt, 96×96 m, Seed 1234) und
`countDetailsByKindNear` (Radius 20 m um den Spieler-Anker 64/64):

| Art (Wunsch) | Sprite | Welt | Nahband r=20 m | vorhanden? |
|---|---|---:|---:|---|
| Halme / Grasbüschel (`tuft`) | 0 | 3927 | 373 | ja |
| Kiesel (`pebble`) | 1 | 2412 | 228 | ja |
| Laub (`leaf`) | 2 | 1103 | 107 | ja |
| Schilf (`reed`) | 3 | 144 | 0\* | ja (nur Ufer) |
| Lehmklumpen (`clod`, nicht in der Wunschliste) | 5 | 1790 | 173 | ja |
| Pilzlicht (`mushlight`) | 6 | 204 | 18 | ja |
| Knochen (`bone`) | 7 | 1060 | 103 | ja |
| **Torfriss** (`crack`) | 8 | 1177 | **113** | **ja** |
| **nasse Pfütze** (`puddle`) | 9 | 487 | **52** | **ja** |
| **Fußspuren** (`tritte`) | 10 | 1145 | **111** | **ja** |
| **Wasser-Rinne/Lehmfahne** (`rinne`) | 11 | 617 | **63** | **ja** |
| **Moos-Insel mit Rand** (`moss_isle`) | 12 | 315 | **34** | **ja** |
| Moos-Fleck (`moss_fleck`, Rand-Füllung) | 13 | 1662 | **155** | **ja** |
| **freiliegende Wurzel** (`root`) | 14 | 856 | **85** | **ja** |
| Glühwürmchen (`glow`, additiv) | 4 | 15 | – | ja |
| Irrlicht (`wisp`, additiv) | 4 | 150 | – | ja |

\* `reed` liegt an Ufer-Wasserzellen; der Anker-Blickpunkt (64/64) hat keine
Wasserzelle im 20-m-Radius. Weltweit 144 Instanzen — Art vorhanden.

Gesamt 16 899 Instanzen. **Befund:** Die sieben Wunsch-Positionen (Kiesel,
Laub/Halme, Wurzel, Riss, nasse Pfütze, Fußrinnen [Spuren + Rinne], Moos-Insel
mit Rand) sind **alle** bereits als Instanzen vorhanden und im Nahband dicht
(≥ 20 Instanzen je Art im 40×40-m-Fenster; die sparsamste ist `moss_isle` mit
34). Ursache: die Lane `m11-world-boden-detail` K2/K3 hat die Decal-Rezepte
(Sprite 8–14) bereits in `assets/world/detail-set.ts` angelegt; `DetailLayer`
platziert die komplette `MOOR_DETAILS`-Liste.

Nur der Probe-Zähler war blind: `KIND_BY_SPRITE` kannte die Indizes 8–14 nicht
und zählte sie als `sprite8`…`sprite14`. Diese Lane ergänzt die Namen
(beobachtend, kein Renderpfad) und exportiert `countDetailsByKindNear` /
`detailInventory` als reine Inventur-Funktionen.

**Auftrag für K1/K2 damit:** keine fehlende Art → kein Einbau. Bereits
vorhandene Arten werden laut Briefing NICHT angefasst.
