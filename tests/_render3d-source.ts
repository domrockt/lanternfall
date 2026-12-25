/** Gesamtquelle des Renderer-Entries (main.ts + app-Module) fuer Quell-Audits. */
// @ts-ignore — Node-Typen nicht installiert
import { readFileSync, readdirSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import path from "node:path";

export function render3dMainSource(): string {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/render3d");
  const main = readFileSync(path.join(dir, "main.ts"), "utf8");
  const appDir = path.join(dir, "app");
  const order = ["profile", "shared", "context", "boot", "resolution", "cameraSetup", "lighting", "world", "figures", "effects", "hud", "input", "debugApi", "loop"];
  const files = readdirSync(appDir).filter((f: string) => f.endsWith(".ts"));
  files.sort((a: string, b: string) => {
    const ia = order.indexOf(a.replace(/\.ts$/, ""));
    const ib = order.indexOf(b.replace(/\.ts$/, ""));
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return [main, ...files.map((f: string) => readFileSync(path.join(appDir, f), "utf8"))].join("\n");
}
