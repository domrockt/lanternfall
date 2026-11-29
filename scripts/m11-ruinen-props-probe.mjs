/**
 * m11-ruinen-props-probe.mjs — Lane m11-assets-ruinen-props-r2 (K3).
 *
 * Baut die Kontaktbögen für die 6 neuen Ruinen-Rezepte aus den fertigen
 * Schmiede-Jobs (Muster der Schmiede-Kontaktbögen: 4 Ansichten je Prop,
 * nearest-hochskaliert, Beschriftung unter jeder Zeile):
 * - je Objekt ein 4-Ansichten-Kontaktbogen (2x nearest) → Belege
 *   ~/games/.evidence/m11-assets-ruinen-props-r2/<name>-kontaktbogen.png
 * - ein Gesamt-Kontaktbogen (6 Objekte, 2 Spalten) →
 *   shots/abnahme/m11-ruinen-props-kontaktbogen-gesamt.png (+ Kopie in Belege)
 * - JSON-Zusammenfassung (Jobs, GLB-/Contact-Pfade, Bildgrößen) → belege.json
 *
 * Keine FPS-/Zeitmessung → kein flock. Aufruf:
 *   node scripts/m11-ruinen-props-probe.mjs
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const HOME = homedir();
const FORGE = join(HOME, "games/.assetforge/done");
const EVIDENCE = join(HOME, "games/.evidence/m11-assets-ruinen-props-r2");
const REPO = process.cwd();
const ABNAHME = join(REPO, "shots/abnahme");

/** Rezept → Schmiede-Job (K2-Submission 2026-11-29). */
const JOBS = {
  "ruinen-saeule-geborsten": "20261129-073449-ruinen-saeule-geborsten-5ba0",
  "ruinen-kapellenwand": "20261129-073449-ruinen-kapellenwand-dfe7",
  "ruinen-statue": "20261129-073449-ruinen-statue-2311",
  // K4-Nachbesserung (art-director Runde 1 FAIL) -> Re-Render Runde 2
  "ruinen-brunnen": "20261129-080617-ruinen-brunnen-bbe5",
  "ruinen-treppe": "20261129-073449-ruinen-treppe-b898",
  "ruinen-bogen-gestuerzt": "20261129-080617-ruinen-bogen-gestuerzt-2427",
};

const LABELS = {
  "ruinen-saeule-geborsten": "Geborstene Saeule",
  "ruinen-kapellenwand": "Kapellenwand mit Fenster",
  "ruinen-statue": "Heiligenstatue",
  "ruinen-brunnen": "Brunnen",
  "ruinen-treppe": "Treppe (Stufenrest)",
  "ruinen-bogen-gestuerzt": "Gestuerzter Bogen",
};

mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(ABNAHME, { recursive: true });

const belege = { script: "scripts/m11-ruinen-props-probe.mjs", at: new Date().toISOString(), props: [], errors: [] };

for (const [name, job] of Object.entries(JOBS)) {
  const dir = join(FORGE, job);
  const glb = join(dir, `${name}.glb`);
  const contact = join(dir, `${name}_contact.png`);
  if (!existsSync(glb) || !existsSync(contact)) {
    belege.errors.push(`${name}: fehlt (${existsSync(glb) ? "contact" : "glb"}) in ${job}`);
    continue;
  }
  let tris = null;
  try {
    const res = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    tris = Array.isArray(res?.clean) ? res.clean[0]?.tris ?? null : res?.clean?.tris ?? res?.triangles ?? null;
  } catch { /* result.json optional für den Bogen */ }
  const evidencePng = join(EVIDENCE, `${name}-kontaktbogen.png`);
  copyFileSync(contact, evidencePng);
  belege.props.push({ name, job, glb, contact: evidencePng, triangles: tris });
}

if (belege.errors.length > 0) {
  console.error("FEHLER:", belege.errors.join("; "));
  process.exit(1);
}

// Gesamt-Kontaktbogen via Chromium rendern (HTML-Gitter, nearest-Skalierung).
const cells = belege.props
  .map(
    (p) => `<div class="cell"><img src="file://${p.contact}"><div class="cap">${LABELS[p.name]} — ${p.name} (${p.triangles ?? "?"} Tris)</div></div>`,
  )
  .join("");
const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; background: #d8d8d8; font: 28px monospace; color: #222; }
  .grid { display: grid; grid-template-columns: repeat(2, 2048px); gap: 24px; padding: 24px; }
  .cell img { width: 2048px; image-rendering: pixelated; display: block; background: #eee; }
  .cap { padding: 6px 4px; }
  h1 { margin: 12px 24px 0; font-size: 40px; }
</style><h1>Lanternfall — Biom Ruinen: 6 neue Props (m11-assets-ruinen-props-r2, 4 Ansichten je Objekt)</h1>
<div class="grid">${cells}</div>`;

const tmpHtml = join(EVIDENCE, "kontaktbogen-gesamt.html");
writeFileSync(tmpHtml, html);

const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 4160, height: 1200 } });
  await page.goto(`file://${tmpHtml}`);
  await page.waitForTimeout(500);
  const gesamt = join(ABNAHME, "m11-ruinen-props-kontaktbogen-gesamt.png");
  await page.screenshot({ path: gesamt, fullPage: true });
  copyFileSync(gesamt, join(EVIDENCE, "m11-ruinen-props-kontaktbogen-gesamt.png"));
  belege.gesamt = gesamt;
  belege.abnahmeGesamt = gesamt;
  console.log(gesamt);
} finally {
  await browser.close();
}

writeFileSync(join(EVIDENCE, "belege.json"), JSON.stringify(belege, null, 2));
console.log(JSON.stringify(belege.props.map((p) => `${p.name}: ${p.triangles ?? "?"} tris`)));
