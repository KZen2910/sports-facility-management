# Tiến độ: Trang chủ, tìm sân, chi tiết cụm sân

- **Slug:** `venue-browse`
- **Branch:** `feature/venue-browse`
- **Cập nhật lần cuối:** 2026-11-11

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Đã duyệt (2026-11-09) | `requirements.md`: 5 user story, BR-01..BR-15, câu hỏi mở Q1–Q15 (có Q3b, Q7b; đều có đề xuất mặc định) |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt (2026-11-09) | `design.md`: 5 API công khai (`/api/sports`, `/api/venues`, `/api/venues/:slug`, `/api/venues/:slug/availability`, `/api/sitemap/venues`), không migration, seed Q15, câu hỏi TL-1..TL-11; ADR-0006 (Đề xuất) |
| 3 | Figma – chỉ màn hình chính | Đã duyệt (2026-11-11) | [Page venue-browse](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=4-2): Trang chủ + Chi tiết cụm sân (mobile 375, desktop 1440), khung trạng thái, 404; chi tiết trong `ui-design.md`; 5 quyết định (ô Trống xanh lá, Đã qua không mờ, "Nghỉ", tự cuộn tới giờ hiện tại, giữ 6 thẻ) đã áp dụng |
| 4 | QA – viết test case | Xong | 2026-11-11; 94 TC (23 Unit, 37 API, 34 Thủ công), 36fb9a2; Q-QA-01..13 chốt theo đề xuất (4f288a7, 3e31f27); TL-12 đơn seed hôm nay dùng Sân 1 CLB Pickleball Sao Mai |
| 5 | Backend | Xong | 2026-11-11; BE-1..BE-12, commit 1b01b71..a35f5ca; không migration; api lint + typecheck + 949/949 test pass; seed chạy 2 lần trên DB dev |
| 6 | Frontend | Xong | 2026-11-11; FE-1..FE-11, commit dc29bd4..24e987d; web lint + typecheck + 849 test + build (API tắt) pass, /venues/[slug] ISR; Figma hết lượt (Starter) nên dựng theo ui-design.md, chưa đối chiếu frame; FE-12 Lighthouse để QA |
| 7 | QA – chạy test | Xong (có bug) | 2026-11-11; 94 TC: 87 Pass, 3 Fail (TC-137, TC-155, TC-169), 4 còn phần thủ công; BUG-01..03 Trung bình, BUG-04..06 Thấp (`test-cases.md`); api 949/949, web 849/849, build pass. Lighthouse Mobile (CLI headless): `/` 84 / 96 / 96 / 100, Bình Minh 91 / 95 / 96 / 100; Desktop: `/` 99 / 96 / 96 / 100, Bình Minh 100 / 96 / 96 / 100 |
| 8 | Review code + bảo mật | Xong | Code review: 1 Phải sửa (tab sân con aria-controls) + Nên sửa + gợi ý đã sửa. Bảo mật vòng 1: TB-1, TH-1..3 đã sửa; vòng 2: TB-1 sót, TB-3, TB-4, TH-3 đã sửa (55c574f, 3c520df, 43bd4f2, 4598786), TB-2 cache 404 ghi giới hạn 5.1. Lighthouse Mobile: / 94–96/100/96/100, Bình Minh 98–99/100/96/100. PM kiểm 2026-11-12: api lint + typecheck + 952/952, web lint + typecheck + 887/887 + build (API tắt, /venues/[slug] ISR) pass |
| 9 | Nghiệm thu | Đạt | 2026-11-12 |
| 10 | Pull Request | Đã mở, chờ chủ dự án merge | https://github.com/KZen2910/sports-facility-management/pull/29 |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | ĐÃ ĐỒNG BỘ (2026-11-11) | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=4-2 | 7 frame + section thành phần; link từng frame trong `ui-design.md` |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

### Lần dừng gần nhất
- **Dịch vụ:** Figma (MCP, bước Frontend)
- **Loại lỗi:** Hết lượt (gói Starter)
- **Thông báo lỗi:** "You've reached the Figma MCP tool call limit on the Starter plan."
- **Thời gian:** 2026-11-11
- **Đã xong:** Frontend dựng theo `ui-design.md` (đã duyệt) và design.md, không đọc được `get_design_context`
- **Còn lại:** Đối chiếu Figma khi có lượt: Trang chủ (mobile/desktop/trạng thái), Chi tiết cụm sân (mobile/desktop/trạng thái), 404
