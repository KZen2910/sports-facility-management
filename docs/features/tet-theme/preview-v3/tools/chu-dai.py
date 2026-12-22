#!/usr/bin/env python3
"""Dựng 9 hình đầu trang của PR3 (tet-theme FE-21) từ font Charm Bold (OFL 1.1), chữ chỉ ở dạng path.

  dai-xuan-dinh-mui.svg      nhãn đỏ chữ vàng "Xuân Đinh Mùi" (đầu trang /staff/scan)
  dai-mung-xuan.svg          nhãn "Mừng Xuân" (năm không có con giáp)
  dai-chuc-mung-nam-moi.svg  nhãn "Chúc mừng năm mới" (ảnh bìa mặc định của khách)
  vien-mai.svg               vòng 12 bông mai bao ngoài avatar
  bong-mai.svg               một bông mai (điểm nhấn tab đang chọn)
  goc-camera-{tl,tr,bl,br}.svg  4 góc ngoài khung camera /staff/scan

Chạy: python tools/chu-dai.py   (cần fontTools; font nằm ở tools/mascots/fonts/Charm-Bold.ttf)
Chỉ ghi 9 file trên vào scene/; không chạm các hình đã duyệt khác. web/scripts/tet-assets.mjs đọc các file này.
"""
import math
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
FONT = TTFont(HERE / "mascots" / "fonts" / "Charm-Bold.ttf")
GLYPHS = FONT.getGlyphSet()
CMAP = FONT.getBestCmap()
UPM = FONT["head"].unitsPerEm
OUT = HERE.parent / "scene"

RED, GOLD, LIGHT_GOLD, DARK_RED = "#C8102E", "#C8962E", "#F5C518", "#8F0A20"


def text_path(text, size):
    """Path của cả dòng (gốc trái, đường cơ sở y = 0, y hướng xuống) và hộp bao [x1, y1, x2, y2]."""
    scale = size / UPM
    x = 0.0
    parts = []
    box = [1e9, 1e9, -1e9, -1e9]
    for ch in text:
        name = CMAP[ord(ch)]
        glyph = GLYPHS[name]
        if ch != " ":
            pen = SVGPathPen(GLYPHS, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
            matrix = (scale, 0, 0, -scale, x * scale, 0)
            glyph.draw(TransformPen(pen, matrix))
            parts.append(pen.getCommands())
            bounds = BoundsPen(GLYPHS)
            glyph.draw(TransformPen(bounds, matrix))
            if bounds.bounds:
                bx1, by1, bx2, by2 = bounds.bounds
                box = [min(box[0], bx1), min(box[1], by1), max(box[2], bx2), max(box[3], by2)]
        x += glyph.width
    return "".join(parts), box


PETAL = "M0,-1C-3.4,-2.6 -5.4,-7.4 -4.2,-10.1C-3,-12.4 3,-12.4 4.2,-10.1C5.4,-7.4 3.4,-2.6 0,-1Z"


def flower(cx, cy, scale):
    petals = "".join(f'<path transform="rotate({a})" d="{PETAL}"/>' for a in (0, 72, 144, 216, 288))
    return (
        f'<g transform="translate({cx:g} {cy:g}) scale({scale:g})">'
        f'<g fill="{LIGHT_GOLD}" stroke="{GOLD}" stroke-width=".8">{petals}</g>'
        f'<circle r="2.4" fill="{RED}"/></g>'
    )


def tag(text, height, pad_x, size):
    """Nhãn đỏ viền vàng, chữ vàng ở giữa, hai bông mai nhỏ ở hai đầu. Trả (svg, rộng, cao)."""
    d, (x1, y1, x2, y2) = text_path(text, size)
    text_w, text_h = x2 - x1, y2 - y1
    side = height / 2 + 15 + pad_x
    width = round(text_w + 2 * side)
    tx = (width - text_w) / 2 - x1
    ty = (height - text_h) / 2 - y1
    s = 0.5
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="{height / 2 - 1:g}" fill="{RED}" stroke="{GOLD}" stroke-width="2"/>'
        f'<rect x="4.5" y="4.5" width="{width - 9}" height="{height - 9}" rx="{height / 2 - 4.5:g}" fill="none" stroke="{GOLD}" stroke-width=".8" opacity=".7"/>'
        f"{flower(height * 0.5 + 2, height / 2, s)}{flower(width - height * 0.5 - 2, height / 2, s)}"
        f'<path transform="translate({tx:.1f} {ty:.1f})" fill="{LIGHT_GOLD}" d="{d}"/></svg>'
    )
    return svg, width, height


def ring(total=160, count=12, radius=68.0, bloom=0.55):
    c = total / 2
    flowers = "".join(
        flower(c + radius * math.cos(2 * math.pi * i / count - math.pi / 2),
               c + radius * math.sin(2 * math.pi * i / count - math.pi / 2), bloom)
        for i in range(count)
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" width="{total}" height="{total}">'
        f'<circle cx="{c:g}" cy="{c:g}" r="{radius:g}" fill="none" stroke="{GOLD}" stroke-width="1.2" opacity=".8"/>'
        f"{flowers}</svg>"
    )


def corner(transform):
    """Góc khung camera 40 x 40 (góc trên trái: hai nhánh đi sang phải và xuống), nét đậm hơn góc mây của hộp
    thoại vì chỉ vẽ ở cỡ 20 px. `transform` lật cho 3 góc còn lại."""
    body = (
        f'<path d="M3,40V16C3,8.5 8.5,3 16,3H40" fill="none" stroke="{GOLD}" stroke-width="3.4" stroke-linecap="round"/>'
        f'<path d="M3,40V22M22,3H40" fill="none" stroke="{LIGHT_GOLD}" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>'
        f"{flower(17, 17, 0.95)}"
    )
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">'
        f'<g transform="{transform}">{body}</g></svg>'
    )


def main():
    OUT.mkdir(exist_ok=True)
    for name, text, height, size in (
        ("dai-xuan-dinh-mui", "Xuân Đinh Mùi", 52, 34),
        ("dai-mung-xuan", "Mừng Xuân", 52, 34),
        ("dai-chuc-mung-nam-moi", "Chúc mừng năm mới", 56, 36),
    ):
        svg, w, h = tag(text, height, 0, size)
        (OUT / f"{name}.svg").write_text(svg + "\n", encoding="utf-8")
        print(name, w, h, len(svg))
    (OUT / "vien-mai.svg").write_text(ring() + "\n", encoding="utf-8")
    for name, transform in (
        ("goc-camera-tl", "translate(0 0)"),
        ("goc-camera-tr", "translate(40 0) scale(-1 1)"),
        ("goc-camera-bl", "translate(0 40) scale(1 -1)"),
        ("goc-camera-br", "translate(40 40) scale(-1 -1)"),
    ):
        (OUT / f"{name}.svg").write_text(corner(transform) + "\n", encoding="utf-8")
    one = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -14 28 28" width="28" height="28">'
        + flower(0, 0, 1.0) + "</svg>"
    )
    (OUT / "bong-mai.svg").write_text(one + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
