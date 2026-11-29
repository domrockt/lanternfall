# Lane m11-render3d-powerups-popring — Pop-Ring/Billboards kameragerecht ausrichten

Ziel: Offener Punkt aus docs/lanes/m11-render3d-powerups-bind.md (Abschnitt
Offene Punkte): „Pop-Ring ist ein Billboard (+z) — beim seitlichen Vorbeilauf
dünner." Der Ring kollabiert zur Linie (schlimmer: verschwindet), wenn die
Kamera nicht frontal (+z) auf ihn blickt.

## K1 — Befund: Orientierung + Vorher-Beleg (#20391)

### Root Cause (Code-Stelle)

`src/render3d/powerups.ts`, `PowerupsLayer.render()`: ALLE Instanzen (die 6
Powerup-Slots UND der Aufnahme-Pop-Ring) werden mit
`this.mat4.compose(this.pos, this.q, this.scale)` gesetzt — `this.q` ist ein
`THREE.Quaternion()`, das NIE verändert wird (Identität). Die Plane-Geometrie
hat ihre Normale auf +z, damit steht jedes Billboard fest im Raum mit Normale
+z (nicht kamerarelativ). Nur die PARK-Matrizen und die Geometrie-Übersetzung
nutzen die Quaternion bewusst.

Zum Vergleich: `billboards.ts` rotiert Gegner-Billboards fest um π um Y
(`yRot`, Normale −z — Spielerkamera schaut von Süd, aus Reef: +z-Normalen
wären dort Backface-culled). `pickups.ts` nutzt ebenfalls Identität (derselbe
Defekt-Klassentyp, aber fremder Claim — nicht angefasst). Ein Kamera-Facing
wie hier gefordert existiert dort nicht; das vorhandene Muster ist
`onBeforeRender`-Kamera-Erfassung (billboards.ts, Muss 4).

### Vorher-Messung (Probe, Modus `before`)

`scripts/m11-powerups-popring-probe.mjs` (einmal gebaut, Modi before/after,
keine FPS-Messung → ohne flock), Chrome headless (`--use-angle=gles-egl`),
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
gültig, kein SwiftShader. Ring allein im Bild (Build geleert), Pop gereift
(t01 ≈ 0.17, Ø ≈ 0.4 m), Pixel-Bounding-Box aus dem Render-Buffer:

| Kamera | Ring-Höhe (px) | Bemerkung |
|---|---|---|
| frontal (+z) | 83 | Ring als Kreis sichtbar |
| 90° seitlich (+x) | **0** | Ring KOMPLETT unsichtbar (kantig + FrontSide-Cull) |

Verhältnis Seitenhöhe/Frontalhöhe: **0 %** (Defekt-Tor < 50 %: PASS — Defekt
deutlich schlimmer als „dünner": seitlich ist der Ring nicht dünner, er ist
weg). Belege: `~/games/.evidence/m11-render3d-powerups-popring/`
(probe-before.json + popring-before-*.png).

### Betrifft die 6 Powerup-Billboards denselben Defekt? — JA

Die Slots nutzen dieselbe Identitäts-Quaternion (`this.q`) in demselben
`compose()`-Aufruf (render(), Loop 1). Derselbe Defekt: bei seitlichen
Probe-/Boss-Kameras (bosses.ts filmt diagonal `px+12, pz+12`) kollabieren sie
zur Linie; aus der Spielkamera (von Süd, Blick +z) wären sie als +z-Normalen
sogar Backface-culled (der Layer ist bisher probe-only, main.ts-Wiring steht
noch aus — dort würde das als „unsichtbare Powerups" auffallen). → Der Fix
(K2) richtet ALLE aktiven Instanzen des Layers quaternion-basiert zur Kamera;
keine Gruppensonderbehandlung nötig.

## K2 — Fix: quaternion-basiertes Kamera-Facing (#20392)

`src/render3d/powerups.ts`, `render(playerXM, playerZM, lantern, time,
camera?)`: optionaler Kamera-Parameter. Ist eine Kamera übergeben, wird JE
Frame EINMAL `faceQ.copy(camera.quaternion)` gesetzt (Scratch, keine
Allokation im Hot Path) und für ALLE aktiven Instanzen (Slots + Pops) in
`mat4.compose(pos, face, scale)` genutzt — Instanz-Quaternion =
Kamera-Quaternion ⇒ Plane-Normale (lokal +z) zeigt entgegen der Blickrichtung
der Kamera, das Billboard steht aus JEDEM Kamerawinkel frontal. Ohne Kamera-
Arg (Legacy-Aufrufe) bleibt der alte Stand bitgleich (14/14 Bestandstests,
tsc grün). Positionen sind von der Rotation unberührt (compose-Semantik).

Nur src/render3d/powerups.ts geändert; pickups.ts (derselbe Defekt-Klassentyp,
Gems/Herzen) ist fremder Claim — nicht angefasst, als Bedarf dokumentiert.

## K3 — Test: tests/render3d-powerups-popring.test.ts (#20393)

9 Tests: Orientierungs-Invariante (Ring UND Slot: |dot(Instanz-Normale,
Kamera-Blickrichtung)| >= 0.999 für 3 Kamerawinkel — frontal +z, 45°-Diagonal,
90° seitlich +x), Legacy-Pin (ohne Kamera-Arg Normale +z), Positions-Pins
(Orbit-Mathematik + Pop-Spawnpunkt bitgleich, auch mit Kamera), Park-Pin und
Bestands-Konstanten (Kapazitäten 6/8/14, Orbit 1.1 m / 0.5 rad/s, Pop
0.4 s / 0.9 m). 9/9 grün.

## K4 — Probe nachher + Abnahme (#20394)

Probe (dasselbe Skript, Modus `after`, KEIN Skript-Edit nach dem Bau),
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`:

| Messung | vorher | nachher |
|---|---|---|
| Ring-Höhe frontal (px) | 83 | 83 |
| Ring-Höhe 90° seitlich (px) | **0** | **83** |
| Seitenhöhe/Frontalhöhe | 0 % | **100 %** (Tor: >= 80 %) |
| Ring-Pixel | 1067 | 1067 (identisch — perfekt frontal) |

Tore after: alle PASS (Renderer gültig, 0 JS-Fehler, Ring allein im Bild,
frontal sichtbar, Seitenverhältnis 100 %). Belege:
`~/games/.evidence/m11-render3d-powerups-popring/` (probe-before.json,
probe-after.json, popring-*-frontal/seitlich.png).

Abnahme-Shots (git): `shots/abnahme/m11-powerups-popring-frontal.png` +
`shots/abnahme/m11-powerups-popring-seitlich.png`.

### art-director-Urteil — PASS (Gesamt ≈ 4,5)

Lesbarkeit klein auf dunklem Grund 5 · Palette/Pixeldisziplin 4 · Ringform
kreisrund 4 · Winkel-Gleichheit 5 (Shots byte-identisch bei echt verfahrenem
Kamera-Rig; vorher 0 px → nachher 83 px). „Kein muss neu."

Nachbesserungen (nicht abnahmehemmend) — umgesetzt im K4-Commit:
1. Probe-Shots ohne 8-px-weißen Rahmen (probe.html: body margin 0,
   Seiten-Background #0a0e16) — Shots neu erzeugt, Ratio unverändert 100 %.
2. Shader-Kommentar „candleWhite ungedimmt" präzisiert (Gamma+Tint
   verschieben den Renderton leicht warm — dokumentiert, kein Verhalten-Change).
3. drawRing-Kommentar auf „gepunktet" korrigiert (40 Samples auf ~47 px
   Umfang; Lücken sind Atlas-Design, kein Render-Defekt).

## Lane-Bilanz

- 4 Karten (#20391–#20394), je ein Commit; Tests: 9 eigene
  (tests/render3d-powerups-popring.test.ts) + 14 Bestand
  (tests/render3d-powerups.test.ts) grün; `npm test` 356 Dateien /
  3791 Tests grün; `npm run build` grün (rc=0).
- Zielkern-Beitrag: Aufnahme-Pop-Ring und Powerup-Billboards stehen aus jedem
  Kamerawinkel frontal zur Kamera (vorher: seitlich komplett unsichtbar,
  Seitenhöhe 0 px). Offener Punkt aus m11-render3d-powerups-bind.md damit
  geschlossen — der dort genannte „Boden-Ribbon" bleibt als Alternative
  notiert, ist durch das Kamera-Facing aber nicht mehr nötig.
- Folgebedarf (fremde Claims, nicht angefasst): pickups.ts (Gems/Herzen,
  identischer Defekt-Typ) und main.ts-Wiring sollte beim Anbinden der
  PowerupsLayer render(..., camera) übergeben.
