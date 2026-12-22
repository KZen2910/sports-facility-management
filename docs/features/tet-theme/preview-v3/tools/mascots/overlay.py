"""Thêm <title>/aria-label và chữ tiếng Việt (path) lên SVG tư thế vector hoá từ ảnh Canva AI.

Chạy: python -P -E overlay.py <tu-the> <file.svg>
Chữ trên câu đối / lì xì do AI vẽ thường sai hoặc để trống -> phủ vùng chữ rồi chèn chữ path
(font Charm Bold, OFL) theo bảng TEXT bên dưới. Toạ độ theo khung SVG sau vectorize.py.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -P không tự thêm thư mục script
from compose import C, text_el  # noqa: E402

TITLES = {
    "de-canh-bep": "Dê ngồi canh nồi bánh chưng",
    "de-gio-cau-doi": "Dê giơ câu đối Vạn sự như ý",
    "de-trao-li-xi": "Dê trao lì xì",
    "de-chap-tay": "Dê chắp tay chúc Tết",
    "de-ngo-ngac": "Dê ngơ ngác ôm lì xì",
    "rai-ca-cau-doi": "Rái Cá giơ câu đối An khang thịnh vượng",
    "rai-ca-li-xi": "Rái Cá cầm bao lì xì",
    "rai-ca-canh-dao": "Rái Cá ôm cành đào",
    "lan-mua": "Lân múa chúc Tết",
}

def scroll_words(words: list[str], x: float, top: float, bottom: float, size: float,
                 color: str = C["kim"]) -> list[tuple[str, float, float, float, str]]:
    """Xếp từng từ theo cột dọc giữa top..bottom. Toạ độ tính bằng px trên ảnh Canva 1600 px."""
    step = (bottom - top) / len(words)
    return [(w, size, x, top + step * (i + .5) + size * .3, color) for i, w in enumerate(words)]


# Toạ độ đo trên ảnh Canva 1600 px; overlay đổi sang khung SVG bằng tỉ lệ vectorize (data-k).
TEXT: dict[str, list[tuple[str, float, float, float, str]]] = {
    # khung vàng câu đối x 616–977, y 574–1174
    "de-gio-cau-doi": scroll_words(["Vạn", "sự", "như", "ý"], 796.5, 650, 1105, 84),
    # giấy đỏ x 686–909, y 796–1182
    "rai-ca-cau-doi": scroll_words(["An", "khang", "thịnh", "vượng"], 797.5, 812, 1172, 64),
    # bao lì xì trơn x 711–875, y 724–982
    "rai-ca-li-xi": [("Lộc", 92, 793, 885, C["kim"])],
    # bao lì xì nghiêng ~12°: hoa vàng giữa bao được phủ đỏ, thay bằng chữ
    "de-trao-li-xi": [("Lộc", 74, 972, 748, C["kim"])],
}

# tư thế -> (góc xoay độ, tâm x, tâm y) theo px ảnh 1600, cho chữ trên vật bị nghiêng
ROT: dict[str, tuple[float, float, float]] = {"de-trao-li-xi": (12, 972, 722)}


# Mặt Lân vẽ lại bằng hình đơn giản: thân vector hoá với speckle lớn (để ≤ 8 KB) làm mất mắt, miệng, má.
# Toạ độ px trên ảnh Canva 1600 px; đặt trong <g transform="scale(k)">.
LAN_FACE = (
    '<g fill="#FFF8EC"><circle cx="752" cy="549" r="62"/><circle cx="1043" cy="469" r="64"/>'
    '<path d="M835 575L990 530L1000 600L925 675L850 650Z"/></g>'
    '<g fill="#EE9C7C"><circle cx="738" cy="654" r="49"/><circle cx="1108" cy="549" r="49"/></g>'
    '<g fill="#1A1210"><ellipse cx="752" cy="549" rx="54" ry="54"/><ellipse cx="1043" cy="469" rx="52" ry="58"/></g>'
    '<g fill="#FFF"><path d="M742 505Q690 550 738 600Q712 548 742 505ZM1040 424Q1084 440 1072 512Q1110 440 1040 424Z"/>'
    '<circle cx="749" cy="537" r="12"/><circle cx="1015" cy="459" r="12"/>'
    '<circle cx="749" cy="578" r="6"/><circle cx="1055" cy="490" r="6"/></g>'
    '<path d="M856 606Q895 602 914 572Q950 590 988 574Q990 655 925 661Q878 657 856 606Z" fill="#8E0E1C"/>'
    '<path d="M884 645Q925 590 984 616Q968 658 925 661Q902 659 884 645Z" fill="#EE9C7C"/>'
    '<path d="M842 595Q860 612 888 598Q912 588 914 566Q930 584 960 577Q992 568 991 553M914 566L910 548'
    'M706 462Q722 434 748 444M990 372Q1008 350 1036 364" fill="none" stroke="#6B3A1E" '
    'stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M876 540Q900 516 936 521Q938 546 910 556Q884 558 876 540Z" fill="#6B3A1E"/>'
)


def peach_flower(x: float, y: float, r: float) -> str:
    """Hoa đào 5 cánh, sáng hơn nền hồng đào để các bông không dính vào nhau."""
    import math
    petals = "".join(
        f'<circle cx="{x + math.cos(t) * r * .56:.1f}" cy="{y + math.sin(t) * r * .56:.1f}" r="{r * .42:.1f}"/>'
        for t in (math.radians(-90 + 72 * i) for i in range(5)))
    return (f'<g fill="#F9C6D0">{petals}</g><circle cx="{x:.1f}" cy="{y:.1f}" r="{r * .24:.1f}" fill="#C8102E"/>'
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r * .1:.1f}" fill="#F5C518"/>')


def fan_ribs(k: float) -> str:
    """Nan quạt cho de-canh-bep (màu quạt bị gộp vào màu lông khi lượng tử hoá)."""
    import math
    px, py, cx, cy, r = 1185, 765, 1310, 590, 172
    d = math.atan2(cy - py, cx - px)
    lines = []
    for i in range(-5, 6):
        f = d + math.radians(i * 13)
        lines.append(f"M{px * k:.1f} {py * k:.1f}L{(cx + math.cos(f) * r * .97) * k:.1f} {(cy + math.sin(f) * r * .97) * k:.1f}")
    return (f'<circle cx="{cx * k:.1f}" cy="{cy * k:.1f}" r="{r * k:.1f}" fill="none" stroke="{C["longt"]}" '
            f'stroke-width="2.2"/><path d="{"".join(lines)}" stroke="{C["longt"]}" stroke-width="1.6" '
            f'stroke-linecap="round" opacity=".85"/>')


def main() -> None:
    name, path = sys.argv[1], sys.argv[2]
    s = open(path, encoding="utf-8").read()
    title = TITLES.get(name, name)
    s = re.sub(r"<svg ([^>]*)>", lambda m: f'<svg {m.group(1)} role="img" aria-label="{title}"><title>{title}</title>',
               s, count=1)
    m = re.search(r' data-k="([\d.]+)"', s)
    k = float(m.group(1)) if m else 1.0
    s = re.sub(r' data-k="[\d.]+"', "", s)
    extra = "".join(text_el(w, sz * k, x * k, y * k, col) for w, sz, x, y, col in TEXT.get(name, []))
    if name == "de-trao-li-xi":
        extra = f'<circle cx="{970 * k:.1f}" cy="{719 * k:.1f}" r="{47 * k:.1f}" fill="#C8102E"/>' + extra
    if name == "rai-ca-canh-dao":
        extra += "".join(peach_flower(x * k, y * k, r * k) for x, y, r in
                         ((959, 662, 58), (1104, 558, 50), (812, 759, 48), (1063, 661, 30)))
    if extra and name in ROT:
        a, rx, ry = ROT[name]
        extra = f'<g transform="rotate({a} {rx * k:.1f} {ry * k:.1f})">{extra}</g>'
    if name == "lan-mua":
        extra = f'<g class="mat" transform="scale({k:.6f})">{LAN_FACE}</g>' + extra
    if name == "de-canh-bep":
        extra = fan_ribs(k) + extra
    if extra:
        s = s.replace("</svg>", f'<g class="cau-chu">{extra}</g></svg>')
    open(path, "w", encoding="utf-8").write(s)


if __name__ == "__main__":
    main()
