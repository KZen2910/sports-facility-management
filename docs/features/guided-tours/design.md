# Thiết kế: Hướng dẫn sử dụng từng bước

- **Slug:** `guided-tours`
- **Trạng thái:** Đã duyệt (2026-12-05)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** không vẽ Figma (roadmap bước 19 ghi "Không"; không có màn hình mới, chỉ lớp phủ). Lớp phủ dựng bằng token Tailwind sẵn có, đối chiếu bằng Storybook.
- **ADR:** [ADR-0018](../../adr/0018-huong-dan-tung-buoc-cau-hinh-data-tour-va-bo-chay-nap-luoi.md) (mới), dựa trên [ADR-0016](../../adr/0016-widget-chat-tai-theo-tang-linh-vat-va-nguon-tra-loi-thay-duoc.md)

Thiết kế theo **đề xuất của BA cho Q1–Q8** (mục 10). Phần nào đổi nếu chủ dự án chọn khác được ghi "**phụ thuộc Qn**".

## 1. Tóm tắt giải pháp

Toàn bộ chạy ở trình duyệt: **không API mới, không đổi database** (phụ thuộc Q1; phương án máy chủ ở mục 3.2). 10 bài khai báo trong **một file cấu hình typed** (`features/guided-tours/config.ts`); phần tử đích chỉ chọn bằng `data-tour="<tên>"`, tên là union literal nên gõ sai không biên dịch. Bộ chạy gồm **máy trạng thái thuần** (test không cần DOM) + lớp hiển thị (vùng sáng, Rái Cá 2.5D bay theo đường cong, bong bóng định vị bằng `@floating-ui/dom`). Bộ chạy **mount ở layout gốc, tách khỏi `ChatWidget`** (nên sống qua chuyển trang và chạy được ở `/staff/scan`), và **nạp lười**: JS ban đầu chỉ thêm một kho trạng thái + `TourRoot` (≤ 1,5 KB gzip). Bài chỉ đổi URL, cuộn, vẽ lớp phủ – không bấm, không điền, không gọi API (chặn bằng test quét mã nguồn + E2E ghi request).

## 2. API

Không có endpoint mới, không sửa endpoint cũ, collection Postman không đổi. Dữ liệu duy nhất đọc là người đang đăng nhập qua `useMe()` (`GET /api/auth/me`, cache `["me"]` dùng chung với header / widget) để lọc bài theo vai trò và làm khoá lưu tiến độ.

### 2.1 Luồng chạy một bài (thay cho sơ đồ API)

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant W as ChatWidget / TourHint
    participant S as tour-store (tầng 0)
    participant R as TourRunner (chunk lười)
    participant P as Trang (DOM, router)
    U->>W: bấm "Hướng dẫn sử dụng" → chọn bài (hoặc "Xem ngay" ở gợi ý)
    W->>S: startTour(id, resumeStepId?)
    S-->>W: run ≠ null → đóng khung chat, ẩn nút nổi
    S->>R: TourRoot import() bộ chạy
    alt chunk lỗi mạng
        R-->>U: toast "Không mở được hướng dẫn, thử lại sau"; endTour()
    else tải xong
        R->>R: kiểm vai trò (sai vai trò → endTour, không báo lỗi)
        alt trang hiện tại không thuộc bước đầu
            R->>P: router.push(startHref) (chỉ đổi URL)
        end
        loop mỗi bước
            R->>P: tìm [data-tour=…] (MutationObserver, ≤ 5 giây, Rái Cá "đang nghĩ")
            alt không thấy / trang rỗng / lỗi
                R-->>U: bỏ bước (bỏ được) hoặc câu thay thế giữa màn hình (Rái Cá "xin lỗi")
            else thấy
                R->>P: cuộn tới (reduced-motion: tức thì)
                R-->>U: Rái Cá bay → "chỉ tay", vùng sáng, bong bóng "Bước k/n", focus vào bong bóng
            end
            U->>R: Tiếp / Quay lại / tự bấm phần tử "chờ bấm" / tự đổi trang
        end
        alt Thoát, Esc, đi lệch trang
            R->>S: lưu "Đang dở – bước k"; endTour() → nút nổi hiện lại, trả focus
        else bước cuối hoặc thấy mốc hoàn tất (vd booking-success)
            R->>S: lưu "Đã xem"; Rái Cá "vui"; endTour()
        end
    end
```

## 3. Database

### 3.1 Theo đề xuất Q1 (localStorage)
Không thay đổi. Không migration, không ERD.

### 3.2 Nếu chủ dự án chọn lưu máy chủ (phụ thuộc Q1)
Chỉ khi Q1 đổi; khi đó thêm phần backend dưới đây và thay `progress.ts` bằng hook TanStack Query (cache `["tour-progress"]`, ghi lạc quan, lỗi ghi thì bỏ qua – bài vẫn chạy):

- Migration `add_user_tour_progress`: bảng `user_tour_progress` (`user_id` FK `users.id` ON DELETE CASCADE, `tour_id` VARCHAR(40), `status` ENUM(`IN_PROGRESS`,`DONE`), `step_id` VARCHAR(40) NULL, `version` INT, `updated_at`; PK (`user_id`,`tour_id`)) và 2 cột ở `users`: `tour_hint_count` TINYINT default 0, `tour_hint_off` BOOLEAN default false.
- `GET /api/me/tours` (requireAuth) → `{ data: { progress: [...], hintCount, hintOff } }`; `PUT /api/me/tours/:tourId` (requireAuth, Zod: `tourId` thuộc danh sách bài đang có, `status`, `stepId` ≤ 40 ký tự `[a-z0-9-]`, `version` int 1–999) upsert theo `req.user.id` – không bao giờ nhận `userId` từ body; `PUT /api/me/tour-hint` (Zod: `{ shown?: true, off?: true }`).
- Lỗi: 400 `BAD_REQUEST`, 401 `UNAUTHORIZED`. Tài khoản `DEMO_READONLY_EMAILS` bị chặn ghi → phải miễn trừ 2 route này, và khi đó người xem demo dùng chung tiến độ (lý do BA đề xuất localStorage).

```mermaid
erDiagram
    users ||--o{ user_tour_progress : "có"
    users {
        int id PK
        tinyint tour_hint_count
        boolean tour_hint_off
    }
    user_tour_progress {
        int user_id PK, FK
        varchar tour_id PK
        enum status
        varchar step_id
        int version
        datetime updated_at
    }
```

## 4. Frontend

### 4.1 Màn hình

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (4 trạng thái) | Figma |
| --- | --- | --- | --- | --- | --- |
| Danh sách bài trong widget (chế độ `tours` của khung chat) | mọi trang có widget | Client, chunk lười | `useMe` | Đang tải: 3 dòng skeleton (chunk đang tải). Lỗi: "Không tải được danh sách hướng dẫn" + Thử lại (gọi lại `import()`). Rỗng: không xảy ra (khách luôn có 1 bài); chưa đăng nhập có dòng "Đăng nhập để xem thêm hướng dẫn" + nút Đăng nhập. Có dữ liệu: danh sách bài | Không |
| Lớp hướng dẫn (vùng sáng + Rái Cá + bong bóng) | 9 trang của bài | Client, chunk lười | không | Đang tải phần tử: Rái Cá "đang nghĩ", bong bóng "Rái Cá đang tìm phần này…". Lỗi / không thấy: câu thay thế giữa màn hình. Có: bước bình thường | Không |
| Bong bóng gợi ý lần đầu | trang đầu sau đăng nhập | Client, chunk lười | không | Không lấy dữ liệu | Không |

Không thuộc 5 màn hình chính; không route mới; không đổi metadata / JSON-LD / `h1` của trang nào (lớp phủ không có heading cấp 1; tiêu đề bong bóng là `<h2>` trong `role="dialog"`).

### 4.2 Vị trí file

```
web/src/features/guided-tours/
  targets.ts                 TOUR_TARGETS (44 tên, as const) + type TourTarget  — chỉ dữ liệu
  tour-attr.ts               tourAttr(name) → { "data-tour": name }  (import type, ~0 byte runtime)
  routes.ts                  RoutePattern, TourHref (union literal), matchRoute(), isSafeBookingHref()
  config.ts                  FILE CẤU HÌNH DUY NHẤT: TOURS (10 bài), PRIMARY_TOUR theo vai trò
  progress.ts                đọc / ghi localStorage (kiểm dạng bằng tay, try/catch)
  hint-policy.ts             hintEligible(raw, owner), HINT_BLOCKED_PATHS — tầng 0, rất nhỏ
  tour-store.ts              kho trạng thái tầng 0: run, chatOpen; startTour / endTour / useTourActive
  machine.ts                 máy trạng thái thuần: reduce(state, event, tour) → { state, effects }
  dom/resolve-target.ts      tìm phần tử hiển thị đầu tiên, alt, data-tour-state, hộp thoại
  dom/wait-for-target.ts     MutationObserver + hẹn 5 giây (AbortSignal)
  dom/scroll.ts              cuộn tới đích có scroll-margin, chờ cuộn xong
  dom/dialogs.ts             theo dõi hộp thoại Radix "lạ" đang mở; vùng cần né (data-tour-avoid, alert, toast)
  dom/focus-loop.ts          vòng Tab mềm giữa phần tử đích và bong bóng
  layout/placement.ts        placeMascot(), flightPath(), dockSide() – thuần
  components/tour-root.tsx           tầng 0: mount trong layout, import() runner / hint, vùng aria-live
  components/tour-runner.tsx         chunk lười: nối machine + DOM + router
  components/tour-layer.tsx          vùng sáng, mũi tên minh hoạ, Rái Cá, bong bóng (portal)
  components/tour-bubble.tsx         role="dialog", Bước k/n, Quay lại / Tiếp / Thoát
  components/tour-mascot.tsx         khung 64/96px + ACTIVE_SKIN.Flat, bay bằng WAAPI
  components/tour-list.tsx           danh sách bài trong khung chat (chunk lười)
  components/tour-hint.tsx           bong bóng gợi ý lần đầu (chunk lười)
```

### 4.3 Tải lười và ngân sách

| Phần | Nội dung | Khi nào tải | Ngân sách gzip (phần riêng) |
| --- | --- | --- | --- |
| Tầng 0 | `tour-store`, `tour-root`, `hint-policy` | JS ban đầu mọi trang | **≤ 1,5 KB** |
| Danh sách | `tour-list` + `config` + `progress` | `import()` khi bấm nút "Hướng dẫn sử dụng" / mục menu bot | ≤ 6 KB (đo **4,9 KB**) |
| Bộ chạy | `tour-runner`, `tour-layer`, `machine`, `dom/*`, `placement`, `@floating-ui/dom` (~6 KB) | `import()` khi `run ≠ null` | ≤ 22 KB (≤ 16 KB không tính floating-ui); đo **26,2 KB**, vượt vì tính cả phần lặp |
| Gợi ý | `tour-hint` + `hint-store` + `primary-tours` (không kéo `config` / `progress`) | Đã đăng nhập, đủ điều kiện gợi ý, sau 1,5 giây | ≤ 3 KB; đo **4,9 KB**, vượt vì tính cả phần lặp (SVG Rái Cá 2.5D) |

**Số đo (2026-12-06, gzip, "tính cả phần lặp"):** Turbopack nhân bản module nhỏ vào từng chunk động nên `config` nằm cả ở chunk danh sách và chunk bộ chạy, SVG Rái Cá 2.5D nằm cả ở chunk khung chat, bộ chạy và gợi ý; mỗi số trên gồm phần lặp, còn byte tải thật chỉ một lần cho mỗi chunk. Các chunk này chỉ tải khi người dùng bấm mở bài / danh sách hoặc khi đủ điều kiện gợi ý. Tầng 0 (JS ban đầu, so với build `main` đo cùng cách): `/` +1.164 B, `/venues/nha-thi-dau-binh-minh` +1.308 B, đều ≤ 1,5 KB.

- `OtterFlat` (2.5D) nằm ở chunk tầng 1 của chat; bộ chạy / gợi ý import `ACTIVE_SKIN.Flat` nên Next tách thành chunk dùng chung, không nhân đôi. Không bao giờ tải 3D trong bài (Q3).
- Trang công khai khi chưa đăng nhập: chỉ thêm tầng 0 và thuộc tính `data-tour` trong HTML. Lighthouse không bấm nút nên không chạm chunk lười. `config.ts` không được import từ tầng 0 (test quét).
- `TourRoot` render `null` trên server và khi không có bài / gợi ý → CLS 0; lớp phủ và gợi ý đều `position: fixed`.
- Đo: mở rộng `web/scripts/chunk-sizes.mjs` thêm 3 mốc chuỗi (`"Hướng dẫn: "`, `"Lần đầu dùng?"`, tên bài đầu tiên); Lighthouse Mobile `/` và `/venues/nha-thi-dau-binh-minh` trung vị 3 lần, ghi `docs/lighthouse.md`; mục tiêu ≥ 90 cả 4 hạng mục, không giảm quá 2 điểm so với lần đo bước 18.

### 4.4 Cấu hình bài (BR-01)

```ts
// routes.ts
export type RoutePattern = "/venues" | "/venues/[slug]" | "/booking/new" | "/account/bookings"
  | "/staff" | "/staff/scan" | "/staff/tasks" | "/admin/pricing" | "/admin/tasks";
/** Đường dẫn tĩnh bài được tự mở (không tham số ghi dữ liệu). */
export type TourHref = "/venues" | "/account/bookings" | "/staff" | "/staff/scan"
  | "/staff/tasks" | "/admin/pricing" | "/admin/tasks";

// config.ts
export type TourId = "browse-guest" | "book-once" | "book-recurring" | "cancel-booking" | "checkin-qr"
  | "staff-checkin" | "staff-scan" | "staff-tasks" | "admin-pricing" | "admin-tasks";

export type TourStep = {
  id: string;                    // ổn định, dùng để lưu tiến độ ("pick-date")
  path: RoutePattern;
  target: TourTarget | null;     // null = bước giữa màn hình (không vùng sáng)
  alt?: TourTarget;              // dùng khi phần tử chính đang ẩn (theo cỡ màn hình)
  kind: "show" | "await-click";  // chỉ xem | chờ người dùng tự bấm (phần tử KHÔNG ghi dữ liệu)
  text: string;                  // ≤ 160 ký tự; số ghép từ hằng số đang chạy
  optional?: boolean;            // không thấy → bỏ, không báo
  missingText?: string;          // không thấy → câu thay thế giữa màn hình
  missingTour?: TourId;          // nút kèm câu thay thế ("Xem bài Đặt sân")
  inDialog?: boolean;            // phần tử nằm trong Dialog / Sheet của Radix
  next?: { href: TourHref } | { hrefFrom: TourTarget };   // "Tiếp" thì chuyển trang
  placement?: "auto" | "top" | "bottom";
  arrow?: { from: TourTarget; to: TourTarget };            // mũi tên minh hoạ (Kanban)
};

export type Tour = {
  id: TourId;
  title: string;
  audiences: readonly ("guest" | Role)[];
  version: number;               // tăng khi đổi bước → "Đang dở" về "Chưa xem" (BR-06)
  minutes: number;               // thời lượng ước tính hiển thị ở danh sách
  startHref: TourHref;
  doneWhen?: TourTarget;         // mốc xuất hiện = người dùng tự hoàn tất (AC-05.4)
  steps: readonly TourStep[];    // 3–8 (test)
};
export const TOURS = [ /* 10 bài, thứ tự = thứ tự danh sách */ ] as const satisfies readonly Tour[];
export const PRIMARY_TOUR: Record<Role, TourId> =
  { CUSTOMER: "book-once", STAFF: "staff-checkin", ADMIN: "admin-pricing" };
```

- Chữ ghép từ hằng số như `answers/script.ts`: `MIN/MAX_DURATION_MINUTES`, `SLOT_MINUTES`, `RECURRING_MIN/MAX_WEEKS`, `ACTIVE_RECURRING_LIMIT` (`features/booking/constants.ts`), `MAX_DAYS_AHEAD`, `CANCEL_MIN_HOURS` (`chat-widget/config.ts`).
- `next.hrefFrom`: đọc thuộc tính `data-tour-href` của phần tử đó, **chỉ chấp nhận** khi khớp `^/booking/new\?courtId=\d{1,9}&date=\d{4}-\d{2}-\d{2}$` (`isSafeBookingHref`); sai → coi như không có bước chuyển trang (xử lý như phần tử không thấy).
- **Phần tử ghi dữ liệu** (`booking-confirm`, `my-booking-cancel`, `my-booking-cancel-series`, `staff-checkin-button`, `pricing-day-copy`… danh sách `WRITE_TARGETS` trong `targets.ts`) không bao giờ là `await-click` (BR-02, test). `pricing-day-edit`, `my-booking-code`, `staff-booking-block` chỉ mở hộp thoại / sheet nên được phép.

**10 bài** (bước có `*` = chỉ chạy khi người dùng chưa ở trang cụm sân, xem QT-1):

| Bài | Vai trò | `startHref` | Các bước (`target` · kiểu · cờ) |
| --- | --- | --- | --- |
| `browse-guest` Tìm sân và chọn giờ | guest | `/venues` | `venue-card`* await · `date-strip` · `venue-slot-grid` · `venue-slot-available` optional, missing "Ngày này đã kín, thử ngày khác" · `venue-price-table` (bước cuối nhắc đăng nhập để đặt) |
| `book-once` Đặt sân một lần | CUSTOMER (chính) | `/venues` | `venue-card`* await · `date-strip` · `venue-slot-available` await, `next.hrefFrom: venue-slot-grid` · `booking-start-time` · `booking-duration` · `booking-price-summary` · `booking-confirm` show ("…Rái Cá không bấm thay bạn") · `doneWhen: booking-success` |
| `book-recurring` Đặt định kỳ hằng tuần | CUSTOMER | `/venues` | `venue-card`* await · `venue-slot-available` await, `hrefFrom` · `booking-mode-recurring` await · `booking-weeks` missing "Chọn Định kỳ hằng tuần ở trên để thấy số tuần" · `booking-recurring-preview` ("có buổi trùng thì không tạo buổi nào") · `booking-confirm` show (tối đa 3 chuỗi) · `doneWhen: booking-success` |
| `cancel-booking` Huỷ đơn | CUSTOMER | `/account/bookings` | `my-bookings-tabs` · `my-booking-card` missing + `missingTour: book-once` · `my-booking-cancel` show (24 giờ, giờ VN), missing · `my-booking-cancel-series` optional · giữa màn hình: đơn huỷ chuyển sang "Đã huỷ" |
| `checkin-qr` Mã QR check-in | CUSTOMER | `/account/bookings` | `my-booking-code` await, missing + `missingTour: book-once` · `checkin-qr-image` inDialog, missing (tóm tắt nội dung hộp mã) · `checkin-text-code` inDialog optional · `checkin-code-expiry` inDialog optional (hết hạn sau giờ kết thúc, ảnh QR trong email) |
| `staff-checkin` Check-in khách | STAFF (chính) | `/staff` | `staff-venue-picker` · `staff-schedule-grid` · `staff-customer-search` · `staff-booking-block` await, missing "Hôm nay chưa có đơn…" · `staff-checkin-button` inDialog show, missing "Mở một đơn để thấy nút Check-in; nút chỉ bật khi tới giờ" |
| `staff-scan` Quét mã QR | STAFF | `/staff` | `staff-scan-link` await, `next.href: /staff/scan` · `scan-camera-start` show, `placement: bottom` ("Rái Cá không bật camera thay bạn"), optional · `scan-manual-code` · giữa màn hình: đọc kết quả rồi bấm Check-in |
| `staff-tasks` Việc của tôi | STAFF | `/staff/tasks` | `my-task-group` missing "Bạn chưa có việc nào được giao. Khi có, nút Bắt đầu nằm ở đây" · `my-task-start` optional · `my-task-done` optional · `my-task-undo` optional |
| `admin-pricing` Sửa bảng giá | ADMIN (chính) | `/admin/pricing` | `pricing-venue-select` · `pricing-court-select` · `pricing-days` · `pricing-day-edit` show ("bạn tự bấm để mở hộp sửa") · `pricing-day-copy` show · giữa màn hình: giờ thường / cao điểm / cuối tuần |
| `admin-tasks` Giao việc trên Kanban | ADMIN | `/admin/tasks` | `kanban-add` · `kanban-columns` · `kanban-col-in-progress`, `arrow: assigned → in-progress` ("kéo thẻ sang cột kế; Rái Cá không kéo thay bạn") · `kanban-filters` alt `kanban-filter-button` |

Không có bài "Xuất Excel" (Q4). Nhân viên / Quản lý không thấy bài Khách (Q6). Không hỗ trợ tham số `?tour=` (QT-2): bài chỉ mở từ widget / gợi ý, nên AC-01.4 đúng sẵn; bộ chạy vẫn kiểm vai trò lần nữa sau khi tải.

### 4.5 Bộ chạy: máy trạng thái

`machine.ts` thuần: `reduce(state, event, tour, ctx) → { state, effects[] }`. Effect là dữ liệu (`navigate(href)`, `save(progress)`, `focusBubble`, `restoreFocus`, `announce(text)`, `end`), `tour-runner.tsx` thực thi. Test phủ mọi cạnh không cần DOM.

```mermaid
stateDiagram-v2
    [*] --> routing: START(tour, resumeStepId)
    routing --> resolving: pathname khớp path của bước
    routing --> routing: không khớp → navigate(startHref | step.next)
    resolving --> showing: TARGET_FOUND (đã cuộn xong)
    resolving --> missing: TIMEOUT 5s / EMPTY_STATE / inDialog mà không có hộp thoại
    missing --> resolving: optional → bước kế (bớt 1 vào n)
    missing --> missingShown: có missingText (Rái Cá "xin lỗi", giữa màn hình)
    missingShown --> resolving: NEXT
    showing --> resolving: NEXT / BACK / USER_CLICKED (await-click)
    showing --> routing: NEXT có step.next (đổi URL)
    showing --> resolving: TARGET_LOST → bước await-click gần nhất phía trước
    showing --> hidden: FOREIGN_DIALOG mở
    hidden --> showing: FOREIGN_DIALOG đóng
    showing --> done: NEXT ở bước cuối / DONE_MARKER
    routing --> paused: PATH_CHANGED sang trang ngoài bài
    showing --> paused: PATH_CHANGED sang trang ngoài bài
    showing --> exited: EXIT (Thoát / Esc)
    done --> [*]: lưu "Đã xem", Rái Cá vui 1,5s
    paused --> [*]: lưu "Đang dở"
    exited --> [*]: lưu "Đang dở"
```

- **Bắt đầu / xem tiếp:** tìm bước đầu tiên (từ `resumeStepId` nếu có, không có thì 0) mà `path` khớp trang hiện tại → bắt đầu ở đó (bỏ các bước `*` trước nó, không tính vào n). Không khớp → `router.push(startHref, { scroll: false })` rồi bắt đầu từ bước đầu của trang đó. Bước đang dở nằm ở trang cần tham số (`/venues/[slug]`, `/booking/new`) mà người dùng không ở đó → xem tiếp từ bước đầu của bài (QT-5).
- **Đổi trang (BR-09):** `usePathname()` đổi → khớp `path` bước kế: đi tiếp (trường hợp người dùng tự bấm ô giờ, AC-03.2); khớp bước hiện tại: giữ; khớp một bước trước đó (nút Back trình duyệt): về bước cuối của trang đó; còn lại (kể cả `/login` khi hết phiên, AC-04.7): **tạm dừng**, lưu "Đang dở", không đuổi theo.
- **Đếm bước:** n = số bước của bài − bước `*` đã bỏ − bước optional đã bỏ; k tính trên các bước đã hiện. Bỏ bước làm n giảm ngay (AC-03.6).
- **Chờ bấm (`await-click`):** listener `click` (capture, passive) trên phần tử đích; người dùng bấm → bước kế (nếu là link thì đi theo nhánh đổi trang). "Tiếp" vẫn dùng được: có `next` thì đổi URL, không thì sang bước kế (bước `inDialog` khi hộp thoại chưa mở → câu thay thế ngay, không chờ 5 giây).
- **Hoàn tất thật (AC-05.4):** khi bài có `doneWhen` và mốc đó xuất hiện (MutationObserver) → `done` với lời "Bạn làm được rồi!". Lỗi 409 / mất mạng không tạo mốc nên bài ở nguyên bước, thông báo lỗi của trang vẫn hiện (bong bóng né `role="alert"`, mục 4.7).

### 4.6 Bộ chạy: định vị, cuộn, bám theo, Rái Cá

**Tìm phần tử** (`resolve-target.ts`): `document.querySelectorAll('[data-tour="x"]')` → phần tử **đầu tiên đang hiển thị** (`getClientRects().length > 0`, không nằm trong `[inert]` / `[hidden]`), vì vài đích có 2 bản theo cỡ màn hình (nút xác nhận ở thẻ và ở thanh đáy, "Thêm việc", bảng giá theo ngày). Không thấy thì thử `alt`. Thấy `[data-tour-state="empty"|"error"]` trong `main` → **không chờ**, coi là không có (BR-10). Đang có skeleton → chờ MutationObserver (`subtree, childList, attributes`) tối đa 5 giây.

**Bong bóng** dùng `@floating-ui/dom` 1.8.0: `computePosition(target, bubble, { strategy: "fixed", placement, middleware: [offset(12), flip(), shift({ padding }), size({ apply: maxHeight 40vh mobile }), arrow({ element }), hide()] })`, cập nhật bằng `autoUpdate(target, bubble, update)` (cuộn mọi tổ tiên, ResizeObserver, layout shift) + listener `visualViewport` `resize`/`scroll` (bàn phím ảo). Một callback `update` ghi luôn vị trí vùng sáng và Rái Cá bằng `style.transform` – không render React mỗi khung hình. `padding` đáy = BottomNav (`isBottomNavVisible`) + `--sfc-bottom-bar` (thanh xác nhận) trừ khi đích nằm trong thanh đó.

- **Vì sao floating-ui, không tự viết:** đã có trong cây phụ thuộc (`radix-ui` → `@radix-ui/react-popper` → `@floating-ui/react-dom` 2.1.9 → `@floating-ui/dom` **1.8.0**), ghim đúng bản này nên không nhân đôi mã khi trang quản trị đã tải Select / DropdownMenu. Phần khó tự viết đúng: theo dõi mọi tổ tiên cuộn (cột Kanban cuộn ngang, tab ngày cuộn ngang), containing block bị `transform` (bong bóng trong Sheet), lật / đẩy khi sát mép. Chi phí ~6 KB gzip, chỉ trong chunk bộ chạy. Không dùng `@floating-ui/react` (thêm ~10 KB hook không cần).
- **Đích quá lớn** (cao hơn khoảng 1/3 màn hình, ví dụ lưới giờ trên điện thoại): không có chỗ cho bong bóng ở hai phía đích mà không tràn màn hình, nên bong bóng neo mép phía có nhiều chỗ hơn và **đè lên đích** (không mũi tên); đây là ngoại lệ có chủ ý của AC-06.4 "bong bóng và đích không chồng nhau". E2E chỉ kiểm không chồng nhau khi đích ≤ 1/3 chiều cao màn hình.
- **Đích ra khỏi màn hình** (`hide().referenceHidden`, AC-05.5): bong bóng **neo mép** (trên hoặc dưới theo hướng đích) với mũi tên ↑/↓ và chữ "Phần cần xem ở phía trên/dưới"; vùng sáng ẩn.
- **Né vùng quan trọng** (BR-11, AC-05.4): mỗi lần `update` lấy hình chữ nhật của `[data-tour-avoid]` (khung camera quét, thanh xác nhận), `[role="alert"]` hiển thị và `[data-sonner-toast]`; bong bóng đè lên → đổi `placement` sang phía kia, vẫn đè → neo mép đối diện.

**Cuộn** (`scroll.ts`): đặt tạm `scroll-margin-top` (= chiều cao header dính + 16px) và `scroll-margin-bottom` (= chỗ dành cho bong bóng: 40vh trên điện thoại, 16px máy tính) lên đích rồi `scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "instant" : "smooth" })` – xử lý cả khung cuộn lồng nhau. Chờ cuộn xong: `scrollend` nếu có, không thì vị trí đứng yên 3 khung hình hoặc tối đa 800ms. Gỡ `scroll-margin` khi rời bước.

**Vùng sáng:** một `div` `fixed` trùng hình chữ nhật đích (+4px), `rounded`, `outline: 3px solid var(--ring)`, `box-shadow: 0 0 0 200vmax rgb(0 0 0 / .5)`, **`pointer-events: none`** cho cả lớp phủ – mọi chỗ đều bấm được (xem 4.8). Bước `inDialog`: không vẽ lớp tối (hộp thoại đã có overlay), chỉ viền.

**Rái Cá** (`tour-mascot.tsx`): `ACTIVE_SKIN.Flat` (2.5D, Q3) trong khung cố định 96px (≥ 640px) / 64px (< 640px), `aria-hidden`. Trạng thái do bộ chạy đặt trực tiếp (không dùng máy trạng thái chat): `thinking` khi chờ, `point` khi tới nơi, `sorry` khi câu thay thế, `happy` khi xong, `wave` ở gợi ý. `liveRef.gaze` hướng về tâm đích (mắt nhìn phần tử).

| | Máy tính (≥ 640px) | Điện thoại (< 640px, AC-06.4) |
| --- | --- | --- |
| Vị trí | Góc bong bóng gần đích nhất, lệch ra ngoài 8px, không đè đích (`placeMascot`) | Mép trái / phải màn hình **phía không có tâm đích**, ngang mép trên bong bóng |
| Hướng | Lật `scaleX(-1)` để tay chỉ về phía đích | Như máy tính; tay không với tới đích → mũi tên của bong bóng (floating-ui `arrow`) chỉ vào đích |
| Bong bóng | Rộng tối đa 320px | Rộng `100vw − 32px`, cao ≤ 40vh, cuộn trong |
| `/staff/scan` | `placement` từ cấu hình | Rái Cá ở mép trên, khung camera là `data-tour-avoid` |

**Bay theo đường cong** (`flightPath`, BR-08): Bézier bậc 2 từ vị trí cũ tới vị trí mới, điểm điều khiển = trung điểm dịch vuông góc lên trên `min(160px, 0.35 × khoảng cách)`; lấy 16 điểm mẫu làm keyframes `transform` cho `element.animate()` (WAAPI, chạy trên compositor), thời lượng `clamp(400 + 0.4 × khoảng cách, 400, 700)` ms, easing `cubic-bezier(.3,.7,.4,1)`. Lúc cất cánh đặt hướng mặt theo dấu `dx`; hạ cánh xong đổi sang hướng về đích + `point`. Bước đổi giữa chừng → `animation.cancel()` rồi bay từ vị trí hiện tại. Bước đầu: hiện ở vị trí đích (mờ dần 150ms), không bay từ góc màn hình.

**Giảm chuyển động** (AC-06.3, theo dõi `matchMedia` lúc chạy): không `animate()` vị trí, đặt thẳng vị trí mới + mờ chéo `opacity` 150ms; `OtterFlat reducedMotion` (không nhún); cuộn `behavior: "instant"`; không mũi tên chuyển động ở Kanban (vẽ tĩnh).

**Mũi tên minh hoạ** (Kanban, AC-04.5): SVG `fixed` `aria-hidden`, đường cong từ tâm cạnh phải `from` tới tâm cạnh trái `to`, chỉ vẽ khi cả hai đang hiện (máy tính); điện thoại cột rộng 85vw nên không vẽ, chữ bong bóng đã giải thích.

### 4.7 Mô hình tương tác và accessibility

**Không modal**: bài là lớp chỉ dẫn, trang vẫn dùng được hoàn toàn (người dùng phải tự bấm thật, AC-05.4). Vì vậy:

- **Chuột / chạm:** cả lớp phủ `pointer-events: none`, chỉ bong bóng (và nút trong bong bóng) nhận bấm. Bấm vào vùng tối là bấm vào trang bên dưới, **không thoát bài** (BR-07). Bấm vào đâu khiến đổi trang → nhánh đi lệch (tạm dừng). Đây là chỗ khác văn bản BR-07 cần chủ dự án biết (QT-6).
- **Bàn phím – vòng Tab mềm** (AC-06.1): mỗi bước focus chuyển vào bong bóng. Listener `keydown` ở `window` pha capture: focus ở nút cuối bong bóng + Tab → phần tử đích (đích không focus được thì đặt tạm `tabindex="-1"`, gỡ khi rời bước); Tab rời phần tử focus được cuối cùng **trong** đích → nút đầu bong bóng; Shift+Tab ngược lại. Focus đang ở chỗ khác (người dùng tự bấm ra trang) thì **không kéo về** – không phải bẫy focus cứng, nên không vi phạm WCAG 2.1.2 và người dùng thao tác trang được.
- **Phím:** `Esc` = Thoát khi focus ở bong bóng / đích / `body` và không có hộp thoại lạ đang mở; `→` / `←` = Tiếp / Quay lại **chỉ khi focus trong bong bóng**. Listener đăng ký ở `window` capture (chạy trước `document` capture của Radix `DismissableLayer`) và chỉ `stopPropagation` khi đã xử lý – nhờ vậy ở bước `inDialog`, Esc trong bong bóng thoát bài mà không đóng hộp thoại; Esc ở chỗ khác trong hộp thoại vẫn đóng hộp thoại như cũ (bài quay về bước "chờ bấm").
- **Bong bóng:** `role="dialog"`, `aria-modal="false"`, `aria-labelledby` → `<h2>` "Hướng dẫn: <tên bài>", `aria-describedby` → đoạn "Bước 2/6 – …" (phần "2/6" có `sr-only` "Bước 2 trên 6"). Focus vào chính bong bóng (`tabIndex=-1`) nên trình đọc màn hình đọc tên + mô tả **một lần** mỗi bước; **không** dùng `aria-live` cho bước (tránh đọc 2 lần). Phần tử đích được thêm id bong bóng vào `aria-describedby` (giữ giá trị cũ, trả lại đúng khi rời bước) (AC-06.2). Vùng sáng, Rái Cá, mũi tên: `aria-hidden`.
- **aria-live polite** (một `div` sr-only trong `TourRoot`, có sẵn từ đầu): chỉ cho gợi ý lần đầu (AC-02.1) và trạng thái "Rái Cá đang tìm phần này…".
- **Nút:** "Quay lại" (ẩn ở bước đầu), "Tiếp" ("Xong" ở bước cuối), "Thoát"; mỗi nút `min-h-11 min-w-11` (44px), `focus-ring` sẵn có. Màu bong bóng `bg-popover text-popover-foreground border` (đã đạt 4.5:1 sáng / tối), viền vùng sáng `--ring` (≥ 3:1 với nền), phân biệt bằng viền chứ không chỉ màu.
- **Kết thúc:** trả focus về phần tử đang focus lúc `startTour` nếu còn trong DOM và hiển thị; không còn (thường là nút trong khung chat) → nút nổi Rái Cá (hiện lại); không có nút nổi (`/staff/scan`) → `#main` (`MAIN_CONTENT_ID`) (AC-03.8).

**Hộp thoại của trang:**
- **Hộp thoại lạ** (người dùng tự mở hộp xác nhận huỷ, sheet bộ lọc…; `dialogs.ts` theo dõi `body` bằng MutationObserver `childList` + `[role="dialog"|"alertdialog"][data-state="open"]` không chứa đích): lớp hướng dẫn **ẩn** (`hidden`), hiện lại khi hộp thoại đóng. Lý do: Radix modal đặt `aria-hidden` và `pointer-events: none` ngoài hộp thoại, và giữ focus trong hộp thoại.
- **Bước `inDialog`** (mã QR, nút Check-in trong sheet): lớp hướng dẫn **portal vào chính `DialogContent`** chứa đích (`target.closest('[role="dialog"]')`) để Radix coi là bên trong: focus vào bong bóng được, bấm bong bóng không đóng hộp thoại. floating-ui `strategy: "fixed"` tự xử lý containing block bị `transform`. Hộp thoại đóng (đích mất) → về bước "chờ bấm" trước đó.

### 4.8 Ẩn widget, danh sách bài, gợi ý lần đầu

**`tour-store.ts` (tầng 0)** – cùng kiểu `live-chat/unread-store.ts` (file lá, chỉ import React):
`{ run: { tourId: string; resumeStepId: string | null; returnFocus: HTMLElement | null; nonce: number } | null; chatOpen: boolean }`, hàm `startTour`, `endTour`, `setChatOpen`, hook `useTourRun()`, `useTourActive()`.

**Sửa widget chat (ít nhất có thể):**
- `ChatWidget`: `useTourActive()` → khi `true`: `setOpen(false)` (không trả focus), `ChatLauncher` nhận `hidden` (giữ `ChatSpacer` để không dời bố cục); gọi `setChatOpen(open)` để gợi ý biết khung đang mở. Trang ẩn widget giữ nguyên.
- `ChatHeader` slot `actions`: nút icon (`BookOpen` của lucide) `aria-label="Hướng dẫn sử dụng"`, đứng trước "Bắt đầu lại" (AC-01.1). `ChatPanel` thêm chế độ `mode: "bot" | "staff" | "tours"`; `tours` render `lazy(() => import("@/features/guided-tours/components/tour-list"))` trong Suspense + ErrorBoundary (4 trạng thái ở 4.1), có nút "Quay lại trò chuyện".
- Bot: thêm intent `tours` ("Hướng dẫn sử dụng", mọi vai trò) với `action: "tours"` mở cùng danh sách; thêm trường tuỳ chọn `tour?: TourId` vào `IntentContent` → `AnswerLinks` render thêm nút "Xem hướng dẫn từng bước" (gọi `startTour`) cho `how-to-book` (guest: `browse-guest`, khách: `book-once`), `recurring`, `cancel-policy`, `check-in-qr` (khách), `staff-scan`, `staff-tasks`, `admin-pricing`, `admin-kanban`. Nút này là **hành động**, không tính vào 2 nút liên kết (QT-4). Bài không thuộc vai trò hiện tại thì không render nút.

**`tour-list.tsx`:** bài lọc theo `me.data?.role ?? "guest"`; mỗi dòng: tên, "n bước · khoảng m phút", nhãn trạng thái ("Chưa xem" / "Đang dở – bước k/n" / "Đã xem"). Bấm bài "Đang dở" → hai nút trong dòng "Xem tiếp từ bước k" / "Bắt đầu lại" (AC-01.2). Chưa đăng nhập: thêm dòng "Đăng nhập để xem thêm hướng dẫn" + nút Đăng nhập (`authLink("/login", …)` như khung chat). `/staff/scan`, `/offline` không có widget nên không mở được danh sách ở đó (AC-01.6).

**Gợi ý lần đầu** (US-02): `TourRoot` (tầng 0) khi `me.data` có (đã đăng nhập) và **tất cả** đúng: trang không thuộc `HINT_BLOCKED_PATHS` (`/staff/scan`, `/offline`, `/booking/new` – Q8, chờ trang kế), chưa gợi ý trong phiên (`sessionStorage["sfc-tour-hinted"] !== owner`), không có bài đang chạy, khung chat đóng, `hintEligible(localStorage)` đúng → chờ `document.readyState === "complete"` rồi 1,5 giây; trong lúc chờ có `keydown` / `pointerdown` thì huỷ (thử lại ở trang kế). Hết 1,5 giây, kiểm lại không có `[role=dialog][data-state=open]` → `import()` `tour-hint` → hiện bong bóng cạnh nút nổi (Rái Cá `wave`), ghi `sfc-tour-hinted = owner`, tăng `hints`. Không lấy focus; vùng aria-live đọc câu gợi ý một lần. "Xem ngay" → `startTour(PRIMARY_TOUR[role])`; "Để sau" / Esc (khi không có hộp thoại) / bấm ra ngoài → ẩn; "Không hiện lại" → `noHint = true`. `useLogout` xoá thêm `sfc-tour-hinted` (cùng chỗ đang gọi `clearChatHistory()`), nên lần đăng nhập sau được gợi ý lại (tối đa 2, Q2). Chưa đăng nhập: không bao giờ tải gì (AC-02.6).

### 4.9 Lưu tiến độ (phụ thuộc Q1)

- `localStorage["sfc-tours:v1"]` = `{ v: 1, owners: { [owner]: { t: { [tourId]: { s: "doing" | "done", step?: string, ver: number } }, hints: number, noHint: boolean, at: number } } }`; `owner` = `"u:<id>"` (id số, không email / tên) hoặc `"guest"`. Giữ tối đa 5 owner (bỏ `at` cũ nhất). **Không lưu dữ liệu cá nhân** – chỉ mã bài, mã bước, số đếm.
- Đọc: `JSON.parse` trong try/catch, kiểm dạng **bằng tay** (không Zod, như `history.ts`): sai dạng / sai `v` / `tourId` không còn / `step` không còn → bỏ phần đó. `ver` khác `version` hiện tại: "doing" → coi như chưa xem, "done" giữ (BR-06).
- Ghi: mỗi khi hiện bước mới (`doing` + `step`), khi tạm dừng / thoát, khi xong (`done`). Tải lại trang giữa bài: bài không tự chạy lại, danh sách hiện "Đang dở" (đã ghi ở bước gần nhất).
- `hintEligible`: storage dùng được (thử `setItem`/`removeItem` một khoá tạm) **và** `!noHint` **và** `hints < 2` **và** chưa bài nào có trạng thái (mở bất kỳ bài nào = tắt gợi ý, AC-02.4). `localStorage` lỗi / bị chặn → bài vẫn chạy, không nhớ, **không** gợi ý (BR-05). Đăng xuất không xoá.

### 4.10 Danh sách `data-tour` cần thêm (44 tên)

Thêm bằng `{...tourAttr("tên")}` (spread, kiểu `TourTarget`). Thuộc tính phụ: `data-tour-href` (1 chỗ), `data-tour-state` (3 chỗ), `data-tour-avoid` (2 chỗ).

| Tên | File (`web/src/…`) | Phần tử |
| --- | --- | --- |
| `venue-card` | `features/browse/components/venue-card.tsx` | `<article>` thẻ cụm sân |
| `date-strip` | `features/browse/components/date-strip.tsx` | phần tử `role="radiogroup"` (dùng chung `/venues/[slug]` và `/booking/new`) |
| `venue-slot-grid` | `features/browse/components/availability-body.tsx` | `div` bọc lưới (cả nhánh bảng máy tính và lưới điện thoại) + `data-tour-href="/booking/new?courtId=<sân đang chọn>&date=<ngày>"` |
| `venue-slot-available` | `features/browse/components/slot-cell.tsx` | `Link` của ô `AVAILABLE` trong `CellShell` |
| `venue-price-table` | `features/browse/components/price-table.tsx` | `<section>` bảng giá |
| (`data-tour-state="empty"`) | `features/browse/components/availability-body.tsx` | `<p>` "Ngày này đã hết giờ trống…" |
| `booking-start-time` | `features/booking/components/start-time-picker.tsx` | phần tử `aria-label="Chọn giờ bắt đầu"` |
| `booking-duration` | `features/booking/components/duration-picker.tsx` | phần tử `aria-label="Chọn thời lượng"` |
| `booking-mode-recurring` | `features/booking/components/booking-mode-picker.tsx` | lựa chọn "Định kỳ hằng tuần" |
| `booking-weeks` | `features/booking/components/weeks-picker.tsx` | phần tử gốc |
| `booking-recurring-preview` | `features/booking/components/recurring-preview.tsx` | `<section>` gốc |
| `booking-price-summary` | `features/booking/components/price-summary.tsx` | `<section>` gốc |
| `booking-confirm` | `features/booking/components/confirm-bar.tsx` | `Button` trong `ConfirmButton` (2 bản: thẻ ≥ 1024px, thanh đáy) |
| (`data-tour-avoid`) | `features/booking/components/confirm-bar.tsx` | `div` gốc `MobileConfirmBar` |
| `booking-success` | `features/booking/components/booking-success.tsx`, `recurring-success.tsx` | `<h2>` tiêu đề thành công (mốc `doneWhen`) |
| `my-bookings-tabs` | `features/my-bookings/components/my-bookings-page.tsx` | `<nav aria-label="Loại đơn">` |
| `my-booking-card` | `features/my-bookings/components/booking-card.tsx` | `<article>` |
| `my-booking-code` | `booking-card.tsx` | `Button` "Mã check-in" |
| `my-booking-cancel` | `booking-card.tsx` | `Button` "Huỷ đơn" |
| `my-booking-cancel-series` | `booking-card.tsx` | `Button` "Huỷ cả chuỗi" |
| `checkin-qr-image` | `features/check-in/components/check-in-code-dialog.tsx` | `Image` mã QR |
| `checkin-text-code` | `check-in-code-dialog.tsx` | khối "Mã chữ (khi camera không quét được)" |
| `checkin-code-expiry` | `check-in-code-dialog.tsx` | dòng hạn dùng mã |
| `staff-scan-link` | `features/staff-schedule/components/staff-schedule-page.tsx` | `Link` "Quét mã" trong `PageHeader` |
| `staff-venue-picker` | `features/staff-schedule/components/venue-picker.tsx` | `div` có `<select>` và `<p>` khi chỉ 1 cụm (cả hai nhánh) |
| `staff-schedule-grid` | `features/staff-schedule/components/schedule-grid.tsx` | phần tử gốc lưới |
| `staff-booking-block` | `features/staff-schedule/components/booking-block.tsx` | `<button>` khối đơn |
| `staff-checkin-button` | `features/staff-schedule/components/booking-detail-sheet.tsx` | `Button` "Check-in" |
| `staff-customer-search` | `features/staff-schedule/components/customer-search.tsx` | `div role="search"` |
| `scan-camera-start` | `features/check-in/components/scan-page.tsx` | `Button` "Bật camera" |
| `scan-manual-code` | `scan-page.tsx` | `<section aria-labelledby="manual-title">` |
| (`data-tour-avoid`) | `scan-page.tsx` | `<section aria-label="Camera quét mã">` |
| `my-task-group` | `features/tasks/components/my-tasks-page.tsx` | `<section>` mỗi nhóm trạng thái |
| `my-task-start` / `my-task-done` / `my-task-undo` | `my-tasks-page.tsx` | `Button` hành động: `undo` → `my-task-undo`; `to === "IN_PROGRESS"` → `my-task-start`; `to === "DONE"` → `my-task-done` |
| `pricing-venue-select` / `pricing-court-select` | `features/pricing/components/court-picker.tsx` | bọc từng `SelectField` (hoặc thêm prop `tour` cho `SelectField`) |
| `pricing-days` | `features/pricing/components/week-view.tsx` | `div` bọc `TabsList` (< 1024px) và `div` lưới 4 cột (≥ 1024px) |
| `pricing-day-edit` / `pricing-day-copy` | `features/pricing/components/day-card.tsx` | `Button` "Sửa", "Áp dụng cho ngày khác" |
| `kanban-add` | `features/tasks/components/board-toolbar.tsx` | 2 `Button` "Thêm việc" (≥ 1024px và < 1024px) |
| `kanban-filters` | `board-toolbar.tsx` | phần tử gốc `FilterFields` bản máy tính (thêm prop) |
| `kanban-filter-button` | `board-toolbar.tsx` | `Button` "Lọc" (< 1024px) |
| `kanban-columns` | `features/tasks/components/board-columns.tsx` | phần tử chứa các cột |
| `kanban-col-assigned` / `kanban-col-in-progress` | `board-columns.tsx` | `<section>` cột ASSIGNED / IN_PROGRESS (map `Record<TaskStatus, TourTarget \| undefined>`) |
| (`data-tour-state`) | `components/feedback/empty-state.tsx`, `section-error.tsx` | phần tử gốc: `"empty"` / `"error"` |

`WRITE_TARGETS` = `booking-confirm`, `my-booking-cancel`, `my-booking-cancel-series`, `staff-checkin-button`, `pricing-day-copy`, `my-task-start`, `my-task-done`, `my-task-undo`, `scan-camera-start` (bật camera cũng cấm làm hộ).

### 4.11 Không làm thay người dùng (BR-02)

- Mã `features/guided-tours/**` không import API client (`@/lib/api`, `features/*/api`), không có `fetch(`, `.click(`, `dispatchEvent(`, `requestSubmit(`, `.submit(`, `getUserMedia`, `dangerouslySetInnerHTML` – test quét mã nguồn (mục 6).
- Điều hướng chỉ qua `router.push` tới `TourHref` (union literal) hoặc href đã qua `isSafeBookingHref`; `/booking/new` không ghi gì khi mở (đã kiểm: tạo đơn chỉ ở `useCreateBooking` / `useCreateRecurring` khi bấm nút).
- E2E ghi mọi request có method ∉ {GET, HEAD, OPTIONS} tới `/api/` trong lúc bài chạy (chỉ bấm Tiếp / Quay lại / Thoát) → phải bằng 0.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đổi giao diện làm mất `data-tour` | Tên là union literal (gõ sai không biên dịch); `targets.scan.test.ts` kiểm mọi tên trong cấu hình có trong `web/src` và không có tên thừa; E2E từng bài |
| Dữ liệu demo / CI phụ thuộc giờ (lịch hôm nay trống, đơn ngoài cửa sổ check-in, giờ đã qua) | Bài không giả định dữ liệu: bước phụ thuộc dữ liệu có `optional` / `missingText`; nút Check-in chỉ được chỉ, không cần bật. E2E kiểm "đúng đích **hoặc** đúng câu thay thế" theo `data-resolution` của bong bóng; nhánh có dữ liệu của Huỷ đơn / Mã QR do test tự tạo đơn **2–13 ngày tới** qua API (luôn > 24 giờ, không phụ thuộc giờ chạy) |
| Xung đột với Radix Dialog / Sheet (focus, `aria-hidden`, bấm ngoài đóng hộp thoại) | Hộp thoại lạ → ẩn lớp; bước `inDialog` → portal vào hộp thoại; Esc bắt ở `window` capture (4.7) |
| Gợi ý lần đầu bật lên trong các E2E đang có (che nút, đổi focus) | `auth.setup.ts` ghi thêm `origins[].localStorage` `sfc-tours:v1` với `noHint: true` cho từng tài khoản (id lấy từ `/api/auth/me`); chỉ `guided-tours.spec.ts` xoá khoá này |
| Lệch vị trí khi cuộn lồng nhau, bàn phím ảo, xoay màn hình | `autoUpdate` theo dõi mọi tổ tiên cuộn + ResizeObserver + layout shift; thêm `visualViewport`; ghi vị trí bằng transform trong một callback |
| Bong bóng che thông báo lỗi / toast / thanh xác nhận / khung camera | Danh sách vùng né (4.6) + `padding` đáy theo BottomNav và `--sfc-bottom-bar` |
| Chunk lười lọt vào JS ban đầu, Lighthouse tụt | Test quét: `app/layout.tsx` chỉ import `TourRoot`; `tour-root.tsx` không import tĩnh `tour-runner`, `tour-hint`, `tour-list`, `config`; ESLint `no-restricted-imports` `@floating-ui/dom` ngoài `features/guided-tours/components/tour-*` và `layout/`, `dom/`; đo chunk + Lighthouse (4.3) |
| Rò listener / observer khi chuyển bước, thoát | Mỗi bước một `AbortController`; cleanup gỡ `autoUpdate`, MutationObserver, `scroll-margin`, `tabindex`, `aria-describedby` đã thêm; test component kiểm thuộc tính trả lại đúng |
| Nội dung bài lệch quy tắc thật (1–4 giờ, 24 giờ, 2–12 tuần) | Số ghép từ hằng số; `config.test.ts` so chuỗi với hằng số |
| Hai tab cùng ghi tiến độ | Ghi đè cuối thắng; chấp nhận (chỉ là trạng thái hướng dẫn) |
| `localStorage` đầy / bị chặn (Safari riêng tư) | try/catch mọi truy cập; lỗi → chạy không nhớ, không gợi ý |
| Người dùng bị "kẹt" trong lớp phủ | Không có bẫy cứng: lớp phủ không chặn bấm, Thoát / Esc luôn có, đi lệch trang tự tạm dừng |

## 6. Kế hoạch test

Vitest (+ jsdom cho component, `// @vitest-environment jsdom`), Playwright cho E2E. jsdom không có layout thật → logic vị trí test qua hàm thuần `placement.ts`; floating-ui được mock ở test component.

| File test | Kiểm |
| --- | --- |
| `config.test.ts` | Mỗi bài 3–8 bước; `text`/`missingText` ≤ 160 ký tự, có dấu tiếng Việt; id bài / bước không trùng; `WRITE_TARGETS` không bao giờ `await-click`; mỗi vai trò có bài chính; khách đăng nhập không thấy `browse-guest`, STAFF / ADMIN không thấy bài Khách; số trong chữ khớp hằng số; `startHref` / `next.href` thuộc `TourHref` |
| `targets.scan.test.ts` (đọc mã nguồn) | Mọi `TourTarget` dùng trong `config.ts` có `tourAttr("x")` trong `web/src` (ngoài `guided-tours/` và file test); mọi tên trong `TOUR_TARGETS` được ít nhất một bước dùng (BR-13, AC-05.6) |
| `guided-tours.bundle.test.ts` (đọc mã nguồn) | Mục 4.11 (không fetch / API / click / dispatchEvent / requestSubmit / getUserMedia / innerHTML); ranh giới import tầng 0 (mục 5); `@floating-ui/dom` chỉ trong chunk bộ chạy |
| `routes.test.ts` | `matchRoute` (`/venues/abc` khớp `[slug]`, `/venues/abc/x` không, dấu `/` cuối); `isSafeBookingHref` từ chối `//evil`, `javascript:`, thiếu / thừa tham số |
| `machine.test.ts` | Mọi cạnh sơ đồ 4.5: bắt đầu giữa bài, xem tiếp, đổi trang khớp bước kế / bước trước / trang lạ → tạm dừng, `/login` → tạm dừng; hết 5 giây → bỏ / câu thay thế; `inDialog` không có hộp thoại → câu thay thế ngay; mất đích → về bước chờ bấm; `doneWhen`; đếm k/n khi bỏ bước; effect `save` đúng ở mỗi nhánh |
| `progress.test.ts` | JSON hỏng, sai `v`, bài / bước không còn, `ver` đổi (doing → chưa xem, done giữ), tối đa 5 owner, `localStorage` ném lỗi |
| `hint-policy.test.ts` | Điều kiện AC-02.1–02.6, Q8 (`/booking/new`), tối đa 2 lần, `noHint`, đã mở bài, storage lỗi → không gợi ý |
| `placement.test.ts` | `placeMascot` (điện thoại: mép đối diện tâm đích; máy tính: không đè đích, lật đúng hướng), `flightPath` (thời lượng 400–700ms, điểm điều khiển phía trên, 16 mẫu), neo mép khi đích khuất / đè vùng né |
| `dom/resolve-target.test.ts` | Phần tử hiển thị đầu tiên; `alt` khi chính bị ẩn; `data-tour-state` → không chờ; chờ MutationObserver rồi thấy; huỷ bằng AbortSignal |
| `components/tour-bubble.test.tsx` | `role="dialog"` tên "Hướng dẫn: …", sr "Bước 2 trên 6", ẩn Quay lại ở bước 1, "Xong" ở bước cuối, `→`/`←` chỉ khi focus trong bong bóng |
| `components/tour-runner.test.tsx` | Focus vào bong bóng mỗi bước; `aria-describedby` của đích được thêm rồi trả lại nguyên; vòng Tab mềm (không kéo focus khi người dùng ở ngoài); Esc thoát + lưu "doing" + trả focus (đích ban đầu → nút nổi → `#main` (`MAIN_CONTENT_ID`)); reduced-motion không gọi `animate()`; hộp thoại lạ mở → lớp ẩn; sai vai trò → kết thúc im lặng |
| `components/tour-list.test.tsx` | Lọc theo vai trò; nhãn trạng thái; "Xem tiếp từ bước k" / "Bắt đầu lại"; khách có dòng Đăng nhập; lỗi tải chunk → Thử lại |
| `components/tour-hint.test.tsx` | Không lấy focus, live region nhận chữ một lần; 3 nút; Esc / bấm ngoài = Để sau |
| Hồi quy chat-widget (bổ sung test có sẵn) | `chat-widget.test.tsx`: bài chạy → khung đóng, nút nổi ẩn, xong bài hiện lại; `chat-header`: nút "Hướng dẫn sử dụng" đứng trước "Bắt đầu lại"; `script.test.ts`: intent `tours`, mọi `tour` trỏ bài tồn tại và đúng vai trò, vẫn ≤ 2 link; `chat-widget.bundle.test.ts` vẫn pass; `useLogout` xoá `sfc-tour-hinted` |

**E2E** `web/e2e/guided-tours.spec.ts` + helper `web/e2e/tour-support.ts`; thêm vào `testMatch` của project `mobile` (`/(mobile|guided-tours)\.spec\.ts/`) để mỗi bài chạy ở **375px và máy tính** (BR-13):
- Helper `openTour(page, title)` mở qua widget (đường thật); `recordWrites(page)` ghi request ghi tới `/api/`; `expectStep(page, step)` đọc `data-step-id` và `data-resolution` (`target` | `missing`) trên bong bóng: `target` → hình chữ nhật vùng sáng trùng `[data-tour=…]` (±4px) và `aria-describedby` của đích chứa id bong bóng; `missing` → bong bóng có `missingText` của bước. Helper lấy chữ / tên từ `config.ts` (import thẳng file cấu hình, không chép chuỗi).
- Mỗi bài (10 × 2): chạy hết bằng "Tiếp", mỗi bước gọi `expectStep`; số ghi = 0; ở giữa bài `Esc` → lớp biến mất, nút nổi hiện, mở lại danh sách thấy "Đang dở – bước k/n".
- Thêm: (a) `book-once` – người dùng **tự bấm** ô trống đầu tiên (ngày `vnDate(3)`, như `pickFirstFreeSlot`) → bài sang `/booking/new`, số bước liên tục; (b) đi lệch: đang ở `/booking/new` bấm menu "Đơn của tôi" → bài tạm dừng; (c) `staff-scan` chạy trên `/staff/scan`, không có request ghi, không tự bật camera; (d) gợi ý lần đầu ở tài khoản đã xoá `sfc-tours:v1`: hiện sau ~1,5 giây, không lấy focus, "Để sau" → tải lại không hiện lại; (e) `reducedMotion: "reduce"` (Playwright `emulateMedia`) → bài chạy, vùng sáng đúng đích.
- **Không phụ thuộc giờ chạy:** không giả định ô trống / đơn hôm nay / nhãn giờ trực; chấp nhận cả 2 nhánh qua `data-resolution`; dữ liệu cần thì tự tạo đơn 2–13 ngày tới trong `beforeAll` (ngoài cửa sổ ghi request), tìm ô trống bằng API giờ trống như helper hiện có.

Kiểm tay (QA ghi trong test-cases): Lighthouse Mobile 2 trang; tab Network không có chunk bộ chạy trước khi mở bài; NVDA đọc mỗi bước một lần; sáng / tối; xoay điện thoại / bàn phím ảo trên `/staff` (ô tìm khách); bước `inDialog` trên Sheet nhân viên ở 375px.

## 7. Danh sách task

### Backend
Không có task (theo Q1 = localStorage). Nếu Q1 chọn máy chủ: thêm BE-1 migration `add_user_tour_progress`, BE-2 module `me-tours` (routes / controller / service / schema Zod, `requireAuth`, upsert theo `req.user.id`) + test Supertest, BE-3 miễn trừ chặn ghi tài khoản demo cho 2 route, BE-4 Postman.

### Frontend
- [ ] **FE-1** Thêm `@floating-ui/dom@1.8.0` (ghim); ESLint `no-restricted-imports` cho `@floating-ui/dom`; `guided-tours.bundle.test.ts`.
- [ ] **FE-2** `targets.ts`, `tour-attr.ts`, `routes.ts` (+ test), `config.ts` 10 bài (+ `config.test.ts`).
- [ ] **FE-3** Gắn 44 `data-tour` + `data-tour-href` / `-state` / `-avoid` theo bảng 4.10; `targets.scan.test.ts`; test component có sẵn của các file bị sửa vẫn pass.
- [ ] **FE-4** `progress.ts`, `hint-policy.ts` + test.
- [ ] **FE-5** `tour-store.ts`, `TourRoot` mount trong `app/layout.tsx` (sau `ChatWidget`); sửa `ChatWidget` (ẩn nút, đóng khung, `setChatOpen`); `useLogout` xoá `sfc-tour-hinted` + test.
- [ ] **FE-6** `machine.ts` + `machine.test.ts`.
- [ ] **FE-7** `dom/*` (resolve, wait, scroll, dialogs, focus-loop) + test.
- [ ] **FE-8** `layout/placement.ts` + test.
- [ ] **FE-9** `tour-runner`, `tour-layer`, `tour-bubble`, `tour-mascot` (floating-ui, bay WAAPI, giảm chuyển động, mũi tên Kanban, portal `inDialog`, vùng né) + test component + story Storybook (bong bóng sáng / tối, 375px).
- [ ] **FE-10** Widget: nút slot `actions`, chế độ `tours` + `tour-list`; intent `tours`; trường `tour` + nút "Xem hướng dẫn từng bước" trong `AnswerLinks` + test.
- [ ] **FE-11** `tour-hint` + test.
- [ ] **FE-12** E2E: `tour-support.ts`, `auth.setup.ts` ghi `noHint`, `guided-tours.spec.ts` (20 lượt bài + 5 kịch bản thêm), sửa `testMatch` project `mobile`.
- [ ] **FE-13** Đo chunk (`npm run size`, thêm mốc), Lighthouse `/` và `/venues/nha-thi-dau-binh-minh`, ghi `docs/lighthouse.md`; chạy `lint`, `typecheck`, `test`, `build`, `e2e`.

## 8. Thư viện mới

| Gói | Phiên bản (ghim) | Loại | Lý do |
| --- | --- | --- | --- |
| `@floating-ui/dom` | `1.8.0` | dependency | Định vị bong bóng + theo dõi cuộn / đổi cỡ (mục 4.6). Đã có trong `node_modules` qua `radix-ui@1.8.1`; khai báo trực tiếp để không phụ thuộc gói bắc cầu, cùng bản nên không thêm mã trùng |

Không thêm: thư viện tour (driver.js, react-joyride, shepherd – lý do ở ADR-0018), thư viện animation (WAAPI + CSS), thư viện focus trap (vòng Tab mềm tự viết ~40 dòng), Zod ở trình duyệt cho `progress.ts` (kiểm tay như `history.ts`).

## 9. Quyết định kiến trúc

[ADR-0018 – Hướng dẫn từng bước: cấu hình typed, mốc `data-tour`, bộ chạy nạp lười, không thao tác thay người dùng](../../adr/0018-huong-dan-tung-buoc-cau-hinh-data-tour-va-bo-chay-nap-luoi.md). Ảnh hưởng 9 trang hiện có và các bước sau thêm bài (20, 22, 24).

## 10. Câu hỏi mở

### Trả lời câu hỏi của BA (đề xuất Tech Lead, chủ dự án chốt)
- **Q1 – Lưu ở đâu:** đồng ý **localStorage** theo tài khoản. Thêm lý do kỹ thuật: tài khoản demo bị chặn ghi (`DEMO_READONLY_EMAILS`) nên lưu máy chủ phải mở ngoại lệ ghi cho demo. Chọn máy chủ → mục 3.2 + task BE.
- **Q2 – Tần suất gợi ý:** tối đa **2 lần**. Không cần chế độ "luôn hiện" cho demo: người xem portfolio dùng trình duyệt của họ, localStorage trống nên **luôn được gợi ý** lần đầu.
- **Q3 – 3D hay 2.5D:** **2.5D**. 3D bay toàn trang cần canvas phủ màn hình (~245 KB chunk 3D, giật trên điện thoại); 2.5D đã có `point`, `thinking`, `sorry`, `happy`.
- **Q4 – Xuất Excel:** bỏ khỏi bước này; bước 20 thêm 1 khai báo + `data-tour` + 1 E2E.
- **Q5 – Khách chưa đăng nhập:** có bài `browse-guest`, không tự gợi ý; đăng nhập giữa bài → đổi trang sang `/login` → bài tạm dừng, không tự nối.
- **Q6 – Nhân viên / Quản lý xem bài Khách:** không. Nếu muốn Quản lý xem mọi bài: chỉ sửa `audiences` trong cấu hình.
- **Q7 – Dữ liệu demo trống:** không tạo dữ liệu giả; câu thay thế (BR-10).
- **Q8 – Gợi ý trên trang ẩn widget / đang điền form:** đồng ý; `HINT_BLOCKED_PATHS` = `/staff/scan`, `/offline`, `/booking/new`.

### Câu hỏi kỹ thuật thêm
- [ ] **QT-1 – Điểm bắt đầu bài Khách:** requirements cho bài 1–3 bắt đầu ở `/venues/[slug]` nhưng không nói cụm nào khi người dùng đang ở trang khác. Đề xuất: đang ở một trang cụm sân thì bắt đầu ngay ở đó; không thì mở `/venues` và thêm bước "Chọn một cụm sân" (chờ người dùng bấm thẻ, bước `*` ở 4.4). Không ghi cứng slug cụm demo (dữ liệu đổi là vỡ).
- [ ] **QT-2 – Tham số `?tour=`:** đề xuất **không** hỗ trợ mở bài bằng URL (không cần cho chức năng, bớt một đường vào phải kiểm quyền). AC-01.4 vẫn đúng.
- [ ] **QT-3 – Phần tử thay thế theo "đang ẩn" thay vì "< 640px":** Kanban và Bảng giá đổi bố cục ở 1024px, không phải 640px; đề xuất `alt` dùng khi phần tử chính không hiển thị (đúng ở mọi cỡ), BR-11 hiểu theo nghĩa này.
- [ ] **QT-4 – Nút "Xem hướng dẫn từng bước" trong câu trả lời bot:** đề xuất là **hành động** riêng, không tính vào 2 nút liên kết (intent `cancel-policy` đang có đủ 2 link).
- [ ] **QT-5 – Xem tiếp bước nằm ở trang cần tham số** (`/booking/new?courtId=…`): bài không tự dựng lại URL đó; đề xuất xem tiếp từ bước đầu của bài, trừ khi người dùng đang đứng đúng trang của bước đó.
- [ ] **QT-6 – Vùng tối không chặn bấm:** đề xuất cả lớp phủ `pointer-events: none` (người dùng bấm được mọi chỗ, bấm vùng tối không thoát bài, đổi trang thì bài tạm dừng). Phương án chặn bấm vùng tối (4 khối chắn quanh đích) làm vuốt cuộn trên điện thoại khó chịu và dễ gây cảm giác "bị khoá"; không đề xuất.
- [ ] **QT-7 – Esc ở bước trong hộp thoại:** Esc khi focus trong bong bóng / đích = thoát bài (hộp thoại giữ nguyên); Esc ở chỗ khác trong hộp thoại = đóng hộp thoại như hiện nay, bài quay lại bước "chờ bấm".

> **Chủ dự án duyệt 2026-12-05: theo đề xuất** – Q1 lưu tiến độ localStorage theo tài khoản; Q2 gợi ý tối đa 2 lần, không tự bật lại; Q3 Rái Cá 2.5D; Q4 bài Xuất Excel để bước 20; Q5 khách chưa đăng nhập 1 bài, không tự gợi ý; Q6 nhân viên / quản lý không xem bài khách; Q7 dữ liệu trống dùng câu thay thế; Q8 không gợi ý ở /staff/scan, /offline, /booking/new; QT-1..QT-7 theo đề xuất Tech Lead.
