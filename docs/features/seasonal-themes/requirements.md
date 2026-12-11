# Yêu cầu: Chủ đề theo mùa (Quản lý cấu hình + trang trí)

- **Slug:** `seasonal-themes` · **Trạng thái:** Đã duyệt (chủ dự án, 2026-12-11), cập nhật lần 2 cùng ngày sau khi xem bản thiết kế Antigravity · **Màn hình:** `/admin/settings`, mục "Chủ đề theo mùa" (Q1); ảnh hưởng thanh điều hướng của mọi trang, Hero + SearchForm trang chủ, màn hình đặt sân thành công, linh vật Rái Cá
- **Nguồn:** chủ dự án chốt phương án C + trang trí cả trang mức nhẹ (2026-12-11); cùng ngày duyệt Q1–Q11, TQ-1–TQ-7 theo đề xuất và thêm mức độ thứ ba "Cả trang + hiệu ứng". Lần 2 (2026-12-11, sau khi xem `ui-design.md` + `noel-prototype.html`): chốt Q12, Q13; thêm Rái Cá đội mũ Santa (2D), pill Hero, viền kẹo gậy SearchForm, confetti đặt sân thành công; không tuyết ở `/admin`, `/staff`. Lần 3 (2026-12-11): bỏ nút tắt tuyết riêng; chế độ Sáng không có tuyết ở đâu cả (kể cả Hero); chốt Q14.
- **Đã có trên main (PR #87):** nút gạt Sáng / Tối `web/src/components/theme/theme-toggle.tsx` có trang trí Noel (cây thông, đèn, quà, tuyết) chỉ trong mùa; `web/src/lib/seasonal-theme.ts` với `activeSeason(now, seasons)` theo giờ VN và cấu hình cứng `DEFAULT_SEASONS` (Noel 1/12 → 6/1, vắt qua năm). Chức năng này thay cấu hình cứng bằng cấu hình do Quản lý chỉnh, giữ `DEFAULT_SEASONS` làm bản dự phòng.
- **Liên quan:** people BR-12 (tài khoản demo `DEMO_READONLY_EMAILS`), mục 6.1–6.3 `docs/plan.md` (SEO / trang tĩnh, mobile, tương phản, Lighthouse ≥ 90), ADR-0025.
- **Nguồn thiết kế:** Antigravity – `ui-design.md` và `noel-prototype.html` ngay trong `docs/features/seasonal-themes/`; quy tắc xem BR-13. Bước Figma bỏ qua cho chức năng này.

**Cách gọi mức độ:** requirements giữ 3 mức `Chỉ nút gạt` / `Cả trang` / `Cả trang + hiệu ứng`; "Tắt" là **chế độ** (mode OFF), không phải mức độ. Mức "Cả trang" trong bản mẫu Antigravity tương ứng mức **`Cả trang + hiệu ứng`** ở tài liệu này.

## 1. User story và tiêu chí chấp nhận

### US-01: Xem và chỉnh cấu hình chủ đề theo mùa
**Là** Quản lý, **tôi muốn** xem và chỉnh chế độ, mức độ, khoảng ngày của từng chủ đề theo mùa trong `/admin` **để** tự quyết khi nào web mặc "áo Noel" mà không cần sửa code.

- **AC-01.1** Given đã đăng nhập Quản lý When mở `/admin/settings` Then thấy danh sách chủ đề (hiện chỉ "Noel"), mỗi chủ đề có: chế độ (Tự động theo lịch / Luôn bật / Tắt), mức độ (Chỉ nút gạt / Cả trang / Cả trang + hiệu ứng), ngày bắt đầu và ngày kết thúc dạng `dd/MM` (không có năm), dòng trạng thái hiện tại theo giờ VN ("Đang hiện từ 01/12 đến 06/01" / "Chưa tới mùa, bắt đầu 01/12" / "Đang tắt"), người và thời điểm sửa gần nhất `dd/MM/yyyy HH:mm` (Q5).
- **AC-01.2** Given Noel đang "Tự động", 01/12 → 06/01 When đổi ngày kết thúc thành 10/01 và bấm "Lưu" Then báo "Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút"; tab của Quản lý áp cấu hình mới ngay (TQ-5); người xem khác thấy thay đổi trong khoảng **5** phút (BR-06, TQ-1).
- **AC-01.3** (khoảng ngày vắt qua năm) Ngày kết thúc trước ngày bắt đầu (vd 15/12 → 06/01) được nhận và hiểu là vắt qua năm mới; dòng trạng thái ghi rõ "từ 15/12 đến 06/01 năm sau".
- **AC-01.4** (dữ liệu sai) Ngày không tồn tại (31/02, 29/02, 00/12), chế độ / mức độ ngoài danh sách, khoảng dài quá **62** ngày (BR-03) → báo lỗi dưới trường, ví dụ "Ngày không hợp lệ", "Khoảng hiện chủ đề tối đa 62 ngày", không lưu. Chế độ "Luôn bật" / "Tắt" vẫn phải giữ khoảng ngày hợp lệ (để chuyển về "Tự động" không mất cấu hình).
- **AC-01.5** (không có quyền) Chưa đăng nhập → chuyển tới `/login`; Khách hàng / Nhân viên mở `/admin/settings` hoặc gọi API sửa → 403 "Bạn không có quyền thực hiện thao tác này", không lưu.
- **AC-01.6** (demo) Quản lý demo (people BR-12) vẫn xem được màn hình và dùng được "Xem trước" (US-03); bấm "Lưu" → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này", cấu hình không đổi (Q6).
- **AC-01.7** (sửa cùng lúc) Hai Quản lý cùng sửa: người lưu sau dựa trên bản cũ → "Cấu hình vừa được người khác thay đổi, vui lòng tải lại" (`SEASONAL_THEME_CHANGED`), không ghi đè (Q7).
- **AC-01.8** Màn hình có đủ 4 trạng thái (tải – skeleton, lỗi + "Thử lại", rỗng – "Chưa có chủ đề nào", có dữ liệu); dùng được ở 375px, mọi trường có `label`, dùng được bằng bàn phím.
- **AC-01.9** (mức độ thứ ba) Given đang chỉnh Noel When chọn mức "Cả trang + hiệu ứng" Then dưới lựa chọn có mô tả ngắn "Gồm Cả trang, thêm màu Noel đậm, tuyết rơi toàn trang khi xem ở chế độ Tối (trang khách) và pháo giấy khi đặt sân thành công. Chế độ Sáng hoặc người bật giảm chuyển động sẽ không thấy tuyết"; bấm "Lưu" thì lưu được như hai mức kia. "Khôi phục mặc định" chỉ điền lại form theo mặc định (mức "Chỉ nút gạt"), phải bấm "Lưu" mới có hiệu lực (TQ-6).

### US-02: Khách xem trang có chủ đề đúng mùa, không nháy
**Là** Khách hàng (kể cả chưa đăng nhập), **tôi muốn** thấy trang trí Noel đúng thời gian Quản lý đã đặt, xuất hiện ngay khi trang hiện **để** cảm nhận không khí lễ hội mà không bị giật hình hay khó dùng.

- **AC-02.1** Given Noel "Tự động" 01/12 → 06/01, mức "Chỉ nút gạt" When mở bất kỳ trang nào vào 24/12 (giờ VN) Then chỉ nút gạt Sáng / Tối có trang trí Noel (như PR #87); phần còn lại của trang giữ nguyên.
- **AC-02.2** Given mức "Cả trang" When mở trang trong mùa Then ngoài nút gạt còn có (BR-08): điểm nhấn màu đỏ / xanh thông ở chi tiết nhỏ, mũ Noel trên logo, dây đèn dưới thanh điều hướng, pill Giáng Sinh trong Hero trang chủ, viền kẹo gậy ở mép trên SearchForm trang chủ, Rái Cá đội mũ Santa + khăn quàng (AC-02.13). Bố cục 5 màn hình chính không đổi (theo Figma); `--primary`, màu thương hiệu và màu trạng thái không đổi; không có tuyết, không có confetti.
- **AC-02.3** (không nháy) Trong mùa, `<html data-season="noel">` (và mức độ) có sẵn **trước** khi trang hiện lần đầu; không có khung hình nào hiện bản thường rồi mới đổi sang bản Noel, kể cả trang công khai tĩnh / ISR (BR-07). Riêng trình duyệt không hỗ trợ chặn vẽ chờ CSS (Firefox), ở lần tải đầu chưa có bộ nhớ đệm, phần trang trí nặng (mũ, dây đèn, tuyết) được phép hiện trễ một nhịp, không đổi bố cục (TQ-3); màu nhấn / màu đậm không được nháy (BR-09).
- **AC-02.4** Given ngoài mùa (vd 15/03) hoặc chế độ "Tắt" Then không có `data-season`; tab Network không có file CSS, SVG hay script nào của chủ đề (BR-09); mũ / khăn của Rái Cá, pill Hero, viền kẹo gậy không hiện. Phần CSS nhỏ trong `globals.css`, trang trí nút gạt và nhóm SVG mũ / khăn trong Rái Cá có sẵn trong bundle chung là được phép (BR-09, TQ-7). Given "Luôn bật" Then hiện cả ngoài khoảng ngày.
- **AC-02.5** (biên ngày) Với khoảng 01/12 → 06/01: 30/11 23:59 giờ VN → chưa hiện; 01/12 00:00 → hiện; 06/01 23:59 → hiện; 07/01 00:00 → không hiện (BR-02).
- **AC-02.6** (API lỗi) API cấu hình lỗi / quá thời gian / trả dữ liệu sai dạng → dùng cấu hình mặc định trong code (BR-06); thanh điều hướng, nút gạt và trang vẫn hiển thị bình thường, không có thông báo lỗi nào cho khách.
- **AC-02.7** (trợ năng) Bật `prefers-reduced-motion` → mọi hoạt ảnh trang trí dừng (đèn không nhấp nháy, tuyết trên nút gạt không rơi), vẫn giữ hình tĩnh; tuyết và confetti tắt hẳn (AC-02.9, AC-02.14). Trang trí là hình trang trí (`aria-hidden`), không nhận click, không che chữ hay nút nào; ở 375px không gây thanh cuộn ngang.
- **AC-02.8** (mức "Cả trang + hiệu ứng") Given mức "Cả trang + hiệu ứng" When mở trang trong mùa Then có đủ mọi thứ của "Cả trang" (AC-02.2) **cộng**: màu Noel đậm (BR-12) ở cả Sáng và Tối, mọi khu vực; tuyết theo BR-11:
  - chế độ **Tối**, khu khách, không bật giảm chuyển động → tuyết rơi toàn trang;
  - chế độ **Sáng** → **không** có tuyết ở bất kỳ đâu (kể cả Hero trang chủ);
  - `/admin`, `/staff` (cả Sáng và Tối) → **không** có tuyết;
  - đổi Sáng ↔ Tối bằng nút gạt → tuyết bật / tắt theo ngay, không cần tải lại trang (nút gạt chính là công tắc tắt tuyết – WCAG 2.2.2, BR-11);
  - mũ logo, dây đèn, pill, viền kẹo gậy, màu Noel, Rái Cá đội mũ vẫn hiện ở cả Sáng và Tối, mọi khu vực;
  - confetti khi đặt sân thành công (AC-02.14).
- **AC-02.9** (tuyết) Tuyết chỉ hiện khi đủ 4 điều kiện: mức "Cả trang + hiệu ứng" + chế độ Tối + khu khách + không bật `prefers-reduced-motion` (BR-11). Khi có tuyết: tổng số bông tuyết trên màn hình không vượt **50** (màn hình > 640px) / **25** (≤ 640px) (BR-11); click / chạm vào nút, link, ô nhập nằm dưới tuyết vẫn hoạt động; trình đọc màn hình không đọc tuyết (`aria-hidden`); chuyển sang tab khác thì tuyết dừng, quay lại thì chạy tiếp; bật `prefers-reduced-motion` → không có bông tuyết nào (không hiện tĩnh), không tải script tuyết; ở 375px không có thanh cuộn ngang; CLS không tăng so với khi tắt chủ đề. Ở mức "Chỉ nút gạt" / "Cả trang" hoặc ngoài mùa → không tải tài nguyên tuyết.
- **AC-02.10** (màu đậm) Ở mức "Cả trang + hiệu ứng": các biến màu Noel theo bảng token `ui-design.md` mục 3 (`--turf`, `--background` / `--card` tối, `--season-accent`, `--season-accent-soft`, `--season-gold`…) được áp cho Sáng và Tối. **Không đổi**: `--primary` (nút chính, link, focus ring vẫn xanh – Q13), thông báo lỗi / thành công / cảnh báo, nhãn trạng thái đơn đặt sân, màu cột Kanban, màu ngữ nghĩa trong biểu đồ (nếu có). Đỏ (`--season-accent`) chỉ dùng cho pill, ribbon, viền nhấn, không dùng cho nút chính. Mọi cặp chữ / nền đạt WCAG AA (4.5:1 chữ thường, 3:1 chữ lớn và thành phần giao diện), kiểm ở cả Sáng và Tối. Ngoài mùa / mức khác: màu gốc giữ nguyên y như trước chức năng này.
- **AC-02.11** (hiệu năng) Lighthouse trang chủ và `/venues/[slug]` ≥ **90** cả 4 hạng mục, đo khi Noel bật mức "Cả trang" **và** khi bật mức "Cả trang + hiệu ứng" ở **cả** chế độ Sáng và Tối (BR-09).
- **AC-02.12** (trang trí trang chủ) Given mức "Cả trang" trở lên, trong mùa When mở `/` Then trong Hero có pill Giáng Sinh và SearchForm có viền kẹo gậy mảnh ở mép trên (BR-08); cấu trúc form, vị trí trường, chiều cao Hero không đổi (CLS không tăng); pill đạt tương phản AA; ở 375px không tràn ngang. Given mức "Chỉ nút gạt" hoặc ngoài mùa Then không có pill, không có viền kẹo gậy.
- **AC-02.13** (Rái Cá Noel) Given mức "Cả trang" trở lên, trong mùa Then huy hiệu tĩnh `OtterBadge` và bản 2.5D `OtterFlat` có mũ Santa + khăn quàng đỏ vẽ bằng SVG; kích thước nút nổi và khung chat không đổi; mũ / khăn `aria-hidden`, không che nút đóng / ô nhập chat. Ngoài mùa, chế độ "Tắt" hoặc mức "Chỉ nút gạt" → không có mũ / khăn. Mô hình 3D `OtterModel` không đổi (ngoài phạm vi).
- **AC-02.14** (confetti) Given mức "Cả trang + hiệu ứng", trong mùa When Khách hàng đặt sân thành công và màn hình hoàn tất hiện ra Then bắn pháo giấy **đúng một lần**, kéo dài ≈ **1,8** giây rồi gỡ khỏi DOM; không lặp lại khi ở yên trên màn hình; không che mã QR (QR vẫn quét / bấm được trong lúc bắn); `aria-hidden`, `pointer-events: none`; áp cho cả đặt một lần và đặt định kỳ thành công, ở cả Sáng và Tối. Given đã bắn cho đơn đó When tải lại (F5) hoặc quay lại màn hình hoàn tất trong cùng tab Then **không** bắn lại (mỗi đơn một lần trong tab – Q14). Given API báo đơn đã có sẵn (không tạo đơn mới) Then không bắn. Given `prefers-reduced-motion` Then không bắn, không tải script confetti. Given mức "Chỉ nút gạt" / "Cả trang", ngoài mùa hoặc đặt sân lỗi (vd 409 `BOOKING_CONFLICT`) Then không có confetti.

### US-03: Xem trước chủ đề cho riêng mình
**Là** Quản lý, **tôi muốn** bật thử một chủ đề với một mức độ trên trình duyệt của mình **để** kiểm tra hình thức trước khi áp dụng cho mọi người.

- **AC-03.1** Given ngoài mùa When bấm "Xem trước" Noel mức "Cả trang" (hoặc "Cả trang + hiệu ứng") Then trình duyệt của tôi hiện Noel đúng mức đó trên mọi trang tôi mở trong tab này; thanh nhỏ cố định "Đang xem trước chủ đề Noel · Tắt xem trước" hiện ở mọi trang. Cấu hình trên máy chủ không đổi.
- **AC-03.2** Given tôi đang xem trước When người khác (hoặc tôi ở tab / trình duyệt khác) mở web Then không thấy Noel (xem trước chỉ ở tab đang bật, Q4).
- **AC-03.3** When bấm "Tắt xem trước", đăng xuất, hoặc đóng tab (Q4) Then trở về theo cấu hình thật.
- **AC-03.4** (không có quyền) Khách hàng / Nhân viên không thấy nút "Xem trước"; không có tham số URL nào bật được xem trước. Người tự sửa dữ liệu trình duyệt để bật Noel chỉ đổi hình trên máy họ, không ảnh hưởng ai (chấp nhận, BR-05).
- **AC-03.5** Xem trước dùng được khi cấu hình đang có thay đổi chưa lưu: xem trước theo mức độ đang chọn trên form, không theo khoảng ngày (luôn hiện khi đang xem trước).

### US-04: Thêm chủ đề mới sau này mà không đổi màn hình
**Là** Quản lý, **tôi muốn** khi dự án thêm chủ đề mới (ví dụ Tết) thì nó tự có trong màn hình cài đặt với cùng các lựa chọn **để** quản lý mọi chủ đề ở một chỗ.

- **AC-04.1** Given lập trình viên thêm chủ đề "tet" theo hướng dẫn 3 bước (danh mục API + tài nguyên CSS / hình + danh mục web, kèm khoảng ngày mặc định – TQ-4) When Quản lý mở `/admin/settings` Then thấy "Tết" với chế độ, 3 mức độ, khoảng ngày mặc định; không cần sửa màn hình hay API.
- **AC-04.2** (trùng khoảng) Hai chủ đề cùng đang hiện (khoảng ngày chồng nhau hoặc một cái "Luôn bật") → chỉ hiện **một** chủ đề theo thứ tự ưu tiên trong BR-04; màn hình cài đặt cảnh báo "Noel và Tết trùng ngày 25/01–30/01, chỉ Noel được hiện" (vẫn cho lưu).
- **AC-04.3** Chủ đề có trong DB nhưng code không còn hỗ trợ (đã gỡ CSS) → bỏ qua, không hiện, không lỗi.

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Chủ đề hỗ trợ** khai báo trong code (mã, tên hiển thị, khoảng ngày mặc định, thứ tự ưu tiên). Hiện chỉ có `noel` ("Noel", 01/12 → 06/01, ưu tiên 1). Quản lý không tạo / xoá chủ đề, chỉ chỉnh cấu hình của chủ đề có sẵn. Mã chủ đề chỉ gồm chữ thường a–z và `-`. Thêm chủ đề cần sửa danh mục ở API và web theo hướng dẫn 3 bước (TQ-4). |
| BR-02 | **Chế độ:** `Tự động theo lịch` (mặc định) – hiện từ **00:00** ngày bắt đầu đến **23:59:59** ngày kết thúc theo giờ Asia/Ho_Chi_Minh, lặp lại mỗi năm; `Luôn bật` – hiện bất kể ngày; `Tắt` – không hiện (đây là "Tắt" duy nhất; không có mức độ "Tắt"). Ngày "hôm nay" tính theo đồng hồ trình duyệt quy đổi về giờ VN (trang tĩnh không biết giờ người xem); đồng hồ máy sai thì hiện sai, chấp nhận (Q11). |
| BR-03 | **Khoảng ngày:** ngày / tháng không có năm, phải là ngày có thật trong năm thường (không nhận 29/02). Ngày kết thúc trước ngày bắt đầu = vắt qua năm mới. Độ dài tính cả hai đầu từ **1** đến **62** ngày (Q3). Ngày bắt đầu = ngày kết thúc là 1 ngày. |
| BR-04 | **Mức độ** (3 mức, mỗi mức bao gồm mức trước): `Chỉ nút gạt` (mặc định, đúng như PR #87) → `Cả trang` (nút gạt + trang trí BR-08 mục 1–6) → `Cả trang + hiệu ứng` (Cả trang + màu đậm BR-12 + tuyết BR-11 – chỉ chế độ Tối, khu khách + confetti BR-15). Mức "Cả trang" trong bản mẫu Antigravity = `Cả trang + hiệu ứng`. **Ưu tiên khi trùng:** tại một thời điểm chỉ hiện tối đa 1 chủ đề: `Luôn bật` thắng `Tự động`; cùng chế độ thì chủ đề có số ưu tiên nhỏ hơn thắng. |
| BR-05 | **Quyền:** chỉ Quản lý xem màn hình cài đặt và sửa cấu hình (kiểm ở API, không chỉ ở giao diện). Quản lý demo (people BR-12) chỉ xem và xem trước, lưu → 403 `DEMO_ACCOUNT_READONLY` (Q6). Xem trước chỉ là trạng thái trên tab trình duyệt của người đang xem, xoá khi đóng tab hoặc đăng xuất, không gửi lên máy chủ (Q4); chỉ giao diện `/admin` có nút bật, không có tham số URL; tự bật bằng cách sửa dữ liệu trình duyệt chỉ đổi hình trên máy đó (không phải lỗ hổng vì chỉ là trang trí). |
| BR-06 | **API công khai đọc cấu hình:** không cần đăng nhập, chỉ trả mã chủ đề, chế độ, mức độ, ngày bắt đầu, ngày kết thúc, thứ tự ưu tiên – không trả người sửa, thời điểm sửa. Sau khi Quản lý lưu, người xem khác thấy thay đổi trong **khoảng 5** phút (Q9); trang ISR `/venues/[slug]` tệ nhất ≈ **6** phút, chấp nhận (TQ-1); trang tĩnh khác thành ISR 60 giây, chấp nhận (TQ-2). Tab của Quản lý vừa lưu áp ngay (TQ-5). API lỗi, quá **3** giây, hoặc dữ liệu sai dạng → dùng cấu hình mặc định trong code (`DEFAULT_SEASONS`: Noel tự động 01/12 → 06/01, mức Chỉ nút gạt – Q10). Thanh điều hướng và nút gạt không bao giờ hỏng vì lỗi cấu hình. API sửa dùng rate limit chung của route admin. |
| BR-07 | **Không nháy, trang vẫn tĩnh:** khi có chủ đề đang hiện, `<html>` được gắn `data-season="<mã>"` và mức độ **trước** lần vẽ đầu (script nhỏ trong `<head>` như script chế độ tối hiện có). Trang công khai `/`, `/venues`, `/venues/[slug]` vẫn là Server Component tĩnh / ISR; không đọc cookie hay header theo người xem để chọn chủ đề. Cách làm theo ADR-0025 / design.md. Ngoại lệ chấp nhận: Firefox lần đầu có thể hiện trang trí nặng trễ một nhịp (TQ-3). |
| BR-08 | **Trang trí theo mức độ.** Mức `Cả trang` – lớp trang trí CSS / SVG, **không đổi bố cục** (Figma vẫn là bản chính cho bố cục 5 màn hình chính): (1) điểm nhấn màu đỏ / xanh thông ở chi tiết nhỏ (viền, gạch chân mục đang chọn trên nav, biểu tượng); (2) mũ Noel trên logo; (3) dây đèn mảnh dưới thanh điều hướng; (4) pill Giáng Sinh trong Hero trang chủ; (5) viền kẹo gậy 3px ở mép trên SearchForm trang chủ; (6) Rái Cá Noel – mũ Santa + khăn quàng SVG cho `OtterBadge` và `OtterFlat`, ẩn ngoài mùa (không làm `OtterModel` 3D). Không đổi `--primary`, màu báo lỗi / thành công / cảnh báo. Mức `Cả trang + hiệu ứng` – (1)–(6) cộng (7) **màu đậm** BR-12; (8) **tuyết** BR-11; (9) **confetti** BR-15. Mọi trang trí (1)–(7) và (9) – màu, mũ logo, dây đèn, pill, viền kẹo gậy, Rái Cá đội mũ, confetti – áp cho cả Sáng và Tối theo mức; (1)–(7) áp mọi khu vực (khách, `/staff`, `/admin`) (Q8). Riêng tuyết (8) **chỉ** ở chế độ Tối, khu khách (BR-11); chế độ Sáng không có tuyết ở đâu cả. |
| BR-09 | **Hiệu năng và trợ năng.** Tài nguyên chủ đề chia 2 loại: (a) **phần nhỏ** – biến màu + keyframes của chủ đề, tổng ≈ **1–2 KB** chưa nén, được nằm trong `globals.css` quanh năm, chỉ có tác dụng dưới selector `html[data-season=...]` (để màu không nháy); trang trí nút gạt PR #87 và nhóm SVG mũ / khăn trong Rái Cá nằm trong bundle chung (TQ-7); (b) **phần nặng** – SVG mũ logo, dây đèn, bông tuyết, CSS trang trí, script tuyết, script confetti – chỉ tải khi chủ đề đang hiện (hoặc đang xem trước) **và** đúng mức độ cần nó (tuyết, confetti chỉ ở `Cả trang + hiệu ứng`). Ưu tiên CSS + SVG, không thư viện hoạt ảnh mới. Lighthouse trang chủ và chi tiết sân ≥ **90** cả 4 hạng mục, đo khi Noel bật mức `Cả trang` và mức `Cả trang + hiệu ứng`, ở cả Sáng và Tối. Chữ và nút đạt **WCAG AA** (4.5:1 chữ thường, 3:1 chữ lớn / thành phần giao diện) ở cả Sáng và Tối. `prefers-reduced-motion: reduce` → không hoạt ảnh. Trang trí `aria-hidden`, `pointer-events: none`, không che nội dung / nút, không gây cuộn ngang ở **375**px, không thay đổi bố cục (CLS không tăng). |
| BR-10 | **Lưu cấu hình:** mỗi chủ đề lưu chế độ, mức độ, khoảng ngày, người sửa và thời điểm sửa gần nhất, không có bảng lịch sử (Q5). Chủ đề chưa có cấu hình trong DB dùng mặc định trong code. Lưu khi người khác vừa lưu → `SEASONAL_THEME_CHANGED`, không ghi đè (Q7). "Khôi phục mặc định" chỉ điền lại form, không có API xoá (TQ-6). |
| BR-11 | **Tuyết rơi toàn trang** chỉ hiện khi đủ **cả 4** điều kiện: mức `Cả trang + hiệu ứng` (trong mùa hoặc đang xem trước) + chế độ **Tối** + khu khách (không ở `/admin`, `/staff`) + không bật `prefers-reduced-motion`. Chế độ **Sáng**: **không** có tuyết ở bất kỳ đâu, kể cả Hero trang chủ. Đổi Sáng ↔ Tối thì tuyết bật / tắt theo ngay, không tải lại trang. **WCAG 2.2.2 (dừng chuyển động):** người xem dừng tuyết bằng cách đổi sang Sáng (nút gạt Sáng / Tối đóng vai công tắc tắt tuyết) hoặc bật giảm chuyển động trong hệ điều hành; không có nút tắt tuyết riêng. Tổng số bông trên màn hình tối đa **50** (màn hình > 640px), **25** (≤ 640px) (Q12; bản thiết kế dùng 42 / ~20–24, nằm trong giới hạn). Làm bằng CSS hoặc canvas nhẹ; lớp tuyết `pointer-events: none`, `aria-hidden`; dừng khi tab ẩn (`document.hidden`); `prefers-reduced-motion: reduce` → tắt hẳn, không vẽ và không tải script tuyết; chỉ tải khi đang ở mức này và đang cần vẽ; không che nội dung đọc được (bông nhỏ, trong mờ, không chồng nền đặc lên chữ); không gây cuộn ngang ở 375px; không làm tăng CLS. |
| BR-12 | **Màu đậm** (chỉ mức `Cả trang + hiệu ứng`): dùng bảng token trong `ui-design.md` mục 3 – `--turf`, `--background` / `--card` / `--foreground` bản tối, `--season-accent`, `--season-accent-soft`, `--season-gold`… – viết riêng cho Sáng và Tối, **chỉ** ghi đè dưới `html[data-season="noel"][data-season-scope=...]`; **không** sửa giá trị màu gốc trong theme. **Giữ nguyên** `--primary` (nút chính xanh, Q13) và màu trạng thái: lỗi, thành công, cảnh báo, nhãn trạng thái đơn đặt sân, cột Kanban, màu ngữ nghĩa trong biểu đồ (nếu có). Đỏ (`--season-accent`) chỉ dùng cho điểm nhấn (pill, ribbon, viền), không cho nút chính. Mọi cặp chữ / nền dùng màu mới đạt WCAG AA. |
| BR-13 | **Nguồn thiết kế:** Antigravity – `docs/features/seasonal-themes/ui-design.md` (bản chính cho lớp trang trí theo mùa: token màu, SVG mũ / dây đèn / Rái Cá, tuyết, pill, viền kẹo gậy, confetti, bố cục `/admin/settings`) và `noel-prototype.html` (mẫu tương tác) cùng thư mục; không có thư mục `design/`. Figma vẫn là bản chính cho **bố cục** 5 màn hình chính; trang trí không được đổi bố cục đó. HTML/CSS mẫu chỉ để tham khảo, code thật viết theo quy ước dự án. Mâu thuẫn với tài liệu này thì **tài liệu này thắng** (vd bản mẫu gọi mức "Cả trang" = `Cả trang + hiệu ứng`; bản mẫu có Rái Cá 3D – ngoài phạm vi). Hình: SVG vài KB mỗi file, ảnh bitmap < **100** KB, tự vẽ, không dùng nhân vật / logo của thương hiệu khác. |
| BR-15 | **Confetti đặt sân thành công** (chỉ mức `Cả trang + hiệu ứng`, trong mùa hoặc đang xem trước): bắn ở màn hình hoàn tất đặt sân của Khách hàng, **đúng 1 lần** mỗi đơn mới tạo thành công (đặt một lần hoặc đặt định kỳ), ≈ **1,8** giây rồi gỡ khỏi DOM; không lặp; tải lại / quay lại màn hình hoàn tất trong cùng tab → không bắn lại (Q14); API báo đơn đã có sẵn (không tạo đơn mới) → không bắn; không che mã QR; `aria-hidden`, `pointer-events: none`; ở cả Sáng và Tối; `prefers-reduced-motion: reduce` → không bắn, không tải script. Chỉ tải script khi cần bắn; ưu tiên CSS / canvas tự viết, không thêm thư viện. |

**Ngoài phạm vi:** Rái Cá 3D (`OtterModel`) đội mũ / quàng khăn (PR sau), banner Noel trang chủ, nhạc / âm thanh, chủ đề Tết (chỉ chuẩn bị cách thêm), Quản lý tải hình / CSS lên, chủ đề theo từng cụm sân hay từng người dùng, người xem tự chọn mức độ riêng, **nút tắt tuyết riêng** cho người xem (không cần: nút gạt Sáng / Tối đóng vai công tắc tắt tuyết vì Sáng không có tuyết, và bật giảm chuyển động trong hệ điều hành cũng tắt tuyết – đủ WCAG 2.2.2), lịch theo năm cụ thể (vd chỉ năm 2027), email theo mùa, lịch sử thay đổi đầy đủ.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    subgraph QL[Quản lý chỉnh cấu hình]
        A[Mở /admin/settings] --> B{Đã đăng nhập?}
        B -- Chưa --> B1[Chuyển tới /login]
        B -- Rồi --> C{Vai trò Quản lý?}
        C -- Không --> C1[403: Bạn không có quyền thực hiện thao tác này]
        C -- Có --> D{Bấm Xem trước hay Lưu?}
        D -- Xem trước --> P[Bật chủ đề theo mức trên form, chỉ trong tab này + thanh Đang xem trước]
        D -- Lưu --> E{Tài khoản demo?}
        E -- Có --> E1[403 DEMO_ACCOUNT_READONLY, không lưu]
        E -- Không --> F{Chế độ, mức độ, ngày hợp lệ, khoảng 1–62 ngày?}
        F -- Không --> F1[Lỗi dưới trường, không lưu]
        F -- Có --> G{Có người vừa lưu trước?}
        G -- Có --> G1[SEASONAL_THEME_CHANGED: tải lại]
        G -- Không --> H[Lưu, áp ngay cho tab này; người khác thấy trong khoảng 5 phút]
    end

    subgraph KH[Người xem mở trang bất kỳ]
        K[Script trong head chạy trước lần vẽ đầu] --> L{Đang xem trước?}
        L -- Có --> S[Gắn data-season + mức độ theo xem trước]
        L -- Không --> M{Có cấu hình hợp lệ nhúng trong trang?}
        M -- Không --> M1[Dùng DEFAULT_SEASONS trong code]
        M -- Có --> N[Dùng cấu hình từ API]
        M1 --> O{Có chủ đề Luôn bật, hoặc Tự động và hôm nay giờ VN trong khoảng?}
        N --> O
        O -- Không / chế độ Tắt --> O1[Trang thường, không tải tài nguyên nặng của chủ đề]
        O -- Có, chọn 1 theo ưu tiên --> S
        S --> T{Mức độ?}
        T -- Chỉ nút gạt --> T1[Trang trí trên nút gạt]
        T -- Cả trang --> T2[Nút gạt + màu nhấn + mũ logo + dây đèn + pill Hero + viền kẹo gậy + Rái Cá đội mũ]
        T -- Cả trang + hiệu ứng --> T3[Như Cả trang + màu đậm theo token, giữ --primary và màu trạng thái]
        T3 --> RM{prefers-reduced-motion?}
        RM -- Có --> NS[Không tuyết, không tải script tuyết]
        RM -- Không --> Z{Khu /admin hoặc /staff?}
        Z -- Có --> NS
        Z -- Không --> DK{Chế độ Tối?}
        DK -- Không, Sáng --> NS
        DK -- Có --> SW[Tuyết toàn trang tối đa 50 / 25 bông, dừng khi tab ẩn]
        SW -. Người xem đổi sang Sáng .-> NS
        T3 --> CF{Đặt sân thành công và không giảm chuyển động?}
        CF -- Có --> CF0{Đơn mới, chưa bắn cho đơn này trong tab?}
        CF0 -- Có --> CF1[Confetti 1 lần ~1,8 giây rồi gỡ, không che QR]
        CF0 -- "Không (tải lại, quay lại, đơn có sẵn)" --> CF2
        CF -- Không --> CF2[Không confetti]
        T1 --> R{prefers-reduced-motion?}
        T2 --> R
        R -- Có --> R1[Giữ hình tĩnh, tắt hoạt ảnh]
        R -- Không --> R2[Có hoạt ảnh nhẹ]
    end
```

## 4. Câu hỏi mở

Chủ dự án "đồng ý đề xuất" toàn bộ ngày 2026-12-11; đề xuất được giữ làm câu trả lời.

- [x] **Q1 – Đường dẫn và vị trí màn hình:** Đã chốt – trang mới `/admin/settings` (mục "Chủ đề theo mùa", sau này chứa thêm cài đặt chung), có mục "Cài đặt" trong menu admin.
- [x] **Q2 – Nguồn thiết kế giao diện:** Đã chốt – Antigravity; nguồn là `ui-design.md` + `noel-prototype.html` ngay trong `docs/features/seasonal-themes/` (không có thư mục `design/`); `ui-design.md` là bản chính cho lớp trang trí theo mùa, Figma vẫn là bản chính cho bố cục 5 màn hình chính; bước Figma của chức năng này **bỏ qua**; mâu thuẫn thì tài liệu này thắng (BR-13).
- [x] **Q3 – Giới hạn khoảng ngày:** Đã chốt – 1–62 ngày.
- [x] **Q4 – Xem trước lưu ở đâu, kéo dài bao lâu:** Đã chốt – lưu trên trình duyệt theo **tab** (mất khi đóng tab), xoá khi đăng xuất; không lưu máy chủ.
- [x] **Q5 – Lịch sử thay đổi:** Đã chốt – chỉ lưu người sửa + thời điểm sửa gần nhất, không có bảng lịch sử.
- [x] **Q6 – Tài khoản demo:** Đã chốt – Quản lý demo chỉ xem + xem trước, lưu → 403 `DEMO_ACCOUNT_READONLY`.
- [x] **Q7 – Hai Quản lý sửa cùng lúc:** Đã chốt – báo `SEASONAL_THEME_CHANGED` và bắt tải lại (giống Kanban `TASK_CHANGED`).
- [x] **Q8 – Phạm vi trang trí:** Đã chốt – áp cho mọi khu vực có thanh điều hướng chung (khách, `/staff`, `/admin`); riêng tuyết toàn trang **không** áp ở `/admin`, `/staff` (chốt 2026-12-11 lần 2, BR-11).
- [x] **Q9 – Thời gian lưu đệm:** Đã chốt – khoảng 5 phút (xem TQ-1 cho trang ISR).
- [x] **Q10 – Mặc định khi chưa ai cấu hình:** Đã chốt – Noel "Tự động" 01/12 → 06/01 mức "Chỉ nút gạt".
- [x] **Q11 – Đồng hồ máy người xem lệch:** Đã chốt – hiện theo đồng hồ máy, không lấy giờ máy chủ.
- [x] **Q12 – Số bông tuyết tối đa:** Đã chốt (2026-12-11) – tối đa **50** bông (> 640px) / **25** bông (≤ 640px); bản thiết kế dùng 42 / ~20–24, nằm trong giới hạn (BR-11).
- [x] **Q13 – Màu nút chính khi bật màu đậm:** Đã chốt (2026-12-11) – `--primary` **không đổi** (nút chính giữ xanh); đỏ chỉ là điểm nhấn (pill, ribbon, viền) qua `--season-accent` (BR-12).

**Câu hỏi kỹ thuật của Tech Lead (chi tiết ở `design.md` mục 8.2)** – đã chốt theo đề xuất:

- [x] **TQ-1:** chấp nhận "khoảng 5 phút"; trang ISR `/venues/[slug]` tệ nhất ≈ 6 phút. Revalidate theo yêu cầu để sau, chung với ADR-0006.
- [x] **TQ-2:** chấp nhận trang tĩnh (`/login`, `/register`, trang pháp lý, `/offline`) thành ISR 60 giây.
- [x] **TQ-3:** chấp nhận Firefox lần đầu có thể hiện trang trí nặng trễ một nhịp. (Lưu ý: BR-09 nay cho phép biến màu + keyframes nằm trong `globals.css`, nên màu nhấn / màu đậm không nháy ở mọi trình duyệt; Tech Lead cập nhật design.md cho khớp.)
- [x] **TQ-4:** thêm chủ đề sửa 2 nơi (danh mục API + tài nguyên và danh mục web), có hướng dẫn 3 bước.
- [x] **TQ-5:** sau khi Lưu, tab của Quản lý áp cấu hình mới ngay, kèm câu "Người xem khác thấy thay đổi trong khoảng 5 phút".
- [x] **TQ-6:** có nút "Khôi phục mặc định", chỉ điền lại form, phải bấm Lưu; không thêm API xoá.
- [x] **TQ-7:** trang trí nút gạt (PR #87, ~1–2 KB) vẫn trong bundle chung; "không tải tài nguyên" ở AC-02.4 hiểu là không tải tài nguyên **nặng** (BR-09).

**Câu hỏi phát sinh từ quyết định lần 2** – đã xử lý (2026-12-11, lần 3):

- [x] **Q14 – Confetti khi tải lại màn hình hoàn tất:** Đã chốt – không bắn lại khi tải lại / quay lại màn hình thành công (mỗi đơn một lần trong tab); đặt định kỳ thành công cũng bắn; đơn đã có sẵn (API không tạo đơn mới) không bắn (AC-02.14, BR-15).
- [x] **Q15 – Nút tạm tắt tuyết với tuyết Hero ở chế độ Sáng:** Không áp dụng (đã bỏ nút tắt tuyết riêng; chế độ Sáng không có tuyết – BR-11).
