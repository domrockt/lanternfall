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
