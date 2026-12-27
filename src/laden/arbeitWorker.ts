import { ktx2ParseRoh, qbinParseRoh, qbinKonvertiere, type QbinMeta } from "./arbeit";

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev: MessageEvent) => {
  const a = ev.data as { id: number; art: "ktx2" | "qbin"; buf: ArrayBuffer; tablet?: boolean };
  try {
    if (a.art === "ktx2") {
      const roh = ktx2ParseRoh(a.buf);
      ctx.postMessage({ id: a.id, buf: a.buf, roh }, [a.buf]);
      return;
    }
    const meta: QbinMeta = qbinParseRoh(a.buf, a.tablet === true);
    const out = qbinKonvertiere(a.buf, meta);
    const transfer: Transferable[] = [a.buf];
    if (out) transfer.push(out);
    ctx.postMessage({ id: a.id, buf: a.buf, out, meta }, transfer);
  } catch (e) {
    ctx.postMessage({ id: a.id, buf: a.buf, fehler: String((e as Error)?.message ?? e) }, [a.buf]);
  }
};
