# Tiến độ: Chat với nhân viên

- **Slug:** `live-chat`
- **Branch:** `feature/live-chat`
- **Cập nhật lần cuối:** 2026-11-30

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 story, 35 AC, 20 BR, Q1–Q12 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-30 theo đề xuất; design.md + ADR-0017 (SSE cùng tên miền, hub trong tiến trình); TQ-1..5 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA | TQ-2: Hộp thư không thuộc 5 màn hình chính; Figma Starter hết lượt MCP |
| 4 | QA – viết test case | Xong | 292 TC; 12 câu QA trả lời 2026-11-30 (theo QA) |
| 5 | Backend | Xong | BE-1..13; 152 test mới; api 195 file / 3348 test pass; 16 điểm diễn giải ghi trong báo cáo (DTO, resync, clientMsgId UUID v4, page clamp…) |
| 6 | Frontend | Xong | FE-1..FE-11 (trừ thử SSE trên Vercel preview); 201 test web mới / sửa (web 210 file / 3044 test pass); E2E `live-chat.spec.ts` + Hộp thư 375px chạy được trên bản build local với API dev (15 pass, 1 bỏ qua), chưa chạy với MySQL E2E riêng: CI chạy; Lighthouse Mobile `/` 92, Bình Minh 91; chunk: tầng 0 +1,0 KB, watcher 2,3 KB, tầng 1 11,3 KB, tầng 1b 13,8 KB (docs/lighthouse.md) |
| 7 | QA – chạy test | Xong | 2026-12-02: 271 Pass, 0 bug Cao / TB; còn thủ công + thử SSE Vercel preview (xem test-cases.md) |
| 8 | Review code + bảo mật | Chưa làm | |
| 9 | Nghiệm thu | Chưa làm | |
| 10 | Pull Request | Chưa làm | |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | CHƯA VẼ | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

## Frontend (FE-1..FE-11), ghi chú bàn giao

- **Còn lại trước PR:** thử SSE trên Vercel preview (FE-11, TQ-3): mở cuộc 5 phút (≥ 3 lần xoay), tin ≤ 2 giây, không trùng / mất tin; ghi kết quả vào mục này. Chạy `live-chat.spec.ts` trong CI (workflow E2E của bước 16, cần MySQL 8); bản chạy local đã dùng API dev ở cổng 5000 qua `next start` cổng 5602.
- **Lệch / diễn giải so với thiết kế:**
  1. `Last-Event-ID`: `EventSource` mới (mở lại sau khi tab ẩn > 60 giây, hoặc backoff sau lỗi) không gửi được header này, và trình duyệt chỉ nhớ id của sự kiện `message`. Nối lại mà chưa nhận tin nào có id thì máy chủ không gửi bù. Web báo `resync` trong các ca đó và tải lại tin / chi tiết qua REST. **Đã sửa tận gốc 2026-11-30:** API nhận `?lastEventId=` (441163d), web nối tham số này khi mở EventSource mới (0ab9f15); chỉ còn resync khi máy chủ báo `resume="resync"` hoặc chưa có id nào. Đã tìm ra khi chạy E2E thật: tin gửi trong khoảng ngắt 2 giây của lần xoay luồng đầu tiên sẽ mất nếu không làm vậy (có unit test).
  2. Gợi ý cụm từ `/booking/new`: URL đó chỉ có `courtId`, không có slug cụm, nên widget chỉ truyền `venueSlug` khi ở `/venues/[slug]`; ở trang khác máy chủ gợi ý theo đơn gần nhất (BR-04 mục 2).
  3. Nút "Kết thúc trò chuyện" dùng hộp xác nhận (`ConfirmDialog`) ở cả widget và Hộp thư.
  4. `BottomNav` của nhân viên thêm mục "Hộp thư" (4 mục thay vì 3, `grid-cols-4`); Quản lý không có thanh đáy nên chỉ có mục trong menu người dùng.
  5. Nút nổi: huy hiệu dùng token `bg-foreground text-background` (không có token đỏ đủ tương phản trong site).
  6. Khách có tin chưa đọc: mở khung thì vào thẳng chế độ nhân viên (không qua bot).
- **TC chưa tự động hoá ở web:** TC-260 (ngân sách chunk) chỉ có script `npm run size` + số ghi trong docs/lighthouse.md, chưa là test vì phụ thuộc `.next`; TC-272 (đổi mật khẩu ở phiên khác) và TC-275 (đăng xuất khi chat đang mở trên bản build) chưa có E2E; TC-271 có sẵn nhưng chỉ chạy khi `E2E_SLOW=1` (> 200 giây). TC-218 phần "read được gọi" phủ bằng `staff-chat.test.tsx`. TC-252 (AreaGate) phủ bằng E2E (khách vào `/staff/inbox`), chưa có test đơn vị mở rộng `area-gate` (Server Component async).
