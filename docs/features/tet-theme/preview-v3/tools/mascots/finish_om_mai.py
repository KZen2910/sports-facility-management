"""Hoàn thiện de-om-mai.svg sau vtracer + svgo.

Chạy: python -P -E finish_om_mai.py <de-om-mai.svg>
- Khung: viewBox để Dê có cùng tỉ lệ với các tư thế đứng khác (khung cao 600, sừng ở y≈15,
  móng ở y≈572, tâm thân x=180) -> đặt cùng chiều cao là cùng cỡ nhân vật.
- Nhụy hoa mai: phủ lại bằng path sạch (sau lượng tử hoá nhụy bị vỡ khối).
- Thêm <title>/aria-label.
Toạ độ đo trên ảnh gốc 1600x1600 (khung SVG gốc 600x600 = ảnh gốc x 0,375).
"""
import math
import re
import sys

K = 600 / 1600
# tâm nhụy (x, y) và bề rộng vùng nhụy, đo trên ảnh gốc 1600 px
CENTERS_1600 = [(1046, 559, 92), (1136, 639, 76), (881, 691, 114), (847, 927, 94)]
# hoa thêu trên áo (tâm, ảnh gốc 1600 px) – vẽ lại hoa 5 cánh tròn cho sạch
EMB_1600 = [(655, 1001), (923, 1005), (897, 1093), (670, 1137), (891, 1207), (728, 1216), (762, 746)]
KIM, NHU, CAM, MO = "#F5C518", "#C8962E", "#D2683F", "#F7C06A"


def stamen(cx: float, cy: float, w: float) -> str:
    r_cover = w * 0.42
    r_line = w * 0.36
    o = [f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r_cover:.1f}" fill="{KIM}"/>',
         f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{w * .2:.1f}" fill="{MO}"/>']
    lines, dots = [], []
    for i in range(9):
        a = math.radians(i * 40 + 10)
        x2, y2 = cx + math.cos(a) * r_line, cy + math.sin(a) * r_line
        lines.append(f"M{cx:.1f} {cy:.1f}L{x2:.1f} {y2:.1f}")
        dots.append(f'<circle cx="{x2:.1f}" cy="{y2:.1f}" r="{w * .045:.1f}"/>')
    o.append(f'<path d="{"".join(lines)}" stroke="{CAM}" stroke-width="{w * .03:.1f}" stroke-linecap="round" opacity=".9"/>')
    o.append(f'<g fill="{CAM}">{"".join(dots)}</g>')
    o.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{w * .08:.1f}" fill="{NHU}"/>')
    return "".join(o)


def emb_flower(cx: float, cy: float, r: float = 10.4) -> str:
    petals = "".join(
        f'<circle cx="{cx + math.cos(math.radians(i * 72 - 90)) * r * .62:.1f}" '
        f'cy="{cy + math.sin(math.radians(i * 72 - 90)) * r * .62:.1f}" r="{r * .5:.1f}"/>' for i in range(5))
    return (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * 1.15:.1f}" fill="#C8102E"/>'
            f'<g fill="{MO}">{petals}</g><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * .26:.1f}" fill="#EE9C7C"/>')


def main() -> None:
    p = sys.argv[1]
    s = open(p, encoding="utf-8").read()
    s = re.sub(r"<title>.*?</title>", "", s)
    s = re.sub(r"<svg [^>]*>", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="108 5 390 600" role="img" '
               'aria-label="Dê ôm cành mai"><title>Dê ôm cành mai</title>', s, count=1)
    over = "".join(emb_flower(x * K, y * K) for x, y in EMB_1600)
    over += "".join(stamen(x * K, y * K, w * K) for x, y, w in CENTERS_1600)
    s = s.replace("</svg>", f'<g class="nhuy">{over}</g></svg>')
    open(p, "w", encoding="utf-8").write(s)
    print(p)


if __name__ == "__main__":
    main()
