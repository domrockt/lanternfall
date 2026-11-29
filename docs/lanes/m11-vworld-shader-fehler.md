# Lane m11-render3d-vworld-shader-fehler — Konsistente GLSL-Kompilierfehler im Harness

**Auftrag:** 0-JS-Fehler-Tor der Abnahme — die konsistenten Shader-Kompilierfehler
`vWorld : undeclared identifier` im FIREFLY/LANTERN-Wrap beheben. Anlass: glow-tonung K4
(Nebenfunde, 4 jsErrors) + leuchtpilz-Glow (Wurzel-Präzisierung in
`~/games/.dispatch/requests.md`), Fehler in 70+ dispatch-Run-Logs seit Längerem unbehandelt.

**Karten:** #22225 (K1 Probe+Vorher) · #22226 (K2 Fix) · #22227 (K3 Nachher+Test) · #22228 (K4 Abschluss)

## Root Cause (aus leuchtpilz-Glow-Doku, hier verifiziert)

Der Deklarations-Check in `applyLanternReaction` (materials.ts, Z. 179) und
`patch{Firefly,Pilz,Wisp}Reaction` (lights.ts, 3 Stellen) prüft
`src.includes("varying vec3 vWorld")` — das matcht als SUBSTRING auch das Präfix von
`varying vec3 vWorldW` (MOON_SIL_FRAG, eliteRim.ts Z. 1155/1191, Elite-Mondrand-
Silhouette; deklariert vNormalW/vWorldW/vBaseY, **KEIN** vWorld).

Folge: alle 4 Wraps (Lantern → Firefly → Pilz → Wisp) landen auf dem Elite-Mondrand-
Material, dessen Fragment `vWorld` nicht deklariert → kompiliert nicht, Elite-Rim
broken + Shader-Errors je Boot.

**Fix (K2):** Deklarations-Check mit Grenze statt includes():
`/\bvarying\s+vec3\s+vWorld\s*;/` — materials.ts (1 Stelle) + lights.ts (3 Stellen).
KEINE Logikänderung an Fog-/Mist-/Nebel-Banden (nebel-senken-Arbeit bleibt unberührt),
nur Shader-Strings/Deklarationen.

## K1 — Probe + Vorher-Beleg (#22225)

**Probe:** `scripts/m11-vworld-shader-probe.mjs` — bootet die Zielszene deterministisch
(Playwright, dist, `?sim=bind&res=host`, feste Anchor-Pose, je 120 Frames je Auflösung),
zählt GLSL-Kompilierfehler aus dem Browser-Log und nimmt 2 Abnahme-Shots (960x540,
1280x720, game-Kamera). Aufruf OHNE flock (kein FPS-/Echtzeit-Skript):
`node scripts/m11-vworld-shader-probe.mjs --tag=vorher`

**Vorher-JSON:** `~/games/.evidence/m11-render3d-vworld-shader-fehler/shader-probe-vorher.json`
(Beleg-Pfad nach Dom-Regel 27.11. außerhalb des Repos; der Beleg-Inhalt steht unten,
damit das Vorher-JSON committet ist — Briefing K1).

**Messung 2026-11-29 (Renderer Mesa Intel RPL-S, rendererValid=true, otherErrors=0):**

```json
{
  "tag": "vorher",
  "shaderErrorCount": 2,
  "wraps": [
    ["lfLanternOrigMain"],
    ["lfLanternOrigMain", "lfFireflyOrigMain"]
  ],
  "errorLines": [
    "ERROR: 0:98: 'vWorld' : undeclared identifier",
    "ERROR: 0:98: 'vWorld' : undeclared identifier",
    "ERROR: 0:116: 'vWorld' : undeclared identifier",
    "ERROR: 0:118: 'vWorld' : undeclared identifier",
    "ERROR: 0:120: 'vWorld' : undeclared identifier",
    "ERROR: 0:122: 'vWorld' : undeclared identifier",
    "ERROR: 0:137: 'vWorld' : undeclared identifier",
    "ERROR: 0:140: 'vWorld' : undeclared identifier"
  ],
  "otherErrors": 0,
  "rendererValid": true
}
```

**Präzisierung der Erwartung:** Probe misst **2 Shader-Error-Konsolenmeldungen je Boot**
(8 Compiler-ERROR-Zeilen): je eine Meldung für die Programmversion nur-Lantern-Wrap
(Zeile 98, `lfLanternOrigMain` im Source) und Lantern+Firefly-Wrap (Zeilen 116–140,
beide Marker). Die 4/Boot-Zählung von glow-tonung K4 fasste Compiler-Zeilen/Engine-Fehler
zusammen; leuchtpilz zählte 2 je Boot — beide stimmen mit dieser Messung zusammen.
Das Abnahmekriterium bleibt eine **ZÄHLUNG: 0 Konsolen-Shader-Errors je Boot (K3)**.

Vorher-Shots: `~/games/.evidence/m11-render3d-vworld-shader-fehler/vworld-vorher-{960,1280}.png`

## K2 — Fix (#22226)

*(folgt)*

## K3 — Nachher + Regressionstest (#22227)

*(folgt)*

## K4 — Build, Full-Suite, Abschluss (#22228)

*(folgt)*
