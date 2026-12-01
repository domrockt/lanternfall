/**
 * Lane m11-assets-enemies-forge-rest — K5: Coverage-Pin "Forge-Figuren je Gegnertyp".
 *
 * Dom-Auftrag (2026-11-30T07:50Z): alle 30 Gegnertypen als Forge-Figuren (512 px, 8 Richtungen),
 * keine v1-Sprites als Dauerlösung. Dieser Test pinnt die Coverage-Zahl: Anzahl der 30 Typen aus
 * src/data/enemies.ts, für die eine Forge-Figur mit dokumentierter Quelle existiert.
 *
 * Gedeckelt wird ein Typ als "mit Forge-Figur", wenn EINES gilt:
 *  a) public/v2/enemies/<id>/sheet.json trägt quelle.doneDir (gebundener 384²-Atlas aus einem
 *     Forge-done-Job abgeleitet, Lane m11-render3d-humanoid16-rebind), ODER
 *  b) public/v2/figures/<id>/<id>_albedo.png existiert (Forge-Figuren-Deliverable dieser Lane,
 *     Dateinamen wie die bestehende mira-Figur, 8 Richtungen × 8 Walk-Frames).
 *
 * VORHER-Wert (K1-Inventar, Commit 473dd317, Beleg ~/games/.evidence/m11-assets-enemies-forge-rest/
 * k1-inventar.json, Stand 2026-11-30T08:35Z): 15/30 —
 *   15 gebundene Humanoid-Atlanten mit dokumentierter Forge-Quelle,
 *   7 offene Humanoiden (cultist, ghoul, wraith, banshee, witchling, lich, voidcaller — Atlanten
 *     ohne urteilsbelastete/undokumentierte Quelle bzw. FAIL-Runde-2),
 *   14 Proc-Props ohne Forge-Sheet (bog_rat, wisp, mudling, crow, toad, bat, slime, wolf, spider,
 *     bomber, treant, horror, centipede, reaper_bat) + Moorkönigin als v1-Bridge (Boss, nicht in
 *     den 30).
 *
 * Bindung selbst ist NICHT Teil dieser Lane (billboards.ts fremdgeclaimed) — dieser Test pinnt nur
 * die verfügbaren Forge-Figuren; das Bindungs-Job schneidet die Disponentin nach dem Merge.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import { ENEMY_LIST } from "../src/data/enemies";

/** Nachher-Wert: siehe docs/lanes/m11-assets-enemies-forge-rest.md K5 (Endstand dieser Lane).
 * 2026-11-30, Lane m11-assets-gegner-luecken-rezepte K3 (#25692): 16 → 21 — diese Lane hat die
 * 5 Nicht-Humanoid-Lücken bog_rat, wisp, bat, spider, reaper_bat als Forge-Figuren gebaken und
 * nach public/v2/enemies/<id>/ importiert (Bind-Vertrag classId==e.id); crow war via (b) schon
 * gezählt. AD-Abnahme der 5 Neuen steht aus (K4 dieser Lane) — der Pin zählt Verfügbarkeit,
 * nicht Urteil.
 * 2026-12-01, Lane m11-assets-enforced-sheets-import-ad (K1/K2): 21 → 25 — die vier enforced
 * Runde-3-Sheets horror, toad, wolf, mudling sind nach public/v2/enemies/<id>/ importiert
 * (sheet.json.quelle.doneDir gesetzt; AD_PASS bleibt bis zur AD-Abnahme false). */
const COVERAGE_PIN = 25; // K1/K2 (#33263/#33264): horror, toad, wolf, mudling importiert (AD_PASS bis K4 false)
/** Offene Humanoiden aus K1 (Dom-Priorität). */
const OPEN_HUMANOIDS = [
  "cultist",
  "ghoul",
  "wraith",
  "banshee",
  "witchling",
  "lich",
  "voidcaller",
];
/**
 * art-director-Abnahmen je Typ (Quelle: K1-Inventar + Lane-Doku K2/K4).
 * true = Note >= 4/5 (repost-urteil 9/16 bzw. Neuurteil dieser Lane auf den despeckle-Reposts).
 * false = offen (Runde-2-FAILs aus m11-enemies-humanoid16-nachlauf, solange kein Neuurteil >= 4).
 */
const AD_PASS: Record<string, boolean> = {
  bogzombie: true,
  skeleton: true,
  knight: true,
  scarecrow: true,
  golem: true,
  gargoyle: true,
  imp: true,
  harpy: true,
  abom: true,
  ghoul: true,
  wraith: true,
  crow: true,
  cultist: false,
  banshee: false,
  witchling: false,
  lich: false,
  voidcaller: false,
  slime: false,
  mudling: false,
};
/** Offene Humanoiden OHNE abgenommene Forge-Figur nach dieser Lane (Endstand, Lane-Doku K5). */
const OPEN_REMAINING_PIN = 5;

function forgeQuelle(id: string): string | null {
  const p = `public/v2/enemies/${id}/sheet.json`;
  if (!existsSync(p)) return null;
  try {
    const d = JSON.parse(readFileSync(p, "utf8")) as {
      quelle?: { doneDir?: string };
    };
    return d.quelle?.doneDir ?? null;
  } catch {
    return null;
  }
}

function figureDeliverable(id: string): boolean {
  return existsSync(`public/v2/figures/${id}/${id}_albedo.png`);
}

/** Typ hat eine abgenommene (art-director >= 4/5) Forge-Figur. */
function adAccepted(id: string): boolean {
  // Eine Figur gilt erst als abgenommen, wenn sie im Bind-Pfad verfügbar ist:
  // gebundener Atlas mit Forge-Quelle UND PASS-Urteil, oder Figuren-Deliverable dieser Lane
  // (wird nur nach art-director-PASS committed).
  return (forgeQuelle(id) !== null || figureDeliverable(id)) && AD_PASS[id] === true;
}

describe("enemies-figures-coverage (Lane m11-assets-enemies-forge-rest K5)", () => {
  it("30 Gegnertypen aus der SSOT src/data/enemies.ts", () => {
    expect(ENEMY_LIST.length).toBe(30);
  });

  it("Coverage-Pin: Anzahl der Typen mit Forge-Figur (Vorher 15/30, K1)", () => {
    const covered = ENEMY_LIST.filter(
      (e) => forgeQuelle(e.id) !== null || figureDeliverable(e.id),
    ).map((e) => e.id);
    expect(covered.length).toBe(COVERAGE_PIN);
  });

  it("jede dokumentierte Forge-Quelle ist ein echter done-Job im Schmiede-Vertrag", () => {
    for (const e of ENEMY_LIST) {
      const done = forgeQuelle(e.id);
      if (done) expect(done).toMatch(/^\d{8}-\d{6}-/);
    }
  });

  it("Figuren-Deliverable dieser Lane: 8 Richtungen × 8 Frames, px ≥ 256 (Layout-JSON)", () => {
    for (const e of ENEMY_LIST) {
      if (!figureDeliverable(e.id)) continue;
      const layout = JSON.parse(
        readFileSync(`public/v2/figures/${e.id}/${e.id}.json`, "utf8"),
      ) as { px: number; directions: number; frames: number };
      expect(layout.directions).toBe(8);
      expect(layout.frames).toBe(8);
      expect(layout.px).toBeGreaterThanOrEqual(256);
    }
  });

  it("K1-offene Humanoiden: Rest-Offen-Zahl gepinnt (kein stiller Rückschritt, keine stille Verbreiterung)", () => {
    const uncovered = OPEN_HUMANOIDS.filter((id) => !adAccepted(id));
    expect(uncovered.length).toBe(OPEN_REMAINING_PIN);
  });

  it("Abnahme-Pin: Typen mit abgenommener Forge-Figur (art-director >= 4/5)", () => {
    const accepted = ENEMY_LIST.filter((e) => adAccepted(e.id)).map((e) => e.id);
    expect(accepted.length).toBe(Object.values(AD_PASS).filter(Boolean).length);
  });
});
