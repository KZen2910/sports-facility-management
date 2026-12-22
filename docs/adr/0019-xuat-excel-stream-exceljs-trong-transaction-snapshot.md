# ADR-0019: Xuất Excel bằng exceljs stream, đọc DB trong transaction snapshot, lỗi giữa chừng thì huỷ kết nối

- **Ngày:** 2026-12-05
- **Trạng thái:** Chấp nhận (2026-12-05, cùng `docs/features/excel-export/design.md`)

## Bối cảnh
Bước 20 cần xuất file `.xlsx` tới 50.000 đơn mỗi lần. Yêu cầu: bộ nhớ API tăng ≤ 100 MB, tải xong 10.000 đơn ≤ 10 giây, số liệu khớp trang tổng quan, không bao giờ gửi file thiếu dòng mà trông như đủ, và lỗi 4xx phải là JSON tiếng Việt. Bước 21 (nhập Excel) sẽ cần đọc xlsx, và các file xuất sau (nếu có) sẽ đi theo cùng cách làm, nên lựa chọn thư viện và cách stream có ảnh hưởng lâu dài.

## Các phương án
1. **Dựng cả file trong bộ nhớ** (SheetJS / `write-excel-file`), xong rồi mới gửi. Ưu: đơn giản; lỗi lúc nào cũng trả được JSON. Nhược: bộ nhớ tăng theo số dòng (khoảng 1 triệu ô), vượt trần 100 MB. SheetJS bản trên npm (0.18.5) còn CVE chưa có bản sửa.
2. **Stream bằng `exceljs` WorkbookWriter, đọc DB theo lô ngoài transaction.** Ưu: bộ nhớ phẳng. Nhược: đơn đặt / huỷ trong lúc xuất làm số đếm, các sheet tổng hợp và danh sách lệch nhau.
3. **Stream bằng `exceljs` 4.4.0, mọi câu đọc trong một transaction REPEATABLE READ (snapshot InnoDB, không khoá dòng).** Đếm và tổng hợp trước byte đầu. Danh sách đọc theo lô con trỏ `(start_at, id)`, chờ `drain`. Lỗi sau byte đầu thì `res.destroy()`. Ưu: bộ nhớ phẳng (đo được 17 MB heap cho 50.000 dòng × 6 cột), số khớp tuyệt đối, 4xx vẫn là JSON. Nhược: giữ 1 kết nối DB tối đa 60 giây; exceljs kéo theo 6 lỗ hổng moderate gián tiếp (glob / minimatch, không khai thác được qua cách dùng chỉ `append` stream).

## Quyết định
Chọn phương án 3. Kèm các ràng buộc sau:
- Ghim `exceljs@4.4.0` + override `uuid@11.1.1`. Chỉ một file (`admin-exports/xlsxWriter.ts`) được import thư viện.
- Mọi chuỗi ghi dạng `inlineStr` (`richText`), không bao giờ là chuỗi thô (`t="str"`) hay công thức, để chống formula injection.
- Mỗi tài khoản chỉ 1 file đang tạo, toàn hệ thống tối đa 2 file, timeout 60 giây, để bảo vệ pool 10 kết nối.
- Web tải bằng `fetch` + `Blob` và kiểm chữ ký kết thúc zip (EOCD) trước khi lưu.
- Khoá 1 file / tài khoản và trần 2 file chỉ nhả khi việc xuất thật sự kết thúc (controller nhả trong `finally`), không nhả ngay khi client ngắt, để trần 2 thực sự giới hạn số transaction đang giữ kết nối. Request đóng trước khi tới khoá thì không lấy khoá (cập nhật sau review 2026-12-05).
- Hạn 60 giây áp cho cả giai đoạn đóng file: `finish(signal)` đua `wb.commit()` với `close` / lỗi của response và tín hiệu huỷ; thua thì phá kết nối. Nhờ vậy client đọc nhỏ giọt phần cuối file không giữ khoá vô hạn.
- `xlsxWriter.ts` dùng trường nội bộ `WorkbookWriter.zip` (archiver) để bắt lỗi và huỷ; có kiểm lúc chạy (`assertArchiver`) để nâng exceljs mà trường này đổi thì hỏng ngay ở test.

### Lỗ hổng gián tiếp được chấp nhận (TL-9, chốt 2026-12-05)
Đo ngày 2026-12-05: thêm `exceljs@4.4.0` + override `uuid@11.1.1` → `npm audit` có thêm **6 moderate**, đều gián tiếp, không có bản sửa tương thích:

| Gói | Đường phụ thuộc | Advisory | Vì sao không khai thác được |
| --- | --- | --- | --- |
| `archiver@5.3.2` | exceljs → archiver | qua `archiver-utils`, `zip-stream` | Chỉ báo lỗi vì phụ thuộc bên dưới |
| `archiver-utils@2.1.0` / `@3.0.4` | archiver, zip-stream → archiver-utils | qua `glob` | Chỉ dùng glob khi nén thư mục (`directory()` / `glob()`); ta chỉ `append` stream |
| `zip-stream@4.1.1` | archiver → zip-stream | qua `archiver-utils` | Như trên |
| `glob@7.2.3` | archiver-utils, rimraf → glob | GHSA-c6wh-w8c3-cv3g (mẫu `ignore` tuyệt đối bị bỏ qua khi đường dẫn có ngoặc nhọn) | Không có đầu vào người dùng nào đi tới glob; không gọi API thư mục |
| `exceljs@4.4.0` | trực tiếp | qua `archiver` | Chỉ báo lỗi vì phụ thuộc bên dưới |
| ~~`rimraf@2.7.1`~~ | exceljs → unzipper → fstream → rimraf | qua `glob` | **Đã gỡ khỏi lockfile** (unzipper 0.12.5 không còn phụ thuộc `fstream`) |
| ~~`unzipper@<=0.12.3`~~ | exceljs → unzipper | GHSA-2756-j7rr-9464 | **Đã vá** bằng override `0.12.5` (xem mục 2026-12-23) |

Đã thử và loại: override `archiver@7.0.1` làm hỏng exceljs (`INPUTSTEAMBUFFERREQUIRED`). `uuid <11.1.1` (GHSA-w5hq-g745-h8pq) đã xử lý bằng override.

**Xem lại khi:** (1) có advisory mức **high / critical** trong các gói trên, hoặc advisory mới chạm `append` / ghi zip; (2) exceljs ra bản mới (5.x hoặc 4.4.x mới hơn) – thử nâng, bỏ override; (3) ~~bước 21 dùng `exceljs` để **đọc** file người dùng tải lên~~ – **Đã xem lại 2026-12-06 → ADR-0020**: bước 21 đọc xlsx bằng `fflate` + `saxes` (không dùng `exceljs` reader, không qua `unzipper`); `exceljs` vẫn chỉ để GHI; (4) mỗi lần Dependabot mở PR cho các gói này. Ghi danh sách này vào mô tả PR bước 20.

## Xem lại 2026-12-08 (advisory high)
`npm audit --omit=dev` ngày 2026-12-08 báo **8 lỗ hổng: 1 low, 5 moderate, 2 high** (so với 6 moderate lúc đo 2026-12-05). Hai mục high mới là advisory công bố sau ADR này, có sẵn trên `main`, không do bước 21:

| Gói | Mức | Advisory | Ghi chú |
| --- | --- | --- | --- |
| `unzipper@<=0.12.3` | **high** | GHSA-2756-j7rr-9464 (Zip Slip: ghi file tuỳ ý do kiểm tra tiền tố đường dẫn anh em bị vượt qua) | Phụ thuộc của exceljs |
| `exceljs@4.4.0` | **high** (do kéo theo `unzipper`) | qua `unzipper` và `archiver` | Gói trực tiếp |
| `glob`, `archiver`, `archiver-utils`, `zip-stream`, `rimraf` | moderate | GHSA-c6wh-w8c3-cv3g, như bảng TL-9 | Không đổi |
| `minimatch` | moderate | GHSA-3924-r96c-gp9w (Proto key bypass trong cache của matcher) | Chỉ kéo theo qua `glob`, không có đầu vào người dùng |

Con số 1 low + 5 moderate + 2 high thay cho "6 moderate" ở mục TL-9 phía trên (danh sách gói moderate đã thay đổi theo thời điểm đo; các lý do không khai thác được ở bảng TL-9 vẫn đúng).

**Vì sao không khai thác được:** Zip Slip chỉ xảy ra khi **giải nén ra đĩa** một file zip do kẻ tấn công kiểm soát. API không làm việc đó:
- `api/src` chỉ dùng `stream.xlsx.WorkbookWriter` trong `admin-exports/xlsxWriter.ts` để **ghi**. Không có `xlsx.read`, `xlsx.load`, `readFile`, `WorkbookReader`, và không có import `unzipper`.
- File người dùng tải lên được đọc bằng `fflate` + `saxes` trong bộ nhớ (ADR-0020), từ chối entry có `../`, không ghi file ra đĩa.
- Chỉ helper test (`api/test/*`) dùng exceljs để đọc lại file do chính test sinh ra; không chạy ở production và không nhận đầu vào ngoài.
- Test tĩnh `api/src/modules/admin-exports/exports.static.test.ts` (nhóm "exceljs chỉ để ghi") giữ các điều kiện trên: fail nếu có file nào ngoài `xlsxWriter.ts` import `exceljs`, bất kỳ file nào import `unzipper`, hoặc có lời gọi đọc của exceljs.

**Quyết định (chủ dự án chọn, 2026-12-08):** chấp nhận rủi ro, không ép nâng `exceljs` (`npm audit fix --force` kéo về exceljs 1.7.0, hỏng API). Theo dõi Dependabot. **Xem lại khi:** có bản exceljs không phụ thuộc `unzipper` lỗi, hoặc có chỗ nào cần đọc file bằng exceljs (khi đó phải thay bằng cách đọc khác hoặc nâng bản đã vá trước).

## Hệ quả
- Muốn có file xuất mới thì dùng lại `xlsxWriter.ts` + cùng khung controller (đếm trước, stream sau, `destroy` khi lỗi).
- Bước 21 (nhập Excel) **không** dùng `exceljs` để đọc: đã chọn `fflate` + `saxes` để đọc file tải lên (ADR-0020); `exceljs` chỉ dùng để ghi.
- Hàm SQL của admin-dashboard nhận thêm tham số `db` (client thường hoặc client transaction). Sửa công thức doanh thu / lấp đầy là sửa cho cả trang tổng quan lẫn file xuất.
- Chạy nhiều tiến trình API (sau này) thì khoá "1 file / tài khoản" và trần 2 file phải chuyển sang nơi lưu chung (Redis), giống các rate limit hiện đang lưu trong bộ nhớ.
- Nâng `exceljs` (hoặc override `archiver`) phải chạy lại test đọc XML (không `<f>`, không `t="str"`) và test bộ nhớ 50.000 đơn.

## Xem lại 2026-12-23 (override vá lỗ hổng)
- `overrides.exceljs.unzipper = 0.12.5`: lệch dải `^0.10.11` mà exceljs khai báo, chấp nhận vì ta chỉ GHI xlsx, không gọi bộ đọc zip của unzipper. Vá GHSA-2756-j7rr-9464 và kéo theo việc gỡ chuỗi `fstream` / `rimraf@2.7.1`.
- `overrides.prisma.mysql2 = 3.25.0`: vá `mysql2` đi kèm prisma.
- Test tĩnh `exports.static.test.ts` (TC-C14) kiểm lockfile: mọi `unzipper` >= 0.12.5 và `mysql2` >= 3.25.0.
- **Gỡ override khi** exceljs tự nâng `unzipper` lên >= 0.12.5 và prisma tự nâng `mysql2` lên >= 3.25.0.
