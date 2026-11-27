# Đợt 5 – Khu quản trị và nhân viên

Cập nhật: 2026-11-28. Chủ dự án nghiệm thu đợt 4 và cho làm tiếp. Chỉ sửa `web/`. Không vẽ lại Figma; chỗ lệch ghi vào mục 4.

## 1. Quyết định khi thiết kế: không thêm API

Kế hoạch ban đầu ghi "tìm khách ở `/staff` (API mới)". Khảo sát cho thấy **không cần API mới**:

- `GET /api/staff/venues/:slug/schedule` đã trả mọi đơn **hôm nay** của cụm, kèm `customer.name` và `customer.phone` (tài khoản demo nhận số đã che, `contactMasked`). Việc nhân viên cần là tìm nhanh khách **đang tới sân hôm nay** để check-in, nên lọc ngay trên dữ liệu đã tải là đủ, phản hồi tức thì.
- Không thêm bề mặt tấn công: tìm trên server theo số điện thoại sẽ phải xử lý riêng trường hợp số bị che (tránh dò số bằng cách thử từng chữ số). Lọc phía trình duyệt chỉ so trên số **đã che** nên không lộ thêm gì.
- Sắp xếp cột ở bảng admin chỉ dùng các kiểu sắp xếp API **đã có** (`sort` của danh sách đơn và danh sách khách); cột nào API chưa hỗ trợ thì không cho bấm sắp xếp (không sắp trong bộ nhớ một trang dữ liệu, vì sẽ sai khi có phân trang).
- Tài khoản được giao việc chỉ là nhân viên (`/api/admin/tasks/assignees`), nên "Việc của tôi" trên Kanban của admin không có nghĩa; thay bằng **lọc nhanh** theo hạn / chưa giao (mục 3.2).

## 2. Bảng dữ liệu admin

Áp dụng cho các bảng từ 1024px: đơn đặt sân (`admin-bookings/booking-list`), khách hàng (`people/customer-list`), nhân viên (`people/staff-list`). Dưới 1024px vẫn là danh sách thẻ như hiện tại.

| # | Mục | Cách làm |
| --- | --- | --- |
| 2.1 | Tiêu đề dính | `thead` dính đầu vùng cuộn (`sticky top-0`, nền `--background`, viền dưới), không che focus khi Tab xuống dòng dưới. |
| 2.2 | Sắp xếp cột | Cột có kiểu sắp xếp API hỗ trợ: tiêu đề là nút, bấm đổi `sort` trên URL (giữ các tham số khác, về trang 1). Cột đang sắp xếp có `aria-sort="ascending"`/`"descending"` và mũi tên; cột khác không có nút. Danh sách đơn: cột Giờ chơi (`start_asc` / `start_desc`). Khách hàng: Tên (`name_asc`), Ngày tạo (`created_desc`), Đơn sắp tới (`upcoming_desc`) – chỉ một chiều theo API, ghi trong `aria-label` của nút ("Sắp xếp theo tên A–Z"). Ô chọn "Sắp xếp" sẵn có giữ lại cho mobile; từ 1024px có thể ẩn nếu trùng. |
| 2.3 | Gọn / thoáng | Nút chuyển "Gọn / Thoáng" (`aria-pressed`) trên thanh công cụ của bảng: Thoáng = như hiện tại, Gọn = hàng thấp hơn (`py-1.5`, chữ `text-sm`). Lưu lựa chọn trong `localStorage` (bọc try/catch, mặc định Thoáng), dùng chung cho mọi bảng admin. |
| 2.4 | Chip bộ lọc + xoá lọc | Trang đơn đặt sân và khách hàng: hàng chip "Đang lọc" dưới thanh lọc (giống chip trên Kanban): mỗi chip có nút ✕ (`aria-label` "Bỏ lọc …") và nút "Xoá tất cả bộ lọc". Không hiện khi không có lọc nào. Dùng chung component chip với Kanban nếu được (tách `components/filters/active-filter-chips.tsx`). |

## 3. Kanban (`/admin/tasks`)

| # | Mục | Cách làm |
| --- | --- | --- |
| 3.1 | Đếm quá hạn trên tiêu đề cột | Cạnh số việc của cột hiện thêm "· 2 quá hạn" (chữ, không chỉ màu) khi có việc quá hạn chưa Xong; cột Xong không hiện. Dùng `dueState` sẵn có. Nếu bảng chỉ tải một phần việc của cột, ghi rõ cách đếm vào mục 4. |
| 3.2 | Lọc nhanh | Hàng nút lọc nhanh trên thanh công cụ: "Quá hạn" (`due=overdue`), "Hết hạn hôm nay" (`due=today`), "Chưa giao" (`assigneeId=unassigned`) – là lối tắt cho bộ lọc đang có, `aria-pressed`, bấm lại để bỏ. |
| 3.3 | Màu theo hạn | Thẻ việc: quá hạn → viền trái 3px màu `--destructive` + nhãn "Quá hạn"; hết hạn hôm nay → viền trái màu `--flag` + nhãn "Hôm nay"; còn lại không viền. Luôn có chữ, không chỉ màu; tương phản đạt AA. Thẻ ở cột Xong không tô. |

## 4. Nhân viên (`/staff`)

| # | Mục | Cách làm |
| --- | --- | --- |
| 4.1 | Tìm khách | Ô tìm "Tìm theo tên hoặc số điện thoại" trên lưới lịch hôm nay: lọc theo tên (không phân biệt hoa thường và dấu tiếng Việt) hoặc chữ số trong SĐT (bỏ khoảng trắng / dấu chấm). Kết quả hiện thành **danh sách** đơn khớp (giờ, sân, tên, trạng thái, nút Check-in nếu trong cửa sổ check-in) phía trên lưới; bấm dòng mở chi tiết đơn như hiện tại. Không khớp → "Không có khách nào khớp "…" hôm nay". Có `label`, nút xoá ô tìm (`aria-label`), phím Esc xoá. Hàm lọc là hàm thuần có test. |
| 4.2 | Nút check-in to | Trong chi tiết đơn và trong danh sách kết quả tìm: nút Check-in cao ≥ 48px, rộng hết khung trên mobile, màu chính. Ô đơn trên lưới đang trong cửa sổ check-in có dấu hiệu "Đến giờ check-in" (chữ + chấm cờ góc) để nhân viên thấy ngay. |

Ràng buộc chung: 4 trạng thái giữ nguyên; tiếng Việt; axe 0 lỗi ở 375 / 1024 / 1440 / 1920px (`/admin/bookings`, `/admin/customers`, `/admin/staff`, `/admin/tasks`, `/staff`); không cuộn ngang trang (bảng được cuộn trong khung của nó); dùng được bằng bàn phím; không đổi API.

## 5. Lệch so với Figma / ghi chú khi làm

(Frontend ghi vào đây khi làm xong.)
