# Ghi chú giao diện: Hồ sơ dạng tab (account-tabs)

Không Figma (chủ dự án chốt). Kế hoạch ngắn, **dùng lại hệ thống hiện có**: token Tailwind (`primary` #0F6B3A, `turf`, `turf-strong`, `chalk`, `muted`), font Be Vietnam Pro (thân) + Barlow Condensed (`font-heading`, chỉ tiêu đề lớn), theme sáng/tối và mùa Noel qua `html[data-season]` (không thêm màu cứng, chỉ dùng biến CSS nên đổi theo mùa tự động).

## Chủ đề: vạch sân

Hồ sơ là "thẻ cầu thủ" của người dùng. Điểm nhấn duy nhất: **dải bìa vẽ vạch sân** khi chưa có ảnh bìa, và **vòng tròn giữa sân quanh avatar**.

- Màu: nền dải bìa `bg-turf` (cố định xanh ở cả 2 theme), nét vạch `chalk` ~35% opacity; chữ trên bìa `chalk`. Tab đang chọn: nền `primary/10`, chữ `primary`, gạch dưới 2px (mobile) / vạch dọc 3px (cột trái) như vạch biên. Còn lại dùng `muted`, `border`.
- Chữ: tên người dùng ở đầu trang dùng `font-heading` (Barlow Condensed) cỡ 2xl–3xl; mọi thứ khác Be Vietnam Pro. h1 của từng tab dùng cỡ xl, không trang trí.
- Bố cục: 375px một cột: bìa tỉ lệ 3:1 (có `min-h`), avatar 96px chồng mép dưới bìa, thanh tab cuộn ngang bên dưới (snap, tab đang chọn tự cuộn vào giữa), nội dung. ≥ 1024px: cột trái 220px (avatar + tab xếp dọc), nội dung bên phải.
  ```
  [ bìa 3:1 + vạch sân SVG ]        | cột tab | nội dung |
  (o) Tên / email                    |
  [Thông tin][Mật khẩu][Phiên]...   (cuộn ngang < 1024px)
  ```
- Avatar: tròn, viền `ring-4 ring-background` để "cắt" khỏi bìa; chưa có ảnh thì chữ cái đầu trên nền 1 trong 8 màu cố định theo `id % 8` (chữ trắng, đạt AA).
- Chuyển động: không thêm; chỉ `transition-colors` ở tab. Tôn trọng `prefers-reduced-motion` (không có animation mới).
- Ngân sách JS: không thêm thư viện; công tắc dùng `radix-ui` có sẵn (Switch); SVG vạch sân viết tay, tĩnh.
- Không CLS: avatar 32px ở header và 96/128px ở hồ sơ có kích thước cố định; bìa có tỉ lệ cố định.

## Rà soát kế hoạch

Bản đầu định dùng gradient + ảnh minh hoạ chung; đổi sang vạch sân vẽ bằng SVG vì gắn với chủ đề sân thể thao, nhẹ và đổi màu theo mùa/theme qua token.
