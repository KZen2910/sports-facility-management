# ADR-0036: Chủ đề theo âm lịch bằng bảng ngày Tết trong code web; lớp con giáp bằng thuộc tính `data-season-zodiac`

- **Ngày:** 2026-12-18
- **Trạng thái:** Chấp nhận (chủ dự án duyệt cùng design.md, 2026-12-18)
- **Bổ sung cho:** [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0026](0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md)

## Bối cảnh

ADR-0025 mô tả chủ đề theo mùa bằng khoảng `dd/MM` cố định lặp lại hằng năm (Noel 01/12 → 06/01). Quản lý sửa được khoảng này, tối đa 62 ngày, lưu ở 4 cột `start_month/start_day/end_month/end_day`, và script `<head>` tính "đang trong mùa" ở trình duyệt trước lần vẽ đầu.

Tết thì khác. Khoảng hiện là **23 tháng Chạp → mùng 7 tháng Giêng âm lịch**, nên ngày dương lịch đổi theo từng năm (2027: 30/01 → 12/02, 2030: 26/01 → 08/02). Vì vậy:

1. Script `<head>` phải biết ngày Tết của năm hiện tại mà không gọi mạng (không nháy, trang công khai giữ tĩnh / ISR).
2. Phải đúng **lịch Việt Nam (UTC+7)**. Có năm Tết Việt Nam lệch Tết Trung Quốc (UTC+8), ví dụ 1985, 2007 và **2030** (VN 02/02, TQ 03/02).
3. Trang trí có hai lớp: lớp Tết chung dùng mọi năm, và lớp con giáp chỉ có hình cho năm 2027 (Dê, Đinh Mùi). Năm chưa có bộ hình con giáp thì chỉ hiện lớp chung và không để khung trống.
4. Ngân sách: bảng ngày ≤ 1 KB, `globals.css` chỉ thêm ≤ 2 KB mỗi chủ đề, ngoài mùa 0 request.

## Các phương án

**Nguồn ngày Tết**

1. **Quản lý nhập ngày mỗi năm (DB):** không cần bảng trong code. Nhược điểm: Quản lý phải tra lịch hằng năm, quên nhập là Tết không hiện, nhập nhầm theo lịch Trung Quốc là lệch ngày. Chủ dự án đã loại (Q2).
2. **Thuật toán âm lịch (Hồ Ngọc Đức) chạy trong script `<head>`:** dùng được cho mọi năm. Nhược điểm: khoảng 2–3 KB mã nằm trong mọi trang HTML, và sai số tính ngày sóc gần nửa đêm khó kiểm trên máy người xem. Chủ dự án đã loại (Q3, cách b).
3. **Bảng ngày trong DB / API:** sửa được mà không cần deploy web. Nhược điểm: phải thêm bảng, migration và endpoint. Khi API lỗi, script vẫn cần một bảng dự phòng trong code, nên rốt cuộc vẫn có hai nguồn.
4. **Bảng ngày cố định trong code web (`web/src/lib/tet-calendar.ts`), 10 năm 2027–2036:** script `<head>` nhận bảng đã rút gọn (≈ 200 byte) và không gọi mạng. Mỗi dòng của bảng được một test đối chiếu với thuật toán Hồ Ngọc Đức chạy ở UTC+7; thuật toán chỉ nằm trong file test, không vào bundle. Nhược điểm: phải cập nhật bảng trước năm 2035 (test báo đỏ khi bảng còn dưới 2 năm phía trước).

**Gắn lớp con giáp**

A. **Component React đọc năm rồi render hình:** thêm JS ở trang công khai, hình chỉ có sau hydrate (nháy, có thể gây CLS).
B. **File CSS riêng cho từng năm (`tet-2027.css`):** script `<head>` phải chèn 2 `<link>`, thêm một request chặn render.
C. **Thuộc tính `data-season-zodiac="<khoá năm>"` trên `<html>`, do script `<head>` gắn; CSS chọn hình theo thuộc tính:** không thêm JS, có ngay từ lần vẽ đầu. Năm không có bộ hình thì không gắn thuộc tính, CSS rơi về lớp chung.

**Mô hình cấu hình (API / DB)**

- **(i)** Vẫn bắt Tết gửi `start` / `end` rồi bỏ qua: dữ liệu giả, dễ hiểu sai.
- **(ii)** Danh mục có thêm `calendar: "LUNAR"`. Chủ đề âm lịch không có `start` / `end` trong API, và 4 cột ngày trong DB cho phép `NULL`.

## Quyết định

- **Ngày Tết: phương án 4.** Bảng `TET_CALENDAR` trong `web/src/lib/tet-calendar.ts` (không import gì) ghi cho mỗi năm: năm, can chi, khoá con giáp, ngày dương của 23 tháng Chạp và của mùng 1. Mùng 7 suy ra bằng mùng 1 + 6 ngày. Khoảng hiện là 00:00 ngày 23 tháng Chạp → 23:59:59 mùng 7, giờ VN. Comment trong file ghi nguồn và cách kiểm. API **không** giữ bảng này, vì dòng trạng thái và cảnh báo trùng đều tính ở trình duyệt như Noel.
- **Con giáp: phương án C.** Script `<head>` và `applySeason` gắn `data-season-zodiac="dinh-mui"` khi chủ đề đang hiện là `tet` **và** năm Tết đang tới / đang diễn ra có bộ hình trong `TET_ART_YEARS`. Năm Tết đó là dòng đầu tiên trong bảng có mùng 7 ≥ hôm nay; quy tắc này áp cho cả "Tự động", "Luôn bật" và xem trước. Không có bộ hình, hoặc năm nằm ngoài bảng, thì gỡ thuộc tính. Phần chữ thật theo năm dùng `data-season-part="tet-<khoá>"`, ẩn mặc định trong `globals.css`.
- **Mô hình cấu hình: (ii).** Danh mục API thêm `calendar?: "LUNAR"`; Tết có `priority: 0` để thắng Noel (`priority: 1`). `PUT` của chủ đề âm lịch dùng schema riêng `{ mode, scope, version }`; gửi kèm `start` / `end` thì trả 400. Migration cho 4 cột ngày nhận `NULL`; dòng Noel không đổi. Response của Noel giữ nguyên dạng cũ, Tết có `calendar: "LUNAR"` và không có `start` / `end`.
- **Danh mục web điền mặc định cho mã bị thiếu:** API cũ hoặc lỗi một phần trả thiếu `tet` thì vẫn dùng mặc định của Tết ("Tự động", `TOGGLE`). Trước đây chỉ khi danh sách rỗng mới dùng mặc định.
- **Hướng dẫn thêm chủ đề** đổi thành: chủ đề cố định 3 bước như cũ; chủ đề âm lịch thêm bước 4 là bảng ngày (+ test đối chiếu) và, nếu có, khoá bộ hình con giáp.

## Hệ quả

- **Dễ hơn:** Tết tự hiện đúng ngày VN trong 10 năm mà không ai phải tra lịch; không thêm request, không nháy; thêm bộ con giáp năm sau chỉ cần hình, một khoá trong `TET_ART_YEARS` và các luật CSS dưới `[data-season-zodiac="<khoá>"]`.
- **Khó hơn / giới hạn:**
  - Bảng hết hạn sau mùng 7 Tết Bính Thìn (03/02/2036). Test "còn ≥ 2 năm phía trước" sẽ đỏ trên CI từ khoảng 15/02/2035, và bất kỳ PR nào lúc đó cũng phải cập nhật bảng trước.
  - "Hôm nay" vẫn theo đồng hồ máy người xem (seasonal Q11), nên biên 00:00 chính xác theo máy họ.
  - Kiểu `SeasonConfig` thành union (cố định / âm lịch). Script `<head>`, `parseSeasonConfig` và `ok()` phải giữ cùng quy tắc, có test so khớp như cũ.
  - Một migration nhỏ, không phá dữ liệu: các cột chỉ chuyển từ `NOT NULL` sang `NULL`.
  - Thứ tự danh sách của API đổi (Tết đứng trước Noel theo `priority`). Test cũ so cả mảng phải chuyển sang tìm theo `id`.
- **Việc thêm:** test bảng đối chiếu thuật toán UTC+7 (và test ghi rõ năm lệch Trung Quốc 2030); test parity script `<head>` ↔ hàm thuần ở các mốc biên; sửa `ensureCss` để đổi `<link>` khi chủ đề đổi (xem trước Tết trong mùa Noel).
