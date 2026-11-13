# Yêu cầu: Đơn của tôi, huỷ đơn, hồ sơ

- **Slug:** `my-account` · **Trạng thái:** Đã duyệt (2026-11-13; Q1–Q19 chốt theo đề xuất; TL-4 tab Đã huỷ sắp theo startAt; Q-QA-01..07 chốt 2026-11-13 – xem "Quyết định sau test case" cuối file) · **Màn hình:** `/account/bookings`, `/account` (mục 3 `docs/plan.md`, bước 6 trong `docs/roadmap.md`; không thuộc 5 màn hình chính → không vẽ Figma)
- **Liên quan:** đơn do chức năng `booking` tạo (trạng thái `CONFIRMED`, giá `Decimal`, giới hạn 10 đơn sắp tới chưa huỷ – booking BR-14, ADR-0007; nút "Xem đơn của tôi" trỏ `/account/bookings` – booking BR-11); đơn `CANCELLED` không tính trùng (booking BR-05, CLAUDE.md); quy tắc họ tên, số điện thoại, mật khẩu và bảng quyền khu vực (chức năng `auth` BR-01, BR-03, BR-04, BR-15); phiên JWT trong cookie httpOnly, `requireAuth` đọc user từ DB mỗi request (ADR-0002). Đặt định kỳ (bước 7), check-in (bước 8), Quản lý huỷ thay khách (bước 9), email (bước 12) làm ở bước sau.

## 1. User story và tiêu chí chấp nhận

Ví dụ dùng chung: bây giờ là **18:00 Thứ Sáu 13/11/2026** (giờ VN).

### US-01: Xem đơn của tôi
**Là** Khách hàng, **tôi muốn** xem các đơn sắp tới và đã qua của mình **để** nhớ lịch chơi và biết đơn nào còn huỷ được.

- **AC-01.1** Given khách có đơn Sân 1 – Cụm ABC, Thứ Bảy 14/11/2026 `18:00 – 19:00`, 300.000 ₫, "Đã xác nhận" When mở `/account/bookings` Then thấy `h1` "Đơn của tôi", tab "Sắp tới" mở sẵn; mỗi đơn hiện mã đơn, tên cụm sân (link `/venues/[slug]`), sân con, môn, "Thứ Bảy 14/11/2026", `18:00 – 19:00`, tổng `300.000 ₫`, trạng thái tiếng Việt (BR-04), hạn huỷ "Huỷ được trước 18:00 Thứ Sáu 13/11/2026" và nút "Huỷ đơn" khi còn huỷ được (BR-06).
- **AC-01.2** Tab "Sắp tới" sắp xếp theo giờ bắt đầu tăng dần; tab "Đã qua" và "Đã huỷ" (Q3) sắp xếp giảm dần; mỗi tab phân trang 10 đơn / trang (BR-03). Tab đang xem và số trang nằm trên URL (`?tab=past&page=2`), tải lại giữ nguyên. `tab` sai → về "Sắp tới", trang 1, bỏ luôn `page` dù `page` hợp lệ (`?tab=abc&page=2` → "Sắp tới" trang 1, Q-QA-03); `tab` đúng nhưng `page` sai → trang 1 của tab đó.
- **AC-01.3** (rỗng) Chưa có đơn sắp tới → "Bạn chưa có đơn sắp tới" kèm nút "Tìm sân" về `/venues`; tab khác rỗng → câu tương ứng ("Chưa có đơn đã qua", "Chưa có đơn đã huỷ").
- **AC-01.4** (tải / lỗi) Đang tải → skeleton danh sách; lỗi → "Không tải được danh sách đơn" kèm nút "Thử lại".
- **AC-01.5** (chưa đăng nhập / không có quyền) Chưa đăng nhập → `/login`, đăng nhập xong quay lại `/account/bookings` (auth BR-12). Nhân viên / Quản lý mở trang → trang "Không có quyền"; gọi thẳng API danh sách đơn của tôi → 403 (BR-01).

### US-02: Chỉ thấy và thao tác đơn của chính mình
**Là** Khách hàng, **tôi muốn** chắc chắn người khác không xem hay huỷ được đơn của tôi **để** lịch chơi của tôi an toàn.

- **AC-02.1** Given khách A và khách B đều có đơn When A mở `/account/bookings` Then chỉ thấy đơn của A; danh sách luôn lọc theo người đang đăng nhập, không nhận `userId` từ dữ liệu gửi lên (BR-02).
- **AC-02.2** (đơn người khác) Given đơn #45 của B When A gọi thẳng API xem chi tiết hoặc huỷ đơn #45 Then bị từ chối với cùng phản hồi như đơn không tồn tại (đề xuất 404 `NOT_FOUND`, Q8), đơn #45 không đổi.
- **AC-02.3** (dữ liệu sai) Mã đơn không phải số nguyên dương (`abc`, `0`, `-1`, `1.5`) → 400; mã không tồn tại → 404 `NOT_FOUND`.

### US-03: Huỷ đơn trước giờ chơi 24 giờ
**Là** Khách hàng, **tôi muốn** tự huỷ đơn khi không đi được **để** trả sân cho người khác và không bị tính vào giới hạn đơn.

- **AC-03.1** Given đơn Thứ Bảy 14/11/2026 `18:00 – 19:00` "Đã xác nhận", bây giờ `17:00` Thứ Sáu 13/11/2026 (còn 25 giờ) When bấm "Huỷ đơn" Then hiện hộp xác nhận tiêu đề "Huỷ đơn #123?", nội dung "Sân 1, Cụm ABC, 18:00 – 19:00 Thứ Bảy 14/11/2026" (Q-QA-04), với nút "Huỷ đơn" và "Giữ lại"; bấm "Huỷ đơn" → đơn chuyển "Đã huỷ", báo "Đã huỷ đơn #123", đơn rời tab "Sắp tới" sang tab "Đã huỷ" (BR-06, BR-07).
- **AC-03.2** Given vừa huỷ đơn trên When khách bất kỳ mở lưới giờ của Sân 1 ngày 14/11/2026 Then ô `18:00`, `18:30` hiện "Trống" và đặt được (đơn huỷ không tính trùng); khách vừa huỷ được đặt thêm 1 đơn nếu trước đó đã chạm giới hạn 10 đơn (BR-08).
- **AC-03.3** (biên 24 giờ, so tới mili giây) Bây giờ `17:59:59.999` hoặc đúng `18:00:00.000` Thứ Sáu 13/11/2026 (còn đúng 24 giờ) → huỷ được (Q1, Q-QA-01); `18:00:00.001` hoặc `18:00:01` → không huỷ được (422 như AC-03.4).
- **AC-03.8** (cụm / sân đã ngừng hoạt động) Given đơn hợp lệ BR-06 ở cụm hoặc sân con đã bị Quản lý cho ngừng hoạt động When khách huỷ Then huỷ thành công như đơn thường (Q-QA-06).
- **AC-03.4** (quá hạn huỷ) Đơn còn dưới 24 giờ → không có nút "Huỷ đơn", thay bằng ghi chú "Đã quá hạn huỷ online (trước giờ chơi 24 giờ)"; gọi thẳng API → 422 (mã do Tech Lead đặt, ví dụ `CANCEL_DEADLINE_PASSED`) "Chỉ huỷ được trước giờ chơi 24 giờ", đơn không đổi.
- **AC-03.5** (hết hạn khi đang mở trang) Trang mở lúc còn 24 giờ 1 phút, khách bấm "Huỷ đơn" sau 2 phút → máy chủ từ chối như AC-03.4 (máy chủ dùng giờ của máy chủ lúc nhận yêu cầu, không tin giờ trình duyệt); danh sách tự tải lại, nút "Huỷ đơn" biến mất.
- **AC-03.6** (không huỷ được do trạng thái) Đơn "Đã huỷ" (kể cả vừa huỷ ở tab khác) → 409 (ví dụ `BOOKING_ALREADY_CANCELLED`) "Đơn này đã được huỷ trước đó", danh sách tải lại; đơn "Đã check-in" hoặc đã qua → 422 (ví dụ `BOOKING_NOT_CANCELLABLE`) "Đơn này không thể huỷ". Hai yêu cầu huỷ cùng đơn gửi song song → đúng 1 thành công (BR-09).
- **AC-03.7** (bấm 2 lần / lỗi mạng) Trong lúc gửi, nút trong hộp xác nhận bị khoá và hiện "Đang huỷ…"; lỗi mạng / 500 → "Không huỷ được đơn, vui lòng thử lại", đơn giữ nguyên trạng thái trên giao diện.

### US-04: Sửa họ tên và số điện thoại
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** sửa họ tên và số điện thoại **để** sân liên hệ đúng người.

- **AC-04.1** Given đã đăng nhập (mọi vai trò, auth BR-15) When mở `/account` Then thấy `h1` "Hồ sơ", form "Thông tin cá nhân" điền sẵn họ tên, số điện thoại; email và vai trò chỉ hiển thị, không sửa được (BR-10). Khách hàng thấy thêm link "Đơn của tôi".
- **AC-04.2** When đổi họ tên "Nguyễn Văn An" → "Nguyễn Văn Bình", số điện thoại `+84 912 345 678` và bấm "Lưu" Then lưu `Nguyễn Văn Bình`, `0912345678`, báo "Đã cập nhật thông tin"; thanh điều hướng hiện tên mới ngay, không cần tải lại.
- **AC-04.3** Xoá trắng số điện thoại và lưu → tài khoản không còn số điện thoại (số điện thoại không bắt buộc, auth BR-04).
- **AC-04.4** (dữ liệu sai) Họ tên trống / 1 ký tự / quá 100 ký tự, số điện thoại sai (`091234567`, `abc`) → báo lỗi dưới ô theo câu của auth ("Vui lòng nhập họ tên", "Họ tên cần từ 2 đến 100 ký tự", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"), không gửi đi; gọi thẳng API → 400 cùng câu. Gửi kèm `email`, `role`, `passwordHash`, `id` → bị bỏ qua, không đổi (BR-10).
- **AC-04.5** (không đổi gì) Nút "Lưu" khoá khi form chưa thay đổi; đang gửi → khoá và hiện "Đang lưu…". Đang tải → skeleton form; lỗi tải → "Không tải được hồ sơ" kèm "Thử lại".

### US-05: Đổi mật khẩu
**Là** Khách hàng, Nhân viên hoặc Quản lý, **tôi muốn** đổi mật khẩu **để** giữ tài khoản an toàn.

- **AC-05.1** Given ở `/account`, form "Đổi mật khẩu" When nhập đúng mật khẩu hiện tại, mật khẩu mới `Matkhau2026` và nhập lại khớp, bấm "Đổi mật khẩu" Then lưu mật khẩu mới (bcrypt), báo "Đã đổi mật khẩu", xoá trắng 3 ô; phiên đang dùng vẫn đăng nhập; các phiên khác (trình duyệt / máy khác) bị đăng xuất ở yêu cầu kế tiếp (BR-12, Q12). Đăng nhập bằng mật khẩu cũ → "Email hoặc mật khẩu không đúng".
- **AC-05.2** (sai mật khẩu hiện tại) → 422 (ví dụ `INVALID_CURRENT_PASSWORD`) "Mật khẩu hiện tại không đúng" dưới ô mật khẩu hiện tại; mật khẩu không đổi; ô mật khẩu hiện tại được xoá trắng.
- **AC-05.3** (mật khẩu mới sai quy tắc) Mật khẩu mới không đủ quy tắc auth BR-03 → "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số"; nhập lại không khớp → "Mật khẩu nhập lại không khớp"; mật khẩu mới trùng mật khẩu hiện tại → "Mật khẩu mới phải khác mật khẩu hiện tại" (Q11); bỏ trống → "Vui lòng nhập …". Không gửi đi; gọi thẳng API → 400 cùng câu.
- **AC-05.4** (thử quá nhiều lần) Sai mật khẩu hiện tại 5 lần trong 15 phút (cùng tài khoản) → lần tiếp theo bị từ chối kể cả khi đúng, báo "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút" (BR-13, Q13).
- **AC-05.5** (phiên hết hạn) Phiên hết hạn khi bấm "Lưu" / "Đổi mật khẩu" → chuyển `/login`, đăng nhập xong quay lại `/account`.
- **AC-05.6** (2 lần đổi mật khẩu song song, Q-QA-02) Given cùng một phiên, 2 tab gửi đổi mật khẩu gần như cùng lúc (cùng mật khẩu hiện tại, mật khẩu mới khác nhau) Then đúng 1 yêu cầu thành công (204, mật khẩu mới của yêu cầu này được lưu, cookie mới cấp cho nó dùng được); yêu cầu còn lại → **409 `PASSWORD_CHANGE_CONFLICT`** "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang", **không xoá cookie**, nên người dùng vẫn đăng nhập bằng phiên thắng (BR-12).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** `/account/bookings` và API đơn của tôi (danh sách, chi tiết, huỷ): `requireAuth` + `requireRole(CUSTOMER)`; chưa đăng nhập → 401, sai vai trò → 403. `/account` và API hồ sơ / đổi mật khẩu: mọi vai trò đã đăng nhập (auth BR-15, Q14). Cả hai trang riêng tư: `robots: { index: false }`. |
| BR-02 | **Chỉ đơn của mình:** mọi truy vấn và lệnh huỷ lọc theo `userId` lấy từ phiên, kiểm tra trong service (CLAUDE.md). Đơn của người khác trả như không tồn tại (đề xuất 404 `NOT_FOUND`, Q8). Không nhận `userId`, `status`, giá từ dữ liệu gửi lên. |
| BR-03 | **Phân loại và sắp xếp** (giờ máy chủ, Q3, Q4): **Sắp tới** = đơn chưa huỷ có giờ kết thúc > bây giờ (gồm đơn đang diễn ra), tăng dần theo giờ bắt đầu; **Đã qua** = đơn chưa huỷ có giờ kết thúc ≤ bây giờ, giảm dần; **Đã huỷ** = đơn `CANCELLED`, giảm dần theo giờ bắt đầu. Phân trang ở API và giao diện, **10 đơn / trang**, hiện tổng số đơn của tab. **Bất biến:** mọi đơn dài **≤ 240 phút** (truy vấn tab "Sắp tới" dựa vào điều này); mọi nơi tạo đơn – đặt định kỳ (bước 7), Quản lý (bước 9), seed – phải qua cùng quy tắc thời lượng của `booking` (Q-QA-05). |
| BR-04 | **Trạng thái tiếng Việt** (Q17): `PENDING` "Chờ xác nhận", `CONFIRMED` "Đã xác nhận", `CHECKED_IN` "Đã nhận sân", `CANCELLED` "Đã huỷ". Màu nhãn khác nhau, kèm chữ (không chỉ dựa vào màu). |
| BR-05 | **Hiển thị:** ngày kèm thứ viết đầy đủ + `dd/MM/yyyy` ("Thứ Bảy 14/11/2026"), giờ 24h, giờ VN; đơn kết thúc nửa đêm hiện "23:00 – 24:00" (booking Q-QA-01, Q-QA-02); tiền `300.000 ₫`; dùng hàm chung trong `web/src/lib/format.ts`. Chi tiết đơn xem ngay trên thẻ đơn, không có trang riêng (Q6). |
| BR-06 | **Điều kiện huỷ (khách):** đơn của chính mình, trạng thái `PENDING` hoặc `CONFIRMED`, và `bây giờ ≤ startAt − 24 giờ`, so tới mili giây (đúng 24:00:00.000 vẫn huỷ được, thừa 1 ms thì không – Q1, Q-QA-01). Cụm / sân con đã ngừng hoạt động không ảnh hưởng điều kiện huỷ (Q-QA-06). Hạn huỷ = `startAt − 24 giờ`, hiện trên thẻ đơn. Máy chủ kiểm tra bằng giờ máy chủ lúc nhận yêu cầu; nút "Huỷ đơn" trên giao diện chỉ là gợi ý. |
| BR-07 | **Kết quả huỷ:** đơn chuyển `CANCELLED` (không xoá dòng); không hoàn tiền vì bản 1 trả tiền tại sân (Q7); không bắt buộc lý do huỷ (Q2). Lưu thời điểm huỷ và người huỷ nếu Tech Lead thêm cột (Q5). Thứ tự kiểm tra: (1) mã đơn hợp lệ (400); (2) đơn tồn tại và của mình (404); (3) đã huỷ (409 `BOOKING_ALREADY_CANCELLED`); (4) `CHECKED_IN` hoặc đã bắt đầu (422 `BOOKING_NOT_CANCELLABLE`); (5) còn dưới 24 giờ (422 `CANCEL_DEADLINE_PASSED`). Tên mã do Tech Lead chốt. |
| BR-08 | **Sau khi huỷ:** khung giờ trống lại ngay trên lưới (đơn `CANCELLED` không tính trùng); giới hạn 10 đơn sắp tới (booking BR-14) giảm ngay (Q9). Lưới công khai dùng ISR có thể chậm cập nhật tới hết thời gian `revalidate` (ADR-0006) – chấp nhận. |
| BR-09 | **Huỷ đồng thời:** đổi trạng thái bằng một lệnh có điều kiện (hoặc khoá dòng đơn) để hai yêu cầu huỷ cùng đơn (2 tab, hoặc khách và Quản lý ở bước 9), hay huỷ cùng lúc check-in (bước 8), chỉ một yêu cầu thành công; yêu cầu còn lại nhận lỗi theo trạng thái mới (Q10). |
| BR-10 | **Sửa hồ sơ:** chỉ nhận `name` (auth BR-01: 2–100 ký tự sau trim) và `phone` (auth BR-04: tuỳ chọn, chuẩn hoá `+84` → `0`, 10 chữ số bắt đầu `0`; rỗng / `null` → xoá số) qua `validate(schema)`, dùng lại quy tắc trong `auth.schema.ts`. Email, vai trò không đổi được ở bản 1 (Q15). Số điện thoại được trùng giữa các tài khoản (Q16). |
| BR-11 | **Đổi mật khẩu:** nhận mật khẩu hiện tại, mật khẩu mới, nhập lại; mật khẩu mới theo auth BR-03 (8–64 ký tự, có chữ Latin và số), nhập lại phải khớp, phải khác mật khẩu hiện tại (Q11). Sai mật khẩu hiện tại → 422 `INVALID_CURRENT_PASSWORD`. Lưu bcrypt; không log, không trả về mật khẩu / chuỗi băm (auth BR-05). |
| BR-12 | **Phiên sau khi đổi mật khẩu** (Q12): phiên hiện tại giữ đăng nhập (cấp lại cookie 7 ngày); mọi phiên cũ khác bị từ chối 401 ở yêu cầu kế tiếp (gợi ý: lưu thời điểm đổi mật khẩu trên `users`, `requireAuth` so với thời điểm cấp token – Tech Lead thiết kế). Hai lần đổi mật khẩu song song cùng phiên: chỉ 1 thành công; yêu cầu thua (cập nhật có điều kiện không đổi dòng nào) → 409 `PASSWORD_CHANGE_CONFLICT`, **không** xoá cookie để phiên thắng vẫn đăng nhập (Q-QA-02). |
| BR-13 | **Giới hạn thử:** đổi mật khẩu tối đa **5 lần sai mật khẩu hiện tại / 15 phút / tài khoản** (Q13); vượt → 429 "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút". Huỷ đơn và sửa hồ sơ dùng giới hạn chung 300 yêu cầu / 15 phút / IP. Môi trường test được nới như auth BR-10. |
| BR-14 | **Giao diện:** ưu tiên 375px (danh sách đơn dạng thẻ, tab cuộn ngang được); đủ 4 trạng thái; hộp xác nhận huỷ dùng được bằng bàn phím (focus vào hộp, `Esc` = "Giữ lại"); input có `label`; lỗi tiếng Việt theo `error.code` (bảng dưới), không hiện mã HTTP. |

Thông báo theo mã lỗi (BR-14):

| Mã | Thông báo |
| --- | --- |
| `CANCEL_DEADLINE_PASSED` | Chỉ huỷ được trước giờ chơi 24 giờ |
| `BOOKING_ALREADY_CANCELLED` | Đơn này đã được huỷ trước đó |
| `BOOKING_NOT_CANCELLABLE` | Đơn này không thể huỷ |
| `NOT_FOUND` | Không tìm thấy đơn |
| `INVALID_CURRENT_PASSWORD` | Mật khẩu hiện tại không đúng |
| `PASSWORD_CHANGE_CONFLICT` | Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang |
| `TOO_MANY_REQUESTS` | Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút (đổi mật khẩu); nơi khác: Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút |
| 400 `BAD_REQUEST` | Câu lỗi theo từng ô (auth BR-01, BR-03, BR-04) |
| 401 `SESSION_EXPIRED` | Chuyển `/login` rồi quay lại trang đang mở |
| 403 `FORBIDDEN` | Chỉ tài khoản khách hàng có đơn đặt sân |
| lỗi mạng / 500 | Không huỷ được đơn / Không lưu được, vui lòng thử lại |

**Ngoài phạm vi:** đổi email, quên mật khẩu, xoá tài khoản, ảnh đại diện; đổi giờ / đổi sân của đơn; huỷ cả chuỗi định kỳ (bước 7); Quản lý huỷ thay khách (bước 9); email báo huỷ / đổi mật khẩu (bước 12); hoàn tiền, phí huỷ, thanh toán (bản 2); đánh giá sau khi chơi (bản 2); xuất lịch sử đơn ra file.

## 3. Sơ đồ luồng

Luồng chính: khách huỷ đơn từ `/account/bookings`.

```mermaid
flowchart TD
    A[Mở /account/bookings] --> B{Đã đăng nhập?}
    B -- Chưa --> B1[Chuyển /login, đăng nhập xong quay lại] --> A
    B -- Rồi --> C{Vai trò Khách hàng?}
    C -- Không --> C1[Trang Không có quyền]
    C -- Có --> D[Tải đơn của chính mình theo tab, 10 đơn / trang]
    D -- Lỗi --> D1[Không tải được danh sách đơn + Thử lại] --> D
    D -- Rỗng --> D2[Chưa có đơn + Tìm sân]
    D -- Có đơn --> E{Còn ≥ 24 giờ và đơn PENDING / CONFIRMED?}
    E -- Không --> E1[Không có nút huỷ, ghi chú quá hạn huỷ]
    E -- Có --> F[Bấm Huỷ đơn → hộp xác nhận]
    F -- Giữ lại --> D
    F -- Huỷ đơn --> G{Máy chủ: đơn tồn tại và của mình?}
    G -- Không --> G1[404 Không tìm thấy đơn]
    G -- Có --> H{Đơn đã huỷ?}
    H -- Rồi --> H1[409 Đơn này đã được huỷ trước đó, tải lại]
    H -- Chưa --> I{Đã check-in hoặc đã bắt đầu?}
    I -- Có --> I1[422 Đơn này không thể huỷ, tải lại]
    I -- Không --> J{startAt − bây giờ ≥ 24 giờ?}
    J -- Không --> J1[422 Chỉ huỷ được trước giờ chơi 24 giờ, tải lại]
    J -- Có --> K[Đổi trạng thái có điều kiện → CANCELLED]
    K -- Yêu cầu khác đã đổi trước --> H1
    K -- Thành công --> L[Báo Đã huỷ đơn, đơn sang tab Đã huỷ, khung giờ trống lại]
```

## 4. Câu hỏi mở

Mỗi câu kèm đề xuất mặc định; nếu chủ dự án không trả lời, Tech Lead dùng đề xuất.

- [x] **Q1 – Biên 24 giờ?** Chốt: huỷ được khi `bây giờ ≤ startAt − 24 giờ` (đúng 24:00:00.000 vẫn huỷ được), tính bằng giờ máy chủ, **so tới mili giây** (sửa theo Q-QA-01: `18:00:00.000` huỷ được, `18:00:00.001` không).
- [ ] **Q2 – Lý do huỷ có bắt buộc?** Schema chưa có cột. Đề xuất: **không thu lý do** ở bản 1.
- [ ] **Q3 – Đơn đã huỷ có hiện không?** Đề xuất: **có**, ở tab riêng "Đã huỷ" (3 tab: Sắp tới / Đã qua / Đã huỷ). Phương án khác: trộn vào "Đã qua" với nhãn "Đã huỷ".
- [ ] **Q4 – Đơn đang diễn ra (đã bắt đầu, chưa kết thúc) nằm tab nào?** Đề xuất: **"Sắp tới"** tới khi hết giờ kết thúc (khách đang ở sân vẫn thấy ngay đầu danh sách).
- [ ] **Q5 – Lưu thời điểm huỷ và người huỷ?** Đề xuất: Tech Lead thêm `cancelledAt` và `cancelledBy` (khách / Quản lý) vào `bookings` – dùng lại ở bước 9 và để sắp xếp tab "Đã huỷ" theo lúc huỷ. Nếu không thêm: tab "Đã huỷ" sắp theo giờ bắt đầu.
- [ ] **Q6 – Chi tiết đơn: trang riêng hay trên thẻ?** Đề xuất: **hiện đủ trên thẻ đơn** (không có `/account/bookings/[id]`, không có trong `plan.md`). API chi tiết theo mã vẫn có nếu Tech Lead cần cho làm mới sau khi huỷ.
- [ ] **Q7 – Hoàn tiền?** Đề xuất: **không** – bản 1 trả tiền tại sân; ghi một dòng "Thanh toán tại sân" trên thẻ đơn.
- [ ] **Q8 – Đơn của người khác trả 403 hay 404?** Đề xuất: **404 `NOT_FOUND`** để không lộ mã đơn nào tồn tại.
- [ ] **Q9 – Huỷ xong trả lại hạn mức 10 đơn ngay?** Đề xuất: **có** (đơn `CANCELLED` không đếm vào giới hạn booking BR-14); không phạt khách huỷ nhiều lần ở bản 1.
- [ ] **Q10 – Huỷ song song với check-in (bước 8) / Quản lý huỷ (bước 9)?** Thực tế khó xảy ra với check-in vì khách chỉ huỷ khi còn ≥ 24 giờ. Đề xuất: lệnh đổi trạng thái có điều kiện (chỉ đổi khi còn `PENDING` / `CONFIRMED`), yêu cầu thua nhận lỗi theo trạng thái mới; QA có test 2 yêu cầu huỷ song song.
- [ ] **Q11 – Mật khẩu mới phải khác mật khẩu hiện tại?** Đề xuất: **có**, báo "Mật khẩu mới phải khác mật khẩu hiện tại".
- [ ] **Q12 – Đổi mật khẩu có đăng xuất phiên khác?** JWT không có phiên phía máy chủ nên cần thêm cột. Đề xuất: **có** – thêm thời điểm đổi mật khẩu (hoặc `tokenVersion`) trên `users`, `requireAuth` (đã đọc user mỗi request) từ chối token cấp trước thời điểm đó; phiên hiện tại được cấp lại cookie. Phương án đơn giản: không đăng xuất phiên khác (ghi rõ là hạn chế).
- [ ] **Q13 – Rate limit đổi mật khẩu?** Đề xuất: **5 lần sai / 15 phút / tài khoản** (đếm theo tài khoản vì đã đăng nhập; CLAUDE.md gợi ý 5 / 15 phút cho route nhạy cảm).
- [ ] **Q14 – Nhân viên / Quản lý dùng `/account`?** Đề xuất: **có** (auth BR-15 đã cho mọi vai trò), sửa họ tên, số điện thoại, đổi mật khẩu; không thấy link "Đơn của tôi". Cần thêm link "Hồ sơ" trong menu `/staff`, `/admin`.
- [ ] **Q15 – Cho đổi email?** Đề xuất: **không** ở bản 1 (cần xác minh email mới – làm cùng email ở bước 12 hoặc bản 2).
- [ ] **Q16 – Số điện thoại trùng giữa các tài khoản?** Schema không có ràng buộc duy nhất. Đề xuất: **cho phép trùng** (người nhà dùng chung số).
- [ ] **Q17 – Nhãn trạng thái?** Đề xuất như BR-04; `CHECKED_IN` = "Đã nhận sân". Đơn đã qua mà vẫn `CONFIRMED` (khách không tới, chưa check-in) giữ nhãn "Đã xác nhận" – không có trạng thái "Vắng mặt" ở bản 1.
- [ ] **Q18 – Đơn định kỳ hiển thị thế nào?** Bước 7 chưa làm nên chưa có đơn định kỳ. Đề xuất: bước 6 hiển thị mỗi buổi như đơn thường, áp cùng quy tắc huỷ 24 giờ cho từng buổi; nhãn "Định kỳ" và huỷ cả chuỗi để bước 7.
- [ ] **Q19 – Quá hạn huỷ online thì khách làm gì?** Cụm sân chưa có số điện thoại trong schema. Đề xuất: chỉ ghi "Đã quá hạn huỷ online (trước giờ chơi 24 giờ)", không hiện số liên hệ ở bản 1.

### Quyết định sau test case (chủ dự án chốt 2026-11-13)

Câu hỏi Q-QA-01..07 cuối `test-cases.md`; chốt theo đề xuất của QA, riêng Q-QA-02 chọn phương án chặt.

| Mã | Quyết định | Sửa ở |
| --- | --- | --- |
| Q-QA-01 | Biên 24 giờ so tới mili giây: `18:00:00.000` huỷ được, `18:00:00.001` không | Q1, AC-03.3, BR-06 |
| Q-QA-02 | **Phương án chặt:** 2 lần đổi mật khẩu song song → yêu cầu thua trả 409 `PASSWORD_CHANGE_CONFLICT` "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang", không xoá cookie; phiên thắng vẫn đăng nhập | AC-05.6, BR-12, bảng mã lỗi |
| Q-QA-03 | `tab` sai trên URL → bỏ luôn `page` (Sắp tới, trang 1) | AC-01.2 |
| Q-QA-04 | Hộp xác nhận: tiêu đề "Huỷ đơn #123?", sân và giờ ở dòng nội dung | AC-03.1 |
| Q-QA-05 | Bất biến mọi đơn ≤ 240 phút; bước 7 (định kỳ), bước 9 (Quản lý) và seed phải theo cùng quy tắc thời lượng | BR-03 |
| Q-QA-06 | Cho huỷ đơn ở cụm / sân con đã ngừng hoạt động | AC-03.8, BR-06 |
| Q-QA-07 | Seed tạo đơn "trong 24 giờ tới" tính theo giờ chạy seed; Postman lấy id đơn từ request danh sách; README ghi chạy lại `npm run db:seed` trước khi nghiệm thu | (dữ liệu mẫu, không đổi AC) |
