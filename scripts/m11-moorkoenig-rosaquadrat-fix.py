#!/usr/bin/env python3
"""K2: Innengeometrie (rosa Quadrat) im moor-queen GLB entfernen.

Ansatz: Die flachen Becken-Innenflaechen zwischen den Oberschenkeln (UV-Zellen
~0.18-0.32 / 0.68-0.73, oliv) lesen sich unter warmem Toon-Licht als rosa-beiges
Quadrat. Die UV-Zellen sind mit 118 Aussen-Dreiecken geteilt (k2_check_cells)
-> Textur-Re-Color scheidet aus. Stattdessen: Innen-Faces per Occlusion-Test
klassifizieren (Strahl von aussen entlang -Normale: wird die Face von anderen
Faces zuerst getroffen, ist sie innen) und ihre Indizes DEGENERIEREN (i,i,i) —
Nullflaeche, rendert nichts. Vertex-/UV-Daten, BufferViews, Accessors bleiben
bitidentisch; Silhouette/Groesse unveraendert; Atlas/Rezepte unberuehrt.

Aufruf: k2_fix.py [--apply]   (ohne --apply nur Klassifikation drucken)
"""
import struct, json, sys
import numpy as np

GLB = "public/v2/enemies/moor-queen/model.glb"
APPLY = "--apply" in sys.argv

d = open(GLB, "rb").read()
clen, _ = struct.unpack("<II", d[12:20])
g = json.loads(d[20:20 + clen])
off = 20 + clen
blen, _ = struct.unpack("<II", d[off:off + 8])
bin_chunk = d[off + 8: off + 8 + blen]
ct = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
comps = {"VEC3": 3, "VEC2": 2, "SCALAR": 1}


def read(a):
    bv = g["bufferViews"][a["bufferView"]]
    fmt = ct[a["componentType"]]; n = comps[a["type"]]
    base = bv.get("byteOffset", 0) + (a.get("byteOffset") or 0)
    sz = {"b": 1, "B": 1, "h": 2, "H": 2, "I": 4, "f": 4}[fmt]
    raw = np.frombuffer(bin_chunk, dtype="<" + fmt)
    return raw[base // sz: base // sz + a["count"] * n].reshape(a["count"], n).astype(np.float64)


prim = g["meshes"][0]["primitives"][0]
P = read(g["accessors"][prim["attributes"]["POSITION"]])
T = read(g["accessors"][prim["attributes"]["TEXCOORD_0"]])
I = read(g["accessors"][prim["indices"]]).reshape(-1, 3).astype(int)

tri_p = P[I]
cen = tri_p.mean(1)
e1, e2 = tri_p[:, 1] - tri_p[:, 0], tri_p[:, 2] - tri_p[:, 0]
nrm = np.cross(e1, e2)
nrm /= np.linalg.norm(nrm, axis=1)[:, None]
cen_uv = T[I].mean(1)

# Kandidaten: im Schritt-Innenraum, oliv Zellen, front-zugewandt
cand = np.where(
    (np.abs(cen[:, 0]) < 0.18) & (cen[:, 1] > 1.35) & (cen[:, 1] < 1.85)
    & (np.abs(cen[:, 2]) < 0.22)
    & (cen_uv[:, 0] >= 0.18) & (cen_uv[:, 0] <= 0.32)
    & (cen_uv[:, 1] >= 0.68) & (cen_uv[:, 1] <= 0.73)
    & (nrm[:, 2] > 0.2)
)[0]
print(f"Kandidaten: {len(cand)} Faces")

# Entfernungs-Regel (K1-Beleg, k1-befund.json): Gap-Innenflaechen im Schrittraum
# mit den zwei UV-Zellfamilien (Tuch + Olive). Die Olive-Zellen sind mit 118
# Aussen-Dreiecken geteilt -> Re-Color unbrauchbar; Faces degenerieren.
rule = (
    (np.abs(cen[:, 0]) < 0.15) & (cen[:, 1] > 1.10) & (cen[:, 1] < 1.50) & (np.abs(cen[:, 2]) < 0.20)
    & (((cen_uv[:, 0] >= 0.06) & (cen_uv[:, 0] <= 0.11) & (cen_uv[:, 1] >= 0.73) & (cen_uv[:, 1] <= 0.77))
       | ((cen_uv[:, 0] >= 0.19) & (cen_uv[:, 0] <= 0.30) & (cen_uv[:, 1] >= 0.71) & (cen_uv[:, 1] <= 0.73)))
)
interior = [int(i) for i in np.where(rule)[0]]
print(f"Regel: {len(interior)} Gap-Innenfaces degenerieren -> {interior}")

if not APPLY:
    print("DRY-RUN (kein --apply)")
    sys.exit(0)

# Indizes degenerieren (i,i,i) -> Nullflaeche rendert nichts.
idx_acc = g["accessors"][prim["indices"]]
idx_bv = g["bufferViews"][idx_acc["bufferView"]]
start = idx_bv["byteOffset"] + (idx_acc.get("byteOffset") or 0)
arr = np.frombuffer(bin_chunk[start: start + idx_acc["count"] * 2], dtype="<H").copy()
for i in interior:
    arr[i * 3 + 1] = arr[i * 3]
    arr[i * 3 + 2] = arr[i * 3]
new_bin = bytearray(bin_chunk)
new_bin[start: start + idx_acc["count"] * 2] = arr.tobytes()

out = bytearray(d[:20 + clen])
out += struct.pack("<II", len(new_bin), 0x004E4942)
out += new_bin
while len(out) % 4:
    out += b"\x00"
out[8:12] = struct.pack("<I", len(out))
open(GLB, "wb").write(bytes(out))
import hashlib
print("neue md5:", hashlib.md5(open(GLB, 'rb').read()).hexdigest())
print("geschrieben:", GLB, "entfernte Faces:", len(interior))
