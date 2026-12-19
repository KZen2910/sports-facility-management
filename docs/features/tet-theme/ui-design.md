# Thiết kế giao diện: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Trạng thái:** **v3 đã duyệt** (chủ dự án, 2026-12-19). v1 và v2 đã thay, chỉ giữ để tra cứu.
- **Nguồn chính của giao diện PR2:** trang xem trước [preview-v3/index.html](preview-v3/index.html) (mở thẳng bằng trình duyệt) và các SVG trong [preview-v3/scene/](preview-v3/scene/), [preview-v3/mascots/](preview-v3/mascots/). Nguồn gốc, giấy phép: [CREDITS.md](preview-v3/CREDITS.md), [CREDITS-mascots.md](preview-v3/mascots/CREDITS-mascots.md).
- **Figma:** không vẽ v3 trên Figma. File [SFC – Tết Đinh Mùi](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=0-1) chỉ chứa v1 và v2.
- **Thiết kế kỹ thuật:** [design.md](design.md) · **Yêu cầu:** [requirements.md](requirements.md)


## v3 (đã duyệt 2026-12-19)

### Quyết định về hình

- **Hero Sáng:** nền **B** hồng đào nhạt → kem, `h1` đỏ thẫm, mô tả mực đen. **Hero Tối:** trời đêm, nồi bánh chưng trên bếp lửa, pháo hoa nổ liên tiếp, chữ phấn.
- **Con lân** chỉ có trong Hero Tối khổ rộng. Không có ở lề, không có ở khổ 375.
- **Câu đối ảnh bìa:** cuộn giấy, một **cặp** hai câu khác nhau theo slug; khổ hẹp chỉ giữ cuộn trái. **Lề:** dây ô thoi xen đèn lồng, "Phúc lộc đầy nhà" / "An khang thịnh vượng".
- **Đặt sân thành công:** bao lì xì rơi xuống, mở nắp, thiệp trượt ra mang thông tin đơn. Không có Dê, không confetti.
- **Đang tải:** triện "Xuân", không dùng Dê.
- **Chữ thư pháp:** Charm Bold (OFL 1.1), đã chuyển thành path, viết từng nét qua mask.

### Bảng màu

| Tên | Hex | Dùng |
| --- | --- | --- |
| Đỏ son | `#C8102E` | câu đối, đèn lồng, bao lì xì, triện |
| Đỏ thẫm | `#8E0E1C` | `h1` Hero Sáng, câu chúc trên thiệp, đổ bóng |
| Vàng kim | `#F5C518` | chữ câu đối, viền, pill, nút "Mở lì xì" |
| Vàng nhũ | `#C8962E` | hoa văn, viền mảnh |
| Mực đen | `#1A1210` | mô tả Hero Sáng, chữ trên nền vàng và trên thiệp |
| Trắng ngà | `#FFF8EC` | nền thiệp |
| Phấn | `#F3F1E7` | `h1`, mô tả Hero Tối |

Tỷ lệ tương phản: [design.md](design.md) mục 4.4. Nút và link khác giữ xanh thương hiệu.

### Màn hình → ảnh chụp duyệt

| Màn hình | Đường dẫn | Mục trong trang xem trước | Ảnh trong `preview-v3/shots/` |
| --- | --- | --- | --- |
| Hero Sáng | `/` | 1 | `hero-sang-1440.png`, `hero-sang-375.png`, `hero-sang-1920-le.png` |
| Hero Tối | `/` | 1 | `hero-toi-1440.png`, `hero-toi-375.png` |
| Lề hai bên | `/`, `/venues`, `/venues/[slug]` | 3 | `hero-sang-1920-le.png`, `muc-8-*.png` |
| Ảnh bìa, câu đối | `/venues/[slug]` | 4 | `cau-doi-viet-1..4.png`, `muc-1-*.png`, `muc-3-*.png` |
| Thẻ cụm sân | `/`, `/venues` | 6 | `muc-3-*.png` |
| Vé, hộp thoại mã | `/account/bookings` | 7 | `muc-4-*.png` |
| Đang tải | `/account`, `/account/bookings` | 8 | `muc-5-*.png` |
| Đặt sân thành công | `/booking/new` | 9 | `muc-6-*.png`, `li-xi-dong.png`, `li-xi-mo.png` |
| Rỗng, 404 | `/venues`, `/account/bookings`, trang không tồn tại | 10 | `muc-7-*.png` |

Repo chỉ giữ 5 ảnh duyệt chính (`hero-sang/toi-1440`, `hero-sang/toi-375`, `li-xi-mo`). Các ảnh còn lại xem trực tiếp trong `preview-v3/index.html` hoặc chụp lại bằng `preview-v3/tools/shot.js`, `chup-muc.js`.

Số trong tên `muc-N` đếm theo thứ tự trên trang từ 0, khác số mục in ở tiêu đề.

### Mảnh → file → chỗ dùng

Cột "Nạp": **I** = chèn inline sau khi trang tải xong; **N** = ảnh nền CSS. Cách chuyển sang web và ngân sách: [design.md](design.md) mục 4.5.

| Mảnh | File trong `preview-v3/` | Dùng ở | Nạp | gzip |
| --- | --- | --- | --- | --- |
| Cảnh Hero rộng Sáng / Tối | `scene/hero-sang-1440.svg`, `hero-toi-1440.svg` | Hero ≥ 768px | I | 22,5 / 20,7 KB |
| Cảnh Hero hẹp Sáng / Tối | `scene/hero-sang-375.svg`, `hero-toi-375.svg` | Hero < 768px | I | 7,7 / 7,9 KB |
| Dê ôm mai | `mascots/de-om-mai.svg` | Hero Sáng rộng | I | 11,1 KB |
| Dê canh bếp | `mascots/de-canh-bep.svg` | Hero Tối rộng | I | 9,2 KB |
| Con lân | `mascots/lan-mua.svg` | Hero Tối rộng | I | 7,2 KB |
| Dê chắp tay | `mascots/de-chap-tay.svg` | Hero hẹp | I | 5,5 KB |
| Dê ngơ ngác | `mascots/de-ngo-ngac.svg` | 404 | N | 6,8 KB |
| Dê 64px | `mascots/de-nho-64.svg` | Rỗng | N | 1,2 KB |
| Cuộn câu đối (12 câu) | `scene/cau-doi.js` + `chu-data.js` (dựng ra file) | Ảnh bìa | I | 5,1–10,6 KB mỗi câu |
| Lề trái, phải | `scene/le-trai.svg`, `le-phai.svg` | Lề ≥ 1440px | I | 9,2 + 10,9 KB (đã thêm mask) |
| Cành mai, cành đào | `scene/canh-mai-goc.svg`, `canh-dao-goc.svg` | Thẻ, ảnh bìa (Sáng / Tối) | N | 2,0 KB |
| Triện "Xuân" | `scene/trien-xuan.svg` | Đang tải, hộp thoại mã | N | 4,7 KB |
| Triện đầu dê, góc mây | `scene/trien-de.svg`, `goc-may-cuon.svg` | Thẻ đơn, hộp thoại mã (góc) | N | 0,9 + 0,4 KB |
| Bao lì xì | `scene/bao-li-xi-than.svg`, `bao-li-xi-nap.svg` | Đặt sân thành công | N | 2,4 + 0,3 KB |
| Pháo hoa tĩnh | `scene/phao-hoa-vang.svg`, `-hong.svg`, `-do.svg` | Hero Tối ở `SITE` / giảm chuyển động | N | 0,7 KB mỗi file |
| Pháo hoa động | lớp `PhaoHoa` trong `index.html` | Hero Tối, đặt sân thành công | canvas | khoảng 2 KB JS |
| Rái Cá cầm lì xì | `mascots/rai-ca-li-xi.svg` | Nút nổi; khung chat: vui, vẫy tay | N | 6,6 KB |
| Rái Cá cầm câu đối | `mascots/rai-ca-cau-doi.svg` | Khung chat: chờ, đang nói, chỉ tay | N | 10,5 KB |
| Rái Cá cầm cành đào | `mascots/rai-ca-canh-dao.svg` | Khung chat: đang nghĩ, xin lỗi | N | 8,7 KB |

Chưa dùng trong PR2: `de-gio-cau-doi`, `de-trao-li-xi`, `the-ve`, `goc-hoi-van`, `qr-gia`, `anh-bong-da`, `anh-pickleball`, các hình đơn lẻ đã ghép trong Hero.

### Ghi chú cho frontend

- **Web khác trang xem trước:** chữ Hero, SearchForm và chữ trong các màn giữ nội dung hiện có; nút vẫn xanh thương hiệu, trừ "Mở lì xì". Danh sách đầy đủ ở design.md mục 4.1.
- **Thời lượng hiệu ứng** lấy theo trang xem trước, tóm tắt ở design.md mục 4.6.
- **Không chạy `tools/build-all.sh`:** ảnh gốc của nhân vật nằm ngoài repo, chạy thiếu ảnh sẽ làm hỏng các SVG đã duyệt.
- Mọi trang trí `aria-hidden`, `pointer-events: none`. Hộp trắng chứa QR là vùng cấm trang trí.

## v2 (đã thay, 2026-12-19)

Bản vẽ phẳng trên Figma ngày 2026-12-18, không được chọn. Còn xem được ở [Section v2](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=16-1724). Bộ SVG v2 không đưa vào repo.

## v1 (đã thay, 2026-12-18)

### Màn hình (v1)

| Màn hình | Đường dẫn | Mobile 375 Sáng | Mobile 375 Tối | Desktop 1280 Sáng | Desktop 1280 Tối | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- | --- | --- |
| Hero trang chủ + thẻ cụm sân | `/` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-240) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-422) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-607) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=4-943) | Không đổi. Đang tải: skeleton cũ + một `bong-mai` tĩnh (AC-03.5) |
| Ảnh bìa chi tiết cụm sân | `/venues/[slug]` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1053) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1175) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1297) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=7-1419) | Không đổi. Khung xem ảnh phóng to: **không** trang trí |
| Rái Cá áo dài (nút nổi + khung chat) | widget | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1475) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1540) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1605) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=10-1670) | – |
| Thẻ đơn có triện nhỏ | `/account/bookings` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1629) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1658) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1687) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1716) | Rỗng: `de/li-xi-rong` phía trên chữ hướng dẫn, nút "Tìm sân" giữ nguyên |
| Hộp thoại "Mã check-in" | `/account/bookings` | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1745) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1805) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1865) | [frame](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1925) | Không đổi |

Bảng thành phần (hiện trên nền Sáng và Tối): [01 Bộ Dê con](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=3-2) · [02 Mảnh trang trí dùng chung](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=3-512).
Không vẽ riêng màn hình đặt sân thành công, 404, trạng thái rỗng `/venues`. Các chỗ này chỉ đặt hình dê vào khung có sẵn: `de/trao-li-xi`, `de/ngo-ngac-vot`, `de/li-xi-rong` (design.md 4.1).

### Luồng tương tác (v1; mục 1 và 2 vẫn đúng cho v3, mục 3 đã thay)
Không đổi so với hiện tại. Mọi phần trang trí có `aria-hidden` và `pointer-events: none`.
1. Ảnh bìa `/venues/[slug]`: bấm vào bất kỳ đâu, kể cả lên cành mai hay câu đối, đều mở khung xem ảnh như cũ. Vòng focus của nút ảnh bìa vẽ đè lên trang trí.
2. Thẻ đơn: bấm "Mã check-in" thì mở hộp thoại. Triện và góc hoa văn không bắt sự kiện.
3. Đặt sân thành công (`SITE_FX`): `de/trao-li-xi` trồi lên trong ≤ 1,2 s, confetti dùng `canh-roi-mai` / `canh-roi-dao` trong 3–4 s. Ở `SITE` thì hiện tĩnh.

### Thành phần tái sử dụng (v1)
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

### Ghi chú cho frontend (v1)
- **Bố cục giữ nguyên:** `h1`, mô tả, SearchForm, thẻ, ảnh bìa không đổi vị trí hay kích thước. Hình nằm trong lớp `aria-hidden` phía sau chữ.
- **Hero desktop 1280:** cành mai lật ngang ở góc trên phải. Đồi cỏ phóng 1,5× ở góc dưới phải. Dê 1,15× đứng trên đồi, mép trái của dê ở bên phải SearchForm (không chồng lên ô tìm). Sáng có mặt trời ở x≈860. Tối có trăng ở x≈740, đèn lồng và quầng sáng ở x≈840–900.
- **Hero 375:** chỉ có dải `hero-strip` cao 64px giữa mô tả và SearchForm: mặt trời hoặc đèn lồng, đồi 0,4×, cành mai nhỏ, dê 0,4× (64px) ở góc phải.
- **Pill "Mừng Xuân Đinh Mùi"** là chữ thật, Be Vietnam Pro SemiBold 12px, cao 24px. Sáng: nền `#FDF6E1`, chữ `#1F1A17`. Tối: nền `#2A2A0D`, chữ `#F2B705`. Đặt đúng chỗ pill Noel (top 8 / left 16 ở 375px; top 20 / left 64 ở desktop).
- **Ảnh bìa:** câu đối trái bắt đầu dưới cành mai, câu đối phải sát mép phải phía trên. Cả hai cách mép 20px (desktop) hoặc 10px (375px) và kết thúc trước góc dưới phải, chỗ của nút phóng to.
- **Hộp thoại mã:** khung trang trí 24px bao quanh hộp trắng 288px, với 4 góc hoa văn quay 0 / 90 / 180 / 270°. Triện 72px đặt dưới hộp, bên phải. Hộp trắng là vùng cấm, nền trắng cả ở Tối. Nếu QA đọc mã không đạt thì bỏ khung và triện (AC-05.3).
- **Thẻ đơn:** triện nhỏ 36px ở góc trên phải. Góc hoa văn ở **góc dưới phải** (quay 180°): góc trên trái chồng lên tên sân nên đã bỏ. Ở 375px tên sân xuống 2 dòng; nhãn, ngày, giá, nút xếp dọc như bố cục hiện tại.
- **Rái Cá:** áo dài Vàng mai, viền và chấm hoa văn Vàng mai đậm, cổ đứng, tay áo vàng, khăn đóng có nếp. Vẫn ôm quả bóng. Khăn thuộc nhóm đầu (theo `headTilt` / `nod`); áo và tay áo thuộc thân. Thay nhóm `data-season-part="noel"` bằng `"tet"`. Kích thước nút nổi 56px và khung chat không đổi.
- **Dung lượng (gzip -9, đo từ [assets/](assets/)):** mỗi hình dê 0,55–0,89 KB; `canh-mai-goc` 0,67 KB; các mảnh còn lại ≤ 0,45 KB. Hero Sáng (dê + mai + đồi + mặt trời) ≈ 2,0 KB, Tối ≈ 2,3 KB, rất dưới mục tiêu TQ-4 (≤ 4 / 6 / 12 KB). Câu đối và triện là path chữ xuất từ Figma, chưa đo: kiểm khi chạy FE-10. Nếu vượt 4 KB thì đơn giản hoá path bằng SVGO (`convertPathData`, độ chính xác 1).

### Cần chủ dự án quyết (v1, đã đóng)
1. **Kiểm tra lần sửa cuối:** Figma hết lượt gọi MCP của gói Starter ngay sau khi sửa bố cục thẻ đơn 375px và chuyển triện trong hộp thoại xuống dưới hộp trắng, nên chưa chụp lại để kiểm. Nhờ mở 2 frame [thẻ đơn 375 Sáng](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1629) và [hộp thoại 375 Sáng](https://www.figma.com/design/MBvrb2ntuzVTeMk8jf8PB7?node-id=11-1745) để xem.
2. **Chữ câu đối:** dùng nét bút lông mảnh (Water Brush). Ở 375px dải câu đối chỉ rộng 24px nên chữ gần như chỉ còn là hoạ tiết. Giữ như vậy, hay đổi sang kiểu chữ đậm hơn?
3. **Góc hoa văn trên thẻ đơn** chuyển xuống góc dưới phải (góc trên trái chồng tên sân). Đồng ý không?
4. **Dê con** mặc định lông trắng ngà (`#FFFBF2`) cho nổi trên nền cỏ xanh. Nếu muốn dê nâu (giống dê ta hơn) thì phải chỉnh lại màu.
