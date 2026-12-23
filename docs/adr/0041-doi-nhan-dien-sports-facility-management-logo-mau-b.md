# ADR-0041: Đổi nhận diện thành "sports-facility-management", logo mẫu B

- **Ngày:** 2026-12-23
- **Trạng thái:** Đã chấp nhận (chủ dự án chọn logo mẫu B và tên mới)
- **Liên quan:** ui-shell (`docs/features/ui-shell/design.md`), [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md) (móc `data-season-slot="logo"`)

## Quyết định

- Tên thương hiệu "Đặt Sân Thể Thao" thành **sports-facility-management** (`siteConfig.name`, nguồn duy nhất cho title, Open Graph, manifest, chân trang). Manifest `short_name`: "sports-facility". Các chỗ "Đặt sân" là động từ / tên chức năng giữ nguyên; description SEO vẫn có cụm "đặt sân thể thao" để tìm kiếm tiếng Việt.
- Logo mẫu B: ô vuông bo góc màu `--primary`, chữ "S" nét đều vẽ như vạch sân, chấm bóng vàng `#E8C547` bịt đầu nét. Vẽ bằng SVG (`LOGO_SHAPES` trong `components/brand/logo.tsx`), không nhúng ảnh raster; dùng chung cho `app/icon.svg`, `apple-icon`, ảnh Open Graph và icon PWA (PNG sinh lại từ cùng hình bằng sharp).
- Chữ 2 dòng, là text thật: "sports-facility" (Barlow Condensed 700, màu foreground) và "management" nhỏ, chữ thưa, màu primary.
- Chế độ tối: chữ S dùng `--primary-foreground` (đen xanh trên nền xanh sáng `#3fbf7a`) thay vì trắng để đủ tương phản. Tông `chalk` (chân trang nền xanh): ô phấn, chữ S màu sân cỏ.

## Thanh đầu trang 375px

`Logo compact` dưới 640px chỉ hiện biểu tượng + "sports-facility" (một dòng, `truncate`), ẩn "management" (`hidden sm:block`). Lý do: logo mới rộng hơn bản cũ (khoảng 145px so với 100px); bỏ dòng phụ giữ chiều cao và bề ngang gọn, không đẩy nút tài khoản tràn cạnh. Từ 640px hiện cả hai dòng.

## Hệ quả

- Móc mũ Noel / bông mai Tết không đổi: khung `data-season-slot="logo"` vẫn chỉ bọc biểu tượng (nay 32px thay vì 24px, mũ neo ở góc trên trái nên vẫn nằm trên ô), chữ là phần tử kề sau (`${LOGO} + span`, E2E TC-1742).
- Tên người gửi email mặc định `SMTP_FROM` ("Sân thể thao <...>") do biến môi trường cấu hình, chưa đổi; template email không in tên thương hiệu.
