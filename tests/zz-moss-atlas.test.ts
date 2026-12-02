import { describe, it } from "vitest";
// @ts-ignore
import { writeFileSync, mkdirSync } from "node:fs";
// @ts-ignore
import { homedir } from "node:os";
// @ts-ignore
import { join } from "node:path";
import { makeSpriteAtlas, SPRITE_CELL } from "../src/worldgen/preview/textures";

describe("tmp atlas inspect", () => {
  it("dump", () => {
    const a = makeSpriteAtlas();
    mkdirSync(join(homedir(), "tmp"), { recursive: true });
    for (const sprite of [12, 13]) {
      const ox = sprite * SPRITE_CELL;
      const lines: string[] = [];
      let minX = 999, maxX = -1, minY = 999, maxY = -1, n = 0;
      for (let y = 0; y < SPRITE_CELL; y += 2) {
        let row = "";
        for (let x = 0; x < SPRITE_CELL; x += 2) {
          const o = (y * a.width + ox + x) * 4;
          const al = a.data[o + 3];
          if (al > 0) {
            n++;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
          row += al > 0 ? "#" : ".";
        }
        lines.push(row);
      }
      writeFileSync(join(homedir(), "tmp", `moss-${sprite}.txt`), lines.join("\n"));
      writeFileSync(join(homedir(), "tmp", `moss-${sprite}-cell.txt`), `sprite ${sprite} n=${n} bbox x${minX}..${maxX} y${minY}..${maxY}\n`);
      // count edges touching cell border
      let border = 0;
      for (let y = 0; y < SPRITE_CELL; y++)
        for (let x = 0; x < SPRITE_CELL; x++) {
          const o = (y * a.width + ox + x) * 4;
          if (a.data[o + 3] === 0) continue;
          if (x === 0 || y === 0 || x === SPRITE_CELL - 1 || y === SPRITE_CELL - 1) border++;
        }
      writeFileSync(join(homedir(), "tmp", `moss-${sprite}-border.txt`), `borderPx=${border}\n`);
    }
  });
});
