# Tiến độ: Tết nâng cao (12 điểm trang trí còn thiếu so với Noel)

- **Slug:** `tet-nang-cao`
- **Branch:** `feature/tet-nang-cao` (PR A: luồng đặt sân; PR B: phần chung + khu quản lý / nhân viên)
- **Cập nhật lần cuối:** 2026-12-22

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 user story cho 12 điểm A–L, Q1–Q11 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-22: chủ dự án "đồng ý đề xuất" (Q1–Q11, TQ-1..8; TQ-2 giữ đèn lồng đỏ như trang xem trước). ADR-0038 (`tet-plus.css`) |
| 3 | Giao diện – trang HTML xem trước | Đã duyệt | 2026-12-22: `preview/index.html` (thay Figma, như tet-theme v3). Phương án: đèn lồng (B, H), bông mai trên logo (A) |
| 4 | QA – viết test case | Chưa làm | |
| 5 | Backend | BỎ QUA | Không có API / DB |
| 6 | Frontend | PR A đang làm | PR A: FE-1..FE-9 xong (hạ tầng `tet-plus.css`, F, G, H, I, C, D, câu mô tả mức), E2E `web/e2e/tet-nang-cao.spec.ts` đã viết, chờ CI; còn FE-10 Lighthouse production sau khi merge. Lệch thiết kế: xem design.md mục "Lệch so với thiết kế khi code PR A". PR B (#111, nhánh `feature/tet-nang-cao-b`): FE-11..FE-17 xong (A, B, E, J, K, L), E2E `web/e2e/tet-nang-cao-b.spec.ts` chờ CI; Lighthouse production còn lại. Lệch thiết kế: design.md mục "Lệch so với thiết kế khi code PR B" |
| 7 | QA – chạy test | | |
| 8 | Review code + bảo mật | PR B: xong | PR B: bảo mật ĐẠT; code review có 1 Phải sửa (câu mô tả mức `SITE` thiếu phần PR B) đã sửa, cùng các mục Nên sửa (dây đèn đung đưa, E2E, ngân sách, `position` trên phần tử thật). PR A: chưa |
| 9 | Nghiệm thu | | |
| 10 | Pull Request | | |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | HTML trong repo | ĐÃ DUYỆT | `preview/index.html` | Không dùng Figma |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |
