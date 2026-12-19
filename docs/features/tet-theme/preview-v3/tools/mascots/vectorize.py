"""Đổi ảnh PNG nhân vật (Canva AI, nền trắng) sang SVG phẳng với bảng màu cố định.

Chạy: python -P -E vectorize.py <in.png> <out.svg> [--height 640] [--speckle 6]
Các bước: bỏ nền trắng nối với mép ảnh -> cắt sát -> thu nhỏ -> gán mỗi điểm ảnh
vào màu gần nhất trong PALETTE (giống nhau cho mọi tư thế, để cả bộ đồng bộ) ->
lọc đa số 3x3 bỏ răng cưa -> vtracer (spline, xếp chồng) -> hút fill về PALETTE.
Chỉ dùng cho trang xem trước; không đưa vào web/.
"""
import argparse
import re

import numpy as np
import vtracer
from PIL import Image, ImageFilter
from scipy import ndimage

# Bảng màu chung cho Dê + Rái Cá (brief: đỏ son, đỏ thẫm, vàng kim, vàng nhũ,
# mực đen, trắng ngà, hồng đào; phụ: lông nâu sữa + tông tối, lá xanh).
PALETTE = {
    "do-son": "#C8102E", "do-tham": "#8E0E1C", "do-bong": "#6A0A16",
    "vang-kim": "#F5C518", "vang-nhu": "#C8962E", "vang-mo": "#F7C06A",
    "muc": "#1A1210", "trang-nga": "#FFF8EC", "nga-bong": "#EAD7BE", "trang": "#FFFFFF",
    "hong-dao": "#F2A1B3", "ma-hong": "#EE9C7C", "tai-hong": "#F9CDB0",
    "long": "#D8B48C", "long-sang": "#E2C29C", "long-toi": "#B48A60",
    "nau-go": "#6B3A1E", "cam": "#D2683F",
    "la": "#5E7C26", "la-sang": "#8DAA3C",
    "rai-long": "#9A6440", "rai-long-toi": "#6E4228", "rai-kem": "#F1DDBE",
}
# Màu nguồn hay gặp trong ảnh AI -> tên màu đích (để gán đúng vùng, không lẫn sang màu khác).
ALIAS = {
    "#D9A876": "long", "#D2A06C": "long", "#C99560": "long-toi", "#AF7546": "long-toi",
    "#DFBEA1": "long-sang", "#E8D4BD": "nga-bong", "#F9EBD6": "trang-nga",
    "#E5935E": "ma-hong", "#F7BD67": "vang-mo", "#E4A327": "vang-nhu",
    "#68381A": "nau-go", "#281509": "muc", "#3E2414": "muc", "#6D020E": "do-bong", "#800211": "do-tham",
    "#C0081F": "do-son", "#F5C82B": "vang-kim", "#5E7C26": "la", "#CE6440": "cam",
}


def hex2rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def remove_bg(rgb: np.ndarray) -> np.ndarray:
    near_white = rgb.min(axis=2) > 232
    lab, _ = ndimage.label(near_white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    bg = ndimage.binary_opening(bg, iterations=2)
    return np.where(bg, 0, 255).astype(np.uint8)


def nearest(img: np.ndarray, pal: np.ndarray) -> np.ndarray:
    """Khoảng cách 'redmean' (gần cảm nhận mắt người hơn RGB thường)."""
    p = img.reshape(-1, 1, 3).astype(float)
    q = pal.reshape(1, -1, 3).astype(float)
    rm = (p[..., 0] + q[..., 0]) / 2
    d = ((2 + rm / 256) * (p[..., 0] - q[..., 0]) ** 2 + 4 * (p[..., 1] - q[..., 1]) ** 2
         + (2 + (255 - rm) / 256) * (p[..., 2] - q[..., 2]) ** 2)
    return d.argmin(axis=1).reshape(img.shape[:2])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--height", type=int, default=640)
    ap.add_argument("--scale", type=float, default=0,
                    help="tỉ lệ cố định so với ảnh gốc (ưu tiên hơn --height) để mọi tư thế cùng cỡ")
    ap.add_argument("--fit", type=float, default=0,
                    help="ép chiều cao nhân vật (đơn vị khung) – dùng cho tư thế đứng: 557")
    ap.add_argument("--frame", default="",
                    help="đặt khung chung: tên màu áo (vd do-son) -> tâm áo ở x=180, chân ở y=572, cao 600")
    ap.add_argument("--speckle", type=int, default=6)
    ap.add_argument("--mode", type=int, default=3, help="cỡ bộ lọc ModeFilter làm mịn vùng màu (số lẻ)")
    ap.add_argument("--length", type=float, default=4.0, help="vtracer length_threshold: lớn hơn thì ít điểm hơn")
    ap.add_argument("--remap", default="", help="đổi màu trong vùng ảnh gốc: x0,y0,x1,y1:tu>den,tu>den;...")
    ap.add_argument("--debug", default="", help="lưu ảnh đã lượng tử hoá (PNG)")
    ap.add_argument("--exclude", default="", help="tên màu bỏ khỏi bảng, cách nhau dấu phẩy")
    a = ap.parse_args()
    ex = a.exclude.split(",")
    names = [n for n in PALETTE if n not in ex]
    pal = np.array([hex2rgb(PALETTE[n]) for n in names], dtype=np.uint8)
    # bảng dùng để gán điểm ảnh = màu đích + màu nguồn (alias)
    m_names = names + [v for v in ALIAS.values() if v not in ex]
    m_pal = np.array([hex2rgb(PALETTE[n]) for n in names]
                     + [hex2rgb(k) for k, v in ALIAS.items() if v not in ex], dtype=np.uint8)
    m_to_out = np.array([names.index(n) for n in m_names], dtype=np.uint8)

    im = Image.open(a.src).convert("RGB")
    rgb = np.asarray(im)
    alpha = remove_bg(rgb)
    ys, xs = np.nonzero(alpha)
    pad = 6
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0),
           min(xs.max() + pad, rgb.shape[1]), min(ys.max() + pad, rgb.shape[0]))
    if a.fit:
        rows = np.nonzero((alpha[:, 3:-3] > 0).any(axis=1))[0]
        rows = rows[(rows > 2) & (rows < alpha.shape[0] - 3)]  # bỏ viền ảnh xuất
        scale = a.fit / (rows.max() - rows.min())
    else:
        scale = a.scale or a.height / (box[3] - box[1])
    size = (round((box[2] - box[0]) * scale), round((box[3] - box[1]) * scale))
    im = im.crop(box).resize(size, Image.LANCZOS)
    al = Image.fromarray(alpha).crop(box).resize(size, Image.LANCZOS)
    al = al.filter(ImageFilter.GaussianBlur(0.6)).point(lambda v: 255 if v > 127 else 0)

    idx = m_to_out[nearest(np.asarray(im), m_pal)]
    idx = np.asarray(Image.fromarray(idx, "L").filter(ImageFilter.ModeFilter(a.mode)))
    for rule in filter(None, a.remap.split(";")):
        region, pairs = rule.split(":")
        x0, y0, x1, y1 = (int(float(v) * scale) for v in region.split(","))
        idx = idx.copy()
        part = idx[y0:y1, x0:x1]
        for pair in pairs.split(","):
            src, dst = pair.split(">")
            part[part == names.index(src)] = names.index(dst)
    rgba = np.dstack([pal[idx], np.asarray(al)]).astype(np.uint8)
    if a.debug:
        Image.fromarray(rgba, "RGBA").save(a.debug)

    cfg = vtracer.Config(
        mode="spline", hierarchical="stacked", filter_speckle=a.speckle,
        color_precision=8, layer_difference=1, corner_threshold=60,
        length_threshold=a.length, max_iterations=10, splice_threshold=45, path_precision=2,
    )
    svg = vtracer.convert_pixels(rgba.tobytes(), size[0], size[1], cfg)

    def snap(m: re.Match) -> str:
        c = np.array(hex2rgb(m.group(1)), dtype=np.uint8).reshape(1, 1, 3)
        return 'fill="%s"' % PALETTE[names[int(nearest(c, pal)[0, 0])]]

    svg = re.sub(r'fill="#([0-9A-Fa-f]{6})"', snap, svg)
    # giữ chấm sáng trong mắt (vùng trắng nhỏ mà filter_speckle đã bỏ) bằng ellipse
    dots = []
    light = [names.index(n) for n in ("trang", "trang-nga") if n in names]
    dark = [names.index(n) for n in ("muc", "nau-dam", "nau-go") if n in names]
    lab, n = ndimage.label(np.isin(idx, light))
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if not (2 <= h <= 3 * a.speckle and 2 <= w <= 3 * a.speckle):
            continue
        comp = lab == i
        ring = ndimage.binary_dilation(comp, iterations=2) & ~comp
        if np.isin(idx[ring], dark).mean() < 0.6:   # chỉ lấy chấm nằm trong vùng tối (con ngươi)
            continue
        cy, cx = (sl[0].start + sl[0].stop) / 2, (sl[1].start + sl[1].stop) / 2
        dots.append(f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{w / 2:.1f}" ry="{h / 2:.1f}" fill="#FFFFFF"/>')
    svg = svg.replace("</svg>", "".join(dots) + "</svg>")
    svg = re.sub(r"<\?xml[^>]*>\s*", "", svg)
    vb = f"0 0 {size[0]} {size[1]}"
    if a.frame:
        alpha_np = np.asarray(al) > 0
        coat = np.isin(idx, [names.index(n) for n in a.frame.split(",") if n in names]) & alpha_np
        cx = float(np.nonzero(coat)[1].mean())
        rows = np.nonzero(alpha_np.any(axis=1))[0]
        cols = np.nonzero(alpha_np.any(axis=0))[0]
        bottom = float(rows.max())
        x0 = min(cx - 180, cols.min() - 4)
        x1 = max(cx + 180, cols.max() + 4)
        vb = f"{x0:.0f} {bottom - 572:.0f} {x1 - x0:.0f} 600"
        print(f"frame: cx={cx:.0f} bottom={bottom:.0f} height={bottom - rows.min():.0f}")
    svg = re.sub(r"<svg [^>]*>",
                 f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" data-k="{scale:.6f}">', svg, count=1)
    with open(a.dst, "w", encoding="utf-8") as f:
        f.write(svg)
    used = sorted(set(re.findall(r'fill="(#[0-9A-F]{6})"', svg)))
    print(a.dst, size, len(svg), f"{len(used)} mau")


if __name__ == "__main__":
    main()
