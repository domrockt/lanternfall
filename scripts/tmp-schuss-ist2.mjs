import { createRequire } from "node:module";
import { join, resolve } from "node:path";
const REPO = resolve(import.meta.dirname, "..");
const require = createRequire(join(REPO, "package.json"));
const vite = await import(require.resolve("vite"));
const srv = await vite.createServer({ root: REPO, configFile: join(REPO, "vite.config.ts"), logLevel: "silent", server: { middlewareMode: true } });
const { createSimBindSource } = await srv.ssrLoadModule("/src/render3d/simSource.ts");
const { setGameView } = await srv.ssrLoadModule("/src/config.ts");
setGameView(1280, 720, 1);
for (const id of ["flail", "frost", "storm"]) {
  const src = createSimBindSource(90210, { combat: "player" });
  src.chestRewardTarget = { getBuild: () => ({ weapons: [{ id, level: 8, timer: 0 }], passives: [] }), setBuild: () => {} };
  src.stepTick();
  let minD = 1e9;
  for (let t = 0; t < 1200; t++) {
    src.stepTick();
    for (const e of src.entities) if (e.alive) minD = Math.min(minD, Math.hypot(e.x - src.px, e.y - src.py));
    if ((t + 1) % 300 === 0) console.log(id, (t + 1) / 60, "s enemies", src.entities.filter(e => e.alive).length, "minD", minD.toFixed(0), "kills", src.kills, "look", src.lookX, src.lookY);
  }
}
await srv.close();
