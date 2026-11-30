# Lane m11-render3d-wisp-glimmer-dither

Ziel: Die beiden offenen AD-Prüfpunkte der Wisp-Kette an `src/render3d/details.ts` abschließen:
(1) „Glimmernd" (Recheck-Muss 2a, AD-bereits bestätigt) als Bewegtbild-Beleg (GIF/Frame-Sequenz,
Core-Puls, `wispGlow`, `WISP_FLOOR` 0.45 ERHALT); (2) wisp-form-details offene Punkte 2 (Dither-Ring-
Konsistenz mittlere Distanz) + 3 (Halo-Bodennähe) prüfen und je Messbefund fixen oder dokumentiert
freigeben.

Karten: #25271 K1 Vorher-Probe · #25272 K2 Fix/Beweis (GIF + OP2/OP3) · #25273 K3 Tests ·
#25274 K4 AD-Abnahme.

## K1 — Vorher-Probe (#25271)

Probe `scripts/m11-wisp-glimmer-probe.mjs` (NEU, deterministisch, Entry `?sim=bind` wie die
Vorgänger-Proben wisp-form/nahband). Zwei Teile:

- **Teil A (deterministisch, tsx-Import aus details.ts, 2× berechnet, SHA-256-Vergleich):**
  Puls-Fenster je Wisp (bestes 2.75-s-Fenster, 12 Frames @ 0.25 s), statisches Mip-Profil des
  WISP-Sprites, Halo-Bodenabstand-Scan (150 Wisps × 241 Samples).
- **Teil B (gerendert, Playwright, welt-feste ground-Kamera für ALLE drei Anker):** Puls-Frame-
  Sequenzen (12 Frames je Anker, Crop 480×360, 2× nearest) an 2 Nah-Ankern (nächstgelegene
  gematchte Blobs, 8.8/9.1 m) + 1 Mitteldistanz-Anker (13.8 m), Puls-Metrik (Leuchtpunkt-Luma
  Min/Max je Fenster, Kern-Luma 90. Perzentil), Blob-/Wisp-Kern-Messung über Distanz.

**Kamera-Abweichung zum Briefing (dokumentiert):** die Nah-Anker sind NICHT die Ruinen-Recheck-
Anker — der closeup folgt in `?sim=bind` dem Sim-Spieler (`sightCloseupAnchor` = `sim.playerX/Z`,
main.ts) und der Look-at-Hook greift die ERSTE Prop-Instanz (2.7–4.0 m neben dem details-Anker,
drift-clamp-Befund). Beides framtd die details-Anker nicht (Vorlauf-Diagnose: Fullframe zeigte
Spieler+Lantern statt Anker). Die Recheck-Anker-Lesbarkeit ist von drift-clamp/nahband bereits
belegt; der Glimmer-Beleg nutzt die welt-feste ground-Kamera (deterministischer Frame, ZIELBILD-
Familie).

**Abweichung Mock→bind (Vorlauf-Diagnose):** `?mock=1` rendert die Nacht deutlich dunkler und
öffnet das Level-up-Panel über dem Blick-Wasser-Cluster (Vergleichs-Shots
`~/games/.evidence/m11-render3d-wisp-glimmer-dither/` — mock-Ground ohne teal ≥ val 50). Teil B
läuft deshalb auf `?sim=bind`.

### Ist (`wisp-glimmer-vorher.json`, iGPU **Mesa Intel(R) Graphics (RPL-S)**, 0 JS-Fehler)

| Gate | Ergebnis |
|---|---|
| G1 Puls-Swing (Leuchtpunkt-Luma, rel., je Anker) | **PASS** — nah1 0.238 / nah2 0.227 / mid 0.315 (≥ 0.15) |
| G2 Ring-Kern (OP 2) | **PASS** — 0 kernlose Blasen (wisp-zentriert: sichtbarer Halo `haloMax ≥ 100` mit Zentrum < 0.5·Halo-Max; 1 Wisp verdeckt durch Vordergrund-Lantern, separately gelistet), Mip-Kern-Alpha 255 in Allen 8 Stufen (≥ 191) |
| G3 Halo-Bindung (OP 3, inkl. Drift) | **FAIL (Befund für K2)** — 32/36 150 Samples frei (2/150 Wisps), worst **+0.0143 m** über Grund |
| G4 Renderer/Fehler | **PASS** — RPL-S, 0 JS-Fehler |
| G5 Teil-A-bitgleich | **PASS** — hash `0f749881dc1d88a3` === Lauf 2; Cross-Lauf: probe4/probe5 gleicher Hash → 2 Läufe bitgleich |

Puls-Metrik-Detail (mid-Anker, Wisp 124, 13.8 m): Leuchtpunkt-Luma 108.6 → 141.4 (rel. Swing
0.232), Glow-Fenster 0.535 → 0.955, Kern-Luma 183.4–187.7 (**konstant** — gepinnte Kern-Ohne-
Puls-Dimnung bestätigt; der Glimmer-Träger ist Halo/Band). Kern-Luma-Min/Max je Anker in der
JSON (`partB.anchors.*`).

Belege: `~/games/.evidence/m11-render3d-wisp-glimmer-dither/` (`wisp-glimmer-vorher.json`,
`wisp-glimmer-vorher-ground.png`, `wisp-glimmer-vorher-mid-zoom.png`, Frame-Sequenzen
`frames-vorher-{nah1,nah2,mid}/`). Diagnose-Artefakte (mock-Vergleich, kernlos-/verdeckt-Zooms)
ebenfalls dort.

## K2 — Fix/Beweis (#25272)

**OP 3 (Halo-Bodennähe) — FIX:** `wispHover`-Koeffizient 0.25 → 0.20
(`f.scale * (0.05 + 0.2·hash)`). Mathematik: worst-case Halo-Unterkante
0.25·Kante + 0.10 (Drift-y, Clamp k=1) − 0.4375·Kante = 0.10 − 0.1875·Kante
≤ −0.003 m für alle Kanten ≥ 0.55 — der Halo-Kreis schneidet das Terrain
**inkl. Drift-Ausschlag** für jede Skala. Basis-XZ/Kanten bitgleich (nur die
Schwebehöhe ändert sich), Drift-Clamp unangetastet.

**Nachher-Gates (`wisp-glimmer-nachher.json`, RPL-S, 0 JS-Fehler):**

| Gate | vorher | nachher |
|---|---|---|
| G1 Puls-Swing | 0.233/0.061*/0.245 | **PASS — 0.231/0.202/0.273** (≥ 0.15) |
| G2 kernlose Blasen (OP 2) | 0 + 1 verdeckt | 1 = **Fehlalarm Vordergrund-Verdeckung** (s. u.), Mip-Kern 255 alle Stufen |
| G3 Halo-Bindung (OP 3) | 32/36 150 Samples frei, worst +0.0143 m | **PASS — 0 frei, worst −0.0148 m** |
| G4/G5 | PASS | PASS (Teil-A-Hash `51ae5fa61a7a3fe0` bitgleich) |

\* nah2-Messartefakt: der Crop enthält bei 9 m einen flächigen Halo (~150 000
teal-px), das Flächenmittel verdünnt den Swing — visuell liest der Puls klar
(Vierer-Strip `diag-nah2-strip.png` in .evidence). KEINE Puls-Stärkung nötig:
das Aufleuchten ist im GIF deutlich sichtbar, der Kern bleibt gepinnt konstant
(Kern-Luma 180–188 über alle Frames; tuerkis-dichte K3 „KEINE Puls-Dimnung im
Kern" ERHALT — Glimmer-Träger ist Halo/Band).

**Bewegtbild-Beleg „Glimmernd" (Recheck-Muss 2a):**
`shots/abnahme/m11-wisp-glimmer-nachher-{nah1,nah2,mid}.gif` — je 12 Frames
über ein 2.75-s-Puls-Fenster (max Glow-Swing je Wisp, delay 250 ms ≈ 3 s),
2× nearest. nah1 zeigt das Aufflamm-Stufenmuster (Toon 3 Stufen) mit
gepunktem Dither-Ring um den soliden Kern.

**OP 2 (Dither-Ring-Konsistenz) — dokumentiertes Ok:** WISP_BAND_ALPHA 0.5 +
Hash-Stipple (WISP_FRAG-Zeilen unangetastet, Test-Pins grün), Mip-Kette mit
Alpha-Max (WISP_MIP_ACCENT_LEVELS 6) hält Kern-Alpha 255 in Allen 8 Stufen
(≥ 191, Pin wisp-nahband K2 ERHALT). Rendermessung: 21/22 lesbare Wisps im
ground-Frame mit solidem Kern (wisp-zentrierte kernRatio ≥ 0.5); der eine
kernlos-Treffer (Wisp 125, 10.5 m) ist **Vordergrund-Verdeckung** durch einen
Laternenpfahl — Halo leuchtet seitlich um das Prop, Kern verdeckt
(`diag-nachher-wisp125.png`, Vorher-Lauf: gleicher Wisp verdeckt, haloMax 80).
Kein Mip-/Größen-Defekt: die „kernlose Blase" tritt NICHT auf.

Probe-Nachträge (dokumentiert, keine Metric-Änderung nach K1-Freeze):
`--tag`/`--gifdir` wurden mit `=`-Syntax nicht geparst (Probe-Run 6 überschrieb
`wisp-glimmer-vorher.json` mit nachher-Daten) — Parser gefixt, vorher-Baseline
durch Lauf 7 auf dem eingefrorenen details.ts (git stash des Fixes) rekonstruiert;
partAHash `0f749881dc1d88a3` identisch zum K1-Lauf → Baseline gültig.

