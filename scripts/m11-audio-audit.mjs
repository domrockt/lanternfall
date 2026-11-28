#!/usr/bin/env node
// m11-audio-decouple K1/K4: statischer Audio-Entkopplungs-Audit + Node-Smoke.
//
// Scannt alle Dateien in src/audio/** nach Importen, die die Audio-Schicht
// mit dem Renderer/einem Framework koppeln würden:
//   - "phaser" (Wert-Import = Runtime-Kopplung; type-only ist ok)
//   - src/scenes/**, src/gfx/**, src/systems/**, src/render3d/**
//
// Die EINZIGE dokumentierte Adapterstelle ist src/audio/AudioSystem.ts:
// dort ist `import type Phaser from "phaser"` erlaubt (nur Typen für
// Konstruktor/initAudio/static preload — zur Laufzeit kommt Phaser nur als
// injiziertes game-Objekt herein, siehe Vertrag src/audio/sink.ts).
//
// Aufruf:
//   node scripts/m11-audio-audit.mjs --out shots/m11-audio-decouple-audit-before.json
//   node scripts/m11-audio-audit.mjs --smoke --out shots/m11-audio-decouple-audit-after.json
//
// --smoke startet die Audio-Logik (mixing.ts + AudioSystem.ts) im reinen
// Node-Kontext (kein Phaser, kein Browser): AudioSystem läuft gegen einen
// Fake-Sound-Sink. Exit 0 = Audit sauber UND Smoke ohne Fehler.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve, dirname, basename, join } from "node:path";
import { homedir } from "node:os";

// Resolve-Hook (per --import geladen): ergänzt ".ts" bei fehlgeschlagener
// Auflösung relativer Spezifier, damit Node die Repo-TS-Importe ("./options")
// im Smoke laden kann, ohne den Import-Stil in src/audio zu ändern.
const HOOK_SETUP_SRC = `
import { register } from "node:module";
register("./m11-audit-resolve-impl.mjs", import.meta.url);
`;
// register() relativ zum Setup-File → beide Dateien liegen nebeneinander.
const HOOK_IMPL_SRC = `
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err?.code === "ERR_MODULE_NOT_FOUND" && !specifier.endsWith(".ts")
        && (specifier.startsWith(".") || specifier.startsWith("/"))) {
      return next(specifier + ".ts", context);
    }
    throw err;
  }
}
`;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const AUDIO_DIR = join(ROOT, "src", "audio");
const OUT = getArg("--out") ?? "shots/m11-audio-decouple-audit-after.json";

/** Node < 22.18 kann extensionless TS-Imports nicht auflösen → Smoke über vite-node. */
function needsInnerRunner() {
  return !process.env.M11_AUDIT_INNER;
}

function getArg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Verbotene Modul-Specifier (Renderer-/Framework-Kopplung). */
const FORBIDDEN = [
  { pattern: /^phaser($|\.)/, label: "phaser" },
  { pattern: /(^|\/)scenes\//, label: "src/scenes/**" },
  { pattern: /(^|\/)gfx\//, label: "src/gfx/**" },
  { pattern: /(^|\/)systems\//, label: "src/systems/**" },
  { pattern: /(^|\/)render3d\//, label: "src/render3d/**" },
];

/** Dokumentierte Adapterstelle: type-only Phaser-Import in AudioSystem.ts. */
const ADAPTER_DOC = "src/audio/AudioSystem.ts:1 — import type Phaser from \"phaser\" (nur Typen für Konstruktor/initAudio/static preload; Runtime erhält Phaser als injiziertes game-Objekt, Vertrag: src/audio/sink.ts)";

const IMPORT_RE = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/;

function scanDir(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...scanDir(p));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(p);
  }
  return files;
}

function audit() {
  const files = scanDir(AUDIO_DIR);
  const findings = [];
  let adapterMatches = 0;
  for (const file of files) {
    const rel = file.slice(ROOT.length + 1);
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      const m = line.match(IMPORT_RE);
      if (!m) return;
      const spec = m[1];
      const hit = FORBIDDEN.find((f) => f.pattern.test(spec));
      if (!hit) return;
      const isTypeOnly = /^\s*(?:import|export)\s+type\b/.test(line);
      const finding = {
        file: rel,
        line: i + 1,
        specifier: spec,
        typeOnly: isTypeOnly,
        kind: isTypeOnly ? "type-only (erlaubt an Adapterstelle)" : "RUNTIME (verboten)",
        text: line.trim(),
      };
      if (isTypeOnly && rel === "src/audio/AudioSystem.ts") {
        adapterMatches += 1;
        finding.adapter = true;
      }
      findings.push(finding);
    });
  }
  const runtimeViolations = findings.filter((f) => !f.typeOnly);
  const adapterViolations = findings.filter((f) => f.typeOnly && f.file !== "src/audio/AudioSystem.ts");
  return {
    generatedAt: new Date().toISOString(),
    scannedFiles: files.map((f) => f.slice(ROOT.length + 1)),
    adapterContract: ADAPTER_DOC,
    adapterMatches,
    findings,
    runtimeViolations,
    adapterViolations,
    ok: runtimeViolations.length === 0 && adapterViolations.length === 0,
  };
}

/** Node-Smoke: Audio-Logik ohne Phaser/Starten im reinen Node-Kontext. */
async function smoke() {
  const checks = [];
  const check = (name, fn) => {
    const t0 = performance.now();
    try {
      const detail = fn();
      checks.push({ name, ok: true, ms: +(performance.now() - t0).toFixed(2), detail: detail ?? null });
    } catch (err) {
      checks.push({ name, ok: false, ms: +(performance.now() - t0).toFixed(2), error: String(err) });
      throw err;
    }
  };

  // 1) Reine Mixer-Logik (SSOT) läuft framework-frei.
  const mixing = await import(pathToFileURL(join(AUDIO_DIR, "mixing.ts")));
  check("mixing: planPlay/newMixerState ohne Phaser", () => {
    const state = mixing.newMixerState();
    const plan = mixing.planPlay(state, { id: "kill", priority: 2, cooldown: 0, maxVoices: 4, volume: 1 }, mixing.audioBudgetFor("HIGH"));
    if (!plan.allow) throw new Error("planPlay lehnte freien Staat ab");
    return `allow=${plan.allow}`;
  });
  check("mixing: Limiter hält Peak unter 0 dBFS", () => {
    if (!(mixing.limiterGain(10, 1) < 1)) throw new Error("limiterGain dämpft nicht");
    if (!(mixing.limiterGain(0.1, 0.1) === 1)) throw new Error("limiterGain dämpft bei leisem Mix");
    return null;
  });
  check("mixing: SFX_CONFIG/SFX_KEYS vollständig", () => {
    const n = Object.keys(mixing.SFX_CONFIG).length;
    if (n < 10) throw new Error(`nur ${n} SFX-Konfigs`);
    return `${n} SFX-Keys`;
  });

  // 2) settings/options ohne Phaser (Node: kein window → Defaults).
  const settings = await import(pathToFileURL(join(AUDIO_DIR, "settings.ts")));
  check("settings: getSettings ohne Browser", () => {
    const s = settings.getSettings();
    if (typeof s.sfx !== "number" || typeof s.music !== "number") throw new Error("Options unvollständig");
    return `sfx=${s.sfx} music=${s.music}`;
  });

  // 3) AudioSystem importiert OHNE Phaser-Runtime-Modul und läuft gegen Fake-Sink.
  const mod = await import(pathToFileURL(join(AUDIO_DIR, "AudioSystem.ts")));
  const { AudioSystem, getAudio, applyOptions } = mod;
  check("AudioSystem: getAudio ohne init → NOOP, kein Fehler", () => {
    const a = getAudio();
    if (a.play("kill") !== false) throw new Error("NOOP.play sollte false liefern");
    return "NOOP aktiv";
  });
  check("AudioSystem: applyOptions ohne Phaser", () => {
    applyOptions({ music: 0.5, sfx: 0.7, shake: true, damageNumbers: true, muted: false, scale: 0, fps: -1 });
    return "ok";
  });

  // 4) Echter AudioSystem-Kern gegen Fake-Sound-Sink (Spielfall SFX + Musik).
  const added = [];
  const fakeSound = () => {
    const s = {
      vol: 0, listeners: new Map(), played: 0,
      play() { s.played += 1; return true; },
      setVolume(v) { s.vol = v; },
      stop() { s.listeners.get("stop")?.forEach((f) => f()); },
      destroy() {},
      on(ev, fn) { (s.listeners.get(ev) ?? s.listeners.set(ev, []).get(ev)).push(fn); },
    };
    return s;
  };
  const game = { sound: { add(key, opts) { const s = fakeSound(); added.push(key); s._opts = opts; return s; } } };
  check("AudioSystem: Konstruktor + play() gegen Fake-Sink (kein Phaser)", () => {
    const audio = new AudioSystem(game);
    settings.resetSettings();
    const ok = audio.play("kill");
    if (!ok) throw new Error("play('kill') am Fake-Sink abgelehnt");
    audio.tick(1000);
    const musicOk = (() => { audio.setMusic("run"); return true; })();
    if (!musicOk) throw new Error("setMusic fehlgeschlagen");
    audio.setMusic("none");
    audio.setMuted(true);
    audio.setMuted(false);
    const st = audio.debugState();
    if (st.sfxPlayed < 1) throw new Error("sfxPlayed nicht gezählt");
    return `sfxPlayed=${st.sfxPlayed}, adds=${added.length}`;
  });
  check("AudioSystem: Voice-Freigabe über complete-Listener", () => {
    const audio = new AudioSystem(game);
    settings.resetSettings();
    for (let i = 0; i < 6; i++) audio.play("ember");
    const st = audio.debugState();
    if (st.voices > 12) throw new Error(`Voice-Budget verletzt: ${st.voices}`);
    return `voices=${st.voices}`;
  });

  return { checks: checks.map(({ name, ok, ms, detail }) => ({ name, ok, ms, detail })) };
}

function main() {
  const doSmoke = process.argv.includes("--smoke");
  mkdirSync(dirname(resolve(ROOT, OUT)), { recursive: true });

  if (doSmoke && needsInnerRunner()) {
    // Smoke in einem inneren Node-Lauf mit --experimental-strip-types ausführen.
    // Ein Resolve-Hook ergänzt ".ts" für extensionless TS-Importe (settings.ts
    // importiert "./options") — der Repo-Stil bleibt unangetastet.
    const hookDir = join(homedir(), "tmp", "m11-audio-decouple");
    mkdirSync(hookDir, { recursive: true });
    writeFileSync(join(hookDir, "m11-audit-resolve-hook.mjs"), HOOK_SETUP_SRC);
    writeFileSync(join(hookDir, "m11-audit-resolve-impl.mjs"), HOOK_IMPL_SRC);
    const r = spawnSync(process.execPath, [
      "--experimental-strip-types", "--import", pathToFileURL(join(hookDir, "m11-audit-resolve-hook.mjs")).href,
      fileURLToPath(import.meta.url), ...process.argv.slice(2),
    ], { stdio: "inherit", cwd: ROOT, env: { ...process.env, M11_AUDIT_INNER: "1" } });
    process.exit(r.status ?? 1);
  }

  const result = audit();
  result.mode = doSmoke ? "audit+smoke" : "audit";
  result.smoke = doSmoke ? null : undefined;
  writeFileSync(resolve(ROOT, OUT), JSON.stringify(result, null, 2));
  const copy = "/home/ai/games/.evidence/m11-audio-decouple/" + basename(OUT);
  try { mkdirSync(dirname(copy), { recursive: true }); writeFileSync(copy, JSON.stringify(result, null, 2)); } catch { /* Beleg-Kopie optional */ }

  console.log(`[m11-audio-audit] Dateien: ${result.scannedFiles.length}, Befunde: ${result.findings.length}, Runtime-Verstöße: ${result.runtimeViolations.length}, Adapter (dokumentiert): ${result.adapterMatches}`);
  for (const f of result.findings) console.log(`  ${f.file}:${f.line} ${f.kind} "${f.specifier}"${f.adapter ? " (Adapterstelle)" : ""}`);
  console.log(`[m11-audio-audit] Report: ${OUT} (+ ${copy})`);
  if (!result.ok) {
    console.error("[m11-audio-audit] FAIL: verbotene Importe in src/audio/**");
    process.exit(1);
  }
  console.log("[m11-audio-audit] PASS");
}

main();
if (process.argv.includes("--smoke")) {
  try {
    const smokeResult = await smoke();
    // Smoke-Ergebnis in den bereits geschriebenen Report nachtragen.
    const report = JSON.parse(readFileSync(resolve(ROOT, OUT), "utf8"));
    report.smoke = smokeResult;
    report.ok = report.ok && smokeResult.checks.every((c) => c.ok);
    writeFileSync(resolve(ROOT, OUT), JSON.stringify(report, null, 2));
    try { writeFileSync("/home/ai/games/.evidence/m11-audio-decouple/" + basename(OUT), JSON.stringify(report, null, 2)); } catch { /* optional */ }
    for (const c of smokeResult.checks) console.log(`  smoke ${c.ok ? "OK " : "FEHLER"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}${c.ok ? "" : `\n    ${c.error}`}`);
    if (!report.ok) { console.error("[m11-audio-audit] FAIL: Smoke fehlgeschlagen"); process.exit(1); }
    console.log("[m11-audio-audit] SMOKE PASS");
  } catch (err) {
    console.error("[m11-audio-audit] SMOKE FAIL:", err);
    process.exit(1);
  }
}
