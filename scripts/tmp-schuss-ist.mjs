import { createRequire } from "node:module";
import { join, resolve } from "node:path";
const REPO = resolve(import.meta.dirname, "..");
const require = createRequire(join(REPO, "package.json"));
const vite = await import(require.resolve("vite"));
const srv = await vite.createServer({ root: REPO, configFile: join(REPO, "vite.config.ts"), logLevel: "silent", server: { middlewareMode: true } });
const { createSimBindSource } = await srv.ssrLoadModule("/src/render3d/simSource.ts");
const { setGameView } = await srv.ssrLoadModule("/src/config.ts");
setGameView(1280, 720, 1);
const ids = ["ember", "flail", "frost", "thorn", "storm", "lantern"];
for (const id of ids) {
  const src = createSimBindSource(90210, { combat: "player" });
  src.chestRewardTarget = { getBuild: () => ({ weapons: [{ id, level: 8, timer: 0 }], passives: [] }), setBuild: () => {} };
  src.stepTick();
  const p = src.projectiles;
  const prev = new Uint8Array(600);
  const counts = new Map();
  let visualActive = 0, dashes = 0;
  for (let t = 0; t < 600; t++) {
    src.stepTick();
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      const was = prev[i] === 1;
      const now = q.active ? 1 : 0;
      if (now && !was) { counts.set(q.weaponId, (counts.get(q.weaponId) ?? 0) + 1); if (q.visual) visualActive++; }
      if (q.active && q.visual) dashes++;
      prev[i] = now;
    }
  }
  console.log(id, "enemies", src.entities.length, "spawns", Object.fromEntries(counts), "visualTicks", visualActive, "projLen", p.length);
}
await srv.close();
