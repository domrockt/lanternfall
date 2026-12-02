/**
 * Live-Radius der Direktwaffen (Lane m11-render3d-vfx-bind-frost-flegel K1).
 *
 * WARUM: Das Boden-Decal von Frostnova/Kettenflegel soll den HITBOX-Radius der
 * aktuellen Stufe zeigen (Briefing: `world_radius_px` → Waffenradius je Stufe,
 * SSOT `src/data/weapons.ts`, `Datei:Zeile` K0). Der Radius entsteht in der Sim
 * (`BindWeapon.radius`, inkl. Passiv-Flächenbonus) — der Render-Pfad kannte
 * bisher nur die Waffen-Id.
 *
 * Der Live-Schuss (`main.ts:feedLiveWeaponVfx` → `fx.spawnWeaponFx`) ist in
 * dieser Lane FREMD geclaimt (`src/render3d/main.ts`, Lane
 * m11-render3d-grasebene-einbau; `.dispatch/requests.md`). Deshalb reist der
 * Wert nicht über main.ts, sondern über diese Mini-Registry: der Sim-Pfad
 * schreibt ihn beim Schuss (`simSource.ts:spawnShotVisual`), die Decal-Ebene
 * liest ihn beim Spawn (`fx.ts:spawnGroundWeaponFx`). Kein three-Import, keine
 * Allokation im Hot-Path (flaches Objekt, Werte sind Zahlen).
 *
 * Bewusst KEIN `three`/DOM-Import: die Datei bleibt sim-nah testbar.
 */

/** Aktueller Hitbox-Radius je Waffen-Id in v1-Pixeln (0 = unbekannt). */
const liveRadiusPx: Record<string, number> = Object.create(null);

/** Sim-Pfad: Radius des gerade gefeuerten Schusses veröffentlichen. */
export function setLiveWeaponRadiusPx(weaponId: string, radiusPx: number): void {
  if (!(radiusPx > 0)) return;
  liveRadiusPx[weaponId] = radiusPx;
}

/** Render-Pfad: zuletzt gefeuerter Radius der Waffe (0 = noch kein Schuss). */
export function liveWeaponRadiusPx(weaponId: string): number {
  const r = liveRadiusPx[weaponId];
  return typeof r === "number" && r > 0 ? r : 0;
}

/** Tests/Probe: Registry leeren (deterministischer Start). */
export function resetLiveWeaponRadiusPx(): void {
  for (const k of Object.keys(liveRadiusPx)) delete liveRadiusPx[k];
}
