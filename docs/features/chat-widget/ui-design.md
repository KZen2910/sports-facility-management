# Thiết kế giao diện: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Trạng thái:** Nháp – **DỪNG ở bước Figma lần 2 (2026-11-29)**, chưa vẽ frame nào
- **Vị trí trong Figma (quyết định của chủ dự án, 2026-11-29, phương án b):** không tạo Page mới (gói Starter chỉ cho 3 Page). Thiết kế đặt trong **Section `chat-widget`** nằm trong Page `booking` có sẵn, ở vùng trống phía dưới các frame đặt sân (dự kiến từ y ≈ 4600), không sửa, không di chuyển frame cũ. Đây là ngoại lệ của quy ước "mỗi chức năng một Page" trong `docs/links.md`.
- **Section Figma:** CHƯA TẠO. Lần 2 dừng ngay ở việc đầu tiên: tạo bộ biến màu Sáng / Tối bị chặn bởi gói Starter (`Error: in addMode: Limited to 1 modes only`). File Figma không thay đổi. Chi tiết trong [progress.md](progress.md), mục "Lần dừng gần nhất".
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.1, 4.5, 4.7, 9)

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop | Đang tải / Lỗi / Rỗng (mô tả ngắn) |
| --- | --- | --- | --- | --- |
| Concept linh vật Rái Cá – 3 phương án (A ôm bóng trước bụng, B băng đô + bóng kẹp nách, C áo đấu `primary` + bóng dưới chân) + bảng màu sáng / tối | – | CHƯA VẼ | CHƯA VẼ | – |
| Bảng 7 biểu cảm 2.5D của phương án chọn (idle, thinking, talking 2 khung miệng, happy, sorry, wave, point) | – | CHƯA VẼ | CHƯA VẼ | – |
| Nút nổi đóng (có chấm tin mới); 375px có `BottomNav`; 375px `/booking/new` trên thanh xác nhận | mọi trang trừ `/staff/scan`, `/offline` | CHƯA VẼ | CHƯA VẼ | Không lấy dữ liệu |
| Khung chat mở 380×600 – sáng | như trên | – | CHƯA VẼ | Tải: khung + 2 bong bóng skeleton. Lỗi: "Không mở được khung chat. Kiểm tra kết nối rồi thử lại" + nút "Thử lại". Rỗng: lời chào + menu |
| Khung chat mở 380×600 – tối | như trên | – | CHƯA VẼ | như trên |
| Khung chat toàn màn hình (thường + bàn phím bật) | như trên | CHƯA VẼ | – | như trên |
| Trạng thái trong khung: đang nghĩ, đang trả lời, "chưa hiểu", có nút liên kết, "Tối đa 200 ký tự" | như trên | CHƯA VẼ | CHƯA VẼ | – |

Khi chưa có Figma, frontend dựng theo `design.md` mục 4.5–4.7 (kích thước, z-index, token màu, thứ tự Tab) và nội dung câu trả lời trong `requirements.md` BR-05, BR-06.

## Luồng tương tác
Theo `requirements.md` mục 3 và máy trạng thái linh vật trong `design.md` mục 4.5. Sẽ bổ sung khi vẽ xong frame.

## Thành phần tái sử dụng
Sẽ bổ sung khi vẽ xong frame.

## Ghi chú cho frontend
- Token màu dùng đúng `web/src/app/globals.css` (sáng / tối). Lưu ý: biến màu đang có trong file Figma (`sfm-tokens`) là bảng màu xám cũ, chưa khớp bảng màu xanh `turf` hiện tại của web. Dự kiến tạo bộ biến mới `sfc-theme (web globals.css)` hai mode Sáng / Tối (giữ nguyên `sfm-tokens`), kèm nhóm `mascot/*` (lông, bụng, mũi, bóng trắng / đen, mồ hôi); chưa tạo được vì gói Starter chỉ cho 1 mode mỗi bộ biến.
- Font: Be Vietnam Pro (text style `h2`, `h3`, `body`, `body-sm`, `label`, `caption` có sẵn trong file Figma).
