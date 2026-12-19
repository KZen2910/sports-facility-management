"""Tách riêng phần đầu Dê từ ảnh gốc de-om-mai (Canva AI) thành PNG nền trắng.

Chạy: python -P -E head_crop.py <de-om-mai.png> <out.png>
Giữ: lông, tai, sừng, mõm, mắt, má. Bỏ: áo (đỏ/vàng), cành mai (vàng, xanh, nâu cành ở bên phải).
Đầu này dùng chung cho mọi tư thế Dê để cả bộ đồng bộ (bảng màu + tỉ lệ).
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert("RGB")).astype(int)
H, W, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]
yy, xx = np.mgrid[0:H, 0:W]

red = (r > 120) & (g < 90) & (b < 90) & (r - g > 80)           # áo đỏ, đỏ thẫm
yellow = (r > 200) & (g > 150) & (b < 120) & (r - b > 120) & (g - b > 80)
green = (g > r) & (g > b + 15)
brown_branch = (r < 140) & (g < 90) & (yy > 330) & (xx > 940)    # cành mai bên phải
keep_box = (yy < 640) & (xx > 330) & (xx < 1180)
drop = red | yellow | green | brown_branch | ~keep_box
# cổ áo dưới cằm: bỏ phần dưới đường cằm ở giữa
drop |= (yy > 560) & (xx > 640) & (xx < 960)
out = np.where(drop[..., None], 255, im).astype(np.uint8)
# bỏ đốm lẻ còn sót (vùng không trắng nhỏ, không nối với đầu)
mask = out.min(axis=2) < 232
lab, n = ndimage.label(mask)
sizes = ndimage.sum(mask, lab, range(1, n + 1))
big = np.argmax(sizes) + 1
keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 2000 or i + 1 == big])
keep = ndimage.binary_fill_holes(ndimage.binary_closing(keep, iterations=3))
out[~keep] = 255
Image.fromarray(out).crop((330, 40, 1180, 640)).save(dst)
print(dst)
