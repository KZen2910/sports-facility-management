# ADR-0026: Trang trí theo mùa gắn bằng thuộc tính `data-*` và phần tử trang trí rỗng; cảnh Hero ghép mảnh

- **Ngày:** 2026-12-11
- **Trạng thái:** Chấp nhận (2026-12-12, duyệt cùng `docs/features/noel-nang-cao/design.md`)
- **Bổ sung cho:** [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md)

## Bối cảnh

ADR-0025 chốt: cấu hình mùa nằm trên `<html>` trước lần vẽ đầu, phần nhỏ trong `globals.css` (≤ 2 KB), phần nặng trong `public/themes/<id>.css` chỉ tải trong mùa; ảnh chỉ được tham chiếu từ file CSS đó để ngoài mùa có 0 request. Trang trí ở `seasonal-themes` chỉ dùng `::before` / `::after` trên khung có móc `data-season-slot`.

Chức năng `noel-nang-cao` cần thêm:

1. Trang trí **phụ thuộc trạng thái** của component (ô giờ Trống / Đã chọn / Đã đặt, bước tiến trình xong / hiện tại / chưa tới) mà không đổi chữ, màu, tên đọc.
2. Cảnh Hero **nhiều lớp** (trời, cây, đèn nhấp nháy riêng, trăng / mặt trời, 2 biến thể Sáng / Tối chuyển dần) – vượt quá 2 pseudo-element của một phần tử.
3. Hero không được thành phần tử LCP, chữ trắng trên cảnh phải đạt AA, Lighthouse ≥ 90 (trung vị 3 lần đo trên production).
4. Một ngoại lệ sản phẩm: cây trong Hero Sáng có tuyết đọng (trước đây "Sáng không có tuyết ở đâu").

## Các phương án

1. **Component React đọc mùa rồi render trang trí** (`useSeasonAttrs` + điều kiện): linh hoạt; nhưng thêm JS vào bundle chung và trang công khai, trang trí xuất hiện sau hydrate (nháy, CLS nếu không cẩn thận), ảnh dễ bị tham chiếu từ `src/` (phá quy tắc 0 request ngoài mùa).
2. **Chỉ CSS, móc bằng thuộc tính `data-*`** (mở rộng ADR-0025): component chỉ gắn thuộc tính trạng thái và, khi cần nhiều lớp, các phần tử rỗng `aria-hidden`; mọi kích thước, ảnh, chuyển động khai báo trong CSS chủ đề. Không JS mới, có từ lần vẽ đầu, ảnh vẫn chỉ trong CSS.
3. **Cảnh Hero là một ảnh lớn** (một SVG / WebP cả khung): dễ vẽ; nhưng là ứng viên LCP lớn nhất màn hình đầu, nặng, khó đảm bảo AA dưới chữ, khó làm bản 375px.
4. **Cảnh Hero ghép mảnh**: trời / sao / mặt cỏ bằng gradient CSS (0 request, không là ứng viên LCP), vật thể (cây, lớp đèn, trăng / mặt trời) là SVG nhỏ, mỗi mảnh một phần tử có kích thước riêng.

## Quyết định

- Chọn **phương án 2** cho mọi trang trí theo mùa:
  - `data-season-slot="<tên>"` trên khung (như cũ) cho `::before` / `::after`.
  - `data-season-deco="<tên>"` trên **phần tử rỗng** `aria-hidden`, `pointer-events:none`, `position:absolute`, khi cần nhiều lớp. Phần tử nằm trong HTML quanh năm, bị ẩn bằng `[data-season-part="noel"]` của `globals.css`; kích thước / ảnh chỉ khai báo trong CSS chủ đề. Test tĩnh cho phép `width` / `height` / `inset` trên các phần tử này nhưng vẫn cấm `padding` / `margin` / `gap` trên phần tử thật.
  - Thuộc tính trạng thái (`data-slot-status`, `data-slot-view`, `data-step-state`, `data-gift-play`) để CSS vẽ theo trạng thái; không thêm chữ, không đổi tên đọc.
  - Ảnh vẫn **chỉ** được tham chiếu từ `public/themes/<id>.css` (test TC-474).
- Chọn **phương án 4** cho cảnh Hero: Sáng / Tối chọn bằng `html.dark` trong CSS (khung đầu đúng cảnh), chỉ tải ảnh của biến thể đang hiện; biến thể còn lại tải sau `load` + idle khi mức có chuyển cảnh.
- Chữ trên cảnh giữ màu `--chalk`; màu trời ở vùng chữ phải đạt ≥ 4.5:1 với `--chalk` (test tự động).
- **Ngoại lệ tuyết**: tuyết đọng **vẽ tĩnh trong hình cây** ở Hero Sáng được phép. Tuyết rơi vẫn chỉ ở `SITE_FX` + Tối + khu khách + không giảm chuyển động; tuyết đọng góc ảnh vẫn chỉ ở Tối (ADR-0025, seasonal-themes Q23 giữ nguyên).

## Hệ quả

- Dễ hơn: thêm chủ đề khác (Tết) chỉ cần CSS + ảnh mới, dùng lại móc và phần tử trang trí sẵn có; không thêm JS ở trang công khai; ngoài mùa giữ 0 request.
- Khó hơn: DOM có vài phần tử rỗng quanh năm (vài chục byte HTML); vị trí trang trí phụ thuộc bố cục component nên đổi bố cục phải xem lại CSS chủ đề (E2E đo hình học bắt lỗi đè). Nghệ sĩ phải vẽ mảnh khít `viewBox` (cây đêm và lớp đèn chồng khít) thay vì vẽ một tranh.
- Việc cần làm thêm: cập nhật test `noel-assets.test.ts` (ngoại lệ `data-season-deco`, ngân sách gzip), test AA màu trời Hero, E2E kiểm LCP entry không phải ảnh `/themes/`.
