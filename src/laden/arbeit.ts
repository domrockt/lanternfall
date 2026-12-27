/**
 * STRUKTUR K355 Schritt 3: KTX2 lesen und qbin umrechnen im Worker.
 * Eingabe- und Ergebnis-Puffer werden uebertragen (transfer), im Hauptfaden
 * entstehen nur Sichten auf die zurueckgegebenen Puffer (keine Kopie).
 */
import { vatKonvertierenSync } from "./vat";

export interface Ktx2LevelRoh { offset: number; length: number; width: number; height: number; }
export interface Ktx2Roh { vkFormat: number; width: number; height: number; levels: Ktx2LevelRoh[]; }

export function ktx2ParseRoh(buf: ArrayBuffer): Ktx2Roh | null {
  if (buf.byteLength < 48) return null;
  const b = new Uint8Array(buf);
  const magic = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb];
  for (let i = 0; i < 8; i++) if (b[i] !== magic[i]) return null;
  const dv = new DataView(buf);
  const vkFormat = dv.getUint32(8, true);
  const width = dv.getUint32(16, true);
  const height = dv.getUint32(20, true);
  const levelCount = dv.getUint32(36, true);
  if (dv.getUint32(40, true) !== 0) return null;
  const levels: Ktx2LevelRoh[] = [];
  for (let l = 0; l < levelCount; l++) {
    const off = 68 + l * 32;
    if (off + 16 > buf.byteLength) return null;
    const offset = Number(dv.getBigUint64(off, true));
    const length = Number(dv.getBigUint64(off + 8, true));
    if (offset + length > buf.byteLength) return null;
    let w = width, h = height;
    for (let s = 0; s < l; s++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
    levels.push({ offset, length, width: w, height: h });
  }
  return { vkFormat, width, height, levels };
}

export interface QbinMeta {
  quantized: boolean;
  rgbQuant: boolean;
  nvert: number;
  nidx: number;
  nframes: number;
  dataOff: number;
  vatMin: [number, number, number];
  vatMax: [number, number, number];
  posOff: number; nrmOff: number; uvOff: number; idxOff: number; vatOff: number; vatBytes: number;
  vatW: number; vatStride: number;
  modus: "keine" | "rgb8" | "wrap8" | "wrap16";
}

export interface QbinErgebnis {
  meta: QbinMeta;
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array;
  idx: Uint32Array;
  vatData: Uint8Array | Uint16Array;
}

export function qbinParseRoh(buf: ArrayBuffer, tablet: boolean): QbinMeta {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  const quantized = magic === "LFQ1" || magic === "LFQ2";
  const rgbQuant = magic === "LFQ2";
  let nvert: number, nidx: number, nframes: number, dataOff: number;
  let vatMin: [number, number, number] = [0, 0, 0];
  let vatMax: [number, number, number] = [1, 1, 1];
  if (quantized) {
    nvert = dv.getUint32(4, true); nidx = dv.getUint32(8, true); nframes = dv.getUint32(12, true);
    vatMin = [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)];
    vatMax = [dv.getFloat32(28, true), dv.getFloat32(32, true), dv.getFloat32(36, true)];
    dataOff = 40;
  } else {
    nvert = dv.getUint32(0, true); nidx = dv.getUint32(4, true); nframes = dv.getUint32(8, true);
    dataOff = 16;
  }
  const posOff = dataOff;
  const nrmOff = posOff + nvert * 12;
  const uvOff = nrmOff + nvert * 12;
  const idxOff = uvOff + nvert * 8;
  const vatOff = idxOff + nidx * 4;
  const vatBytes = quantized ? nvert * nframes * 2 * (rgbQuant ? 3 : 4) : nvert * nframes * 2 * 4 * 2;
  if (vatOff + vatBytes > buf.byteLength) throw new Error("qbin zu kurz");
  let vatW = nvert, vatStride = 1;
  let modus: QbinMeta["modus"] = "keine";
  if (rgbQuant) {
    if (nvert > 8192) { vatW = 4096; vatStride = Math.ceil(nvert / vatW); }
    modus = "rgb8";
  } else if (quantized && tablet && nvert > 8192) {
    vatW = 4096; vatStride = Math.ceil(nvert / vatW); modus = "wrap8";
  } else if (!quantized && nvert > 8192) {
    vatW = 4096; vatStride = Math.ceil(nvert / vatW); modus = "wrap16";
  }
  return {
    quantized, rgbQuant, nvert, nidx, nframes, dataOff, vatMin, vatMax,
    posOff, nrmOff, uvOff, idxOff, vatOff, vatBytes, vatW, vatStride, modus,
  };
}

export function qbinKonvertiere(buf: ArrayBuffer, meta: QbinMeta): ArrayBuffer | null {
  if (meta.modus === "keine") return null;
  const { nvert, nframes, vatW, vatStride } = meta;
  if (meta.modus === "rgb8") {
    const src = new Uint8Array(buf, meta.vatOff, meta.vatBytes);
    const r = vatKonvertierenSync({ modus: "rgb8", src, nvert, nframes, vatW, vatStride });
    return (r.data as Uint8Array).buffer as ArrayBuffer;
  }
  if (meta.modus === "wrap8") {
    const src = new Uint8Array(buf, meta.vatOff, meta.vatBytes);
    const r = vatKonvertierenSync({ modus: "wrap8", src, nvert, nframes, vatW, vatStride });
    return (r.data as Uint8Array).buffer as ArrayBuffer;
  }
  const src = new Uint16Array(buf, meta.vatOff, meta.vatBytes / 2);
  const r = vatKonvertierenSync({ modus: "wrap16", src, nvert, nframes, vatW, vatStride });
  return (r.data as Uint16Array).buffer as ArrayBuffer;
}

export function qbinBaue(buf: ArrayBuffer, meta: QbinMeta, out: ArrayBuffer | null): QbinErgebnis {
  const { nvert, nidx, vatBytes, quantized } = meta;
  const pos = new Float32Array(buf, meta.posOff, nvert * 3);
  const nrm = new Float32Array(buf, meta.nrmOff, nvert * 3);
  const uv = new Float32Array(buf, meta.uvOff, nvert * 2);
  const idx = new Uint32Array(buf, meta.idxOff, nidx);
  let vatData: Uint8Array | Uint16Array;
  if (out) {
    vatData = meta.modus === "wrap16" ? new Uint16Array(out) : new Uint8Array(out);
  } else {
    vatData = quantized ? new Uint8Array(buf, meta.vatOff, vatBytes) : new Uint16Array(buf, meta.vatOff, vatBytes / 2);
  }
  return { meta, pos, nrm, uv, idx, vatData };
}

export function qbinSync(buf: ArrayBuffer, tablet: boolean): QbinErgebnis {
  const meta = qbinParseRoh(buf, tablet);
  const out = qbinKonvertiere(buf, meta);
  return qbinBaue(buf, meta, out);
}

interface WorkerAntwort { id: number; buf: ArrayBuffer; out?: ArrayBuffer | null; roh?: Ktx2Roh | null; meta?: QbinMeta; fehler?: string; }
let worker: Worker | null = null;
let seq = 0;
const offen = new Map<number, { resolve: (r: WorkerAntwort) => void; reject: (e: unknown) => void }>();

function holeWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./arbeitWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as WorkerAntwort;
      const e = offen.get(msg.id);
      if (!e) return;
      offen.delete(msg.id);
      if (msg.fehler) e.reject(new Error(msg.fehler));
      else e.resolve(msg);
    };
    worker.onerror = (ev) => {
      for (const [, e] of offen) e.reject(new Error(ev.message || "arbeitWorker"));
      offen.clear();
    };
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

function sende(art: "ktx2" | "qbin", buf: ArrayBuffer, tablet = false): Promise<WorkerAntwort> {
  const w = holeWorker();
  if (!w) {
    if (art === "ktx2") return Promise.resolve({ id: 0, buf, roh: ktx2ParseRoh(buf) });
    const meta = qbinParseRoh(buf, tablet);
    const out = qbinKonvertiere(buf, meta);
    return Promise.resolve({ id: 0, buf, out, meta });
  }
  const id = ++seq;
  return new Promise<WorkerAntwort>((resolve, reject) => {
    offen.set(id, { resolve, reject });
    w.postMessage({ id, art, buf, tablet }, [buf]);
  });
}

/** KTX2 im Worker lesen; Puffer kommt uebertragen zurueck (keine Kopie). */
export async function ktx2ImWorker(buf: ArrayBuffer): Promise<{ buf: ArrayBuffer; roh: Ktx2Roh }> {
  const r = await sende("ktx2", buf);
  if (!r.roh) throw new Error("KTX2 ungueltig");
  return { buf: r.buf, roh: r.roh };
}

/** qbin im Worker lesen + VAT umrechnen; Puffer uebertragen (keine Kopie). */
export async function qbinImWorker(buf: ArrayBuffer, tablet: boolean): Promise<QbinErgebnis> {
  const r = await sende("qbin", buf, tablet);
  if (!r.meta) throw new Error("qbin ungueltig");
  return qbinBaue(r.buf, r.meta, r.out ?? null);
}
