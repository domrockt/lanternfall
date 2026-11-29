// m11-voidcaller-row3-probe.mjs — Werkzeug-Probe (Lane m11-render3d-voidcaller-atlas-fix)
// Misst Alpha je Reihe/Zelle des Voidcaller-Atlas, repariert Reihe 3 (Spiegel von Reihe 1),
// verifiziert nachher und scannt alle Gegner-Atlanten auf leere Reihen.
// Modi:
//   node scripts/m11-voidcaller-row3-probe.mjs                          -> Messung (vorher/nachher) -> JSON
//   node scripts/m11-voidcaller-row3-probe.mjs --fix                    -> Reihe 3 := flip(Reihe 1) in atlas.png
//   node scripts/m11-voidcaller-row3-probe.mjs --check <vorher.json>    -> Abnahme-Checks (rc=0/1)
//   node scripts/m11-voidcaller-row3-probe.mjs --scan-all               -> alle enemy-Atlanten: leere Reihen
// Kein FPS/Echtzeit-Messung -> bewusst OHNE flock.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const ATLAS = path.join(ROOT, 'public/v2/enemies/voidcaller/atlas.png');
const SHEET = path.join(ROOT, 'public/v2/enemies/voidcaller/sheet.json');
const SRC_REPOST = path.join(os.homedir(), '.assetforge/done/20261129-081012-voidcaller-8c6b/voidcaller_albedo.png');
const EVID = path.join(os.homedir(), 'games/.evidence/m11-render3d-voidcaller-atlas-fix');

const args = process.argv.slice(2);
const mode = args.includes('--fix') ? 'fix' : args.includes('--scan-all') ? 'scan-all' : args.includes('--check') ? 'check' : 'measure';
const checkFile = mode === 'check' ? args[args.indexOf('--check') + 1] : null;

function sha1(buf) {
  return execFileSync('sha1sum', { input: buf }).toString().split(' ')[0];
}

// PNG-Dekodierung ohne Dependencies: Python/PIL als Helfer (im Container vorhanden).
function pngPixels(file) {
  const py = `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA')
w,h = im.size
print(json.dumps({"w":w,"h":h,"data":list(im.tobytes())}))`;
  const out = execFileSync('python3', ['-c', py, file], { maxBuffer: 512 * 1024 * 1024 });
  const j = JSON.parse(out.toString());
  return { w: j.w, h: j.h, px: Buffer.from(j.data) };
}

function pngWrite(file, w, h, px) {
  const tmp = path.join(os.tmpdir(), `row3probe-${process.pid}.py`);
  const raw = path.join(os.tmpdir(), `row3probe-${process.pid}.rgba`);
  fs.writeFileSync(raw, px);
  fs.writeFileSync(tmp, `
import sys, json
from PIL import Image
j = json.load(open(${JSON.stringify(path.join(os.tmpdir(), `row3probe-${process.pid}.json`))}))
im = Image.frombytes('RGBA', (j['w'], j['h']), open(${JSON.stringify(raw)}, 'rb').read())
im.save(sys.argv[1])`);
  fs.writeFileSync(path.join(os.tmpdir(), `row3probe-${process.pid}.json`), JSON.stringify({ w, h }));
  execFileSync('python3', [tmp, file]);
  fs.rmSync(tmp); fs.rmSync(raw); fs.rmSync(path.join(os.tmpdir(), `row3probe-${process.pid}.json`));
}

// Alpha-Statistik je Reihe einer NxN-Zell-Textur (Zellen in Reihen/Spalten gleich gross).
function rowStats(file, cells) {
  const { w, h, px } = pngPixels(file);
  const ch = Math.floor(h / cells), cw = Math.floor(w / cells);
  const rows = [];
  for (let r = 0; r < cells; r++) {
    const cellsStat = [];
    for (let c = 0; c < cells; c++) {
      let gt32 = 0, gt127 = 0, total = 0;
      for (let y = r * ch; y < (r + 1) * ch; y++) {
        for (let x = c * cw; x < (c + 1) * cw; x++) {
          const a = px[(y * w + x) * 4 + 3];
          total++;
          if (a > 32) gt32++;
          if (a > 127) gt127++;
        }
      }
      cellsStat.push({ alphaGt32: gt32, alphaGt127: gt127, px: total, fracGt127: +(gt127 / total).toFixed(4) });
    }
    // Zeilen-Hash über RGBA der ganzen Reihe (für Unverändertheits-Checks)
    const rowBytes = Buffer.alloc(ch * w * 4);
    px.copy(rowBytes, 0, r * ch * w * 4, (r + 1) * ch * w * 4);
    rows.push({ cells: cellsStat, sha1: sha1(rowBytes) });
  }
  return { file: path.basename(file), size: { w, h }, cellPx: Math.floor(h / cells), rows };
}

// Kopiert srcRow horizontal gespiegelt in dstRow (Reihe 3 := flip(Reihe 1)).
function flipRowInto(file, cells, srcRow, dstRow) {
  const { w, h, px } = pngPixels(file);
  const ch = Math.floor(h / cells);
  const out = Buffer.from(px);
  for (let dy = 0; dy < ch; dy++) {
    const y = dstRow * ch + dy;
    const sy = srcRow * ch + dy;
    for (let x = 0; x < w; x++) {
      const sx = w - 1 - x; // horizontal gespiegelt
      for (let k = 0; k < 4; k++) {
        out[(y * w + x) * 4 + k] = px[(sy * w + sx) * 4 + k];
      }
    }
  }
  pngWrite(file, w, h, out);
}

async function main() {
  fs.mkdirSync(EVID, { recursive: true });
  if (mode === 'measure' || mode === 'fix') {
    const atlas = rowStats(ATLAS, 4);
    const src = fs.existsSync(SRC_REPOST) ? rowStats(SRC_REPOST, 8) : null;
    const result = {
      tag: mode === 'fix' ? 'fix-vorher' : 'vorher',
      at: new Date().toISOString(),
      atlas: { path: 'public/v2/enemies/voidcaller/atlas.png', ...atlas },
      sourceRepost: src ? { path: SRC_REPOST, note: 'neueste repost-Fassung (Lead 11:13Z), 8x8, Richtungen in Zeilen', ...src } : null,
      befund: {
        reihe3Leer: atlas.rows[3].cells.every(c => c.alphaGt32 === 0),
        reihen0bis2Gesund: atlas.rows.slice(0, 3).every(r => r.cells.every(c => c.alphaGt32 > 0)),
      },
    };
    const out = path.join(EVID, mode === 'fix' ? 'probe-fix-vorher.json' : 'probe-vorher.json');
    fs.writeFileSync(out, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: true, out, befund: result.befund, reihe3: atlas.rows[3].cells.map(c => c.alphaGt32) }, null, 2));
    if (mode === 'fix') {
      if (!result.befund.reihe3Leer) { console.error('Reihe 3 ist nicht leer — Fix abgelehnt (nichts zu tun).'); process.exit(1); }
      flipRowInto(ATLAS, 4, 1, 3);
      const after = rowStats(ATLAS, 4);
      console.log(JSON.stringify({ fixed: true, reihe3AlphaGt32: after.rows[3].cells.map(c => c.alphaGt32), reihen0bis2ShaUnveraendert: [0, 1, 2].every(r => after.rows[r].sha1 === atlas.rows[r].sha1) }, null, 2));
    }
    return;
  }
  if (mode === 'check') {
    const before = JSON.parse(fs.readFileSync(checkFile, 'utf8'));
    const after = rowStats(ATLAS, 4);
    const checks = [];
    const push = (name, pass, detail) => checks.push({ name, pass, detail });
    push('reihe3-sichtbar', after.rows[3].cells.every(c => c.alphaGt127 > 0 && c.fracGt127 > 0),
      after.rows[3].cells.map(c => c.fracGt127));
    // bitgleich: Reihe 3 == flip(Reihe 1)
    const { w, h, px } = pngPixels(ATLAS);
    const ch = Math.floor(h / 4);
    const rowBytes = (r) => { const b = Buffer.alloc(ch * w * 4); px.copy(b, 0, r * ch * w * 4, (r + 1) * ch * w * 4); return b; };
    const r1 = rowBytes(1), r3 = rowBytes(3);
    let bitgleich = true;
    for (let y = 0; y < ch && bitgleich; y++) {
      for (let x = 0; x < w; x++) {
        for (let k = 0; k < 4; k++) {
          if (r3[(y * w + x) * 4 + k] !== r1[(y * w + (w - 1 - x)) * 4 + k]) { bitgleich = false; break; }
        }
        if (!bitgleich) break;
      }
    }
    push('reihe3-bitgleich-flip-reihe1', bitgleich, `sha1 r3=${after.rows[3].sha1}`);
    push('reihen0-2-unveraendert', [0, 1, 2].every(r => after.rows[r].sha1 === before.atlas.rows[r].sha1),
      [0, 1, 2].map(r => `${r}:${after.rows[r].sha1 === before.atlas.rows[r].sha1}`).join(' '));
    const allPass = checks.every(c => c.pass);
    const out = path.join(EVID, 'probe-nachher.json');
    fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), checkSource: checkFile, checks, allPass, atlas: after }, null, 2));
    console.log(JSON.stringify({ ok: allPass, out, checks: checks.map(c => ({ name: c.name, pass: c.pass })) }, null, 2));
    process.exit(allPass ? 0 : 1);
  }
  if (mode === 'scan-all') {
    const dir = path.join(ROOT, 'public/v2/enemies');
    const found = [];
    for (const t of fs.readdirSync(dir).sort()) {
      const f = path.join(dir, t, 'atlas.png');
      if (!fs.existsSync(f)) continue;
      const sheet = JSON.parse(fs.readFileSync(path.join(dir, t, 'sheet.json'), 'utf8'));
      const st = rowStats(f, sheet.rows || 4);
      const emptyRows = st.rows.map((r, i) => r.cells.every(c => c.alphaGt32 === 0) ? i : -1).filter(i => i >= 0);
      if (emptyRows.length) found.push({ typ: t, emptyRows });
    }
    const out = path.join(EVID, 'scan-all-atlanten.json');
    fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), geprueft: fs.readdirSync(dir).length, funde: found }, null, 2));
    console.log(JSON.stringify({ ok: true, out, funde: found }, null, 2));
  }
}
main().catch(e => { console.error(e); process.exit(1); });
