# Lane m11-render3d-voidcaller-atlas-fix

Bedarf aus `m11-render3d-atlas-cell96` (art-director-Nebenbefund): `public/v2/enemies/voidcaller/atlas.png`
Reihe 3 (gespiegeltes W) ist LEER → Voidcaller bei facing 3/7 unsichtbar (alpha<0.5 discard).
Fix: Reihe 3 aus Reihe 1 spiegeln (Zellgröße wie im aktuellen Stand nach cell96 = 96 px), sheet.json nachziehen.

## Quellen-Bezugsstand (Lead 11:13Z)

Als Quelle dient die neueste repost-Fassung:
`/home/ai/games/.assetforge/done/20261129-081012-voidcaller-8c6b/voidcaller_albedo.png`
(mtime 09:44Z, adaptive-Palette-Nachbearbeitung; Mapping siehe `docs/lanes/m11-enemies-humanoid-16-repost-urteil.md`,
Commit 3b87a18d). Keine ältere Vor-Repost-512²-Kopie wurde zurückgebrennt.

## K1 — Befund verifiziert (#19707)

Probe: `scripts/m11-voidcaller-row3-probe.mjs` (Werkzeug, 1 Skript, Modi measure/fix/check/scan-all),
Beleg-JSON: `~/games/.evidence/m11-render3d-voidcaller-atlas-fix/probe-vorher.json`.

| Objekt | Befund |
|---|---|
| `atlas.png` 384² (4×4 à 96 px) | Reihe 3: **0 px alpha>32 in allen 4 Zellen** (LEER); Reihen 0–2: 3113–3949 px alpha>32 je Zelle (gesund) |
| Repost-Quelle `voidcaller_albedo.png` 2200² (8×8 à 275 px) | **alle 8 Zeilen bevölkert** (18 884–24 494 px alpha>32 je Zelle) |
| Schlussfolgerung | Erbfehler liegt im Bake-/Spiegel-Schritt der Atlas-Ableitung (`dirsSource "mirror(2)"` lieferte leer), **nicht** im Forge-Asset. Die 512²-Zwischenableitung existiert nicht mehr (Tmp der cell96-Lane); Fix daher am aktuellen cell96-Stand. |

## K2 — Fix: Reihe 3 := flip(Reihe 1) (#19708)

- `atlas.png` Reihe 3 wurde pixelgenau horizontal gespiegelt aus Reihe 1 kopiert (96-px-Zellen, kein Resampling,
  Reihen 0–2 unangetastet — sha1-geprüft in `probe-nachher.json`). `--fix`-Modus lehnt ab, wenn Reihe 3 nicht leer ist.
- `sheet.json` `herleitung` um den Reparatur-Hinweis ergänzt (Erbfehler + Quelle repost done-Dir 8c6b als Bezugsstand).
- Kein Code-Pfad betroffen (nur PNG + sheet.json) → tsc/build unberührt; Tests via K3-Commit.

## K3 — Probe nachher (#19709)

`node scripts/m11-voidcaller-row3-probe.mjs --check ~/games/.evidence/m11-render3d-voidcaller-atlas-fix/probe-vorher.json`
→ rc=0; Beleg `~/games/.evidence/m11-render3d-voidcaller-atlas-fix/probe-nachher.json`:

| Check | Ergebnis |
|---|---|
| Reihe 3 sichtbar (alpha>0.5) | alle 4 Zellen fracGt127 > 0 |
| Reihe 3 bitgleich zu flip(Reihe 1) | PASS (Pixelvergleich) |
| Reihen 0–2 unverändert | PASS (sha1 je Reihe identisch zu Vorher) |

Sichtbeleg in-Szene: `~/games/.evidence/m11-render3d-voidcaller-atlas-fix/block29-block29-force-block29.png`
(Probe `scripts/m11-atlas-reabnahme-probe.mjs --blocks 29`, 300 Voidcaller-Instanzen sichtbar, 0 JS-Fehler,
**WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, rendererValid=true, kein SwiftShader**,
Beleg-JSON `probe-blocks-29-29.json`, pass=true).

Reviewer-Check K3: **PASS** (Belege oben, Commit-Scope sauber: nur Lane-Doku + Board). Nit, nicht blockierend:
`probe-nachher.json` nennt als `checkSource` die `probe-vorher.json` statt `probe-fix-vorher.json` —
in den Belegen widerspruchsfrei (Reihen-0–2-Sha1s passen), ohne Auswirkung.

## K4 — art-director-Sichtcheck + Sammelscan (#19710)

- art-director-Subagent: Kontaktbogen facing 0/3/7 → **PASS, Note 4,5** (auslieferungsreif).
  - Kontaktbogen `~/games/.evidence/m11-render3d-voidcaller-atlas-fix/voidcaller-kontakt-f0-f3-f7-4x.png`:
    12 Zellen alle belegt/fullyständig, facing 3/7 sauber gespiegelt (Kapuzenschattierung, Hände, Gesichtssaum plausibel),
    keine leeren/schwarzen Zellen, keine Doppelkonturen.
  - Pixelverifikation gegen Worktree-Atlas: Reihe 3 = flip(Reihe 1) geometrisch exakt, Maximaldifferenz 1/255 pro Kanal
    (Rundung, für Alpha-Test-Billboards irrelevant), kein Versatz; Reihen 0–2 unangetastet; Palette eingehalten
    (Roben-Rampe nightDeep/night/nightMid/nightSlate aus src/palette.ts); sheet.json-Herleitung konsistent.
  - In-Szene block29 (300 Instanzen): Voidcaller als klare Silhouetten erkennbar, Lesbarkeit im Chaos gut.
- `--scan-all` über alle `public/v2/enemies/*/atlas.png` (leere Reihen): **0 Funde** — kein weiterer
  Block/Typ mit komplett leerer Reihe (Beleg `~/games/.evidence/m11-render3d-voidcaller-atlas-fix/scan-all-atlanten.json`).
  → **kein Sammelbefund** in `/home/ai/games/.dispatch/requests.md` nötig (Voidcaller war der einzige Fall).
