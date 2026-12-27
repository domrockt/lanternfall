import { vatKonvertierenSync, type VatConvAuftrag } from "./vat";

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev: MessageEvent) => {
  const a = ev.data as VatConvAuftrag & { id: number };
  try {
    const r = vatKonvertierenSync(a);
    ctx.postMessage({ id: a.id, data: r.data, vatW: r.vatW, vatStride: r.vatStride }, [r.data.buffer]);
  } catch (e) {
    ctx.postMessage({ id: a.id, fehler: String((e as Error)?.message ?? e) });
  }
};
