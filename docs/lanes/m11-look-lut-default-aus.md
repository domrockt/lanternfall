# Lane m11-look-lut-default-aus — Paletten-LUT im Default AUS (`?lut=1` = Opt-in)

**Rolle:** engine-dev · **Kontrolle:** art-director
**Anlass:** `merge-m11-look-paletten-lut` ist am 02.12. als Fast-Path in main gelandet
(`2b19e2800`) — die Merge-Bedingung „Default `?lut=0`" wurde dabei **nicht** ausgeführt.
`resolveLutEnabled()` liefert ohne Query `true`, d. h. der nächste APK-Build hätte das
mit AD **2,0 / 2,5** benotete, flachere/grünere Bild ausgeliefert
(`docs/lanes/m11-look-paletten-lut.md`, Board #33961).

**Auftrag:** EIN Hebel — Default der LUT umdrehen. LUT-Term, Werte, Palette und
`post.ts` bleiben unangetastet; der LUT bleibt über `?lut=1` erreichbar.

---

## K0 — Vorher-Beleg auf main (Default-Frame vs. `?lut=1` vs. `?lut=0`)

### Messaufbau (fixiert VOR der Messung)

| Punkt | Festlegung |
|---|---|
| Echter Pfad | `src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1` (`+&lut=0/1`) |
| Auflösung | 1280×720 (`setResolution(1280,720)`), Welt-Canvas ohne HUD/DOM (Statuszeile + Overlay ausgeblendet) |
| Seed | `SIM_BIND_SEED` 90210 (Repo-Default, nicht gepatcht) |
| Determinismus | **synthetische rAF-/`performance.now`-Uhr im Browser**, exakt **900 Frames** je Variante → identische Sim-Kette je Ladung. Kontrolle: derselbe Default zweimal geladen ⇒ Diff **0,00 %** |
| Warum nicht `scripts/m11-look-lut-probe.mjs` | Echtzeit-rAF trifft je Ladung einen anderen Sim-Zustand (Vorprobe mit dem Werkzeug: **12,85 %** Diff zwischen zwei Läufen *identischer* Optik) — für „bitgleich" unbrauchbar. Darum Wegwerf-Messung `/home/ai/tmp/lut-ab.mjs` (kein Repo-Werkzeug, Claim-Regel; Werkzeug der Merge-Lane bleibt unverändert) |
| Metrik | `python3 ~/games/.tools/lookmetrics.py` (unverändert), Pixel-Diff `~/tmp/lut-diff.py` (pure stdlib) |
| Belege | `~/games/.evidence/m11-look-lut-default-aus/before-*.png|before.json` (+ Diff-JSONs im Lane-Log) |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader ✓ |
| Frame-Zustand | animTime **15,000 s**, `enemyCount` 1024, `drawCalls` 38, 0 JS-Fehler in allen 4 Läufen |

### Vorher-Zahlen (main `2b19e2800`, Welt ohne HUD, 1280×720)

| Variante | `__lf3dPost.lutOn` | palette_pct | luma_mean | focal | warm | green | steps | edge | flat_run |
|---|---|---|---|---|---|---|---|---|---|
| **Default (ohne Query)** | **1** | **100,0** | **52,4** | 1,11 | 4,6 | 78,4 | 3 | 2,4 | 45,4 |
| `?lut=1` | 1 | 100,0 | 52,4 | 1,11 | 4,6 | 78,4 | 3 | 2,4 | 45,4 |
| `?lut=0` | 0 | 0,0 | 55,8 | 1,18 | 4,9 | 5,2 | 5 | 1,4 | 0,0 |

Pixel-Diff (1280×720, alle Pixel):

| Paar | diffuse Pixel | Anteil | max Kanal-Diff |
|---|---|---|---|
| Default vs. Default (Kontrolle, zweite Ladung) | 0 / 921 600 | **0,00 %** | 0 |
| **Default vs. `?lut=1`** | 0 / 921 600 | **0,00 %** | 0 |
| **Default vs. `?lut=0`** | 921 587 / 921 600 | **99,9986 %** | 182 |
| `?lut=0` vs. `?lut=1` | 921 587 / 921 600 | 99,9986 % | 182 |

**Befund K0:** Der Default-Build von main fährt heute exakt die LUT-Optik
(Default ≡ `?lut=1`, bitgleich). Die LUT ist damit im ausgelieferten Pfad **an** —
und laut AD-Urteil 2,0/2,5 die falsche Optik (Luma 52,4 statt 55,8, green 78,4 %
statt 5,2 %, nur 3 statt 5 Wertstufen, flat_run 45,4 % — das „flache, grüne" Bild).
Der Abschaltpfad `?lut=0` ist technisch intakt und bitgleich erreichbar.

---

## K1 — Default-Flip (`src/render3d/paletteLut.ts`, Commit `066f9ea8d`)

```ts
export function resolveLutEnabled(search?: string): boolean {
  try {
    const q = search ?? (typeof location !== "undefined" ? location.search : "");
    return new URLSearchParams(q).get("lut") === "1";   // vorher: !== "0"
  } catch {
    return false;                                       // vorher: true
  }
}
```

- Nur diese eine Funktion geändert; LUT-Term, `uLutOn`, Werte, Palette und
  `post.ts` **unangetastet** (kein Notfall-Eingriff nötig: der Init-Pfad
  `post.ts:1443` liest bereits `this.lutEnabled` und hat kein hartes `true`).
- Vertragswechsel begründet im Code-Kommentar + Commit: Merge-Bedingung der Lane
  m11-look-paletten-lut, AD 2,0/2,5, `docs/lanes/m11-look-paletten-lut.md`.
- Alt-Test der Merge-Lane (`tests/m11-look-paletten-lut.test.ts`, „Default ist an")
  auf den neuen Vertrag gezogen — Assertion umgeschrieben, nicht gelöscht.

## K2 — Vertragstest (`tests/m11-look-lut-default-aus.test.ts`, Commit `4d434cd2a`)

7 Tests pinnen: `""`/`"?"` ⇒ **false**, `?lut=1` ⇒ **true** (auch in langer Query),
`?lut=0` ⇒ **false**, unbekannte Werte (`?lut=`, `?lut=true`, `?lut=on`,
`?lut=0&lut=1`) ⇒ **false**, `resolveLutEnabled()` ohne `location` ⇒ **false**;
zusätzlich Init-Guard: `uLutOn` startet aus `this.lutEnabled` (kein hartes `true`).
`npx tsc --noEmit` grün, `npm run build` grün, `npx vitest run` **6192 passed** (1 skipped).

---

## K3 — Nachher-Beleg (Default == `?lut=0` bitgleich, `?lut=1` erreichbar)

Messaufbau identisch zu K0 (900 synthetische Frames, Seed 90210, Welt ohne HUD,
1280×720, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`),
Stand **nach K1+K2**.

| Variante | `__lf3dPost.lutOn` | palette_pct | luma_mean | focal | warm | green | steps | edge | flat_run |
|---|---|---|---|---|---|---|---|---|---|
| **Default (ohne Query)** | **0** | 0,0 | **55,8** | 1,18 | 4,9 | 5,2 | 5 | 1,4 | 0,0 |
| `?lut=0` | 0 | 0,0 | 55,8 | 1,18 | 4,9 | 5,2 | 5 | 1,4 | 0,0 |
| `?lut=1` (Opt-in) | 1 | 100,0 | 52,4 | 1,11 | 4,6 | 78,4 | 3 | 2,4 | 45,4 |

Pixel-Diff (1280×720, alle 921 600 Pixel):

| Paar | diffuse Pixel | Anteil | Soll | Urteil |
|---|---|---|---|---|
| Kontrolle: Default vs. Default (2. Ladung) | 0 | 0,00 % | – | deterministisch ✓ |
| **Default vs. `?lut=0`** | 0 | **0,00 %** | 0,00 % | **PASS** (identischer Pfad) |
| **Default vs. `?lut=1`** | 921 587 | **99,9986 %** | > 5 % | **PASS** (LUT erreichbar) |
| Nachher-Default vs. Vorher-`?lut=0` | 0 | **0,00 %** | – | Default = LUT-freier Stand ✓ |

- **Draw-Calls/Frame 38 → 38 (+0)**, `enemyCount` 1024, animTime 15,000 s,
  **0 JS-Fehler** in allen 4 Läufen je Messreihe.
- Abnahme-Bilder in git: `shots/abnahme/m11-look-lut-default-aus-{vorher-lut-an,default,lut1}.png`
  (Welt ohne HUD). Vollbelege: `~/games/.evidence/m11-look-lut-default-aus/after-*.png|after.json`,
  Diff-Rohzeilen im Lane-Log.
