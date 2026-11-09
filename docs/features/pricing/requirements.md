# Yêu cầu: Admin quản lý bảng giá

- **Slug:** `pricing` · **Trạng thái:** Đã duyệt (2026-11-09; Q1–Q13 và Q-QA-01..07 chốt theo đề xuất mặc định) · **Màn hình:** `/admin/pricing` (mục 3 `docs/plan.md`, bước 3 trong `docs/roadmap.md`)
- **Liên quan:** bảng `price_rules` (giá theo sân con, ngày trong tuần, khung giờ); giờ mở cửa và trạng thái hoạt động của chức năng `venues` (ADR-0003, ADR-0004); hàm `calcPrice` trong `api/src/modules/bookings/booking.service.ts` (ADR-0001). Bước 4 hiển thị bảng giá công khai, bước 5 đặt sân dùng giá này.

## 1. User story và tiêu chí chấp nhận

### US-01: Xem bảng giá của một sân con
**Là** Quản lý, **tôi muốn** chọn cụm sân rồi sân con và xem bảng giá theo 7 ngày trong tuần **để** biết sân đang bán giá nào, khung nào còn thiếu giá.

- **AC-01.1** Given Quản lý mở `/admin/pricing` When chọn cụm sân "Sân ABC" rồi sân con "Sân 1" Then thấy bảng giá theo từng ngày Thứ 2 → Chủ nhật; mỗi khung hiện `17:00 – 21:00 · 300.000 ₫/giờ`, sắp theo giờ bắt đầu, kèm giờ mở cửa của cụm (`06:00 – 23:00`). Trên màn 375px hiển thị từng ngày (chọn ngày bằng tab), không cuộn ngang cả trang.
- **AC-01.2** Given sân con có khoảng giờ trong giờ mở cửa chưa có giá (ví dụ Thứ 2 chỉ có `06:00 – 17:00`) When xem bảng giá Then ngày đó hiện cảnh báo "Chưa có giá: 17:00 – 23:00" (BR-09). Sân con chưa có khung giá nào hiện "Sân con chưa có bảng giá" kèm nút "Thêm khung giá".
- **AC-01.3** Given có khung giá nằm ngoài giờ mở cửa hiện tại (do cụm đã thu hẹp giờ, BR-10) When xem Then khung đó hiện nhãn "Ngoài giờ mở cửa".
- **AC-01.4** Given sân con, cụm sân hoặc môn đang ngừng hoạt động When xem Then vẫn xem và sửa được giá, kèm chú thích "Sân đang ngừng nhận đơn" (BR-11). Ô chọn cụm / sân con hiện cả mục đang ngừng, có nhãn "Ngừng hoạt động".
- **AC-01.5** (tải / lỗi / rỗng) Đang tải → skeleton; lỗi → "Không tải được bảng giá" kèm nút "Thử lại"; chưa có cụm sân nào → "Chưa có cụm sân nào" kèm liên kết tới `/admin/venues`; cụm chưa có sân con → "Cụm sân chưa có sân con".
- **AC-01.6** (không có quyền) Chưa đăng nhập mở `/admin/pricing` → chuyển tới `/login`, đăng nhập xong quay lại. Khách hàng / Nhân viên → "Bạn không có quyền truy cập trang này". Gọi thẳng thao tác ghi bảng giá khi không phải Quản lý → máy chủ từ chối "Bạn không có quyền thực hiện thao tác này", dữ liệu không đổi.
- **AC-01.7** Mục "Bảng giá" trên menu admin chuyển từ "Sắp có" thành mục bấm được.

### US-02: Thêm, sửa, xoá khung giá trong một ngày
**Là** Quản lý, **tôi muốn** thêm, sửa, xoá các khung giá của một ngày (giờ thường, cao điểm) **để** đặt giá khác nhau theo giờ.

- **AC-02.1** Given Thứ 2 của "Sân 1" chưa có khung, cụm mở `06:00 – 23:00` When thêm `06:00 – 17:00` giá `200.000` và `17:00 – 23:00` giá `300.000` rồi bấm "Lưu" Then lưu cả hai khung, hiện "Đã lưu bảng giá", cảnh báo thiếu giá biến mất. Hai khung kề nhau (cùng mốc `17:00`) là hợp lệ.
- **AC-02.2** Given ngày đã có khung When đổi mốc `17:00` thành `18:00` ở cả hai khung (`06:00 – 18:00`, `18:00 – 23:00`) và lưu Then cập nhật thành công trong một lần lưu (BR-12), không báo chồng nhau ở bước trung gian.
- **AC-02.3** Given ngày có 2 khung When xoá khung `17:00 – 23:00` và lưu Then khung bị xoá, ngày hiện cảnh báo "Chưa có giá: 17:00 – 23:00". Đơn đã đặt trước đó giữ nguyên giá (BR-08).
- **AC-02.4** (chồng nhau) Given khung `06:00 – 17:00` When thêm `16:00 – 20:00` trong cùng ngày Then không lưu, báo "Khung giờ bị chồng với khung 06:00 – 17:00" ở khung lỗi (BR-04). Có nhiều cặp chồng nhau thì bản 1 chỉ báo cặp đầu tiên; sửa xong mới thấy cặp tiếp theo (Q-QA-04).
- **AC-02.5** (ngoài giờ mở cửa) Given cụm mở `06:00 – 23:00` When thêm `05:00 – 07:00` hoặc `22:00 – 24:00` Then báo "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00" (BR-03).
- **AC-02.6** (dữ liệu sai) Giờ không phải mốc 30 phút (`17:15`), giờ kết thúc không sau giờ bắt đầu, bỏ trống giá, giá có phần lẻ / âm / ngoài giới hạn BR-05 → không gửi đi, báo dưới ô: "Giờ phải là mốc 00 hoặc 30 phút", "Giờ kết thúc phải sau giờ bắt đầu", "Vui lòng nhập giá", "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫". Giờ kết thúc `00:00` báo "Giờ kết thúc phải sau giờ bắt đầu" (Q-QA-01). Giá `0` báo câu giới hạn giá; giá thiếu, `null` hoặc gửi dạng chuỗi (`"300000"`) báo "Vui lòng nhập giá", máy chủ không tự đổi chuỗi sang số (Q-QA-03). Máy chủ cũng từ chối nếu dữ liệu sai lọt tới.
- **AC-02.7** (bấm nhiều lần / sân không tồn tại) Bấm "Lưu" 2 lần liên tiếp → nút bị khoá khi đang xử lý, chỉ lưu 1 lần. Lưu cho sân con không tồn tại → "Không tìm thấy sân con".
- **AC-02.8** (rời trang khi chưa lưu) Given đã sửa nhưng chưa lưu When đóng hộp thoại sửa (nút đóng, Esc), tải lại trang hoặc đóng tab Then hỏi "Bạn có thay đổi chưa lưu. Bỏ thay đổi?" (tải lại / đóng tab dùng hộp thoại của trình duyệt). Nút Back của trình duyệt không bị chặn – giới hạn đã chấp nhận (Q-QA-05).

### US-03: Áp dụng nhanh cho nhiều ngày (ngày thường, cuối tuần)
**Là** Quản lý, **tôi muốn** sao chép các khung giá của một ngày sang nhiều ngày khác (ví dụ Thứ 2 → Thứ 3..Thứ 6) **để** không phải nhập lại 7 lần, và đặt giá cuối tuần riêng.

- **AC-03.1** Given Thứ 2 đã có bảng giá When chọn "Áp dụng cho ngày khác", tick Thứ 3 → Thứ 6 và xác nhận Then 4 ngày đó có đúng các khung và giá như Thứ 2; khung cũ của các ngày đích bị thay thế (BR-13). Có lối chọn nhanh "Ngày thường (T2–T6)" và "Cuối tuần (T7, CN)".
- **AC-03.2** Given ngày đích đã có khung When áp dụng Then hộp thoại cảnh báo "Bảng giá hiện có của Thứ 3, Thứ 4 sẽ bị thay thế" trước khi xác nhận.
- **AC-03.3** (ngày nguồn trống) Given ngày nguồn chưa có khung When chọn "Áp dụng cho ngày khác" Then nút bị vô hiệu, gợi ý "Ngày này chưa có khung giá để sao chép". Nếu máy chủ vẫn từ chối vì nguồn trống, sao chép sang ngày khác hiện câu này, sao chép sang sân khác hiện "Sân con chưa có bảng giá để sao chép" (cùng một mã lỗi, giao diện chọn câu theo hộp thoại đang mở – Q-QA-02).

### US-04: Sao chép bảng giá sang sân con khác
**Là** Quản lý, **tôi muốn** sao chép toàn bộ bảng giá 7 ngày của một sân con sang các sân con khác cùng môn **để** cụm có nhiều sân giống nhau chỉ cần nhập giá một lần.

- **AC-04.1** Given "Sân 1" (Pickleball) có bảng giá When chọn "Sao chép sang sân khác", chọn "Sân 2", "Sân 3" (Pickleball, cùng cụm) và xác nhận Then hai sân đích có bảng giá giống hệt "Sân 1"; bảng giá cũ của sân đích bị thay thế (BR-13), hiện "Đã sao chép bảng giá sang 2 sân".
- **AC-04.2** Danh sách sân đích chỉ gồm sân con cùng môn (phạm vi cùng cụm hay mọi cụm: Q2); sân nguồn không có trong danh sách.
- **AC-04.3** (ngoài giờ mở cửa của sân đích) Given sân đích thuộc cụm có giờ mở cửa hẹp hơn khung nguồn When sao chép Then không sao chép sân nào, báo "Sân 5 (Cụm XYZ): khung 05:00 – 06:00 nằm ngoài giờ mở cửa" (tất cả hoặc không, BR-13).

### US-05: Tính giá đúng khi đơn kéo qua nhiều khung giá
**Là** Khách hàng, **tôi muốn** được tính giá đúng theo từng khung giờ mà đơn đi qua **để** không bị tính cả đơn theo giá cao điểm (hoặc sân bị thiệt khi tính cả đơn theo giá thường).

- **AC-05.1** Given Thứ 3 có `06:00 – 17:00` = 200.000 ₫/giờ và `17:00 – 23:00` = 300.000 ₫/giờ When đặt `16:00 – 18:00` Then tổng giá `500.000 ₫` (1 giờ × 200.000 + 1 giờ × 300.000) (BR-07).
- **AC-05.2** Given như trên When đặt 90 phút `16:30 – 18:00` Then tổng giá `400.000 ₫` (0,5 × 200.000 + 1 × 300.000).
- **AC-05.3** Given đơn nằm gọn trong một khung (`18:00 – 20:00`) Then tổng giá `600.000 ₫`, như cách tính hiện tại.
- **AC-05.4** Given cụm mở tới `24:00`, khung `21:00 – 24:00` = 250.000 ₫/giờ When đặt `22:00 – 24:00` Then tổng giá `500.000 ₫`, ngày tính giá là ngày của giờ bắt đầu theo giờ Việt Nam (ADR-0004).
- **AC-05.5** (thiếu giá) Given có phút nào của đơn không thuộc khung giá nào (ví dụ chỉ có khung tới `17:00`, đặt `16:00 – 18:00`) When đặt Then không tạo đơn, báo "Sân chưa có giá cho khung giờ này" (mã `NO_PRICE_RULE`); không tính một phần.
- **AC-05.6** Given đơn đã đặt với giá 500.000 ₫ When Quản lý đổi giá khung đó Then đơn vẫn giữ 500.000 ₫ (BR-08).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Chỉ `ADMIN` vào được `/admin/pricing` và gọi được thao tác ghi bảng giá; kiểm tra ở cả giao diện và máy chủ. Trang không được lập chỉ mục (`robots: { index: false }`). |
| BR-02 | Giá gắn theo **sân con** và **ngày trong tuần** (0 = Chủ nhật … 6 = Thứ bảy, theo giờ Việt Nam), đúng bảng `price_rules`. "Giờ thường / cao điểm / cuối tuần" chỉ là cách Quản lý đặt khung và giá, không phải loại dữ liệu riêng (nhãn: xem Q6). Giao diện hiển thị Thứ 2 → Chủ nhật. |
| BR-03 | Khung giờ: định dạng `HH:mm` giờ VN, phút `00` hoặc `30`; bắt đầu `00:00`–`23:30`, kết thúc `00:30`–`24:00` (ADR-0004); kết thúc sau bắt đầu, khung tối thiểu 30 phút; không qua nửa đêm. Khung phải nằm trong giờ mở cửa của cụm: `openTime ≤ start` và `end ≤ closeTime`. |
| BR-04 | Các khung trong cùng sân con + cùng ngày không được chồng nhau, xét theo khoảng nửa mở `[start, end)`: chồng khi `start < otherEnd && end > otherStart` (dùng chung hàm `overlaps`). Hai khung kề nhau (`06:00 – 17:00` và `17:00 – 23:00`) hợp lệ. Mỗi ngày tối đa 48 khung (hệ quả của BR-03, BR-04). |
| BR-05 | Giá là **giá mỗi giờ**, số nguyên VND, kiểu `Decimal` (không `Float`); từ 10.000 ₫ đến 10.000.000 ₫, bội số 1.000 ₫ (xem Q8). |
| BR-06 | Bảng giá được phép **có khoảng trống** trong giờ mở cửa (không bắt buộc phủ kín); khoảng trống = không nhận đặt (xem Q3). Khung giá có thể xoá hẳn (không áp dụng ADR-0003, vì đơn đã lưu giá riêng). |
| BR-07 | **Tính giá đơn** (`calcPrice`): ngày tính giá = ngày của giờ bắt đầu theo giờ VN; phút bắt đầu / kết thúc của đơn tính theo ADR-0004 (kết thúc = bắt đầu + thời lượng, có thể là 1440). Tổng = Σ (số phút đơn trùng với khung ÷ 60 × giá mỗi giờ) qua mọi khung chồng với đơn; làm tròn **một lần** ở tổng tới đồng (nửa lên). Nếu tổng số phút được phủ < thời lượng đơn → lỗi 422 `NO_PRICE_RULE` "Sân chưa có giá cho khung giờ này", không tạo đơn. Tính trong cùng transaction đặt sân (ADR-0001). Đơn định kỳ (bước 7) tính riêng từng buổi theo cùng quy tắc. |
| BR-08 | Đổi / xoá / sao chép giá **chỉ áp dụng cho đơn đặt sau đó**; đơn đã tạo giữ `totalPrice` lúc đặt, không tính lại. |
| BR-09 | Màn hình cảnh báo (không chặn lưu) khi trong giờ mở cửa còn khoảng chưa có giá: "Chưa có giá: 17:00 – 23:00", liệt kê từng khoảng. |
| BR-10 | Khi cụm thu hẹp giờ mở cửa, khung giá ngoài giờ mới **không tự xoá hay cắt**; hiển thị nhãn "Ngoài giờ mở cửa" (BR-03 chỉ kiểm tra khi lưu ngày / sao chép có khung đó). Việc chặn đơn ngoài giờ mở cửa thuộc bước 5 (xem Q9). |
| BR-11 | Sửa giá được cho sân con / cụm / môn đang ngừng hoạt động (chuẩn bị mở lại); chỉ hiện chú thích "Sân đang ngừng nhận đơn". |
| BR-12 | Lưu theo **cả ngày**: Quản lý sửa danh sách khung của một ngày rồi lưu một lần; máy chủ kiểm tra BR-03..BR-05 trên toàn bộ danh sách mới và thay thế khung cũ của ngày đó (tất cả hoặc không). Hai Quản lý cùng lưu một ngày: lần lưu sau ghi đè (xem Q10). |
| BR-13 | **Sao chép** (sang ngày khác của cùng sân, hoặc sang sân con khác cùng môn): thay thế toàn bộ khung của ngày / sân đích; có hộp thoại xác nhận; kiểm tra BR-03 theo giờ mở cửa của cụm đích; một đích lỗi thì không sao chép đích nào (tất cả hoặc không). Tối đa 50 sân đích mỗi lần. Sao chép sang sân con khác **chỉ** kiểm giờ mở cửa của cụm đích: khung nguồn đang "Ngoài giờ mở cửa" của cụm nguồn (ví dụ `05:00 – 06:00`) vẫn sao chép được nếu nằm trong giờ mở cửa cụm đích (Q-QA-07). Hai lần sao chép song song không được gây lỗi máy chủ / deadlock; nếu xảy ra là lỗi cần sửa, không phải hành vi chấp nhận (Q-QA-06). |
| BR-14 | Mọi dữ liệu ghi được kiểm tra hợp lệ ở máy chủ; lỗi trả theo mã lỗi để giao diện hiện thông báo tiếng Việt ở mục 1. Tiền hiển thị `300.000 ₫`, giờ `HH:mm` 24h, `24:00` hiển thị đúng là `24:00`. |

**Ngoài phạm vi:** giá ngày lễ / ngày cụ thể, giá có khoảng ngày hiệu lực (áp dụng từ ngày X), giá theo môn / cụm dùng chung, khuyến mãi / mã giảm giá, giá theo số người, lịch sử thay đổi giá (audit log), hiển thị bảng giá công khai (bước 4), chặn đơn ngoài giờ mở cửa (bước 5).

## 3. Sơ đồ luồng

Luồng chính: Quản lý lưu khung giá của một ngày; nhánh phụ: tính giá khi đặt sân.

```mermaid
flowchart TD
    A[Mở /admin/pricing] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển tới /login, nhớ trang để quay lại]
    B -- Rồi --> C{Vai trò ADMIN?}
    C -- Không --> C1[Trang: Bạn không có quyền truy cập trang này]
    C -- Có --> D{Tải cụm sân được?}
    D -- Lỗi --> D1[Báo lỗi + nút Thử lại] --> D
    D -- Được --> E{Có cụm và sân con?}
    E -- Không --> E1[Trạng thái rỗng + liên kết tới /admin/venues]
    E -- Có --> F[Chọn cụm, sân con: xem bảng giá 7 ngày, cảnh báo thiếu giá / ngoài giờ mở cửa]
    F --> G[Sửa danh sách khung của một ngày]
    G --> H{Giờ, giá hợp lệ? BR-03, BR-05}
    H -- Không --> H1[Báo lỗi dưới từng ô] --> G
    H -- Có --> I{Nằm trong giờ mở cửa? BR-03}
    I -- Không --> I1[Báo: Khung giờ phải nằm trong giờ mở cửa] --> G
    I -- Có --> J{Chồng nhau? BR-04}
    J -- Có --> J1[Báo: Khung giờ bị chồng với khung ...] --> G
    J -- Không --> K{Máy chủ: còn quyền ADMIN?}
    K -- Không --> K1[Báo: Bạn không có quyền thực hiện thao tác này]
    K -- Có --> L[Thay khung cũ của ngày, báo Đã lưu bảng giá]
    L --> M{Còn khoảng chưa có giá?}
    M -- Có --> M1[Cảnh báo: Chưa có giá ...]
    M -- Không --> F
    M1 --> F

    subgraph Tính giá khi đặt sân - BR-07
        P[Đơn: sân, giờ bắt đầu, giờ kết thúc] --> Q[Lấy khung của ngày bắt đầu theo giờ VN]
        Q --> R{Các khung phủ kín đơn?}
        R -- Không --> R1[422 NO_PRICE_RULE: Sân chưa có giá cho khung giờ này]
        R -- Có --> S[Tổng = Σ phút trùng × giá/giờ ÷ 60, làm tròn tới đồng]
    end
```

Sao chép sang ngày / sân khác đi theo cùng khung: kiểm tra quyền → xác nhận thay thế → kiểm tra giờ mở cửa của mọi đích → lưu tất cả hoặc không.

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [ ] **Q1 – Giá gắn theo sân con hay theo môn / cụm?** Đề xuất: theo sân con (đúng schema `price_rules.court_id`), kèm chức năng sao chép sang sân khác (US-04) để nhập một lần. Không thêm bảng giá dùng chung ở bản 1.
- [ ] **Q2 – Sao chép sang sân con nào?** Đề xuất: chỉ sân con **cùng môn**; mặc định liệt kê sân cùng cụm, có tuỳ chọn mở rộng sang cụm khác (khi đó kiểm tra giờ mở cửa của cụm đích). Nếu muốn đơn giản: chỉ cùng cụm.
- [ ] **Q3 – Khung giá có bắt buộc phủ kín giờ mở cửa?** Đề xuất: không bắt buộc; khoảng trống = không nhận đặt (đơn chạm khoảng trống bị `NO_PRICE_RULE`), màn hình cảnh báo rõ (BR-09). Không dùng "giá mặc định" vì dễ bán sai giá. Bước 4 hiển thị khoảng trống trên lưới giờ là "không nhận đặt".
- [ ] **Q4 – "Cuối tuần" là Thứ 7 + Chủ nhật cố định hay theo từng ngày?** Đề xuất: theo từng ngày (schema có `day_of_week`), giao diện có lối chọn nhanh "Ngày thường (T2–T6)" và "Cuối tuần (T7, CN)" khi sao chép (US-03).
- [ ] **Q5 – Đơn vị giá và làm tròn?** Đề xuất: giá mỗi giờ; tính theo phút (đơn 90 phút = 1,5 giờ), làm tròn tổng một lần tới đồng (BR-07). Vì giá là bội số 1.000 ₫ và lưới 30 phút, tổng luôn là số nguyên chẵn 500 ₫ nên thực tế không phát sinh làm tròn.
- [ ] **Q6 – Khung có nhãn "Giờ thường / Cao điểm / Cuối tuần" không?** Đề xuất: bản 1 không lưu nhãn (schema chưa có cột); giao diện chỉ hiện giờ và giá, có thể tô màu theo mức giá. Nếu muốn nhãn: thêm cột tuỳ chọn `label` (tối đa 30 ký tự) – việc của Tech Lead.
- [ ] **Q7 – Ngày lễ, giá có khoảng ngày hiệu lực?** Đề xuất: để bản 2 (ngoài phạm vi). Bản 1 đổi giá là có hiệu lực ngay cho đơn mới.
- [ ] **Q8 – Giới hạn giá?** Đề xuất: 10.000 ₫ – 10.000.000 ₫ mỗi giờ, bội số 1.000 ₫; không cho giá 0 (miễn phí).
- [ ] **Q9 – Cụm thu hẹp giờ mở cửa thì khung giá ngoài giờ xử lý sao?** Đề xuất: giữ nguyên, gắn nhãn "Ngoài giờ mở cửa" (BR-10); Quản lý tự sửa. Không tự cắt / xoá để không mất dữ liệu khi cụm mở rộng giờ trở lại. Hộp thoại đổi giờ ở `/admin/venues` không cần báo thêm ở bước này.
- [ ] **Q10 – Hai Quản lý cùng sửa một ngày?** Đề xuất: lần lưu sau ghi đè (dự án chỉ có 1 tài khoản admin demo); không làm khoá lạc quan ở bản 1.
- [ ] **Q11 – Có lịch sử thay đổi giá không?** Đề xuất: không ở bản 1 (đơn đã lưu `totalPrice` nên không cần tra giá cũ).
- [ ] **Q12 – Bố cục `/admin/pricing` và Figma?** Đề xuất: chọn cụm + sân con ở đầu trang, bên dưới là 7 ngày (máy tính: 7 cột hoặc danh sách ngày; 375px: tab theo ngày), sửa một ngày trong hộp thoại / panel. Lộ trình ghi bước 3 không vẽ Figma, giữ nguyên.
- [ ] **Q13 – Dữ liệu seed hiện có vi phạm quy tắc mới thì sao?** Đề xuất: Tech Lead rà `api/prisma/seed.ts`, sửa seed cho khung giá nằm trong giờ mở cửa, không chồng nhau và phủ kín giờ mở cửa của sân mẫu để demo đặt sân không gặp `NO_PRICE_RULE`.

### Ghi chú quyết định (2026-11-09) – câu hỏi QA

Chủ dự án chốt Q-QA-01..07 (cuối `test-cases.md`) theo đề xuất:

- **Q-QA-01** Giờ kết thúc `00:00` báo "Giờ kết thúc phải sau giờ bắt đầu" (AC-02.6).
- **Q-QA-02** Máy chủ giữ một mã `PRICE_SOURCE_EMPTY`; giao diện chọn câu theo hộp thoại đang mở (AC-03.3).
- **Q-QA-03** Giá `0` → câu giới hạn giá; chuỗi / `null` / thiếu → "Vui lòng nhập giá", không tự đổi chuỗi sang số (AC-02.6).
- **Q-QA-04** Chỉ báo cặp khung chồng nhau đầu tiên – chấp nhận ở bản 1 (AC-02.4).
- **Q-QA-05** AC-02.8 sửa thành hỏi "Bỏ thay đổi?" khi đóng hộp thoại sửa, tải lại hoặc đóng tab; không chặn nút Back.
- **Q-QA-06** Lỗi máy chủ / deadlock khi sao chép sang sân khác chạy song song là lỗi (Fail), không chấp nhận (BR-13).
- **Q-QA-07** Sao chép sang sân con khác chỉ kiểm giờ mở cửa của cụm đích (BR-13).
