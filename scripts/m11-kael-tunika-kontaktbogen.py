#!/usr/bin/env python3
# m11-assets-kael-tunika K3: Kontaktbogen (4 Ansichten + Laufrahmen-Streifen) aus einem
# Asset-Schmiede-Job-Ordner. Muster: scripts/m11-kael-figure-probe.mjs (nearest, 2x).
# Nutzung: python3 scripts/m11-kael-tunika-kontaktbogen.py <job-dir>
# Ausgabe: shots/abnahme/m11-kael-tunika-kontaktbogen.png (2x nearest, grauer Grund).
import json, os, sys
from PIL import Image

job = sys.argv[1] if len(sys.argv) > 1 else ""
if not os.path.isdir(job):
    sys.exit(f"job-dir fehlt: {job}")
layout = json.load(open(os.path.join(job, "kael.json")))
sheet = Image.open(os.path.join(job, "kael_albedo.png")).convert("RGBA")
cols, rows = layout.get("frames", 8), layout.get("dirs", 8)
fw, fh = sheet.width // cols, sheet.height // rows

def frame(row, col):
    return sheet.crop((col * fw, row * fh, (col + 1) * fw, (row + 1) * fh))

def up(img, f=2):
    return img.resize((img.width * f, img.height * f), Image.NEAREST)

S = 2
views = [("front", 0), ("diag", 1), ("side", 2), ("back", 4)]
view_imgs = [up(frame(r, 0), S) for _, r in views]

# Streifen: 8 Walk-Frames, Reihe front (0) und side (2)
strip_front = [up(frame(0, c), S) for c in range(cols)]
strip_side = [up(frame(2, c), S) for c in range(cols)]

gap = 16
w1 = sum(i.width for i in view_imgs) + gap * (len(view_imgs) + 1)
w2 = sum(i.width for i in strip_front) + gap * (cols + 1)
W = max(w1, w2)
H = gap + fh * S + gap + fh * S + gap + fh * S + gap
bg = Image.new("RGBA", (W, H), (190, 190, 190, 255))

x = gap
for img in view_imgs:
    bg.paste(img, (x, gap), img)
    x += img.width + gap
x = gap
y2 = gap + fh * S + gap
for img in strip_front:
    bg.paste(img, (x, y2), img)
    x += img.width + gap
x = gap
y3 = y2 + fh * S + gap
for img in strip_side:
    bg.paste(img, (x, y3), img)
    x += img.width + gap

out = "shots/abnahme/m11-kael-tunika-kontaktbogen.png"
os.makedirs(os.path.dirname(out), exist_ok=True)
bg.convert("RGB").save(out)
print(out, bg.size, f"frames {fw}x{fh}, px={layout.get('px')}")
