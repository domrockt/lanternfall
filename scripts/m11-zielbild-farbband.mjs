/**
 * m11-zielbild-farbband.mjs — Lane m11-render3d-requisiten-farben-zielbild (K1).
 *
 * Misst die Referenz-Farbbänder der Requisitentypen in ZIELBILD.png
 * (Dom-Briefing 2026-11-29T09:45Z Punkt 4): Stein (Kapelle/Grabstein/Mauern),
 * Holz (kahle Bäume), Leuchtpilze (emissive Hüte). Mittel + Median je Region
 * (Median robust gegen Hintergrund/Beleuchtungsränder). Werte → JSON nach
 * ~/games/.evidence/m11-render3d-requisiten-farben-zielbild/.
 *
 * Kein FPS-/Echtzeit-Messlauf → OHNE flock starten (Regel lanes-Briefing):
 *   node scripts/m11-zielbild-farbband.mjs
 */
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ZIELBILD = "/home/ai/games/coding-brain/Wissen/zielbild/ZIELBILD.png";
const OUT = resolve(homedir(), "games/.evidence/m11-render3d-requisiten-farben-zielbild");
mkdirSync(OUT, { recursive: true });

// Regionen (x0, y0, x1, y1) im 1024×1024-ZIELBILD, per Sichtwahl auf den
// Prop-Typ gelegt (Kapelle, Grabsteine, Mauern, kahle Bäume, Pilzhüte).
const REGIONS = {
  stein_kapelle: [530, 55, 610, 150],
  stein_grabstein_mitte: [575, 295, 640, 375],
  stein_mauern_links: [35, 440, 120, 510],
  holz_baum_rechts: [870, 240, 915, 340],
  holz_baum_links: [108, 250, 160, 340],
  pilz_hat_a: [55, 515, 105, 555],
  pilz_hat_b: [255, 875, 310, 930],
  pilz_hat_c: [490, 845, 540, 900],
  pilz_hat_d: [820, 755, 870, 805],
};

const py = `
from PIL import Image
import json, sys
img = Image.open(${JSON.stringify(ZIELBILD)}).convert("RGB")
regions = json.loads(sys.argv[1])
out = {}
for name, (x0, y0, x1, y1) in regions.items():
    px = list(img.crop((x0, y0, x1, y1)).getdata())
    n = len(px)
    stats = {}
    def band(pixels, tag):
        if not pixels: return
        m = len(pixels)
        mean = [round(sum(p[c] for p in pixels) / m, 1) for c in range(3)]
        med = []
        for c in range(3):
            vals = sorted(p[c] for p in pixels)
            med.append(vals[m // 2])
        hx = lambda v: "#%02x%02x%02x" % tuple(int(round(x)) for x in v)
        stats[tag] = {"mean": mean, "meanHex": hx(mean), "median": med, "medianHex": hx(med), "px": m}
    band(px, "alle")
    warm = [p for p in px if p[0] >= p[2] + 10 and p[0] > 35]  # Holz-Filter: r>b, warm
    band(warm, "warm")
    out[name] = stats
print(json.dumps(out))
`;

const regionsJson = execFileSync("python3", ["-c", py, JSON.stringify(REGIONS)], { encoding: "utf8" });
const measured = JSON.parse(regionsJson);

const byType = (prefix, tag = "alle") => {
  const items = Object.entries(measured).filter(([k]) => k.startsWith(prefix) && measured[k][tag]);
  const n = items.length;
  const mean = [0, 1, 2].map((c) => Math.round(items.reduce((s, [, v]) => s + v[tag].mean[c], 0) / n * 10) / 10);
  const median = [0, 1, 2].map((c) => Math.round(items.reduce((s, [, v]) => s + v[tag].median[c], 0) / n * 10) / 10);
  const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  return { mean, meanHex: hx(mean), median, medianHex: hx(median), regions: n };
};

const result = {
  script: "scripts/m11-zielbild-farbband.mjs",
  at: new Date().toISOString(),
  zielbild: ZIELBILD,
  size: "1024x1024",
  regions: measured,
  bands: {
    stein: byType("stein_"),
    holz: byType("holz_", "warm"),
    pilz: byType("pilz_"),
  },
  briefingReferenz: { stein: ["#7d7a72", "#8a8f94"], holz: "~#4a4038", pilzEmissive: "~#3fd0c9" },
};
writeFileSync(join(OUT, "zielbild-farbband.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.bands, null, 2));
