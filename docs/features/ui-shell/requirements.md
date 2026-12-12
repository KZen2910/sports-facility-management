# Yêu cầu: Khung giao diện chung (ui-shell)

> **Thay đổi 2026-12-12 (chủ dự án):** giữ nút Sáng / Tối Noel cũ; nút sân mini chỉ dùng cho giao diện mặc định (không có mùa nào bật). Bỏ biến thể Noel của nút sân mini. Sửa: US-02 (AC-02.1, AC-02.5, AC-02.6, thêm AC-02.7), AC-03.1, BR-05, BR-06, BR-07, Q10, sơ đồ luồng.

- **Slug:** `ui-shell` · **Trạng thái:** Đã duyệt (2026-12-12, chủ dự án đồng ý mọi đề xuất Q1–Q11; Q12: không vẽ Figma) · **Màn hình:** khung chung của mọi trang (header, menu tài khoản), `/admin/*` (sidebar), trang công khai `/`, `/venues`, `/venues/[slug]` (hiện dần khi cuộn)
- **Loại:** chỉ frontend (`web/`), không đổi API, không đổi database.

**Hiện trạng (đọc từ code, 2026-12-12):**
- `/admin`: `AdminShell` có cột menu trái rộng 240px ở màn ≥ 1024px (`data-season-slot="sidebar"`), màn nhỏ hơn mở ngăn kéo (Sheet) từ cạnh trái. Chưa thu gọn được.
- `/staff`: **không có sidebar**; dùng header chung + thanh đáy (dưới 768px) + `RouteTransition`.
- Nút Sáng / Tối `ThemeToggle` (`role="switch"`) nằm trong header chung nên hiện ở **mọi khu** (khách, nhân viên, quản lý). Cảnh hiện tại: trời ngày / đêm sao, đồi; trong mùa Noel có cây thông, đèn, quà, tuyết (chỉ hiện khi `<html data-season="noel">`). Lựa chọn lưu ở `localStorage` khoá `sfc-theme`; script trong `<head>` gắn lớp `dark` trước khi vẽ nên không nháy.
- Menu tài khoản `UserMenu`: Radix DropdownMenu ở mọi cỡ màn, tải sau (`next/dynamic`); hiệu ứng mặc định shadcn (mờ + phóng 95%, 100 ms). Dropdown khác: `staff-list`, `task-actions-menu`.
- Hiệu ứng tải: chỉ có skeleton (`account/loading.tsx`, `account/bookings/loading.tsx`, skeleton trong từng màn) và `RouteTransition` (View Transitions) ở khu riêng tư. **Không được** đặt `loading.tsx` ở gốc `app/` (làm mất redirect 307, commit 499e945).
- Đã có hook `useInViewOnce` (features/browse) dùng IntersectionObserver.
- ux-power BR-19: trang công khai không thêm JS của khung tìm nhanh / chuyển trang; Lighthouse ≥ 90.

## 1. User story và tiêu chí chấp nhận

### US-01: Thu gọn sidebar quản trị
**Là** Quản lý, **tôi muốn** thu gọn cột menu trái thành cột chỉ có icon **để** có thêm chỗ cho bảng dữ liệu, lịch tổng, Kanban.

- **AC-01.1** Given màn ≥ 1024px, sidebar đang mở rộng When bấm nút "Thu gọn menu" (đầu hoặc cuối sidebar) Then sidebar còn **64px**, chỉ hiện icon của từng mục; mục đang ở vẫn được tô sáng; nội dung bên phải giãn ra chiếm phần còn lại.
- **AC-01.2** Given sidebar đã thu gọn When rê chuột lên một icon **hoặc** dùng Tab focus vào nó Then hiện tooltip tên mục (ví dụ "Đơn đặt sân"); mỗi link có tên truy cập được (`aria-label` hoặc chữ ẩn) bằng đúng tên mục; Esc đóng tooltip.
- **AC-01.3** Given đã thu gọn When tải lại trang hoặc mở trang `/admin/*` khác (cùng trình duyệt) Then sidebar **thu gọn ngay từ khung hình đầu tiên**: không thấy sidebar rộng rồi co lại, CLS do sidebar = 0.
- **AC-01.4** Given đã thu gọn When bấm "Mở rộng menu" Then về lại 240px, nhớ trạng thái mở rộng. Nút có `aria-expanded` đúng trạng thái và tên đổi theo ("Thu gọn menu" / "Mở rộng menu").
- **AC-01.5** Given màn < 1024px Then không có nút thu gọn; vẫn dùng ngăn kéo "Mở menu" như hiện tại (trạng thái thu gọn đã lưu không ảnh hưởng).
- **AC-01.6** (lỗi lưu) Given trình duyệt chặn lưu dữ liệu (ẩn danh, chặn cookie / storage) When thu gọn Then vẫn thu gọn trong phiên đó, không báo lỗi; tải lại thì về mặc định **mở rộng**.
- **AC-01.7** (không có quyền) Given Khách hàng hoặc Nhân viên mở `/admin/*` Then thấy màn "Không có quyền" như hiện tại, **không** có sidebar hay nút thu gọn.

### US-02: Nút Sáng / Tối "sân mini có quả bóng lăn" (giao diện mặc định)
**Là** Khách hàng, **tôi muốn** nút đổi Sáng / Tối là một sân mini có quả bóng lăn **khi web đang ở giao diện mặc định (không có mùa trang trí nào bật)** **để** giao diện mang chất thể thao và vui hơn khi bấm; khi đang mùa Noel thì vẫn là nút Noel quen thuộc.

- **AC-02.1** Given không có mùa nào bật (`<html>` không có `data-season`) và giao diện Sáng Then nút là sân cỏ ban ngày (cỏ xanh, vạch sân trắng, trời sáng), quả bóng nằm bên trái. Given giao diện Tối Then sân dưới đèn pha (nền tối, quầng sáng đèn pha), quả bóng nằm bên phải.
- **AC-02.2** Given không bật giảm chuyển động When bấm nút Then quả bóng **lăn** (dịch ngang kèm xoay) sang phía còn lại trong **500 ms (±100 ms)**, cảnh chuyển ngày ↔ đêm cùng lúc; cả trang đổi Sáng / Tối như hiện nay.
- **AC-02.3** (đổi môn) Quả bóng là một trong 3 môn: bóng đá, pickleball, cầu lông (quả cầu). Quy tắc chọn môn theo BR-05.
- **AC-02.4** (bàn phím, đọc màn hình) Nút giữ `role="switch"`, `aria-checked` = đang Tối, tên "Giao diện tối"; Tab tới được, Space / Enter đổi; vòng focus nhìn rõ ở cả Sáng và Tối. Đổi môn bóng **không** được đọc thành thông báo (thuần trang trí).
- **AC-02.5** (không nháy, không CLS) When tải lại trang ở chế độ đã chọn Then **đúng loại nút** (sân mini hay nút Noel cũ, theo AC-02.6) và đúng cảnh Sáng / Tối, đúng vị trí bóng hiện ngay từ khung hình đầu, không thấy nút này rồi đổi sang nút kia; hai loại nút có **cùng kích thước cố định, không lớn hơn nút hiện tại**, header không xê dịch (CLS = 0); 375px không có thanh cuộn ngang.
- **AC-02.6** (mùa Noel – giữ nút cũ) Given `<html data-season="noel">` ở mọi mức `TOGGLE`, `SITE`, `SITE_FX` (kể cả xem trước mùa) Then header và ngăn kéo tài khoản hiện **nguyên nút Sáng / Tối Noel hiện có** (trời ngày / đêm sao, đồi, cây thông, đèn, quà; tuyết chỉ ở Tối) – không đổi markup, lớp CSS, hình, hiệu ứng; **không** hiện sân mini, không có quả bóng trên nút. Bấm nút vẫn đổi Sáng / Tối, chuyển cảnh Hero 0,6 s của noel-nang-cao (AC-01.4 bên đó) vẫn chạy.
- **AC-02.7** (ngoài mùa) Given không có mùa nào bật (mùa tắt, ngoài khoảng ngày, chế độ `OFF`) Then chỉ hiện nút sân mini; **không** có phần tử Noel nào hiện trên nút (sân mini không có biến thể Noel).

### US-03: Menu tài khoản dạng ngăn kéo trên điện thoại
**Là** Khách hàng dùng điện thoại, **tôi muốn** bấm vào tài khoản thì một ngăn kéo trượt ra chứa các link tài khoản, nút Sáng / Tối và Đăng xuất **để** thao tác dễ bằng một tay thay vì một dropdown nhỏ.

- **AC-03.1** Given đã đăng nhập, màn < 640px When bấm nút tài khoản ở header Then ngăn kéo trượt từ **cạnh phải** trong **250 ms**, rộng **85% màn, tối đa 320px**, có lớp phủ mờ phía sau. Nội dung từ trên xuống: tên, vai trò · email; các link theo vai trò (như `menuItemsFor` hiện nay, giữ huy hiệu "Hộp thư" của Nhân viên); nút Sáng / Tối (US-02: sân mini, hoặc nút Noel cũ khi đang mùa Noel) kèm nhãn "Giao diện tối"; "Đăng xuất" ở cuối.
- **AC-03.2** (bàn phím, a11y) Khi mở: focus vào phần tử đầu tiên trong ngăn kéo; Tab / Shift+Tab **chỉ vòng trong ngăn kéo** (focus trap); ngăn kéo có `role="dialog"`, `aria-modal="true"`, tiêu đề "Tài khoản"; nút mở có `aria-expanded`, `aria-controls`. Trang phía sau không cuộn được.
- **AC-03.3** (đóng) Đóng được bằng: Esc, bấm lớp phủ, nút "Đóng" (icon X có `aria-label="Đóng"`), chọn một link. Đóng bằng Esc / lớp phủ / X → focus về nút tài khoản. Chọn link → chuyển trang, ngăn kéo đóng.
- **AC-03.4** Given màn ≥ 640px Then vẫn là dropdown (US-04), không phải ngăn kéo. Xoay ngang / đổi cỡ cửa sổ qua mốc 640px khi đang mở → đóng menu, không kẹt lớp phủ.
- **AC-03.5** (đăng xuất lỗi) Given mất mạng When bấm "Đăng xuất" Then nút hiện "Đang đăng xuất..." rồi xử lý lỗi như hiện tại; ngăn kéo vẫn mở để thử lại.
- **AC-03.6** (chưa đăng nhập) Given khách chưa đăng nhập Then không có ngăn kéo; header giữ "Đăng nhập", "Đăng ký" và nút Sáng / Tối như hiện nay.

### US-04: Dropdown đẹp hơn, có hiệu ứng mở / đóng
**Là** Quản lý, Nhân viên hoặc Khách hàng, **tôi muốn** các menu thả xuống có hình thức thống nhất và mở / đóng mượt **để** giao diện trông chuyên nghiệp.

- **AC-04.1** Mọi dropdown dùng chung một thành phần (`components/ui/dropdown-menu`): menu tài khoản (≥ 640px), menu thao tác ở danh sách nhân viên, menu thao tác thẻ Kanban. Sửa ở một chỗ, áp cho tất cả.
- **AC-04.2** Mở: mờ dần + trượt **4–8px** từ phía nút + phóng từ 96% trong **150 ms**, gốc phóng tại nút bấm. Đóng: ngược lại trong **100 ms**. Chỉ dùng `opacity` / `transform` (không đẩy bố cục).
- **AC-04.3** Hình thức: bo góc, bóng đổ, mục cao tối thiểu **44px** trên cảm ứng (36px với chuột ở ≥ 1024px), có icon bên trái khi có, mục nguy hiểm (Đăng xuất, Xoá) màu đỏ hệ thống; trạng thái hover / focus rõ ở Sáng và Tối, tương phản AA.
- **AC-04.4** (bàn phím) Giữ hành vi Radix: Enter / Space / mũi tên mở, mũi tên di chuyển, Esc đóng và trả focus về nút, gõ chữ nhảy tới mục.
- **AC-04.5** Không đổi chức năng, nhãn, quyền của từng mục; test hiện có của các menu vẫn qua.

### US-05: Hiệu ứng tải khi chuyển trang
**Là** Khách hàng, **tôi muốn** thấy dấu hiệu trang đang tải khi bấm chuyển trang **để** biết web đã nhận thao tác, không bấm lại nhiều lần.

- **AC-05.1** Given bấm một link nội bộ (hoặc Back / Forward) và trang mới chưa sẵn sàng sau **300 ms** Then hiện thanh tiến trình mảnh **3px** sát mép trên cửa sổ (màu `--primary`, nằm trên header, không chiếm chỗ) và một quả bóng nhỏ xoay (môn theo BR-05) ở góc phải dưới header. Trang sẵn sàng trước 300 ms → không hiện gì.
- **AC-05.2** Thanh chạy dần tới ~90% khi chờ; trang sẵn sàng → chạy tới 100% rồi mờ đi trong **200 ms**; quả bóng ẩn cùng lúc.
- **AC-05.3** Skeleton hiện có (`loading.tsx`, skeleton trong màn) giữ nguyên; thanh và bóng hiện **cùng lúc** với skeleton, không thay skeleton.
- **AC-05.4** (lỗi) Given chuyển trang gặp lỗi (mất mạng, lỗi server) Then thanh và bóng ẩn, hiện màn lỗi hiện có (`error.tsx`, có nút thử lại). Không có trường hợp thanh chạy mãi: tối đa **15 s** thì tự ẩn.
- **AC-05.5** (a11y) Thanh và bóng `aria-hidden`; vùng trạng thái báo "Đang tải trang" cho trình đọc màn hình đúng **một lần** mỗi lần chuyển trang; không lấy focus (không phá việc focus `h1` của `RouteTransition`).
- **AC-05.6** (khu vực) Áp cho mọi khu: công khai, `/account`, `/staff`, `/admin`. Tải lại trang (F5) theo câu hỏi Q6.

### US-06: Nội dung hiện dần khi cuộn tới
**Là** Khách hàng, **tôi muốn** các khối nội dung bên dưới hiện dần khi tôi cuộn tới **để** trang có cảm giác sống động.

- **AC-06.1** Given trang công khai (`/`, `/venues`, `/venues/[slug]`) When một khối nằm dưới màn hình đầu cuộn vào khung nhìn (≥ 15% diện tích) Then khối mờ dần + trồi lên **16px** trong **400 ms**; các thẻ trong cùng một lưới hiện lệch nhau **60 ms**, tối đa 6 thẻ có độ trễ (thẻ thứ 7 trở đi không trễ thêm). Mỗi khối chỉ hiện dần **một lần** (cuộn lên lại không chạy lại).
- **AC-06.2** Khối ở màn hình đầu (`h1`, Hero, ô tìm kiếm, phần tử LCP) **không** có hiệu ứng, hiện ngay.
- **AC-06.3** (không mất nội dung) Nội dung có đủ trong HTML server; tắt JavaScript hoặc trình duyệt không hỗ trợ IntersectionObserver → nội dung hiện bình thường. Bot tìm kiếm thấy đủ nội dung; metadata, JSON-LD không đổi.
- **AC-06.4** (không CLS) Hiệu ứng chỉ dùng `opacity` / `transform`; khối giữ nguyên chỗ trong bố cục trước, trong và sau hiệu ứng. Tab vào phần tử trong khối chưa hiện → khối hiện ngay.
- **AC-06.5** Không áp cho bảng / danh sách dữ liệu ở `/admin`, `/staff`, `/account` (người dùng cần thấy ngay).

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | **Giảm chuyển động:** khi `prefers-reduced-motion: reduce`, mọi hiệu ứng của chức năng này tắt: sidebar đổi rộng tức thì; ngăn kéo hiện / ẩn tức thì (được mờ ≤ 100 ms); dropdown không trượt / phóng; bóng ở nút Sáng / Tối nhảy sang vị trí mới không lăn; thanh tiến trình hiện tĩnh (không chạy), bóng tải không xoay; nội dung cuộn tới hiện ngay. |
| BR-02 | **CLS = 0** do chức năng này ở mọi trang (đo bằng test tự động như noel-nang-cao). Trạng thái hiển thị đầu tiên (sidebar thu gọn / mở rộng, cảnh Sáng / Tối của nút) phải đúng **trước lần vẽ đầu**, không chờ JavaScript chạy xong rồi mới đổi. |
| BR-03 | **Thời lượng:** sidebar 200 ms; ngăn kéo 250 ms mở / 200 ms đóng; dropdown 150 ms mở / 100 ms đóng; bóng lăn 500 ms ±100; ngưỡng hiện hiệu ứng tải 300 ms, thanh mờ đi 200 ms, tự ẩn sau 15 s; hiện dần 400 ms, lệch 60 ms, tối đa 6 bậc. Mọi hiệu ứng chỉ dùng `opacity` / `transform`. |
| BR-04 | **Sidebar:** mở rộng 240px, thu gọn 64px, chỉ ở màn ≥ 1024px của `/admin`. Mặc định mở rộng. Lưu theo **trình duyệt** (không theo tài khoản, không gọi API). Giữ `data-season-slot="sidebar"` ở cả hai trạng thái; trang trí mùa không che icon / tooltip. |
| BR-05 | **Môn của quả bóng** (đề xuất, chờ chốt Q2): xoay vòng mỗi lần bấm nút Sáng / Tối theo thứ tự bóng đá → pickleball → cầu lông → bóng đá; tải trang luôn bắt đầu bằng bóng đá; không lưu. Bóng ở hiệu ứng tải (US-05) dùng cùng môn đang hiện trên nút. Trong mùa Noel nút cũ không có bóng nhưng mỗi lần bấm vẫn đổi môn như trên (bóng tải vẫn xoay vòng). |
| BR-06 | **Chọn nút theo mùa** ở mọi nơi có nút (header chung ở cả khu khách, nhân viên, quản lý; ngăn kéo tài khoản): `<html>` **có** `data-season` (mùa đang bật, mọi mức `TOGGLE` / `SITE` / `SITE_FX`, kể cả xem trước) → nút Sáng / Tối Noel cũ giữ nguyên; **không có** → nút sân mini. Việc chọn dựa vào dữ liệu mùa đã có trên `<html>` trước lần vẽ đầu (không chờ JavaScript, không gọi API), CLS = 0. Vẫn là **một** công tắc "Giao diện tối" (không hai switch cùng lúc). Giữ nguyên cách lưu (`sfc-theme`), script `<head>` chống nháy, 2 trạng thái Sáng / Tối (không thêm "Theo hệ thống" vào nút). |
| BR-07 | **Không phá trang trí mùa:** không đổi, không xoá thuộc tính `data-season*` trên `<html>` và các `data-season-slot` hiện có (`nav`, `sidebar`, `logo`, `footer`, `page-head`...). Ở mùa Noel dùng **nguyên nút Noel cũ** (BR-06: không đổi markup, lớp `tt-*`, hình, hiệu ứng; mức `TOGGLE` của seasonal-themes vẫn hiện trang trí trên nút như trước); nút sân mini **không có** biến thể Noel; ngoài mùa không có phần tử Noel nào trên nút. Test hiện có của seasonal-themes, noel-nang-cao vẫn qua. |
| BR-08 | **Ngăn kéo tài khoản:** chỉ khi đã đăng nhập và màn < 640px; mọi vai trò dùng chung (Khách hàng, Nhân viên, Quản lý) vì cùng một menu tài khoản. Cạnh phải; ngăn kéo menu quản trị (`/admin` < 1024px) vẫn ở cạnh trái. Không mở hai ngăn kéo cùng lúc. |
| BR-09 | **Bàn phím và đọc màn hình:** mọi nút mới Tab tới được, có tên tiếng Việt; nút chỉ có icon có `aria-label`; vòng focus thấy rõ ở Sáng và Tối; vùng chạm tối thiểu 44×44px trên cảm ứng. |
| BR-10 | **Trang công khai:** Lighthouse `/` và `/venues/[slug]` giữ **≥ 90** cả 4 hạng mục (trung vị 3 lần đo trên production). HTML server, metadata, JSON-LD không đổi. Mã ngăn kéo tài khoản chỉ tải khi đã đăng nhập (như `UserMenu` hiện nay). Phần JS thêm cho trang công khai (thanh tải, hiện dần) là ngoại lệ có giới hạn của ux-power BR-19, chờ chốt Q7. |
| BR-11 | **Mobile trước:** thiết kế và kiểm ở 375px trước, rồi 640px, 1024px, 1280px; không thanh cuộn ngang ở mọi cỡ. |

**Ngoài phạm vi:** không đổi API / database / quyền; không thêm sidebar cho `/staff`; không đổi danh sách mục menu; không vuốt để đóng ngăn kéo; không đổi chế độ "Theo hệ thống"; không thêm thư viện hiệu ứng nếu CSS / Radix làm được (Tech Lead quyết).

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Người dùng mở trang] --> B{Khu vực?}
    B -- /admin --> C{Vai trò ADMIN?}
    C -- Không --> C1[Màn Không có quyền, không sidebar]
    C -- Có --> D{Màn >= 1024px?}
    D -- Không --> D1[Nút Mở menu, ngăn kéo trái]
    D -- Có --> E{Đã lưu trạng thái thu gọn?}
    E -- Có --> E1[Sidebar 64px ngay khung hình đầu]
    E -- Không / không đọc được --> E2[Sidebar 240px mặc định]
    B -- Công khai / account / staff --> F{html có data-season?}
    F -- Có, mùa Noel --> F1[Header: nút Sáng/Tối Noel cũ]
    F -- Không --> F2[Header: nút Sáng/Tối sân mini]
    F1 --> G{Đã đăng nhập?}
    F2 --> G
    G -- Chưa --> G1[Nút Đăng nhập, Đăng ký]
    G -- Rồi --> H{Màn < 640px?}
    H -- Có --> H1[Bấm tài khoản: ngăn kéo phải, focus trap, Esc đóng]
    H -- Không --> H2[Bấm tài khoản: dropdown có hiệu ứng]
    H1 --> I{Đăng xuất thành công?}
    I -- Không --> I1[Giữ ngăn kéo, cho thử lại]
    I -- Có --> I2[Về trang chủ]
    A --> J[Bấm link chuyển trang]
    J --> K{Sẵn sàng trong 300 ms?}
    K -- Có --> K1[Không hiện hiệu ứng tải]
    K -- Không --> K2[Thanh 3px + bóng xoay, giữ skeleton]
    K2 --> L{Kết quả?}
    L -- Thành công --> L1[Thanh tới 100%, mờ đi 200 ms]
    L -- Lỗi --> L2[Ẩn thanh, màn lỗi có nút thử lại]
    L -- Quá 15 s --> L3[Tự ẩn thanh]
```

## 4. Câu hỏi mở

Mỗi câu kèm **đề xuất mặc định**; nếu chủ dự án không đổi thì làm theo đề xuất.

- [x] **Q1 – `/staff` có sidebar thu gọn không?** Hiện `/staff` không có sidebar (header + thanh đáy). Đề xuất: **không** thêm sidebar cho `/staff`, chỉ `/admin` có nút thu gọn. Phương án khác: làm sidebar cho `/staff` ở ≥ 1024px (thêm việc, đổi bố cục đang dùng tốt).
- [x] **Q2 – Quy tắc chọn môn của quả bóng.** Đề xuất: **xoay vòng** mỗi lần bấm (bóng đá → pickleball → cầu lông), tải trang luôn là bóng đá, không lưu (BR-05) – đoán trước được, test được, không nháy khi tải trang. Phương án khác: (a) ngẫu nhiên – khó test, có thể nháy; (b) theo môn đang xem ở `/venues?sport=`, `/venues/[slug]` (nếu cụm có nhiều môn thì lấy môn đầu), còn lại xoay vòng.
- [x] **Q3 – Trên điện thoại đã đăng nhập, nút Sáng / Tối còn ở header không?** Đề xuất: ở màn < 640px khi đã đăng nhập, **chỉ để trong ngăn kéo**, header chỉ còn logo + nút tài khoản (đỡ chật 375px). Chưa đăng nhập vẫn để ở header. Phương án khác: để ở cả hai nơi.
- [x] **Q4 – Mốc chuyển dropdown → ngăn kéo.** Đề xuất: **< 640px** (sm). Phương án khác: < 768px (khớp mốc thanh đáy).
- [x] **Q5 – Ba link chính sách cuối sidebar khi thu gọn.** Đề xuất: **ẩn** khi thu gọn, hiện lại khi mở rộng (vẫn có ở ngăn kéo menu < 1024px). Phương án khác: thu thành một icon "Chính sách" có tooltip.
- [x] **Q6 – "Tải lại trang" (F5) có thanh tiến trình không?** Tải lại là trình duyệt tải mới hoàn toàn, chưa có JS để đo 300 ms. Đề xuất: thanh + bóng chỉ cho **chuyển trang trong web** (bấm link, Back / Forward); F5 dùng skeleton hiện có. Phương án khác: thanh thuần CSS trong HTML server, ẩn khi trang sẵn sàng (đổi HTML trang công khai, ảnh hưởng BR-10).
- [x] **Q7 – Cho phép thêm JS ở trang công khai?** ux-power BR-19 cấm thêm JS khung chuyển trang ở `/`, `/venues`, `/venues/[slug]`. Đề xuất: **cho phép ngoại lệ nhỏ** cho thanh tải + hiện dần, điều kiện Lighthouse vẫn ≥ 90 (BR-10); nếu tụt dưới 90 thì bỏ hiện dần ở trang công khai trước. Phương án khác: chỉ làm thanh tải ở khu riêng tư, trang công khai không có US-05 / US-06.
- [x] **Q8 – Thanh tiến trình hiện ngay hay sau 300 ms?** Mô tả gốc có thể hiểu "chỉ bóng chờ 300 ms". Đề xuất: **cả thanh và bóng** chỉ hiện sau 300 ms (tránh chớp khi chuyển trang nhanh). Phương án khác: thanh hiện ngay, chỉ bóng chờ 300 ms.
- [x] **Q9 – Dropdown "toàn bộ" có gồm ô chọn `Select` (lọc môn, lọc trạng thái...) không?** Đề xuất: **có**, áp cùng hiệu ứng mở / đóng cho `Select` để thống nhất; không đổi hành vi chọn. Phương án khác: chỉ `DropdownMenu`.
- [x] **Q10 – Trang trí Noel trên nút mới.** **Quyết định 2026-12-12 (thay đề xuất cũ):** giữ nguyên nút Sáng / Tối Noel cũ khi mùa Noel bật ở mọi mức (`TOGGLE`, `SITE`, `SITE_FX`); nút sân mini chỉ dùng cho giao diện mặc định và **không** có biến thể Noel (bỏ cây thông / đèn / tuyết trên sân). Chọn nút theo `data-season` trên `<html>` có trước lần vẽ đầu, CLS = 0 (BR-06, BR-07). ~~Đề xuất cũ: giữ ý của nút cũ, chuyển vào cảnh sân: cây thông nhỏ cạnh sân + đèn ở cả Sáng / Tối, tuyết rơi chỉ ở Tối; quả bóng không đổi thành đồ Noel. Phương án khác: bỏ trang trí Noel khỏi nút (khi đó mức `TOGGLE` của seasonal-themes không còn gì để hiện – phải sửa chức năng đó).~~
- [x] **Q11 – Phím tắt thu gọn sidebar** (ví dụ Ctrl+B)? Đề xuất: **không** làm ở bản này (tránh đụng phím tắt của khung tìm nhanh / trình duyệt).
- [x] **Q12 – Có cần Figma cho chức năng này không?** (Đã chốt: không vẽ Figma.) Đề xuất cũ: vẽ Figma **chỉ cho nút sân mini** (Sáng, Tối, 3 môn bóng; biến thể Noel đã bỏ theo Q10 ngày 2026-12-12) và **ngăn kéo tài khoản 375px**; sidebar thu gọn, dropdown, thanh tải, hiện dần làm thẳng bằng code.
