/**
 * scripts/m11-vignetten-legacy-probe.mjs — Lane m11-worldgen-vignetten-legacytest (K3).
 *
 * Werkzeug, kein Deliverable: druckt die Summen-Gleichheit der Konsistenz-Pinne aus
 * src/worldgen/props.test.ts ("Platzierung pro Chunk und Feld sind konsistent") für
 * beide Options-Varianten ({vignettes:false} und {vignettes:true}) als JSON.
 * rc=0 = konsistent, rc=1 = Inkonsistenz gefunden.
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen (feste Substeps, lastunabhängig):
 *   node scripts/m11-vignetten-legacy-probe.mjs
 *
 * Vor dem Vignetten-Merge ignorieren placeProps/placePropsForChunk das 4. Argument
 * (siehe JSON-Feld "arity") → beide Varianten fallen identisch aus. Nach
 * merge-m11-render3d-vignetten-platzierung pinnen beide Seiten dieselben expliziten
 * Optionen (wenn eine der Funktionen opts honoriert, unterscheiden sich die Varianten
 * und der Probe meldet eine evtl. API-Asymmetrie als rc=1).
 *
 * Ergebnis: ~/games/.evidence/m11-worldgen-vignetten-legacytest/k3-probe.json
 */
import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import process from "node:process";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const OUT_DIR = resolve(homedir(), "games/.evidence/m11-worldgen-vignetten-legacytest");

const server = await createServer({
  root: ROOT,
  server: { middlewareMode: true },
  logLevel: "error",
});

try {
  const { generateChunks } = await server.ssrLoadModule("/src/worldgen/terrain.ts");
  const { placeProps, placePropsForChunk } = await server.ssrLoadModule("/src/worldgen/props.ts");
  const { RUINS_SET } = await server.ssrLoadModule("/assets/world/ruins-set.ts");
  const { MOOR_SET: moor } = await server.ssrLoadModule("/assets/world/moor-set.ts");

  const field = generateChunks(-1, -1, 3, 3, 4242);
  const variants = [{ vignettes: false }, { vignettes: true }];

  const report = {
    lane: "m11-worldgen-vignetten-legacytest",
    field: { chunks: field.length, seed: 4242 },
    arity: { placeProps: placeProps.length, placePropsForChunk: placePropsForChunk.length },
    sets: [],
    consistent: true,
  };

  for (const set of [moor, RUINS_SET]) {
    const entry = { set: set.props?.[0]?.id ? set.props.map((p) => p.id).join("+") : "set", variants: [] };
    for (const opts of variants) {
      const perChunk = field.map((c) => placePropsForChunk(c, 11, set, opts).length).reduce((a, b) => a + b, 0);
      const fieldTotal = placeProps(field, 11, set, opts).length;
      const equal = perChunk === fieldTotal;
      entry.variants.push({ opts, perChunkSum: perChunk, fieldTotal, equal });
      // Vertrag (merge-m11-render3d-vignetten-platzierung): Vignetten sind feldweit —
      // placePropsForChunk ohne opts.field lässt sie bewusst weg (props.ts,
      // placeVignettesForChunk). {vignettes:true} zählt zur Konsistenz nur, wenn die
      // Chunk-Seite Vignetten ohne Feld-Kontext tatsächlich honoriert; der Vignetten-Pfad
      // selbst ist in tests/worldgen-props-vignetten.test.ts gepinnt.
      const chunkHonorsVignettes =
        JSON.stringify(placePropsForChunk(field[4], 11, set, { vignettes: true })) !==
        JSON.stringify(placePropsForChunk(field[4], 11, set, { vignettes: false }));
      if (!equal && (opts.vignettes === false || chunkHonorsVignettes)) report.consistent = false;
      if (opts.vignettes === true) entry.chunkHonorsVignettes = chunkHonorsVignettes;
    }
    report.sets.push(entry);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(resolve(OUT_DIR, "k3-probe.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.consistent ? 0 : 1);
} finally {
  await server.close();
}
