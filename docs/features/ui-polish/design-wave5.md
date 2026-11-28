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

Làm xong 2026-11-28, chỉ sửa `web/`, không đổi API. Không vẽ lại Figma. Quyết định và chỗ lệch:

- **Mục 2 (bảng admin):** component chung ở `components/data-table/` (khung bảng, tiêu đề sắp xếp, nút Gọn, kho lưu mật độ) và `components/filters/active-filter-chips.tsx` (Kanban dùng lại). Bảng khách và nhân viên hiện từ **768px** (như trước, không đổi sang 1024px), nên các tính năng bảng áp dụng từ 768px ở hai trang này; bảng đơn từ 1024px.
- **Tiêu đề dính:** bảng cuộn trong khung cao `max(24rem, 100dvh - 14rem)` (nếu không, `sticky` không có vùng cuộn dọc để bám); `scroll-pt-12` để focus không bị tiêu đề che. Viền dưới của tiêu đề dùng bóng `box-shadow` vì viền thật mất khi dính.
- **Sắp xếp cột:** đơn đặt sân gộp hai cột Ngày và Giờ thành **một cột "Giờ chơi"** (hai chiều). Khách: Họ tên (A–Z), Sắp tới (nhiều nhất), Ngày đăng ký (mới nhất), mỗi cột một chiều như API. Nhân viên: API không có `sort` nên không cột nào sắp được. `aria-label` của nút ghép tên cột ("Họ tên, sắp xếp theo tên A–Z") để tên đọc được chứa chữ đang hiện. Ô chọn "Sắp xếp" bị **ẩn khi hiện bảng** (trùng), vẫn có ở dạng thẻ.
- **Gọn / Thoáng:** một nút "Gọn" có `aria-pressed` (không đổi chữ theo trạng thái). Gọn = ô `py-1.5` và nút thao tác thấp xuống `h-7` từ 1024px (nếu chỉ đổi `py` thì chiều cao nút `h-9` gần như triệt tiêu khác biệt). Lưu `admin-table-density` ở localStorage qua `useSyncExternalStore` (SSR luôn Thoáng, đọc lại sau hydrate); lỗi lưu trữ thì vẫn đổi được trong phiên.
- **Chip lọc:** đơn đặt sân (khoảng ngày là 1 chip, bỏ cụm thì bỏ luôn sân; tên cụm / sân lấy từ cache `useVenue`, chưa có thì "#id") và khách hàng (ô tìm, trạng thái). "Xoá tất cả bộ lọc" giữ lọc theo chuỗi định kỳ / theo khách vì hai lọc này có băng và nút riêng. Trang nhân viên không có chip (không nằm trong phạm vi).
- **Mục 3 (Kanban):** đếm quá hạn tính trên danh sách cột đang hiện; đúng vì API luôn trả đủ các cột chưa Xong (chỉ cột Xong bị giới hạn bằng `doneLimit`), và cột Xong không hiện. Thẻ "hết hạn hôm nay" = còn hạn và hạn rơi vào hôm nay theo giờ VN (hạn đã qua giờ là quá hạn); nhãn "Hôm nay" dùng tông cam của nhãn "Sắp đến hạn", nên thẻ vừa sắp đến hạn vừa hôm nay có cả hai nhãn. "Quá hạn" và "Hết hạn hôm nay" cùng khoá `due` nên bật cái này thay cái kia; hàng lọc nhanh hiện cả trên điện thoại.
- **Mục 4 (/staff):** tìm theo tên không dấu hoặc chữ số SĐT; **dưới 3 chữ số không tìm theo SĐT** (1–2 chữ số khớp gần như mọi số); SĐT đã che chỉ so các đoạn số còn lại, không nối qua phần che. Ô tìm hiện trên lưới khi cụm có sân con. Nút Check-in trong kết quả chỉ hiện khi đơn đang trong cửa sổ check-in (đơn chưa tới giờ không có nút; bấm dòng để xem chi tiết). Bấm nút mở thẳng hộp xác nhận (thêm `openCheckIn` vào `useBookingSheet`). Nút Check-in trong chi tiết đơn đã sẵn `h-12` rộng hết khung, giữ nguyên. Ô đơn trên lưới có chữ "Đến giờ check-in" và chấm cờ góc; tên đọc được thêm ", đến giờ check-in" (`bookingAriaLabel` có tham số thứ ba).
- **Sửa kèm:** lưới 3 ô lọc của Kanban tràn ngang trang ở 1024px (`repeat(3,15rem)` cộng thanh bên) nên đổi thành `minmax(0,15rem)`; nhãn trạng thái ở bảng đơn không còn xuống dòng.
- **Kiểm tra:** axe (wcag2a/2aa/21aa) 0 lỗi và không cuộn ngang ở 375 / 1024 / 1440 / 1920px cho `/admin/bookings`, `/admin/customers`, `/admin/staff`, `/admin/tasks`, `/staff`; thử tay sắp xếp, Gọn (nhớ sau tải lại), tiêu đề dính, lọc nhanh, ô tìm khách.

### Chủ dự án nghiệm thu 2026-11-28

- Đồng ý: gộp cột "Giờ chơi"; ẩn ô "Sắp xếp" khi hiện bảng; tìm theo SĐT từ 3 chữ số.
- **Bỏ nút "Xoá bộ lọc" trong khung lọc trên trang đơn đặt sân** (trùng "Xoá tất cả bộ lọc" ở hàng chip); ngăn kéo lọc trên điện thoại vẫn giữ nút.
- **Kanban khi lọc không ra việc:** mỗi cột chỉ một dòng "Không có việc khớp bộ lọc", không icon, không nút "Xoá lọc" lặp lại (hàng chip đã có). Cột rỗng không lọc bỏ khung viền đứt như đợt 4.
- Nút lọc nhanh đang bật: nền màu chính + dấu tích (trước đó gần như không phân biệt được).
- `.playwright-mcp/` thêm vào `.gitignore`.
