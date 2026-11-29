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

## K2 — Entkopplung in mockSim.ts (Commit cdd22c9d)

- **Neuer expliziter Debug-Export** `debugCreateMockSource(count?, seed?)`: die einzige
  sanktionierte Art, Mock-Quellen außerhalb von Tests zu erzeugen (Debug-Pfade, Mess-Probes).
- **`createMockSource` ist `@deprecated`** (Restpfad NUR für den belegten main.ts-Fallback
  `injected ?? createMockSource()`): warnt einmalig laut per `console.warn`, damit stille
  Mock-Nutzung im Log sichtbar wird. Kein Throw — der Entry soll nicht brechen, bevor der
  main.ts-Folge-Job den Pfad entfernen kann.
- **Toter Code entfernt:** `MOCK_PROP_COUNT` (nie gelesen), `MOCK_ENEMY_TYPES` (nie gelesen).
- SimSource-Interface, `SimView`, `createMockEnemies`, `advanceMockSim`, `mulberry32`-Export
  (wird noch von terrain.ts/props.ts importiert) unverändert → SimBindSource-Pfad bitgleich.

## K3 — Test-Pins + Probe (Commit cf271f64)

`tests/render3d-mocksim-exit.test.ts` — 10 Pins, u. a.:

1. mockSim.ts hat **keinen `export default`** (Mock nie still erreichbar).
2. `@deprecated`-Marker + Einmal-`console.warn` feuert; Debug-Parität:
   `debugCreateMockSource()` erzeugt mit gleichem Seed **bitgleiche** SoA-Arrays wie
   `createMockSource()` (Messwerte bleiben vergleichbar).
3. **Import-Scan** über alle `src/render3d/*.ts`: nur `main.ts` erzeugt Mock-Quellen, und
   dort genau EINE Stelle (der dokumentierte Fallback-Ausdruck). Jeder neue Konsument fällt.
4. `simSource.ts` (echte Sim-Kette) hängt nur per `import type` an mockSim — keine
   Runtime-Abhängigkeit des echten Pfads vom Mock.
5. K2-Entsorgungen (MOCK_PROP_COUNT/MOCK_ENEMY_TYPES) kommen nicht zurück.
6. SimBindSource unberührt: kind=sim, REAL-Label, Tick läuft (simView.tick=2 nach 2 Ticks).

`scripts/m11-mocksim-exit-probe.mjs`: statische Probe (gleiche Checks ohne Vitest) + läuft
den Pin-Test mit; **rc=0** belegt die Abnahme (`node scripts/m11-mocksim-exit-probe.mjs`
→ `PROBE PASS (0 Fehler)`).

Test-/Build-Belege: `npm run build` grün; `npx vitest run` auf
mocksim-exit/sim-bind/hero-bind/simsource-elite = 42/42 PASS.
Vollsuite: 3579 PASS, 1 pre-existing FAIL `tests/bog-rat-toad-proc.test.ts`
(Dreiecksbudget toad) — **auch ohne meine Änderungen rot** (per `git stash` verifiziert),
fremde Area (m11-proc-anim), nicht durch diese Lane verursacht.

## K4 — Rest-Verweise und Folge-Job-Vorschläge (disjunkt, eigene Lanes)

1. **main.ts-Fallback entfernen** (Datei belegt, deshalb NICHT hier): Nach dem Merge den
   Pfad `src/render3d/main.ts:161` entschärfen — Vorschlag: `injected ?? debugCreateMockSource()`
   nur bei ausdrücklichen Debug-Flag (z. B. `?mock=1`), sonst hartes `throw new Error(...)`
   bzw. gar keine Quelle (Entry verweigert Start ohne `?sim=bind`). Danach die zwei Pins in
   `tests/render3d-sim-bind.test.ts:57-60` mitziehen (heute pinnen sie den Fallback noch
   EIN — dort `expect(main).toContain("createMockSource()")` streichen bzw. auf
   `debugCreateMockSource` umstellen) und die Test-Whitelist in
   `tests/render3d-mocksim-exit.test.ts` (Pin 3) leeren.
2. **PRNG-Doppelung auflösen** (terrain.ts/props.ts, fremde Area): `mulberry32`-Importe in
   `src/render3d/terrain.ts:15` + `src/render3d/props.ts:12` auf `../logic/rng` umstellen,
   danach `mulberry32` aus mockSim.ts entfernen (wäre dann toter Export).
3. **Label-Pflege nach 1:** `createMockSource`-Label „MOCK (fallback)“ heißt nur noch im
   Debug-Kontext sinnvoll — mit dem main.ts-Folge-Job auf „MOCK (debug)“ ändern und den
   Pin in render3d-sim-bind.test.ts anpassen.

Karten: #19039 (K1) · #19040 (K2) · #19041 (K3) · #19042 (K4).

