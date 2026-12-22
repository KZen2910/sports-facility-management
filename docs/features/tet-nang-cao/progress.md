# Tiến độ: Tết nâng cao (12 điểm trang trí còn thiếu so với Noel)

- **Slug:** `tet-nang-cao`
- **Branch:** `feature/tet-nang-cao` (PR A: luồng đặt sân; PR B: phần chung + khu quản lý / nhân viên)
- **Cập nhật lần cuối:** 2026-12-23

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 user story cho 12 điểm A–L, Q1–Q11 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-12-22: chủ dự án "đồng ý đề xuất" (Q1–Q11, TQ-1..8; TQ-2 giữ đèn lồng đỏ như trang xem trước). ADR-0038 (`tet-plus.css`) |
| 3 | Giao diện – trang HTML xem trước | Đã duyệt | 2026-12-22: `preview/index.html` (thay Figma, như tet-theme v3). Phương án: đèn lồng (B, H), bông mai trên logo (A) |
| 4 | QA – viết test case | Xong | TC-1658..TC-1756 (99 TC); BA làm rõ AC theo câu hỏi QA (commit 9b1c9612) |
| 5 | Backend | BỎ QUA | Không có API / DB |
| 6 | Frontend | PR A xong; PR B xong | PR A: FE-1..FE-9 xong; sau nghiệm thu đổi viền C, G (khung thiệp Tết: góc mây cuộn + chỉ vàng + bông mai) và dây H (chỉ vàng liền), xem design.md "Lệch… PR A". PR B (#111, nhánh `feature/tet-nang-cao-b`): FE-11..FE-17 xong (A, B, E, J, K, L), lệch thiết kế xem design.md "Lệch… PR B". FE-10 Lighthouse production sau khi merge |
| 7 | QA – chạy test | PR A xong; PR B chờ CI | PR A: CI #110 xanh (run 51124352469); thêm E2E TC-1680/1687/1688/1691; B-1, B-2 mức Thấp. PR B: E2E `web/e2e/tet-nang-cao-b.spec.ts` chạy trên CI #111 |
| 8 | Review code + bảo mật | PR A đạt; PR B đạt | PR A: code review đạt (Nên sửa đã làm); bảo mật đạt, 2 mục Thấp có sẵn (chưa có CSP; lọc SVG bằng regex). PR B: bảo mật ĐẠT; code review có 1 Phải sửa (câu mô tả mức `SITE` thiếu phần PR B) đã sửa, cùng các mục Nên sửa |
| 9 | Nghiệm thu | PR A đạt | 2026-12-23: chủ dự án "đạt, theo đề xuất" (sau khi sửa viền C, G, H). B-1 giữ nút niêm 6 px; B-2 chấp nhận CLS +0,0025, xem lại khi đo Lighthouse. PR B chờ nghiệm thu |
| 10 | Pull Request | PR A Ready | PR A [#110](https://github.com/KZen2910/sports-facility-management/pull/110) chờ merge; PR B [#111](https://github.com/KZen2910/sports-facility-management/pull/111) (xếp chồng trên #110) chờ nghiệm thu |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | HTML trong repo | ĐÃ DUYỆT | `preview/index.html` | Không dùng Figma |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |
