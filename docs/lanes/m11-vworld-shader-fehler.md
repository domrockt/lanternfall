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
(Compiler-ERROR-Zeilen im Cap `errorLines.slice(0,8)`: 8 je Meldung; die zweite Meldung
hat real ≥9 Zeilen — head des JSONs zeigt zusätzlich 0:143/0:158): je eine Meldung für
die Programmversion nur-Lantern-Wrap (Zeile 98, `lfLanternOrigMain` im Source) und
Lantern+Firefly-Wrap (Zeilen 116 ff., beide Marker). Die 4/Boot-Zählung von glow-tonung
K4 fasste Compiler-Zeilen/Engine-Fehler zusammen; leuchtpilz zählte 2 je Boot — beide
stimmen mit dieser Messung zusammen. Das Abnahmekriterium bleibt eine **ZÄHLUNG: 0
Konsolen-Shader-Errors je Boot (K3)**.

Vorher-Shots: `~/games/.evidence/m11-render3d-vworld-shader-fehler/vworld-vorher-{960,1280}.png`

## K2 — Fix (#22226)

Fix-Commit 384b84f5: neuer exportierter Grenz-Regex `LF_VWORLD_DECL_RE`
(`/\bvarying\s+vec3\s+vWorld\s*;/`, materials.ts) mit Begründungs-Kommentar;
alle 4includes()-Stellen umgestellt:

- `applyLanternReaction` (materials.ts Z. 187)
- `patchFireflyReaction` / `patchPilzReaction` / `patchWispReaction` (lights.ts Z. 1219/1253/1280)

Sonst NICHTS geändert: keine Logikänderung an Fog-/Mist-/Nebel-Banden
(nebel-senken-Arbeit unberührt), keine Werte gedreht, Wrap-GLSL unverändert.
`tsc --noEmit` rc=0.

## K3 — Nachher + Regressionstest (#22227)

**Nachher-Messung (gleicher Probe-Lauf-Modus, Renderer Mesa Intel RPL-S, rendererValid=true):**

```json
{
  "tag": "nachher",
  "shaderErrorCount": 0,
  "wraps": [],
  "errorLines": [],
  "otherErrors": 0,
  "rendererValid": true
}
```

**Tor: 0 GLSL-Kompilierfehler je Boot — erreicht** (Vorher 2 Meldungen / 8 ERROR-Zeilen →
Nachher 0 / 0, otherErrors 0→0). JSON: `~/games/.evidence/m11-render3d-vworld-shader-fehler/shader-probe-nachher.json`.

**Regressionstest (NEU):** `tests/render3d-shader-compile.test.ts` (9 Tests, grün) pinnt
den Rückfall-Tor: (1) `LF_VWORLD_DECL_RE` akzeptiert exakte `varying vec3 vWorld;`-
Deklarationen und lehnt `vWorldW`/`vWorldNormal`-Präfixe ab — inklusive Pin der Differenz
zum alten includes()-Verhalten; (2) MOON_SIL-ähnliche Fragmente werden von
`applyLanternReaction` UND `patch{Firefly,Pilz,Wisp}Reaction` NICHT gepatcht (false,
Shader unverändert, keine Uniforms); (3) jeder Wrap-GLSL-String referenziert vWorld und
hält den Ein-main-Vertrag; (4) kein Über-Schießen: echte vWorld-Shader docken weiterhin an.

**Optik-Vergleich (art-director-Blick, Note):** Vorher/Nachher je 960x540 und 1280x720
(`~/games/.evidence/.../vworld-{vorher,nachher}-{960,1280}.png`; Nachher-Shots committet:
`shots/abnahme/m11-vworld-shader-960.png`, `shots/abnahme/m11-vworld-shader-1280.png`).
Szene, HUD, Sim (seed=90210, 1024 enemies, calls 52 tris 301114) und Nebel-/Mist-Bänder
pixelgleich; EIN sichtbarer, beabsichtigter Unterschied: die Laterne trägt nach dem Fix
wieder ihren subtilen Mondrand-Rim (MOON_SIL-Elite-Hull kompiliert wieder — genau die
durch den Defekt tot gelegte Darstellung, leuchtpilz-Doku: „Elite-Rim broken"). Kein
Tuning, kein Wert-Change.

**Full-Suite (K3-Grün-Beleg):** `npm test` rc=0 — **399 Dateien / 4191 Tests grün**
(log `~/tmp/m11-vworld-shader-test-k3.log`), inkl. des neuen Tests.

## K4 — Build, Full-Suite, Abschluss (#22228)

- `npm run build` rc=0 (log `~/tmp/m11-vworld-shader-build-k3.log`).
- Full-Suite grün (oben, K3-Beleg), `tsc --noEmit` rc=0.
- Abnahmekriterium = ZÄHLUNG: **0** Shader-Kompilierfehler je Boot (erreicht).
- Fehlerliste Vorher: `'vWorld' : undeclared identifier` an 0:98 (nur-Lantern-Wrap)
  und 0:116/0:118/0:120/0:122/0:137/0:140 (Lantern+Firefly-Wrap, Cap 8; real ≥9 Zeilen,
  head des JSONs zeigt zusätzlich 0:143/0:158) im MOON_SIL-Fragment.

**Reviewer PASS** (2026-11-29, Belege im Board): Regex-Fix verifiziert (alle 23 realen
`varying vec3 vWorld;`-Deklarationen in der Codebase weiterhin gepatcht, eliteRim
vWorldW-only korrekt ausgespart), keine Fog/Mist/Nebel-Nebenwirkung (diff geprüft),
Test pinnt den Defekt echt (alter Code würde rot machen), Probe deterministisch,
Doku konsistent. Findings behoben: Header-Kommentar der Probe auf die gemessene
2-Meldungen-Zählung korrigiert (sollte), Doku-Zahl 8 als Cap kenntlich gemacht (nit).
Bekannte Grenze (nit, rein theoretisch): Komma-Listen-Deklarationen
(`varying vec3 vWorld, vNormalW;`) matcht der Grenz-Regex nicht — im Codebase nicht
vorhanden (alle 23 Deklarationen Single-Form, grep-Beleg Reviewer), Folge wäre ein
Patch-Skip, nie ein kaputter Shader.

