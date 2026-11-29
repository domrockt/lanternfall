// Validiert das urteile.json der Lane m11-enemies-humanoid-16-repost-urteil.
// Nutzung: node scripts/m11-humanoid-repost-probe.mjs [pfad-zu-urteile.json]
// Endet rc=0 bei gültigem Schema (16/16 judged), sonst rc=1 mit Befund.
import fs from "node:fs";
import path from "node:path";

const DEFAULT = path.join(process.env.HOME, "games/.evidence/m11-enemies-humanoid-16-repost/urteile.json");
const file = process.argv[2] || DEFAULT;
const problems = [];

const TYPES = ["knight","cultist","imp","skeleton","ghoul","wraith","banshee","witchling",
  "lich","voidcaller","scarecrow","golem","gargoyle","harpy","abom","bogzombie"];

if (!fs.existsSync(file)) { console.error(`FAIL: ${file} fehlt`); process.exit(1); }
let j;
try { j = JSON.parse(fs.readFileSync(file, "utf8")); }
catch (e) { console.error(`FAIL: JSON kaputt: ${e.message}`); process.exit(1); }

for (const k of ["generatedAt","evidenceDir","typesTotal","judged","pass","fail","missing","entries"]) {
  if (!(k in j)) problems.push(`Feld fehlt: ${k}`);
}
if (j.typesTotal !== 16) problems.push(`typesTotal=${j.typesTotal}, erwartet 16`);
if (!j.entries || typeof j.entries !== "object") problems.push("entries fehlt/kein Objekt");

let judged = 0, pass = 0, fail = 0, missing = 0;
for (const t of TYPES) {
  const e = j.entries?.[t];
  if (!e) { problems.push(`Eintrag fehlt: ${t}`); missing++; continue; }
  if (e.status !== "judged") { problems.push(`${t}: status=${e.status}, erwartet judged`); missing++; continue; }
  judged++;
  if (!e.job?.id) problems.push(`${t}: job.id fehlt`);
  else if (!fs.existsSync(path.join(process.env.HOME, "games/.assetforge/done", e.job.id))) {
    problems.push(`${t}: job.id ${e.job.id} ist kein done-Dir`);
  }
  const v = e.verdict;
  if (!v || !["PASS","FAIL"].includes(v.verdict)) { problems.push(`${t}: verdict ungültig`); continue; }
  if (!Number.isInteger(v.note) || v.note < 1 || v.note > 5) problems.push(`${t}: note=${v.note} außerhalb 1..5`);
  if (v.verdict === "PASS") pass++;
  else {
    fail++;
    const classes = String(v.errorClass || "").split("+").filter(Boolean);
    if (classes.length === 0 || classes.some(c => !["(a)","(c)","(d)","sonstige"].includes(c)))
      problems.push(`${t}: FAIL ohne gültige errorClass (a)/(c)/(d)/sonstige (got: ${v.errorClass})`);
  }
  if (!v.source) problems.push(`${t}: verdict.source fehlt`);
  for (const f of e.evidenceFiles || []) {
    if (!fs.existsSync(path.join(j.evidenceDir, f))) problems.push(`${t}: Beleg fehlt: ${j.evidenceDir}/${f}`);
  }
}
if (j.judged !== judged) problems.push(`judged=${j.judged}, gezählt ${judged}`);
if (j.pass !== pass) problems.push(`pass=${j.pass}, gezählt ${pass}`);
if (j.fail !== fail) problems.push(`fail=${j.fail}, gezählt ${fail}`);
if (j.missing !== missing) problems.push(`missing=${j.missing}, gezählt ${missing}`);

if (problems.length) { console.error("FAIL urteile.json:\n- " + problems.join("\n- ")); process.exit(1); }
console.log(`PASS urteile.json: ${judged}/16 judged, ${pass} PASS, ${fail} FAIL, ${missing} missing`);
