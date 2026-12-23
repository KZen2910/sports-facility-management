# ADR-0041: Đổi nhận diện thành "sports-facility-management", logo mẫu B

- **Ngày:** 2026-12-23
- **Trạng thái:** Đã chấp nhận (chủ dự án chọn logo mẫu B và tên mới)
- **Liên quan:** ui-shell (`docs/features/ui-shell/design.md`), [ADR-0025](0025-cau-hinh-chu-de-theo-mua-nhung-vao-html-isr.md) (móc `data-season-slot="logo"`)

## Quyết định

- Tên thương hiệu "Đặt Sân Thể Thao" thành **sports-facility-management** (`siteConfig.name`, nguồn duy nhất cho title, Open Graph, manifest, chân trang). Manifest `short_name`: "sports-facility". Các chỗ "Đặt sân" là động từ / tên chức năng giữ nguyên.
- SEO tiếng Việt: `siteConfig.description` mở đầu "Tìm và đặt sân thể thao online: ..."; tiêu đề trang chủ và mặc định (`DEFAULT_TITLE`) là "Đặt sân thể thao online | sports-facility-management" (cụm tiếng Việt đứng trước, khoảng 50 ký tự).
- Logo mẫu B: ô vuông bo góc màu `--primary`, chữ "S" nét đều vẽ như vạch sân, chấm bóng vàng `#E8C547` bịt đầu nét, có viền mảnh cùng màu chữ S để bóng tách khỏi ô cả ở chế độ tối. Vẽ bằng SVG (`logo-shapes.ts`, màu ở `brand-colors.ts`), không nhúng ảnh raster; dùng chung cho `app/icon.svg`, `apple-icon`, ảnh Open Graph và icon PWA. Icon tĩnh sinh lại bằng `npx jiti scripts/gen-icons.ts`; unit test kiểm `app/icon.svg` khớp `logoSvg()`.
- Chữ 2 dòng, là text thật: "sports-facility" (Barlow Condensed 700, màu foreground) và "management" nhỏ, chữ thưa, màu primary.
- Chế độ tối: chữ S dùng `--primary-foreground` (đen xanh trên nền xanh sáng `#3fbf7a`) thay vì trắng để đủ tương phản. Tông `chalk` (chân trang nền xanh): ô phấn, chữ S màu sân cỏ.

## Thanh đầu trang (`Logo compact`)

Đo trên bản build thật: ở 375px, cạnh nút Sáng / Tối, Đăng nhập, Đăng ký chỉ còn khoảng 62px cho chữ (đã đăng nhập khoảng 77px), không đủ cho "sports-facility" (102px) nên chữ bị cắt thành "sports-fac…". Quyết định: dưới 480px chỉ hiện biểu tượng, chữ chuyển thành `sr-only` và link logo có `aria-label` = tên đầy đủ; 480–639px hiện "sports-facility"; từ 640px hiện cả "management". Chữ đọc được hoặc không hiện hẳn, không bị cắt giữa chừng. E2E `ui-shell.mobile.spec.ts` kiểm ở 375px (khách và đã đăng nhập) và 480px.

## Hệ quả

- Móc mũ Noel / bông mai Tết không đổi: khung `data-season-slot="logo"` vẫn chỉ bọc biểu tượng (nay 32px thay vì 24px, mũ neo ở góc trên trái nên vẫn nằm trên ô), chữ là phần tử kề sau (`${LOGO} + span`, E2E TC-1742).
- Tên người gửi email mặc định `SMTP_FROM` ("Sân thể thao <...>") do biến môi trường cấu hình, chưa đổi; template email không in tên thương hiệu.
