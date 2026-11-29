# Lane m11-render3d-billboards-ublocks-fix

**Ziel:** P9-Blocker aus `~/games/.dispatch/requests.md` (Bedarfsmeldung Lane
m11-render3d-sprites-shadow-fix): `BILLBOARD_FRAG` in `src/render3d/billboards.ts`
enthielt `uniform float uBlocks;` **doppelt** (Zeilen ~370/371, eingeführt in
82ff74a2, Lane m11-render3d-billboard-licht-zielbild). Der Fragment-Shader
kompilierte nicht (`uBlocks : redefinition`, Shader-Fehler in der GLSL-Diagnose)
→ **Billboards waren auf main unsichtbar.** Das verdeckte jede Optik-Abnahme
(Zielbild-Bänder, Größen-Korridore) und machte die Billboard-Ketten
(humanoid16-rebind, simsource-humanoid-spawn) untestbar.

## Karten

| # | Karte | Ergebnis |
|---|---|---|
| #20551 | Shader-Duplikat entfernen | Genau 1 der 2 identischen `uniform float uBlocks;`-Zeilen gelöscht; `git diff src/render3d/billboards.ts` = 1 deletion, bitgleich sonst. `npx tsc --noEmit` rc=0, Build grün, billboard-atlas-Test 14/14. |
| #20552 | Probe `scripts/m11-ublocks-fix-probe.mjs` | Vorher/Nachher gemessen (s. u.), PASS=false → true. |
| #20553 | Test `tests/render3d-billboards-compile.test.ts` | Pin: `uBlocks` genau 1× (Regex-Count), **jede** Uniform höchstens 1× (redefinition-Schutz), GLSL-Smoke (main(), Klammerbalance, varyings eindeutig). 3/3 grün; `npm test` 360 Dateien / 3821 Tests grün. |
| #20554 | Game-Screenshot + Doku | `shots/abnahme/m11-ublocks-after-game.png` (Sichtprüfung: Gegner-Billboards sichtbar), diese Doku. |

## Messung (Probe, headless Intel-iGPU — kein SwiftShader)

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(Aufnahme via `?sim=bind&res=host&probe=1`, Pixel-Readback MIT/OHNE
Billboard-Mesh → Differenz-Pixel = sichtbare Billboard-Fläche.)

| Kriterium | Vorher (Duplikat) | Nachher (Fix) |
|---|---|---|
| Shader-Compile-Fehler | > 0 (redefinition) | **0** |
| Billboard-Instanzen (mesh.count) | 1024 | 1024 |
| Sichtbare Billboard-Pixel | **0** | **34 071** (erster Lauf: 35 421) |
| Probe-PASS | false | **true** |

Belege (im Repo, Abnahme): `shots/abnahme/m11-ublocks-before.json`,
`shots/abnahme/m11-ublocks-after.json`, `shots/abnahme/m11-ublocks-after-game.png`.
Sichtprüfung after-game (2× nearest vergrößert): Gegner-Billboards (Hound-Klasse)
rund um den Spieler im Laternenlicht sichtbar, HUD + Statuszeile
„sim REAL (bound, seed=90210) | 1024 enemies", 0 JS-Fehler.

## Offene Punkte

- Keine. Der Blocker ist behoben; die wartenden Billboard-Ketten
  (humanoid16-rebind, simsource-humanoid-spawn) können ihre Optik-Abnahmen
  wieder auf sichtbaren Billboards fahren.
- Probe-Skript bleibt als Werkzeug im Repo (`scripts/m11-ublocks-fix-probe.mjs`,
  1 Edit-Iteration nach Erstfassung: `--shot`-Option für den Bild-Beleg).
