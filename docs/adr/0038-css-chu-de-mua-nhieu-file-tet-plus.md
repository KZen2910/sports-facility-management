# ADR-0038: CSS chủ đề mùa tách nhiều file, cùng điều kiện tải (`tet-plus.css`)

- **Ngày:** 2026-12-22
- **Trạng thái:** Đã chấp nhận (2026-12-22, duyệt cùng [tet-nang-cao/design.md](../features/tet-nang-cao/design.md), TQ-1)
- **Liên quan:** [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0026](0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md), [ADR-0036](0036-chu-de-am-lich-bang-ngay-tet-trong-code-va-lop-con-giap.md)

## Bối cảnh

Mỗi chủ đề mùa hiện có **một** file CSS nặng `public/themes/<id>.css`. File này do script `<head>` chèn (`blocking="render"`) khi chủ đề ở mức `SITE` / `SITE_FX`, nên ngoài mùa và ở `TOGGLE` không có request nào. `tet.css` đo được 6.954 B gzip trên trần 7.168 B (TC-1544), chỉ còn khoảng 0,2 KB. Chức năng tet-nang-cao thêm 12 điểm trang trí, cần khoảng 4–5 KB luật nữa, trong đó A, B, E nằm ở header / footer, tức là có ở mọi trang.

Ràng buộc:

- Ngoài mùa: 0 byte, 0 request (BR-04).
- CLS = 0, kể cả trên Firefox (không hỗ trợ `blocking="render"`).
- Lighthouse ≥ 90.

## Các phương án

1. **Nâng trần `tet.css`:** không thêm request. Nhược điểm: mỗi lần sửa một trong 12 điểm làm mất cache của toàn bộ `tet.css`; phải nới test PR1–PR3; không gỡ riêng được 12 điểm khi có lỗi.
2. **CSS theo trang / component** (như `home-tet.css`): có từ lần vẽ đầu. Nhược điểm: luật của header / footer rơi vào CSS chung của layout, mọi người dùng tải quanh năm cho phần trang trí chỉ dùng 14 ngày, và CSS này chặn hiển thị ở mọi trang.
3. **File phụ cùng điều kiện tải** (`SEASON_EXTRA_CSS = { tet: ["tet-plus"] }`): ngoài mùa 0 byte; cache và trần riêng; gỡ được cả nhóm. Nhược điểm: thêm 1 request song song (HTTP/2, cache 1 năm) khi trong mùa.

## Quyết định

Chọn **phương án 3**.

- Script `<head>` và `ensureCss` chèn `<link id="sfc-season-css-<tên>" blocking="render">` cho từng file phụ của chủ đề đang hiện, cùng điều kiện với file chính. Đổi chủ đề thì gỡ file phụ của chủ đề cũ.
- File phụ tuân theo đúng quy tắc của file chính: tiền tố mùa, hình chỉ tham chiếu trong file chủ đề, **không luật bố cục**. Nhờ vậy file tới trễ (Firefox) chỉ làm trang trí hiện chậm hơn, không gây CLS.
- Mỗi file có trần gzip riêng trong test: `tet.css` ≤ 7 KB, `tet-plus.css` ≤ 6 KB, tổng ≤ 13 KB.
- Luật bố cục cần có từ lần vẽ đầu vẫn đặt ở CSS theo trang hoặc biến thể Tailwind trong TSX (phương án 2, chỉ cho bố cục).

## Hệ quả

- Thêm file phụ cho chủ đề khác (ví dụ Noel) chỉ cần thêm tên vào `SEASON_EXTRA_CSS` và thêm test trần.
- Nếu Lighthouse tụt vì CSS chặn hiển thị, có thể bỏ `blocking` riêng ở file phụ (an toàn vì file không có luật bố cục) mà không đụng file chính.
- Test TC-348 ("đúng 1 link") đổi thành "đúng các link theo `SEASON_EXTRA_CSS`". Test `tet-assets.test.ts` đọc cả hai file và giữ ranh giới: slot mới chỉ được dùng trong file phụ.
