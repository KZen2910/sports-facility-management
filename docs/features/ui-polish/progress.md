# Tiến độ: Trau chuốt giao diện (UI/UX) trước khi deploy

- **Slug:** `ui-polish`
- **Branch:** `feat/ui-polish`
- **Cập nhật lần cuối:** 2026-11-28

## Quyết định của chủ dự án (2026-11-27)

- Làm cả 10 điểm của trang Tổng quan và 20 mục cải thiện toàn web, kể cả đợt 6 (QR check-in, dark mode, PWA).
- Trau chuốt xong rồi mới deploy.
- Màu nhận diện chọn **phương án A – Sân cỏ**.
- Ảnh cụm sân chọn **phương án a – ảnh Unsplash**: lưu trong repo, có ghi nguồn; admin chọn ảnh từ thư viện có sẵn, không có chức năng tải ảnh lên.
- Không vẽ lại Figma; chỗ nào lệch so với Figma thì ghi vào tài liệu.
- Định hướng giao diện (màu, chữ, logo, điểm nhấn "vạch sân"): xem `design-direction.md`.

## Các đợt

| Đợt | Nội dung | Trạng thái |
| --- | --- | --- |
| 1 | Nhận diện: token màu, chữ Barlow Condensed, logo / favicon / ảnh OG, hero "vạch sân", thẻ cụm sân, trang 404 / 500; ảnh cụm sân (migration + thư viện ảnh). Chủ dự án nghiệm thu 2026-11-27: giữ 15 ảnh, nén ảnh LCP (quality 60) | Xong |
| 1a | Web – nhận diện (2026-11-27): token màu Sân cỏ, Barlow Condensed, logo / favicon / apple-icon / ảnh OG (chung + từng cụm sân), hero "vạch sân", thẻ cụm sân 16:10 (minh hoạ SVG, chờ gắn ảnh), 404 / lỗi / global-error. axe 0 lỗi nghiêm trọng, Lighthouse ≥ 96 (docs/lighthouse.md). Ghi chú lệch: design-direction.md mục 9 | Xong |
| 1b | Web – gắn ảnh cụm sân (2026-11-27): thư viện 15 ảnh (`lib/venue-images.ts`), thẻ cụm sân và trang chi tiết dùng `next/image` (ảnh bìa + bộ ảnh ≤ 4, minh hoạ SVG khi chưa có ảnh), JSON-LD `image`, form admin chọn ảnh bìa / bộ ảnh từ thư viện, proxy cho qua `/venues/<key>.webp`. axe 0 lỗi nghiêm trọng, Lighthouse trong docs/lighthouse.md. Ghi chú lệch: design-direction.md mục 9 "Đợt 1b" | Xong |
| 2 | Trang Tổng quan: 10 điểm (API series doanh thu theo ngày) – thiết kế: `design-wave2.md`. Chủ dự án nghiệm thu 2026-11-28 | Xong |
| 3 | Luồng đặt sân: thanh tiến trình, thanh tóm tắt dính đáy, trang thành công có `.ics` và Maps, gợi ý giờ, số sân trống tối nay – thiết kế: `design-wave3.md`. Chủ dự án nghiệm thu 2026-11-28: đếm sân trống bỏ khung chưa có giá, mã đơn `#000123` ở mọi nơi, trang thành công đặt giữa | Xong |
| 4 | Điều hướng và chi tiết chung: thanh điều hướng đáy, breadcrumb, toast, ô mật khẩu, khoảng cách, trạng thái rỗng, focus, chuyển động – thiết kế: `design-wave4.md`. Chủ dự án nghiệm thu 2026-11-28: toast giữa trên, "Đã lưu …" theo nút Lưu, mức Mạnh 16 ký tự (hoặc 12 + ký tự đặc biệt), tab trang sửa cụm giữ "Chi tiết cụm sân"; sửa thêm logo gãy dòng ở 375px | Xong |
| 5 | Khu quản trị và nhân viên: bảng dữ liệu, Kanban, `/staff` (tìm khách, không cần API mới) – thiết kế: `design-wave5.md`. Chủ dự án nghiệm thu 2026-11-28 (mục 5 của design-wave5.md) | Xong |
| 6 | QR check-in, dark mode, PWA – thiết kế: `design-wave6.md`, ADR-0015 (chủ dự án duyệt 2026-11-28). Nghiệm thu 2026-11-28: xác minh mã chỉ nhận đơn hôm nay (review bảo mật T4), gỡ `next-themes`, service worker không cache HTML nào; `CHECKIN_QR_SECRET` đã ghi vào `docs/deploy.md` | Xong |
