---
name: sync-docs
description: Đồng bộ lại tài liệu Markdown sang Google Docs và báo màn hình Figma còn thiếu, sau khi công cụ bị hết lượt, hết phiên hoặc chưa kết nối. Dùng khi người dùng nói đã kết nối lại / đổi tài khoản Google, muốn cập nhật Google Docs, hỏi tài liệu nào chưa đồng bộ, hoặc gõ /sync-docs.
argument-hint: "[slug] – bỏ trống để đồng bộ tất cả chức năng còn CHƯA ĐỒNG BỘ"
---

# Đồng bộ tài liệu: $ARGUMENTS

1. **Xác định phạm vi.** Có slug → chỉ `docs/features/<slug>/`. Không có → đọc mọi `docs/features/*/progress.md`, lấy các dòng trạng thái `CHƯA ĐỒNG BỘ` hoặc `CHƯA KẾT NỐI`.
2. **Kiểm tra công cụ.** Có công cụ Google Drive / Google Docs (MCP) không, link thư mục trong `docs/links.md` đã điền chưa. Thiếu → báo người dùng cách kết nối (`docs/process.md`, mục Kết nối) và dừng.
3. **Đồng bộ Google Docs.** Với mỗi tài liệu cần đồng bộ (requirements.md, design.md):
   - Đã có link Google Doc → cập nhật Google Doc đó theo nội dung Markdown hiện tại.
   - Chưa có link → tạo Google Doc `[SFM] <slug> – Yêu cầu` / `– Thiết kế` trong thư mục dự án, ghi link vào đầu file Markdown.
   - Lỗi xử lý theo `docs/tool-errors.md`: tạm thời thử lại 1 lần; **hết lượt hoặc hết phiên → dừng ngay**, ghi lại tài liệu nào đã đồng bộ, tài liệu nào chưa, báo người dùng 3 lựa chọn (đổi tài khoản, chờ, bỏ qua).
4. **Kiểm tra bình luận trên Google Doc.** Nếu Google Doc có thay đổi hoặc bình luận chưa được đưa về Markdown: liệt kê cho người dùng và hỏi có cập nhật Markdown không (Markdown là bản chính).
5. **Figma.** Không tự vẽ ở lệnh này. Liệt kê các màn hình `CHƯA VẼ` trong ui-design.md và gợi ý chạy lại `/feature <mô tả>` để agent `ui-designer` vẽ tiếp.
6. **Cập nhật progress.md** (trạng thái `ĐÃ ĐỒNG BỘ` + thời gian), commit `docs(<slug>): đồng bộ Google Docs`.
7. **Báo cáo:** tài liệu đã đồng bộ (kèm link), tài liệu còn lại, màn hình Figma còn thiếu.
