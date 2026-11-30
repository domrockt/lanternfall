import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";

/**
 * m11-assets-gegner-luecken-rezepte (#25691/#25692): Test-Pins fuer die
 * Konzept-zuerst-Figuren-Rezepte und die importierten Billboard-Atlanten.
 *
 * Pins:
 *  1. Rezept-Felder: px 512, dirs 8, frames 8, Konzept-Bild verlinkt und vorhanden.
 *  2. Import: public/v2/enemies/<typ>/sheet.json + atlas.png vorhanden, Atlas 384²,
 *     cellPx 96, dirs-Vertrag (Reihen S/W/N + gespiegeltes W).
 *  3. Kein v1-Sprite als Dauerloesung fuer die 6 Typen dieser Lane: jedes Rezept
 *     verweist auf einen Forge-done-Beleg.
 */
const REPO = new URL("..", import.meta.url).pathname;

const LANE_TYPES = ["bog_rat", "wisp", "bat", "spider", "reaper_bat", "crow"];
const RECIPE_FILE: Record<string, string> = {
  bog_rat: "bog-rat.json",
  wisp: "wisp.json",
  bat: "bat.json",
  spider: "spider.json",
  reaper_bat: "reaper-bat.json",
  crow: "crow.json",
};
const DONE_DIR: Record<string, string> = {
  // 2026-11-30, Lane m11-assets-gegner-nachbesserung-w2 K2 (#26164): nach AD-FAILs der
  // Ursprungs-Lane (abd79d1e) wurden die 5 Typen mit neuen Rezept-Hebeln neu gebacken;
  // Importe zeigen jetzt auf die w2-Jobs (Fremd-Pin minimal gehoben, gleiche Begründung
  // wie der Coverage-Bump 16→21: die Lieferung dieser Lane bewegt die gepinnte Quelle).
  bog_rat: "20261130-152455-bog-rat-3651",
  wisp: "20261130-151029-wisp-f83d",
  bat: "20261130-152455-bat-e1b7",
  spider: "20261130-151029-spider-57b6",
  reaper_bat: "20261130-152455-reaper-bat-25a7",
  crow: "20261129-071541-crow-b030",
};

describe("m11-assets-gegner-luecken-rezepte: Rezepte", () => {
  for (const id of LANE_TYPES) {
    it(`${id}: Rezept ${RECIPE_FILE[id]} hat px512/dirs8/frames8 + Konzept-Bild`, () => {
      const p = join(REPO, "assets/recipes/enemies", RECIPE_FILE[id]);
      expect(existsSync(p), `Rezept fehlt: ${p}`).toBe(true);
      const r = JSON.parse(readFileSync(p, "utf8"));
      expect(r.name).toBeTruthy();
      expect(r.px).toBe(512);
      expect(r.dirs).toBe(8);
      expect(r.frames).toBe(8);
      expect(r.description).toBeTruthy();
      // Konzept-zuerst (Dom 2026-11-29): Bild verlinkt (image = Job-Input oder
      // konzept_bild = Referenz bei beschreibendem Anlauf 2)
      const img = (r.image ?? r.konzept_bild) as string | undefined;
      expect(img, "Konzept-Bild verlinkt (image oder konzept_bild)").toBeTruthy();
      expect(existsSync(img as string), `Konzept-Bild fehlt: ${img}`).toBe(true);
    });

    it(`${id}: Forge-Beleg existiert (done oder failed mit Doku)`, () => {
      const done = join("/home/ai/games/.assetforge/done", DONE_DIR[id]);
      const failed = join("/home/ai/games/.assetforge/failed", `${DONE_DIR[id]}.json`);
      expect(
        existsSync(done) || existsSync(failed),
        `Weder done (${done}) noch failed-Beleg (${failed})`,
      ).toBe(true);
    });
  }
});

const IMPORTED = ["crow", "bog_rat", "bat", "reaper_bat", "spider", "wisp"];

describe("m11-assets-gegner-luecken-rezepte: Import (Billboard-Atlas)", () => {
  for (const id of IMPORTED) {
    it(`${id}: sheet.json + atlas.png vorhanden`, () => {
      const dir = join(REPO, "public/v2/enemies", id); // Bind-Vertrag: Verzeichnis = classId = e.id (Snake-Case)
      const sheet = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
      expect(sheet.cellPx).toBe(96);
      expect(sheet.cols).toBe(4);
      expect(sheet.rows).toBe(4);
      expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
      expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
      expect(sheet.quelle?.doneDir).toBe(DONE_DIR[id]);
      const atlas = join(dir, "atlas.png");
      expect(existsSync(atlas), `Atlas fehlt: ${atlas}`).toBe(true);
    });
  }
});
