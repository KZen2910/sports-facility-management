# Thiết kế giao diện: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Trạng thái:** Nháp – **DỪNG ở bước Figma lần 3 (2026-11-29)**: đã vẽ xong phần linh vật (concept + bảng biểu cảm), chưa vẽ phần widget vì hết lượt gọi MCP Figma của gói Starter
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.1, 4.5, 4.7, 9)

## Vị trí trong Figma và bộ biến màu (quyết định của chủ dự án)

- **2026-11-29, phương án b:** không tạo Page mới (gói Starter chỉ cho 3 Page). Thiết kế nằm trong **Section `chat-widget`** của Page `booking`, ở vùng trống bên dưới các frame đặt sân (Section bắt đầu từ x 0, y 4600). Không sửa, không di chuyển frame cũ. Đây là ngoại lệ của quy ước "mỗi chức năng một Page" trong `docs/links.md`.
- **2026-11-29, phương án b2:** gói Starter chỉ cho 1 mode mỗi bộ biến, nên không làm bộ biến 2 mode Sáng / Tối. Thay vào đó có **một bộ biến mới, 1 mode**: `sfc-web-theme (light + dark, 1 mode)`. Bộ `sfm-tokens` cũ giữ nguyên, không sửa. Bộ mới có 57 biến màu:
  - `light/*` (23 biến): giá trị của `:root` trong `web/src/app/globals.css`
  - `dark/*` (23 biến): giá trị của `.dark`. **Bản tối được vẽ bằng biến `dark/*`**, không đổi mode
  - `mascot/*` (11 biến): `fur`, `fur-shade`, `belly`, `nose`, `eye`, `eye-shine`, `ball-white`, `ball-black`, `sweat`, `blush`, `highlight`. Màu linh vật giống nhau ở giao diện sáng và tối
  - `destructive` trong globals.css viết bằng oklch, trong Figma đổi gần đúng sang hex (sáng `#e7000b`, tối `#ff6467`). Code vẫn dùng token Tailwind, không dùng hex này.
- **Section:** https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=93-5776

## Quyết định duyệt giao diện (2026-11-29)

- **Phương án Rái Cá: A** (ôm bóng trước bụng).
- **Giao diện tối:** Rái Cá có **viền sáng** (rim / outline sáng quanh thân) để nổi trên nền tối; frontend thêm token `mascot/outline-dark` (bản 2.5D: stroke sáng; bản 3D: rim light / outline). Bản sáng không có viền.
- **Phần Figma còn lại (nút nổi, khung chat, trạng thái trong khung): BỎ QUA** – frontend dựng theo `design.md` mục 4.5–4.7 và "Ghi chú cho frontend" bên dưới; chủ dự án duyệt trực tiếp trên web ở bước nghiệm thu.

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop | Đang tải / Lỗi / Rỗng (mô tả ngắn) |
| --- | --- | --- | --- | --- |
| Concept linh vật Rái Cá: 3 phương án (A ôm bóng trước bụng, ĐỀ XUẤT; B băng đô + bóng kẹp nách; C áo đấu + bóng dưới chân), mỗi phương án có bản 280px và huy hiệu 48px / 112px | – | (huy hiệu 48px trong cùng frame) | [rai-ca/concept](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=95-6058) | – |
| Bảng biểu cảm 2.5D của phương án A: 8 biến thể (idle, thinking, talking-1, talking-2, happy, sorry, wave, point) kèm tham số `FaceParams` | – | – | [rai-ca/bieu-cam](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=95-6891) · component set [Rái Cá / 2.5D](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=95-6844) · [Rái Cá / huy hiệu 48](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=95-6845) | – |
| Nút nổi đóng; 375px có `BottomNav`; 375px `/booking/new` nằm trên thanh xác nhận | mọi trang trừ `/staff/scan`, `/offline` | CHƯA VẼ | CHƯA VẼ | Không lấy dữ liệu |
| Khung chat mở 380×600, sáng | như trên | – | CHƯA VẼ | Đang tải: khung + 2 bong bóng skeleton. Lỗi: "Không mở được khung chat. Kiểm tra kết nối rồi thử lại" + nút "Thử lại". Rỗng: lời chào + menu |
| Khung chat mở 380×600, tối | như trên | – | CHƯA VẼ | như trên |
| Khung chat toàn màn hình (bình thường + khi bàn phím bật) | như trên | CHƯA VẼ | – | như trên |
| Trạng thái trong khung: đang tải, lỗi tải, đang nghĩ, đang trả lời, "chưa hiểu", có nút liên kết, "Tối đa 200 ký tự" | như trên | CHƯA VẼ | CHƯA VẼ | – |

Với các màn hình CHƯA VẼ, frontend dựng theo `design.md` mục 4.5–4.7 (kích thước, z-index, token màu, thứ tự Tab), nội dung trả lời trong `requirements.md` BR-05, BR-06, và phần "Ghi chú cho frontend" dưới đây.

## Linh vật Rái Cá – phương án A (chủ dự án chọn 2026-11-29)

- **A – Ôm bóng trước bụng (đề xuất):** bóng nằm giữa thân nên ở huy hiệu 48px vẫn nhận ra ngay "rái cá + bóng đá". Một tay rảnh để vẫy / chỉ, tay kia vẫn ôm bóng, nên đủ 7 trạng thái mà không đổi bố cục. Hình khối gọn, dễ dựng lại bằng khối hình học trong Three.js (đầu elip, thân hình quả lê, bóng cầu, tay elip).
- **B – Băng đô + bóng kẹp nách:** có cá tính "cầu thủ" hơn, nhưng bóng lệch sang phải nên bị cắt trong huy hiệu tròn 48px, và băng đô mất chi tiết khi thu nhỏ.
- **C – Áo đấu + bóng dưới chân:** màu thương hiệu (xanh `primary`) rõ nhất, nhưng áo che phần bụng kem (mặt và thân kém tương phản), bóng ở chân bị cắt trong huy hiệu.
- Nhân vật gốc, dựng bằng hình học (đầu elip rộng, tai nhỏ thấp hai bên, mặt nạ kem, ria, đuôi dài thon). Không dựa theo linh vật nổi tiếng nào. Không dùng công cụ tạo ảnh AI (không tốn credit).

## Luồng tương tác

Theo `requirements.md` mục 3 và máy trạng thái linh vật trong `design.md` mục 4.5:

- Mở lần đầu (lịch sử rỗng) → `wave` 1600ms → `idle`. Bấm menu hoặc gửi câu hỏi → `thinking` (400–800ms) → `talking` (miệng đổi qua lại giữa `talking-1` và `talking-2` theo `mouthForChar`) → kết thúc bằng `point` nếu câu trả lời có nút liên kết (1200ms, rồi `happy`), `sorry` với câu "chưa hiểu" hoặc "Gặp nhân viên", còn lại `happy` (1500ms) → `idle`.
- Nút liên kết dẫn tới trang trong danh sách cho phép (BR-07). Trang cần đăng nhập thì đi qua `/login`.

## Thành phần tái sử dụng

| Thành phần Figma | Dùng ở code | Ghi chú |
| --- | --- | --- |
| `Rái Cá / 2.5D` (component set, thuộc tính `state`) | `mascot/otter/flat` (SVG 2.5D) | `talking-1` / `talking-2` là 2 khung miệng của trạng thái `talking` (mouthOpen 0.8 / 0.25). Mỗi bộ phận là một lớp riêng để gán CSS custom property |
| `Rái Cá / huy hiệu 48` | `MascotSkin.Badge` (ảnh trong nút nổi, tầng 0) | Nền `mascot/belly`, nút nổi bọc ngoài nền `primary` |
| Nút nổi, tin nhắn, menu, nút liên kết | `ChatLauncher`, `MessageBubble`, `ChatMenu`, `ChatLink` | CHƯA VẼ. Làm theo ghi chú bên dưới |

## Ghi chú cho frontend

- **Tham số biểu cảm** trong frame `rai-ca/bieu-cam` khớp bảng `design.md` mục 4.5. Frontend lấy số trong bảng làm giá trị đích, không phải đo từ hình.
- **Hình học 2.5D (viewBox 200×200, phương án A):** đầu elip (100, 80) rx 50 ry 42; mặt nạ kem elip (100, 95) rx 40 ry 25; tai elip nhỏ ở (55, 56) và (145, 56), khi `earDroop` = 1 tai hạ 16px và lệch ra ngoài 4px; mắt ở (80, 76) và (120, 76), khi `eyeOpen` < 0.7 vẽ mắt cười dạng cung; thân hình quả lê từ y 98 đến 188; bóng tại (100, 150) bán kính 28; đuôi bên phải; xoay đầu (`headTilt`) quanh điểm (100, 112). Tay vẫy / chỉ / gãi cằm vẽ **đè lên** đầu.
- **Màu linh vật** lấy từ nhóm `mascot/*` (đưa vào `palette.ts`); giống nhau ở giao diện sáng và tối.
- **Khung chat (chưa vẽ, dựng theo token):** nền `popover`, viền `border`, bo 16px, đổ bóng; đầu khung nền `secondary`, linh vật 96px (máy tính) / 112px (điện thoại), tên "Rái Cá" (`h3`), nút "Bắt đầu lại" và "Đóng trò chuyện" 40×40. Tin Rái Cá nền `muted` (góc trên trái bo 4px), tin người dùng nền `primary` chữ `primary-foreground` căn phải (góc trên phải bo 4px), rộng tối đa 85%. Menu là nút bo tròn cao 36px viền `border`; nút liên kết nền `primary` cao 36px có mũi tên. Ô nhập cao 40px viền `input`, nút Gửi 40×40 nền `primary` (khoá thì mờ 50%). Đủ 200 ký tự: dòng chữ `destructive` "Tối đa 200 ký tự" dưới ô nhập.
- **Font:** Be Vietnam Pro (text style `h3`, `body-sm`, `label`, `caption` có sẵn trong file Figma).
