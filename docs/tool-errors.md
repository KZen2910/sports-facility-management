# Xử lý lỗi công cụ bên ngoài (Google Docs, Google Drive, Figma)

Áp dụng cho mọi agent gọi công cụ MCP bên ngoài: `ba-analyst`, `tech-lead`, `ui-designer`, `frontend-dev`, và lệnh `/sync-docs`.

## 1. Phân loại lỗi

| Loại | Dấu hiệu trong thông báo lỗi | Xử lý |
| --- | --- | --- |
| **Chưa kết nối** | Không có công cụ Google / Figma trong danh sách công cụ; hoặc link trong `docs/links.md` còn là `<...>` | Không gọi. Ghi trạng thái `CHƯA KẾT NỐI` vào `progress.md`, làm tiếp bằng Markdown (ui-designer: dừng và báo, xem bước 3 của `/feature`) |
| **Tạm thời** | timeout, lỗi mạng, 500, 502, 503, "try again" | **Thử lại đúng 1 lần.** Vẫn lỗi → xử lý như "Hết lượt" |
| **Hết lượt / bị giới hạn** | 429, "rate limit", "quota", "limit exceeded", "too many requests", thông báo hết lượt của gói | **DỪNG** |
| **Hết phiên / mất quyền** | 401, 403, "unauthorized", "token expired", "re-authenticate", "permission denied", "not found" với file đã có link | **DỪNG** |

Không đoán: nếu thông báo lỗi không rõ thuộc loại nào, coi như **DỪNG** và chép nguyên văn thông báo lỗi.

## 2. Khi DỪNG, agent phải

1. **Không** thử lại nhiều lần, **không** tìm cách khác để lách giới hạn, **không** tạo tài liệu hay file Figma mới ở chỗ khác thay thế.
2. Ghi tiến độ vào `docs/features/<slug>/progress.md`, mục "Đồng bộ công cụ":
   - Dịch vụ (Google Docs / Google Drive / Figma), loại lỗi, thông báo lỗi nguyên văn (bỏ token nếu có), thời gian
   - Việc đã xong (Google Doc nào đã cập nhật; frame Figma nào đã vẽ)
   - Việc còn lại
3. Các file Markdown đã viết vẫn giữ nguyên; chúng là bản chính, không bị mất.
4. Kết thúc và trả về cho PM với dòng đầu tiên là: `DỪNG – <dịch vụ> – <hết lượt | hết phiên>`, kèm việc đã xong và việc còn lại.

## 3. PM (lệnh `/feature`) xử lý khi agent DỪNG

Hỏi chủ dự án chọn một trong ba:

1. **Đổi tài khoản / kết nối lại rồi làm tiếp**: hướng dẫn ở mục 4 bên dưới. Khi chủ dự án báo xong, kiểm tra lại bằng một lệnh đọc đơn giản (ví dụ đọc Google Doc hoặc đọc file Figma đã có), rồi giao lại đúng agent đó với yêu cầu "làm tiếp phần còn lại theo progress.md".
2. **Chờ hồi lượt**: giữ nguyên trạng thái, kết thúc phiên. Lần sau chạy `/feature <cùng mô tả>` hoặc `/sync-docs`, quy trình đọc `progress.md` và làm tiếp.
3. **Bỏ qua, làm tiếp bằng Markdown**: đánh dấu `BỎ QUA` trong progress.md và đi bước tiếp theo. Với Figma: frontend dựng theo `design.md` cho các màn hình chưa có thiết kế.

## 4. Đổi tài khoản hoặc kết nối lại

1. Trên claude.ai: **Settings → Connectors** → chọn dịch vụ → **Disconnect** → **Connect** và đăng nhập (tài khoản mới, hoặc tài khoản cũ nếu chỉ hết phiên).
2. Trong Claude Code: gõ `/mcp`, kiểm tra dịch vụ đã kết nối.
3. **Quyền truy cập:** tài khoản mới phải có quyền sửa thư mục Google Drive (Editor) và file Figma (can edit) ghi trong `docs/links.md`. Nên chia sẻ sẵn cho tài khoản dự phòng từ đầu.
4. Lưu ý: giới hạn của gói miễn phí có thể tính theo tài khoản hoặc theo file, nên đổi tài khoản chưa chắc hồi được lượt. Dùng nhiều tài khoản chỉ để lách giới hạn có thể vi phạm điều khoản của dịch vụ; ưu tiên chờ hồi lượt, giảm số màn hình cần thiết kế, hoặc nâng cấp gói.

## 5. Làm tiếp sau khi dừng

- Đọc `progress.md` trước khi gọi công cụ.
- Google Docs: mở đúng Google Doc đã ghi link; cập nhật toàn bộ nội dung theo file Markdown hiện tại (không tạo Doc mới nếu đã có link).
- Figma: chỉ vẽ các frame trong mục "Việc còn lại"; không vẽ lại frame đã xong.
- Xong thì cập nhật trạng thái trong `progress.md` thành `ĐÃ ĐỒNG BỘ` kèm thời gian.
