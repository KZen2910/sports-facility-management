# Thiết kế giao diện: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Trạng thái:** Chờ duyệt (đã vẽ đủ PR2, 2026-12-18). Lần sửa cuối (bố cục thẻ đơn 375px, vị trí triện trong hộp thoại) chưa chụp kiểm tra vì Figma hết lượt gọi MCP. Xem mục "Cần chủ dự án quyết".
- **Figma Page:** [tet-theme](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=0-1) trong file riêng **SFC – Tết Đinh Mùi**. File chính `ekUs10jlUfl94bco1ktTFP` đã đủ 3 Page của gói Starter.
- **Nguồn SVG (bản vẽ tay, đồng bộ với component Figma):** [assets/](assets/). Gồm 6 hình dê và 14 mảnh trang trí. Câu đối, triện và Rái Cá chỉ có trên Figma; xuất bằng FE-10.
- **Thiết kế kỹ thuật:** [design.md](design.md) · **Yêu cầu:** [requirements.md](requirements.md)

Link frame: `https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=<id>` (dấu `:` trong id đổi thành `-`).

## Màn hình (chỉ PR2)

| Màn hình | Đường dẫn | Mobile 375 Sáng | Mobile 375 Tối | Desktop 1280 Sáng | Desktop 1280 Tối | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- | --- | --- |
| Hero trang chủ + thẻ cụm sân | `/` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-240) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-422) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-607) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-943) | Không đổi. Đang tải: skeleton cũ + một `bong-mai` tĩnh (AC-03.5) |
| Ảnh bìa chi tiết cụm sân | `/venues/[slug]` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1053) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1175) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1297) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1419) | Không đổi. Khung xem ảnh phóng to: **không** trang trí |
| Rái Cá áo dài (nút nổi + khung chat) | widget | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1475) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1540) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1605) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1670) | – |
| Thẻ đơn có triện nhỏ | `/account/bookings` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1629) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1658) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1687) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1716) | Rỗng: `de/li-xi-rong` phía trên chữ hướng dẫn, nút "Tìm sân" giữ nguyên |
| Hộp thoại "Mã check-in" | `/account/bookings` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1745) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1805) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1865) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1925) | Không đổi |

Bảng thành phần (hiện trên nền Sáng và Tối): [01 Bộ Dê con](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=3-2) · [02 Mảnh trang trí dùng chung](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=3-512).
Không vẽ riêng màn hình đặt sân thành công, 404, trạng thái rỗng `/venues`. Các chỗ này chỉ đặt hình dê vào khung có sẵn: `de/trao-li-xi`, `de/ngo-ngac-vot`, `de/li-xi-rong` (design.md 4.1).

## Luồng tương tác
Không đổi so với hiện tại. Mọi phần trang trí có `aria-hidden` và `pointer-events: none`.
1. Ảnh bìa `/venues/[slug]`: bấm vào bất kỳ đâu, kể cả lên cành mai hay câu đối, đều mở khung xem ảnh như cũ. Vòng focus của nút ảnh bìa vẽ đè lên trang trí.
2. Thẻ đơn: bấm "Mã check-in" thì mở hộp thoại. Triện và góc hoa văn không bắt sự kiện.
3. Đặt sân thành công (`SITE_FX`): `de/trao-li-xi` trồi lên trong ≤ 1,2 s, confetti dùng `canh-roi-mai` / `canh-roi-dao` trong 3–4 s. Ở `SITE` thì hiện tĩnh.

## Thành phần tái sử dụng
| Thành phần (component Figma) | Node | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- | --- |
| `de/hero-ngay`, `de/hero-dem` | 3:55, 3:152 | Hero Sáng / Tối | Dê Việt: râu, sừng cong Vàng mai đậm, ngực có bông mai; vợt pickleball Hồng đào đậm |
| `de/trao-li-xi`, `de/li-xi-rong`, `de/ngo-ngac-vot` | 3:239, 3:321, 3:416 | Đặt sân thành công; rỗng `/venues`, `/account/bookings`; 404 | Dấu "?" của 404 màu Hồng đào đậm để thấy được ở Tối |
| `de/nho-64` | 3:489 | `/staff/scan` (PR3) | Chỉ có đầu, 64×64 |
| `trang-tri/canh-mai-goc` | 3:604 | Ảnh bìa chi tiết (góc trên trái), Hero desktop (lật ngang, góc trên phải) | Desktop 200×140; 375px thu 0,55 |
| `trang-tri/canh-mai-the` | 3:650 | Góc trên phải ảnh thẻ cụm sân, dải Hero 375px | Nằm trong khung ảnh, rộng ≤ 30% thẻ |
| `trang-tri/den-long`, `den-long-sang` | 3:659, 3:664 | Hero Tối | Quầng sáng là 2 hình tròn Vàng mai có `fill-opacity`, không dùng `filter` |
| `trang-tri/mat-troi`, `trang`, `doi-co-ngay`, `doi-co-dem` | 3:669, 3:673, 3:679, 3:684 | Hero | |
| `trang-tri/bao-li-xi`, `bong-mai`, `canh-roi-mai`, `canh-roi-dao` | 3:726, 3:700, 3:704, 3:708 | Lớp chung (năm không có con giáp), đang tải, confetti, cánh rơi | |
| `trang-tri/goc-hoa-van-sang` / `-toi` | 3:731, 3:736 | Khung mã QR, thẻ đơn | Sáng: Mực tàu + Vàng mai đậm; Tối: Vàng mai + Hồng đào |
| `cau-doi/trai`, `cau-doi/phai` | 3:738, 3:744 | Ảnh bìa chi tiết | Giấy điệp, viền Mực tàu; chữ Water Brush đã chuyển thành path (không thêm font web) |
| `trien/xuan-dinh-mui`, `trien/xuan`, `trien/nho` | 3:750, 3:758, 3:765 | Hộp thoại mã (72px, xoay −6°), thẻ đơn (36px), năm không có con giáp (`trien/xuan`) | Son triện trong viền Giấy điệp (đạt cả ở Tối). Chữ Barlow Condensed đã chuyển thành path |
| `rai-ca/ao-dai-phang`, `rai-ca/ao-dai-huy-hieu` | 10:1456, 10:1473 | `OtterFlat` (7 tư thế), `OtterBadge` | Xem ghi chú Rái Cá bên dưới |

## Ghi chú cho frontend
- **Bố cục giữ nguyên:** `h1`, mô tả, SearchForm, thẻ, ảnh bìa không đổi vị trí hay kích thước. Hình nằm trong lớp `aria-hidden` phía sau chữ.
- **Hero desktop 1280:** cành mai lật ngang ở góc trên phải. Đồi cỏ phóng 1,5× ở góc dưới phải. Dê 1,15× đứng trên đồi, mép trái của dê ở bên phải SearchForm (không chồng lên ô tìm). Sáng có mặt trời ở x≈860. Tối có trăng ở x≈740, đèn lồng và quầng sáng ở x≈840–900.
- **Hero 375:** chỉ có dải `hero-strip` cao 64px giữa mô tả và SearchForm: mặt trời hoặc đèn lồng, đồi 0,4×, cành mai nhỏ, dê 0,4× (64px) ở góc phải.
- **Pill "Mừng Xuân Đinh Mùi"** là chữ thật, Be Vietnam Pro SemiBold 12px, cao 24px. Sáng: nền `#FDF6E1`, chữ `#1F1A17`. Tối: nền `#2A2A0D`, chữ `#F2B705`. Đặt đúng chỗ pill Noel (top 8 / left 16 ở 375px; top 20 / left 64 ở desktop).
- **Ảnh bìa:** câu đối trái bắt đầu dưới cành mai, câu đối phải sát mép phải phía trên. Cả hai cách mép 20px (desktop) hoặc 10px (375px) và kết thúc trước góc dưới phải, chỗ của nút phóng to.
- **Hộp thoại mã:** khung trang trí 24px bao quanh hộp trắng 288px, với 4 góc hoa văn quay 0 / 90 / 180 / 270°. Triện 72px đặt dưới hộp, bên phải. Hộp trắng là vùng cấm, nền trắng cả ở Tối. Nếu QA đọc mã không đạt thì bỏ khung và triện (AC-05.3).
- **Thẻ đơn:** triện nhỏ 36px ở góc trên phải. Góc hoa văn ở **góc dưới phải** (quay 180°): góc trên trái chồng lên tên sân nên đã bỏ. Ở 375px tên sân xuống 2 dòng; nhãn, ngày, giá, nút xếp dọc như bố cục hiện tại.
- **Rái Cá:** áo dài Vàng mai, viền và chấm hoa văn Vàng mai đậm, cổ đứng, tay áo vàng, khăn đóng có nếp. Vẫn ôm quả bóng. Khăn thuộc nhóm đầu (theo `headTilt` / `nod`); áo và tay áo thuộc thân. Thay nhóm `data-season-part="noel"` bằng `"tet"`. Kích thước nút nổi 56px và khung chat không đổi.
- **Dung lượng (gzip -9, đo từ [assets/](assets/)):** mỗi hình dê 0,55–0,89 KB; `canh-mai-goc` 0,67 KB; các mảnh còn lại ≤ 0,45 KB. Hero Sáng (dê + mai + đồi + mặt trời) ≈ 2,0 KB, Tối ≈ 2,3 KB, rất dưới mục tiêu TQ-4 (≤ 4 / 6 / 12 KB). Câu đối và triện là path chữ xuất từ Figma, chưa đo: kiểm khi chạy FE-10. Nếu vượt 4 KB thì đơn giản hoá path bằng SVGO (`convertPathData`, độ chính xác 1).

## Cần chủ dự án quyết
1. **Kiểm tra lần sửa cuối:** Figma hết lượt gọi MCP của gói Starter ngay sau khi sửa bố cục thẻ đơn 375px và chuyển triện trong hộp thoại xuống dưới hộp trắng, nên chưa chụp lại để kiểm. Nhờ mở 2 frame [thẻ đơn 375 Sáng](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1629) và [hộp thoại 375 Sáng](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1745) để xem.
2. **Chữ câu đối:** dùng nét bút lông mảnh (Water Brush). Ở 375px dải câu đối chỉ rộng 24px nên chữ gần như chỉ còn là hoạ tiết. Giữ như vậy, hay đổi sang kiểu chữ đậm hơn?
3. **Góc hoa văn trên thẻ đơn** chuyển xuống góc dưới phải (góc trên trái chồng tên sân). Đồng ý không?
4. **Dê con** mặc định lông trắng ngà (`#FFFBF2`) cho nổi trên nền cỏ xanh. Nếu muốn dê nâu (giống dê ta hơn) thì phải chỉnh lại màu.
