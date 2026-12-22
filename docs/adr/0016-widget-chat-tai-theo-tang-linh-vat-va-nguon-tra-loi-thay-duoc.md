# ADR-0016: Widget chat tải theo 3 tầng, linh vật là skin, nguồn trả lời thay được

- **Ngày:** 2026-11-29
- **Trạng thái:** Đề xuất (duyệt cùng `docs/features/chat-widget/design.md`)
- **Cập nhật 2026-12-23:** phần Rái Cá 3D (tầng 2: Three.js / R3F, `render-mode`, FPS guard, cờ `NEXT_PUBLIC_MASCOT_3D`) đã **gỡ hẳn** khỏi code (PR `chore/tet-cleanup`, chủ dự án chốt gỡ). Widget còn tầng 0 (nút nổi) và tầng 1 (khung chat + Rái Cá 2.5D SVG); `MascotSkin` không còn `load3D`. Các mô tả 3D bên dưới giữ làm lịch sử thiết kế.
- **Cập nhật 2026-11-30 theo code:** cách đổi skin, vị trí Radix Dialog, số đo chunk / Lighthouse

## Bối cảnh
Bước 15 thêm widget chat có linh vật Rái Cá 3D (Three.js / React Three Fiber, dựng từ khối hình học) trên mọi trang, kể cả trang công khai đang đạt Lighthouse Mobile 99 (`docs/lighthouse.md`). Three.js + R3F nặng ~230 KB gzip. Bot bước này chỉ là kịch bản soạn sẵn, nhưng bước 17 (chat với nhân viên), 19 (hướng dẫn từng bước) và 24 (AI) sẽ dùng lại khung này; linh vật cũng phải đổi được sau này mà không sửa chat.

## Các phương án
1. **Một component lớn, tải cùng trang**: đơn giản nhất. Nhược: mọi trang gánh ~230 KB JS, Lighthouse tụt; bot và linh vật dính vào nhau, bước 17 / 24 phải viết lại.
2. **Lazy một lần (cả widget sau lần bấm đầu)**: trang nhẹ. Nhược: máy yếu / không WebGL vẫn tải 3D; lần mở đầu chờ chunk lớn mới thấy khung.
3. **Ba tầng + hai interface**: tầng 0 nút nổi (≤ 4 KB, trong JS ban đầu), tầng 1 khung chat + bot + linh vật 2.5D SVG (tải khi bấm, prefetch khi rê / focus), tầng 2 linh vật 3D (tải khi khung mở và máy đủ điều kiện; lỗi / chậm thì ở lại 2.5D). `MascotSkin` cho linh vật (7 trạng thái + tham số mặt chung cho 2.5D và 3D), `AnswerSource` cho nguồn trả lời. Nhược: nhiều file hơn, phải giữ kỷ luật import (`three` chỉ ở một thư mục).

## Quyết định
Chọn phương án 3. Trang công khai chỉ thêm tầng 0; người dùng luôn có khung chat dùng được ngay (2.5D) trước khi 3D tải xong; máy yếu không bao giờ tải 3D. Ranh giới import được chặn bằng ESLint `no-restricted-imports` và test quét mã nguồn. Không dùng `@react-three/drei` để bớt dung lượng và tránh tải HDR từ CDN ngoài.

## Hệ quả
- Bước 24 thêm một `AnswerSource` mới (AI ghép `withFallback(ai, scripted)`), không sửa giao diện chat. Bước 19 cắm vào slot `actions` của header. **Cập nhật 2026-11-30 (ADR-0017):** chat với nhân viên (bước 17) là một **chế độ riêng** của widget (`mode: "bot" | "staff"`), không phải `AnswerSource`, vì đó là hội thoại được đẩy tới chứ không phải hỏi – đáp một lượt.
- Đổi linh vật = thêm một `MascotSkin`, sửa `mascot/active-skin.ts` (skin) và `mascot/active-badge.ts` (huy hiệu); tách hai file để tầng 0 chỉ nạp huy hiệu tĩnh.
- Radix Dialog chỉ ở tầng 1; tầng 0 dùng khung chờ không Radix (`panel-shell.tsx`) cho đang tải / lỗi tải.
- Mọi thay đổi widget phải đo lại kích thước chunk và Lighthouse `/`, `/venues/[slug]`. Đo 2026-11-30: tầng 0 +2,8 KB, tầng 1 17,3 KB riêng (39,1 KB tính cả Radix Dialog + icon dùng chung), tầng 2 244,5 KB; Lighthouse Mobile local `/` 91, Bình Minh 95. Ngân sách tầng 1 tính phần riêng (≤ 25 KB) – chủ dự án chấp nhận 2026-11-30.
- Thêm phụ thuộc `three`, `@react-three/fiber` (peer React `< 19.4`): nâng React phải chờ R3F.
