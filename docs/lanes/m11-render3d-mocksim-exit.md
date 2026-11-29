# Lane m11-render3d-mocksim-exit

Ziel: Die echte Sim-Kette (`SimBindSource`, `?sim=bind`) ist die alleinige Quelle des
3D-Protos. Der Mock (`src/render3d/mockSim.ts`) darf nicht mehr still als Rückfallquelle
dienen. Karten: K1 Befund → K2 Entkopplung → K3 Test-Pins → K4 Doku/Folge-Jobs.

## K1 — Befund: welche Pfade füllen den Renderer heute noch aus mockSim?

Stand 29.11.2026 (main @ 303eb16a, Worktree `m11-render3d-mocksim-exit`):

### Mock-Erzeugung (SimSource-Instanzen)

| Pfad | Stelle | Art |
|---|---|---|
| `src/render3d/main.ts:161` | `const source: SimSource = injected ?? createMockSource();` | **stiller Fallback** — ohne `?sim=bind` läuft der 3D-Entry still auf dem Mock. EINZIGER Mock-Erzeugungs-Konsument in `src/`. `main.ts` ist laut Disponent belegt (Merge läuft) → bleibt bewusst UNBERÜHRT, Folge-Job siehe unten. |
| `tests/render3d-sim-bind.test.ts:17,38` | `createMockSource()` | legitim: testet den Mock-Vertrag selbst (kind/label/advance) — explizite Nutzung, kein stiller Pfad. |
| `tests/render3d-sim-bind.test.ts:57-60` | Roh-Text-Pin auf `main.ts` | Pin dokumentiert aktuell sogar den Fallback (`expect(main).toContain("createMockSource()")`) — muss beim Folge-Job (main.ts-Entscharfung) mitgeändert werden. |

### Nur-Typ/Formel-Verweise (keine Mock-Erzeugung, unkritisch)

- `src/render3d/simSource.ts:58` — `import type { SimSource } from "./mockSim"` (nur Typ, keine Runtime-Abhängigkeit vom Mock).
- `src/render3d/billboards.ts:18` — `import type { SimView }` (SoA-Feldform; Schnittstelle, kein Mock).
- `src/render3d/hero.ts:155`, `src/render3d/simSource.ts:159/167/173`, `tests/render3d-hero-bind.test.ts:45` — Kommentar-/Doku-Verweise.
- `scripts/m11-render3d-bridge-probe.mjs:11-12` — Kommentar.

### Nebenfund: PRNG-Doppelung

- `src/render3d/terrain.ts:15` und `src/render3d/props.ts:12` importieren `mulberry32` **aus mockSim.ts**, obwohl `src/logic/rng.ts:19` dieselbe Funktion besitzt. Kein Mock-Verhalten, aber eine unnötige Kopplung Renderer-Dateien → mockSim. Folge-Job (nicht meine Area): Import auf `../logic/rng` umstellen, danach `mulberry32`-Export in mockSim.ts entfernen.

### Toter Code in mockSim.ts (K2 entsorgt)

- `MOCK_PROP_COUNT` — Export ohne einzigen Nutzer (props.ts hat eigenes `PROP_SEED`).
- `MOCK_ENEMY_TYPES` — Export ohne einzigen Nutzer (Ring-Typen in `createMockEnemies` hart verdrahtet).

### Fazit

Der einzige noch lebende stille Mock-Pfad ist der Fallback in `main.ts:161`. Alles andere
sind Typ-Importe, Testnutzung oder Kommentare. K2 entschärft mockSim.ts (Debug-only-API +
Deprecation), K3 pinnt das; der main.ts-Edit selbst ist der disjunkte Folge-Job (K4).
