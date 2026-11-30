# Lane m11-render3d-post-frost-ew-lesbarkeit (Versuch 3)

**Auftrag (Briefing):** Frost- und Ewigkeits-Effekte im FINALEN Spielbild (nach
post.ts-Chroma-Kompression) lesbar machen, ohne gepinnte Gates zu fälschen. Hebel
AUSSCHLIESSLICH in `src/render3d/post.ts` (Chroma-Kompressions-/Sättigungskurve).
Karten: #24057 K1 Vorher · #24058 K2 Fix · #24059 K3 Erhalt · #24060 K4 Abnahme.
Belege: `~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/`.

---

## K1 — Vorher: Spielbild-Kontaktbogen + Probe (Karte #24057)

**Probe** `scripts/m11-post-frost-ew-probe.mjs --tag vorher` (Deckglas des frozen
fx-shapes-Harness, identische Kern-Chroma-Metrik; Spiel-Kamera Zielszene; BELEG:
`~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/m11-post-frost-ew-vorher.json`):

- Renderer **Mesa Intel(R) Graphics (RPL-S)**, rendererValid true, 0 JS-Fehler (kein SwiftShader).
- Instanz-Farbe (= Shader-Quelle NACH dem fx-Tint-Push): frost 0.28 / ew 0.28 / soul 0.067.
- **Gerendertes Kern-Chroma nach post.ts-Encode:** frost **0.1996** (Hue 202°) ·
  eternal_winter **0.1598** (Hue 198°) · soul_beacon 0.1104 (Hue 189°). Near-White 0 %.
- Vergleich Briefing-Pins (Stand nach palette-kuehl-chroma): frost 0.2064 / ew 0.1451 /
  soul 0.0895 — gleiche Größenordnung (kleine Drift aus zwischenzeitlichen Merges).

**Kontaktbogen (git):** `shots/abnahme/m11-post-frost-ew-{frost,eternal_winter,soul_beacon}-vorher.png`
(300×300-Crops aus der Spiel-Kamera). Sichtprüfung K1: Hue richtig (Eisblau/Cyan), aber
die sichtbaren Flächen — frost-Strahlen-Glow und ew-Scherbenflächen — lesen sich
grau-weiß/kaum gesättigt. Soul_beacon (Referenz, AD 4/5) liest sich klar cyan.

### AD-Begründung aus beiden Vorgänger-Lane-Dokus (zitiert)

**m11-palette-kuehl-chroma.md (K4, AD-Stichproben R1/R2):**

> „AD-Stichprobe Runde 1: FAIL (frost 3 / ew 3.5 / soul 4) — Befund: **der sichtbare Glow
> (Falloff/Bloom) wäscht die Farbe aus**, der Kern-Chroma-Wert allein bildet Lesbarkeit
> nicht ab."

> „Runde 2: weiterhin FAIL — frost 3.5 / eternal_winter 3 / soul_beacon 4 (Referenz,
> unverändert PASS). **Richtung stimmt, Sättigung der grossen Flächen reicht der
> AD-Lesung noch nicht.**"

> „**Der begrenzende Faktor ist die Chroma-Kompression in `post.ts`** (fremder Claim,
> DRAUSSEN laut ABGRENZUNG): gemessen an der gleichen Pipeline rendert soul_beacon
> Quelle 0.067 → 0.104 (post-Chroma-Floor hebt DIMME Glows an), während ew Quelle
> 0.28 → nur 0.145 rendert und frost 0.28 → 0.206 — post staucht die Chroma-Spanne
> und komprimiert helle/grosse additive Flächen zur Neutralton-Seite (Schatten-Band +
> Grade-Knee aus boden-post-lichtkreis/post-dim-glow)."

**m11-render3d-post-kuehl-bodenlicht.md (Offene Punkt 2):**

> „**frost/eternal_winter sichtbare Türkis-Wirkung (AD 2/3, delegiert):** Glow-/Flocken-
> Tint und Scherben-Kern-Flächenfarbe — Job m11-palette-kuehl-chroma (palette.ts/fx.ts/
> weaponsVfx.ts, fremd); requests.md-Eintrag mit AD-Noten und Belegpfaden."

Diese Lane ist der geschlossene Kreis dieser Delegation: der fx-Tint-Pfad ist auf
Quell-Chroma 0.28 gepusht und gepinnt — der Rest ist die post.ts-Seite (hier).

**Ziel-Korridor (VOR dem Fix festgelegt):** AD-Re-Abnahme am Spielbild frost ≥ 4/5 UND
ew ≥ 4/5 (#24060); der Fix darf kein gepinntes Gate fälschen (#24059). Mess-Sonde für
Fortschritt: gerendertes Kern-Chroma frost/ew am gleichen Harness.
