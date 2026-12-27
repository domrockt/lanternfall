/** STRUKTUR K355: kleines Paketformat LFP1 fuer Startgegner-Dateien. */
export const PAK_MAGIC = "LFP1";

export function parsePak(buf: ArrayBuffer): Map<string, Uint8Array> {
  if (buf.byteLength < 8) throw new Error("pak zu kurz");
  const b = new Uint8Array(buf);
  const magic = String.fromCharCode(b[0], b[1], b[2], b[3]);
  if (magic !== PAK_MAGIC) throw new Error(`pak magic ungueltig: ${magic}`);
  const dv = new DataView(buf);
  const count = dv.getUint32(4, true);
  let p = 8;
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (p + 2 > buf.byteLength) throw new Error("pak Tabelle abgeschnitten");
    const nl = dv.getUint16(p, true); p += 2;
    if (p + nl + 8 > buf.byteLength) throw new Error("pak Eintrag abgeschnitten");
    const name = new TextDecoder().decode(b.subarray(p, p + nl)); p += nl;
    const off = dv.getUint32(p, true); const len = dv.getUint32(p + 4, true); p += 8;
    if (off + len > buf.byteLength) throw new Error(`pak Eintrag ausserhalb: ${name}`);
    out.set(name, b.subarray(off, off + len));
  }
  return out;
}

export async function ladePak(url: string): Promise<Map<string, Uint8Array>> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`pak ${r.status}: ${url}`);
  return parsePak(await r.arrayBuffer());
}
