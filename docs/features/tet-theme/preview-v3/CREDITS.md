# Nguồn và giấy phép – bộ hình Tết Đinh Mùi v3

Cập nhật: 18/12/2026. Chỉ dùng cho trang xem trước `preview-v3/`; chưa đưa vào `web/`.

## Cảnh vật (thư mục `scene/`)

Toàn bộ hình cảnh vật được tạo bằng thuật toán, viết mới cho dự án, không lấy hình của bên thứ ba:

| Hình | Cách tạo | Script |
| --- | --- | --- |
| Hero Sáng / Tối (1440, 375), cành mai, cành đào, cành góc thẻ | Cành phân nhánh đệ quy trên khung bezier (Catmull-Rom), thon dần, 2 tông (nền + vệt sáng phía trên trái), rủ xuống theo trọng lực; hoa 5 cánh là `<symbol>` dùng lại với xoay, cỡ, độ nở khác nhau (hoa nở, hoa hé, nụ), màu đổi bằng biến CSS; seed cố định | `tools/lib.js`, `tools/cay-hoa.js`, `tools/hero.js` |
| Cây nêu, chuông gió, bánh chưng, mâm ngũ quả, cây quất, cây lì xì, nồi bánh chưng trên bếp củi, trăng, pháo hoa, cánh rơi | Vẽ bằng code (path tay + sinh ngẫu nhiên có seed cho lá, quả, sao) | `tools/canh.js` |
| Câu đối (dây ô thoi, cuộn giấy), lề hai bên, triện, góc hoa văn, thẻ vé, QR giả, bao lì xì, ảnh sân giả lập | Vẽ bằng code; chữ là path chuyển từ font bên dưới | `scene/cau-doi.js`, `tools/do-hoa.js`, `tools/chu.js` |

Dựng lại: `NODE_PATH=<node_modules có opentype.js> FONT_DIR=<thư mục font> node tools/build.js` (opentype.js cài ngoài dự án; tải font bằng `sh tools/tai-font.sh <thư mục>`).

## Font (chỉ dùng để chuyển chữ thành path, web không tải font)

Tất cả từ Google Fonts, giấy phép SIL Open Font License 1.1; đã kiểm đủ dấu tiếng Việt (ă â ê ô ơ ư đ và 5 thanh trên mọi nguyên âm, cả chữ hoa):

| Font | Tác giả | Nguồn | Dùng ở |
| --- | --- | --- | --- |
| Charm Bold (mặc định) | Cadson Demak | https://github.com/google/fonts/tree/main/ofl/charm | Câu đối, triện "Xuân", bao lì xì "Lộc", thẻ vé |
| Pacifico | Vernon Adams, Jacques Le Bailly, Botjo Nikoltchev, Ani Petrova | https://github.com/google/fonts/tree/main/ofl/pacifico | Lựa chọn câu đối |
| Dancing Script (bản biến thiên, trục mặc định 400; làm đậm bằng nét viền) | Impallari Type | https://github.com/google/fonts/tree/main/ofl/dancingscript | Lựa chọn câu đối |
| Lobster | Pablo Impallari | https://github.com/google/fonts/tree/main/ofl/lobster | Lựa chọn câu đối, vòng chữ "ĐINH MÙI 2027" của triện |

OFL cho phép nhúng chữ đã chuyển thành path vào hình mà không cần kèm file font; nếu sau này phát hành file font thì phải kèm giấy phép OFL.

## Thư viện chỉ dùng trên trang xem trước

- GSAP 3.15.1, ScrollTrigger, DrawSVGPlugin (jsdelivr, có kiểm SRI). Giấy phép GSAP "Standard No Charge" (miễn phí cả mục đích thương mại từ 2025): https://gsap.com/standard-license
- opentype.js 1.x (MIT) – chỉ chạy khi dựng hình, cài ở thư mục tạm ngoài dự án
- Playwright trong `web/node_modules` (Apache-2.0) – chỉ đọc, để chụp ảnh `file://`

## Nhân vật (thư mục `mascots/`, agent nhân vật)

Gộp từ `mascots/CREDITS-mascots.md`:

| File | Nguồn | Ghi chú |
| --- | --- | --- |
| `de-om-mai.svg` | Ảnh Canva AI (generate-image), vector hoá bằng vtracer, màu ép về bảng màu chung | Cần chủ dự án đọc lại điều khoản AI của Canva trước khi đưa lên web thật |
| `de-canh-bep.svg`, `de-gio-cau-doi.svg`, `de-trao-li-xi.svg`, `de-chap-tay.svg`, `de-ngo-ngac.svg` | Đầu tách từ ảnh Canva AI "de-om-mai"; thân, tay, áo dài, đạo cụ, nét mặt vẽ tay bằng code | Cùng một đầu cho cả bộ |
| `de-nho-64.svg` | Đầu Dê vector hoá lại ở độ phân giải thấp | |
| `rai-ca-cau-doi.svg`, `rai-ca-li-xi.svg`, `rai-ca-canh-dao.svg` | Vẽ tay hoàn toàn bằng code | Canva hết lượt AI trước khi tạo được ảnh Rái Cá |

- Điều khoản ảnh AI Canva: https://www.canva.com/policies/ai-product-terms/ và https://www.canva.com/policies/terms-of-use/ (Canva không bảo đảm ảnh AI là độc nhất hay không vi phạm quyền bên thứ ba).
- Chữ trên nhân vật: Charm Bold (OFL 1.1), chuyển thành path bằng fontTools.
- Công cụ nhân vật: vtracer (MIT/Apache-2.0), Pillow, NumPy, SciPy, fontTools, svgo – cài ngoài dự án.
- Chi tiết đầy đủ và lỗi Canva ghi nguyên văn: `mascots/CREDITS-mascots.md`.
