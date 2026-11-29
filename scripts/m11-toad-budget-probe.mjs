// m11-toad-budget-probe — Ist-Dreiecksumme je Rezept gegen deklariertes Budget (einmalige Ist-Messung, 2026-11-29).
// Nutzt exakt die Test-Logik aus tests/bog-rat-toad-proc.test.ts:17 (TRI_PER_SHAPE, Summe über r.parts).
import { readFileSync } from "node:fs";

const TRI_PER_SHAPE = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["assets/recipes/enemies/toad-prop.json"];

for (const f of files) {
  const r = JSON.parse(readFileSync(f, "utf8"));
  const parts = {};
  let triSum = 0;
  for (const p of r.parts ?? []) {
    parts[p.shape] = (parts[p.shape] ?? 0) + 1;
    triSum += TRI_PER_SHAPE[p.shape] ?? 0;
  }
  const ok = triSum <= r.triangleBudget;
  console.log(
    `${f}: parts=${JSON.stringify(parts)} triSum=${triSum} budget=${r.triangleBudget} -> ${ok ? "OK" : "ÜBERSCHREITUNG"} (Differenz ${triSum - r.triangleBudget})`
  );
}
