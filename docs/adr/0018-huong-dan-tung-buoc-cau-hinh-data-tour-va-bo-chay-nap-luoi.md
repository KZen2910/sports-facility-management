# ADR-0018: Hướng dẫn từng bước dùng cấu hình typed, mốc `data-tour` và bộ chạy nạp lười, không thao tác thay người dùng

- **Ngày:** 2026-12-04
- **Trạng thái:** Chấp nhận (2026-12-05)

## Bối cảnh
Bước 19 thêm 10 bài hướng dẫn phủ lên 9 trang có sẵn (`/venues`, `/venues/[slug]`, `/booking/new`, `/account/bookings`, `/staff`, `/staff/scan`, `/staff/tasks`, `/admin/pricing`, `/admin/tasks`). Bài phải sống qua chuyển trang phía client, chạy cả trên `/staff/scan` (trang ẩn widget), không làm tụt Lighthouse trang công khai (ADR-0016), không bao giờ bấm / gửi request ghi thay người dùng, và không vỡ âm thầm khi lập trình viên sửa giao diện. Các bước sau (20 xuất Excel, 22 lịch kéo thả, 24 AI) sẽ thêm bài, nên cách khai báo bài và đánh dấu phần tử phải dùng lâu dài.

## Các phương án
1. **Thư viện tour có sẵn (driver.js, react-joyride, shepherd)**: nhanh có bản chạy. Nhược: 10–30 KB gzip, chọn phần tử bằng CSS selector tự do, không có linh vật bay theo đường cong, khó kiểm soát việc "chỉ chỉ chỗ" (một số thư viện bấm hộ phần tử khi bấm Tiếp), xung đột focus với Radix Dialog.
2. **Mỗi trang tự viết bước hướng dẫn trong component**: không cần bộ chạy chung. Nhược: nội dung bài rải khắp nơi, bài nhiều trang khó nối, không test tập trung được.
3. **Một file cấu hình typed + mốc `data-tour` + bộ chạy riêng nạp lười**: phần tử đích chỉ được chọn bằng `data-tour="<tên>"`, tên là union literal (`TourTarget`) nên gõ sai không biên dịch; bộ chạy là một máy trạng thái thuần + lớp hiển thị dùng `@floating-ui/dom` (đã có trong cây phụ thuộc qua `radix-ui`) cho bong bóng và tự viết phần linh vật bay; mount ở layout gốc, tách khỏi `ChatWidget`. Nhược: phải tự viết engine (~15 KB gzip), thêm 44 thuộc tính vào component có sẵn.

## Quyết định
Chọn phương án 3. Tầng 0 (JS ban đầu) chỉ có một kho trạng thái nhỏ và `TourRoot`; danh sách bài, bộ chạy và bong bóng gợi ý là các chunk `import()` riêng, chỉ tải khi người dùng mở bài hoặc khi (đã đăng nhập) cần hiện gợi ý. Bộ chạy chỉ được đổi URL, cuộn, vẽ lớp phủ; cấm bằng test quét mã nguồn mọi lời gọi `fetch`, API client, `.click()`, `dispatchEvent`, `requestSubmit` trong `features/guided-tours/`, và E2E ghi lại request ghi trong lúc chạy bài. Tiến độ lưu `localStorage` theo tài khoản (không API, không bảng mới) – phụ thuộc Q1 của requirements.

## Hệ quả
- Thêm bài = thêm một khai báo trong `features/guided-tours/config.ts` (+ `data-tour` nếu cần + 1 test E2E); không sửa bộ chạy. Bước 20 thêm bài "Xuất Excel" theo cách này.
- Đổi / xoá phần tử có `data-tour` phải giữ thuộc tính; test quét `targets.scan.test.ts` và E2E từng bài báo lỗi trước khi merge.
- Thêm phụ thuộc trực tiếp `@floating-ui/dom` (ghim `1.8.0`, trùng bản `radix-ui` đang kéo theo nên không nhân đôi). Nâng `radix-ui` phải kiểm lại bản này.
- Linh vật trong bài dùng bản 2.5D (`ACTIVE_SKIN.Flat`, ADR-0016) điều khiển trạng thái trực tiếp; đổi linh vật vẫn chỉ sửa `active-skin.ts`.
- Mọi thay đổi bộ chạy phải đo lại chunk (`npm run size`) và Lighthouse `/`, `/venues/[slug]` như ADR-0016.
- Cập nhật 2026-12-06 (sau review): chunk gợi ý không kéo `config.ts` (`PRIMARY_TOUR` tách ra `primary-tours.ts`, `countHint` / `setNoHint` ghi trên JSON thô ở `hint-store.ts`), giảm 10,3 → 4,9 KB. Số đo chunk lười là "tính cả phần lặp" (Turbopack nhân bản `config` và SVG Rái Cá vào từng chunk): danh sách 4,9 KB, bộ chạy 26,2 KB, gợi ý 4,9 KB; tầng 0 +1,16 KB (`/`) và +1,31 KB (`/venues/[slug]`).
