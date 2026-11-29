# Lane m11-worldgen-prop-determinism (W1-Fortsetzung)

Ziel: deterministische Requisiten-Platzierung härten — gleicher Seed → byte-identische
Prop-Listen (Positionen/Tier/Variante), Dichte-Obergrenzen pro Chunk, keine Props auf
Wasser (begehbar-Maske respektieren). Karten: #16106 (K1 noise), #16107 (K2 props),
#16108 (K3 Tests). Dateien (Disponent): src/worldgen/props.ts, src/worldgen/noise.ts,
src/worldgen/props.test.ts (+ neu src/worldgen/noise.test.ts, unclaimed), docs/lanes/…, .lane-done.

## K1 — noise.ts Grenzfälle deterministisch (#16106)

- Befund (Probe, einmalig): `fbm(x, y, seed, 0)` und `fbm(..., -3)` lieferten **NaN**
  (norm = 0 → 0/0). Fix: `octaves` wird deterministisch auf `max(1, octaves|0)` geklemmt;
  bestehendes Verhalten für octaves ≥ 1 unverändert (terrain-Output bleibt bytegleich).
- Negativ-Koordinaten: hash2/valueNoise sind bereits deterministisch (Math.imul/floor),
  kein Sprung an x=0/y=0; jetzt per Tests gepinnt.
- Chunk-Grenzen: geteilte Kanten von generateChunk(-1,0)/(0,0)/(0,-1) sind bitidentisch
  (Höhenpuffer-Spalten/Zeilen), fbm stetig über die Kante y=32 — per Tests belegt.
- Neu: `src/worldgen/noise.test.ts` (4 Fälle: hash2 negativ/Int32-Grenzen, valueNoise
  Stetigkeit an der Null-Linie, fbm-NaN-Grenzfall, Kanten-Nahtlosigkeit).
- Beleg: `npx vitest run src/worldgen/noise.test.ts src/worldgen/terrain.test.ts` → 13 passed.

## K2 — props.ts Dichte-Cap + stabile Sortierung (#16107)

(folgt)

## K3 — props.test.ts erweitern (#16108)

(folgt)
