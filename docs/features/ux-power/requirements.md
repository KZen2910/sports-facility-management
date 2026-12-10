# Yêu cầu: Ctrl+K, hoàn tác, chuyển trang mượt

- **Slug:** `ux-power` · **Trạng thái:** Đã duyệt 2026-12-09 (theo đề xuất) · **Bước lộ trình:** 23 · **Figma:** không cần (roadmap)
- **Màn hình:** khung tìm nhanh (Ctrl+K) trong mọi trang `/admin/*`, `/staff/*`; sửa `/admin/bookings`, `/admin/calendar` (huỷ hộ), `/staff`, `/staff/scan` (check-in), `/account/bookings` (khách huỷ)
- **Liên quan:** admin-bookings BR-05..BR-07, BR-14, BR-15 (huỷ hộ, demo, che liên hệ); my-account BR-06..BR-09 (khách huỷ); recurring-booking BR-10, BR-12, BR-13 (huỷ buổi / chuỗi, hạn mức); staff-schedule BR-01, BR-05..BR-09, BR-12 (check-in, cụm được gán, "không hoàn tác check-in ở bản 1" – bước này mở lại); email BR-02 (không email check-in) và email huỷ gửi sau commit (ADR-0014); realtime-slots BR-02, BR-03; admin-calendar-dnd BR-10, BR-12 và ADR-0021 (hoàn tác đọc từ DB dưới khoá, email trễ 45 giây); `web/src/components/feedback/undo-toast.ts` (TL-7, toast "Hoàn tác" dùng chung); guided-tours BR-02, BR-12; ADR-0011 (Nhân viên theo cụm).
- **Mục đánh dấu [Đề xuất Qn]** là mặc định BA đề xuất, chờ chủ dự án chốt ở mục 4.

Ví dụ dùng chung: hôm nay Thứ Tư `09/12/2026` (giờ VN). Đơn #123 của "Nguyễn Văn An" `0901 234 567`, "CLB Pickleball Sao Mai" – Sân 1, Thứ Bảy 12/12/2026 `18:00 – 19:30`, `270.000 ₫`, `CONFIRMED`. `staff@demo.local` được gán Ánh Dương, Sao Mai, Đêm Xanh (không gán Bình Minh).

## 1. User story và tiêu chí chấp nhận

### US-01: Quản lý tìm nhanh và nhảy trang bằng Ctrl+K
**Là** Quản lý, **tôi muốn** bấm Ctrl+K rồi gõ mã đơn, tên / số điện thoại / email khách, tên cụm sân hoặc tên trang **để** tới đúng chỗ mà không phải bấm qua menu và bộ lọc.

- **AC-01.1** Given đang ở bất kỳ trang `/admin/*` When bấm `Ctrl+K` (Windows / Linux) hoặc `Cmd+K` (macOS), kể cả khi con trỏ đang ở trong ô nhập Then mở khung "Tìm nhanh", con trỏ ở ô tìm; ô trống hiện nhóm "Gần đây" (BR-07) và nhóm "Trang", "Hành động" (BR-04). Bấm lại `Ctrl+K` / `Cmd+K` hoặc `Esc` → đóng, focus về chỗ cũ.
- **AC-01.2** Given gõ `123` hoặc `#123` When chờ 250 ms (BR-05) Then nhóm "Đơn" hiện "#123 · Nguyễn Văn An · Sân 1 – CLB Pickleball Sao Mai · Thứ Bảy 12/12/2026 18:00 – 19:30 · Đã xác nhận"; Enter → mở `/admin/bookings` với bảng chi tiết đơn #123.
- **AC-01.3** Given gõ `an` / `0901234` / `nguyen.an@` When có kết quả Then nhóm "Khách hàng" hiện họ tên + SĐT đã định dạng (email chỉ hiện khi khớp theo email), Enter → chi tiết khách ở `/admin/customers`; nhóm "Cụm sân" khớp tên cụm (kể cả cụm ngừng hoạt động, có nhãn), Enter → `/admin/venues/[id]`; nhóm "Trang" khớp tên trang không dấu ("bang gia" → "Bảng giá"). Mỗi nhóm tối đa 5 dòng, có dòng "Xem tất cả kết quả" mở trang danh sách với bộ lọc đã điền (BR-05).
- **AC-01.4** (rỗng / ngắn) Gõ 1 ký tự chữ → chỉ lọc "Trang" và "Hành động", không gọi máy chủ; không có kết quả → "Không tìm thấy kết quả cho “xyz”" kèm gợi ý "Thử mã đơn, tên khách hoặc tên cụm sân".
- **AC-01.5** (lỗi) Mất mạng / 500 → trong khung hiện "Không tải được kết quả" + nút "Thử lại"; nhóm "Trang", "Hành động" vẫn dùng được. Vượt giới hạn → 429 "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút" (BR-06). Không hiện mã HTTP.
- **AC-01.6** (bàn phím, a11y) Mũi tên lên / xuống chuyển dòng (vòng từ cuối về đầu), `Home` / `End`, `Enter` mở, `Ctrl+Enter` / `Cmd+Enter` mở tab mới với mục là trang; trình đọc màn hình đọc được nhóm, dòng đang chọn và "5 kết quả" (BR-09).
- **AC-01.7** (điện thoại 375px) Không có bàn phím vật lý → nút kính lúp có `aria-label="Tìm nhanh"` trên thanh đầu trang `/admin`, `/staff`; khung mở toàn màn hình, vùng bấm ≥ 44px.
- **AC-01.8** (tài khoản demo) Given Quản lý demo When gõ `0901` Then chỉ khớp SĐT / email của 4 tài khoản seed; khách khác vẫn tìm được theo họ tên nhưng SĐT / email hiện đã che (`09******67`, `n***@gmail.com`) kèm "Đã ẩn trên bản demo" (BR-10).

### US-02: Nhân viên tìm nhanh trong phạm vi cụm được gán
**Là** Nhân viên, **tôi muốn** bấm Ctrl+K để tìm đơn hôm nay theo mã hoặc tên / SĐT khách và chuyển cụm, chuyển trang **để** check-in nhanh khi khách đứng trước quầy.

- **AC-02.1** Given `staff@demo.local` ở `/staff` When gõ `an` Then nhóm "Đơn hôm nay" chỉ gồm đơn chưa huỷ **hôm nay** (giờ VN) của 3 cụm được gán; Enter → `/staff` đúng cụm, cuộn tới và mở chi tiết đơn đó (BR-03).
- **AC-02.2** Gõ "sao mai" → nhóm "Cụm sân" chỉ có cụm được gán; Enter → lịch hôm nay của cụm đó. Gõ "binh minh" (không được gán) → không có kết quả (không lộ cụm tồn tại).
- **AC-02.3** (không có quyền) Nhân viên **không** thấy nhóm "Khách hàng", không thấy trang / hành động `/admin/*`; gọi thẳng API tìm với tham số của Quản lý → chỉ nhận phạm vi Nhân viên (máy chủ quyết định, BR-02). Đơn của cụm vừa bị gỡ khỏi Nhân viên → không còn trong kết quả ở lần tìm kế tiếp.
- **AC-02.4** (Khách hàng) Given đăng nhập vai trò Khách hàng When bấm `Ctrl+K` Then không mở khung nào (trình duyệt xử lý như bình thường); gọi API tìm nhanh → 403 (BR-01).

### US-03: Quản lý huỷ hộ đơn và hoàn tác
**Là** Quản lý, **tôi muốn** thấy đơn chuyển "Đã huỷ" ngay khi bấm và có nút "Hoàn tác" trong vài giây **để** sửa ngay khi lỡ huỷ nhầm đơn.

- **AC-03.1** Given chi tiết đơn #123 ở `/admin/bookings` hoặc `/admin/calendar` When nhập lý do và bấm "Huỷ đơn" Then dòng / khối đơn đổi ngay sang "Đã huỷ" (mờ, ở lịch tuần thì ẩn khỏi lưới) trước khi máy chủ trả lời (BR-11); máy chủ trả thành công → toast "Đã huỷ đơn #123" kèm nút "Hoàn tác" trong **15 giây** (BR-12).
- **AC-03.2** When bấm "Hoàn tác" trong 15 giây Then đơn về đúng trạng thái trước (`CONFIRMED`), giữ nguyên giá, sân, giờ; lý do / người huỷ không còn trên đơn mà ghi vào lịch sử (BR-16); báo "Đã hoàn tác huỷ đơn #123"; khách **không** nhận email huỷ (BR-14).
- **AC-03.3** (lỗi khi huỷ) Máy chủ trả lỗi (409 `BOOKING_ALREADY_CANCELLED`, 422 `BOOKING_NOT_CANCELLABLE`, 403 demo, 429, mất mạng) → đơn **về trạng thái cũ** trên giao diện, toast lỗi tiếng Việt theo mã của admin-bookings; 409 / 422 thì tải lại đơn.
- **AC-03.4** (khung đã bị đặt) Given trong lúc chờ hoàn tác, khách khác đặt đúng khung Sân 1 18:00 – 19:30 ngày 12/12 When bấm "Hoàn tác" Then 409 `BOOKING_CONFLICT` "Không hoàn tác được: khung giờ này vừa có người đặt"; đơn #123 vẫn "Đã huỷ", email huỷ vẫn gửi như bình thường (BR-13, BR-14).
- **AC-03.5** (quá hạn / không phải người huỷ) Hoàn tác sau 30 giây (máy chủ), hoàn tác đơn do Quản lý khác huỷ, hoặc đơn đã qua giờ bắt đầu → 422 `UNDO_NOT_AVAILABLE` "Không thể hoàn tác thao tác này nữa" (BR-13).
- **AC-03.6** (chuỗi) "Huỷ phần còn lại của chuỗi" giữ như cũ: hộp xác nhận, **không** có hoàn tác, email gửi ngay (BR-12).

### US-04: Nhân viên check-in và hoàn tác
**Là** Nhân viên (hoặc Quản lý ở `/staff`), **tôi muốn** check-in thấy kết quả ngay và hoàn tác được khi bấm nhầm đơn **để** không phải nhờ Quản lý sửa.

- **AC-04.1** Given đơn #123 trong cửa sổ check-in (staff-schedule BR-05) When bấm "Check-in" ở `/staff` Then khối đơn đổi ngay sang "Đã nhận sân", tóm tắt "Đã nhận sân x/y" tăng 1; máy chủ trả thành công → toast "Đã check-in đơn #123 – Nguyễn Văn An" kèm "Hoàn tác" 15 giây. Quét mã QR ở `/staff/scan` thành công → màn kết quả có toast tương tự (BR-12).
- **AC-04.2** When bấm "Hoàn tác" Then đơn về `CONFIRMED`, xoá thời điểm và người check-in, "Đã nhận sân" giảm 1; báo "Đã hoàn tác check-in đơn #123". Có thể check-in lại nếu còn trong cửa sổ.
- **AC-04.3** (lỗi check-in) 409 `BOOKING_ALREADY_CHECKED_IN` / `BOOKING_ALREADY_CANCELLED`, 422 `CHECK_IN_TOO_EARLY` / `CHECK_IN_TOO_LATE`, 404 → khối đơn về trạng thái cũ, toast lỗi theo mã có sẵn, lưới tải lại.
- **AC-04.4** (không có quyền hoàn tác) Hoàn tác check-in do người khác làm, sau 30 giây, đơn đã đổi trạng thái tiếp, hoặc cụm vừa bị gỡ khỏi Nhân viên → 422 `UNDO_NOT_AVAILABLE` / 404 `NOT_FOUND`; khối đơn giữ "Đã nhận sân".
- **AC-04.5** (tự làm mới) Lưới tự tải lại mỗi 60 giây (staff-schedule BR-12) **không** ghi đè trạng thái lạc quan khi yêu cầu check-in / hoàn tác chưa có kết quả.

### US-05: Khách tự huỷ đơn và hoàn tác [Đề xuất Q8]
**Là** Khách hàng, **tôi muốn** hoàn tác ngay sau khi lỡ bấm huỷ **để** giữ lại khung giờ đã đặt.

- **AC-05.1** Given đơn #123 còn ≥ 24 giờ ở `/account/bookings` When xác nhận "Huỷ đơn" Then thẻ đơn chuyển ngay sang "Đã huỷ" (rời tab "Sắp tới"), toast "Đã huỷ đơn #123" kèm "Hoàn tác" 15 giây.
- **AC-05.2** When bấm "Hoàn tác" Then đơn về tab "Sắp tới", trạng thái và giá như cũ; không nhận email huỷ (BR-14).
- **AC-05.3** (hạn mức) Given trong 15 giây đó khách đã đặt thêm đơn khác làm đủ 10 đơn sắp tới When hoàn tác Then 422 `BOOKING_LIMIT_REACHED` "Bạn đã có 10 đơn sắp tới, không thể hoàn tác"; buổi của chuỗi mà khách đã có 3 chuỗi đang hoạt động → 422 `RECURRING_LIMIT_REACHED` (BR-13).
- **AC-05.4** (lỗi) Khung đã có người đặt → 409 như AC-03.4; huỷ bị từ chối (422 `CANCEL_DEADLINE_PASSED`, …) → thẻ đơn về như cũ, toast lỗi theo mã có sẵn. "Huỷ cả chuỗi" không có hoàn tác.

### US-06: Chuyển trang mượt trong khu vực quản lý
**Là** Quản lý hoặc Nhân viên, **tôi muốn** chuyển giữa các trang `/admin/*`, `/staff/*` có hiệu ứng chuyển nhẹ thay vì nháy trắng **để** biết mình đã sang trang mới và thấy web chuyên nghiệp.

- **AC-06.1** Given trình duyệt hỗ trợ View Transitions When bấm menu từ "Đơn đặt sân" sang "Lịch tổng" (hoặc chọn trang trong Ctrl+K) Then thanh đầu trang và menu đứng yên, vùng nội dung mờ dần sang trang mới trong ≤ 250 ms (BR-18). Ghi chú: Back / Forward của trình duyệt không có hiệu ứng do framework (Next / React chạy popstate đồng bộ); vẫn đúng URL, nội dung và focus ở `h1`.
- **AC-06.2** (giảm chuyển động) Given bật `prefers-reduced-motion: reduce` Then chuyển trang tức thì, không hiệu ứng.
- **AC-06.3** (không hỗ trợ) Trình duyệt không có View Transitions → chuyển trang như hiện tại, không lỗi, không cảnh báo trong console.
- **AC-06.4** Sau khi chuyển, focus và trình đọc màn hình ở đầu trang mới (`h1` / tiêu đề trang); Back / Forward của trình duyệt vẫn đúng; skeleton của trang mới vẫn hiện như cũ.
- **AC-06.5** (trang công khai) `/`, `/venues`, `/venues/[slug]` **không** đổi hành vi; Lighthouse 4 hạng mục vẫn ≥ 90, HTML server không đổi (BR-19).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Ai dùng Ctrl+K:** chỉ `ADMIN` và `STAFF`, trong layout `/admin/*`, `/staff/*` (và `/account` khi đang đăng nhập bằng hai vai trò này). Khách hàng và người chưa đăng nhập không có khung, phím tắt không bị chặn [Đề xuất Q1]. API tìm nhanh: `requireAuth` + `requireRole(ADMIN, STAFF)`, dữ liệu vào qua `validate(schema)`, `Cache-Control: no-store`; Khách → 403, chưa đăng nhập → 401. |
| BR-02 | **Phạm vi theo vai trò, quyết định ở máy chủ:** Quản lý: Đơn (mọi cụm), Khách hàng, Cụm sân, Trang, Hành động. Nhân viên: Đơn **hôm nay giờ VN** của cụm có trong `staff_venues` (đọc DB mỗi yêu cầu, ADR-0011), Cụm sân được gán, Trang `/staff/*` + `/account`, Hành động của Nhân viên; **không** tìm khách, không thấy đơn ngày khác (staff-schedule BR-14). Kết quả ngoài phạm vi không trả, kể cả khi client gửi tham số khác. |
| BR-03 | **Tìm theo gì:** (a) **mã đơn** – chuỗi chỉ gồm chữ số, có thể có `#` đứng đầu, khớp **chính xác**; (b) **khách** – họ tên / email / SĐT khớp một phần, chuẩn hoá như admin-bookings BR-03 (cắt và gộp khoảng trắng, `+84` → `0`); Nhân viên chỉ khớp họ tên / SĐT của khách **trên đơn hôm nay** (không email); (c) **cụm sân** – tên, khớp một phần, không phân biệt hoa thường và dấu; (d) **trang / hành động** – lọc ở trình duyệt theo tên và từ khoá không dấu, không gọi máy chủ. |
| BR-04 | **Hành động (lối tắt):** chỉ **điều hướng** hoặc **mở giao diện có sẵn**, không tự ghi dữ liệu. Quản lý: "Tạo cụm sân" (`/admin/venues/new`), "Thêm nhân viên", "Giao việc" (`/admin/tasks`), "Nhập Excel" (`/admin/import`), "Xuất báo cáo Excel", "Mở hướng dẫn sử dụng". Nhân viên: "Quét mã QR check-in" (`/staff/scan`), "Việc của tôi", "Hộp thư khách", "Mở hướng dẫn sử dụng". Không có huỷ / check-in / xoá từ khung tìm nhanh. Danh sách khai báo trong một file cấu hình, mỗi mục có vai trò. _Chốt khi nghiệm thu PR-2 (2026-12-10): giữ thêm "Quản lý môn thể thao", "Xem đơn chờ xác nhận", "Xem đơn đã huỷ" (Quản lý); "Giao việc", "Nhập Excel", "Việc của tôi", "Hộp thư khách" nằm ở nhóm "Trang" (cùng là điều hướng)._ |
| BR-05 | **Giới hạn hiển thị:** gọi máy chủ khi chuỗi đã chuẩn hoá dài **2–100 ký tự** hoặc là mã đơn (≥ 1 chữ số); **debounce 250 ms**; yêu cầu cũ bị huỷ khi gõ tiếp, chỉ hiện kết quả của chuỗi mới nhất. Mỗi nhóm tối đa **5** kết quả (tổng ≤ 20), thứ tự nhóm: Đơn → Khách hàng → Cụm sân → Trang → Hành động (khớp mã đơn chính xác luôn lên đầu). "Xem tất cả kết quả" mở `/admin/bookings?q=…` / `/admin/customers?q=…` / `/admin/venues?q=…` có sẵn. |
| BR-06 | **API và giới hạn yêu cầu:** **một API tìm nhanh gộp mới** trả các nhóm trong một lần gọi, kiểm vai trò / phạm vi / che PII ở service [Đề xuất Q2]. Rate limit riêng **60 yêu cầu / phút / tài khoản**, đếm sau kiểm tra vai trò; vượt → 429 `TOO_MANY_REQUESTS`. Mỗi nhóm truy vấn có `LIMIT 5`, dùng index sẵn có; không quét toàn bảng theo email / SĐT quá chậm (Tech Lead đo, mục tiêu < 300 ms với dữ liệu seed). |
| BR-07 | **Gần đây:** lưu tối đa **5** mục đã mở gần nhất trong `localStorage`, khoá theo mã người dùng; chỉ lưu loại + mã + nhãn **không có thông tin liên hệ** (Trang, Hành động, Cụm sân, "Đơn #123"; **không** lưu tên / SĐT / email khách); xoá khi đăng xuất; mục không còn quyền mở (vd. cụm bị gỡ) → mở ra báo lỗi bình thường của trang đích [Đề xuất Q3]. |
| BR-08 | **Phím tắt:** `Ctrl+K` / `Cmd+K` mở / đóng, chặn hành vi mặc định của trình duyệt chỉ trong khu vực BR-01; không mở khi đang có hộp thoại modal khác (xác nhận huỷ, dời đơn, bước hướng dẫn guided-tours) – phím bị bỏ qua. Nút kính lúp luôn có trên thanh đầu trang (cả máy tính, để người không biết phím tắt vẫn dùng được), ghi chú "Ctrl K" bên cạnh trên máy tính. |
| BR-09 | **Accessibility:** hộp thoại `role="dialog"` `aria-modal`, giữ focus bên trong; ô tìm theo mẫu combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`), danh sách `role="listbox"` có nhóm (`role="group"` + nhãn), mục `role="option"`; vùng thông báo `aria-live="polite"` đọc số kết quả / "Đang tìm…" / lỗi; `Esc` đóng và trả focus; input có `label` (có thể ẩn); tương phản ≥ 4.5:1; đủ 4 trạng thái (đang tìm: 3 dòng skeleton; lỗi + "Thử lại"; rỗng + gợi ý; có kết quả). |
| BR-10 | **Tài khoản demo và PII:** API tìm nhanh áp nguyên admin-bookings BR-15 / people BR-12 cho người xem trong `DEMO_READONLY_EMAILS`: SĐT / email của khách không phải seed bị **che ở máy chủ**; tìm theo SĐT / email **chỉ** khớp tài khoản seed (tránh dò dần); họ tên không che. Kết quả hiện chuỗi đã che nguyên văn + "Đã ẩn trên bản demo". Không log chuỗi tìm kiếm có SĐT / email. |
| BR-11 | **Cập nhật lạc quan** (huỷ hộ, khách huỷ, check-in, và chính thao tác hoàn tác): giao diện đổi ngay khi bấm (đã có xác nhận nếu luồng cũ có), nút khoá tới khi có kết quả; máy chủ vẫn là nơi quyết định. **Lỗi bất kỳ** (4xx, 5xx, mất mạng, hết thời gian chờ) → khôi phục đúng trạng thái trước trên mọi chỗ đang hiện đơn đó (danh sách, chi tiết, lịch, tóm tắt "Đã nhận sân x/y", tab và tổng số của "Đơn của tôi"), toast lỗi tiếng Việt theo `error.code`; lỗi 409 / 422 thì tải lại dữ liệu từ máy chủ. Thành công → đồng bộ lại dữ liệu từ máy chủ. Tự làm mới định kỳ không ghi đè trạng thái đang chờ. |
| BR-12 | **Thao tác có hoàn tác:** (1) Quản lý huỷ hộ **một đơn**; (2) check-in (Nhân viên hoặc Quản lý, bằng nút ở `/staff` hoặc quét QR ở `/staff/scan`); (3) khách tự huỷ **một đơn** (kể cả một buổi của chuỗi) [Đề xuất Q8]. **Không** hoàn tác: huỷ phần còn lại / cả chuỗi, ngừng khách kèm huỷ đơn, các thao tác khác. Toast dùng `showUndoToast` (TL-7): hiện **15 giây** theo `undoUntil − serverTime` do API trả (không theo đồng hồ máy), tối đa 3 toast cùng lúc, toast giữ khi chuyển trang trong cùng khu vực. |
| BR-13 | **Điều kiện hoàn tác (máy chủ, theo mẫu ADR-0021 – không giữ trạng thái trong bộ nhớ):** chỉ **chính người** vừa thao tác; trong **30 giây** kể từ thời điểm ghi (`cancelledAt` / `checkedInAt`); đơn vẫn đúng trạng thái sau thao tác và thao tác đó là thay đổi gần nhất của đơn. Nhân viên còn được gán cụm (đọc DB). Không thoả → 422 `UNDO_NOT_AVAILABLE`. **Hoàn tác huỷ** = trả về trạng thái trước khi huỷ (`PENDING` / `CONFIRMED`), giữ giá, sân, giờ; chạy trong `prisma.$transaction`, khoá `courts` `FOR UPDATE` (thứ tự khoá chung `courts → venues / sports → users → bookings`), rồi mới kiểm trùng với đơn chưa huỷ khác (`start < otherEnd && end > otherStart`) → trùng 409 `BOOKING_CONFLICT`; cần `bây giờ < startAt`. Khách hoàn tác thì **kiểm lại hạn mức** 10 đơn sắp tới (đơn lẻ) / 3 chuỗi đang hoạt động (buổi của chuỗi) → 422 `BOOKING_LIMIT_REACHED` / `RECURRING_LIMIT_REACHED`; khoá dòng khách như khi đặt (ADR-0007). **Hoàn tác check-in** = `CHECKED_IN` → `CONFIRMED`, xoá `checkedInAt`, `checkedInById`; một `UPDATE` có điều kiện (ADR-0009), không cần kiểm trùng; không đòi còn trong cửa sổ check-in. Dữ liệu gửi lên chỉ mã đơn (qua `validate`). Test bắt buộc: hoàn tác huỷ và đặt mới cùng khung gửi song song (`Promise.all`) → đúng 1 thành công. |
| BR-14 | **Email huỷ khi có hoàn tác:** email "Đã huỷ đơn" / "Sân đã huỷ đơn" của thao tác có hoàn tác (BR-12 mục 1, 3) gửi **trễ 45 giây** (30 giây + 15 giây dự phòng, như ADR-0021) và quyết định **đọc từ DB** lúc gửi: đơn không còn `CANCELLED` (đã hoàn tác) → không gửi; còn `CANCELLED` → gửi đúng 1 thư như email hiện có (không đổi nội dung). Huỷ chuỗi vẫn gửi ngay. Check-in và hoàn tác check-in không có email (email BR-02). API khởi động lại trong 45 giây → có thể mất thư (chấp nhận như ADR-0021) [Đề xuất Q5]. |
| BR-15 | **Real-time lưới giờ:** huỷ phát cập nhật như hiện có (realtime-slots BR-03); **hoàn tác huỷ thành công cũng phát** (khung bị giữ lại) sau commit. Check-in và hoàn tác check-in không phát (đơn vẫn giữ chỗ). Hoàn tác lỗi / không đổi gì → không phát. |
| BR-16 | **Lịch sử trạng thái:** mỗi lần huỷ, hoàn tác huỷ, check-in, hoàn tác check-in lưu: mã đơn, người làm, vai trò, thời điểm (UTC), trạng thái trước → sau, lý do huỷ (nếu có); không khoá ngoại tới `users` (ADR-0009, 0021). Chi tiết đơn của Quản lý hiện các dòng này trộn theo thời gian với lịch sử dời có sẵn ("Huỷ lúc 10:05 09/12/2026 bởi Quản lý …", "Hoàn tác huỷ lúc …"). Cách lưu do Tech Lead chốt [Đề xuất Q6]. |
| BR-17 | **Quyền, demo, giới hạn của hoàn tác:** API hoàn tác cùng vai trò và cùng chặn demo với thao tác gốc: hoàn tác huỷ hộ `ADMIN` (demo chỉ đơn của 4 tài khoản seed → 403 `DEMO_ACCOUNT_READONLY`); hoàn tác check-in `STAFF` / `ADMIN` theo cụm được gán; hoàn tác của khách `CUSTOMER`, chỉ đơn của mình (khác → 404). Hoàn tác **đếm chung bộ đếm** rate limit của thao tác gốc (huỷ hộ 30 / 15 phút / tài khoản; check-in theo limiter `/api/staff`; khách theo mức hiện có). |
| BR-18 | **View Transitions:** chỉ cho điều hướng giữa các trang trong `/admin/*`, `/staff/*`, `/account/*` [Đề xuất Q7]: thanh đầu trang và menu giữ nguyên, vùng `main` mờ dần ≤ **250 ms**. Chỉ là hiệu ứng thêm: trình duyệt không hỗ trợ → điều hướng thường; `prefers-reduced-motion: reduce` → không hiệu ứng. Không chặn nhập liệu, không làm chậm hiện skeleton, Back / Forward đúng; sau chuyển trang focus về `h1` của trang mới. Hiệu ứng nhỏ trong trang (thẻ đơn đổi trạng thái lạc quan) tôn trọng `prefers-reduced-motion`. |
| BR-19 | **Không ảnh hưởng trang công khai:** mã khung tìm nhanh và hiệu ứng chuyển trang là chunk riêng, chỉ tải trong layout `/admin`, `/staff`, `/account`; trang `/`, `/venues`, `/venues/[slug]` không thêm JavaScript, không đổi HTML server, metadata, JSON-LD; Lighthouse 4 hạng mục giữ ≥ 90. Mã khung tìm nhanh tải khi lần đầu mở (bấm phím / nút), không tải sẵn lúc vào trang. |
| BR-20 | **Hiển thị:** ngày `dd/MM/yyyy` kèm thứ, giờ 24h Asia/Ho_Chi_Minh, tiền `270.000 ₫`, SĐT `0901 234 567` qua `web/src/lib/format.ts`; trạng thái tiếng Việt theo my-account BR-04; lỗi tiếng Việt theo `error.code`, không hiện mã HTTP; 375px trước. |

**Ngoài phạm vi:** khung tìm nhanh cho Khách hàng / trang công khai; thực hiện huỷ, check-in, dời, xoá trực tiếp từ khung tìm nhanh; tìm toàn văn (lý do huỷ, ghi chú, công việc Kanban, tin chat); tìm bằng giọng nói / AI (bước 24); phím tắt khác ngoài Ctrl+K / Cmd+K (vd. `Ctrl+Z` để hoàn tác); hoàn tác huỷ chuỗi, ngừng khách, thao tác Kanban, bảng giá; "làm lại" sau hoàn tác; khôi phục đơn đã huỷ quá 30 giây; View Transitions cho trang công khai và hiệu ứng phần tử dùng chung giữa hai trang; real-time cho `/admin/bookings`, `/staff` (giữ làm mới 60 giây).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Bấm Huỷ / Check-in] --> B[Giao diện đổi ngay - lạc quan]
    B --> C{Máy chủ: quyền, demo, điều kiện thao tác}
    C -- 401 / 403 / 404 --> E[Khôi phục trạng thái cũ, báo lỗi theo mã]
    C -- 409 / 422 --> E2[Khôi phục, báo lỗi, tải lại dữ liệu]
    C -- 5xx / mất mạng --> E
    C -- OK --> D[Ghi đơn + lịch sử; huỷ: phát real-time, hẹn email 45 giây]
    D --> F[Toast + nút Hoàn tác 15 giây]
    F -- Hết 15 giây --> G[Toast đóng]
    G --> M{45 giây sau: đơn còn CANCELLED?}
    M -- Có --> N[Gửi 1 email huỷ]
    M -- Không, đã hoàn tác --> O[Không gửi]
    F -- Bấm Hoàn tác --> H{Đúng người, trong 30 giây, đơn chưa đổi tiếp?}
    H -- Không --> I[422 UNDO_NOT_AVAILABLE - giữ trạng thái sau thao tác]
    H -- Có, hoàn tác check-in --> J[Về CONFIRMED, xoá người / giờ check-in]
    H -- Có, hoàn tác huỷ --> K{Khoá sân FOR UPDATE: khung còn trống? hạn mức khách?}
    K -- Khung đã có đơn --> L[409 BOOKING_CONFLICT - đơn vẫn Đã huỷ]
    K -- Vượt hạn mức --> L2[422 BOOKING_LIMIT_REACHED / RECURRING_LIMIT_REACHED]
    K -- Được --> P[Về trạng thái trước, phát real-time, ghi lịch sử]
    P --> M
```

## 4. Câu hỏi mở

- [x] **Q1 – Khách hàng có dùng Ctrl+K không?** Đề xuất: **không** – khách có ít trang, đã có ô tìm sân ở trang chủ; tránh thêm JS cho khu vực công khai (BR-19). Phương án khác: khung rút gọn cho khách đã đăng nhập (Đơn của tôi, Hồ sơ, tìm cụm sân).
- [x] **Q2 – Một API tìm nhanh gộp mới hay gọi các API sẵn có?** Đề xuất: **API gộp mới** (BR-06): một yêu cầu mỗi lần gõ thay vì 3 (mức chung 300 yêu cầu / 15 phút / IP sẽ cạn nhanh khi gõ), phạm vi Nhân viên cần API mới vì Nhân viên không có API tìm đơn / khách, và che PII nằm ở một chỗ. Phương án khác: Quản lý gọi song song `GET /api/admin/bookings?id=`, `/api/admin/customers?q=`, `/api/admin/venues?q=`; Nhân viên chỉ lọc lịch hôm nay đã tải ở trình duyệt – không cần backend nhưng tốn yêu cầu hơn.
- [x] **Q3 – Lưu "Gần đây" ở đâu, có lưu khách không?** Đề xuất: `localStorage` theo mã người dùng, 5 mục, **không** lưu tên / SĐT / email khách, xoá khi đăng xuất (BR-07) – máy dùng chung ở quầy sân. Phương án khác: không có "Gần đây"; hoặc lưu ở máy chủ để đồng bộ giữa thiết bị.
- [x] **Q4 – Quản lý có tìm Nhân viên không?** Đề xuất: **có** thêm nhóm "Nhân viên" (họ tên / email / SĐT, dùng lại phạm vi people BR-09), 5 kết quả, mở `/admin/staff`. Phương án khác: chỉ 4 nhóm theo roadmap.
- [x] **Q5 – Email huỷ khi có hoàn tác.** Đề xuất: **gửi trễ 45 giây, quyết định từ DB** như bước 22 (BR-14), để khách không nhận thư "Đã huỷ" cho đơn đã hoàn tác. Hệ quả: email huỷ hộ / khách huỷ đến chậm ~45 giây; có thể mất thư nếu API khởi động lại đúng lúc. Phương án khác: gửi ngay như hiện tại, hoàn tác gửi thêm thư "Đơn đã được khôi phục" (2 thư).
- [x] **Q6 – Lịch sử thay đổi trạng thái.** Đề xuất: **có** (BR-16) – hoàn tác huỷ xoá lý do / người huỷ trên đơn nên cần nơi giữ dấu vết cho khiếu nại; Tech Lead chọn bảng mới hay mở rộng `booking_moves`. Phương án khác: không lưu, chỉ dựa cột hiện có (mất dấu vết khi hoàn tác).
- [x] **Q7 – View Transitions áp cho trang nào?** Đề xuất: chỉ `/admin/*`, `/staff/*`, `/account/*` (BR-18), không áp trang công khai để giữ Lighthouse / SEO. Phương án khác: thêm `/venues` → `/venues/[slug]` (ảnh cụm chuyển tiếp) – đẹp hơn cho portfolio nhưng phải đo lại Lighthouse.
- [x] **Q8 – Khách tự huỷ có hoàn tác không?** Đề xuất: **có, chỉ huỷ một đơn / một buổi** (US-05) – roadmap ghi "khi huỷ" chung, khách là người hay bấm nhầm nhất trên điện thoại; vẫn giữ hộp xác nhận huỷ hiện có. Phương án khác: chỉ Quản lý và Nhân viên (bỏ US-05, bỏ kiểm hạn mức khi hoàn tác).
- [x] **Q9 – Thời hạn hoàn tác.** Đề xuất: **15 giây trên giao diện, 30 giây ở máy chủ** cho mọi thao tác, giống bước 22 (`UNDO_MAX_MS`). Toast có thời hạn là giới hạn thời gian theo WCAG 2.2.1: chấp nhận vì hoàn tác chỉ là lối tắt – check-in nhầm thì Quản lý / Nhân viên vẫn báo được, huỷ nhầm thì khách đặt lại. Phương án khác: check-in cho 60 giây (nhân viên bận tay ở quầy).
- [x] **Q10 – Có bỏ hộp xác nhận khi đã có hoàn tác?** Đề xuất: **giữ** hộp xác nhận huỷ (Quản lý cần nhập lý do; khách cần thấy hạn huỷ) và **giữ** hộp xác nhận check-in hiện có. Phương án khác: check-in một chạm không xác nhận (nhanh hơn ở quầy) vì đã có hoàn tác.
- [x] **Q11 – Chia nhỏ phạm vi.** Đề xuất: giữ một slug `ux-power` nhưng làm và mở **3 Pull Request nối tiếp**: (1) cập nhật lạc quan + hoàn tác huỷ / check-in (có backend, rủi ro nhất: khoá, email trễ, lịch sử); (2) Ctrl+K + API tìm nhanh; (3) View Transitions (chỉ frontend, nhỏ). Mỗi phần nghiệm thu riêng. Phương án khác: tách thành 3 bước lộ trình (23a / 23b / 23c) có progress riêng; hoặc một PR duy nhất (khó review).

### Cập nhật 2026-12-09 theo câu hỏi QA (chủ dự án chọn "theo QA")
- [x] **QA-1:** Nhân viên demo tìm theo SĐT / email chỉ khớp khách seed (như Quản lý demo); liên hệ hiển thị đã che.
- [x] **QA-2:** "< 300 ms" của quick-search = trung vị 20 lần đo trên MySQL cục bộ với seed + 5.000 khách giả; trên CI chỉ cảnh báo, không fail.
- [x] **QA-3:** "≤ 250 ms" của View Transitions kiểm tĩnh `max(old, new) ≤ 250 ms` trong CSS; cảm nhận nghiệm thu bằng mắt.
- [x] **QA-4:** Mã đơn hiển thị `#000123` (`formatBookingCode`), theo design.
- [x] **QA-5:** Không đo Lighthouse ở máy; chủ dự án đo trên production sau deploy, 3 lần lấy trung vị, chỉ coi là lỗi khi trung vị < 90.
- [x] **QA-6:** Mã đơn vượt INT → tìm như chữ thường, kết quả rỗng hợp lệ, không 500.
