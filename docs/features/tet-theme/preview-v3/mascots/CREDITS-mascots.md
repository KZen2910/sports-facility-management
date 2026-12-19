# Nguồn hình nhân vật v3 (Dê Đinh Mùi, Rái Cá)

Cập nhật: 18/12/2026. Chỉ dùng cho trang xem trước `preview-v3/`; chưa đưa vào `web/`.

## Cách làm

| File | Nguồn | Ghi chú |
| --- | --- | --- |
| `de-om-mai.svg` | Ảnh Canva AI (generate-image), xuất PNG 1600×1600, vector hoá bằng vtracer | Toàn thân lấy từ ảnh AI; màu ép về bảng màu chung (`tools/mascots/vectorize.py`). `finish_om_mai.py` vẽ lại nhụy hoa mai và hoa thêu bằng path sạch, đặt khung (viewBox) để Dê cùng cỡ với các tư thế đứng khác |
| `de-canh-bep.svg`, `de-gio-cau-doi.svg`, `de-trao-li-xi.svg`, `de-chap-tay.svg`, `de-ngo-ngac.svg`, `rai-ca-*.svg`, `lan-mua.svg` | Vector hoá từ ảnh Canva AI (`vectorize.py`), chữ và chi tiết vẽ thêm bằng `overlay.py`; xem đợt 2 và đợt 3 bên dưới | Bản vẽ tay cũ (`compose.py`) chỉ còn là phương án dự phòng |
| `de-nho-64.svg` | Đầu Dê vector hoá lại ở độ phân giải thấp (`parts/de-dau-nho.svg`) | 1,2 KB gzip |

Tỉ lệ chung cho mọi tư thế đứng: khung cao 600, sừng/đỉnh đầu ở y≈15, chân ở y≈572. Đặt cùng chiều cao CSS thì nhân vật cùng cỡ. `de-canh-bep` (ngồi) dùng khung 440×600; `lan-mua` (nhún một chân) dùng khung 449×600, nhân vật cao 500.

Lỗi Canva ghi nguyên văn (18/12/2026):
- `generate-image`: `Structured content does not match the tool's output schema: data must have required property 'jobId'` (lặp lại ở mọi lần gọi sau ảnh thứ 5)
- `create-design` (đặt ảnh lên trang để xuất PNG độ phân giải đầy đủ): `{"code":"quota_exceeded","message":"Not enough AI credits to generate the design."}`

Theo quy trình đã chốt, phần Canva dừng ở đây và chuyển sang vẽ tay. Canva đã tạo thêm 4 ảnh tư thế Dê (canh bếp, giơ câu đối, trao lì xì, chắp tay; mã media Canva `MAHeEdHrBtA`, `MAHeEdyAC_w`, `MAHeEXvcCg0`, `MAHeEVHQcyg`), nhưng chỉ lấy được bản xem trước 200 px, quá nhỏ để vector hoá. Hiện chỉ dùng chúng làm mẫu dáng khi vẽ tay.

Prompt ảnh gốc "de-om-mai" (không có thông tin cá nhân): dê con dễ thương kiểu minh hoạ phẳng, không râu, sừng nhỏ cong, tai cụp, mõm trắng ngà, lông nâu sữa, mặc áo dài đỏ son thêu hoa mai vàng, ôm cành mai, nền trắng trơn, nhân vật nguyên bản không giống thương hiệu có sẵn.

## Đợt 2 – tài khoản Canva mới (18/12/2026)

- Ảnh gốc `de-om-mai` được tải lên tài khoản mới (create-upload-url, mã media `MAHeFjpfmDc`) và dùng làm ảnh tham chiếu (imageReferences): cùng nhân vật, cùng phong cách, chỉ đổi tư thế.
- `de-canh-bep.svg`: thay bản vẽ tay bằng ảnh Canva AI (mã media `MAHeFsHSVGg`), vector hoá theo tỉ lệ cố định 0,3664 (cùng cỡ Dê ôm mai) và khung chung (tâm áo x=180, chân y=572, cao 600).
- Cách lấy ảnh lớn: tạo 1 design vuông chứa ảnh (`DAHeFh4v5ow`, tốn 1 lượt AI của create-design) rồi xuất PNG 1600 px. Với tư thế sau, chỉ cần thay ảnh trong design này bằng edit-design-v2 (`update_fill`, không dùng AI) rồi xuất lại, nên mỗi tư thế chỉ tốn 1 lượt generate-image.
- Kết quả đợt 2 (đã duyệt 7 tư thế, tối đa 14 lượt):
  - generate-image thành công 6 lượt: `de-canh-bep` (MAHeFsHSVGg), `de-gio-cau-doi` (MAHeFlVRl_M), `de-trao-li-xi` (MAHeFsMR0ik), `de-chap-tay` (MAHeFq8ppYA), `de-ngo-ngac` (MAHeFrpTe8I), `rai-ca-cau-doi` (MAHeFhww5Z0, dùng ảnh Dê làm tham chiếu phong cách).
  - create-design: 1 lượt (design `DAHeFh4v5ow`). Tổng khoảng 7 lượt AI.
  - `update_fill`, `duplicate_page` và xuất PNG **không** tốn lượt AI.
  - Từ ảnh Rái Cá thứ hai (lì xì), generate-image hỏng 3 lần liên tiếp với cùng lỗi (nhiều khả năng đã hết lượt AI của tài khoản; Canva không trả mã quota rõ ràng):
    `Structured content does not match the tool's output schema: data must have required property 'jobId'`
  - Vì vậy `rai-ca-li-xi.svg`, `rai-ca-canh-dao.svg` lúc đó vẫn là **bản vẽ tay** (đã thay ở đợt 3); `de-nho-64.svg` vẫn dùng đầu Dê vector hoá từ de-om-mai.
- Chèn thêm sau khi vector hoá (`tools/mascots/overlay.py`): chữ câu đối dạng path ("Vạn sự như ý", "An khang thịnh vượng"), nan quạt cho `de-canh-bep` (màu quạt bị gộp khi lượng tử hoá).

## Đợt 3 – tài khoản Canva thứ ba (18–19/12/2026)

- Tải lại ảnh tham chiếu từ máy: Dê ôm mai `MAHeF_96Fzc`, Rái Cá câu đối `MAHeFzuQYno`.
- generate-image 3 lượt, đều thành công: `lan-mua` (`MAHeF5kXPZw`, tham chiếu phong cách Dê), `rai-ca-li-xi` (`MAHeF78jrIM`), `rai-ca-canh-dao` (`MAHeFxa2x6Y`). create-design 1 lượt (`DAHeF4IIR0I`, 3 trang). Tổng 4 lượt gọi AI.
- Xuất PNG rộng 1600 px bị từ chối 2 lần (`Error exporting design: Not allowed to access design with id DAHeF4IIR0I`); xuất cỡ mặc định 1080 px thì được, sau đó phóng lên 1600 px để dùng chung toạ độ.
- Vẽ thêm bằng `tools/mascots/overlay.py`: mặt Lân (mắt, mũi, miệng, má), hoa đào, chữ "Lộc" trên hai bao lì xì (bao của Dê: phủ bông hoa vàng giữa bao rồi đặt chữ).
- Hiện chỉ còn `de-nho-64.svg` không có ảnh AI riêng (dùng đầu Dê vector hoá từ `de-om-mai`).

## Điều khoản ảnh AI của Canva (tóm tắt, cần đọc bản gốc trước khi đưa lên web thật)

- Theo điều khoản sản phẩm AI của Canva (AI Product Terms), người dùng được dùng ảnh do công cụ AI tạo ra, kể cả cho mục đích thương mại, trong giới hạn Điều khoản sử dụng và chính sách sử dụng chấp nhận được của Canva.
- Canva không bảo đảm ảnh AI là độc nhất: người khác có thể nhận được ảnh tương tự. Canva cũng không bảo đảm ảnh không vi phạm quyền của bên thứ ba; người dùng tự chịu trách nhiệm khi sử dụng.
- Không dùng ảnh AI để mạo danh người hay thương hiệu, hay cho các mục đích bị cấm trong chính sách của Canva.
- Bản gốc: https://www.canva.com/policies/ai-product-terms/ và https://www.canva.com/policies/terms-of-use/ (cần chủ dự án xác nhận lại trước khi đưa vào `web/`).

## Font chữ trên câu đối / bao lì xì

- **Charm Bold**, bản quyền 2018 The Charm Project Authors, giấy phép SIL Open Font License 1.1 (`tools/mascots/fonts/Charm-OFL.txt`). Font đã có đủ dấu tiếng Việt (ă â ê ô ơ ư đ và 5 thanh). Chữ được chuyển thành path ngay trong SVG bằng fontTools, nên web không phải tải font.
- Chữ đang dùng: "Vạn / sự / như / ý" (Dê), "An / khang / thịnh / vượng" (Rái Cá), "Lộc" (bao lì xì). Các path chữ có `class="chu"` để làm hiệu ứng viết dần (mask/stroke) sau này.

## Công cụ (cài ngoài dự án, không vào `package.json`)

- vtracer 1.0.0 (Python, `pip install --user`, giấy phép MIT hoặc Apache-2.0), Pillow, NumPy, SciPy, fontTools (cài `--user`)
- svgo qua `npx --yes svgo` (multipass, precision 1)
- Playwright có sẵn trong `web/node_modules` (chỉ đọc) để chụp hình qua `file://`
