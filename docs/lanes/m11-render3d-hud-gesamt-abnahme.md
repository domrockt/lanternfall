# Lane m11-render3d-hud-gesamt-abnahme — Grafik-Todo v2 3.6: HUD-Gesamt-Abnahme

Datum: 2026-11-30 · Worktree: `lf-lanes/m11-render3d-hud-gesamt-abnahme` ·
Branch: `m11-render3d-hud-gesamt-abnahme` · Grafik-Todo 3.6 (offen): „Boss-Banner, HUD,
Level-up-Panel im Pixelstil — Banner sichtbar; Gesamt-HUD-Abnahme offen".

## Ziel

Erste GESAMT-Abnahme des v2-HUD im echten Spielgeschehen: alle HUD-Elemente im
1280x720-Native-Frame + 960x540 — XP-Leiste, Level/Timer/Kills, HP, Waffen-Slots,
Icon-Zeile, Boss-Leiste + Banner, Level-up-Panel, Lesbarkeit vor dem Spielgeschehen.
Messen UND beheben (Fix-Erlaubnis: `src/render3d/hud.ts`).

## K1 Ist-Probe (`scripts/m11-hud-gesamt-probe.mjs`, Commit 84120e66)

Präzedenzen: ECHTE Zustände über die `?sim=bind`-Hooks (run-früh; Boss-Leiste via
`__lf3d.bosses.spawn(0)` = BossMirror-Echte-Quelle; Level-up-Panel via
`__lf3d.grantXp(9)` = Ereignisring, Muster m11-hud-levelup-probe). STAFFELTE Zustände
über das demoHudCoreState-Overlay (Präzedenz m11-render3d-hudboss-probe): announce
(echtes Fenster läge t ≥ 290 s, `BOSS_ANNOUNCE_LEAD_S`) und run-spaet (Kern-HUD ist in
ALLEN Modi die demoHudCoreState-Quelle, s. main.ts hudSource — Staging ändert also nur
die Demo-Werte, nicht die Quelle).

Beleg: `~/games/.evidence/m11-render3d-hud-gesamt-abnahme/hud-gesamt-probe.json` +
10 Shots (`shots/abnahme/m11-hud-gesamt-<zustand>-<format>.png`).

Messzahlen (10/10 Zustand×Format-Kombis PASS):

| Messgröße | Ergebnis |
|---|---|
| WebGL-Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, kein SwiftShader/llvmpipe |
| JS-Fehler | 0 (pageerror + console.error, beide Formate) |
| auditHudOps (fraktionale Kanten) | 0 in allen 10 Kombis |
| Glyph-Bänder (eine Pixelgröße, kein Mixel) | 0 Verstöße; Panel-Titel Skala 2 = v1-Vertrag (PixelText.setScale) |
| Gruppen-Kollisionen (Banner/Leiste/Panel vs. Kern-HUD) | 0 in allen 10 Kombis |
| Kontrast (WCAG-Ratio, Palette vs. gemessene Backdrop-Luminanz) | s. Matrix; Minimum 3,78 (Gate 3,0) |

## K2 Befund-Matrix je Element

Kontrast = WCAG-Ratio der Palettenfarbe gegen die gemessene Median-Luminanz der
Nicht-Text-Pixel im Text-Kasten (Methodik m10-menu-contrast-fixes). Gate 3,0.
Schadenszahlen: v2 render3d hat KEINE Damage-Number-Ebene — Treffer sind HIT-Blitz-
Billboards (`src/render3d/fx.ts`, `aux` = Schaden skaliert Intensität). Kriterium
„Damage-Numbers-Lesbarkeit vor HUD" ist gemappt auf HUD-Zonen-Kollisionsfreiheit
(0 Überlappungen, oben) + Sichtprüfung (HUD überdeckt Spielgeschehen nur in den
by-design-Platten).

| Element | Überlappung | Kontrast (1280/960) | Pixelstil | Urteil |
|---|---|---|---|---|
| XP-Leiste | 0 (Zone y8..12) | — (Fläche) | crisp, ganzzahlige Füllung | PASS |
| Level/Timer/Kills (Topline) | 0 | LV 13,5 · Timer 15,4 · KILL 10,3 | 7er-Glyphen, floor-Zentrierung | PASS |
| HP-Leiste + Label | 0 | HP-Label 11,2 | crisp | PASS |
| Icon-Zeile (18 SSOT-Icons) | 0 | — (Icons) | 16×16 ganzzahlig, Pitch 17 | PASS |
| Boss-Banner (Platte+Titel) | 0 vs. Kern-HUD | Titel auf Platte 8,3 | Platte 0.95, Glyphen 7 | PASS |
| Boss-Countdown | 0 | 5,3–6,4 (bone, ohne Platte, über Welt) | 7er-Glyphen | PASS |
| Boss-HP-Leiste (Blocks) | 0 | — (crimson auf ink) | 4-px-Blöcke + 1-px-Lücke, quantisiert | PASS |
| Level-up-Panel (Dim/Rahmen/Karten) | 0 solide Ops vs. Kern-HUD (Dim by design) | Titel 14,0 · Subtitel 4,5 · Name 13,9 · **Beschreibung 3,78 (Minimum)** | Skala-2-Titel, 7er-Glyphen, Icon 48 px | PASS |
| Damage-Numbers | nicht vorhanden (HIT-Billboard) | — | — | n/a (gemappt) |

Sichtprüfung der 10 Shots: Banner liest sich in beiden Formaten, verdeckt kein
Kampfgeschehen (nur Top-Band), Level-up-Panel dimmt das Spielgeschehen sauber
(v1-Vertrag), HUD-Kern bleibt hinter dem Dim lesbar erkennbar.

## K3 Fixes in src/render3d/hud.ts

**Ergebnis: keine hud.ts-Änderung durch Messbefunde nötig** — alle Gates
(Kollisionsfreiheit, auditHudOps, Mixel, Kontrast ≥ 3,0) sind in der Ist-Messung
bereits grün. Ehrlichkeit vor Fix-Zwang: erfundene Kosmetik-Edits wären Loop-Futter.

Verifikationslauf (K3-Abschluss, Stand ef611b1d): `npx tsc --noEmit` OK;
bestehende HUD-Verträge grün — 5 Dateien / 65 Tests
(render3d-hud-bind, -levelup-panel, -boss-banner, -icons, -safe-banner).

Beobachtungen (dokumentiert, keine hud.ts-Hebel):

1. **Boss-Leiste/Platte bleiben bei 236 px** (640er-Referenz-Cap) — auch im
   1280-Native-Frame. SSOT `bossBarGeometry` in `src/ui/hud-core.ts` (FREMD-Bereich,
   gepinnt in m10-Tests). Wirkt in den Shots lesbar; bei Wunsch nach Skalierung
   → Bedarf an die hud-core-Owner, NICHT hud.ts.
2. **Evo-Hint in v2 leer**: `demoHudCoreState` setzt `evolutionReady` nicht und die
   sim=bind-Quelle (main.ts hudSource) ebenfalls nicht → die Evo-Hint-Zone ist im
   Live-HUD stumm. Verkabelungs-Bedarf in `main.ts`/`simSource.ts` (tabu für diese
   Lane) → eingetragen in `.dispatch/requests.md`.
3. **Level-up-Panel-Beschreibungen**: Kontrast-Minimum 3,78 (mist auf nightMid) —
   über Gate, kein Handlungsbedarf; als Grenzwert im Test gepinnt (K4).

## K4 Tests

`tests/render3d-hud-gesamt.test.ts` (neu): Layout-Rechtecke der Gruppen über
`hudAnchorBoxes`/`bossBarGeometry`/`levelupPanelViewModel`, Kollisionsfreiheit
Banner/Leiste/Panel vs. Kern-HUD (gespiegelt aus der Probe-Klassifikation, rein),
Kontrast-Bänder über Palette-Luminanz (Gate 3,0, Grenzfälle gepinnt). Bestehende
HUD-Tests (hud-bind, hud-levelup-panel, hud-boss-banner) bleiben unverändert grün.

## K5 Abnahme

art-director ≥ 4/5 gegen „HUD liest sich, stört das Spielgeschehen nicht",
Vorher/Nachher-Shots. (Ergebnis unten ergänzt.)

## Offene Punkte

- s. Beobachtungen 1–2 (Fremd-Bedarfe, Meldepflicht erfüllt über requests.md).
