# ADR-0039: Đổi mức chủ đề mùa áp ngay, báo sang tab khác bằng BroadcastChannel

- **Ngày:** 2026-12-23
- **Trạng thái:** Đã chấp nhận (chủ dự án giao việc 2026-12-23)
- **Liên quan:** [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md), [ADR-0038](0038-css-chu-de-mua-nhieu-file-tet-plus.md), [seasonal-themes/design.md](../features/seasonal-themes/design.md) (TQ-5)

## Bối cảnh

Ở `/admin/settings`, Quản lý đổi mức (Chỉ nút gạt / Cả trang / Cả trang + hiệu ứng) hoặc chế độ (Tự động / Bật / Tắt) rồi Lưu. Cấu hình công khai đi qua ISR / data cache 60 giây (ADR-0025), nên khách khác thấy sau tối đa vài phút; điều đó giữ nguyên. Vấn đề là chính Quản lý: tab đang mở đã có `applySavedConfig` (TQ-5), nhưng (1) tab khác của cùng người (trang chủ đang mở ở tab bên cạnh) chỉ đổi sau khi tải lại, (2) bản lưu mang cả `name`, `defaults`, `version`... đưa nguyên vào JSON nhúng, (3) mốc `data-tet-fx` của chunk GSAP không được gỡ khi hạ mức hay tắt chủ đề lúc tab còn mở.

## Quyết định

- Giữ `applySavedConfig` làm đường áp cho tab hiện tại: chuẩn hoá bản lưu bằng `parseSeasonConfig` (chỉ giữ trường cấu hình), cập nhật JSON nhúng `#sfc-seasons`, gọi `applySeason`. Thuộc tính `<html>`, CSS (`ensureCss` / `ensureExtraCss`) và phần trang trí (`SeasonInline`, `SeasonEffects` theo `useSeasonAttrs`) đổi theo vì chúng đều đọc thuộc tính `<html>`. Chính sách CSS giữ như ADR-0038: link đã tải không gỡ khi hạ về `TOGGLE` (luật không áp vì thuộc tính không còn `site*`).
- `applySeason` gỡ `data-tet-fx` khi không còn là Tết + `site_fx`.
- Báo tab khác: `applySavedConfig` phát cấu hình đã chuẩn hoá lên `BroadcastChannel("sfc-season-sync")`; `SeasonEffects` (bundle chung, gắn ở root layout) gọi `listenSavedConfig()` và áp cùng đường trên. Chỉ trong cùng origin và cùng trình duyệt; dữ liệu nhận luôn đi qua `parseSeasonConfig` nên tin lạ bị bỏ; không có quyền ghi gì lên server từ kênh này (server vẫn kiểm quyền ở API). Trình duyệt không có `BroadcastChannel` hoặc kênh lỗi: bỏ qua, tab khác đổi khi tải lại.
- Không realtime cho khách ở máy khác (không dùng Socket.io cho việc này); tải lại là đủ.

- Một kênh trong module cho cả phát và nghe (không tự nhận lại tin của chính mình). Tạo kênh lỗi (trình duyệt chặn) thì bỏ qua, không làm hỏng root layout.
- Khi nhận tin từ tab khác, `SeasonalThemeSettings` (qua `onSavedElsewhere`) làm mới query `["admin","seasonal-themes"]`; thẻ khoá theo `id:version` nên form nạp lại với version mới, tab `/admin/settings` thứ hai không lưu bằng version cũ.

## Hệ quả

- Thêm khoảng 0,5 KB vào bundle chung (kênh nghe + gửi); không kéo thư viện ngoài.
- Xem trước (`sessionStorage`) vẫn thắng cấu hình thật trong tab đang xem trước (BR-05), nên bản lưu không ghi đè xem trước.
- Test: `season-live-apply.test.tsx`, `season-runtime.test.ts`.
