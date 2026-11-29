/**
 * m11-pilz-emissive-probe.mjs — Lane m11-render3d-pilz-emissive.
 *
 * Snapshot der Emissive-Werte der Pilz-Props aus src/render3d/props.ts als
 * JSON-Beleg (vorher/nachher), gegen die gepinnten Pin-Ziele der Lane
 * m11-render3d-leuchtpilz-glow (K2): türkis-Familie Hue 165–200°,
 * Intensität 0.9. Keine FPS-/Zeit-Messung → ohne flock. Kein Browser —
 * die Frame-Metrik (türkis-Anteil) liefert die eingefrorene Probe der
 * gemergten Lane m11-render3d-tuerkis-korridor
 * (scripts/m11-tuerkis-korridor-probe.mjs, getrennt ausgeführt).
 *
 * Aufruf: node scripts/m11-pilz-emissive-probe.mjs [--label before|after] [--out dir]
 * Mess-Skript-Regel (Argus): EINMAL bauen, laufen lassen, einfrieren.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-pilz-emissive")));

const propsSrc = readFileSync("src/render3d/props.ts", "utf8");

function grab(name) {
  const m = propsSrc.match(new RegExp(`export const ${name} = (0x[0-9a-fA-F]+|[0-9.]+);`));
  if (!m) throw new Error(`Konstante ${name} nicht gefunden`);
  return m[1].startsWith("0x") ? Number(m[1]) : Number(m[1]);
}
function hsvOf(hex) {
  const r = ((hex >> 16) & 0xff) / 255, g = ((hex >> 8) & 0xff) / 255, b = (hex & 0xff) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const hue = mx === mn ? 0 : mx === r ? (((g - b) / d) * 60 + 360) % 360
    : mx === g ? ((b - r) / d) * 60 + 120 : ((r - g) / d) * 60 + 240;
  return { hueDeg: Math.round(hue * 100) / 100, sat: mx === 0 ? 0 : Math.round((d / mx) * 1000) / 1000, val: Math.round(mx * 255) };
}
function hexStr(hex) {
  return "#" + [hex >> 16, (hex >> 8) & 0xff, hex & 0xff].map((v) => v.toString(16).padStart(2, "0")).join("");
}

const PROP_PILZ_EMISSIVE = grab("PROP_PILZ_EMISSIVE");
const PROP_PILZ_EMISSIVE_INTENSITY = grab("PROP_PILZ_EMISSIVE_INTENSITY");
const PROP_ZIEL_PILZ_HUT = grab("PROP_ZIEL_PILZ_HUT");

// Wiring-Beleg: wo werden die Werte an Materialien gebunden (propsGltf.ts)?
const gltfSrc = readFileSync("src/render3d/propsGltf.ts", "utf8");
const wiring = {
  zielEmissiveCallSites: (gltfSrc.match(/emissive: zielEmissive\(typ\)/g) ?? []).length,
  fallbackEmissiveCallSites: (gltfSrc.match(/emissive: fb\.emissive/g) ?? []).length,
  PROP_PILZ_EMISSIVE_INTENSITY_refs: (gltfSrc.match(/PROP_PILZ_EMISSIVE_INTENSITY/g) ?? []).length,
};

// Pin-Ziele der Lane m11-render3d-leuchtpilz-glow (K2, gepinnt).
const PINS = { hueDeg: [165, 200], intensity: 0.9 };
const em = hsvOf(PROP_PILZ_EMISSIVE);
const result = {
  script: "scripts/m11-pilz-emissive-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  cwd: process.cwd(),
  gitHead: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(),
  pins: PINS,
  values: {
    PROP_PILZ_EMISSIVE: { hex: hexStr(PROP_PILZ_EMISSIVE), int: PROP_PILZ_EMISSIVE, hsv: em },
    PROP_PILZ_EMISSIVE_INTENSITY,
    PROP_ZIEL_PILZ_HUT: { hex: hexStr(PROP_ZIEL_PILZ_HUT), hsv: hsvOf(PROP_ZIEL_PILZ_HUT) },
  },
  wiring,
  checks: [
    { check: "hue-in-tuerkis-familie-165-200", pass: em.hueDeg >= PINS.hueDeg[0] && em.hueDeg <= PINS.hueDeg[1], actual: em.hueDeg },
    { check: "intensity-0.9", pass: PROP_PILZ_EMISSIVE_INTENSITY === PINS.intensity, actual: PROP_PILZ_EMISSIVE_INTENSITY },
    { check: "emissive-wired-in-propsgltf", pass: wiring.zielEmissiveCallSites >= 2, actual: wiring.zielEmissiveCallSites },
  ],
  allPass: null,
};
result.allPass = result.checks.every((c) => c.pass);

mkdirSync(OUT, { recursive: true });
const file = join(OUT, `pilz-emissive-${LABEL}.json`);
writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
console.log(`${file}`);
for (const c of result.checks) console.log(`${c.pass ? "PASS" : "FAIL"} ${c.check}: ${c.actual}`);
console.log(`allPass=${result.allPass}`);
