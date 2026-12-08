# ADR-0020: Đọc file .xlsx tải lên bằng `fflate` + `saxes` trong bộ nhớ, có giới hạn; không dùng exceljs reader

- **Ngày:** 2026-12-06
- **Trạng thái:** Chấp nhận 2026-12-06 (duyệt cùng `docs/features/excel-import/design.md`). Thay cho điều kiện xem lại (3) của ADR-0019

## Bối cảnh
Bước 21 nhận file `.xlsx` do Quản lý tải lên (sân con + bảng giá của một cụm). Đây là lần đầu dữ liệu ngoài đi qua đường **giải nén zip + phân tích XML** của API. ADR-0019 ghi: dùng exceljs để **đọc** thì phải đánh giá lại (đường `unzipper` / `fstream` / `rimraf`). Yêu cầu (excel-import BR-02, BR-10, AC-05.3): file ≤ 1 MB, ≤ 20 MB sau giải nén, ≤ 10 sheet; từ chối zip bomb, macro, liên kết ngoài, file có mật khẩu; không tính công thức; không ghi file ra đĩa; máy chủ không treo; đọc + kiểm ≤ 10 giây.

Đo trên máy (2026-12-06, Node 24.13, Windows 11; thử trong thư mục tạm, không cài vào `api/`). File thử: mẫu thật 50 sân con + 2.000 khung giá (48 KB) và các file độc dựng bằng `fflate.zipSync`.

| File thử | exceljs 4.4.0 `xlsx.load(buffer)` | exceljs `stream.xlsx.WorkbookReader` | `fflate` 0.8.3 + `saxes` 6.0.0 (nguyên mẫu) |
| --- | --- | --- | --- |
| Mẫu 50 + 2.000 dòng | 85–110 ms, RSS +6 MB | – | 45–67 ms, RSS +10–12 MB |
| Zip bomb 1,0 MB → 960 MB (2 entry lạ) | **đọc hết**: 5,3 giây, RSS **+1.130 MB** | 1,9 giây, RSS +76 MB | Bỏ qua entry không cần (không giải nén): 48 ms |
| Zip bomb 254 KB → 200 MB trong sheet "Bảng giá" | đọc hết: 1,8 giây, RSS +486 MB | **ghi sheet ra file tạm trên đĩa** (gói `tmp`), lỗi `ENOSPC` khi ổ đầy | Dừng ở 20 MB: 114 ms, RSS +35 MB, lỗi `UNZIPPED_TOO_LARGE` |
| Billion laughs / XXE (`<!DOCTYPE>` + `<!ENTITY>`) trong `sharedStrings.xml` | `saxes` báo "undefined entity", không mở rộng, không đọc file ngoài | như cột trái | Từ chối ngay khi gặp `DOCTYPE` |
| Entry `../../evil.txt`, `/abs/evil2.txt` | Bỏ qua, không ghi đĩa, **không báo** | – | Từ chối `BAD_PATH` |
| Có `xl/vbaProject.bin` | Đọc bình thường, **không báo** | – | Từ chối |
| File mã hoá (CFB `D0 CF 11 E0`) | "Can't find end of central directory" | – | Nhận ra bằng 4 byte đầu |
| Ô công thức có / không có kết quả lưu | `{ formula, result }` / `{ formula }` (không tính) | – | Đọc `<v>` / biết thiếu `<v>` (không tính) |
| Ô giờ kiểu số `0.75` có numFmt `hh:mm` | Đổi thành `Date` 1899-12-30T18:00Z (phải tự đổi lại) | – | Giữ chuỗi số `"0.75"` → tự đổi thành `18:00` |

`npm audit`: exceljs 4.4.0 (+ override `uuid`) vẫn **6 moderate** gián tiếp như ADR-0019; `fflate` 0.8.3 (0 phụ thuộc) + `saxes` 6.0.0 (1 phụ thuộc `xmlchars`) → **0 lỗ hổng**, tổng 1,1 MB.

## Các phương án
1. **exceljs `xlsx.load(buffer)` (JSZip):** đã có trong repo, API gọn. Nhược: giải nén **mọi** entry thành chuỗi trong bộ nhớ, không có giới hạn kích thước, không dừng giữa chừng được (bomb 1 MB → +1,1 GB RSS, gần làm sập tiến trình); đọc cả ảnh / theme / comment; không báo macro hay đường dẫn lạ; ô giờ bị đổi sang `Date`.
2. **exceljs `WorkbookReader` (unzipper, stream):** bộ nhớ thấp. Nhược: khi sheet nằm trước `sharedStrings.xml` trong zip (đúng thứ tự exceljs / Excel hay ghi) thì **ghi sheet ra file tạm trên đĩa** (vi phạm BR-02, mở đường làm đầy đĩa – đã tái hiện `ENOSPC`); kéo vào đường `unzipper → fstream → rimraf → glob` mà ADR-0019 đã chấp nhận vì "không dùng".
3. **SheetJS (`xlsx` bản CDN 0.20.x):** đọc nhiều định dạng. Nhược: bản trên npm (0.18.5) có CVE chưa sửa; bản mới chỉ có trên CDN riêng nên `npm audit` / Dependabot không theo dõi được; đọc cả workbook trong bộ nhớ; nhận cả `.xls` / `.csv` mà ta muốn chặn. Không đo (không đưa gói ngoài registry vào repo).
4. **`yauzl` + parser XML:** `validateEntrySizes` kiểm kích thước thật. Nhược: API callback, 2 phụ thuộc; không hơn `fflate` ở điểm nào cần cho bài toán này. Không đo.
5. **`fflate` (giải nén stream trong bộ nhớ, tự đếm byte) + `saxes` (parser XML không xử lý DTD, đã là phụ thuộc của exceljs):** ta tự chọn entry cần đọc (5 loại), đếm byte giải nén thật (không tin kích thước khai trong header), dừng ở 20 MB; từ chối `DOCTYPE`; tự xử lý 6 kiểu ô. Nhược: tự viết khoảng 250 dòng đọc OOXML tối thiểu (workbook, rels, sharedStrings, sheet), phải test với file từ Excel / LibreOffice / Google Sheets.

## Quyết định
Chọn **phương án 5**. Ràng buộc:
- Ghim chính xác `"fflate": "0.8.3"`, `"saxes": "6.0.0"` trong `api/package.json`. Chỉ một file import hai gói này: `api/src/modules/admin-imports/xlsxReader.ts`. exceljs **chỉ dùng để ghi** (file xuất, file mẫu) như ADR-0019.
- Nhận file bằng `express.raw({ type: XLSX_MIME, limit: "1mb", inflate: false })` (body có `Content-Encoding` → 415) gắn riêng cho route xem trước, **sau** `requireAuth` → `requireRole(ADMIN)` → limiter. Không thêm thư viện multipart; không ghi file ra đĩa; không giữ file sau request.
- Kiểm theo thứ tự, dừng ở lỗi đầu: 4 byte đầu (`PK\x03\x04`; `D0 CF 11 E0` = có mật khẩu / `.xls`) → tối đa 200 entry → tên entry không có `..`, `\`, không bắt đầu bằng `/` → không có `vbaProject.bin`, `xl/externalLinks/` → chỉ giải nén `[Content_Types].xml`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/sharedStrings.xml`, `xl/worksheets/sheetN.xml`; đẩy vào `fflate.Unzip` từng khúc 4 KB, tổng byte giải nén > 20 MB thì `terminate()` → UTF-8 `fatal` → `saxes` gặp `doctype` thì dừng → tối đa 10 sheet, 60.000 ô, 1.000 ký tự / ô dữ liệu.
- Phân tích XML theo khúc 256 KB, nhả event loop (`setImmediate`) giữa các khúc, kiểm hạn 10 giây giữa các khúc. Hạn tính từ lúc lấy khoá đọc (kể cả thời gian chờ body); body chậm quá hạn → 422 rồi `req.destroy()`. Chỉ sheet có đường dẫn `xl/worksheets/*.xml` mới được đọc; `<row r>` phải tăng ngặt. Mỗi tài khoản 1 lần đọc, toàn hệ thống 2 lần đọc cùng lúc.
- Không bao giờ tính công thức: chỉ đọc `<v>` (kết quả Excel đã lưu).

## Hệ quả
- **Giả định dung lượng kho xem trước:** kho giữ tối đa 50 bản (mỗi tài khoản một bản, bản mới thay bản cũ) và mỗi bản giữ nguyên kế hoạch đã đọc (file F-MAX: 50 sân + 2.000 khung ≈ 10.000 ô; đo RSS khi đọc +6 – 12 MB). Trần bộ nhớ ước tính ≈ 50 × (vài MB) = vài trăm MB nếu 50 quản lý cùng giữ bản lớn nhất trong 30 phút. Chấp nhận cho bản 1 (ít quản lý, xoá sau 30 phút hoặc khi dùng); nếu có nhiều quản lý thì giảm trần hoặc lưu gọn (chỉ lưu `planKey` và dựng lại từ file).
- Advisory high `unzipper` GHSA-2756-j7rr-9464 (2026-12-08) không chạm đường đọc này: xem mục "Xem lại 2026-12-08" của ADR-0019.
- Không thêm lỗ hổng nào vào `npm audit`. 6 moderate của exceljs giữ nguyên lý do chấp nhận (chỉ đường ghi).
- **ADR-0019** cập nhật dòng "Xem lại khi (3)": "Đã xem lại 2026-12-06: không dùng exceljs để đọc, xem ADR-0020". Mục "Hệ quả" của ADR-0019 ("Bước 21 dùng cùng thư viện để đọc file") không còn đúng, sửa cùng lúc.
- Bộ đọc chỉ hiểu phần OOXML ta cần. File lạ (Strict OOXML, tiền tố namespace `x:`, không có thuộc tính `r`) phải có test; gặp kiểu không hiểu thì báo "Không đọc được file", không đoán.
- Bản xem trước lưu trong bộ nhớ tiến trình (như rate limit, khoá xuất Excel). Chạy nhiều tiến trình API thì phải chuyển sang nơi lưu chung (Redis / bảng DB).
- Nâng `fflate` / `saxes` phải chạy lại bộ test file độc (`imports.reader.test.ts`).
