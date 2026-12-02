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
