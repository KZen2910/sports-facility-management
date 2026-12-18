# Thiết kế giao diện: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Trạng thái:** Nháp – **DỪNG ở Figma**: chưa vẽ frame nào (2026-12-18)
- **Figma Page:** chưa tạo. File Tết riêng: https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7 (tài khoản MCP Figma chưa mở được, 2026-12-18)
- **Thiết kế kỹ thuật:** [design.md](design.md) · **Yêu cầu:** [requirements.md](requirements.md)

> **Vì sao dừng:** tạo Page `tet-theme` bị Figma từ chối:
> `The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages`.
> File đã có đủ 3 Page (`tasks`, `venue-browse`, `booking`). Theo `docs/tool-errors.md`, đây là giới hạn của gói, nên agent dừng: không vẽ vào Page của chức năng khác, không tạo file Figma mới. File Figma chưa bị thay đổi gì.

## Màn hình (chỉ PR2)

| Màn hình | Đường dẫn | Mobile 375 (Sáng / Tối) | Desktop 1280 (Sáng / Tối) | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- |
| Bộ Dê con (6 tư thế: Hero ngày, Hero đêm, trao lì xì, lì xì rỗng, ngơ ngác cầm vợt, bản nhỏ ≤ 64 px) | – (component) | CHƯA VẼ | CHƯA VẼ | – |
| Hero trang chủ Tết + pill "Mừng Xuân Đinh Mùi" + thẻ cụm sân có cành mai | `/` | CHƯA VẼ | CHƯA VẼ | Không đổi (AC-03.5: đang tải chỉ thêm bông mai tĩnh) |
| Ảnh bìa chi tiết cụm sân (cành mai + câu đối "Vợt vung đón lộc / Bóng lăn gọi xuân") | `/venues/[slug]` | CHƯA VẼ | CHƯA VẼ | Không đổi; khung xem ảnh phóng to không trang trí |
| Rái Cá áo dài vàng mai + khăn đóng, vẫn cầm bóng (`OtterBadge`, `OtterFlat`) | widget chat | CHƯA VẼ | CHƯA VẼ | – |
| Hộp thoại Mã check-in (góc hoa văn + triện "XUÂN / ĐINH MÙI") + thẻ đơn có triện nhỏ | `/account/bookings` | CHƯA VẼ | CHƯA VẼ | Rỗng: dê cầm lì xì rỗng trên chữ hướng dẫn, nút "Tìm sân" giữ nguyên |

## Luồng tương tác
Không đổi so với hiện tại. Mọi phần trang trí có `aria-hidden` và `pointer-events: none`. Nếu bấm lên vùng trang trí của ảnh bìa thì khung xem ảnh vẫn mở (AC-03.3).

## Thành phần tái sử dụng (dự kiến, chưa có trên Figma)
| Thành phần | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `de/hero-ngay`, `de/hero-dem`, `de/trao-li-xi`, `de/li-xi-rong`, `de/ngo-ngac-vot`, `de/nho-64` | Hero, đặt sân thành công, trạng thái rỗng, 404, `/staff/scan` (PR3) | SVG mảng phẳng, nét Mực tàu `#1F1A17` 3px, mỗi file ≤ 4 KB (dê lớn ≤ 6 KB) theo TQ-4 |
| `trang-tri/canh-mai-goc`, `canh-mai-the`, `den-long`, `den-long-sang`, `mat-troi`, `trang`, `doi-co-ngay`, `doi-co-dem` | Hero, ảnh bìa, thẻ cụm sân | `background-image` trong `tet.css` |
| `trang-tri/bao-li-xi`, `bong-mai`, `canh-roi-mai`, `canh-roi-dao`, `goc-hoa-van-sang`, `goc-hoa-van-toi` | Lớp chung, confetti, cánh mai rơi, vé | Son triện `#B8322A` chỉ dùng cho triện và lì xì |
| `cau-doi/trai`, `cau-doi/phai`, `trien/xuan-dinh-mui`, `trien/xuan`, `trien/nho` | Ảnh bìa, vé, thẻ đơn | Chữ vẽ thành path; triện luôn có viền Giấy điệp bao ngoài (Son / nền Tối chỉ đạt 3,17) |

## Ghi chú cho frontend
Chưa có thiết kế Figma, nên chưa được bắt đầu PR2 (design.md mục 8 ghi "cần Figma đã duyệt"). PR1 và PR3 không cần Figma, làm trước được.
