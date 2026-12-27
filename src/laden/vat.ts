/**
 * VAT-Datenentpackung (STRUKTUR L7): Umrechnung/Entpacken grosser
 * Figuren-Daten im Worker, nicht im Hauptfaden.
 */
export type VatModus = "rgb8" | "wrap8" | "wrap16";

export interface VatConvAuftrag {
  modus: VatModus;
  src: Uint8Array | Uint16Array;
  nvert: number;
  nframes: number;
  vatW: number;
  vatStride: number;
}

export interface VatConvErgebnis {
  data: Uint8Array | Uint16Array;
  vatW: number;
  vatStride: number;
}

export function vatKonvertierenSync(a: VatConvAuftrag): VatConvErgebnis {
  const { modus, nvert, nframes, vatW, vatStride } = a;
  if (modus === "rgb8") {
    const src = a.src as Uint8Array;
    const dst = new Uint8Array(vatW * vatStride * 2 * nframes * 4);
    const plane = vatW * vatStride;
    for (let f = 0; f < nframes; f++) {
      for (let ro = 0; ro < 2; ro++) {
        const so = (f * 2 + ro) * nvert * 3;
        const dBase = (f * 2 + ro) * plane * 4;
        for (let i = 0; i < nvert; i++) {
          const d = dBase + i * 4;
          const si = so + i * 3;
          dst[d] = src[si];
          dst[d + 1] = src[si + 1];
          dst[d + 2] = src[si + 2];
          dst[d + 3] = 255;
        }
      }
    }
    return { data: dst, vatW, vatStride };
  }
  if (modus === "wrap8") {
    const src = a.src as Uint8Array;
    const dst = new Uint8Array(vatW * vatStride * 2 * nframes * 4);
    const srcRow = nvert * 4;
    for (let f = 0; f < nframes; f++) {
      const sf = f * 2 * srcRow;
      const df = f * 2 * vatStride * vatW * 4;
      for (let r = 0; r < vatStride; r++) {
        const s0 = r * vatW * 4;
        const len = Math.min(vatW, nvert - r * vatW) * 4;
        dst.set(src.subarray(sf + s0, sf + s0 + len), df + s0);
        dst.set(src.subarray(sf + srcRow + s0, sf + srcRow + s0 + len), df + vatStride * vatW * 4 + s0);
      }
    }
    return { data: dst, vatW, vatStride };
  }
  const src = a.src as Uint16Array;
  const dst = new Uint16Array(vatW * vatStride * 2 * nframes * 4);
  const plane = vatW * vatStride;
  for (let f = 0; f < nframes; f++) {
    for (let ro = 0; ro < 2; ro++) {
      const so = (f * 2 + ro) * nvert * 4;
      const dBase = (f * 2 + ro) * plane * 4;
      for (let r = 0; r < vatStride; r++) {
        const s0 = r * vatW * 4;
        const len = Math.min(vatW, nvert - r * vatW) * 4;
        dst.set(src.subarray(so + s0, so + s0 + len), dBase + s0);
      }
    }
  }
  return { data: dst, vatW, vatStride };
}

let worker: Worker | null = null;
let seq = 0;
const offen = new Map<number, { resolve: (r: VatConvErgebnis) => void; reject: (e: unknown) => void }>();

function holeWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./vatWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { id: number; data: Uint8Array | Uint16Array; vatW: number; vatStride: number; fehler?: string };
      const eintrag = offen.get(msg.id);
      if (!eintrag) return;
      offen.delete(msg.id);
      if (msg.fehler) eintrag.reject(new Error(msg.fehler));
      else eintrag.resolve({ data: msg.data, vatW: msg.vatW, vatStride: msg.vatStride });
    };
    worker.onerror = (ev) => {
      for (const [, e] of offen) e.reject(new Error(ev.message || "vatWorker"));
      offen.clear();
    };
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

/** Entpackt/konvertiert im Worker; ohne Worker (Node/Tests) synchron. */
export async function vatKonvertieren(a: VatConvAuftrag): Promise<VatConvErgebnis> {
  const w = holeWorker();
  if (!w) return vatKonvertierenSync(a);
  const id = ++seq;
  return new Promise<VatConvErgebnis>((resolve, reject) => {
    offen.set(id, { resolve, reject });
    const buf = a.src.buffer;
    w.postMessage({ ...a, id }, [buf]);
  });
}
