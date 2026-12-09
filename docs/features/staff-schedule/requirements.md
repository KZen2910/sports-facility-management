# Yêu cầu: Lịch sân hôm nay và check-in (nhân viên)

- **Slug:** `staff-schedule` · **Trạng thái:** Đã duyệt (2026-11-19; Q1–Q16 chốt theo đề xuất; TL-1, TL-2, TL-7 đã sửa; Q-QA-01..07 chốt 2026-11-19, xem mục 5) · **Màn hình:** `/staff` (mục 3 `docs/plan.md`, bước 8 `docs/roadmap.md`). Không thuộc 5 màn hình chính → không vẽ Figma.
- **Liên quan:** bảng quyền khu vực (auth BR-15: Nhân viên và Quản lý vào được `/staff`; auth BR-11: Nhân viên đăng nhập xong về `/staff`); bảng `staff_venues` (Nhân viên ↔ cụm sân; seed gán `staff@demo.local` vào 3 cụm Ánh Dương, Sao Mai, Đêm Xanh – TL-4; màn hình gán làm ở bước 10); trạng thái đơn và nhãn tiếng Việt (my-account BR-04: `CONFIRMED` "Đã xác nhận", `CHECKED_IN` "Đã nhận sân"); khách không huỷ được đơn `CHECKED_IN` (my-account BR-07); đổi trạng thái đơn bằng `UPDATE` có điều kiện (ADR-0009); nhãn "Định kỳ", buổi k/n (recurring-booking); lưới ô 30 phút theo giờ mở cửa, `24:00` (venue-browse BR-09, ADR-0004); cụm / sân ngừng hoạt động (ADR-0003). Quản lý huỷ thay khách, lịch tổng làm ở bước 9; Kanban `/staff/tasks` ở bước 11.

## 1. User story và tiêu chí chấp nhận

Ví dụ dùng chung: hôm nay Thứ Năm `19/11/2026` (giờ VN). `staff@demo.local` được gán 3 cụm theo seed (TL-4): "Sân thể thao Ánh Dương", "CLB Pickleball Sao Mai" (mở `06:00 – 23:00`) và "Đêm Xanh"; không được gán "Nhà thi đấu Bình Minh". Sân 1 của Sao Mai có đơn #101 `18:00 – 19:30` của "Nguyễn Văn An", `0901 234 567`, `CONFIRMED`, `270.000 ₫`.

### US-01: Xem lịch sân hôm nay của cụm được gán
**Là** Nhân viên, **tôi muốn** xem lưới sân × giờ của hôm nay tại cụm mình làm **để** biết sân nào có khách, lúc nào.

- **AC-01.1** Given Nhân viên đăng nhập, được gán Sao Mai When mở `/staff` Then thấy tiêu đề "Lịch sân hôm nay – Thứ Năm, 19/11/2026", tên cụm, lưới với mỗi sân con một cột (hoặc hàng) và ô 30 phút từ `06:00` tới ô cuối `22:30` (BR-03); ô thuộc đơn #101 gộp thành một khối `18:00 – 19:30` ghi "Nguyễn Văn An" và nhãn "Đã xác nhận"; ô không có đơn để trống; dòng giờ hiện tại được đánh dấu. Giờ hiện tại nằm ngoài lưới (trước ô đầu / sau ô cuối) → không vẽ vạch; tải lần đầu cuộn tới ô đầu hoặc ô cuối (BR-03, Q-QA-03).
- **AC-01.2** Given hôm nay có 12 đơn chưa huỷ ở Sao Mai, 5 đơn đã check-in When mở `/staff` Then đầu trang hiện tóm tắt "12 đơn · Đã nhận sân 5/12" (BR-11). Đơn `CANCELLED` không hiện trên lưới và không tính. Hôm nay 0 đơn → không hiện phần "x đơn · Đã nhận sân x/y", chỉ hiện "Hôm nay chưa có đơn nào ở cụm này" (vẫn có "Cập nhật lúc …" và nút "Làm mới") (Q-QA-02).
- **AC-01.3** Given đơn #102 là buổi 3/8 của chuỗi định kỳ When xem lưới Then khối đơn có thêm nhãn "Định kỳ 3/8".
- **AC-01.4** Given đang ở `/staff` When qua 60 giây, hoặc bấm nút "Làm mới" Then lưới tải lại dữ liệu mới (đơn vừa đặt, vừa huỷ, vừa được nhân viên khác check-in) (BR-12). Trang để mở qua nửa đêm: lần làm mới trả ngày mới → tiêu đề và lưới đổi sang ngày mới, bảng chi tiết / hộp xác nhận đang mở bị đóng, lưới cuộn về giờ hiện tại; nếu vẫn kịp gửi check-in đơn hôm qua → "Đơn đã kết thúc, không thể check-in" (`CHECK_IN_TOO_LATE`) (Q-QA-04).
- **AC-01.5** (4 trạng thái) Đang tải → skeleton lưới; lỗi mạng / máy chủ → "Không tải được lịch sân" + nút "Thử lại"; cụm hôm nay chưa có đơn → lưới trống kèm dòng "Hôm nay chưa có đơn nào ở cụm này"; cụm không có sân con nào để hiện (mọi sân ngừng, hôm nay không có đơn) → "Cụm sân này chưa có sân con đang hoạt động", không có lưới (TL-8).
- **AC-01.6** (mobile) Given màn hình rộng 375px When xem lưới Then cột giờ dính bên trái, cuộn ngang để xem các sân, chạm vào khối đơn để mở chi tiết; nút check-in cao ≥ 44px (BR-13).
- **AC-01.7** (không có quyền) Given Khách hàng đăng nhập When mở `/staff` Then thấy trang "Không có quyền" (auth BR-15); gọi thẳng API lịch sân → 403. Chưa đăng nhập → chuyển `/login`, đăng nhập xong quay lại `/staff`.

### US-02: Chọn cụm sân khi được gán nhiều cụm
**Là** Nhân viên, **tôi muốn** chuyển giữa các cụm mình được gán **để** xem đúng nơi đang làm, và không thấy cụm khác.

- **AC-02.1** Given Nhân viên gán 3 cụm (Ánh Dương, Sao Mai, Đêm Xanh) When mở `/staff` Then có ô chọn cụm chỉ gồm 3 cụm đó (sắp theo tên A→Z), mặc định cụm đầu tiên; chọn cụm khác → lưới đổi, URL thành `/staff?venue=<slug>` (tải lại trang giữ cụm đã chọn). Gán đúng 1 cụm → không hiện ô chọn, chỉ hiện tên cụm.
- **AC-02.2** (không có quyền) Given Nhân viên không được gán "Nhà thi đấu Bình Minh" When mở `/staff?venue=nha-thi-dau-binh-minh` hoặc gọi thẳng API lịch của cụm đó Then máy chủ từ chối (404 `VENUE_NOT_FOUND`, không tiết lộ cụm có tồn tại hay không – BR-01); giao diện quay về cụm mặc định và báo "Bạn không được phân công ở cụm sân này".
- **AC-02.3** (chưa được gán) Given Nhân viên chưa được gán cụm nào When mở `/staff` Then thấy trạng thái rỗng "Bạn chưa được phân công cụm sân nào. Vui lòng liên hệ Quản lý." và không có lưới.
- **AC-02.4** (Quản lý) Given Quản lý đăng nhập When mở `/staff` Then ô chọn gồm **mọi** cụm (kể cả không có trong `staff_venues`) và check-in được như Nhân viên; đơn Quản lý check-in ghi người check-in là Quản lý, chi tiết hiện "bởi Quản lý Demo" (BR-01, BR-07, Q11, TL-9).
- **AC-02.5** (bị gỡ cụm giữa chừng) Given Nhân viên đang mở `/staff` của Sao Mai, Quản lý vừa gỡ Nhân viên khỏi Sao Mai When lưới tự làm mới hoặc bấm check-in Then máy chủ từ chối như AC-02.2 (kiểm tra `staff_venues` ở mỗi yêu cầu). Ngoại lệ chấp nhận được: lệnh gỡ commit đúng trong khe vài ms giữa bước kiểm quyền và câu ghi thì check-in đó vẫn thành công (BR-06, TL-2).
- **AC-02.6** (cụm ngừng, không có đơn) Given Đêm Xanh được gán nhưng đã ngừng hoạt động và hôm nay không có đơn chưa huỷ When mở `/staff` Then Đêm Xanh không có trong ô chọn (BR-10); mở thẳng `/staff?venue=<slug Đêm Xanh>` hoặc gọi API lịch → 200 với lưới trống, không phải 404 (TL-6). Giao diện: vì cụm không có trong danh sách cụm, mở thẳng `/staff?venue=<slug Đêm Xanh>` quay về cụm mặc định và báo "Bạn không được phân công ở cụm sân này" như AC-02.2 – chấp nhận (cụm ngừng, không đơn thì không có việc để làm; Q-QA-01). *(Dữ liệu test: seed để Đêm Xanh hoạt động, nên người test tự đặt một cụm được gán sang ngừng hoạt động (Prisma Studio / test tạo dữ liệu riêng) và bảo đảm hôm nay không có đơn chưa huỷ ở cụm đó.)*

### US-03: Xem chi tiết đơn để đón khách
**Là** Nhân viên, **tôi muốn** xem thông tin đơn **để** đối chiếu đúng người, đúng sân và thu đúng tiền.

- **AC-03.1** Given lưới AC-01.1 When chạm khối đơn #101 Then mở bảng chi tiết: "Đơn #101", sân "Sân 1", "18:00 – 19:30, 19/11/2026", khách "Nguyễn Văn An", số điện thoại `0901 234 567` (bấm để gọi, link `tel:0901234567`; định dạng theo BR-04), tổng tiền `270.000 ₫`, "Thanh toán tại sân", trạng thái "Đã xác nhận", nhãn định kỳ nếu có; nút "Check-in" theo BR-05. Không hiện email khách (BR-04).
- **AC-03.2** Given khách không có số điện thoại When mở chi tiết Then dòng số điện thoại ghi "Chưa có số điện thoại".
- **AC-03.3** Given đơn đã check-in When mở chi tiết Then thấy "Đã nhận sân lúc 17:52 – bởi Nhân viên Demo" (BR-07), không có nút "Check-in".

### US-04: Check-in khách
**Là** Nhân viên, **tôi muốn** bấm check-in khi khách tới **để** ghi nhận khách đã nhận sân.

- **AC-04.1** Given bây giờ `17:45`, đơn #101 `CONFIRMED` When bấm "Check-in" trong chi tiết đơn Then hỏi xác nhận "Check-in đơn #101 – Nguyễn Văn An, Sân 1, 18:00 – 19:30?" với nút "Check-in" và "Quay lại"; bấm "Check-in" → đơn chuyển `CHECKED_IN`, lưu thời điểm và người check-in, báo "Đã check-in đơn #101", khối đơn đổi nhãn "Đã nhận sân", tóm tắt tăng 1.
- **AC-04.2** Given bây giờ `18:40` (khách tới muộn, đơn chưa kết thúc) When check-in #101 Then thành công như AC-04.1 (BR-05).
- **AC-04.3** Given đơn #101 đã `CHECKED_IN` When khách mở "Đơn của tôi" Then đơn hiện "Đã nhận sân" và không có nút "Huỷ đơn" (my-account BR-07).
- **AC-04.4** Given đang chờ máy chủ trả lời When bấm "Check-in" lần nữa Then nút bị khoá, chỉ gửi một yêu cầu.

### US-05: Check-in bị từ chối
**Là** Nhân viên, **tôi muốn** được báo rõ vì sao không check-in được **để** xử lý đúng với khách.

- **AC-05.1** (quá sớm) Given bây giờ `17:20`, đơn #101 bắt đầu `18:00` When check-in Then báo "Chỉ check-in được từ 17:30 (30 phút trước giờ chơi)"; nút "Check-in" trên giao diện bị mờ kèm dòng "Mở check-in lúc 17:30" (BR-05).
- **AC-05.2** (quá muộn) Given bây giờ `19:30` hoặc muộn hơn, đơn #101 chưa check-in When check-in Then báo "Đơn đã kết thúc, không thể check-in" (BR-05); đơn giữ "Đã xác nhận".
- **AC-05.3** (đã huỷ) Given đơn #103 vừa bị huỷ (lưới chưa làm mới) When check-in #103 Then báo "Đơn này đã bị huỷ", lưới tải lại và đơn biến mất.
- **AC-05.4** (đồng thời) Given 2 Nhân viên cùng bấm check-in #101 gần như cùng lúc When máy chủ xử lý Then đúng 1 yêu cầu thành công; người còn lại nhận "Đơn này đã được check-in", lưới tải lại và hiện "Đã nhận sân" (BR-06, BR-08).
- **AC-05.5** (không thuộc cụm / không tồn tại / ngày khác) Given đơn thuộc cụm không được gán, mã đơn không tồn tại, hoặc đơn của ngày mai When gọi thẳng API check-in Then cụm không được gán hoặc mã đơn không tồn tại → 404 `NOT_FOUND` (cùng body, không tiết lộ đơn tồn tại; TL-1); đơn ngày khác → bị từ chối theo cửa sổ BR-05 ("Chỉ check-in được từ …"); mã đơn sai định dạng → 400.
- **AC-05.6** (không có quyền) Given Khách hàng (kể cả chủ đơn) When gọi API check-in Then 403; đơn không đổi.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Quyền:** API lịch sân và check-in dùng `requireAuth` + `requireRole(STAFF, ADMIN)`. Nhân viên chỉ thấy và check-in đơn của cụm có trong `staff_venues` của mình; kiểm tra ở **service** mỗi yêu cầu (đọc DB, không tin giao diện). Cụm không được gán xử lý như không tồn tại: 404 (`VENUE_NOT_FOUND` cho lịch, `NOT_FOUND` cho check-in – TL-1). Cụm được gán đã ngừng vẫn trả 200 (TL-6, BR-10). Quản lý thấy mọi cụm (Q11). |
| BR-02 | **"Hôm nay"** = ngày lịch theo giờ VN (Asia/Ho_Chi_Minh) tại giờ máy chủ: đơn có `startAt` trong `[00:00, 24:00)` giờ VN của ngày đó (UTC: `[17:00 hôm trước, 17:00)`). Đơn không vượt nửa đêm (giờ đóng cửa tối đa `24:00`, ADR-0004). Bản 1 chỉ xem hôm nay, không chọn ngày khác (Q1). |
| BR-03 | **Lưới:** sân con đang hoạt động của cụm, sắp theo tên; ô 30 phút từ `openTime` tới `closeTime` của cụm (ô cuối bắt đầu `closeTime − 30 phút`, `24:00` hiển thị `24:00`), dùng lại cách tính ô của venue-browse. Mỗi đơn chưa huỷ (`PENDING`, `CONFIRMED`, `CHECKED_IN`) là một khối phủ các ô của nó. Đơn nằm ngoài giờ mở cửa hiện tại (cụm đổi giờ sau khi đặt) vẫn phải hiện: lưới mở rộng ra cho đủ (Q9). Đơn `CANCELLED` không hiện. |
| BR-04 | **Thông tin hiển thị cho nhân viên:** mã đơn, sân, giờ bắt đầu – kết thúc, họ tên và số điện thoại khách, tổng tiền (`Decimal`, `120.000 ₫`), trạng thái, nhãn "Định kỳ k/n", thời điểm và người check-in. KHÔNG trả email, mật khẩu, thông tin đơn khác của khách. Chỉ trả cho cụm được gán (BR-01). Số điện thoại hiển thị: đúng 10 chữ số bắt đầu bằng `0` → nhóm `0901 234 567`; còn lại hiện nguyên văn; link `tel:` bỏ khoảng trắng (Q-QA-07). |
| BR-05 | **Điều kiện check-in:** đơn `CONFIRMED`, và `startAt − 30 phút ≤ bây giờ < endAt` (giờ máy chủ, so tới mili giây). Đơn `PENDING` (dành cho thanh toán bản 2) không check-in được. Ngoài cửa sổ: trước → `CHECK_IN_TOO_EARLY`; từ `endAt` trở đi → `CHECK_IN_TOO_LATE` (422). Nút trên giao diện chỉ là gợi ý; máy chủ quyết định. |
| BR-06 | **Cách ghi (ADR-0009):** kiểm quyền theo cụm (Nhân viên có `staff_venues` của cụm chứa sân) bằng một câu đọc **trong cùng request, ngay trước câu ghi**; rồi một câu `UPDATE` có điều kiện, autocommit: chỉ đổi khi đơn còn `CONFIRMED` và trong cửa sổ BR-05 (câu `UPDATE` không JOIN bảng quyền – TL-2). Chấp nhận khe vài ms: Quản lý gỡ cụm commit đúng giữa hai câu thì check-in đó vẫn thành công (coi như xảy ra trước khi gỡ). 0 dòng đổi → đọc lại đơn để trả đúng lỗi. Không khoá dòng sân vì không đổi khoảng giờ. |
| BR-07 | **Kết quả check-in:** `status = CHECKED_IN`, lưu thời điểm check-in (UTC) và id người check-in – Nhân viên, hoặc Quản lý khi Quản lý check-in (TL-9). Cột `checked_in_at`, `checked_in_by_id` không khoá ngoại; tài khoản người check-in đã xoá → không hiện "bởi …" (Q12, TL-3). |
| BR-08 | **Thứ tự kiểm tra và mã lỗi:** (1) mã đơn sai định dạng → 400; (2) đơn không tồn tại hoặc không thuộc cụm được gán → 404 `NOT_FOUND` (dùng lại lỗi của huỷ đơn – TL-1); (3) đã `CHECKED_IN` → 409 `BOOKING_ALREADY_CHECKED_IN`; (4) `CANCELLED` → 409 `BOOKING_ALREADY_CANCELLED`; (5) `PENDING` → 422 `BOOKING_NOT_CHECKINABLE`; (6) ngoài cửa sổ → 422 `CHECK_IN_TOO_EARLY` / `CHECK_IN_TOO_LATE`. Tên mã theo `design.md`. Thông báo tiếng Việt theo mã (US-05). |
| BR-09 | **Sau check-in:** ~~không hoàn tác ở bản 1 (Q6)~~ **đã mở lại ở bước 23 (ux-power, ADR-0022):** hoàn tác check-in trong 30 giây, đúng người check-in, chỉ thao tác gần nhất (`POST /api/staff/bookings/:id/check-in/undo`); check-in nay ghi `booking_status_events` trong transaction ngắn; khách không huỷ được (my-account BR-07). Khách và nhân viên không tranh nhau thực tế: khách chỉ huỷ khi còn ≥ 24 giờ, check-in mở từ 30 phút trước giờ chơi; vẫn dùng `UPDATE` có điều kiện để an toàn với Quản lý huỷ (bước 9). Ghi chú cho bước 9: Quản lý huỷ hộ **không** huỷ được đơn `CHECKED_IN` (giữ điều kiện `status IN (PENDING, CONFIRMED)`), trừ khi bước 9 quyết khác (TL-13). |
| BR-10 | **Cụm / sân ngừng hoạt động (ADR-0003):** cụm được gán đã ngừng vẫn có trong ô chọn kèm nhãn "Ngừng hoạt động" nếu hôm nay còn đơn chưa huỷ, ngược lại ẩn khỏi ô chọn; mở thẳng URL / API của cụm đó vẫn 200 với lưới trống (TL-6). Cụm không có sân con nào để hiện → trạng thái "Cụm sân này chưa có sân con đang hoạt động" (TL-8). Sân con ngừng vẫn hiện cột nếu hôm nay có đơn chưa huỷ, kèm nhãn; check-in vẫn được (Q10). |
| BR-11 | **Tóm tắt đầu trang:** số đơn chưa huỷ hôm nay của cụm, số đã check-in (`Đã nhận sân x/y`). 0 đơn → ẩn phần này, chỉ hiện "Hôm nay chưa có đơn nào ở cụm này" (Q-QA-02). |
| BR-12 | **Làm mới:** tự tải lại mỗi **60 giây** khi tab đang mở, có nút "Làm mới", và tải lại ngay sau mỗi check-in / lỗi 409. Ngày trả về đổi (qua nửa đêm) → đóng bảng chi tiết / hộp xác nhận, cuộn về giờ hiện tại (Q-QA-04). Real-time (Socket.io) để bản 2. |
| BR-13 | **Mobile trước:** dùng được ở 375px (nhân viên dùng điện thoại tại sân): cột giờ dính, cuộn ngang, vùng bấm ≥ 44px; khối đơn có `aria-label` ví dụ "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã xác nhận". Trang `robots: { index: false }`. |
| BR-14 | **Nhân viên không** huỷ đơn, không đặt hộ, không sửa đơn, không xem đơn ngày khác ở bước này. |

**Ngoài phạm vi:** chọn ngày khác hôm nay, hoàn tác check-in, đánh dấu vắng mặt (no-show), huỷ / đặt hộ / sửa đơn, ghi nhận thu tiền, quét mã QR, real-time, gán nhân viên vào cụm (bước 10), công việc Kanban (bước 11).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Mở /staff] --> B{Đã đăng nhập?}
    B -- Chưa --> C[Chuyển /login, xong quay lại /staff]
    B -- Rồi --> D{Vai trò STAFF hoặc ADMIN?}
    D -- Không --> E[Trang Không có quyền / API 403]
    D -- Có --> F{Có cụm được gán?}
    F -- Không --> G[Rỗng: Bạn chưa được phân công cụm sân nào]
    F -- Có --> H{Cụm trên URL thuộc cụm được gán?}
    H -- Không --> I[404 VENUE_NOT_FOUND, quay về cụm mặc định, báo không được phân công]
    H -- Có --> J[Hiện lưới hôm nay + tóm tắt, tự làm mới 60 giây]
    J --> K[Chạm khối đơn, xem chi tiết, bấm Check-in, xác nhận]
    K --> K2{Đọc: đơn có, thuộc cụm được gán?}
    K2 -- Không --> O[404 NOT_FOUND]
    K2 -- Có --> L{UPDATE có điều kiện: CONFIRMED, trong cửa sổ}
    L -- Đổi 1 dòng --> M[CHECKED_IN, lưu lúc và người check-in, báo thành công]
    L -- 0 dòng --> N{Đọc lại đơn}
    N -- Đã check-in --> P[409: Đơn này đã được check-in, tải lại lưới]
    N -- Đã huỷ --> Q[409: Đơn này đã bị huỷ, tải lại lưới]
    N -- Trước giờ chơi > 30 phút --> R[422: Chỉ check-in được từ HH:mm]
    N -- Đã kết thúc --> S[422: Đơn đã kết thúc, không thể check-in]
```

## 4. Câu hỏi mở

Đã chốt toàn bộ ngày 2026-11-19: Q1–Q16 theo đề xuất (giữ nguyên dưới đây để tra cứu); không còn câu hỏi mở.

- [x] **Q1 – Có xem ngày khác (hôm qua / ngày mai) không?** Đề xuất: bản 1 **chỉ hôm nay** (đúng mô tả bước 8); lịch nhiều ngày đã có ở `/admin/calendar` (bước 9). Phương án khác: thêm nút ‹ › trong ±1 ngày, chỉ xem, check-in vẫn chỉ trong cửa sổ BR-05.
- [x] **Q2 – Cửa sổ check-in?** Đề xuất: từ **30 phút trước** giờ bắt đầu tới **trước giờ kết thúc** (khách tới muộn vẫn check-in được). Phương án khác: 15 phút trước; hoặc chỉ tới 15 phút sau giờ bắt đầu.
- [x] **Q3 – Thông tin khách cho nhân viên?** Đề xuất: **họ tên + số điện thoại** (cần để gọi khách tới muộn), không email; chỉ cụm được gán. Phương án riêng tư hơn: che số giữa `0901 *** 567`, bấm "Hiện số" mới thấy.
- [x] **Q4 – Mã lỗi khi đơn không thuộc cụm được gán?** Đề xuất: **404** (giống "khách chỉ xem đơn của mình" – không tiết lộ đơn tồn tại). Phương án khác: 403 `VENUE_NOT_ASSIGNED` (dễ hiểu khi gỡ lỗi hơn).
- [x] **Q5 – Check-in đơn `PENDING`?** Đề xuất: **không** (bản 1 không tạo `PENDING`; bản 2 `PENDING` = chưa thanh toán).
- [x] **Q6 – Hoàn tác check-in (bấm nhầm)?** *(Mở lại ở bước 23 – ux-power, ADR-0022: có hoàn tác trong 30 giây, đúng người check-in.)* Quyết định ban đầu – đề xuất: **không ở bản 1** – có hộp xác nhận trước khi check-in để tránh nhầm. Phương án khác: cho hoàn tác trong 5 phút, chỉ người đã check-in.
- [x] **Q7 – Khách vắng mặt (no-show)?** Đề xuất: **không có trạng thái riêng ở bản 1**; đơn đã qua mà chưa check-in giữ "Đã xác nhận" (đã chốt ở my-account Q17). Thống kê no-show để bản 2.
- [x] **Q8 – Nhân viên huỷ đơn / đặt hộ khách gọi điện?** Đề xuất: **không** – huỷ thay khách là của Quản lý ở bước 9; đặt hộ chưa có trong kế hoạch.
- [x] **Q9 – Đơn nằm ngoài giờ mở cửa hiện tại (cụm đổi giờ sau khi đặt)?** Đề xuất: lưới **mở rộng** cho đủ đơn (ô ngoài giờ tô xám). Phương án khác: hiện riêng trong danh sách "Ngoài giờ mở cửa" dưới lưới.
- [x] **Q10 – Cụm / sân ngừng hoạt động?** Đề xuất như BR-10: vẫn hiện nếu hôm nay còn đơn chưa huỷ, kèm nhãn, check-in được (khách vẫn tới chơi). Ẩn khi không có đơn.
- [x] **Q11 – Quản lý vào `/staff`?** Đề xuất: **có** (auth BR-15 đã cho phép), thấy **mọi cụm** và check-in được. Phương án khác: Quản lý chỉ xem, không check-in.
- [x] **Q12 – Ghi lại ai check-in, lúc nào?** Đề xuất: **có**, thêm cột thời điểm check-in (UTC) và id người check-in; hiện "Đã nhận sân lúc HH:mm – bởi <tên>" trong chi tiết. Tech Lead chọn có / không khoá ngoại tới `users` theo ADR-0009.
- [x] **Q13 – Tần suất làm mới?** Đề xuất: **60 giây** + nút "Làm mới" + tải lại sau check-in; real-time bản 2. Phương án khác: 30 giây.
- [x] **Q14 – Trên điện thoại hiện lưới hay danh sách?** Đề xuất: **lưới cuộn ngang** (đúng mô tả "sân × giờ"), cột giờ dính. Phương án khác: trên < 640px mặc định dạng danh sách theo giờ (đơn sắp tới lên đầu), có nút chuyển sang lưới.
- [x] **Q15 – Nhân viên gán nhiều cụm: cụm mặc định?** Đề xuất: cụm đầu theo tên A→Z, nhớ trên URL `?venue=<slug>`. Phương án khác: nhớ cụm chọn lần trước trong trình duyệt.
- [x] **Q16 – Hiển thị đơn định kỳ?** Đề xuất: nhãn "Định kỳ k/n" trên khối đơn và trong chi tiết; check-in từng buổi riêng, không check-in cả chuỗi.

## 5. Ghi chú quyết định

Chủ dự án duyệt ngày 2026-11-19 cùng `design.md` (TL-1..TL-13). Các TL làm thay đổi yêu cầu đã đưa vào file này:

| Mã | Quyết định | Đã sửa ở |
| --- | --- | --- |
| TL-1 | 404 check-in dùng mã `NOT_FOUND` (dùng lại lỗi huỷ đơn), không phải `BOOKING_NOT_FOUND`; lịch giữ `VENUE_NOT_FOUND` | BR-01, BR-08, AC-05.5, sơ đồ |
| TL-2 | Kiểm quyền theo cụm bằng câu đọc ngay trước câu `UPDATE`; chấp nhận khe vài ms khi Quản lý gỡ cụm đúng lúc | BR-06, AC-02.5, sơ đồ |
| TL-3 | `checked_in_by_id` không khoá ngoại; tài khoản đã xoá → không hiện "bởi …" | BR-07 |
| TL-4 | Seed: `staff@demo.local` chỉ gán Ánh Dương, Sao Mai, Đêm Xanh | Liên quan, ví dụ chung, AC-02.1 |
| TL-6 | Cụm được gán đã ngừng, không có đơn: ẩn khỏi ô chọn nhưng mở thẳng URL / API trả 200 lưới trống | BR-01, BR-10, AC-02.6 |
| TL-7 | Ví dụ khớp seed: Sao Mai mở `06:00 – 23:00`, ô cuối `22:30` | Ví dụ chung, AC-01.1 |
| TL-8 | Trạng thái "Cụm sân này chưa có sân con đang hoạt động" | AC-01.5, BR-10 |
| TL-9 | Quản lý check-in → ghi id Quản lý, hiện "bởi Quản lý Demo" | AC-02.4, BR-07 |
| TL-13 | Bước 9 (Quản lý huỷ hộ) không huỷ được đơn `CHECKED_IN` trừ khi bước 9 quyết khác | BR-09 |

TL-5, TL-10, TL-11, TL-12 là quyết định kỹ thuật / giao diện, không đổi yêu cầu; xem `design.md`.

Câu hỏi của QA (cuối `test-cases.md`) chốt ngày 2026-11-19, theo đề xuất:

| Mã | Quyết định | Đã sửa ở |
| --- | --- | --- |
| Q-QA-01 | Cụm được gán đã ngừng, không đơn, mở thẳng `?venue=` → web về cụm mặc định với câu "Bạn không được phân công ở cụm sân này" – chấp nhận | AC-02.6 |
| Q-QA-02 | Hôm nay 0 đơn: ẩn "x đơn · Đã nhận sân x/y", chỉ hiện "Hôm nay chưa có đơn nào ở cụm này" | AC-01.2, BR-11 |
| Q-QA-03 | Giờ hiện tại ngoài lưới: không vẽ vạch; tải lần đầu cuộn tới ô đầu / ô cuối | AC-01.1 |
| Q-QA-04 | Trang mở qua nửa đêm: lần tự làm mới đóng bảng chi tiết / hộp xác nhận, cuộn về giờ hiện tại; check-in đơn hôm qua nhận `CHECK_IN_TOO_LATE` | AC-01.4, BR-12 |
| Q-QA-05 | Nghiệm thu: chạy `npm run db:seed` ngay trước demo, trong khung `08:00 – 19:00` giờ VN; Postman bỏ qua request check-in (kèm ghi chú, không báo lỗi giả) khi không có đơn trong cửa sổ check-in | Ghi chú này (quy trình demo, không đổi hành vi) |
| Q-QA-06 | Requirements đã sửa theo TL-1, TL-2, TL-7 (commit `1533498`) | Bảng TL ở trên |
| Q-QA-07 | Số điện thoại: 10 chữ số bắt đầu `0` hiện "0901 234 567", còn lại nguyên văn; `tel:` bỏ khoảng trắng | AC-03.1, BR-04 |
