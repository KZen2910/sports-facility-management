"""Dựng các tư thế Dê / Rái Cá (bản v3) thành SVG.

Chạy: python -P -E compose.py   (ghi vào preview-v3/mascots/, rồi chạy svgo bằng build-all.sh)

Nguồn:
- Đầu Dê: parts/de-dau.svg, tách và vector hoá từ ảnh Canva AI "de-om-mai" (vectorize.py,
  head_crop.py). Mọi tư thế Dê dùng chung đầu này -> cùng mặt, cùng tỉ lệ, cùng màu.
- Thân, tay, áo dài, đạo cụ, Rái Cá: vẽ tay bằng hình học dưới đây (Canva hết lượt AI).
- Chữ: font Charm Bold (OFL), chuyển thành path bằng fontTools, không cần tải font trên web.
Toạ độ: khung đứng 360x600, tâm thân cx=180, ánh sáng từ trên trái (bóng tối ở phải/dưới).
"""
from __future__ import annotations

import math
import re
import unicodedata
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "mascots"
FONT = TTFont(HERE / "fonts" / "Charm-Bold.ttf")

C = {
    "son": "#C8102E", "tham": "#8E0E1C", "bong": "#6A0A16",
    "kim": "#F5C518", "nhu": "#C8962E", "mo": "#F7C06A",
    "muc": "#1A1210", "nga": "#FFF8EC", "ngab": "#EAD7BE", "trang": "#FFFFFF",
    "dao": "#F2A1B3", "ma": "#EE9C7C", "taih": "#F9CDB0",
    "long": "#D8B48C", "longs": "#E2C29C", "longt": "#B48A60",
    "go": "#6B3A1E", "cam": "#D2683F", "la": "#5E7C26", "las": "#8DAA3C",
    "rl": "#9A6440", "rlt": "#6E4228", "rk": "#F1DDBE",
}

# ---------------------------------------------------------------- chữ -> path
_gs = FONT.getGlyphSet()
_cmap = FONT.getBestCmap()
_upm = FONT["head"].unitsPerEm
_hmtx = FONT["hmtx"]


def text_path(txt: str, size: float, x: float, y: float, anchor: str = "middle") -> tuple[str, float]:
    """Trả về (d, width). y là đường chân chữ (baseline)."""
    s = size / _upm
    glyphs = []
    for ch in unicodedata.normalize("NFC", txt):
        glyphs.append(_cmap[ord(ch)])
    width = sum(_hmtx[g][0] for g in glyphs) * s
    x0 = x - width / 2 if anchor == "middle" else x
    pen = SVGPathPen(_gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    cx = x0
    for g in glyphs:
        tp = TransformPen(pen, (s, 0, 0, -s, cx, y))
        _gs[g].draw(tp)
        cx += _hmtx[g][0] * s
    return pen.getCommands(), width


def text_el(txt: str, size: float, x: float, y: float, fill: str, cls: str = "chu") -> str:
    d, _ = text_path(txt, size, x, y)
    return f'<path class="{cls}" fill="{fill}" d="{d}"/>'


# ---------------------------------------------------------------- phần dùng chung
def head_goat(tx: float = 17, ty: float = 8, s: float = 0.62) -> str:
    raw = (HERE / "parts" / "de-dau.svg").read_text(encoding="utf-8")
    inner = re.sub(r"^<svg[^>]*>|</svg>\s*$", "", raw.strip())
    return f'<g class="dau" transform="translate({tx} {ty}) scale({s})">{inner}</g>'


def hp(x: float, y: float, tx: float = 17, ty: float = 8, s: float = 0.62) -> tuple[float, float]:
    """Đổi toạ độ trong ảnh đầu (510x360) ra toạ độ khung."""
    return tx + x * s, ty + y * s


def eyes_happy() -> str:
    """Che mắt tròn bằng lông, vẽ mắt cười cong ^ ^ và vẽ lại má."""
    out = []
    for (ex, ey, rx, ry) in ((187, 223, 31, 33), (339, 187, 32, 34)):
        x, y = hp(ex, ey)
        out.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rx * .62:.1f}" ry="{ry * .62:.1f}" fill="{C["long"]}"/>')
        out.append(f'<path d="M{x - 11:.1f} {y + 4:.1f}q11 -13 22 0" fill="none" stroke="{C["muc"]}" '
                   f'stroke-width="4.2" stroke-linecap="round"/>')
    for (cx, cy) in ((179, 271), (363, 231)):
        x, y = hp(cx, cy)
        out.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="15.5" ry="12" fill="{C["ma"]}"/>')
    return "".join(out)


def mouth_open() -> str:
    """Miệng cười mở (che miệng cũ bằng màu mõm)."""
    x, y = hp(273, 266)
    return (f'<ellipse cx="{x:.1f}" cy="{y + 1:.1f}" rx="17" ry="8" fill="{C["nga"]}"/>'
            f'<path d="M{x - 10:.1f} {y - 3:.1f}h20q0 14 -10 14t-10 -14z" fill="{C["tham"]}"/>'
            f'<path d="M{x - 6:.1f} {y + 7:.1f}q6 -6 12 0q-2 4 -6 4t-6 -4z" fill="{C["dao"]}"/>')


def mouth_o() -> str:
    x, y = hp(273, 266)
    return (f'<ellipse cx="{x:.1f}" cy="{y + 1:.1f}" rx="17" ry="8" fill="{C["nga"]}"/>'
            f'<ellipse cx="{x:.1f}" cy="{y + 3:.1f}" rx="5.5" ry="7" fill="{C["tham"]}"/>')


def jaw() -> str:
    """Bo tròn cằm Dê: đầu tách từ ảnh AI bị cắt phẳng ở y≈206 (x 124–222) chỗ cổ áo cũ."""
    return (f'<path fill="{C["long"]}" d="M112 205C122 230 206 236 233 193L226 199L120 202Z"/>'
            f'<path fill="{C["longt"]}" d="M124 213C146 233 208 232 231 197C216 223 150 227 124 213Z"/>')


def stand_collar(main: str, dark: str, trim: str, cx: float = 176, y: float = 214) -> str:
    """Cổ áo dài đứng ôm dưới cằm (vẽ trước cằm để cằm phủ mép trên)."""
    return (f'<path fill="{main}" d="M{cx - 36} {y}Q{cx} {y + 18} {cx + 38} {y}L{cx + 40} {y + 18}'
            f'Q{cx} {y + 36} {cx - 38} {y + 18}Z"/>'
            f'Q{cx + 30} {y + 24} {cx + 18} {y + 27}Z"/>'
            f'<path fill="none" stroke="{trim}" stroke-width="3" stroke-linecap="round" '
            f'd="M{cx - 38} {y + 19}Q{cx} {y + 37} {cx + 40} {y + 19}"/>')


def mai_flower(x: float, y: float, r: float, petal: str, center: str, rot: float = 0) -> str:
    """Hoa 5 cánh (mai/đào) – cánh tròn, nhụy chấm."""
    ps = []
    for i in range(5):
        a = math.radians(rot + i * 72 - 90)
        ps.append(f'<circle cx="{x + math.cos(a) * r * .62:.1f}" cy="{y + math.sin(a) * r * .62:.1f}" r="{r * .5:.1f}"/>')
    return (f'<g fill="{petal}">{"".join(ps)}</g>'
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r * .26:.1f}" fill="{center}"/>')


def ao_dai(main: str, dark: str, trim: str, emb: str, emb_c: str, cx: float = 180,
           hem: float = 470, flowers: list[tuple[float, float]] | None = None) -> str:
    """Áo dài đứng: thân trước loe, tà sau thẫm lộ hai bên, xẻ tà, viền vàng, thêu hoa."""
    L, R = cx - 86, cx + 86
    back = (f'<path fill="{dark}" d="M{L + 4} 330C{L - 8} 390 {L - 18} 440 {L - 22} {hem + 6}'
            f'Q{cx} {hem + 30} {R + 22} {hem + 6}C{R + 18} 440 {R + 8} 390 {R - 4} 330Z"/>')
    body = (f'<path fill="{main}" d="M{cx - 34} 205C{L + 6} 208 {L - 8} 226 {L - 8} 262'
            f'L{L + 2} 330C{L - 2} 390 {L - 8} 430 {L - 10} {hem}Q{cx} {hem + 20} {R + 10} {hem}'
            f'C{R + 8} 430 {R + 2} 390 {R - 2} 330L{R + 8} 262C{R + 8} 226 {R - 6} 208 {cx + 34} 205Z"/>')
    shade = (f'<path fill="{dark}" opacity=".55" d="M{R + 8} 262L{R - 2} 330C{R + 2} 390 {R + 8} 430 {R + 10} {hem}'
             f'Q{R - 6} {hem + 6} {R - 18} {hem + 4}C{R - 14} 420 {R - 16} 370 {R - 20} 300Z"/>')
    hemline = (f'<path fill="none" stroke="{trim}" stroke-width="4" stroke-linecap="round" '
               f'd="M{L - 8} {hem - 2}Q{cx} {hem + 18} {R + 8} {hem - 2}"/>')
    slits = (f'<path fill="none" stroke="{trim}" stroke-width="3" stroke-linecap="round" '
             f'd="M{L + 2} 334C{L - 2} 390 {L - 7} 430 {L - 9} {hem - 4}M{R - 2} 334C{R + 2} 390 {R + 7} 430 {R + 9} {hem - 4}"/>')
    closure = (f'<path fill="none" stroke="{trim}" stroke-width="3.5" stroke-linecap="round" '
               f'd="M{cx + 12} 214C{cx + 30} 226 {cx + 52} 232 {cx + 70} 246"/>'
               f'<circle cx="{cx + 30}" cy="224" r="3.5" fill="{trim}"/>')
    collar = (f'<path fill="{main}" d="M{cx - 32} 194h64a6 6 0 0 1 6 6v8q-38 10 -76 0v-8a6 6 0 0 1 6-6z"/>'
              f'<path fill="none" stroke="{trim}" stroke-width="3" stroke-linecap="round" '
              f'd="M{cx - 36} 207q36 10 72 0"/>')
    fl = flowers if flowers is not None else [
        (cx - 50, 300), (cx + 44, 312), (cx - 30, 372), (cx + 40, 392), (cx - 56, 438), (cx + 6, 430), (cx + 58, 450)]
    em = "".join(mai_flower(x, y, 9, emb, emb_c, rot=(x * 7) % 72) for x, y in fl)
    return back + body + shade + slits + hemline + closure + em


def pants_legs(cx: float = 180, top: float = 462, fur: str = C["long"], furd: str = C["longt"],
               hoof: str = C["nga"], otter: bool = False) -> str:
    """Quần lụa trắng ngà ống phồng + chân (Dê: móng trắng ngà; Rái Cá: bàn chân tròn)."""
    o = []
    for side in (-1, 1):
        x = cx + side * 30
        o.append(f'<path fill="{fur}" d="M{x - 16} {top + 60}h32v40q-16 6 -32 0z"/>')
        if otter:
            o.append(f'<ellipse cx="{x + side * 4}" cy="{top + 104}" rx="22" ry="11" fill="{furd}"/>')
        else:
            o.append(f'<path fill="{hoof}" d="M{x - 17} {top + 94}h34v6q0 10 -9 10h-16q-9 0 -9 -10z"/>'
                     f'<path d="M{x} {top + 98}v12" stroke="{furd}" stroke-width="2.5" stroke-linecap="round"/>')
        o.append(f'<path fill="{C["nga"]}" d="M{x - 30} {top}h60c4 30 0 52 -10 64q-20 6 -40 0c-10 -12 -14 -34 -10 -64z"/>')
        o.append(f'<path fill="{C["ngab"]}" d="M{x + 14} {top + 4}h16c4 30 0 52 -10 64q-8 2 -14 2c6 -16 10 -40 8 -66z"/>')
        o.append(f'<path fill="{C["ngab"]}" d="M{x - 22} {top + 62}q22 6 44 0v6q-22 6 -44 0z"/>')
    return "".join(o)


def arm(points: str, sleeve: str, sleeve_d: str, cuff: str, w: float = 30) -> str:
    """Tay áo = nét dày bo tròn (2 tông), points là chuỗi lệnh path."""
    return (f'<path d="{points}" fill="none" stroke="{sleeve_d}" stroke-width="{w + 7}" '
            f'stroke-linecap="round" stroke-linejoin="round" transform="translate(1.5 2.5)"/>'
            f'<path d="{points}" fill="none" stroke="{sleeve}" stroke-width="{w}" '
            f'stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{points}" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="{w * .35:.1f}" '
            f'stroke-linecap="round" stroke-linejoin="round" transform="translate(-4 -4)"/>')


def cuff_band(x: float, y: float, ang: float, color: str, w: float = 36) -> str:
    return (f'<rect x="{-w / 2}" y="-5" width="{w}" height="10" rx="5" fill="{color}" '
            f'transform="translate({x} {y}) rotate({ang})"/>')


def paw(x: float, y: float, rx: float, ry: float, fur: str, furd: str, ang: float = 0) -> str:
    return (f'<g transform="translate({x} {y}) rotate({ang})">'
            f'<ellipse rx="{rx}" ry="{ry}" fill="{fur}"/>'
            f'<path d="M{-rx * .8:.1f} {ry * .35:.1f}Q0 {ry * 1.25:.1f} {rx * .8:.1f} {ry * .35:.1f}'
            f'Q0 {ry * .85:.1f} {-rx * .8:.1f} {ry * .35:.1f}z" fill="{furd}"/></g>')


def li_xi(x: float, y: float, w: float, h: float, ang: float = 0, text: bool = True) -> str:
    """Bao lì xì đỏ son viền vàng, nắp tam giác, chữ 'Lộc' vàng kim."""
    t = text_el("Lộc", h * .36, w / 2, h * .74, C["kim"]) if text else ""
    return (f'<g transform="translate({x} {y}) rotate({ang})">'
            f'<rect x="3" y="4" width="{w}" height="{h}" rx="6" fill="{C["bong"]}" opacity=".45"/>'
            f'<rect x="-2.5" y="-2.5" width="{w + 5}" height="{h + 5}" rx="7" fill="{C["kim"]}"/>'
            f'<rect width="{w}" height="{h}" rx="5" fill="{C["son"]}"/>'
            f'<rect x="{w * .62}" width="{w * .38}" height="{h}" rx="5" fill="{C["tham"]}" opacity=".35"/>'
            f'<rect x="4" y="4" width="{w - 8}" height="{h - 8}" rx="3" fill="none" stroke="{C["kim"]}" stroke-width="2.2"/>'
            f'<path d="M2 2L{w / 2} {h * .3}L{w - 2} 2Z" fill="{C["kim"]}"/>'
            f'<path d="M2 2L{w / 2} {h * .3}L{w - 2} 2" fill="none" stroke="{C["nhu"]}" stroke-width="1.5" stroke-linejoin="round"/>'
            f'<circle cx="{w / 2}" cy="{h * .3}" r="{w * .08:.1f}" fill="{C["son"]}" stroke="{C["kim"]}" stroke-width="2"/>{t}</g>')


def scroll(x: float, y: float, w: float, h: float, lines: list[str], size: float) -> str:
    """Câu đối cuộn giấy đỏ, trục vàng nhũ, chữ vàng kim xếp dọc từng từ."""
    o = [f'<rect x="{x + 4}" y="{y + 6}" width="{w}" height="{h}" fill="{C["bong"]}" opacity=".45"/>',
         f'<rect x="{x - 3}" y="{y}" width="{w + 6}" height="{h}" fill="{C["kim"]}"/>',
         f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{C["son"]}"/>',
         f'<rect x="{x + w * .7}" y="{y}" width="{w * .3}" height="{h}" fill="{C["tham"]}" opacity=".3"/>',
         f'<rect x="{x + 6}" y="{y + 8}" width="{w - 12}" height="{h - 16}" fill="none" stroke="{C["kim"]}" stroke-width="2"/>']
    for ry in (y - 6, y + h - 6):
        o.append(f'<rect x="{x - 12}" y="{ry}" width="{w + 24}" height="12" rx="6" fill="{C["nhu"]}"/>'
                 f'<rect x="{x - 12}" y="{ry}" width="{w + 24}" height="5" rx="2.5" fill="{C["mo"]}"/>'
                 f'<circle cx="{x - 14}" cy="{ry + 6}" r="7" fill="{C["kim"]}"/>'
                 f'<circle cx="{x + w + 14}" cy="{ry + 6}" r="7" fill="{C["kim"]}"/>')
    step = (h - 24) / len(lines)
    for i, word in enumerate(lines):
        o.append(text_el(word, size, x + w / 2, y + 14 + step * (i + .5) + size * .3, C["kim"]))
    return "".join(o)


def svg(vb: str, body: str, title: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{title}">'
            f'<title>{title}</title>{body}</svg>')


# ---------------------------------------------------------------- Dê
GOAT_COAT = dict(main=C["son"], dark=C["tham"], trim=C["mo"], emb=C["mo"], emb_c=C["ma"])


def goat_base(arms: str, extra_front: str = "", face: str = "", hem: float = 470) -> str:
    return (pants_legs() + ao_dai(**GOAT_COAT, hem=hem) + stand_collar(C["son"], C["tham"], C["mo"])
            + head_goat() + jaw() + face
            + arms + extra_front)


def de_chap_tay() -> str:
    a = (arm(f"M104 236C92 262 96 300 150 296", C["son"], C["tham"], C["mo"])
         + arm(f"M256 236C268 262 264 300 210 296", C["son"], C["tham"], C["mo"])
         + cuff_band(148, 296, 80, C["mo"]) + cuff_band(212, 296, -80, C["mo"])
         + paw(186, 292, 20, 18, C["long"], C["longt"], -10) + paw(174, 288, 18, 20, C["longs"], C["long"], 15))
    return svg("0 0 360 600", goat_base(a, face=eyes_happy()), "Dê chắp tay chúc Tết")


def de_trao_li_xi() -> str:
    env = li_xi(150, 236, 64, 86, -6)
    a = (arm("M104 236C88 270 98 300 140 300", C["son"], C["tham"], C["mo"])
         + arm("M256 236C276 268 262 304 222 302", C["son"], C["tham"], C["mo"])
         + cuff_band(140, 298, 84, C["mo"]) + cuff_band(222, 300, -84, C["mo"]))
    paws = paw(156, 296, 15, 13, C["long"], C["longt"], -20) + paw(210, 300, 15, 13, C["long"], C["longt"], 20)
    return svg("0 0 360 600", goat_base(a + env + paws, face=eyes_happy() + mouth_open()), "Dê trao lì xì")


def de_ngo_ngac() -> str:
    env = li_xi(148, 250, 66, 88, 4)
    a = (arm("M104 236C84 280 104 318 156 316", C["son"], C["tham"], C["mo"])
         + arm("M256 236C276 280 256 318 206 316", C["son"], C["tham"], C["mo"])
         + cuff_band(156, 314, 84, C["mo"]) + cuff_band(204, 314, -84, C["mo"]))
    paws = paw(168, 304, 14, 16, C["long"], C["longt"], -30) + paw(194, 306, 14, 16, C["long"], C["longt"], 30)
    q1 = text_el("?", 46, 318, 70, C["nhu"])
    q2 = text_el("?", 30, 340, 34, C["mo"])
    sweat = f'<path d="M64 120q-8 12 0 16q8 -4 0 -16z" fill="#BFE3F2"/>'
    return svg("0 0 360 600", goat_base(env + a + paws, face=mouth_o() + q1 + q2 + sweat), "Dê ngơ ngác ôm lì xì")


def de_gio_cau_doi() -> str:
    sc = scroll(116, 214, 128, 250, ["Vạn", "sự", "như", "ý"], 40)
    a = (arm("M104 236C78 240 84 214 108 212", C["son"], C["tham"], C["mo"])
         + arm("M256 236C282 240 276 214 252 212", C["son"], C["tham"], C["mo"])
         + cuff_band(104, 214, 100, C["mo"]) + cuff_band(256, 214, -100, C["mo"]))
    paws = paw(114, 206, 15, 13, C["long"], C["longt"], 10) + paw(246, 206, 15, 13, C["long"], C["longt"], -10)
    return svg("0 0 360 600", goat_base(a + sc + paws, face=eyes_happy() + mouth_open()),
               "Dê giơ câu đối Vạn sự như ý")


def de_canh_bep() -> str:
    """Dê ngồi ghế đẩu (nhìn chính diện), tay phải cầm quạt nan quạt về phía phải (bếp ở ngoài hình)."""
    wood, wood_l, wood_d = C["go"], "#8A5530", "#4E2A15"
    stool = (f'<path fill="{wood}" d="M76 470h14l-10 72h-12zM270 470h14l8 72h-12z"/>'
             f'<path fill="{wood_d}" d="M84 512h192v8h-192z"/>'
             f'<path fill="{wood}" d="M56 446h248a8 8 0 0 1 8 8v10a8 8 0 0 1 -8 8h-248a8 8 0 0 1 -8 -8v-10a8 8 0 0 1 8 -8z"/>'
             f'<path fill="{wood_l}" d="M56 446h248a8 8 0 0 1 8 8v2h-264v-2a8 8 0 0 1 8 -8z"/>')
    # cẳng chân thò ra dưới vạt áo: quần ngà ống phồng, móng ngà
    legs = ""
    for x in (150, 210):
        legs += (f'<path fill="{C["nga"]}" d="M{x - 24} 448h48c4 22 0 40 -8 50q-16 5 -32 0c-8 -10 -12 -28 -8 -50z"/>'
                 f'<path fill="{C["ngab"]}" d="M{x + 10} 450h14c4 22 0 40 -8 50q-6 2 -12 2c6 -14 8 -32 6 -52z"/>'
                 f'<path fill="{C["long"]}" d="M{x - 14} 494h28v24h-28z"/>'
                 f'<path fill="{C["nga"]}" d="M{x - 17} 512h34v6q0 10 -9 10h-16q-9 0 -9 -10z"/>'
                 f'<path d="M{x} 516v12" stroke="{C["longt"]}" stroke-width="2.5" stroke-linecap="round"/>')
    coat = ao_dai(**GOAT_COAT, hem=456, flowers=[(130, 300), (226, 312), (146, 372), (218, 392), (176, 430)])
    fan_x, fan_y = 318, 296
    ribs = "".join(
        f'<path d="M{fan_x} {fan_y}L{fan_x + math.cos(math.radians(a)) * 46:.1f} {fan_y + math.sin(math.radians(a)) * 46:.1f}" '
        f'stroke="{C["nhu"]}" stroke-width="2" stroke-linecap="round"/>' for a in range(-150, -20, 16))
    fan = (f'<path d="M{fan_x} {fan_y}L{fan_x - 40:.1f} {fan_y - 30:.1f}A50 50 0 0 1 {fan_x + 42:.1f} {fan_y - 27:.1f}Z" '
           f'fill="{C["mo"]}"/>'
           f'<path d="M{fan_x} {fan_y}L{fan_x + 10:.1f} {fan_y - 48:.1f}A50 50 0 0 1 {fan_x + 42:.1f} {fan_y - 27:.1f}Z" '
           f'fill="{C["nhu"]}" opacity=".45"/>{ribs}'
           f'<path d="M{fan_x} {fan_y}l-6 40" stroke="{C["go"]}" stroke-width="7" stroke-linecap="round"/>')
    a = (arm("M104 236C84 290 104 340 152 350", C["son"], C["tham"], C["mo"])
         + cuff_band(152, 350, 70, C["mo"]) + paw(166, 356, 16, 14, C["long"], C["longt"], 20)
         + arm("M256 236C282 262 292 300 300 320", C["son"], C["tham"], C["mo"])
         + cuff_band(299, 320, -25, C["mo"]))
    paw_r = paw(312, 336, 14, 15, C["long"], C["longt"], -20)
    body = (stool + legs + coat + stand_collar(C["son"], C["tham"], C["mo"]) + head_goat() + jaw()
            + mouth_open() + fan + a + paw_r)
    return svg("0 0 370 560", body, "Dê ngồi canh nồi bánh chưng")


def de_nho_64() -> str:
    """Dê nhỏ 64px: chỉ đầu, vẽ lại đơn giản (ít điểm) để nhẹ < 3 KB."""
    raw = (HERE / "parts" / "de-dau-nho.svg").read_text(encoding="utf-8")
    inner = re.sub(r"^<svg[^>]*>|</svg>\s*$", "", raw.strip())
    x0, y0, w, h = (float(v) for v in re.search(r'viewBox="([^"]+)"', raw).group(1).split())
    side = max(w, h)
    vb = f"{x0 - (side - w) / 2:g} {y0 - (side - h) / 2:g} {side:g} {side:g}"  # khung vuông cho icon 64px
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Dê"><title>Dê</title>{inner}</svg>'


# ---------------------------------------------------------------- Rái Cá
OTTER_COAT = dict(main=C["kim"], dark=C["nhu"], trim=C["son"], emb=C["son"], emb_c=C["kim"])


def head_otter(face_extra: str = "", happy: bool = False) -> str:
    """Đầu Rái Cá, vẽ theo cùng ngôn ngữ với mặt Dê (mắt to 2 chấm sáng, mũi nâu, miệng ω, má hồng)."""
    rl, rlt, rk = C["rl"], C["rlt"], C["rk"]
    eyes = ""
    for x, tilt in ((136, 1), (224, -1)):
        eyes += (f'<path d="M{x - 10} 84q10 -7 20 -1" fill="none" stroke="{C["go"]}" stroke-width="4" '
                 f'stroke-linecap="round"/>')
        if happy:
            eyes += (f'<path d="M{x - 11} 116q11 -13 22 0" fill="none" stroke="{C["muc"]}" stroke-width="4.2" '
                     f'stroke-linecap="round"/>')
        else:
            eyes += (f'<ellipse cx="{x}" cy="112" rx="15" ry="17" fill="{C["muc"]}"/>'
                     f'<circle cx="{x - 5}" cy="105" r="5.5" fill="#fff"/><circle cx="{x + 5}" cy="119" r="2.4" fill="#fff"/>')
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="2" fill="{C["go"]}" opacity=".45"/>' for x, y in (
        (150, 162), (143, 154), (157, 154), (210, 162), (217, 154), (203, 154)))
    return (
        f'<circle cx="94" cy="74" r="21" fill="{rl}"/><circle cx="94" cy="76" r="11" fill="{C["taih"]}"/>'
        f'<circle cx="266" cy="74" r="21" fill="{rl}"/><circle cx="266" cy="76" r="11" fill="{C["taih"]}"/>'
        f'<path fill="{rl}" d="M180 30c64 0 112 34 112 92c0 52 -44 88 -112 88s-112 -36 -112 -88c0 -58 48 -92 112 -92z"/>'
        f'<path fill="{rlt}" opacity=".45" d="M276 84c12 14 16 26 16 38c0 52 -44 88 -112 88c-24 0 -46 -5 -62 -14c78 8 152 -22 158 -112z"/>'
        f'<path fill="{rk}" d="M180 112c34 0 60 16 62 42c2 28 -26 48 -62 48s-64 -20 -62 -48c2 -26 28 -42 62 -42z"/>'
        + eyes
        + f'<ellipse cx="112" cy="146" rx="17" ry="12" fill="{C["ma"]}"/>'
          f'<ellipse cx="248" cy="146" rx="17" ry="12" fill="{C["ma"]}"/>'
          f'<path fill="{C["go"]}" d="M168 134q12 -6 24 0q2 8 -6 13q-6 4 -12 0q-8 -5 -6 -13z"/>'
          f'<ellipse cx="176" cy="135" rx="4" ry="2" fill="#fff" opacity=".6"/>'
          f'<path d="M180 149v5m-14 2q7 8 14 -2q7 10 14 2" fill="none" stroke="{C["muc"]}" stroke-width="3.2" '
          f'stroke-linecap="round" stroke-linejoin="round"/>'
        + dots + face_extra)


def otter_tail() -> str:
    return (f'<path fill="{C["rl"]}" d="M230 470c40 0 80 -6 96 -40c6 -14 4 -30 -4 -40c2 30 -26 46 -70 52z"/>'
            f'<path fill="{C["rlt"]}" d="M252 466c34 -4 62 -14 72 -36c4 -10 4 -22 -2 -40c8 30 -14 54 -70 60z"/>')


def otter_base(arms: str, front: str = "", happy: bool = False, face_extra: str = "") -> str:
    return (otter_tail()
            + pants_legs(fur=C["rl"], furd=C["rlt"], otter=True)
            + ao_dai(**OTTER_COAT)
            + stand_collar(C["kim"], C["nhu"], C["son"], cx=180, y=198)
            + head_otter(face_extra, happy)
            + arms + front)


def peach_branch(x: float, y: float, s: float = 1) -> str:
    br = (f'<g transform="translate({x} {y}) scale({s})">'
          f'<path d="M0 0C20 -40 40 -80 80 -110M40 -70C60 -78 80 -76 96 -66M26 -44C14 -64 4 -78 -14 -90" '
          f'fill="none" stroke="{C["go"]}" stroke-width="7" stroke-linecap="round"/>'
          f'<path d="M58 -92l14 -4l-6 12zM78 -70l14 6l-12 6zM4 -70l-12 -6l2 12z" fill="{C["las"]}"/>')
    fl = [(80, -112, 15, 0), (98, -66, 13, 20), (-16, -92, 13, 40), (40, -72, 14, 10), (18, -30, 11, 50)]
    for fx, fy, r, rot in fl:
        br += mai_flower(fx, fy, r, C["dao"], C["son"], rot)
        br += f'<circle cx="{fx - r * .25:.1f}" cy="{fy - r * .25:.1f}" r="{r * .18:.1f}" fill="#fff" opacity=".6"/>'
    for bx, by in ((60, -100), (110, -76), (-4, -80), (30, -56)):
        br += f'<circle cx="{bx}" cy="{by}" r="5" fill="#E77F98"/>'
    return br + "</g>"


def rai_ca_cau_doi() -> str:
    sc = scroll(116, 216, 128, 250, ["An", "khang", "thịnh", "vượng"], 34)
    a = (arm("M104 236C78 240 84 214 108 212", C["kim"], C["nhu"], C["son"])
         + arm("M256 236C282 240 276 214 252 212", C["kim"], C["nhu"], C["son"])
         + cuff_band(104, 214, 100, C["son"]) + cuff_band(256, 214, -100, C["son"]))
    paws = paw(114, 208, 15, 13, C["rl"], C["rlt"], 10) + paw(246, 208, 15, 13, C["rl"], C["rlt"], -10)
    return svg("0 0 360 600", otter_base(a + sc + paws, happy=True), "Rái Cá giơ câu đối An khang thịnh vượng")


def rai_ca_li_xi() -> str:
    env = li_xi(196, 214, 70, 94, 12)
    a = (arm("M104 236C86 276 100 306 146 300", C["kim"], C["nhu"], C["son"])
         + cuff_band(146, 300, 80, C["son"]) + paw(160, 296, 16, 14, C["rl"], C["rlt"], -10)
         + arm("M256 236C282 254 276 290 246 300", C["kim"], C["nhu"], C["son"])
         + cuff_band(248, 298, -60, C["son"]))
    paw_r = paw(236, 300, 16, 14, C["rl"], C["rlt"], 20)
    return svg("0 0 360 600", otter_base(a + env + paw_r, happy=True), "Rái Cá cầm bao lì xì")


def rai_ca_canh_dao() -> str:
    br = peach_branch(204, 324, 1.2)
    a = (arm("M104 236C86 276 112 318 166 310", C["kim"], C["nhu"], C["son"])
         + cuff_band(166, 310, 80, C["son"]) + paw(180, 306, 15, 14, C["rl"], C["rlt"], -10)
         + arm("M256 236C276 260 262 300 232 304", C["kim"], C["nhu"], C["son"])
         + cuff_band(234, 302, -70, C["son"]))
    paw_r = paw(224, 302, 16, 15, C["rl"], C["rlt"], 20)
    return svg("0 0 360 600", otter_base(a + br + paw_r), "Rái Cá ôm cành đào")


POSES = {
    "de-chap-tay": de_chap_tay, "de-trao-li-xi": de_trao_li_xi, "de-ngo-ngac": de_ngo_ngac,
    "de-gio-cau-doi": de_gio_cau_doi, "de-canh-bep": de_canh_bep, "de-nho-64": de_nho_64,
    "rai-ca-cau-doi": rai_ca_cau_doi, "rai-ca-li-xi": rai_ca_li_xi, "rai-ca-canh-dao": rai_ca_canh_dao,
}

if __name__ == "__main__":
    import sys
    want = sys.argv[1:] or list(POSES)
    for name in want:
        (OUT / f"{name}.svg").write_text(POSES[name](), encoding="utf-8")
        print(name)
