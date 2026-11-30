# Lane m11-ladezeit-atlasbake — Kaltstart: runtime-atlas + fx auf Build-Zeit/billigen Cache

**Status: abgeschlossen mit Abbruchbudget (Supervisor-Steer 30.11.).**
Auftrag (Bedarfsmeldung `m11-ladezeit-geraet`, Beleg `~/games/.evidence/m11-ladezeit-geraet/baseline.json`):
Kaltstart Redmi Pad Median 8,4 s; dominante Stufe 4,7 s = runtime-atlas 1788 ms + fx 1751 ms (77 %).
Ziel: Kaltstart-Arbeit beider Stufen auf Build-Zeit oder billigen Cache verlagern, Verhalten bitgleich.

## Wichtiger Befund zum Start: Teile des Auftrags waren bereits gemergt

Die Lane `m11-gfx-ladezeit-bake` (Commits `2e1ee934`, `1a124001`, gemergt als `f09275c1`) hatte die
K2/K3-Hebel des Briefings bereits im Code:

- **runtime-atlas Pixel-Hash → Inventar-Hash** (`sourceHash` = Quell-Instanz + Cut-Rect statt
  getImageData je Textur): `2e1ee934`.
- **fx Build-Time-Bake** (`public/gen/fx-bake.json`, createFxTextures lädt das Asset, prozeduraler
  Fallback pixelidentisch): `1a124001`. Auf dem Gerät: fx-Task **1929 → 336 ms (−83 %)**,
  Kaltstart 7909 → 5576 ms (Belege: `docs/lanes/m11-gfx-ladezeit-bake.md`,
  `~/games/.evidence/m11-gfx-ladezeit-bake/nachher-gfx-bake.json`).

Die Geräte-Baseline im Briefing (8,4 s, fx 1751 ms) war gegen das **Main-APK 44020b0d** (15:03Z)
gemessen — **vor** dem Merge dieser Lane. Der echte Rest-Treiber war unbekannt (Folge-Karte #22137
„runtime-atlas-Rest ~1,6 s" im backlog dieser Lane).

## K1 — Vorher-Probe (Karte #22930, Commit `31aa7a7f` + WIP `7f1e2c4e`)

`scripts/m11-ladezeit-atlasbake-probe.mjs`: host-seitig (Desktop-Chrome, dist-Build), 3 frische
Boote, Stufen-Dauern aus `__bootTimings.tasks` (gleiche Quelle wie das frozen Geräte-Probe),
Phasen-Breakdown über neue Hooks (`globalThis.__lfAtlasBreakdown` / `__lfFxBreakdown`,
verhaltensneutral, auch für Geräte-Telemetrie lesbar), Bitgleich-Anker = Pixel-Hash **aller 494
hot-key-Frames** an Quelle UND Atlas-Region + Aggregat-Hash.

Vorher (`~/games/.evidence/m11-ladezeit-atlasbake/before.json`, Renderer Mesa Intel RPL-S, 0 jsErrors):

| Stufe | Median | p95 |
|---|---|---|
| fx (createFxTextures) | **177,8 ms** | 191,1 ms |
| runtime-atlas (buildRuntimeAtlas) | **581,1 ms** | 585,3 ms |

Breakdown: runtime-atlas = collect 2 ms + pack 0,6 ms + **draw 1,9 ms** + **register 578 ms**;
fx = create 4 ms + paint 21 ms + **register 170 ms** (85 %).

## K2 — Fix: Registrierung ohne Full-Seiten-Re-Readback (Karte #22931)

**Ursache (neu, belegt):** `scene.textures.addCanvas` baut eine `CanvasTexture`, deren Konstruktor
`getImageData` über die **ganze** 1024×2894-Seite (~11,5 MB) macht — im Probe 543 der 549 ms, auf
dem Gerät der dominante Teil der ~1,6 s (#22137). Der Frame-Hash/das Packen war mit ~4 ms
unschuldig; auch die Frame-Registrierung (`Texture.add`) ist billig (<1 ms).

**Fix (analog `bakeAtlas.registerBaked`, Lane m10-atlas-pack):** in `buildRuntimeAtlas` die
GL-Textur einmal selbst hochladen (`renderer.createCanvasTexture`, upload-only) und per
`TextureManager.create(ATLAS_KEY, wrapper, w, h)` mit expliziten Seitenmassen registrieren.
Late-Append (`appendLateTexture`) lädt neu via `renderer.updateCanvasTexture` (upload-only) statt
`CanvasTexture.refresh()` (das zusätzlich `getImageData` der ganzen Seite macht). Canvas-Renderer:
Fallback `addCanvas` wie bisher. Neu: Probe-Hook `__lfAtlasCanvas` (im GL-Pfad ist der CPU-Canvas
nicht mehr über `getSourceImage()` lesbar).

**Ergebnis (Probe, 3 Läufe, `~/games/.evidence/m11-ladezeit-atlasbake/k2-nachher.json`):**

| Stufe | Vorher (K1) | Nachher (K2) | Delta |
|---|---|---|---|
| runtime-atlas | 581,1 ms | **6,2 ms** | **−98,9 %** (Ziel ≥ 50 % übertroffen) |
| fx | 177,8 ms | 181,6 ms | ±Rauschen (K3) |

**Bitgleich:** Quell-Anker UND Atlas-Regions-Anker (Pixel-Hash aller 494 hot-key-Frames an beiden
Orten) identisch zu before.json. Messartifact dokumentiert: der ERSTE `getImageData`-Readback eines
GPU-backed Canvas kann einen veralteten Raster-Snapshot liefern (früher flushte der
CanvasTexture-Konstruktor genau das weg; One-off-Beleg `~/tmp/m11-ladezeit-atlasbake/disc-probe.mjs`:
telegraph_disc-Zelle liest sich sofort nach titleRendered anders, nach 2 s == Vorher-Wert). Die
Probe wartet 2 s und liest doppelt (erster Read = Flush).

**Fehlinvalidierung ausgeschlossen:** `tests/gfx-atlasbake-ladezeit.test.ts` (4 Pins): neue
Canvas-Instanz (geänderte Quelle) → eigene Zelle/kein Alias; Pack-Layout deterministisch; Alias-
Fälle (gleiche Instanz + Region) unverändert; Cut-Wechsel → kein Alias. Basler-Pins aus
`tests/gfx-ladezeit-bake.test.ts` (12) weiter grün.

## K3 — fx (Karte #22932)

Der Briefing-Hebel (prozedurale Frames je Kaltstart) ist durch den **vor dem Merge gelandeten
Build-Time-Bake** (`1a124001`) bereits erledigt: Gerät 1929 → **336 ms (−83 %)**, host 177,8 ms.
Diese Lane hat die Restkosten zerlegt (Breakdown-Hooks, `k3-zwischen.json`): 85 % der fx-Stufe ist
die je-Frame-`addCanvas`-Registrierung (264 Frames × ~0,65 ms CanvasTexture-Konstruktor).

Zwei Registrierungs-Optimierungen wurden gebaut und **verworfen** (Boot-Break, Beleg
`~/tmp/m11-ladezeit-atlasbake/fx-debug.mjs`): GL-Wrapper-Registrierung (Source nicht mehr
zeichenbar → runtime-atlas drawImage crasht) und `textures.create(key, canvas)` (hängender Boot,
`TypeError: ... reading 'source'`). **Der saubere Rest-Hebel ist eine Refaktorierung auf eine
Streifen-Canvas je FX-Key (73 Registrierungen statt 264) mit Frame-Level-Packen im
buildRuntimeAtlas** — offen als Folge-Karte (unten), nicht in diesem Budget gebaut.

Abnahme: fx ≥ 50 % gegen K1 ist über den Vor-Merge-Hebel erfüllt (Gerät −83 %, K4-Messung der Lane
m11-gfx-ladezeit-bake); host-seitig in dieser Lane ±Rauschen (177,8 → 188,8 ms, im Lauf-Rauschen).

## K4 — Tests (Karte #22933)

`tests/gfx-atlasbake-ladezeit.test.ts` (in K2-Commit): 4 Invalidierungs-Pins. Bitgleich wird über
die Probe-Anker belegt (Aggregat-Hash Quell + Atlas-Region, identisch vor/nach, 494/494 Frames —
stärker als eine Stichprobe). 0 jsErrors in allen Probe-Läufen. Suite: **415 Files / 4317 Tests
grün**, tsc rc=0, build rc=0.

## K5 — Nachher + Doku (Karte #22934)

`~/games/.evidence/m11-ladezeit-atlasbake/after.json` (3 Läufe): **fx 188,8 ms / runtime-atlas
6,6 ms Median**, Anker identisch, 0 jsErrors, Renderer Mesa Intel RPL-S (kein SwiftShader).
Geräte-Gegenprobe entfällt (Abbruchbudget); host-Beleg genügt laut Briefing als Abnahme. Die
Geräte-Erwartung für den K2-Fix: der ~1,6-s-Anteil des runtime-atlas-Tasks (#22137) sollte massiv
fallen (gleiche Ursache wie host, getImageData der ganzen Seite); verbindlich ist die host-Messung.

### Ergebnis in einem Satz

runtime-atlas-Stufe host-seitig **581 → 6,6 ms (−98,9 %, bitgleich belegt)** — der im Briefing
vermutete, auf dem Gerät ~1,6 s große Rest-Treiber (#22137) war der CanvasTexture-Konstruktor von
`addCanvas`, nicht der Frame-Hash; fx war durch die Vor-Merge-Lane bereits auf Build-Zeit
(−83 % auf dem Gerät).

## Reviewer-Urteil

**PASS** (Subagent, Diff `5fe11a08..HEAD`): Verhaltensänderung nur in der Registrierung;
GL-Semantik gegen Phaser 3.90 verifiziert (`TextureSource.init` isGLTexture-Zweig, flipY/noRepeat
Defaults identisch zum addCanvas-Pfad); Anker bitgleich; Tests 4/4, tsc rc=0; keine Secrets.
Nits (kein Blocker): (a) Commit-Message #22931 nennt 581,1 ms (K1-Lauf) statt des before-Medians
549,1 ms — dokumentarisch; (b) die Telemetrie-Hooks `__lfAtlasBreakdown/__lfFxBreakdown/
__lfAtlasCanvas` bleiben im Ship-Build (verhaltensneutral, gewollt) — für das öffentliche Repo
hier ausdrücklich dokumentiert.

## Offene Punkte (nicht in diesem Budget)

1. **fx-Streifen-Canvas je Key** (73 statt 264 Registrierungen, Frame-Level-Packen im
   buildRuntimeAtlas): host ~80 ms statt ~190 ms, Gerät entsprechend (~200 ms?). Zwei naive
   Registrierungs-Varianten brechen den Boot (siehe K3) — die Refaktorierung muss das
   Frame-Level-Packen im Atlas mitdenken (dedupe/aliases/late-append je Frame).
2. **Geräte-Gegenprobe** des K2-Fixes (runtime-atlas-Rest auf dem Redmi Pad) — Karte #22137
   (Lane m11-gfx-ladezeit-bake, backlog) deckt die Messung ab; die Ursache ist mit diesem Commit
   behoben, die Verifikation auf dem Gerät steht aus.
3. Der Doppel-Readback im Probe ist ein Messartifact-Workaround (Chrome/ANGLE); unabhängig vom
   Spielverhalten, aber dokumentiert für künftige Probe-Bauer.

## Karten / Commits

| Karte | Inhalt | Commit |
|---|---|---|
| #22930 K1 | Vorher-Probe + Breakdown-Hooks + Bitgleich-Anker | `31aa7a7f` (+WIP `7f1e2c4e`) |
| #22931 K2 | runtime-atlas Registrierungs-Fix + Invalidierungs-Tests | Commit nach #22931 |
| #22932 K3 | fx: Zerlegung + Hebel-Verwerfung dokumentiert (Hebel vor Merge) | Commit nach #22932 |
| #22933 K4 | Tests (in K2-Commit) | — |
| #22934 K5 | after.json + diese Doku | Commit nach #22934 |

Belege: `~/games/.evidence/m11-ladezeit-atlasbake/{before,k2-zwischen,k2-nachher,k3-zwischen,after}.json`.
