# ADR-0034: Phản hồi quét check-in – phân loại kết quả ở web, tiếng bằng Web Audio, rung, cài đặt theo thiết bị

- **Ngày:** 2026-12-15
- **Trạng thái:** Đề xuất (duyệt cùng `docs/features/ui-polish-2/design.md`)

## Bối cảnh
`ui-polish-2` (US-04, US-05) cần cho `/staff/scan` các phản hồi sau:
- mỗi loại kết quả quét có màu, biểu tượng và tiêu đề riêng: mã sai, mã đã dùng, sai cụm sân, sai ngày / hết hạn, lỗi tạm thời;
- check-in thành công có hiệu ứng, rung và tiếng; có công tắc để tắt.

Ràng buộc:
- **Không đổi API / DB / quyền.** ADR-0015 vẫn giữ: quét không tự check-in.
- JS thêm ≤ 10 KB gzip; không thêm thư viện âm thanh / hoạt ảnh (BR-03).
- Trình duyệt chặn âm thanh khi người dùng chưa có cử chỉ (autoplay policy). iOS Safari không có `navigator.vibrate`.
- Trình đọc màn hình chỉ đọc thông báo thành công **một lần**, trong khi toast "Hoàn tác" (sonner) đã có vùng `aria-live` riêng.

Hiện trạng API (`checkInCode.service.ts`):
- verify trả 200 kèm `status` cho cả đơn đã huỷ / đã nhận sân, không ném `CHECK_IN_CODE_UNAVAILABLE`;
- đơn ngoài phạm vi cụm trả 404 `NOT_FOUND`. Mã chỉ hợp lệ khi có chữ ký HMAC của hệ thống, và app không xoá đơn.

## Các phương án

**Phân loại "sai cụm sân":**
1. **BE thêm mã `BOOKING_OUT_OF_SCOPE` (403).**
   - Ưu điểm: rõ nghĩa khi đọc API.
   - Nhược điểm: thêm task BE, test, OpenAPI, Postman, review bảo mật. Phải cân nhắc xem việc báo "đơn tồn tại nhưng không phải của bạn" có lộ thông tin không.
2. **Web ánh xạ `NOT_FOUND` của endpoint verify thành "sai cụm sân".**
   - Ưu điểm: không đổi BE. Không lộ thêm gì, vì người quét đã cầm mã có chữ ký hợp lệ, tức đơn có thật.
   - Nhược điểm: ý nghĩa 404 nằm ở web. Nếu sau này app có xoá đơn thì câu chữ sẽ hơi sai.

**Âm thanh:**
1. **File âm thanh (mp3 / ogg) + `HTMLAudioElement`.** Dễ đổi tiếng, nhưng tốn request và byte, phải tải trước, vẫn vướng autoplay.
2. **Thư viện (howler.js).** Khoảng 10 KB gzip, vượt ngân sách, lại thừa so với nhu cầu (2 tiếng ngắn).
3. **Web Audio tổng hợp** (`OscillatorNode` + `GainNode`).
   - Ưu điểm: 0 byte file, vài trăm byte mã.
   - `AudioContext` tạo lười và `resume()` trong cử chỉ người dùng: bật công tắc, bấm "Check-in", hoặc lần chạm đầu.
   - Nhược điểm: tiếng "điện tử", phải tự viết đường bao âm lượng.

**Đọc thông báo:**
1. Giữ `aria-live` bọc cả vùng kết quả. Hậu quả: cả thẻ bị đọc lại, lỗi bị đọc 2 lần, thành công bị đọc cùng toast.
2. **Một vùng `role="status"` riêng, mỗi lần chuyển trạng thái nhận một câu.** Riêng check-in thành công thì để toast là nguồn đọc duy nhất.

## Quyết định
- **Phân loại ở web.** Không thêm mã lỗi API.
  - Hàm thuần `scanOutcomeOfError` / `scanOutcomeOfBooking` (`web/src/features/check-in/scan-outcome.ts`) ánh xạ `error.code` và `status` của response 200 thành `kind` → tiêu đề, biểu tượng, tông màu, phản hồi.
  - `NOT_FOUND` của verify nghĩa là sai cụm sân.
  - "Mã đã dùng" lấy từ `status = CHECKED_IN` của verify, hoặc 409 `BOOKING_ALREADY_CHECKED_IN` khi bấm Check-in.
- **Tiếng: Web Audio tổng hợp.** Không file, không thư viện. Context tạo lười và chỉ mở khoá trong cử chỉ người dùng. Lỗi, bị chặn hoặc tab ẩn → bỏ qua im lặng.
- **Rung: `navigator.vibrate`.** Mẫu: 50 ms (mã hợp lệ), 200 ms (thành công), [100, 80, 100] (lỗi). Không hỗ trợ thì ẩn công tắc.
- **Cài đặt theo thiết bị:**
  - localStorage key `sfc-scan-feedback`, đọc qua `useSyncExternalStore`, server snapshot là mặc định nên không lệch hydrate;
  - Zod `safeParse`: hỏng → mặc định;
  - mặc định Rung bật, Âm thanh tắt.
- **Đọc 1 lần:**
  - bỏ `aria-live` bọc vùng kết quả;
  - `ScanAnnouncer` (`role="status"`) đọc kết quả xác minh;
  - lỗi đọc qua `role="alert"`;
  - check-in thành công chỉ đọc qua toast;
  - focus chuyển tới "Quét tiếp".
- **Hiệu ứng thành công:** CSS keyframes (`opacity`, `scale`, `stroke-dashoffset`), file CSS riêng chỉ tải ở `/staff/scan`, ≤ 1 s, chạy một lần, tắt khi `prefers-reduced-motion`.

## Hệ quả
- Không có thay đổi BE. Bảng ánh xạ trong `scan-outcome.ts` có unit test, và phải sửa nếu API verify đổi hành vi (thêm mã, đổi thứ tự kiểm). Ghi chú ở đầu file trỏ về ADR này.
- Nếu sau này app cho xoá đơn, hoặc verify phân biệt "không tồn tại" / "ngoài phạm vi", cần xem lại ánh xạ `NOT_FOUND`.
- Mẫu "phản hồi đa giác quan + công tắc theo thiết bị" dùng lại được cho hộp check-in ở `/staff` nếu sau này mở rộng (requirements Q11 hiện để ngoài phạm vi).
- Tiếng nghe "điện tử". Muốn đổi sang file âm thanh thì phải viết ADR mới, vì lúc đó có thêm request và byte.
- Lần rung đầu khi camera tự bật (chưa có cử chỉ) có thể không chạy. Đây là giới hạn của trình duyệt, chấp nhận được.
