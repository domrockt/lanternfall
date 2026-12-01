#!/usr/bin/env python3
"""Sechs-Waffen-Bogen (K5, m11-vfx-rezepte-restwaffen): alle 6 Basiswaffen in Farbe und als 1-bit-Silhouette.

Rendert JEDE Waffe mit demselben Werkzeug (vfxforge.py) und derselben Kamera-Neigung, ohne Helden und
Gegner - so wird nur die Form der Waffe verglichen. Bodenebenen (ground) werden wie im Spiel um sin(40 Grad)
gestaucht, aufrechte Billboards 1:1 gezeichnet.

  python3 art/vfx/tools/bow.py <out.png>

Waffen: die 4 Rezepte dieser Lane (thorn, storm, lantern, ember) plus Claudes Vorlagen
(frost-nova, flail-swing) aus ~/games/.vfx/recipes - unveraendert gelesen, nur gerendert.
"""
import importlib.util
import json
import math
import pathlib
import sys

TOOL = pathlib.Path.home() / "games/.tools/vfxforge.py"
spec = importlib.util.spec_from_file_location("vfxforge", TOOL)
vf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vf)

HERE = pathlib.Path(__file__).resolve().parents[1]          # art/vfx
LANE = HERE.parents[1]                                      # worktree root
REF = pathlib.Path.home() / "games/.vfx/recipes"

# name, recipe path, frame that carries the identity, one-line caption
WEAPONS = [
    ("ember", HERE / "recipes/ember.json", 0, 0, "Glutfunke: Komet"),
    ("thorn", HERE / "recipes/thorn.json", 1, 0, "Dornensalve: Nadelfaecher"),
    ("storm", HERE / "recipes/storm.json", 1, 0, "Sturmrune: Blitzsaeule"),
    ("lantern", HERE / "recipes/lantern.json", 2, 40, "Geisterlaterne: Rahmen+Pool"),
    ("frost-nova", REF / "frost-nova.json", 4, 0, "Frostnova: Ring+Scherben"),
    ("flail-swing", REF / "flail-swing.json", 0, 0, "Kettenflegel: Sichel"),
]
ELEV = 40.0
SCALE = 2


def ground_tile(S, PAL):
    idx = {n: i for i, n in enumerate(vf.NAMES)}
    return [[idx["nightMid"] if vf.bayer(x * 3, y * 7) > 0.12 else idx["nightSlate"] for x in range(S)]
            for y in range(S)]


def compose(recipe, PAL, frame, dy_shift=0):
    """One 128x128 tile: floor squashed, upright layers 1:1, colour + 1-bit mask."""
    S = recipe["size"]
    d = vf.render(recipe, PAL)[0]
    idx = {n: i for i, n in enumerate(vf.NAMES)}
    sq = math.sin(math.radians(ELEV))
    tile = ground_tile(S, PAL)
    mask = [[0] * S for _ in range(S)]

    def put(px_map, squash):
        for (x, y), ci in px_map.items():
            X = x
            Y = int(round(S / 2 + (y - S / 2) * squash + dy_shift))
            if 0 <= X < S and 0 <= Y < S:
                tile[Y][X] = ci
                mask[Y][X] = 1
    put(d["galpha"][frame], sq)
    put(d["alpha"][frame], 1.0)
    put(d["gadd"][frame], sq)
    put(d["add"][frame], 1.0)
    return tile, mask


def rows(tile, mask, PAL, onebit):
    out = []
    for y in range(len(tile)):
        r = bytearray()
        for x in range(len(tile[y])):
            if onebit:
                c = (242, 237, 216) if mask[y][x] else (10, 14, 22)
            else:
                c = vf.rgb(PAL[tile[y][x]])
            r += bytes((*c, 255)) * SCALE
        out += [r] * SCALE
    return out


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "shots/abnahme/m11-vfx-sechs-waffen.png")
    PAL = vf.load_palette(str(LANE / "src/palette.ts"))
    S = 128
    gap = 6
    tiles = []
    for name, path, frame, dy_shift, caption in WEAPONS:
        recipe = json.loads(path.read_text(encoding="utf-8"))
        tiles.append((name, caption, compose(recipe, PAL, frame, dy_shift)))
    W = (len(tiles) * S + (len(tiles) - 1) * gap) * SCALE
    H = (2 * S + gap) * SCALE
    img = [bytearray([10, 14, 22, 255] * W) for _ in range(H)]
    for i, (name, caption, (tile, mask)) in enumerate(tiles):
        for band, onebit in ((0, False), (1, True)):
            rows_px = rows(tile, mask, PAL, onebit)
            x0 = i * (S + gap) * SCALE
            y0 = band * (S + gap) * SCALE
            for y, r in enumerate(rows_px):
                img[y0 + y][x0 * 4:(x0 + S * SCALE) * 4] = r
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(vf.png_bytes(W, H, img))
    print(f"wrote {out} ({W}x{H}) color=row0 onebit=row1")
    for name, caption, _ in tiles:
        print(" ", name, "-", caption)


if __name__ == "__main__":
    main()
