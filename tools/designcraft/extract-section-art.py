#!/usr/bin/env python3
"""Take the artwork of the printed president sections out of the original pages.

  python3 tools/designcraft/extract-section-art.py [--december <Issue 4, December 2025 PDF from the archive>]

Writes public/designcraft/assets/sections/. Layers are copied as printed; only the torn paper is
extended, by mirroring, so it covers any width. Needs pymupdf and Pillow.
"""
import argparse, io
from pathlib import Path
import pymupdf
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2] / 'public/designcraft'
OUT = ROOT / 'assets/sections'

def layer(document, page, box):
    """The picture placed nearest to `box` on a page, with its transparency."""
    info = min((i for i in page.get_image_info(xrefs=True) if i['xref']), key=lambda i: sum(abs(a - b) for a, b in zip(i['bbox'], box)))
    raw = document.extract_image(info['xref'])
    picture = Image.open(io.BytesIO(raw['image'])).convert('RGB')
    if raw['smask']:
        picture.putalpha(Image.open(io.BytesIO(document.extract_image(raw['smask'])['image'])).convert('L').resize(picture.size))
    return picture

def drawing(page, wanted, dpi):
    """Vector artwork as a transparent picture."""
    found = [g for g in page.get_drawings() if g['fill'] and not g['color'] and wanted(g['rect'])]
    box = pymupdf.Rect(found[0]['rect'])
    for g in found: box |= g['rect']
    sheet = pymupdf.open(); target = sheet.new_page(width=box.width, height=box.height); shift = -box.tl
    for g in found:
        shape = target.new_shape()
        for op, *points in g['items']:
            points = [p + shift for p in points if isinstance(p, pymupdf.Point)] or points
            if op == 'l': shape.draw_line(*points)
            elif op == 'c': shape.draw_bezier(*points)
            elif op == 're': shape.draw_rect(points[0] + (shift.x, shift.y, shift.x, shift.y))
        shape.finish(fill=g['fill'], color=None, even_odd=g.get('even_odd') or False, closePath=True); shape.commit()
    made = target.get_pixmap(dpi=dpi, alpha=True)
    print('  drawn from', [round(v, 1) for v in box])
    return Image.open(io.BytesIO(made.tobytes('png')))

def save(name, picture, **options):
    OUT.mkdir(parents=True, exist_ok=True); path = OUT / name
    picture.save(path, optimize=True, **options); print(name, picture.size, path.stat().st_size)

def main():
    parser = argparse.ArgumentParser(description=__doc__); parser.add_argument('--december', type=Path); args = parser.parse_args()
    # President Answers, every issue of 2024-25.
    march = pymupdf.open(ROOT / 'originals/issue-7-march-2025-dfcbb959.pdf'); page = march[5]
    sheet = layer(march, page, (375, 400, 718, 757))
    # The print is wider than the picture's own proportions, so it is set to the printed ones first.
    strip = sheet.crop((0, 0, sheet.width, 356)); strip = strip.resize((sheet.width, round(356 * (357.4 / 1350) / (343 / 1073))), Image.LANCZOS)
    r, g, b, a = strip.split(); a = a.point(lambda v: 0 if v < 70 else min(255, round((v - 70) * 255 / 150) // 8 * 8 + 7)); grey = ImageOps.grayscale(Image.merge('RGB', (r, g, b))).point(lambda v: min(255, round(v * 1.045) // 4 * 4 + 2))
    strip = Image.merge('LA', (grey, a)); flat = strip.crop((0, 0, strip.width, 170))
    paper = Image.new('LA', (strip.width * 2, strip.height + 340)); y = 0
    for piece in (flat, ImageOps.flip(flat), strip):
        paper.paste(piece, (0, y)); paper.paste(ImageOps.mirror(piece), (strip.width, y)); y += piece.height
    save('torn-paper.png', paper)
    save('mascot.png', layer(march, page, (378, 502, 452, 557)).quantize(128))
    save('president-2024.png', layer(march, page, (584, 499, 707, 623)).convert('LA'))
    # Interim-President Question, October 2025: the press briefing.
    october = pymupdf.open(ROOT / 'originals/issue-2-october-2025-0eb630f7.pdf'); page = october[3]
    save('president-2025.png', layer(october, page, (130, 154, 249, 286)))
    save('podium.png', drawing(page, lambda q: q.x0 > 100 and q.x1 < 270 and q.y0 > 195 and q.y1 < 360 and q.width < 170, 450).quantize(64))
    save('hand.png', drawing(page, lambda q: q.x0 > 610 and q.x1 < 670 and q.y0 > 300 and q.y1 < 450, 450).quantize(32))
    # Interim-President Question, December 2025: notes taped to a photograph.
    if args.december:
        december = pymupdf.open(args.december); page = december[3]
        save('president-2025-scene.jpg', layer(december, page, (57, 120, 680, 439)).convert('RGB'), quality=90)
        save('tape.png', layer(december, page, (632, 383, 695, 453)).quantize(64))
        # The crumpled paper of the note, kept as its shadows so a note can be any colour.
        light = ImageOps.grayscale(layer(december, page, (409, 178, 628, 284)))
        creases = Image.new('LA', light.size, 0); creases.putalpha(light.point(lambda v: min(110, max(0, round((250 - v) * 0.9)) // 4 * 4)))
        save('creases.png', creases)

if __name__ == '__main__': main()
