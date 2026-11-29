#!/usr/bin/env python3
"""m11-humanoid16-nachlauf-bake.py — Lane m11-enemies-humanoid16-nachlauf (K3).

Leitet Atlas-Zellen für die NEU geschmiedeten FAIL-Typen aus dem Re-Forge-done-Dir
ab, exakt nach der REBIND-Konvention (docs/lanes/m11-render3d-humanoid16-rebind.md K2,
am Alt-Bake verifiziert):

  - Quelle: <t>_albedo.png des done-Dirs, 2272² = 8 Richtungen in ZEILEN × 8 Frames in SPALTEN,
    284px-Zellen (2272/8).
  - Zellen-Crop mit 16px Inset im Albedoraum (≙ 48px Kontakt-Aequivalent).
  - Richtungen: Zeilen [0, 2, 4] + mirror(2)  → Atlas-Reihen S/W/N + gespiegeltes W.
  - Frames: Spalten [0, 2, 4, 6].
  - Smooth-Downscale (Pillow kennt kein Mitchell; rebind-Beleg: LANCZOS im RMSE-Rauschen)
    auf 128px-Zwischenzellen → 512², dann 512² → 384² (96px-Zellen, cell96-FIX).

QA-Hartgate (Claude 11:30Z, belegt in ~/games/.assetforge/requests.md):
  Verweigert die Ableitung (rc=2, keine Datei wird geschrieben), wenn
  - result.json.qa.profile_eye_ok ist false, ODER
  - das Rezept pin_colors hat und qa.pin_share_pct < 3.
  Der 9 PASS-Typen werden NICHT angefasst (nur per --types übergebene Typen).

Aufruf:
  python3 scripts/m11-humanoid16-nachlauf-bake.py --types ghoul voidcaller ...
      [--forge /home/ai/games/.assetforge] [--qa-protokoll <pfad>] [--dry-run]
Schreibt: public/v2/enemies/<t>/atlas.png + sheet.json (quelle/herleitung aktualisiert).
"""
import argparse
import hashlib
import json
import pathlib
import sys
import time

from PIL import Image

DIRS_SOURCE = [0, 2, 4]          # Zeilen: S(front), W(Seite), N(hinten)
FRAMES_SOURCE = [0, 2, 4, 6]     # Spalten
INSET = 16                        # px im Albedoraum (284px-Zellen)
INTERMEDIATE = 128                # Zwischenzelle
FINAL = 384                       # Atlas-Kante (4×96px)

def sha256_16(p: pathlib.Path) -> str:
    h = hashlib.sha256()
    h.update(p.read_bytes())
    return h.hexdigest()[:16]

def qa_gate(recipe: dict, result: dict) -> tuple[bool, str]:
    qa = result.get("qa") or {}
    if qa.get("profile_eye_ok") is not True:
        return False, f"profile_eye_ok != true (qa={qa})"
    if recipe.get("pin_colors"):
        share = qa.get("pin_share_pct")
        if share is None or share < 3:
            return False, f"pin_share_pct {share} < 3 bei gepinnten Familienfarben {recipe['pin_colors']}"
    return True, "ok"

def derive(albedo: Image.Image) -> Image.Image:
    w = albedo.size[0]
    cell = w // 8
    step = cell - 2 * INSET
    inter = Image.new("RGBA", (4 * INTERMEDIATE, 4 * INTERMEDIATE))
    rows = DIRS_SOURCE + [DIRS_SOURCE[1]]  # Reihe 3 = gespiegeltes W (Zeile 1)
    for r, src_row in enumerate(rows):
        mirror = r == 3
        for c, frame in enumerate(FRAMES_SOURCE):
            x0 = frame * cell + INSET
            y0 = src_row * cell + INSET
            tile = albedo.crop((x0, y0, x0 + step, y0 + step))
            tile = tile.resize((INTERMEDIATE, INTERMEDIATE), Image.LANCZOS)
            if mirror:
                tile = tile.transpose(Image.FLIP_LEFT_RIGHT)
            inter.paste(tile, (c * INTERMEDIATE, r * INTERMEDIATE))
    return inter.resize((FINAL, FINAL), Image.LANCZOS)

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--types", nargs="+", required=True)
    ap.add_argument("--forge", default="/home/ai/games/.assetforge")
    ap.add_argument("--repo", default=pathlib.Path(__file__).resolve().parents[1])
    ap.add_argument("--qa-protokoll", default=None)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    forge = pathlib.Path(args.forge)
    repo = pathlib.Path(args.repo)
    protokoll = {"gate": "profile_eye_ok==true UND pin_share_pct>=3 bei pin_colors", "typen": {}}
    rc = 0

    for t in args.types:
        recipe = json.loads((repo / f"assets/recipes/enemies/{t}.json").read_text())
        done = sorted((forge / "done").glob(f"*-{t}-*"), key=lambda p: p.name)[-1]
        result = json.loads((done / "result.json").read_text())
        albedo_path = done / f"{t}_albedo.png"
        if not albedo_path.exists():
            protokoll["typen"][t] = {"fehler": f"albedo fehlt in {done}"}
            rc = 3
            continue
        ok, grund = qa_gate(recipe, result)
        eintrag = {
            "doneDir": done.name,
            "albedo": str(albedo_path),
            "sha256_16": sha256_16(albedo_path),
            "mtime": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(albedo_path.stat().st_mtime)),
            "qa": result.get("qa"),
            "hartgate": {"ok": ok, "grund": grund},
        }
        if not ok:
            protokoll["typen"][t] = eintrag
            print(f"HARTGATE verweigert {t}: {grund}", file=sys.stderr)
            rc = 2
            continue
        if args.dry_run:
            protokoll["typen"][t] = eintrag
            continue
        atlas = derive(Image.open(albedo_path).convert("RGBA"))
        out_dir = repo / "public/v2/enemies" / t
        atlas.save(out_dir / "atlas.png")
        sheet_path = out_dir / "sheet.json"
        sheet = json.loads(sheet_path.read_text())
        sheet["quelle"] = {
            "doneDir": done.name,
            "albedo": albedo_path.name,
            "sha256_16": eintrag["sha256_16"],
            "mtime": eintrag["mtime"],
            "repost": False,
            "reforge": True,
        }
        suffix = ("NACHLAUF (m11-enemies-humanoid16-nachlauf): Zellen neu aus dem Re-Forge-done-Dir "
                  f"{done.name} abgeleitet, Konvention unverändert REBIND; QA-Hartgate "
                  f"profile_eye_ok/pin_share_pct bestanden (qa={result.get('qa')}).")
        sheet["herleitung"] = (sheet.get("herleitung", "") + " " + suffix).strip()
        sheet_path.write_text(json.dumps(sheet, indent=1, ensure_ascii=False) + "\n")
        protokoll["typen"][t] = eintrag
        print(f"gebaket {t}: {done.name} qa={result.get('qa')}")

    if args.qa_protokoll:
        p = pathlib.Path(args.qa_protokoll)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(protokoll, indent=1, ensure_ascii=False) + "\n")
    return rc

if __name__ == "__main__":
    sys.exit(main())
