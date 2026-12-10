# ADR-0023: Trợ lý AI chỉ đề xuất, vòng lặp tool tự host, đề xuất và ngân sách

- **Ngày:** 2026-12-10
- **Trạng thái:** Chấp nhận (2026-12-10, cùng design.md của ai-assistant)

## Bối cảnh

Bước 24 thêm trợ lý AI (Claude Haiku 5.5) vào widget chat. Trợ lý đọc được dữ liệu thật (sân, giờ trống, giá, đơn của khách) và giúp đặt / huỷ đơn.

Có bốn ràng buộc chính:

1. Đặt sân phải luôn đi qua transaction + `FOR UPDATE` (ADR-0001) và `expectedPrice` (ADR-0007).
2. Quyền phải tính theo người đang chat, lấy từ cookie, không tin tham số do mô hình đưa ra.
3. Chi phí API phải có trần, vì bản demo là công khai.
4. CI không có secret, nhất là PR từ fork.

Bộ tool làm ở bước này còn được bước 25 (MCP) dùng lại.

## Các phương án

1. **Cho mô hình tool ghi trực tiếp** (`dat_san`, `huy_don`):
   - Ưu: ít bước, ít code.
   - Nhược: prompt injection hoặc mô hình hiểu sai là tạo / huỷ đơn thật; khó chứng minh "không bao giờ tự ghi".
2. **Dùng agent được host sẵn** (Managed Agents) hoặc tool runner của SDK:
   - Ưu: ít code vòng lặp.
   - Nhược: khó chen bước người dùng xác nhận giữa chừng; quyền theo phiên và giới hạn vòng / thời gian không nằm trong tay mình; khó thay bằng mô hình giả để test.
3. **Vòng lặp tool thủ công trên Messages API, chạy ở máy chủ của mình; chỉ có tool đọc và tool "đề xuất"**:
   - Tool đề xuất tạo một đề xuất trong bộ nhớ máy chủ (hạn 10 phút, gắn `userId` của phiên).
   - Việc ghi chỉ chạy khi người dùng bấm xác nhận, qua endpoint riêng gọi lại service có sẵn.
   - Mô hình nằm sau interface `ModelClient`, để test và eval CI dùng mô hình giả.
   - Ngân sách ngày tính bằng micro-USD và lưu ở DB.

## Quyết định

Chọn **phương án 3**.

- **Chỉ đề xuất, không ghi:**
  - Không tool nào ghi DB.
  - Liên kết và thẻ xác nhận do máy chủ dựng từ kết quả tool, không lấy từ chữ của mô hình.
  - Confirm gọi đúng `createBooking` / `cancelBooking`, và áp chung rate limit với trang đặt sân / Đơn của tôi.
- **Quyền:**
  - Tool không có tham số `userId`; danh tính nằm trong `ToolContext` lấy từ cookie.
  - Khách vãng lai không nhận các tool đọc đơn hay đề xuất.
  - Đề xuất của người khác được xử lý như không tồn tại.
- **Đề xuất lưu trong bộ nhớ tiến trình**, không dùng token ký:
  - Cần thu hồi được khi bấm "Bỏ qua", cần máy trạng thái chống bấm 2 lần, và cần trả lại kết quả cũ (idempotent).
  - Hợp với giả định 1 instance đã có (rate limit, hub SSE ADR-0017).
  - Khởi động lại máy chủ thì đề xuất mất, người dùng chỉ việc hỏi lại.
- **Ngân sách ở bảng `ai_usage_days`:**
  - Cộng nguyên tử bằng `INSERT … ON DUPLICATE KEY UPDATE`, đơn vị micro-USD số nguyên, không dùng Float.
  - Nhờ vậy deploy / khởi động lại không đặt lại trần.
  - Lượt theo người và theo phút đếm trong bộ nhớ.
- **Gọi mô hình:**
  - `claude-haiku-5-5`, `effort: low`, không có tham số sampling.
  - Giữ nguyên block thinking khi gửi tool_result.
  - Cache system + tools. Ngày giờ đưa vào tin user, không để trong system.
  - Hạn 15 giây cho cả lượt, `maxRetries: 0`, bắt lỗi SDK theo lớp.
- **Eval:**
  - CI chạy với mô hình giả / bản ghi phát lại (không tốn tiền, không cần secret).
  - Eval thật chạy tay hoặc theo lịch tuần khi có secret.

## Hệ quả

- Dễ chứng minh và test được: "bot không tự ghi", "chỉ thấy đơn của mình", "đặt qua chat vẫn chống trùng".
- Bước 25 (MCP) dùng lại `tools/` với `ToolContext` khác (token cá nhân). Tool ghi của MCP sẽ cần ADR riêng nếu bỏ bước xác nhận.
- Kho đề xuất, lượt và limiter trong bộ nhớ phải chuyển sang Redis khi chạy nhiều instance. Bảng ngân sách thì không cần đổi.
- Thêm phụ thuộc `@anthropic-ai/sdk`, ba biến môi trường (`AI_ENABLED`, `ANTHROPIC_API_KEY`, `AI_DAILY_BUDGET_USD`) và một bảng nhỏ không có khoá ngoại.
- Đổi model thì phải đổi cả bảng giá token trong `ai.config.ts` và chạy lại eval thật.
