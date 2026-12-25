import { describe, expect, it } from "vitest";
// @ts-ignore
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";

declare const __dirname: string;

describe("v3 sauberes 3D: Post-Pfad ohne Pixel-Look", () => {
  const postSrc = readFileSync(resolve(__dirname, "../src/render3d/post.ts"), "utf8");
  it("nutzt ACES/OutputPass und keinen Paletten-LUT/Bayer-Dither mehr", () => {
    expect(postSrc).toContain("ACESFilmicToneMapping");
    expect(postSrc).toContain("OutputPass");
    expect(postSrc).not.toContain("bayer4");
    expect(postSrc).not.toContain("lutSnap");
    expect(postSrc).not.toContain("NearestFilter");
  });
});
