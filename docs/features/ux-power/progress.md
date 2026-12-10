# Tiến độ: Ctrl+K, hoàn tác, chuyển trang mượt

- **Slug:** `ux-power`
- **Branch:** `feature/ux-power`
- **Cập nhật lần cuối:** 2026-12-10

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 6 story, BR-01..20, Q1–Q11 (8fbaedf) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-09 theo đề xuất (Q1–Q11, TL-1..12); design.md + ADR-0022 nháp (0ad9794); TL-1..12; 3 PR: BE 10/4/0, FE 7/4/1 |
| 3 | Figma – chỉ màn hình chính | BỎ QUA – không có màn hình chính | Roadmap: không cần Figma |
| 4 | QA – viết test case | Xong | 209 TC (PR-1 137, PR-2 57, PR-3 15), 202471b; QA-1..6 theo QA (2026-12-09) |
| 5 | Backend | PR-1, PR-2 xong | BE-1..10; migration booking_status_events; api 4453 pass / 2 skip (TC-020 sửa sau, chạy riêng pass); test bắt buộc hoàn tác huỷ ∥ đặt mới ×20 pass; PR-2 xong: BE-11..14 `GET /api/quick-search` (ADMIN: khách, nhân viên, cụm, đơn theo mã; STAFF: đơn hôm nay + cụm được gán), che PII demo, limiter 60 / phút / tài khoản, log không chứa q, không migration |
| 6 | Frontend | PR-1, PR-2, PR-3 xong | PR-1: FE-1..7 (d436966..b3a2ac0); web 4024 pass / 291 file, lint + build sạch; sửa thêm: toast bấm được khi Sheet mở, bấm toast không đóng Sheet; E2E TC-092, 130..132 chờ CI. PR-2: FE-8..11 khung Tìm nhanh Ctrl+K (`web/src/features/quick-search/`): `cmdk` qua `components/ui/command.tsx` (chunk lười, trang công khai +0,16 KB gzip JS ban đầu, +15,2 KB tổng JS tĩnh toàn bộ chunk lười), nút kính lúp qua portal vào `#header-actions` của `SiteHeader`, phím tắt Ctrl/Cmd+K (bỏ qua khi có modal khác hoặc bước hướng dẫn), `catalog.ts` + `recent.ts` (không lưu PII, xoá khi đăng xuất), debounce 250 ms + huỷ yêu cầu cũ, đủ 4 trạng thái + `aria-live` + Ctrl+Enter, `?bookingId=` của `/staff` cuộn tới và mở đơn; web 4143 pass / 304 file, lint + tsc + build sạch; E2E TC-162, 184..186 (`e2e/quick-search.spec.ts`, `e2e/mobile.spec.ts`) chờ CI. PR-3: FE-12 chuyển trang mượt bằng `<ViewTransition>` của React 19.3 (có sẵn, không cờ, không canary): `components/layout/route-transition.tsx` (`sectionKey` 2 đoạn đầu, focus `main h1` sau khi đổi mục, không giật focus khi đang gõ) gắn vào vùng nội dung của `AdminShell`, layout `/staff` (bên trong `StaffRealtimeProvider` nên luồng SSE không remount) và `/account`; CSS `vt-page` (cũ mờ ra 120 ms, mới mờ vào 200 ms, `root` không animation, reduced-motion 0s), `page-enter` chỉ còn là dự phòng trong `@supports not (view-transition-name: none)`; JS ban đầu `/` 232267 → 232268 B, `/venues/[slug]` 239058 → 239059 B (gzip, +1 B do đổi tên chunk), HTML trang công khai không đổi ngoài tên chunk; web 4182 pass / 308 file, lint + tsc + build + eslint e2e sạch; E2E TC-195..198 (`e2e/view-transitions.spec.ts`) chờ CI; TC-199, 200, 209 thủ công chờ nghiệm thu |
| 7 | QA – chạy test | PR-1, PR-2, PR-3 xong | PR-3 (2026-12-10, chỉ web): vitest 4182 pass (308 file), lint / tsc / build / eslint e2e OK; TC-187..194 Đạt tự động, E2E TC-195..198 chờ CI (bổ sung skeleton, animation rỗng, gõ chen), thủ công chờ nghiệm thu TC-199, 200, 209; không có bug. PR-2 (2026-12-10): api 4521 pass / 2 skip, web 4143 pass, lint / tsc / build / eslint e2e OK; 48 TC PR-2 Đạt tự động, 4 chờ CI (E2E TC-184..186, Storybook TC-175), 5 thủ công chờ nghiệm thu (TC-161, 183, 206..208); không có bug chức năng. Lưu ý: lần chạy api đầu fail 153 test do tranh chấp DB, chạy lại pass |
| 8 | Review code + bảo mật | PR-1, PR-2 xong | PR-3: Code Cần sửa → đã sửa C1, C2, T1..T4, L2, L5..L8 (L3, L4 ghi vào design 4.4); Bảo mật không Cao / TB. PR-2: Code Cần sửa → đã sửa C-1 (Gần đây lưu q), TB-1..4, T-1..8; Bảo mật không Cao, TB-1..2 (trần IP riêng 1500 / 15 phút), T-1..3; BE 0c08682, 1662e0d (api 4524 pass / 2 skip); FE cd66fdb (web 4160 pass, build sạch). PR-1: Code: Đồng ý, TB-1..3, T-1..7. Bảo mật: không Cao, M-1, L-1..4. Đã sửa: BE ab3372d, ee692a0, 6d0e6b5 (api 4460 pass / 2 skip); FE ba966e3, 315a5a1, 33bf531 (web 4047 pass, build sạch). Còn lại: lịch tuần hoàn tác huỷ chờ tải lại (hạn chế đã biết) |
| 9 | Nghiệm thu | PR-1 đạt (2026-12-10); PR-2 đạt (2026-12-10), giữ nguyên danh sách Hành động; PR-3 đạt (2026-12-10) | |
| 10 | Pull Request | PR-1, PR-2 đã merge; PR-3 mở, CI xanh, Ready (chờ merge) | [#78](https://github.com/KZen2910/sports-facility-management/pull/78), [#79](https://github.com/KZen2910/sports-facility-management/pull/79), [#80](https://github.com/KZen2910/sports-facility-management/pull/80) |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ VẼ / CHƯA VẼ / BỎ QUA | | |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:**
- **Loại lỗi:** hết lượt / hết phiên / chưa kết nối
- **Thông báo lỗi:**
- **Thời gian:**
- **Đã xong:**
- **Còn lại:**
