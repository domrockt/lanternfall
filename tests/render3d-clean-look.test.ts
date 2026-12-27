import { describe, expect, it } from "vitest";
// @ts-ignore
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";

declare const __dirname: string;

describe("v3 sauberes 3D: Post-Pfad ohne Pixel-Look", () => {
  const postSrc = readFileSync(resolve(__dirname, "../src/render3d/post.ts"), "utf8").replace(/\/\/[^\n]*/g, "");
  it("nutzt ACES/OutputPass und keinen Paletten-LUT/Bayer-Dither mehr", () => {
    expect(postSrc).toContain("ACESFilmicToneMapping");
    expect(postSrc).toContain("OutputPass");
    expect(postSrc).not.toContain("bayer4");
    expect(postSrc).not.toContain("lutSnap");
    // K349 R2-R4 (e596825ac6): Tiefentextur des Schattenvergleichs braucht Nearest;
    // das ist kein Pixel-Look im Bild. Bild-Filter bleiben ohne NearestFilter.
    // K543: Auch die Schattenmaske traegt Tiefe in G; LINEAR filterte sie und
    // zerlegte Laternenschatten in Balken -> Nearest nur fuer dieses Tiefen-RT.
    const postSrcOhneTiefe = postSrc
      .replace(/depthTexture\.(min|mag)Filter = THREE\.NearestFilter;/g, "")
      .replace(/(min|mag)Filter: k543SchattenAlt\(\) \? THREE\.LinearFilter : THREE\.NearestFilter/g, "");
    expect(postSrcOhneTiefe).not.toContain("NearestFilter");
  });
});
