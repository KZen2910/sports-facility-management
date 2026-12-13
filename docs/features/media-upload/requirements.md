# Yêu cầu: Tải ảnh cụm sân lên (media-upload)

- **Slug:** `media-upload` · **Trạng thái:** Đã duyệt (2026-12-13, chủ dự án đồng ý mọi đề xuất Q1–Q11) · **Màn hình:** `/admin/venues` (form thêm / sửa cụm sân); hiển thị ở `/`, `/venues`, `/venues/[slug]`
- **Hiện trạng (đọc code 2026-12-13):** ảnh cụm sân chỉ chọn từ **thư viện cố định 15 ảnh** (`api/src/lib/venueImages.ts` ↔ `web/src/lib/venue-images.ts`, file ở `web/public/venues/<key>.webp`, 1600×1000). Cột `venues.cover_image` VarChar(40) + `gallery` Json lưu **key**; tối đa 4 ảnh bộ ảnh, không trùng, không chứa ảnh bìa (Zod `coverImageSchema` / `gallerySchema`, service kiểm lại sau khi gộp ở PUT trong `FOR UPDATE`). API đọc bỏ key lạ (`toVenueImages`). Web: bộ chọn `venue-image-picker.tsx`; trang công khai `venue-card.tsx`, `venue-photos.tsx` (ảnh bìa là LCP, quality 60), JSON-LD `seo.ts` (`image` = ảnh bìa + ảnh OG); ảnh OG `opengraph-image.tsx` tự vẽ, **không** dùng ảnh bìa. Quyết định ui-polish "không tải ảnh lên" được chức năng này mở rộng, không thay thế.
- **Liên quan (phải khớp):** venues BR-01 (chỉ ADMIN), BR-07 (không xoá cụm, chỉ ngừng – ADR-0003); ui-polish design-api (thư viện ảnh); ADR-0006 (ISR 300 giây); people BR-12 (tài khoản demo, `DEMO_ACCOUNT_READONLY`); excel-import BR-02 (cách kiểm file tải lên theo nội dung).

## 1. User story và tiêu chí chấp nhận

### US-01: Tải ảnh từ máy vào form cụm sân
**Là** Quản lý, **tôi muốn** kéo thả hoặc chọn file ảnh từ máy ngay trong form cụm sân **để** cụm sân có ảnh thật thay vì chỉ ảnh mẫu.

- **AC-01.1** Given Quản lý mở form "Thêm cụm sân" hoặc "Sửa cụm sân" When kéo thả 1 hoặc nhiều file ảnh hợp lệ (BR-02) vào vùng tải ảnh, hoặc bấm "Chọn ảnh" (mở hộp chọn file, chọn được nhiều file) Then mỗi ảnh hiện ô xem trước kèm tiến độ tải; tải xong ô có ảnh thật lấy từ máy chủ và được thêm vào cuối bộ ảnh.
- **AC-01.2** Given vùng tải ảnh trên màn 375px When chạm vào vùng Then mở hộp chọn file (điện thoại không kéo thả); vùng dùng được bằng bàn phím (Tab tới, Enter / Space mở hộp chọn), có `label` mô tả định dạng và dung lượng cho phép.
- **AC-01.3** (sai định dạng) Given chọn file `.gif`, `.svg`, `.heic`, `.pdf` hoặc file đổi đuôi thành `.jpg` When tải lên Then máy chủ từ chối, ô của file đó báo "Chỉ nhận ảnh JPG, PNG hoặc WebP"; các file hợp lệ khác trong cùng lần chọn vẫn tải bình thường.
- **AC-01.4** (quá dung lượng / kích thước) Given file lớn hơn 5 MB, hoặc cạnh dài hơn 6000 px, hoặc nhỏ hơn 800×500 px When tải lên Then báo lần lượt "Ảnh quá lớn (tối đa 5 MB)", "Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh)", "Ảnh quá nhỏ (tối thiểu 800×500 px)". Kiểm ở máy chủ; giao diện có thể chặn sớm nhưng không thay thế kiểm tra máy chủ.
- **AC-01.5** (vượt số ảnh) Given cụm đã đủ ảnh bìa + 4 ảnh bộ ảnh (BR-01) When chọn thêm file Then không tải file nào, báo "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước"; chọn 3 file khi chỉ còn 1 chỗ → chỉ tải 1 file đầu, báo 2 file còn lại không được thêm.
- **AC-01.6** (lỗi mạng / dịch vụ ảnh lỗi) Given đang tải When mất mạng hoặc dịch vụ lưu ảnh lỗi Then ô ảnh báo "Không tải được ảnh, vui lòng thử lại" kèm nút "Thử lại" và nút xoá ô; các ô khác và dữ liệu đã nhập trong form không mất.
- **AC-01.7** (chưa bật dịch vụ ảnh) Given máy chủ chưa cấu hình khoá Cloudinary (dev / CI) When mở form Then vùng tải ảnh bị khoá kèm câu "Chức năng tải ảnh chưa được bật"; chọn ảnh từ thư viện vẫn dùng được (BR-09).

### US-02: Sắp xếp, chọn ảnh bìa, xoá ảnh (trộn ảnh tải lên và ảnh thư viện)
**Là** Quản lý, **tôi muốn** sắp xếp thứ tự, chọn ảnh bìa và xoá ảnh trên cùng một danh sách gồm cả ảnh tải lên và ảnh thư viện **để** trang cụm sân hiện ảnh đẹp nhất trước.

- **AC-02.1** Given form có ảnh tải lên và ảnh thư viện When xem phần ảnh Then thấy một danh sách chung: ảnh bìa đứng đầu, có nhãn "Ảnh bìa"; mỗi ảnh có nhãn nguồn ("Ảnh tải lên" / "Ảnh mẫu") bằng chữ, không chỉ bằng màu.
- **AC-02.2** Given danh sách ảnh When kéo thả một ảnh sang vị trí khác (máy tính) hoặc bấm nút "Đưa lên" / "Đưa xuống" (điện thoại, bàn phím; nút icon có `aria-label`) Then thứ tự bộ ảnh đổi theo; thứ tự được lưu khi bấm "Lưu" và trang công khai hiện đúng thứ tự đó.
- **AC-02.3** Given một ảnh trong bộ ảnh When bấm "Đặt làm ảnh bìa" Then ảnh đó thành ảnh bìa, ảnh bìa cũ (nếu có) chuyển về đầu bộ ảnh nếu còn chỗ; nếu bộ ảnh đã đủ 4 thì ảnh bìa cũ bị gỡ và giao diện báo "Ảnh bìa cũ đã được gỡ vì bộ ảnh đã đủ 4 ảnh" trước khi lưu.
- **AC-02.4** Given một ảnh bất kỳ When bấm nút xoá (icon thùng rác, `aria-label="Gỡ ảnh"`) Then ảnh rời khỏi danh sách ngay trên form; chỉ thật sự gỡ khỏi cụm khi bấm "Lưu"; bấm "Huỷ" / rời form thì cụm giữ nguyên ảnh cũ. Gỡ ảnh bìa → cụm không có ảnh bìa (trang công khai vẽ minh hoạ theo môn như hiện nay), không tự đôn ảnh khác lên.
- **AC-02.5** Given Quản lý vẫn mở được bộ chọn thư viện 15 ảnh When chọn ảnh mẫu Then ảnh mẫu vào cùng danh sách với ảnh tải lên và chịu chung giới hạn BR-01 (không trùng, bộ ảnh không chứa ảnh bìa).
- **AC-02.6** (dữ liệu sai gửi thẳng API) Given gửi lưu cụm với ảnh không tồn tại, ảnh tải lên của đối tượng khác (BR-05), ảnh trùng, bộ ảnh > 4 hoặc bộ ảnh chứa ảnh bìa When lưu Then máy chủ trả lỗi kiểm tra, không đổi gì; form hiện câu lỗi dưới phần ảnh, ví dụ "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại".
- **AC-02.7** (sửa đồng thời) Given hai Quản lý cùng sửa ảnh một cụm When cả hai lưu Then lần lưu sau ghi đè danh sách ảnh của lần trước (như các trường khác của cụm hiện nay); không lỗi 500, dữ liệu vẫn thoả BR-01.

### US-03: Khách xem ảnh cụm sân đúng ở trang công khai
**Là** Khách hàng, **tôi muốn** thấy ảnh thật của cụm sân ở trang chủ, danh sách và trang chi tiết **để** chọn sân nhanh hơn.

- **AC-03.1** Given cụm có ảnh bìa là ảnh tải lên When mở `/`, `/venues`, `/venues/[slug]` Then thẻ cụm và ảnh lớn ở trang chi tiết hiện ảnh tải lên qua `next/image` (tỉ lệ 16:10, cắt giữa, ảnh bìa trang chi tiết vẫn tải ưu tiên như hiện nay); ảnh thư viện hiện như cũ.
- **AC-03.2** Given cụm trộn hai loại ảnh When mở trang chi tiết Then bộ ảnh hiện đúng thứ tự đã lưu, mỗi ảnh có `alt` (BR-07).
- **AC-03.3** Given cụm có ảnh bìa (bất kỳ loại) When xem mã nguồn trang chi tiết Then JSON-LD `image` có URL tuyệt đối của ảnh bìa đứng trước ảnh OG (như hiện nay với ảnh thư viện). Ảnh Open Graph giữ cách vẽ hiện tại (xem Q8).
- **AC-03.4** Given Quản lý vừa đổi ảnh When khách mở trang chi tiết Then thấy ảnh mới chậm nhất sau 5 phút (ISR 300 giây, ADR-0006); không bao giờ hiện ô ảnh vỡ: ảnh không còn tồn tại / URL lỗi → coi như không có ảnh đó (ảnh bìa → minh hoạ theo môn, ảnh bộ ảnh → bỏ khỏi lưới).
- **AC-03.5** Given ảnh tải lên When Lighthouse đo trang chủ và trang chi tiết (điện thoại) Then cả 4 hạng mục vẫn ≥ 90; ảnh trả về đúng cỡ theo `sizes`, định dạng hiện đại (WebP / AVIF), không tải ảnh gốc 5 MB.

### US-04: Chặn người không có quyền
**Là** Quản lý, **tôi muốn** chỉ vai trò Quản lý tải và gắn được ảnh cụm sân **để** không ai đưa ảnh lạ lên trang công khai hay dùng hết hạn mức lưu ảnh.

- **AC-04.1** (chưa đăng nhập) Given chưa đăng nhập When gọi chức năng tải ảnh Then nhận 401, không có file nào được lưu.
- **AC-04.2** (sai vai trò) Given đăng nhập là Khách hàng hoặc Nhân viên When gọi chức năng tải ảnh hoặc lưu ảnh cụm Then nhận 403 "Bạn không có quyền thực hiện thao tác này", không có file nào được lưu.
- **AC-04.3** (gửi dồn) Given một tài khoản Quản lý When tải quá 30 ảnh trong 15 phút (BR-08) Then nhận 429 "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút".
- **AC-04.4** (tài khoản demo) Given Quản lý demo When tải ảnh Then xử lý theo Q6 (đề xuất: 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này"; vẫn chọn được ảnh thư viện).

### US-05: Trạng thái giao diện phần ảnh
**Là** Quản lý, **tôi muốn** phần ảnh của form báo rõ đang tải, lỗi, rỗng hay đã có ảnh **để** biết lúc nào lưu được.

- **AC-05.1** Given mở form sửa When dữ liệu cụm đang tải Then phần ảnh hiện skeleton; lỗi tải dữ liệu cụm → câu lỗi kèm nút "Thử lại" (như form hiện có).
- **AC-05.2** Given cụm chưa có ảnh When xem phần ảnh Then hiện trạng thái rỗng: "Chưa có ảnh. Kéo thả ảnh vào đây, chọn ảnh từ máy hoặc chọn ảnh mẫu".
- **AC-05.3** Given còn ít nhất 1 ảnh đang tải When bấm "Lưu" Then nút "Lưu" bị khoá kèm câu "Đang tải ảnh, vui lòng chờ"; ảnh tải lỗi chưa xoá → không gửi ảnh đó khi lưu.
- **AC-05.4** Mọi thông báo lỗi bằng tiếng Việt, chọn theo `error.code` từ API; không hiện mã HTTP, tên dịch vụ lưu ảnh hay lỗi kỹ thuật.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Giới hạn ảnh mỗi cụm** (giữ nguyên quy tắc hiện có, áp cho cả hai loại ảnh trộn lẫn): tối đa **1 ảnh bìa** + **4 ảnh bộ ảnh** = 5 ảnh; bộ ảnh không trùng, không chứa ảnh bìa; ảnh bìa có thể trống. Thứ tự bộ ảnh do Quản lý đặt và được lưu **[đề xuất Q1]**. |
| BR-02 | **File hợp lệ** (kiểm ở máy chủ, theo nội dung file – chữ ký đầu file và giải mã được ảnh – không tin đuôi file hay MIME trình duyệt gửi): chỉ **JPEG, PNG, WebP**; mỗi file **≤ 5 MB**; kích thước **800×500 px đến 6000×6000 px**; ảnh động (PNG / WebP nhiều khung) và SVG bị từ chối **[đề xuất Q2]**. Mỗi lần tải 1 file; giao diện có thể gửi nhiều file nối tiếp, tối đa số chỗ còn trống theo BR-01. |
| BR-03 | **Xử lý ảnh khi lưu:** bỏ toàn bộ metadata (EXIF, vị trí GPS) trước khi công khai; ảnh hiển thị theo tỉ lệ 16:10, cắt giữa (giống ảnh thư viện). Không lưu file tải lên ra ổ đĩa máy chủ API lâu dài. |
| BR-04 | **Hai nguồn ảnh song song:** ảnh thư viện (15 key cố định) và ảnh tải lên (lưu trên Cloudinary) dùng chung chỗ lưu ảnh bìa / bộ ảnh; dữ liệu phải phân biệt được hai loại và dữ liệu cũ (chỉ có key thư viện) vẫn đúng, không cần sửa tay. Cách lưu (cột hiện có VarChar(40) không đủ chứa URL) do tech-lead quyết. |
| BR-05 | **Quyền:** chỉ `ADMIN` tải ảnh và gắn ảnh vào cụm; kiểm ở máy chủ (`requireAuth` + `requireRole`). Ảnh tải lên chỉ được gắn vào đúng **loại đối tượng** đã khai lúc tải (ảnh cụm sân không dùng làm ảnh đại diện và ngược lại); không nhận URL ảnh tuỳ ý từ client, chỉ nhận định danh ảnh do hệ thống cấp. |
| BR-06 | **Ảnh tải lên nhưng không được lưu vào cụm** (huỷ form, xoá ô trước khi lưu) là "ảnh mồ côi"; ảnh **bị gỡ khỏi cụm** khi lưu; cụm **ngừng hoạt động** (ADR-0003, không xoá) thì giữ ảnh. Xử lý file trên Cloudinary cho các trường hợp này theo Q3 **[đề xuất: dọn ảnh mồ côi và ảnh bị gỡ sau 24 giờ; cụm ngừng giữ nguyên ảnh]**. |
| BR-07 | **Alt:** ảnh thư viện dùng câu mô tả có sẵn; ảnh tải lên dùng alt do Quản lý nhập (tuỳ chọn, 0–150 ký tự, chuẩn hoá NFC), trống thì dùng "Ảnh cụm sân <tên cụm>" (ảnh bìa) / "Ảnh cụm sân <tên cụm> – <thứ tự>" (bộ ảnh) **[đề xuất Q5]**. |
| BR-08 | **Rate limit tải ảnh:** **30 lần / 15 phút / tài khoản** (ngoài mức chung theo IP) **[đề xuất Q7]**. |
| BR-09 | **Khoá dịch vụ ảnh** chỉ nằm trong biến môi trường máy chủ (Railway / Vercel), không commit, không log, không gửi xuống trình duyệt. Thiếu khoá → tải ảnh trả lỗi "Chức năng tải ảnh chưa được bật", mọi chức năng khác (kể cả ảnh thư viện và hiển thị ảnh đã có) chạy bình thường. Test tự động **không gọi Cloudinary thật** (thay bằng bản giả) **[đề xuất Q4]**. |
| BR-10 | **Dùng lại được:** hạ tầng tải ảnh (kiểm file BR-02, xử lý BR-03, quyền theo loại đối tượng BR-05, dọn ảnh BR-06, cấu hình BR-09) không gắn chặt với cụm sân, để chức năng `account-tabs` sau này dùng cho **ảnh đại diện** (mọi vai trò, chỉ cho chính mình) và **ảnh bìa hồ sơ** (chỉ ADMIN / STAFF) mà không viết lại. Đây là ràng buộc thiết kế, không làm giao diện hồ sơ trong chức năng này. |

**Thông báo lỗi (mã do tech-lead đặt):**

| Trường hợp | Câu hiển thị |
| --- | --- |
| Sai định dạng | Chỉ nhận ảnh JPG, PNG hoặc WebP |
| > 5 MB | Ảnh quá lớn (tối đa 5 MB) |
| Cạnh > 6000 px / < 800×500 px | Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh) / Ảnh quá nhỏ (tối thiểu 800×500 px) |
| Vượt BR-01 | Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước |
| Ảnh không tồn tại / sai loại đối tượng | Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại |
| Thiếu khoá dịch vụ | Chức năng tải ảnh chưa được bật |
| Dịch vụ ảnh lỗi / mạng | Không tải được ảnh, vui lòng thử lại |
| Quá rate limit | Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút |
| Sai vai trò / tài khoản demo | Bạn không có quyền thực hiện thao tác này / Tài khoản demo không được thực hiện thao tác này |

**Ngoài phạm vi:** giao diện ảnh đại diện / ảnh bìa hồ sơ (`account-tabs`), ảnh cho sân con, cắt / xoay / chỉnh ảnh trong trình duyệt, ảnh từ URL bên ngoài, video, thư viện ảnh dùng chung giữa các cụm, đổi bộ 15 ảnh mẫu, đổi cách vẽ ảnh Open Graph (trừ khi Q8 quyết khác).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Quản lý mở form cụm sân /admin/venues] --> B{Đăng nhập, vai trò ADMIN?}
    B -- Chưa đăng nhập --> B1[Chuyển tới /login]
    B -- Không phải ADMIN --> B2[403: Bạn không có quyền]
    B -- Có --> C{Dịch vụ ảnh đã cấu hình?}
    C -- Chưa --> C1[Khoá vùng tải ảnh, vẫn chọn ảnh mẫu]
    C -- Có --> D[Kéo thả / chọn file]
    D --> E{Còn chỗ theo BR-01?}
    E -- Không --> E1[Báo: tối đa 1 bìa + 4 bộ ảnh]
    E -- Có --> F{Rate limit / tài khoản demo?}
    F -- Vượt --> F1[429: tải quá nhanh]
    F -- Demo --> F2[403: tài khoản demo, theo Q6]
    F -- Được --> G{Máy chủ kiểm file: JPG/PNG/WebP, ≤ 5 MB, 800×500 – 6000 px}
    G -- Sai --> G1[Báo lỗi ở ô ảnh, file khác vẫn tải]
    G -- Đúng --> H{Lưu lên Cloudinary được?}
    H -- Lỗi --> H1[Ô ảnh: Không tải được ảnh + Thử lại]
    H -- Được --> I[Ô xem trước có ảnh thật, chưa gắn vào cụm]
    C1 --> J
    I --> J[Sắp xếp, chọn ảnh bìa, xoá, trộn ảnh mẫu]
    J --> K{Bấm Lưu}
    K -- Còn ảnh đang tải --> K1[Khoá nút Lưu]
    K -- Huỷ / rời form --> K2[Cụm giữ ảnh cũ; ảnh vừa tải thành mồ côi, xử lý theo Q3]
    K -- Lưu --> L{Máy chủ kiểm: ảnh tồn tại, đúng loại, BR-01}
    L -- Sai --> L1[400: Ảnh không hợp lệ hoặc đã bị gỡ]
    L -- Đúng --> M[Cập nhật cụm; ảnh bị gỡ xử lý theo Q3]
    M --> N[Trang công khai hiện ảnh mới trong tối đa 5 phút - ISR]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; chủ dự án đồng ý hoặc sửa trước khi tech-lead thiết kế.

- [x] **Q1 – Số ảnh:** giữ tổng **1 ảnh bìa + 4 ảnh bộ ảnh** cho cả hai loại trộn lẫn, hay cho ảnh tải lên thêm chỗ ngoài giới hạn 4 (ví dụ bộ ảnh 8)? *Đề xuất: giữ 1 + 4* – không phải sửa lưới 4 cột ở trang chi tiết, hạn mức Cloudinary nhỏ. Có cần cho sắp xếp thứ tự bộ ảnh (hiện thứ tự là thứ tự lưu, chưa có giao diện kéo thả)? *Đề xuất: có (yêu cầu của chủ dự án).*
- [x] **Q2 – File:** JPEG / PNG / WebP, **≤ 5 MB**, **800×500 – 6000×6000 px**, từ chối HEIC (ảnh iPhone mặc định) và ảnh động? *Đề xuất: như trên; HEIC báo sai định dạng* (người dùng iPhone chọn ảnh qua trình duyệt thường được tự đổi sang JPEG).
- [x] **Q3 – Dọn file trên Cloudinary:** (a) ảnh tải lên mà không lưu vào cụm, (b) ảnh bị gỡ khỏi cụm, (c) cụm ngừng hoạt động. *Đề xuất: (a) và (b) xoá sau **24 giờ** (không xoá ngay để "Huỷ" / hoàn tác và trang ISR cũ 5 phút không vỡ ảnh); (c) giữ ảnh vì cụm có thể mở lại.* Dọn bằng việc chạy định kỳ hay dọn khi có lần tải tiếp theo – để tech-lead chọn.
- [x] **Q4 – Dev / CI khi chưa có khoá:** *Đề xuất: thiếu khoá → khoá vùng tải ảnh, báo "Chức năng tải ảnh chưa được bật", app vẫn chạy; test dùng bản giả; không có chế độ lưu ảnh ra đĩa cục bộ* (tránh hai đường code). Hay cần chế độ lưu cục bộ để chủ dự án thử trên máy không có tài khoản Cloudinary?
- [x] **Q5 – Alt ảnh tải lên:** cho Quản lý nhập alt (tuỳ chọn, ≤ 150 ký tự), trống thì tự sinh từ tên cụm? *Đề xuất: có ô nhập tuỳ chọn + alt tự sinh.* Hay chỉ tự sinh, không có ô nhập (form gọn hơn)?
- [x] **Q6 – Tài khoản demo:** Quản lý demo trên link demo có được tải ảnh không? Ai có link demo đều đăng nhập được, có thể đưa ảnh không phù hợp lên trang công khai và dùng hạn mức Cloudinary miễn phí. *Đề xuất: chặn 403 `DEMO_ACCOUNT_READONLY` (giống people BR-12), vẫn chọn được ảnh mẫu; README ghi rõ cần tài khoản Quản lý riêng để thử tải ảnh.* Phương án khác: cho tải nhưng ảnh của tài khoản demo tự xoá sau 1 giờ và không hiện ở trang công khai.
- [x] **Q7 – Rate limit:** **30 lần / 15 phút / tài khoản** có đủ? *Đề xuất: đủ* (một cụm tối đa 5 ảnh).
- [x] **Q8 – Ảnh Open Graph:** hiện ảnh OG là thẻ tự vẽ (tên, địa chỉ, môn, giá), không dùng ảnh bìa. Có muốn ảnh OG dùng ảnh bìa tải lên không? *Đề xuất: giữ thẻ tự vẽ* (đồng nhất, không phụ thuộc dịch vụ ngoài khi render); JSON-LD đã có ảnh bìa.
- [x] **Q9 – Tải qua API hay tải thẳng từ trình duyệt lên Cloudinary (có chữ ký):** đây là quyết định kỹ thuật cho tech-lead, nhưng ảnh hưởng yêu cầu: tải thẳng thì kiểm định dạng / kích thước chủ yếu do Cloudinary thực hiện theo tham số đã ký, máy chủ chỉ xác minh lại kết quả; tải qua API thì máy chủ tự kiểm nội dung file (đúng "không tin client") nhưng API chịu băng thông 5 MB / file. *Đề xuất: tải qua API* (5 MB × vài ảnh là nhỏ, kiểm file tập trung một chỗ, dễ test bằng bản giả, dễ dùng lại cho ảnh đại diện).
- [x] **Q10 – Lưu ảnh tải lên lúc nào:** ảnh tải ngay khi chọn file (xem trước bằng ảnh thật từ máy chủ, có ảnh mồ côi khi huỷ form – xem Q3), hay chỉ tải khi bấm "Lưu" (không có mồ côi nhưng bấm Lưu chờ lâu, lỗi một ảnh làm hỏng cả lần lưu)? *Đề xuất: tải ngay khi chọn.*
- [x] **Q11 – Thay ảnh thư viện bằng ảnh tải lên:** có cần nút "Thay ảnh" giữ nguyên vị trí, hay xoá rồi tải mới là đủ? *Đề xuất: xoá rồi tải mới là đủ.*
