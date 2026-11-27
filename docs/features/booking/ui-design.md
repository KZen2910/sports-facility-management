# Thiết kế giao diện: Đặt sân một lần

- **Slug:** `booking`
- **Trạng thái:** Đã duyệt (2026-11-12)
- **Figma Page:** [booking](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=24-1168)
- **Thiết kế kỹ thuật:** [design.md](design.md) (mục 4.5, 4.6)

Dữ liệu mẫu: hôm nay là Thứ Năm 12/11/2026, lúc 14:10. Cụm "CLB Pickleball Sao Mai", mở cửa 06:00 – 23:00. Giá Sân 1: 16:00 – 17:00 là 200.000 ₫/giờ, 17:00 – 23:00 là 300.000 ₫/giờ. Khách đang đăng nhập: "Nguyễn Minh Anh".

## Màn hình

| Màn hình | Đường dẫn | Mobile 375px | Desktop 1280px | Đang tải / Lỗi / Rỗng |
| --- | --- | --- | --- | --- |
| Đặt sân (mặc định: 18:00, 1 giờ, một khung giá) | `/booking/new` | [dat-san/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=27-2) | – | Xem dòng "Trạng thái" |
| Đặt sân (đơn qua 2 khung giá: 16:00, 2 giờ, tổng 500.000 ₫) | `/booking/new` | Bố cục như mobile, thẻ Chi phí có 2 dòng | [dat-san/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=28-300) | – |
| Trạng thái (tải, lỗi tải, không tìm thấy, lưới, báo giá, đang gửi, thiếu SĐT) | `/booking/new` | [dat-san/trang-thai/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=29-598) | Cùng nội dung, nằm trong cột tương ứng | Tải = skeleton (khối cụm, chip sân, dải ngày, lưới 4 × 3, thẻ giá); lỗi tải = "Không tải được thông tin sân" + "Thử lại"; không tìm thấy = "Không tìm thấy sân để đặt" + "Tìm sân khác" (`/venues`); lỗi lưới = "Không tải được lịch sân" + "Thử lại"; rỗng = "Ngày này đã hết giờ trống, hãy chọn ngày khác hoặc sân khác" |
| Lỗi nghiệp vụ khi xác nhận | `/booking/new` | [dat-san/loi/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=30-602) | Khối báo lỗi nằm trong thẻ cột phải, ngay trên nút | BOOKING_CONFLICT, PRICE_CHANGED, SERVER_BUSY, BOOKING_LIMIT_REACHED, OUTSIDE_OPENING_HOURS, NO_PRICE_RULE, COURT_UNAVAILABLE, TOO_MANY_REQUESTS, 500 / mạng, ALREADY_BOOKED |
| Đặt thành công | `/booking/new` | [dat-san/thanh-cong/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=31-724) | [dat-san/thanh-cong/desktop](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=31-784) | – |
| Không có quyền (STAFF / ADMIN) | `/booking/new` | [dat-san/khong-co-quyen/mobile](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=31-844) | Dùng bố cục mobile, căn giữa trong `max-w-md` | Dùng lại `Forbidden` có sẵn (`features/auth/components/forbidden.tsx`) |

Thành phần riêng của chức năng: section [Thành phần (booking)](https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=26-2). Thành phần dùng chung lấy từ Page `venue-browse` (section 4-24) và đặt dưới dạng instance.

> Mọi frame đã được chụp kiểm tra và đạt, kể cả `dat-san/thanh-cong/mobile` và `dat-san/khong-co-quyen/mobile` (2026-11-12).

## Bố cục

**Mobile (375px)**, xếp dọc, `px-4`, các phần cách nhau 32px:
1. `SiteHeader` khi đã đăng nhập: nút ghost gồm `UserRound`, tên khách và `ChevronDown`.
2. Link "‹ Về CLB Pickleball Sao Mai" (cao 44px, trỏ về `/venues/[slug]`). Tiếp theo là `h1` "Đặt sân" và `venue-summary`: tên cụm gạch chân (link), địa chỉ có icon `MapPin`, dòng "Mở cửa 06:00 – 23:00" có icon `Clock`.
3. **Sân con** (`h2`): sân nhóm theo môn. Tên môn ở dạng caption màu muted, bên dưới là hàng `CourtChip`.
4. **Ngày**: `DateStrip` 14 ô (`DateChip` của venue-browse), ô đầu ghi "Hôm nay", cuộn ngang.
5. **Giờ bắt đầu**: dòng phụ "Thứ Năm 12/11/2026 · mỗi ô 30 phút, đặt tối thiểu 1 giờ", chú giải 7 trạng thái (có mục "Trong khoảng đã chọn") (xuống dòng), lưới `StartSlot` 4 cột, ô cách nhau 8px, ô cao 52px.
6. **Thời lượng**: 7 `DurationOption` (1 giờ … 4 giờ), 4 nút một hàng. Dòng phụ "Lựa chọn bị gạch: trùng giờ đã đặt, giờ nghỉ hoặc quá giờ đóng cửa". Dưới cùng là "Giờ chơi: **18:00 – 19:00**".
7. Thẻ **Chi phí** (`price-summary`): khung giờ kèm thứ và ngày, "Sân 1 · Pickleball · 1 giờ", các dòng `breakdown` ("18:00 – 19:00 · 300.000 ₫/giờ … 300.000 ₫"), **Tổng** 20px Bold.
8. Thẻ **Thông tin liên hệ** (`customer-info`): họ tên, email, số điện thoại, kèm câu "Nhân viên sân dùng thông tin này để liên hệ khi cần."
9. `SiteFooter`. (Code: thanh dùng `sticky bottom-0` nên không cần chừa `padding-bottom` – xem mục "Chỗ code khác Figma".)
10. **Thanh xác nhận dính đáy** (`confirm-bar`): bên trái là "Tổng · 1 giờ" và giá (18px Bold), bên phải là nút "Xác nhận đặt sân" cao 48px giãn hết phần còn lại. Có viền trên, bóng nhẹ, `pb-[env(safe-area-inset-bottom)]`. Khi có lỗi, khối báo lỗi nằm **trong vùng dính đáy, phía trên thanh**.

**Desktop (1280px)**: khung `max-w-5xl` (1024px) có `px-4`.
> **Code khác Figma (2026-11-27, fix/admin-full-width):** khung trang nới lên `max-w-7xl` (1280px, lề `px-4 lg:px-8`) cùng các trang công khai; cột trái giãn (`minmax(0,1fr)`, ~860px ở màn ≥ 1280px), lưới giờ vẫn 8 cột (ô ~100 × 52), cột phải giữ 320px. Mobile 375px không đổi.
- Phía trên: link quay lại, `h1` 36px, rồi một hàng gồm tên cụm, địa chỉ và giờ mở cửa.
- Hai cột cách nhau 32px. Cột trái rộng 640px chứa các bước chọn: nhóm sân con xếp ngang, dải ngày, lưới giờ **8 cột** (ô khoảng 73 × 52), 7 nút thời lượng trên 1 hàng. Cột phải rộng 320px, `sticky top-6`, gồm thẻ "Chi phí" (breakdown, Tổng, nút "Xác nhận đặt sân" rộng hết thẻ, cao 48px) và thẻ "Thông tin liên hệ". Desktop không có thanh dính đáy.

**Thành công**: thay form, vẫn giữ `h1` "Đặt sân". Thẻ kết quả gồm vòng tròn emerald-50 có icon `CircleCheck`, `h2` "Đặt sân thành công" (`tabIndex=-1`, nhận focus) và dòng "Mã đơn #128". Tiếp theo là khối `dl` nền muted với các dòng: Cụm sân, Sân, Ngày, Giờ "18:00 – 19:00 (1 giờ)", Tổng (đậm), Trạng thái (nhãn "Đã xác nhận" viền emerald, có icon). Hai nút "Xem đơn của tôi" (default) và "Đặt thêm sân" (outline): mobile xếp dọc rộng hết hàng, desktop nằm ngang trong thẻ rộng 560px. Với `ALREADY_BOOKED` dùng cùng khối này, tiêu đề đổi thành "Bạn đã đặt khung giờ này rồi".

## Trạng thái ô giờ bắt đầu (`StartSlot`, không chỉ dựa vào màu)

| Trạng thái | Nền / viền | Chữ + icon | Chọn được |
| --- | --- | --- | --- |
| Trống (`available`) | emerald-50, viền 1.5px emerald-700 | giờ SemiBold emerald-800 + `Check` "Trống" | Có |
| Đã chọn (`selected`) | nền emerald-700, ring 2px emerald-700 ở ngoài | chữ trắng + `CircleCheck` "Đã chọn" (tương phản khoảng 5.5:1) | Có (`aria-checked`) |
| Trong khoảng đã chọn (`in-range`, UI-1) | nền emerald-100, viền 1.5px emerald-700 (không ring) | giờ SemiBold emerald-900 + `CircleCheck` emerald-800, nhãn "Cùng lượt" (tương phản khoảng 9:1); sr-only "trong khoảng giờ đã chọn" | Ưu tiên hiển thị hơn trạng thái gốc của ô. Bấm được (thành giờ bắt đầu mới) chỉ khi trạng thái gốc là Trống; nếu không (ví dụ 18:30 vốn là "< 1 giờ") thì `aria-disabled` kèm lý do gốc |
| Đã đặt (`booked`) | `slot/booked` #404040 | chữ trắng + `Lock` "Đã đặt" | Không |
| Đã qua (`past`) | trắng, viền `border` | #737373 + `History` "Đã qua" | Không |
| Nghỉ (`unavailable`) | `muted` + sọc chéo #D4D4D4 | #525252 + `Ban` "Nghỉ" | Không |
| Không đủ 1 giờ (`too-short`) | trắng, viền **nét đứt** `ring` #A1A1A1 | #737373 + `Hourglass` "< 1 giờ"; sr-only "không đủ 1 giờ liền nhau" | Không |

Ô không chọn được có `aria-disabled` và lý do ở dạng sr-only. Ô chọn được có `focus-visible` ring 2px, hover nền emerald-100. Phím mũi tên di chuyển giống `DateStrip`.

`DurationOption`: `default` (viền), `selected` (nền primary), `disabled` (nền muted, viền nét đứt, chữ **gạch ngang**, `aria-disabled`). Mọi nút và ô cao ít nhất 44px.

## Luồng tương tác
1. Bấm ô Trống ở trang cụm sân → `/booking/new?courtId&date&start`. Trang chọn sẵn sân, ngày, giờ và thời lượng 1 giờ.
2. Bấm `CourtChip` → đổi sân, tải lại lưới. Bấm `DateChip` → đổi ngày. Bấm ô giờ → chọn giờ bắt đầu; nếu thời lượng đang chọn không còn hợp lệ thì hạ xuống mức lớn nhất còn hợp lệ. Mọi thay đổi đều cập nhật URL bằng `history.replaceState` (code; Figma / bản đầu ghi `router.replace` – xem mục "Chỗ code khác Figma").
3. Có đủ sân, ngày, giờ, thời lượng → gọi `useQuote`, thẻ Chi phí hiện skeleton dòng rồi đến giá. Lỗi báo giá → "Không lấy được giá, vui lòng thử lại" + "Thử lại".
4. Bấm "Xác nhận đặt sân" → nút khoá, opacity 50%, spinner `LoaderCircle`, chữ "Đang đặt sân…", `aria-busy`.
5. Thành công → khối kết quả. "Xem đơn của tôi" dẫn tới `/account/bookings`. "Đặt thêm sân" quay về form, giữ cụm và ngày, bỏ giờ.
6. Lỗi → `booking-alert` (`role="alert"`):
   - `BOOKING_CONFLICT`: tải lại lưới, ô vừa chọn chuyển sang "Đã đặt", bỏ chọn giờ, thẻ Chi phí hiện "Chọn giờ bắt đầu", nút khoá.
   - `PRICE_CHANGED`: cảnh báo màu vàng, nhãn "Giá mới", tổng cũ gạch ngang và tổng mới đậm (350.000 ₫), nút đổi thành "Xác nhận với giá mới" (gửi `expectedPrice` mới).
   - `SERVER_BUSY`: giữ nguyên lựa chọn, nút đổi thành "Thử lại", gửi lại đúng dữ liệu.
   - `BOOKING_LIMIT_REACHED`: nút khoá, kèm link "Xem đơn của tôi →".
   - `OUTSIDE_OPENING_HOURS` dùng `message` của API. `NO_PRICE_RULE` và `COURT_UNAVAILABLE` xử lý như ghi trong frame.
7. 401 → `/login?next=…`. STAFF / ADMIN mở trang → thấy `Forbidden` ("Bạn không có quyền truy cập trang này" + "Về trang của tôi").

## Thành phần tái sử dụng

| Thành phần (Figma) | Dùng ở | Ghi chú cho frontend |
| --- | --- | --- |
| `Button` (venue-browse: default / outline) | Xác nhận, Thử lại, Tìm sân khác, kết quả | shadcn `Button` + `TOUCH_TARGET`; nút xác nhận `h-12` |
| `DateChip` (venue-browse) | Ngày | Dùng lại `DateStrip` của browse |
| `Badge` (venue-browse) | nhãn "Giá mới" | `Badge variant="secondary"` |
| `SiteFooter` (venue-browse) | mọi frame | có sẵn |
| `StartSlot` (mới, 7 trạng thái gồm `in-range`, thuộc tính `Time`) | `start-time-picker` | Dựa trên `SlotCell` của browse, thêm `selected` và `too-short`; nên tách chung một `SlotBadge` để hai bên dùng cùng màu |
| `CourtChip` (default / selected) | `court-picker` | `role="radio"`, chip `h-11 px-3.5 rounded-lg`; selected = primary + `Check` |
| `DurationOption` (default / selected / disabled) | `duration-picker` | `role="radio"` |
| `Alert` (destructive / warning / neutral) | `booking-alert`, lỗi báo giá | shadcn `Alert`; warning dùng amber-50 / amber-200 / amber-800 |
| `SiteHeader/da-dang-nhap` (mobile / desktop) | mọi frame | Chỉ minh hoạ `UserNav` khi đã đăng nhập (đã có trong code) |
| `Skeleton` | trạng thái tải | shadcn `Skeleton` |

## Ghi chú cho frontend

- **Token:** dùng biến `sfm-tokens` có sẵn. Ô "Đã chọn" dùng `emerald-700` (cùng màu `slot/available-border`). Màu cảnh báo (`amber-50` / `amber-200` / `amber-800`) và lỗi (`red-50` / `red-200` / `red-700` / `red-900`) dùng thẳng lớp Tailwind, không thêm biến.
- **Chữ:** Be Vietnam Pro và các text style của venue-browse (`h1/mobile` 24, `h1/desktop` 36, `h2` 20, `h3` 16, `body-sm` 14, `label` 14 Medium, `caption` 12). Tổng tiền 20px Bold (thẻ) / 18px Bold (thanh đáy).
- **Bo góc:** thẻ 12px (`rounded-xl`), nút / chip / alert 8px, ô giờ 6px. Khoảng cách theo bội số 4/8.
- Lưới mobile `grid-cols-4 gap-2`, desktop (≥ 1024px) `grid-cols-8`. Thời lượng: mobile `grid-cols-4`, desktop `grid-cols-7`.
- Khi có lỗi, focus chuyển vào khối báo lỗi. Mobile: khối báo lỗi nằm trong vùng dính đáy để thấy ngay, không cần cuộn.
- Tiền / ngày / giờ lấy qua `lib/format.ts` (`formatVnd`, `formatWeekdayDate`).

## Điểm khác design.md

1. Thêm link "‹ Về <tên cụm>" ở đầu trang (design.md chỉ nói tên cụm là link).
2. Ô "Đã chọn" dùng nền emerald-700 thay vì nền đen primary, để không lẫn với ô "Đã đặt" (#404040).
3. Ô "Không đủ 1 giờ" ghi ngắn "< 1 giờ" (ô chỉ rộng 73–80px). Chú giải và sr-only ghi đầy đủ.
4. `SERVER_BUSY` dùng chính nút chính (đổi chữ thành "Thử lại") thay vì thêm một nút riêng.
5. `BOOKING_LIMIT_REACHED` thêm link "Xem đơn của tôi →" và khoá nút Xác nhận.
6. Mobile: khối báo lỗi nằm trong vùng dính đáy, phía trên thanh xác nhận.
7. Tô cả khoảng giờ đã chọn: ô đầu là "Đã chọn", các ô sau trong khoảng (ví dụ 18:30 khi chọn 18:00 – 19:00) là "Trong khoảng đã chọn" (UI-1).

## Chỗ code khác Figma (ghi lại sau review, 2026-11-13)

Chi tiết và lý do: design.md mục 4.8.

1. **URL:** `history.replaceState` thay `router.replace` (trang `force-dynamic`, tránh render lại trên server mỗi lần bấm).
2. **Form:** không dùng React Hook Form; mọi lựa chọn là radiogroup ràng buộc theo lưới, Zod (`bookingFormSchema`) chỉ làm lớp kiểm tra cuối trước khi gửi.
3. **Thanh xác nhận mobile:** `sticky bottom-0` thay `fixed`; cuối trang thanh nằm đúng chỗ, không che footer, không cần `padding-bottom` bù.
4. **`COURT_UNAVAILABLE`:** chỉ tải lại lưới (sân ngừng biến khỏi lưới → bị ẩn khỏi "Sân con", bỏ chọn sân), không tải lại ngữ cảnh.
5. **`NO_PRICE_RULE`:** tải lại báo giá; thẻ Chi phí hiện câu lỗi, nút Xác nhận khoá.
6. **Khối thành công:** ngày viết "Thứ Sáu 13/11/2026" (`formatWeekdayDate`), cùng dạng với thẻ Chi phí, thay vì chỉ `dd/MM/yyyy`.
7. **Khối thành công (BUG-01, BUG-02):** ở 375px hai nút xếp dọc giữ cao 44px (chỉ giãn đều ở hàng ngang desktop); nhãn `dt` trên nền muted dùng chữ đậm hơn (`text-foreground/75`) để đạt tương phản ≥ 4.5:1.

## Quyết định của chủ dự án (2026-11-12)

- **UI-1:** Có tô cả khoảng giờ đã chọn. Thêm trạng thái `in-range` cho `StartSlot`: cùng tông emerald với "Đã chọn" nhưng nhạt hơn, vẫn có chữ và icon, tương phản đạt AA. Đã vẽ (biến thể `status=in-range`, node 36:786). Mobile: 18:00 "Đã chọn" + 18:30 "Cùng lượt". Desktop (16:00, 2 giờ): 16:00 "Đã chọn" + 16:30, 17:00, 17:30 "Cùng lượt". Nhãn trong ô rút gọn thành "Cùng lượt" vì "Trong khoảng" không vừa ô 73px; chú giải ghi đầy đủ "Trong khoảng đã chọn".
- **UI-2:** Mobile: khối báo lỗi nằm trong vùng dính đáy, ngay trên nút xác nhận (giữ như đề xuất).
- **UI-3:** Ô "Đã chọn" giữ nền emerald-700.
