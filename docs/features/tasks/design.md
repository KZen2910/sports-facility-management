# Thiết kế: Bảng Kanban công việc

- **Slug:** `tasks`
- **Trạng thái:** Đã duyệt 2026-11-24 (cùng requirements.md)
- **Yêu cầu:** [requirements.md](requirements.md) – thiết kế theo **đề xuất mặc định Q1–Q16 (đã chốt 2026-11-24)**; chỗ phụ thuộc ghi `[Qn]`. Câu hỏi của Tech Lead: mục 8 (`TL-1`..`TL-14` đã chốt). Câu hỏi QA: mục 9 (`Q-QA-01`..`Q-QA-13` đã chốt 2026-11-24 theo đề xuất – chỗ sửa ghi `[Q-QA-xx]`)
- **Google Doc:** KHÔNG DÙNG
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước Figma – `/admin/tasks` là màn hình chính)
- **ADR mới:** [ADR-0013](../../adr/0013-bang-cong-viec-khoa-bang-vi-tri-so-nguyen-va-phien-ban.md)

## 1. Tóm tắt giải pháp

Module API mới `tasks` với hai router: `/api/admin/tasks` (chỉ `ADMIN`: bảng, tạo, sửa / giao, kéo thả, xoá, danh sách người làm) và `/api/staff/tasks` (chỉ `STAFF`: việc của tôi, chuyển một bước). **Mọi lệnh ghi** chạy trong một transaction mà câu đầu tiên là `SELECT … FROM task_boards WHERE id = 1 FOR UPDATE` (khoá bảng – xếp hàng mọi lệnh ghi việc), rồi đọc thường, kiểm bằng **hàm thuần** (`tasks.rules.ts`), và ghi bằng `UPDATE … WHERE id = ? AND version = ?`. Thứ tự trong cột lưu bằng **số nguyên có khoảng cách 1024** (đánh lại số cả cột khi hết khe); cột Xong sắp theo `completed_at`. Cột `version` cho khoá lạc quan (409 `TASK_CHANGED`). Khoá ngoại của `tasks` được **giữ** – chứng minh không tạo vòng chờ với đặt sân ở mục 3.3 (ADR-0013). Web: `/admin/tasks` dùng dnd-kit (chuột, nhấn giữ 0,25 s, bàn phím, thông báo tiếng Việt), cập nhật lạc quan + hoàn tác khi lỗi, tự làm mới 60 s (tạm dừng khi kéo / sửa); `/staff/tasks` dùng nút.

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | US |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/tasks` | ADMIN | Bảng 4 cột, lọc (cụm, người làm, hạn), cột Xong giới hạn `doneLimit` | US-01 |
| GET | `/api/admin/tasks/assignees` | ADMIN | Nhân viên **đang hoạt động** (lọc theo cụm) cho ô "Người làm" (đóng people TL-4) | US-03 |
| GET | `/api/admin/tasks/:id` | ADMIN | Một việc (mở sheet theo `?taskId=` trên URL) | US-02 |
| POST | `/api/admin/tasks` | ADMIN, limiter ghi, demo | Tạo việc (đầu cột Mới hoặc Đã giao) | US-02, US-03 |
| PATCH | `/api/admin/tasks/:id` | ADMIN, limiter ghi, demo | Sửa nội dung / gắn kèm / hạn / **người làm** (giao, đổi, bỏ giao) | US-02, US-03 |
| POST | `/api/admin/tasks/:id/move` | ADMIN, limiter ghi, demo | Kéo thả / menu "Chuyển sang… / Lên trên / Xuống dưới": đổi cột + vị trí | US-04 |
| DELETE | `/api/admin/tasks/:id?version=` | ADMIN, limiter ghi, demo | Xoá hẳn `[Q9]` | US-02 |
| GET | `/api/staff/tasks` | STAFF | Việc của tôi: Đã giao, Đang làm, Xong 7 ngày | US-05 |
| POST | `/api/staff/tasks/:id/transition` | STAFF, limiter ghi | Bắt đầu / Hoàn thành / Hoàn tác (một bước) `[Q1]` | US-05 |

Mọi response `Cache-Control: no-store`. Quản lý gọi `/api/staff/tasks` → 403 (web không gọi, hiện AC-05.7).

### 2.1 Router và thứ tự middleware (`api/src/modules/tasks/tasks.routes.ts`)

```
adminTaskRouter.use(noStore, requireAuth, requireRole(ADMIN))
  GET    /                → validate(boardQuery, "query")      → controller.board
  GET    /assignees       → validate(assigneeQuery, "query")   → controller.assignees   // TRƯỚC "/:id"
  GET    /:id             → validate(idParam, "params")        → controller.detail
  POST   /                → writeLimiter → validate(createBody)                 → controller.create
  PATCH  /:id             → writeLimiter → validate(idParam,"params") → validate(updateBody) → controller.update
  POST   /:id/move        → writeLimiter → validate(idParam,"params") → validate(moveBody)   → controller.move
  DELETE /:id             → writeLimiter → validate(idParam,"params") → validate(deleteQuery,"query") → controller.remove

staffTaskRouter.use(noStore, staffLimiter, requireAuth, requireRole(STAFF))
  GET    /                → controller.mine
  POST   /:id/transition  → writeLimiter → validate(idParam,"params") → validate(transitionBody) → controller.transition
```

- **Gắn ở `app.ts`:** `app.use("/api/admin/tasks", adminTaskRouter)`; `app.use("/api/staff/tasks", staffTaskRouter)` **TRƯỚC** `app.use("/api/staff", staffRouter)` (nếu gắn sau, `router.use(requireAuth, requireRole(STAFF, ADMIN))` của `staffRouter` chạy trước cho mọi đường dẫn con → `requireAuth` chạy 2 lần và Quản lý lọt qua tầng đầu – cùng bài học pricing). `/api/staff/tasks` tự hưởng trần IP riêng `withStaffIpLimit` (polling 60 s của nhân viên chung Wi-Fi).
- `staffLimiter`: dùng lại **instance** của `staff.rateLimit.ts` (300 / 15 phút / tài khoản, chung bộ đếm với `/api/staff`).
- `writeLimiter` (`tasks.rateLimit.ts`): **120 / 15 phút / tài khoản**, khoá `tasks:user:<id>`, **một instance dùng chung** cho 5 route ghi của cả hai router, đếm mọi kết quả (kể cả 403 demo, 4xx) `[Q12]`; `NODE_ENV=test` → 1000; nhận qua `createTaskRouters({ writeLimiter, staffLimiter })` để test 429. Đặt sau kiểm vai trò, trước validate (BR-15).
- **Demo** không phải middleware: quy tắc phụ thuộc người tạo việc và người được giao nên kiểm ở service bằng `loadDemoViewer` (0 câu SQL khi `DEMO_READONLY_EMAILS` rỗng) + hàm thuần `demoTaskViolation()` (mục 2.10) `[Q11]`.

### 2.2 Schema Zod (`tasks.schema.ts`)

Body: `z.strictObject` (trường lạ như `status` ở PATCH, `createdById`, `position` → 400 "Dữ liệu có trường không được phép", BR-01). Query board: `z.object` + `.catch()` – **giá trị lọc sai bị bỏ qua, không 400** (BR-10, TL-8).

| Schema | Trường | Quy tắc |
| --- | --- | --- |
| `idParam` | `id` | `positiveIntId` (`lib/commonSchemas`) |
| `boardQuery` | `venueId?` | `positiveIntId` \| `"none"` (không gắn sân); sai → bỏ qua |
| | `assigneeId?` | `positiveIntId` \| `"unassigned"` \| `"inactive"`; sai → bỏ qua |
| | `due?` | `"overdue"` \| `"today"` \| `"next7"` \| `"none"`; sai → bỏ qua |
| | `doneLimit` | chuỗi chữ số, bội của 20, 20..500, mặc định / sai → 20 `[Q13]` (TL-9) |
| `assigneeQuery` | `venueId?` | `positiveIntId`; thiếu = mọi Nhân viên đang hoạt động; sai (`abc`, `0`) → **400** (không `.catch` – web luôn gửi id đúng, không phải bộ lọc trên URL) `[Q-QA-12]` |
| `titleSchema` | | `collapseText` (NFC, trim, gộp khoảng trắng – một dòng), rồi 3..120 theo `.length` (emoji = 2, nhất quán các module trước; bộ đếm web cũng dùng `.length` `[Q-QA-11]`), chặn `\p{C}`; câu "Tiêu đề từ 3 đến 120 ký tự" / "Tiêu đề chứa ký tự không hợp lệ" (BR-04) |
| `descriptionSchema` | | tuỳ chọn, `null` / rỗng / toàn khoảng trắng → `null`; NFC, `\r\n` → `\n`, trim hai đầu, **giữ xuống dòng**; ≤ 2.000 theo `.length` "Mô tả tối đa 2.000 ký tự"; chặn `\p{C}` trừ `\n`, `\t` (và `\p{M}{4,}` như `reasonSchema`) "Mô tả chứa ký tự không hợp lệ" |
| `dueAtSchema` | | `z.iso.datetime({ offset: true })` \| `null`; phút chia hết 15, giây = 0 "Hạn theo bước 15 phút". "Sau hiện tại" và "≤ 90 ngày" kiểm ở service (cần đồng hồ, mục 2.9) |
| `versionSchema` | | `z.number().int().min(0).max(MAX_INT_ID)` (số thật, không nhận chuỗi) |
| `createBody` | `title`, `description?`, `courtId?`, `bookingId?`, `dueAt?`, `assigneeId?` | `courtId` / `bookingId` / `assigneeId`: `positiveIntId` \| `null`. Refine: cả `courtId` và `bookingId` khác `null` → path `bookingId` "Chỉ gắn một sân hoặc một đơn" (BR-05) |
| `updateBody` | `version` + ít nhất một trường của `createBody` | Có **một trong** `courtId` / `bookingId` → thay **cả** gắn kèm (trường còn lại coi là `null`); cả hai vắng → giữ gắn kèm cũ. `dueAt` vắng → giữ; `null` → bỏ hạn. `assigneeId` vắng → giữ; `null` → bỏ giao. Không có trường nào ngoài `version` → 400 "Không có thay đổi" |
| `moveBody` | `version`, `status` (4 giá trị), `afterId` (`positiveIntId` \| `null`, mặc định `null` = đầu cột), `assigneeId?` | Refine: `status = NEW` mà **có gửi** trường `assigneeId` (bất kỳ giá trị, kể cả `null`) → 400 path `assigneeId` "Việc ở Mới không có người làm" (không ngầm bỏ qua) `[Q-QA-06]`. `afterId === :id` → 400 ở đầu service, **trước** mọi câu SQL (vì `:id` ở params) `[Q-QA-02]` |
| `deleteQuery` | `version` | chuỗi chữ số → số 0..MAX_INT_ID |
| `transitionBody` | `version`, `status` | `status` ∈ `ASSIGNED` \| `IN_PROGRESS` \| `DONE` (không có `NEW` → 400, AC-05.3). Gửi đúng trạng thái hiện tại → 422 `TASK_TRANSITION_INVALID` ở service (mục 2.13) `[Q-QA-13]` |

Web chép cùng quy tắc ở `web/src/lib/validation/tasks.ts` + test parity (như `people.parity.test.ts`).

### 2.3 Dạng dữ liệu `TaskView` (`tasks.view.ts`, hàm thuần + test)

```json
{ "id": 7, "title": "Thay lưới sân 2", "description": "Lưới rách góc trái\nMang lưới dự phòng",
  "status": "ASSIGNED", "version": 3,
  "dueAt": "2026-11-24T10:00:00.000Z", "completedAt": null,
  "createdAt": "…", "updatedAt": "…",
  "createdBy": { "id": 1, "name": "Quản lý Demo" },
  "assignee": { "id": 5, "name": "Trần Văn Bình", "isActive": true },
  "attachment": { "type": "COURT",
    "court": { "id": 4, "name": "Sân 2", "isActive": true },
    "venue": { "id": 2, "name": "CLB Pickleball Sao Mai", "isActive": true } } }
```

- Gắn đơn: `{ "type": "BOOKING", "booking": { "id": 1024, "startAt": "…", "endAt": "…", "cancelled": false }, "court": {…}, "venue": {…} }`; không gắn: `null`. **Không** có tên / SĐT / email khách, không `userId` của đơn (BR-05). Người làm không có email / SĐT.
- Không trả `position` (thứ tự = thứ tự trong mảng). Nhãn "Quá hạn" / "Sắp đến hạn" / "Đơn đã huỷ" / "Sân ngừng hoạt động" / "Ngừng hoạt động" do web suy ra từ các trường trên.

### 2.4 `GET /api/admin/tasks` (US-01)

- **Lọc (AND):**
  - `venueId=N` → `OR [{ court: { venueId: N } }, { booking: { court: { venueId: N } } }]`; `none` → `courtId = null AND bookingId = null`.
  - `assigneeId=N` → `assigneeId = N`; `unassigned` → `assigneeId = null`; `inactive` → `assignee.isActive = false`.
  - `due`: `overdue` → `dueAt < now AND status ≠ DONE`; `today` → `dueAt ∈ [đầu ngày VN, đầu ngày VN kế)` (`vietnamDateString`, `vietnamDayStartUtc`); `next7` → `dueAt ∈ [now, now + 7 ngày]` (gồm hai biên); `none` → `dueAt = null`. `today` / `next7` / `none` áp cho **cả cột Xong**; chỉ `overdue` loại việc Xong `[Q-QA-08]`.
- **Câu SQL cố định (không N+1):** (1) `findMany` cột Mới / Đã giao / Đang làm `ORDER BY status, position, id` (≤ 500 dòng – BR-11); (2) `findMany` cột Xong `ORDER BY completed_at DESC, id DESC LIMIT doneLimit`; (3) `groupBy status` có lọc → `counts`; (4) `count` việc chưa Xong **không lọc** → `openTotal`. `include` người làm / sân / cụm / đơn (Prisma thêm vài câu `IN (…)`). Đọc thường, không khoá.
- **200:**
```json
{ "data": {
    "columns": { "NEW": [TaskView], "ASSIGNED": [], "IN_PROGRESS": [], "DONE": [] },
    "counts": { "NEW": 3, "ASSIGNED": 5, "IN_PROGRESS": 2, "DONE": 80 },
    "openTotal": 10, "openLimit": 500, "doneLimit": 20 },
  "meta": { "serverTime": "2026-11-24T10:01:00.000Z" } }
```
Web hiện "Xem thêm" khi `counts.DONE > columns.DONE.length`.
- **Lỗi:** 401 / 403 `FORBIDDEN` (AC-01.6). Không có 400 cho bộ lọc.

### 2.5 `GET /api/admin/tasks/assignees` (US-03)

`role = STAFF AND is_active = true` (+ `staffVenues some { venueId }` khi có `venueId`), `ORDER BY name, id`, tối đa 200, không phân trang. **200** `{ data: [ { "id": 5, "name": "Trần Văn Bình", "venues": [ { "id": 2, "name": "…" } ] } ] }` – không email / SĐT. Web gọi với `venueId` = cụm của sân / đơn đang chọn trong form (AC-03.1). `venueId` sai → 400 `[Q-QA-12]`. **Không** lọc theo chế độ demo: Quản lý demo vẫn thấy mọi nhân viên đang hoạt động; chọn nhân viên không phải seed → lưu nhận 403 `DEMO_ACCOUNT_READONLY`, web hiện câu demo `[Q-QA-10]`.

### 2.6 `POST /api/admin/tasks` (US-02, US-03)

Transaction `withDeadlockRetry` + `LOCKING_TX_OPTIONS`:

1. `SELECT id FROM task_boards WHERE id = 1 FOR UPDATE` (**câu đầu tiên**, ADR-0013).
2. `loadDemoViewer` đã gọi ngoài transaction (đọc thường). Demo: `assigneeId` ∉ `seedUserIds` → 403 (trước mọi 400 / 422 phụ thuộc dữ liệu – thứ tự lỗi mục 2.11 `[Q-QA-02]`).
3. Hạn: `validateDue(dueAt, now, previous = undefined)` → 400 `details[{ path: ["dueAt"] }]`.
4. Đọc thường `count(status ≠ DONE)` ≥ 500 → 422 `TASK_LIMIT_REACHED`.
5. Gắn kèm (`resolveAttachment`, đọc thường): sân → `court + venue`; thiếu → 422 `TASK_COURT_NOT_FOUND`; sân hoặc cụm ngừng → 422 `TASK_COURT_INACTIVE`. Đơn → `booking + court + venue`; thiếu → 422 `TASK_BOOKING_NOT_FOUND`; `CANCELLED` → 422 `TASK_BOOKING_CANCELLED` (sân / cụm của đơn ngừng vẫn gắn được – đơn là sự kiện đã có). Kết quả: `venueId | null`.
6. Người làm (nếu có, `validateAssignee`, đọc thường): `role = STAFF AND is_active = true` **và** (`venueId = null` hoặc có dòng `staff_venues (assigneeId, venueId)`) → sai → 422 `TASK_ASSIGNEE_INVALID` (BR-03, AC-03.5).
7. Vị trí: `topPosition(min(position) của cột đích)`; cột đích = `ASSIGNED` nếu có người làm, ngược lại `NEW` (AC-02.1, AC-02.2).
8. `INSERT tasks (…, created_by_id = req.user.id, version = 0)`.

**201** `{ data: TaskView }`.

### 2.7 `PATCH /api/admin/tasks/:id` (US-02, US-03)

Transaction như 2.6: khoá bảng → đọc việc (thiếu → 404 `TASK_NOT_FOUND`) → demo (`demoTaskViolation`: người tạo, người làm **hiện tại** hoặc người làm mới ∉ seed → 403, mục 2.10) → `version` khác → 409 `TASK_CHANGED` → `planUpdate(current, input)` (hàm thuần; trong đó 400 hạn trước, rồi các 422 – thứ tự mục 2.11):

| Thay đổi | Kết quả (BR-02) |
| --- | --- |
| `assigneeId` từ `null` → A | `status = ASSIGNED`, đầu cột Đã giao |
| A → B (khác) | `status = ASSIGNED`, đầu cột Đã giao (kể cả đang Đang làm / Xong; `completed_at = null`) – AC-03.3 |
| A → `null` | `status = NEW`, đầu cột Mới, `completed_at = null` (web đã hỏi xác nhận) – AC-03.4 |
| Việc đang **Xong** và A → B / A → `null` (rời Xong) | Kiểm giới hạn 500 việc chưa Xong như mọi đường rời Xong → đủ 500 → 422 `TASK_LIMIT_REACHED`, việc vẫn ở Xong, giữ `completed_at` (BR-11) `[Q-QA-04]` |
| A → A (gửi lại đúng người làm hiện tại) / không gửi | giữ cột, giữ vị trí; **không** kiểm lại người làm (kể cả A đã ngừng hoạt động / bị gỡ cụm) – chỉ kiểm khi đổi người hoặc đổi gắn kèm (TL-6) `[Q-QA-03]` |
| Gắn kèm đổi | kiểm như 2.6 bước 5; nếu **giữ** người làm hiện có → kiểm lại người làm với cụm mới (TL-6) |
| `dueAt` gửi và **khác** giá trị đang lưu | `validateDue` (BR-08); gửi đúng giá trị cũ → không kiểm lại |

Web (`TaskSheet`) chỉ gửi `version` + **các trường đã đổi** so với lúc mở sheet (RHF `dirtyFields`), không gửi cả form `[Q-QA-03]`.

`UPDATE tasks SET …, version = version + 1 WHERE id = ? AND version = ?` (0 dòng không thể xảy ra trong khoá bảng – vẫn giữ điều kiện để phòng thủ, 0 dòng → phân loại như 2.11). Việc Xong vẫn sửa được (AC-02.6). **200** `{ data: TaskView }`.

### 2.8 `POST /api/admin/tasks/:id/move` (US-04)

Body `{ version, status, afterId, assigneeId? }` – `afterId` = id thẻ **ngay trên** chỗ thả trong cột đích (`null` = đầu cột). Menu "Chuyển sang…" gửi `afterId: null` (BR-06); "Lên trên / Xuống dưới" gửi `afterId` của thẻ trên-trên / thẻ dưới.

Trước transaction: `afterId === :id` → 400 (không cần DB) `[Q-QA-02]`. Trong transaction: khoá bảng → đọc việc (thiếu → 404) → demo (mục 2.10) → `planMove(current, input)` (hàm thuần, theo thứ tự):
0. **Xong → Xong** (`current.status = DONE` và `status = DONE`): `200` trả `TaskView` hiện tại, **không đổi gì** (không cập nhật `completed_at`, không tăng / không kiểm `version`, bỏ qua `afterId`, không `UPDATE`); web không gửi `[Q-QA-05]`.
1. **Cùng cột** (`status === current.status`, khác Xong): chỉ đổi thứ tự – **bỏ qua `version`**, không tăng `version` (người sau thắng, BR-07, `[Q6]`). `assigneeId` gửi kèm → 400.
2. **Khác cột:** `version` khác → 409 `TASK_CHANGED` (AC-04.8).
3. Đích `NEW` → bỏ người làm (AC-04.3); gửi kèm `assigneeId` đã bị chặn 400 ở schema `[Q-QA-06]`. Đích khác `NEW` và việc chưa có người làm → cần `assigneeId` (thiếu → 422 `TASK_ASSIGNEE_REQUIRED`), kiểm như 2.6 bước 6 (AC-04.2). Việc đã có người làm mà gửi `assigneeId` khác → 400 "Dùng ô Người làm để đổi người" (400 phụ thuộc dữ liệu – sau 409, trước 422).
4. Đích `DONE` → `completed_at = now`, bỏ qua `afterId` (cột Xong sắp theo giờ xong, TL-1). Rời `DONE` → `completed_at = null` và kiểm giới hạn 500 (`TASK_LIMIT_REACHED`, BR-11 – cùng hàm kiểm với PATCH 2.7 và transition 2.13 `[Q-QA-04]`).
5. Tăng `version` khi đổi cột hoặc đổi người làm.

Vị trí (mục 3.2): `afterId = null` → đầu cột; `afterId` **không nằm trong cột đích** – không tồn tại, ở cột khác (kể cả đã bị kéo đi, TL-13) – → đầu cột, `200`, không lỗi `[Q-QA-07]`; đích là Xong → luôn đầu (bước 4); có → giữa `afterId` và thẻ kế tiếp; hết khe → đánh lại số cột đích rồi tính lại. **200** `{ data: TaskView }`.

### 2.9 Hạn – `validateDue(due, now, previous)` (hàm thuần)

`due === previous` (cùng thời điểm) → hợp lệ. Còn lại: `due ≤ now` → "Hạn phải sau thời điểm hiện tại"; `due > now + 90 ngày` → "Hạn không được xa quá 90 ngày" (400, path `dueAt`). Bước 15 phút kiểm ở schema (giờ VN lệch UTC đúng 7 giờ nên phút như nhau).

### 2.10 Demo – `demoTaskViolation(viewer, { task?, newAssigneeId? })` (hàm thuần) `[Q11]`

`viewer.isDemo` và (`task.createdById ∉ seedUserIds` **hoặc** `task.assigneeId` (người làm **hiện tại**, khác `null`) `∉ seedUserIds` **hoặc** `newAssigneeId ∉ seedUserIds`) → 403 `DEMO_ACCOUNT_READONLY` "Tài khoản demo không được thực hiện thao tác này" – áp cho **mọi** thao tác ghi trên việc (PATCH, move, DELETE). Ví dụ: Quản lý thật giao một việc mẫu cho nhân viên thật → Quản lý demo không sửa / kéo / xoá được việc đó nữa `[Q-QA-01]`. Việc do Quản lý demo tạo có `createdById` = tài khoản seed và người làm seed → sửa / kéo / xoá được. Nhân viên demo cập nhật việc của mình như thường. Chế độ demo tắt → luôn hợp lệ.

### 2.11 `DELETE /api/admin/tasks/:id?version=` (US-02, `[Q9]`)

Khoá bảng → đọc → 404 / 403 demo / 409 → `DELETE FROM tasks WHERE id = ? AND version = ?`. Không bảng nào trỏ tới `tasks` → xoá hẳn. **204**.

**Thứ tự lỗi chung** (khớp router 2.1 và BR-15; `classifyTaskWrite` là hàm thuần cho phần service) `[Q-QA-02]`:

1. 401 `UNAUTHORIZED` / `SESSION_EXPIRED` (`requireAuth`)
2. 403 `FORBIDDEN` – sai vai trò (`requireRole`)
3. 429 `TOO_MANY_REQUESTS` (`writeLimiter`)
4. 400 schema (`validate` – body / params / query, gồm trường lạ, refine sân + đơn, `NEW` kèm `assigneeId`)
5. 400 `afterId = :id` (đầu service, không cần DB)
6. 404 `TASK_NOT_FOUND`
7. 403 `DEMO_ACCOUNT_READONLY`
8. 409 `TASK_CHANGED`
9. 400 phụ thuộc dữ liệu (hạn quá khứ / > 90 ngày khi đổi hạn, `assigneeId` thừa ở move)
10. 422 (`TASK_ASSIGNEE_*`, `TASK_COURT_*`, `TASK_BOOKING_*`, `TASK_LIMIT_REACHED`, `TASK_TRANSITION_INVALID`)

POST (tạo) không có bước 5, 6, 8; transition của nhân viên không có bước 5, 7, 9.

### 2.12 `GET /api/staff/tasks` (US-05)

`WHERE assignee_id = <phiên> AND (status IN (ASSIGNED, IN_PROGRESS) OR (status = DONE AND completed_at ≥ now − 7 ngày))` – theo người làm, **không** theo `staff_venues` (bị gỡ cụm vẫn thấy, BR-09, `[Q4]`). Sắp: Đã giao / Đang làm theo `position, id`; Xong theo `completed_at DESC`. **200** `{ data: { "ASSIGNED": [TaskView], "IN_PROGRESS": [], "DONE": [] }, meta: { serverTime } }` (`createdBy` giữ, không thêm gì về khách).

### 2.13 `POST /api/staff/tasks/:id/transition` (US-05)

Khoá bảng → đọc `WHERE id = ? AND assignee_id = <phiên>` → không có → **404 `TASK_NOT_FOUND`** (việc của người khác hay không tồn tại cùng body, BR-09) → `version` khác → 409 `TASK_CHANGED` → `staffTransition(from, to)` (hàm thuần): chỉ `ASSIGNED → IN_PROGRESS`, `IN_PROGRESS → DONE`, `IN_PROGRESS → ASSIGNED`, `DONE → IN_PROGRESS` `[Q1]`; khác – **gồm cả chuyển sang chính trạng thái hiện tại** (Đã giao → Đã giao) – → 422 `TASK_TRANSITION_INVALID`, không đổi gì `[Q-QA-13]` → `DONE → IN_PROGRESS` (Hoàn tác rời Xong) kiểm giới hạn 500 việc chưa Xong → 422 `TASK_LIMIT_REACHED` `[Q-QA-04]` → `UPDATE … SET status, position = đầu cột đích, completed_at, version + 1 WHERE id = ? AND assignee_id = ? AND version = ?`. **200** `{ data: TaskView }`.

AC-05.5 (Quản lý vừa giao lại): API trả **404** (không lộ việc giờ thuộc người khác); web hiện chung một câu "Công việc đã thay đổi hoặc không còn giao cho bạn" cho 404 và 409 rồi tải lại (TL-5).

### 2.14 Bảng lỗi

| HTTP | `error.code` | Khi nào | Thông báo hiển thị (web, theo code) |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Schema sai, trường lạ, hạn quá khứ / > 90 ngày, `afterId` = chính nó, về Mới kèm `assigneeId` `[Q-QA-06]`, `/assignees?venueId` sai `[Q-QA-12]` | theo trường (`details`) |
| 401 | `UNAUTHORIZED` / `SESSION_EXPIRED` | Chưa đăng nhập / phiên hỏng | → `/login?next=` |
| 403 | `FORBIDDEN` | Sai vai trò | "Bạn không có quyền…" (router.refresh) |
| 403 | `DEMO_ACCOUNT_READONLY` | Demo ghi việc có người tạo hoặc người làm hiện tại không phải seed `[Q-QA-01]` / giao người không phải seed | "Tài khoản demo không được thực hiện thao tác này" |
| 404 | `TASK_NOT_FOUND` | Không có / bị xoá / (nhân viên) không phải của mình | Admin: "Công việc không còn tồn tại. Bảng đã được tải lại." · Nhân viên: "Công việc đã thay đổi hoặc không còn giao cho bạn" |
| 409 | `TASK_CHANGED` | `version` cũ | "Công việc vừa được người khác cập nhật. Bảng đã được tải lại." (nhân viên: câu như trên) |
| 422 | `TASK_ASSIGNEE_INVALID` | Không phải STAFF / ngừng / không thuộc cụm | "Nhân viên không hợp lệ hoặc không làm ở cụm sân này" |
| 422 | `TASK_ASSIGNEE_REQUIRED` | Rời cột Mới mà không có người làm | "Chọn người làm trước khi chuyển việc" |
| 422 | `TASK_COURT_NOT_FOUND` / `TASK_COURT_INACTIVE` | Sân không có / sân hoặc cụm ngừng | "Không tìm thấy sân" / "Sân đang ngừng hoạt động" |
| 422 | `TASK_BOOKING_NOT_FOUND` / `TASK_BOOKING_CANCELLED` | Mã đơn sai / đơn huỷ | "Không tìm thấy đơn đặt sân" / "Đơn đã bị huỷ, không gắn được" |
| 422 | `TASK_LIMIT_REACHED` | ≥ 500 việc chưa Xong khi tạo hoặc **mọi** đường rời Xong: PATCH đổi / bỏ người, move, nhân viên Hoàn tác `[Q-QA-04]` | "Đã đạt giới hạn 500 công việc chưa xong" (web nhân viên: câu chung "Không lưu được thay đổi, vui lòng thử lại") |
| 422 | `TASK_TRANSITION_INVALID` | Nhân viên nhảy bước hoặc chuyển sang chính trạng thái hiện tại `[Q-QA-13]` | "Không thể chuyển công việc sang trạng thái này" |
| 429 | `TOO_MANY_REQUESTS` | > 120 ghi / 15 phút / tài khoản | "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" |
| 503 | `SERVER_BUSY` | Chờ khoá quá lâu / hết lượt thử deadlock | câu chung |

### 2.15 Luồng kéo thả (admin)

```mermaid
sequenceDiagram
    participant C as Client (dnd-kit)
    participant A as API
    participant D as MySQL
    C->>C: Thả thẻ #7 vào Đang làm sau #12, cập nhật lạc quan, tạm dừng polling
    C->>A: POST /api/admin/tasks/7/move { version: 3, status: IN_PROGRESS, afterId: 12 }
    A->>A: requireAuth, requireRole(ADMIN), writeLimiter, validate, afterId ≠ 7 (400)
    A->>D: loadDemoViewer (0 câu nếu tắt demo)
    A->>D: BEGIN; SELECT id FROM task_boards WHERE id = 1 FOR UPDATE
    A->>D: SELECT task #7 (đọc thường, snapshot sau khoá)
    alt Không có
        A->>D: ROLLBACK
        A-->>C: 404 TASK_NOT_FOUND
    else Demo + người tạo / người làm hiện tại không phải seed
        A-->>C: 403 DEMO_ACCOUNT_READONLY
    else Xong → Xong
        A->>D: COMMIT (không UPDATE)
        A-->>C: 200 TaskView không đổi
    else Khác cột và version ≠ 3
        A-->>C: 409 TASK_CHANGED
    else Hợp lệ
        A->>D: SELECT position #12 và thẻ kế tiếp trong cột Đang làm (#12 không ở cột này → đầu cột)
        opt Hết khe (b − a < 2) hoặc vượt biên INT
            A->>D: UPDATE tasks SET position = CASE id … END WHERE id IN (… cột Đang làm)
        end
        A->>D: UPDATE tasks SET status, position, version = version + 1 WHERE id = 7 AND version = 3
        Note over D: InnoDB kiểm khoá ngoại chỉ khi cột khoá ngoại đổi (khoá S dòng cha) – mục 3.3
        A->>D: COMMIT
        A-->>C: 200 { data: TaskView (version 4) }
    end
    C->>C: Lỗi → hoàn tác về chỗ cũ + toast; 404/409 → tải lại bảng; xong → bật lại polling
```

Luồng nhân viên (2.13) giống hệt, thay "đọc việc" bằng `WHERE assignee_id = <phiên>` và không có nhánh demo.

## 3. Database

### 3.1 Thay đổi

- `tasks.version INT NOT NULL DEFAULT 0` – khoá lạc quan. **Chọn `version` thay vì `updated_at`:** `updated_at` đổi cả khi chỉ đổi thứ tự / đánh lại số (Prisma `@updatedAt`) → sẽ báo 409 sai khi hai người cùng sắp xếp (trái `[Q6]`); `version` chỉ tăng khi đổi trạng thái, người làm, nội dung, gắn kèm, hạn – đúng phạm vi BR-07; số nguyên dễ so, dễ test.
- `tasks.completed_at DATETIME(3) NULL` – UTC, đặt khi vào Xong, xoá khi rời Xong. Dùng cho sắp cột Xong, "Xem thêm", Xong 7 ngày của nhân viên.
- Index mới `tasks(status, completed_at)` – cột Xong `ORDER BY completed_at DESC` và lọc 7 ngày. Giữ `tasks(status, position)` có sẵn (thứ tự cột).
- **Không** thêm index `(assignee_id, status)`: index có cột đầu là khoá ngoại `assignee_id` sẽ được MySQL dùng cho khoá ngoại (và tự bỏ index ngầm `tasks_assignee_id_fkey`) → mỗi lần đổi `status` sửa index của khoá ngoại → InnoDB kiểm khoá ngoại, xin khoá S dòng `users` của người làm (cùng bài học `bookings` ở migration `20261119083031`). Câu "việc của tôi" dùng index ngầm `assignee_id` – mỗi nhân viên vài chục việc (TL-4).
- Bảng mới `task_boards (id INT PK)` – **đúng một dòng `id = 1`** (migration chèn), chỉ dùng làm khoá xếp hàng mọi lệnh ghi việc (ADR-0013). Seed `upsert` dòng này cho chắc.
- `tasks.title` giữ `VARCHAR(200)` (Zod giới hạn 120 – không cần migration đổi cột, TL-12). `position` giữ `INT NOT NULL DEFAULT 0` (cột Xong không dùng).
- Khoá ngoại có sẵn **giữ nguyên** (`assignee_id`, `court_id`, `booking_id` → `ON DELETE SET NULL`; `created_by_id` → `RESTRICT`) – an toàn, xem 3.3.
- Bất biến (không có CHECK vì MySQL cấm CHECK trên cột có hành động khoá ngoại): `status = NEW ⇔ assignee_id IS NULL`; `status = DONE ⇔ completed_at IS NOT NULL` – giữ bằng `planCreate / planUpdate / planMove / staffTransition` + test.
- **Migration:** `npx prisma migrate dev --name tasks_kanban` (sửa tay thêm `INSERT INTO task_boards (id) VALUES (1);` và chú thích), rồi `npx prisma generate`.

```mermaid
erDiagram
    users ||--o{ tasks : "được giao (assignee_id)"
    users ||--o{ tasks : "tạo (created_by_id)"
    courts ||--o{ tasks : "gắn sân"
    bookings ||--o{ tasks : "gắn đơn"
    venues ||--o{ courts : "có"
    courts ||--o{ bookings : "được đặt"
    users ||--o{ staff_venues : "được gán"
    venues ||--o{ staff_venues : "có nhân viên"
    tasks {
        int id PK
        varchar title "3-120 (Zod)"
        text description "<= 2000 (Zod)"
        enum status "NEW ASSIGNED IN_PROGRESS DONE"
        int position "khoảng cách 1024"
        int version "MỚI, mặc định 0"
        datetime completed_at "MỚI, UTC"
        int assignee_id FK "NULL khi NEW"
        int created_by_id FK
        int court_id FK
        int booking_id FK
        datetime due_at "UTC"
        datetime created_at
        datetime updated_at
    }
    task_boards {
        int id PK "MỚI, một dòng id = 1"
    }
    users {
        int id PK
        varchar name
        enum role
        boolean is_active
    }
    courts {
        int id PK
        int venue_id FK
        varchar name
        boolean is_active
    }
    venues {
        int id PK
        varchar name
        boolean is_active
    }
    bookings {
        int id PK
        int court_id FK
        datetime start_at
        datetime end_at
        enum status
    }
    staff_venues {
        int user_id PK,FK
        int venue_id PK,FK
    }
```

Index của `tasks` sau migration: `PRIMARY(id)`, `tasks_status_position_idx`, **`tasks_status_completed_at_idx`** (mới), index ngầm của 4 khoá ngoại.

### 3.2 Thứ tự trong cột (BR-06, `[Q5]`)

**Chọn: số nguyên có khoảng cách `GAP = 1024` + đánh lại số cả cột khi hết khe, mọi lệnh ghi xếp hàng qua khoá `task_boards`.** Hàm thuần `tasks.position.ts` + test:

- `topPosition(min)` = cột rỗng ? `0` : `min − GAP`; `bottomPosition(max)` = `max + GAP`; `between(a, b)` = `b − a ≥ 2 ? a + ⌊(b − a) / 2⌋ : null` (null = hết khe); vượt `[−2^31 + GAP, 2^31 − 1 − GAP]` cũng coi là hết khe.
- `renumber(ids theo (position, id))` → `i × GAP` (i = 0..n−1, ≤ 500 dòng): **một** câu `UPDATE tasks SET position = CASE id WHEN … END WHERE id IN (…)` theo khoá chính, không tăng `version`. Cùng một khe chèn được ~10 lần trước khi phải đánh lại.
- Đọc cột luôn `ORDER BY position, id` (id phân xử khi bằng nhau – không bao giờ mất thẻ). Nhờ khoá bảng, hai lệnh ghi không bao giờ đọc cùng một khe cùng lúc → **không sinh vị trí trùng**.

Phương án đã loại: số thực (cạn độ chính xác sau ~50 lần chia đôi, khó test), chuỗi phân số / LexoRank (không cần đánh lại nhưng chuỗi dài dần, khó giải thích, cần collation nhị phân), số liền nhau `position + 1` cho cả cột mỗi lần kéo (cập nhật hàng trăm dòng, khoá khoảng trên `(status, position)` dễ deadlock), `UNIQUE (status, position)` + thử lại (khoá S next-key khi trùng khoá duy nhất – mẫu deadlock kinh điển; đánh lại số va chạm giữa chừng).

### 3.3 Thứ tự khoá và khoá ngoại (ADR-0013)

Thứ tự toàn hệ thống mở rộng: `courts → venues / sports → users → staff_venues → bookings → task_boards → tasks`.

Mỗi transaction ghi việc: (1) `task_boards` X – **câu đầu tiên**, chưa giữ khoá nào; (2) đọc thường `tasks`, `users`, `staff_venues`, `courts`, `venues`, `bookings` (không `FOR UPDATE` / `FOR SHARE` bảng cha – ADR-0011 phương án 3); (3) ghi `tasks` (X theo khoá chính). Khi cột khoá ngoại **đổi** (INSERT, giao / đổi người, đổi gắn kèm), InnoDB tự xin khoá **S** trên dòng cha (`users` người làm / người tạo, `courts`, `bookings`) – sau khi đã giữ `tasks`.

**Vì sao không vòng chờ dù khoá S dòng cha đến sau:**
1. Ngoài module `tasks` **không** transaction nào khoá `task_boards` / `tasks` (đặt sân, huỷ, check-in, ngừng tài khoản, gán cụm, bảng giá không đọc / ghi `tasks`; không có đường xoá `users` / `courts` / `bookings` – ADR-0003 – nên không có `ON DELETE SET NULL` lan sang `tasks`; seed chạy một mình).
2. Vậy chỉ transaction việc mới có thể chờ một transaction việc T – và nó chờ ở `task_boards` (khoá đầu tiên) nên **không giữ khoá nào** → không thể nằm trong vòng chờ.
3. T có thể chờ khoá S dòng cha do transaction khác giữ X (đặt sân giữ `courts`, ngừng nhân viên / đổi mật khẩu giữ `users`, huỷ giữ `bookings`) – các transaction đó không bao giờ chờ T (điểm 1) → chúng commit, T chạy tiếp. Chờ vài ms, không deadlock.
4. Đổi `status` / `position` / `version` / `completed_at` chỉ sửa `tasks_status_position_idx`, `tasks_status_completed_at_idx` (không phải index khoá ngoại) → **không** kiểm khoá ngoại → kéo thả thường không đụng bảng cha.

**Bất biến phải giữ** (ghi chú trong schema + test): (a) `task_boards FOR UPDATE` là câu đầu tiên của mọi transaction ghi việc; (b) không module nào khác ghi / khoá `tasks`; (c) không thêm index có cột đầu là cột khoá ngoại của `tasks` kèm `status` / `position` / `completed_at`; (d) không bao giờ xoá dòng `users` / `courts` / `bookings` trong app.

So với bỏ khoá ngoại (như `checked_in_by_id`): bên đó ghi cột khoá ngoại **trong lúc giữ khoá `bookings`** mà đặt sân giữ `courts` / `users` rồi ghi `bookings` → chiều ngược thật. Ở đây không ai ngoài module chờ `tasks`, nên giữ khoá ngoại để có toàn vẹn tham chiếu (TL-3).

### 3.4 Đồng thời – các tình huống

| Tình huống | Kết quả |
| --- | --- |
| Hai Quản lý kéo cùng thẻ sang cột khác (AC-04.8) | Xếp hàng ở `task_boards`; người đầu 200 (`version` 3 → 4), người sau 409 `TASK_CHANGED`, web tải lại |
| Hai Quản lý sắp lại thứ tự cùng cột | Xếp hàng; người sau thắng, không 409, vị trí không trùng |
| Hai Quản lý thả hai thẻ vào cùng một khe | Xếp hàng; người sau đọc khe đã bị chia → vị trí mới khác / đánh lại số |
| Quản lý giao lại trong lúc nhân viên bấm "Bắt đầu" (AC-05.5) | Xếp hàng. Giao lại trước → nhân viên 404 (không còn của mình) → web câu AC-05.5. Nhân viên trước → Quản lý 409 (version đã tăng), tải lại thấy Đang làm |
| Ngừng nhân viên (people) trong lúc giao việc | Đọc `is_active` thường: ngừng commit trước → 422 `TASK_ASSIGNEE_INVALID`; commit sau (trong khe vài ms) → việc giao cho người vừa bị ngừng = trạng thái hợp lệ BR-12 (nhãn "Ngừng hoạt động"), như lập luận ADR-0011. Câu ngừng (một `UPDATE users`) có thể chờ vài ms khoá S do INSERT / UPDATE `assignee_id` giữ – không ngược lại |
| Gỡ cụm (people) trong lúc giao | Tương tự: trước → 422; trong khe → coi như gỡ sau khi giao (`[Q4]`, nhân viên vẫn thấy việc) |
| Huỷ đơn đang được gắn (khách / Quản lý) | Huỷ là một `UPDATE bookings` không đụng `tasks`. Huỷ commit trước khi gắn → 422 `TASK_BOOKING_CANCELLED`; sau → nhãn "Đơn đã huỷ" (BR-05). Khoá S do kiểm khoá ngoại `booking_id` chỉ làm câu huỷ chờ vài ms |
| Ngừng sân / cụm trong lúc gắn | Như trên: 422 `TASK_COURT_INACTIVE` hoặc nhãn "Sân ngừng hoạt động" |
| Đặt sân đang giữ `courts` X khi tạo việc gắn sân đó | INSERT `tasks` chờ khoá S `courts` tới khi đơn commit (ms); đặt sân không bao giờ chờ `tasks` |
| Xoá việc trong lúc người khác sửa | Xếp hàng; người sau 404 `TASK_NOT_FOUND` |
| Đang 499 việc, hai Quản lý cùng tạo | Xếp hàng; đếm sau khoá → một 201, một 422 `TASK_LIMIT_REACHED` |

**Test bắt buộc** (`tasks.concurrency.int.test.ts`): (a) `Promise.all` 2 lần move cùng thẻ sang 2 cột khác, cùng `version` → một 200, một 409; (b) `Promise.all` 20 lần thả vào đầu cùng cột → 20 vị trí khác nhau, 0 lần thử lại deadlock; (c) **tất định:** test giữ `SELECT … FROM task_boards … FOR UPDATE` → `createBooking`, huỷ đơn, check-in, ngừng nhân viên vẫn chạy < 1 s (không phụ thuộc khoá việc); (d) test giữ `courts FOR UPDATE` → tạo việc gắn sân đó chờ, nhả khoá → 201, không deadlock; (e) `Promise.all` N đặt sân + N tạo / giao việc trên cùng sân, cùng nhân viên + ngừng nhân viên → 0 deadlock; (f) giao lại + nhân viên transition song song → đúng một bên thắng, phân loại đúng 404 / 409; (g) log query: transaction move bắt đầu bằng `SELECT … task_boards … FOR UPDATE`, không có `FOR UPDATE` / `FOR SHARE` nào khác, `UPDATE tasks` không subquery; (h) đổi `status` không tạo khoá trên `users` (giữ `users` X của người làm trong test → move cùng cột / khác cột vẫn chạy ngay).

## 4. Frontend

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú |
| --- | --- | --- | --- | --- |
| **Bảng công việc – MÀN HÌNH CHÍNH (Figma)** | `/admin/tasks` | page Server (`metadata.title "Công việc"`, `requireArea`, `Suspense`) → `TasksBoardPage` Client | `GET /api/admin/tasks`, `GET …/assignees`, `GET …/:id`, `POST`, `PATCH`, `POST …/move`, `DELETE`; `GET /api/admin/venues` + `GET /api/admin/venues/:id` (chọn cụm → sân); `GET /api/admin/bookings/:id` (xem trước đơn khi nhập mã) | `noindex` có sẵn ở layout `/admin`; 4 trạng thái; URL `?venueId&assigneeId&due&taskId` |
| Việc của tôi | `/staff/tasks` | page Server (thay `ComingSoon`; Quản lý → khung AC-05.7 + link `/admin/tasks`, không gọi API) → `MyTasksPage` Client | `GET /api/staff/tasks`, `POST …/:id/transition` | Không Figma; dựng bằng shadcn/ui; 4 trạng thái |

### 4.1 `/admin/tasks` – bố cục (375 px trước)

- **Thanh công cụ:** `h1` "Công việc", nút "Thêm việc", nút "Làm mới" (`aria-label`), bộ lọc (điện thoại: nút "Lọc" mở Sheet; ≥ 1024: 3 `Select` – Cụm (Tất cả / Không gắn sân / từng cụm), Người làm (Tất cả / Chưa giao / Người làm đã ngừng hoạt động / từng nhân viên), Hạn (Tất cả / Quá hạn / Hôm nay / 7 ngày tới / Không có hạn)). Dòng chip bộ lọc đang bật + "Xoá lọc". `openTotal ≥ 480` → cảnh báo "Còn N chỗ trước giới hạn 500".
- **Điện thoại (< 1024):** thanh **tab** dính trên (`Mới 3 · Đã giao 5 · Đang làm 2 · Xong 80`, `role="tablist"`), bên dưới 4 cột trong vùng cuộn ngang `snap-x snap-mandatory`, mỗi cột `w-[85vw]` `snap-start`; bấm tab → `scrollIntoView`; IntersectionObserver đổi tab đang chọn. Khi kéo tới mép, dnd-kit tự cuộn ngang (autoScroll của `DndContext`, vùng cuộn là phần tử `overflow-x-auto`).
- **Máy tính (≥ 1024):** 4 cột lưới ngang, mỗi cột cuộn dọc riêng (`max-h` theo màn hình).
- **Thẻ (`TaskCard`, `article`):** tiêu đề (2 dòng, `line-clamp`), người làm (avatar chữ viết tắt + họ tên, nhãn xám "Ngừng hoạt động"), gắn kèm ("Sân 2 – Sao Mai" hoặc "Đơn #1024 · Sân 1 – Sao Mai · 18:00–19:30 25/11", nhãn xám "Đơn đã huỷ" / "Sân ngừng hoạt động"), hạn `dd/MM/yyyy HH:mm` + nhãn đỏ "Quá hạn" (`dueAt < now`) / cam "Sắp đến hạn" (`now ≤ dueAt ≤ now + 2 giờ`, gồm hai biên); việc **Xong không có nhãn hạn nào** (`dueState(dueAt, status, now)` thuần; cập nhật mỗi phút) `[Q-QA-08]`, nút "⋯" (`aria-label="Tác vụ cho việc <tiêu đề>"`) → DropdownMenu "Chuyển sang…" (3 cột còn lại), "Lên trên", "Xuống dưới" (ẩn khi đang lọc hoặc ở đầu / cuối cột), "Sửa", "Xoá". Chạm / Enter → mở sheet chi tiết (`?taskId=`).
- **Cột:** tiêu đề + số thẻ, nút "+" ở cột Mới; rỗng → "Chưa có việc" (lọc: "Không có việc khớp bộ lọc"); Xong: "Xem thêm" (+20, `doneLimit` giữ trong state, không lên URL).
- **Sheet tạo / sửa (`TaskSheet`, RHF + Zod `lib/validation/tasks.ts`):** điện thoại Sheet `side="bottom"` toàn màn hình, máy tính `side="right"`. Ô: Tiêu đề, Mô tả (textarea + bộ đếm "n/2000" theo `.length` `[Q-QA-11]`), Gắn kèm (Radio: Không / Sân / Đơn; Sân = chọn Cụm → Sân, chỉ cụm / sân đang hoạt động; Đơn = ô mã đơn, blur → `GET /api/admin/bookings/:id` hiện dòng xem trước hoặc lỗi), Hạn (ngày `dd/MM/yyyy` + giờ chọn bước 15 phút, nút "Bỏ hạn"), Người làm (Select từ `/assignees?venueId=` theo gắn kèm; có "Chưa giao"; Quản lý demo thấy đủ danh sách, lưu với nhân viên không seed → 403 → FormAlert câu demo `[Q-QA-10]`). Khi sửa chỉ gửi `version` + trường đã đổi (`dirtyFields`) `[Q-QA-03]`. Sửa: thêm "Xoá việc" → ConfirmDialog "Xoá công việc này? Không khôi phục được.". Rời khi chưa lưu → `use-unsaved-changes-guard`. Lỗi theo trường từ `details`; lỗi khác hiện trong sheet (FormAlert) như people FE-D3; 404 / 409 → đóng sheet, toast, tải lại.
- **Hộp chọn người làm** (kéo / "Chuyển sang…" thẻ chưa giao ra khỏi Mới, AC-04.2) và **hộp xác nhận** "Chuyển về Mới sẽ bỏ người làm. Tiếp tục?" (AC-04.3): Huỷ → thẻ về chỗ cũ.

### 4.2 Kéo thả (dnd-kit)

- **Thư viện (đã có trong `web/package.json`):** `@dnd-kit/core@6.3.1`, `@dnd-kit/sortable@10.0.0`; **thêm khai báo** `@dnd-kit/utilities@3.2.2` (đang có gián tiếp – import `CSS.Transform`). Ghim đúng các phiên bản này.
- **Sensors:** `MouseSensor` `{ activationConstraint: { distance: 5 } }`; `TouchSensor` `{ activationConstraint: { delay: 250, tolerance: 5 } }` (nhấn giữ 0,25 s; vuốt trước khi đủ 250 ms vẫn cuộn trang – AC-04.4); `KeyboardSensor` `{ coordinateGetter: sortableKeyboardCoordinates }`. Tách Mouse / Touch thay vì một `PointerSensor` để chuột không bị trễ. Thẻ: `touch-action: manipulation`, `-webkit-touch-callout: none`, `select-none` khi đang nhấn giữ.
- **Cấu trúc:** một `DndContext` (`collisionDetection={closestCorners}`, `measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}`) → 4 `SortableContext` (`verticalListSortingStrategy`, id cột là droppable để thả vào cột rỗng) → `useSortable` mỗi thẻ; `DragOverlay` vẽ thẻ đang kéo (bóng, nghiêng nhẹ), chỗ cũ mờ 40 %.
- **Sự kiện:** `onDragStart` lưu snapshot cột + tạm dừng polling + `queryClient.cancelQueries`; `onDragOver` chuyển thẻ giữa cột trong state cục bộ; `onDragEnd` → `computeDrop(state, activeId)` (thuần, `features/tasks/board-order.ts`) ra `{ status, afterId }` → chạy luật: từ Mới chưa giao → hộp chọn người; về Mới có người → hộp xác nhận; cùng chỗ cũ → không gửi; thả vào Xong → luôn đầu cột (TL-1). `onDragCancel` / Esc → khôi phục snapshot.
- **Đang lọc** (`[Q7]`): thả cùng cột → khôi phục + toast "Bỏ lọc để sắp xếp thứ tự trong cột"; khác cột → `afterId: null` (đầu cột).
- **Bàn phím** (AC-04.5): Space / Enter nhấc, mũi tên di chuyển (trong cột và sang cột kề), Space / Enter thả, Esc huỷ. `accessibility.screenReaderInstructions.draggable` = "Nhấn Space hoặc Enter để nhấc thẻ. Dùng phím mũi tên để di chuyển, Space hoặc Enter để thả, Esc để huỷ.". `announcements` (`features/tasks/announcements.ts`, thuần + test): `onDragStart` "Đã nhấc <tiêu đề>"; `onDragOver` "<tiêu đề> đang ở cột <cột>, vị trí <n>"; `onDragEnd` "Đã thả vào cột <cột>, vị trí <n>"; `onDragCancel` "Đã huỷ kéo, <tiêu đề> về chỗ cũ". Menu "⋯" là phương án thay thế kéo thả (AC-04.6).
- **Cập nhật lạc quan** (`useMoveTask`): `onMutate` → `cancelQueries`, lưu bản cũ, `setQueryData(applyMove(...))`; `onSuccess` → thay thẻ bằng `TaskView` trả về (version mới); `onError` → khôi phục + toast theo `error.code` (AC-04.7 "Không lưu được thay đổi, vui lòng thử lại" cho mạng / 5xx; 404 / 409 → câu bảng 2.14 + `invalidateQueries`); `onSettled` → `invalidateQueries` bảng. Mutation nối tiếp theo thẻ (không gửi move thứ hai cho cùng thẻ khi move trước chưa xong – khoá thẻ trong lúc chờ).
- **Polling** (BR-13): `refetchInterval: paused ? false : 60_000`, `refetchOnWindowFocus: !paused`, `refetchIntervalInBackground: false`; `paused` = đang kéo ∨ sheet / hộp thoại mở ∨ còn mutation đang chạy (`useIsMutating`).

### 4.3 `/staff/tasks`

3 nhóm (`section` + `h2`): Đã giao, Đang làm, Xong (7 ngày). Mỗi việc: tiêu đề, mô tả (`whitespace-pre-line`, văn bản thuần), sân / đơn, hạn + nhãn, nút chính ("Bắt đầu" / "Hoàn thành") và nút phụ "Hoàn tác" (Đang làm → Đã giao, Xong → Đang làm), mỗi nút cao 44 px, bấm xong khoá nút tới khi có kết quả. Rỗng: "Bạn chưa có việc nào được giao". Skeleton, lỗi + "Thử lại", nút "Làm mới", polling 60 s (dừng khi có mutation). 404 / 409 → toast "Công việc đã thay đổi hoặc không còn giao cho bạn" + tải lại (AC-05.5). "Hoàn tác" Xong → Đang làm khi đã đủ 500 việc chưa Xong → 422 `TASK_LIMIT_REACHED` → toast câu chung "Không lưu được thay đổi, vui lòng thử lại" `[Q-QA-04]`. Nhãn hạn như 4.1 (Xong không có nhãn) `[Q-QA-08]`.

### 4.4 Cấu trúc code web

`web/src/features/tasks/`: `types.ts`, `api.ts` (query key `["admin-tasks", filters, doneLimit]`, `["staff-tasks"]`, các mutation), `errors.ts` (+ test, theo `error.code`; dùng mẫu `actionErrorOutcome` / `use-action-error` của people), `search-params.ts` (+ test, sai → "Tất cả"), `board-order.ts` (`applyMove`, `computeDrop`, `moveUp/Down` → `afterId`; + test), `due.ts` (`dueState`; + test), `announcements.ts` (+ test), `components/` (`tasks-board-page`, `board-toolbar`, `board-filters`, `column-tabs`, `board-columns`, `board-column`, `task-card`, `task-card-overlay`, `task-actions-menu`, `task-sheet`, `attachment-field`, `due-field`, `assignee-select`, `pick-assignee-dialog`, `board-skeleton`, `my-tasks-page`, `my-task-item`). Ngày giờ qua `lib/format.ts` (thêm `formatTimeRange` nếu chưa có). Không `dangerouslySetInnerHTML` ở bất kỳ đâu.

### 4.5 Figma – `/admin/tasks` (màn hình chính)

Frame cần vẽ (page `tasks`):
1. **1280 – có dữ liệu:** 4 cột, đủ loại thẻ (có / không người làm, nhãn Quá hạn, Sắp đến hạn, Ngừng hoạt động, Đơn đã huỷ, Sân ngừng hoạt động, gắn sân, gắn đơn, không hạn), cột Xong có "Xem thêm", thanh lọc + chip.
2. **1280 – đang kéo:** DragOverlay + chỗ thả trong cột khác + cột đích được tô; focus bàn phím trên thẻ.
3. **1280 – sheet tạo / sửa** (bên phải) gồm lỗi dưới ô và hộp xác nhận xoá.
4. **1280 – hộp chọn người làm** khi kéo từ Mới + hộp "Chuyển về Mới sẽ bỏ người làm".
5. **1280 – rỗng** (toàn bảng và một cột), **lỗi tải** (nút Thử lại), **skeleton**.
6. **375 – có dữ liệu:** thanh tab cột + một cột gần đủ màn hình, mép cột kế thò ra.
7. **375 – nhấn giữ / đang kéo** sang cột bên cạnh (mép màn hình tự cuộn).
8. **375 – sheet tạo / sửa toàn màn hình**, **menu "⋯" / Chuyển sang…**, **Sheet bộ lọc**.
9. **375 – rỗng / lỗi / skeleton.**

### 4.6 Kết quả frontend và chỗ khác thiết kế (2026-11-25)

Code: `web/src/features/tasks/` (+ `lib/validation/tasks.ts`), trang `web/src/app/admin/tasks/page.tsx`, `web/src/app/staff/tasks/page.tsx`; menu quản trị bỏ "Sắp có" ở "Công việc".

| # | Design / Figma | Đã làm | Lý do |
| --- | --- | --- | --- |
| F-1 | 4.2: Space / Enter trên thẻ nhấc thẻ; ui-design: "Chạm / Enter → sheet sửa" (mâu thuẫn) | Thẻ (`article`, tabIndex 0) là điểm kích hoạt kéo: Space / Enter nhấc. **Tiêu đề là nút riêng** để mở sheet (Enter trên tiêu đề, bấm / chạm thẻ). Thẻ không nhận `role="button"` / `aria-pressed` của dnd-kit | Giữ đúng AC-04.5 và câu hướng dẫn; tránh lỗi axe `nested-interactive` (nút trong nút) |
| F-2 | 4.1: Hạn = ô ngày `dd/MM/yyyy` (Figma: ô ngày có icon lịch) + giờ | Ô **chọn ngày** (Select) liệt kê hôm nay … hôm nay + 90 theo giờ máy chủ, nhãn `dd/MM/yyyy`, mục đầu "Không có hạn"; ô Giờ 96 mốc bước 15 phút; "Bỏ hạn" trên hàng nhãn | `<input type="date">` hiện theo ngôn ngữ máy (không bảo đảm `dd/MM/yyyy`, giờ VN); khoảng chọn đúng luật 90 ngày |
| F-3 | 4.1: chỉ chặn rời bằng `use-unsaved-changes-guard` | Thêm hộp "Bỏ thay đổi chưa lưu?" khi đóng sheet (Huỷ, ×, Esc, bấm ngoài) lúc có thay đổi; tải lại / đóng tab vẫn dùng hộp của trình duyệt | TC-178 "đóng sheet → hỏi xác nhận" |
| F-4 | 4.1: gửi `dirtyFields` của RHF | So nội dung đã chuẩn hoá của form với nội dung đang lưu (`contentOf` → `toUpdateBody`); gắn kèm đổi → gửi một trong `courtId` / `bookingId` (trường kia coi là null); không đổi gì → đóng sheet, không gửi | Gõ rồi xoá lại về giá trị cũ không bị coi là đổi; cùng kết quả Q-QA-03 |
| F-5 | 2.14: lỗi khác hiện trong sheet | 422 `TASK_COURT_*` → dưới ô Sân, `TASK_BOOKING_*` → dưới ô Mã đơn, `TASK_ASSIGNEE_INVALID` → dưới ô Người làm; 400 `details` → đúng ô (`dueAt` → ô Ngày); còn lại khối báo trong sheet | Người dùng thấy ngay ô cần sửa |
| F-6 | 2.14 503 "câu chung"; AC-04.7 | Mọi lỗi tạm thời khi ghi (mạng, 500, 502, 503, mã lạ) → "Không lưu được thay đổi, vui lòng thử lại" | Một câu cho người dùng |
| F-7 | Câu đọc màn hình `onDragOver` | Khi vừa nhấc, dnd-kit báo "đang ở trên chính nó" → bỏ qua (không đè câu "Đã nhấc…"). Vị trí trong câu lấy đúng kết quả `onDragOver` vừa tính (`drag-tracker.ts`) | Trình đọc màn hình đọc đủ "Đã nhấc …" |
| F-8 | Figma `cong-viec/dang-keo`: DragOverlay nghiêng −2° | Nghiêng phần tử con; khung ngoài DragOverlay không xoay | dnd-kit đo khung ngoài làm khung va chạm: xoay làm khung lệch 2px → mũi tên phải nhận nhầm chính cột hiện tại (lỗi tìm thấy khi thử trên Chrome) |
| F-9 | Thả sang cột khác | Chèn trước / sau thẻ dưới con trỏ tuỳ thẻ kéo ở nửa trên / dưới (như ví dụ multiple containers của dnd-kit); cùng cột do SortableContext vẽ, chốt khi thả | Thả đúng chỗ nhìn thấy |
| F-10 | 4.2 Polling 60 s | Tạm dừng thêm khi sheet bộ lọc (điện thoại), hộp chọn người / về Mới / xoá mở | "hộp thoại mở" theo BR-13 |
| F-11 | Figma 1280 không có cột menu quản trị | Trang nằm trong khung quản trị có sẵn (menu trái 240px) → 4 cột hẹp hơn Figma (~232px) | Khung chung của mọi trang /admin |
| F-12 | Figma h1 36px Bold | `text-3xl` (30px) điện thoại, `lg:text-4xl` (36px) máy tính | 36px tràn hàng nút trên 375 |
| F-13 | Thẻ: tiêu đề cột `h3` (ui-design) | Tiêu đề cột `h2`, tiêu đề thẻ `h3` | Đúng thứ tự heading sau `h1` (axe heading-order) |
| F-14 | Menu "⋯" sau "Chuyển sang…" | Khi đóng menu, focus trả về nút "⋯" của thẻ (tìm lại theo id vì thẻ có thể đã sang cột khác); sau khi thả bằng bàn phím focus ở lại thẻ | TC-169 |
| F-15 | 4.3 nhân viên | Nhóm Xong đặt tiêu đề "Xong (7 ngày)"; thành công có toast ngắn ("Đã chuyển sang Đang làm"…) | Rõ phạm vi 7 ngày |

**Kiểm thử:** `npm run lint` sạch, `npm run typecheck` sạch, `npm test` 112 file / 1.904 test pass (riêng tasks: 13 file, gồm parity TC-156 chạy với api/ đã cài), `npm run build` pass. Thử thật bằng Chrome (playwright-core + axe-core 4.10, WCAG 2.1 AA + best-practice) trên `next start` + API riêng: 1280 và 375 (touch) – axe **0 lỗi critical / serious** ở mọi màn: bảng có dữ liệu, rỗng, lỗi, skeleton, menu "⋯", hộp chọn người làm, sheet sửa có lỗi, hộp xoá, sheet bộ lọc, sheet tạo có lỗi, `/staff/tasks` có dữ liệu / rỗng / lỗi / skeleton (chỉ còn `region` mức moderate khi menu mở – nội dung portal của Radix). Kéo chuột sang Đang làm vị trí 2 (tải lại vẫn đúng), thả vào giữa Xong → lên đầu, thả lại chỗ cũ → 0 request, bàn phím Space → → → Space (câu đọc tiếng Việt, focus giữ trên thẻ), Esc huỷ, nhấn giữ 0,4 s rồi kéo tới mép phải trên 375 (tự cuộn sang cột kế, lưu được), vuốt ngang bắt đầu trên thẻ → cuộn, không nhấc; chạm nhanh → mở sheet; 375 không tràn ngang; sheet 375 toàn màn hình `side="bottom"`, 1280 `side="right"`; nút "⋯" / tab / nút nhân viên 44px; lỗi 500 khi kéo → thẻ về chỗ + toast; lọc trên URL, `?due=abc` → bỏ qua; Quản lý mở `/staff/tasks` → khung "Quản lý không được giao việc", nhân viên mở `/admin/tasks` → "Không có quyền"; `robots noindex`. Hai lỗi tìm thấy khi thử và đã sửa: chữ `sr-only` (absolute) trong vùng cuộn ngang kéo rộng trang 375 lên 1.083px; mũi tên phải không sang cột (F-8).

**Figma:** đọc `cong-viec/desktop` (get_design_context), chụp `cong-viec/mobile`, `cong-viec/sheet-sua/desktop`, `cong-viec/menu/mobile`. Frame còn lại (đang kéo, hộp chọn người, về Mới, xoá, bộ lọc mobile, rỗng / lỗi / tải, sheet mobile, menu Xong) dựng theo ui-design.md, **chưa đối chiếu trực tiếp** – để TC-187 / TC-188.

**Sửa theo review (2026-11-25, web):**
- **Shape API mới (10.5):** `BoardTaskView` (thẻ bảng không mô tả), `TaskView.descriptionHidden`; sheet sửa lấy mô tả từ `GET /:id` (bỏ placeholder thẻ bảng, khi tải chỉ hiện tiêu đề thẻ). Mô tả bị ẩn → "Mô tả bị ẩn trên bản demo" (sheet và `/staff/tasks`), lưu **không gửi** `description` (`updateBodyOf`). `/staff/tasks`: số việc Xong theo `doneTotal`, `doneTotal > DONE.length` → "Đang hiện n việc xong gần nhất, còn m việc.". `TASK_LIMIT_REACHED` (Quản lý) → "Đã đạt giới hạn số công việc chưa xong" (không gắn số; nhân viên giữ câu chung Q-QA-04).
- **BUG-01:** `refreshTasks` tải lại bảng / người làm nhưng không gọi lại chi tiết việc (chỉ đánh dấu cũ); `EditTask` báo 404 một lần (ref + `useEffectEvent`, không phụ thuộc identity `onClose`). Thử Chrome: `?taskId=<đã xoá>` → 1 toast, 1 GET chi tiết; lưu việc vừa bị xoá ở nơi khác → 1 toast, 1 GET chi tiết.
- **BUG-03:** ghim `@dnd-kit/core` `6.3.1`, `@dnd-kit/sortable` `10.0.0`. **BUG-04:** lưu xong → `form.reset`, xoá cờ dirty và đóng hộp "Bỏ thay đổi chưa lưu?" rồi mới đóng sheet; hộp chỉ mở khi sheet còn mở (test tái hiện: hộp mở trong lúc chờ lưu).
- **Tách code (nên sửa 1, 2, 3, 5):** `task-sheet` (sheet + `EditTask`) → `task-form`, `attachment-fields` (+ `useAttachmentState`), `due-fields`, `assignee-field`, `use-task-form-submit`; trang bảng → `use-board-moves`, `use-delete-from-menu`; `useTaskWriteOutcome` thay 3 `switch` lặp; `DeleteTaskDialog` dùng chung; `filters` memo, bỏ `eslint-disable`; `formatDayMonth`, `formatTimeRangeCompact` trong `lib/format.ts`.
- **Nên sửa 4:** thanh cột điện thoại là `<nav aria-label="Cột công việc">` + nút chuyển cột có `aria-current` (không còn tablist / tab). **Gợi ý 1:** thả ra ngoài mọi vùng (`over === null`) = huỷ, thẻ về chỗ cũ, câu đọc "Đã huỷ kéo…". Gợi ý nhỏ: `isTaskStatus` thay ép kiểu; màu cột đích → token `--drop-target`.

**Chưa thử được tự động:** TC-172 (hai cửa sổ đồng thời), TC-173 đủ các mã (đã thử 500; còn lại có test jsdom TC-152), TC-175 (múi giờ trình duyệt New York – có test hàm thuần), TC-176 (demo bật `DEMO_READONLY_EMAILS`), TC-177 trên trình duyệt (có test jsdom), Lighthouse Accessibility, trình đọc màn hình thật (NVDA / VoiceOver), điện thoại thật.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Đặt trùng / deadlock với đặt sân do khoá ngoại `tasks` | Bất biến 3.3; test (c), (d), (e), (h); `withDeadlockRetry` làm lưới an toàn |
| Vị trí trùng / mất thẻ khi kéo đồng thời | Khoá `task_boards`, đọc sau khoá, `ORDER BY position, id`, đánh lại số; test (b) |
| Ghi đè thay đổi của người khác | `version` + 409; cùng cột người sau thắng `[Q6]` |
| **IDOR nhân viên** (xem / sửa việc người khác) | `assignee_id = <phiên>` trong câu đọc **và** `UPDATE`; 404 cùng body cho việc người khác / không tồn tại; test AC-05.4 |
| **XSS** qua tiêu đề / mô tả (demo hiển thị cho người khác) | Chỉ render text React (`whitespace-pre-line`), không HTML / Markdown, không `dangerouslySetInnerHTML`; schema chặn ký tự điều khiển, RLO, Zalgo; Helmet CSP có sẵn |
| **Demo** `[Q11]` ghi lên việc thật / giao người thật | Kiểm ở service (`demoTaskViolation`), không tin web; test 403 cho sửa / kéo / xoá việc của Quản lý thật và giao `staff` không phải seed. Nội dung người xem demo gõ hiện cho người khác tới lần seed sau – chấp nhận (văn bản thuần) |
| Lạm dụng ghi / spam `[Q12]` | 120 / 15 phút / tài khoản, một bộ đếm cho cả admin và staff; giới hạn 500 việc chưa Xong; body ≤ 100 kb (có sẵn) |
| Gán trường cấm (mass assignment) | `strictObject`; `createdById` từ phiên; `status` / `position` chỉ đổi qua `move` / `transition` |
| Lộ thông tin khách | `TaskView` không có liên hệ / tên khách (BR-05); assignee không có email / SĐT |
| Múi giờ | Lưu UTC; nhập / hiển thị giờ VN qua `lib/format.ts`; lọc "Hôm nay" theo ngày VN ở máy chủ; "Quá hạn" ở web dùng `Date.now()` (lệch đồng hồ máy khách vài phút chấp nhận; lọc `overdue` dùng giờ máy chủ) |
| Polling ghi đè trạng thái lạc quan / đang kéo | Tạm dừng polling khi kéo / mở sheet / còn mutation; `cancelQueries` khi bắt đầu kéo |
| Kéo trên điện thoại xung đột cuộn | TouchSensor delay 250 ms + tolerance 5 px; `touch-action: manipulation`; menu "⋯" luôn có |
| Seed xoá đơn đang được gắn việc | Seed xoá việc mẫu **trước** khi làm mới đơn mẫu; đơn mẫu còn được việc của Quản lý thật gắn → **giữ** đơn (không xoá – như `deleteMany({ tasks: { none: {} } })` hiện có), việc vẫn gắn đúng đơn, seed in cảnh báo số đơn được giữ `[Q-QA-09]` |
| Giới hạn 500 bị vượt qua đường khác "kéo" | Một hàm `assertOpenLimit` dùng chung cho POST, PATCH rời Xong, move rời Xong, transition Hoàn tác; test cho từng đường `[Q-QA-04]` |

## 6. Danh sách task

### Backend
- [x] BE-1 Schema + migration `tasks_kanban`: `version`, `completed_at`, index `(status, completed_at)`, model `TaskBoard` (`task_boards`) + `INSERT (1)` viết tay; chú thích bất biến 3.3 trong `schema.prisma`; `prisma generate`.
- [x] BE-2 Hàm thuần `tasks.rules.ts` (`planCreate`, `planUpdate`, `planMove`, `staffTransition`, `validateDue`, `demoTaskViolation`, `classifyTaskWrite`) + `tasks.position.ts` (`topPosition`, `between`, `renumber`) + unit test đủ bảng 2.7 / 2.8 / 2.13 và bất biến NEW ⇔ không người làm, DONE ⇔ có `completed_at`; thứ tự lỗi 2.11, demo theo người làm hiện tại, A → A không kiểm lại, Xong → Xong không đổi, cùng trạng thái → 422, giới hạn 500 trên mọi đường rời Xong `[Q-QA-01..05, 13]`.
- [x] BE-3 `tasks.schema.ts` + test (strict body, `.catch` của bộ lọc, mô tả giữ xuống dòng, bước 15 phút, refine sân / đơn, `NEW` kèm `assigneeId` → 400, `assigneeQuery` sai → 400, đếm `.length`) `[Q-QA-06, 11, 12]`.
- [x] BE-4 `tasks.view.ts` + test (không lộ liên hệ khách, `cancelled`, `isActive` cụm / sân / người làm).
- [x] BE-5 `GET /api/admin/tasks` (lọc, `doneLimit`, `counts`, `openTotal`) + `GET /:id` + test số câu SQL cố định.
- [x] BE-6 `GET /api/admin/tasks/assignees` + test (chỉ STAFF đang hoạt động, theo cụm).
- [x] BE-7 Khung transaction ghi dùng chung (`withTaskBoardLock(run)` = `withDeadlockRetry` + `$transaction(LOCKING_TX_OPTIONS)` + câu khoá đầu tiên); `resolveAttachment`, `validateAssignee`.
- [x] BE-8 `POST /api/admin/tasks` (giới hạn 500, đầu cột) + test.
- [x] BE-9 `PATCH /api/admin/tasks/:id` (giao / đổi / bỏ giao, đổi gắn kèm kiểm lại người làm, hạn) + test.
- [x] BE-10 `POST /api/admin/tasks/:id/move` (cùng cột bỏ qua version, khác cột 409, cần người làm, Xong, đánh lại số) + test.
- [x] BE-11 `DELETE /api/admin/tasks/:id` + test.
- [x] BE-12 `GET /api/staff/tasks`, `POST /api/staff/tasks/:id/transition` + test IDOR (404 cùng body), 7 ngày, nhảy bước 422, Quản lý 403.
- [x] BE-13 Router + `tasks.rateLimit.ts` + gắn `app.ts` (staff tasks trước `/api/staff`); test 401 / 403 trước validate, `no-store` mọi response, 429 chung một bộ đếm admin + staff, demo 403 (đếm vào limiter).
- [x] BE-14 `tasks.concurrency.int.test.ts` theo 3.4 (a)–(h).
- [x] BE-15 Seed (mục 6.1) + Postman (thư mục "Công việc – Quản lý", "Công việc – Nhân viên", 9 request + ví dụ 409 / 422) + `docs/api/README.md` (limiter 120, việc mẫu).

### Frontend
- [x] FE-1 `@dnd-kit/utilities@3.2.2` vào `package.json`; `types.ts`, `api.ts`, `errors.ts` (+ test), `search-params.ts` (+ test).
- [x] FE-2 `lib/validation/tasks.ts` + test parity với `tasks.schema.ts`.
- [x] FE-3 Hàm thuần `board-order.ts`, `due.ts` (biên `now ≤ dueAt ≤ now + 2 giờ`, Xong không nhãn `[Q-QA-08]`), `announcements.ts` + test.
- [x] FE-4 Trang `/admin/tasks`: khung, thanh công cụ, bộ lọc trên URL, cột + tab điện thoại, skeleton / rỗng / lỗi / có dữ liệu.
- [x] FE-5 `TaskCard` + nhãn + menu "⋯" (Chuyển sang… / Lên trên / Xuống dưới / Sửa / Xoá).
- [x] FE-6 Kéo thả dnd-kit: sensors, overlay, luật thả (chọn người / xác nhận về Mới / Xong / đang lọc), lạc quan + hoàn tác, tạm dừng polling; test bàn phím (Space, mũi tên, Space) bằng Testing Library.
- [x] FE-7 `TaskSheet` tạo / sửa / xoá (gắn sân / đơn, hạn bước 15 phút, người làm theo cụm), chỉ gửi trường đã đổi `[Q-QA-03]`, lỗi theo trường, câu demo khi 403 `[Q-QA-10]`, chặn rời khi chưa lưu.
- [x] FE-8 `/staff/tasks` (nhóm, nút, hoàn tác, 4 trạng thái, polling, khung AC-05.7 cho Quản lý) + test.
- [x] FE-9 Kiểm 375 px, Lighthouse Accessibility trang `/admin/tasks` (không tính SEO), `npm run lint`, `typecheck`, `test`, `build`. (Lighthouse chưa chạy – thay bằng axe trên Chrome, xem 4.6)

### 6.1 Seed (BR-16)

Xoá mọi việc có `createdById` ∈ tài khoản seed (gồm việc người xem demo tạo) **trước** bước làm mới đơn mẫu; đơn mẫu vẫn còn việc (của Quản lý thật) gắn → giữ đơn, in cảnh báo `[Q-QA-09]`; `upsert task_boards (1)`; tạo 10 việc do `admin@demo.local` tạo, vị trí bội 1024, giờ tính theo lúc chạy seed:

| Cột | Việc |
| --- | --- |
| Mới (3) | "Thay bóng đèn khu gửi xe" (không gắn, không hạn) · "Kiểm tra lưới Sân bóng 2" (gắn sân Ánh Dương, hạn +2 ngày) · "Chuẩn bị bóng cho đơn của khach2" (gắn đơn sắp tới của `khach2@`) |
| Đã giao (3) | "Thay lưới sân 2" (`staff@`, Sân 2 – Sao Mai, hạn **hôm nay − 1 giờ → Quá hạn**) · "Dọn Sân 1 sau ca tối" (`staff@`, Sân 1 – Sao Mai, hạn +1 giờ → Sắp đến hạn) · "Kiểm tra đèn nhà thi đấu" (`staff2@`, sân Bình Minh) |
| Đang làm (2) | "Bơm bóng pickleball" (`staff@`, không gắn) · "Sơn lại vạch sân" (`staff2@`, Bình Minh, hạn +3 ngày) |
| Xong (2–3) | "Kiểm tra đèn sân cầu lông" (`staff@`, xong −1 ngày) · "Thay khăn lưới" (`staff@`, xong −10 ngày – không hiện ở `/staff/tasks`) · "Dọn kho dụng cụ" (`staff2@`, xong −2 giờ) |

Chạy lại seed → về đúng trạng thái này (BR-16).

## 7. Quyết định kiến trúc

- [ADR-0013 – Bảng công việc: khoá bảng `task_boards`, vị trí số nguyên có khoảng cách, phiên bản việc, giữ khoá ngoại](../../adr/0013-bang-cong-viec-khoa-bang-vi-tri-so-nguyen-va-phien-ban.md) (mới).
- Dùng lại: ADR-0003 (không xoá cụm / sân / tài khoản), ADR-0009 (`UPDATE` có điều kiện + phân loại lỗi sau), ADR-0011 (đọc quyền thường, khe vài ms chấp nhận), ADR-0012 (`is_active`, demo).

## 8. Câu hỏi của Tech Lead

**Đã chốt 2026-11-24:** chủ dự án duyệt toàn bộ theo đề xuất mặc định TL-1..TL-14; thiết kế trên giữ nguyên.

| Mã | Câu hỏi | Quyết định (đã chốt 2026-11-24) |
| --- | --- | --- |
| TL-1 | BR-06 ("kéo thả vào đúng vị trí thả") mâu thuẫn BR-11 ("cột Xong hiện việc mới xong gần nhất") | Cột Xong sắp theo `completed_at` mới nhất, **không** sắp tay; thả vào Xong luôn lên đầu. Sắp tay chỉ ở Mới / Đã giao / Đang làm |
| TL-2 | Cách chống vị trí trùng | Bảng một dòng `task_boards` làm khoá xếp hàng mọi lệnh ghi việc (đơn giản, khối lượng ghi nhỏ). Khác: không khoá, chấp nhận vị trí trùng phân xử bằng id |
| TL-3 | Giữ hay bỏ khoá ngoại của `tasks` | Giữ (chứng minh 3.3, test (c)–(h)) |
| TL-4 | Index `(assignee_id, status)` | Không thêm (lý do 3.1); dùng index khoá ngoại `assignee_id` |
| TL-5 | Nhân viên cập nhật việc vừa bị giao cho người khác | API 404 (không lộ, BR-09); web hiện câu AC-05.5 cho cả 404 và 409 |
| TL-6 | Đổi gắn kèm khi đã có người làm | Kiểm lại người làm với cụm mới; không hợp lệ (gồm người làm đã ngừng) → 422, Quản lý phải đổi người trước / cùng lúc |
| TL-7 | Xoá có kiểm phiên bản không | Có (`?version=`); việc vừa bị sửa → 409, tải lại rồi xoá lại |
| TL-8 | Bộ lọc sai trên API | Bỏ qua như BR-10 (khác các module khác trả 400) |
| TL-9 | "Xem thêm" cột Xong | Tham số `doneLimit` (20, 40, … ≤ 500) thay cho con trỏ – polling luôn trả một ảnh nhất quán |
| TL-10 | Danh sách người làm (people TL-4) | `GET /api/admin/tasks/assignees?venueId=` trong module `tasks`, không đụng module people |
| TL-11 | Quản lý demo gắn đơn của khách thật | Cho phép (thẻ chỉ hiện mã đơn, sân, giờ – không liên hệ) |
| TL-12 | Cột `title VARCHAR(200)` khác giới hạn 120 | Giữ cột, giới hạn bằng Zod (không migration đổi cột) |
| TL-13 | `afterId` không còn ở cột đích (bị kéo đi song song) | Đặt việc ở đầu cột, 200 (không 409, theo tinh thần người sau thắng) |
| TL-14 | Đổi người làm khi việc đang Xong | Về đầu Đã giao, xoá `completed_at` (BR-02 "đổi người → về Đã giao") |

## 9. Câu hỏi QA đã chốt

**Chốt 2026-11-24:** chủ dự án đồng ý mọi đề xuất Q-QA-01..13 của QA (nguồn: mục "Câu hỏi cho BA" trong [test-cases.md](test-cases.md)); thiết kế ở trên đã sửa theo, chỗ sửa ghi `[Q-QA-xx]`.

| Mã | Câu hỏi | Quyết định | Sửa ở |
| --- | --- | --- | --- |
| Q-QA-01 | Quản lý demo với việc seed đang giao cho nhân viên thật | Chặn thêm khi **người làm hiện tại** không phải seed → 403 `DEMO_ACCOUNT_READONLY` cho mọi thao tác ghi trên việc đó | 2.7, 2.10, 2.14, 2.15 |
| Q-QA-02 | Thứ tự phân loại lỗi | `401 → 403 vai trò → 429 → 400 schema → 400 afterId = :id → 404 → 403 demo → 409 → 400 phụ thuộc dữ liệu → 422` (khớp router 2.1 / BR-15) | 2.2, 2.6, 2.7, 2.8, 2.11 |
| Q-QA-03 | Gửi lại đúng người làm hiện tại (A → A) khi A đã ngừng / bị gỡ cụm | Không kiểm lại; chỉ kiểm khi đổi người hoặc đổi gắn kèm (TL-6); web chỉ gửi trường đã đổi | 2.7, 4.1, FE-7 |
| Q-QA-04 | Giới hạn 500 với đường rời Xong khác "kéo" | Áp ở **mọi** đường: PATCH đổi / bỏ người việc Xong, move, nhân viên Hoàn tác → 422 `TASK_LIMIT_REACHED` (web nhân viên câu chung) | 2.7, 2.8, 2.13, 2.14, 4.3, 5 |
| Q-QA-05 | `move` Xong → Xong | `200`, không đổi gì (không `completed_at`, không tăng / kiểm `version`); web không gửi | 2.8, 2.15 |
| Q-QA-06 | Về Mới kèm `assigneeId` | `400`, không ngầm bỏ qua | 2.2, 2.8, 2.14 |
| Q-QA-07 | `afterId` không tồn tại / ở cột khác / ở cột Xong | Đặt ở đầu cột, `200` (trừ `afterId = :id` → 400) | 2.8, 2.15 |
| Q-QA-08 | Biên nhãn và bộ lọc hạn | "Sắp đến hạn" khi `now ≤ dueAt ≤ now + 2 giờ`; việc Xong không có nhãn hạn; lọc Hôm nay / 7 ngày tới / Không có hạn áp cả cột Xong, chỉ "Quá hạn" loại Xong | 2.4, 4.1, 4.3, FE-3 |
| Q-QA-09 | Seed làm mới đơn mẫu đang được gắn vào việc của Quản lý thật | Giữ đơn (không xoá), in cảnh báo; việc vẫn gắn đúng đơn | 5, 6.1 |
| Q-QA-10 | Ô "Người làm" của Quản lý demo | Giữ như thiết kế (không lọc theo demo); web hiện câu demo khi 403 | 2.5, 4.1, FE-7 |
| Q-QA-11 | Đếm độ dài tiêu đề / mô tả | Giữ `.length` (emoji = 2), bộ đếm web cũng `.length` | 2.2, 4.1 |
| Q-QA-12 | `GET /assignees?venueId=abc` | `400` | 2.2, 2.5, 2.14 |
| Q-QA-13 | Nhân viên chuyển sang chính trạng thái hiện tại | `422 TASK_TRANSITION_INVALID`, không đổi gì | 2.2, 2.13, 2.14 |

## 10. Khác design và kết quả backend (2026-11-25)

### 10.1 Chỗ khác design (đã làm, không đổi đường dẫn / mã lỗi đã chốt)

| # | Design | Đã làm | Lý do |
| --- | --- | --- | --- |
| D-1 | 2.2: `courtId` / `bookingId` / `assigneeId` (và `afterId`) là `positiveIntId` | Trong BODY chỉ nhận **số nguyên JSON thật** (`bodyId`): chuỗi `"1"`, `true`, `0`, `1.5`, > INT → 400. Params / query vẫn `positiveIntId` | TC-027, TC-058 yêu cầu `"1"` → 400 |
| D-2 | 2.6: `400 details[{ path: ["dueAt"] }]` | `details: [{ field: "dueAt", message }]` – cùng dạng middleware `validate` (cả `afterId`, `assigneeId` 400 ở service) | Một dạng `details` cho web |
| D-3 | 2.2: tiêu đề `collapseText` rồi chặn `\p{C}` | Chặn ký tự trên bản NFC **trước** khi gộp khoảng trắng: xuống dòng / `\r` / RLO / ZWSP → "Tiêu đề chứa ký tự không hợp lệ"; tab được gộp thành dấu cách; thêm chặn Zalgo (`\p{M}{4,}`) như mô tả. Thứ tự: độ dài rồi ký tự | TC-018 (`\n` → 400, `\t` → gộp) |
| D-4 | 2.2 chưa ghi câu | Câu mới: `dueAt` sai định dạng "Hạn không hợp lệ"; `version` "Phiên bản không hợp lệ"; `status` "Trạng thái không hợp lệ"; `afterId = :id` "Không thể đặt công việc ngay sau chính nó"; move **cùng cột** kèm `assigneeId` → 400 "Dùng ô Người làm để đổi người" (field `assigneeId`); "Không có thay đổi" field `""` và chỉ báo khi body không có lỗi khác | Design chưa có câu |
| D-5 | 2.6 bước 2: demo kiểm sau câu khoá | Tạo việc: `demoTaskViolation` (chỉ `newAssigneeId`) kiểm **trước** khi mở transaction (không cần DB); thứ tự lỗi trả về không đổi | Không giữ khoá vô ích |
| D-6 | 2.7 / 2.8 / 2.13 thứ tự các 422 | Mọi đường dùng chung thứ tự: giới hạn 500 → gắn kèm mới → người làm | Nhất quán với 2.6 |
| D-7 | 2.7: "gắn kèm đổi" | Gửi lại đúng gắn kèm đang lưu → coi như không đổi (không kiểm lại sân / đơn / người làm, như A → A) | Q-QA-03 |
| D-8 | 2.8 bước 4 | Vào Xong **giữ nguyên** `position` (cột Xong không dùng); rời Xong luôn đặt đầu cột đích | – |
| D-9 | 2.6–2.13 response | `TaskView` trả về đọc **trong** transaction (snapshot): thay đổi bảng cha commit trong khe (ngừng sân / huỷ đơn) hiện ở lần tải bảng sau, đúng 3.4 | REPEATABLE READ |
| D-10 | 3.1 migration | Thêm 3 câu `UPDATE` chuẩn hoá dữ liệu cũ (seed trước bước 11): `completed_at = updated_at` cho việc DONE; việc không người làm → NEW; có người làm mà NEW → ASSIGNED | Giữ bất biến cho dữ liệu có sẵn |
| D-11 | 6.1 "10 việc" | Tạo **11** việc theo đúng bảng 6.1 (Mới 3, Đã giao 3, Đang làm 2, Xong 3); hàm thuần `prisma/seedTasks.ts` + `seedTasks.test.ts`. Việc gắn đơn lấy đơn sắp tới gần nhất (không huỷ) của `khach2`; không có → không gắn, in cảnh báo | Bảng 6.1 liệt kê 11 tiêu đề |
| D-12 | BE-15 thư mục "Công việc – Quản lý", "Công việc – Nhân viên" | Tên **"Quản lý – Công việc"**, **"Nhân viên – Công việc"** (cùng kiểu thư mục có sẵn, theo yêu cầu điều phối). TC-181 / TC-182 chạy `newman --folder` theo tên mới | QA cập nhật tên ở test-cases |
| D-13 | 2.12 | Một câu `findMany` (sắp `position, id`), nhóm Xong sắp lại `completedAt DESC, id DESC` trong JS | Ít câu, cùng kết quả. **Đã thay** bằng 3 câu (Xong `LIMIT 50` + đếm) khi sửa theo review M-1 – mục 10.5 |
| D-14 | Test chung | `test/db.ts` `cleanupTestUsers` xoá `tasks` của user test trước (`created_by_id` RESTRICT); `test/taskFixtures.ts` mới | Test các module khác không vướng khoá ngoại |
| D-15 | TC-133 "script `scripts/mutate-tasks.ts`" | `scripts/mutate-tasks.ts` + `scripts/mutations-tasks.ts` + `vitest.mutate.config.mts` (plugin `transform` đổi mã trong bộ nhớ, **tắt `fsModuleCache`** – Vitest 5 mặc định cache module đã transform xuống đĩa và khoá cache không gồm biến `MUTATION`) | Không sửa file nguồn |
| D-16 | TC-089 "spy requireAuth" | Đếm câu `SELECT … users.token_version` trong log query (requireAuth đúng 1 câu) | Không cần mock middleware |

### 10.2 EXPLAIN (MySQL 8.4, DB test 2.000 việc: 15 % chưa Xong, còn lại Xong)

| Câu | Kết quả |
| --- | --- |
| 3 cột mở (`status IN (…) ORDER BY status, position, id`) | `range` `tasks_status_position_idx`, `Using index condition`, **không filesort** (khi việc mở chiếm ~40 % bảng test MySQL chọn quét bảng + filesort – thực tế ≤ 500 việc mở) |
| Cột Xong (`status = DONE ORDER BY completed_at DESC, id DESC LIMIT`) | `ref` `tasks_status_completed_at_idx`, `Backward index scan`, không filesort |
| Việc của tôi (`assignee_id = ?`) | `ref` `tasks_assignee_id_fkey` (index ngầm của khoá ngoại), filesort trên vài chục dòng của một nhân viên (chấp nhận – TL-4) |
| Số câu | BL: 1 (`requireAuth`) + 4 câu chính + câu `IN (…)` của include = **bằng nhau** với 1 và 300 việc, có / không lọc; MY bằng nhau 1 vs ~75 việc (TC-129) |
| Log transaction ghi | Câu sau `requireAuth` luôn là `SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`; không `FOR UPDATE` / `FOR SHARE` nào khác; `UPDATE tasks … WHERE id = ? AND version = ?` không subquery; đánh lại số = 1 câu `UPDATE tasks SET position = CASE id …`; lỗi → `ROLLBACK` (TC-114, TC-128) |

### 10.3 Mutation test (TC-133)

`cd api && npx tsx scripts/mutate-tasks.ts` – **27 / 27 đột biến bị bắt** (chạy lại 2026-11-25 sau khi sửa theo review; (21)–(27) mới, xem 10.5). Từ lần này script chỉ tính "bị bắt" khi **có test đỏ** (`Number(failed) > 0`); thoát khác 0 mà 0 test đỏ (DB không chạy, lỗi import, lỗi cú pháp do đột biến) → báo riêng "LỖI MÔI TRƯỜNG", in 30 dòng cuối, script thoát 1. Chuỗi `from` / mã nguồn được chuẩn hoá `\r\n` → `\n` trước khi so và thay (`toLf`, dùng chung script + `vitest.mutate.config.mts`):

| Đột biến | Test đỏ |
| --- | --- |
| (1) bỏ câu khoá `task_boards` | 9 (query TC-114 / TC-128, concurrency TC-120…) |
| (2) dời câu khoá xuống sau câu đọc việc | 7 |
| (3) bỏ kiểm `version` khi đổi cột | 2 (rules, move TC-057) |
| (4) kiểm `version` cả khi cùng cột | 2 (rules, move TC-046) |
| (5) tăng `version` khi đổi thứ tự | 1 (move TC-046) |
| (6) bỏ `assignee_id = <phiên>` ở câu đọc transition | 1 (staff TC-080) |
| (7) `TASK_NOT_FOUND` trả 403 | 1 (staff TC-080) |
| (8) `staffTransition` cho Đã giao → Xong | 3 |
| (9) `between` dùng `(a + b) / 2` | 1 (position) |
| (10) bỏ `id` khỏi `ORDER BY position, id` | 1 (position) |
| (11) không xoá `completed_at` khi rời Xong | 3 |
| (12) bỏ kiểm cụm ở `validateAssignee` | 1 (create TC-023) |
| (13) bỏ kiểm lại người làm khi đổi gắn kèm | 2 (rules, update TC-035) |
| (14) `z.object` thay `z.strictObject` | 25 |
| (15) bỏ `.catch` của lọc hạn | 6 (schema, board TC-008) |
| (16) bỏ `demoTaskViolation` | 4 (rules, demo TC-094 / TC-097) |
| (17) bỏ đếm giới hạn 500 | 1 (create TC-024) |
| (18) `overdue` dùng `≤ now` | 2 (board TC-006) |
| (19) Xong 7 ngày dùng `>` | 1 (staff TC-075) |
| (20) `TaskView` thêm `booking.user` | 1 (board TC-002) |
| (21) M-1 bỏ trần 50 cột Xong của Việc của tôi | 1 (staff TC-190) |
| (22) M-2 bỏ giới hạn 50 việc seed khi bật demo | 2 (demo TC-191) |
| (23) M-3 không ẩn mô tả với người xem demo | 2 (view, demo TC-192) |
| (24) L-3 bỏ 404 cuối hai router | 1 (query TC-193 – `requireAuth` chạy 2 lần) |
| (25) L-5 bảng trả lại mô tả | 3 (board TC-002 / TC-194, demo) |
| (26) gợi ý 2: bỏ gắn kèm vẫn kiểm người làm | 2 (rules, update TC-035 g / TC-195) |
| (27) gợi ý 3: PATCH không đổi gì vẫn ghi, tăng `version` | 2 (update TC-196) |

### 10.4 Kết quả chạy

`npm run lint` sạch, `npm run typecheck` sạch, `npm test` **132 file / 2.523 test pass**, 0 fail (riêng tasks: 17 file / 328 test, gồm `prisma/seedTasks.test.ts`). Bộ đồng thời chạy lặp 3 lần liên tiếp không đỏ, `getDeadlockRetryCount() = 0`. `npm run db:seed` chạy 2 lần liên tiếp không lỗi, không nhân đôi: `task_boards` 1 dòng, 11 việc do `admin@` tạo đúng bảng 6.1, vị trí bội 1024. Gọi thử bằng curl trên API dev: đăng nhập, bảng, người làm, tạo → giao → kéo → xoá (201 / 200 / 200 / 204), việc của tôi. Chưa chạy `newman` (không cài trên máy) – QA chạy TC-181, TC-182.

### 10.5 Sửa theo review (2026-11-25)

Chủ dự án đồng ý (`progress.md` mục "Quyết định sau review"); quy tắc nghiệp vụ ghi ở requirements mục 6, test TC-190..TC-196 (test-cases mục 20). Đường dẫn và mã lỗi đã chốt **không đổi**; shape response đổi như bảng dưới (web làm sau).

| # | Đã làm | Shape / mã lỗi cho web | Lý do / ghi chú |
| --- | --- | --- | --- |
| M-1 | `getMyTasks`: 3 câu chính – (1) Đã giao / Đang làm theo `position, id`; (2) Xong `assignee_id = ? AND status = DONE AND completed_at ≥ now − 7 ngày ORDER BY completed_at DESC, id DESC LIMIT 50`; (3) `COUNT` cùng điều kiện (2). Bỏ sắp lại trong JS (thay D-13) | `GET /api/staff/tasks` → `{ data: { ASSIGNED, IN_PROGRESS, DONE, doneTotal, doneLimit: 50 }, meta }`. Web hiện "còn n việc" khi `doneTotal > DONE.length` | Nhân viên có hàng trăm việc Xong trong 7 ngày không làm phình response / polling 60 s |
| M-2 | `assertOpenLimit(tx, createdById)` (cùng chỗ, trong khoá `task_boards`): sau đếm 500, nếu bật demo **và** `createdById` là tài khoản seed → đếm việc chưa Xong có `createdBy.email ∈ SEED_ACCOUNT_EMAILS`; `≥ 50` → lỗi. Áp mọi đường mở thêm việc: tạo (`createdById` = người tạo), PATCH / move / transition rời Xong (`createdById` của việc). Tắt demo → return ngay, **0 câu SQL thêm** (TC-096 mở rộng kiểm) | **`422 TASK_LIMIT_REACHED`** "Bản demo đã đạt giới hạn 50 công việc chưa xong" (cùng mã với giới hạn 500, câu khác). Web nên dịch mã này thành câu chung không có số (vd "Đã đạt giới hạn số công việc chưa xong") hoặc hiện `error.message` | Chọn 422 thay 403: bản chất "hết chỗ", không phải "không có quyền"; nhân viên Hoàn tác và Quản lý thật cũng có thể gặp (403 demo với họ là sai nghĩa); web nhân viên đã có câu chung cho mã này. Kiểm theo **người tạo của việc** (không theo người xem) để bất biến "≤ 50 việc seed chưa Xong" luôn đúng, kể cả vòng "nhân viên Xong → demo tạo → nhân viên Hoàn tác". Người tạo kiểm bằng email (1 câu) vì người xem không phải demo không có `seedUserIds` |
| M-3 | `toTaskView(row, viewer)` + hàm thuần `hidesDescriptionOf(viewer, createdById)`: người xem demo + `createdById ∉ seedUserIds` → `description: null`. `getTask`, `getMyTasks`, `transitionTask` gọi thêm `loadDemoViewer` (0 câu khi tắt demo); create / update / move dùng viewer đã có | `TaskView` thêm **`descriptionHidden: boolean`** (luôn có). `true` → `description: null`; web hiện "Mô tả bị ẩn với tài khoản demo" (không cho sửa mô tả – PATCH gửi `description` sẽ ghi đè). Áp cả **Nhân viên demo** (`/api/staff/tasks`, response chuyển bước) | Mô tả do Quản lý thật viết có thể chứa thông tin nội bộ; tài khoản demo dùng chung mật khẩu công khai. Quản lý demo chỉ ghi được việc seed nên response ghi của họ thực tế luôn thấy mô tả |
| L-3 | Cuối `adminTaskRouter` và `staffTaskRouter`: `use(unmatched)` → `next(notFound("Không có route <METHOD> <đường dẫn>"))` (sau `noStore → (staffLimiter) → requireAuth → requireRole`) | `404 { error: { code: "NOT_FOUND", message } }` – cùng body với `notFoundHandler` chung; sai vai trò vẫn `403`, chưa đăng nhập `401` | Không rơi xuống `staffRouter` (`/api/staff`): trước đây `requireAuth` và `staffLimiter` chạy lần hai |
| L-5 | `boardTaskSelect` (không `description`), `taskSelect = { ...boardTaskSelect, description }`; `getBoard` dùng `boardTaskSelect` + `toBoardTaskView` | Thẻ trong `GET /api/admin/tasks` (`columns.*[]`) **không có** `description` và `descriptionHidden` (kiểu `BoardTaskView = TaskView` trừ 2 khoá). Không thêm `hasDescription` (cần thêm cột tính / câu SQL). Sheet sửa: placeholder từ thẻ bảng không có mô tả → form phải lấy mô tả từ `GET /:id` (đã gọi sẵn) | Bảng tải lại mỗi 60 s; mô tả đến 2.000 ký tự × 500 việc. `GET /:id`, response tạo / sửa / kéo / chuyển bước và Việc của tôi vẫn có mô tả |
| Gợi ý 2 | `planUpdate`: chỉ kiểm lại người làm hiện tại khi đổi sang gắn kèm **mới khác null** (`attachment !== null`); bỏ gắn (sân / đơn → null) không kiểm. Bỏ gắn + đổi người → vẫn kiểm người mới | Không đổi shape; trước đây bỏ gắn khi người làm đã ngừng → 422, nay 200 | Bỏ gắn không thêm ràng buộc cụm nào; chặn là vô lý (TC-035 g đổi kỳ vọng) |
| Gợi ý 3 | `updateTask` đọc thêm `title`, `description`; sau `planUpdate` nếu `isNoopUpdate(current, plan.data)` (hàm thuần, so ngày theo thời điểm) → trả việc hiện tại, **không** `runChecks`, không `UPDATE`, không tăng `version`. Kiểm `version` (409) vẫn trước | `200 { data: TaskView }` với `version` cũ | Gửi lại đúng giá trị không làm người khác nhận 409 vô cớ; việc Xong khi đủ 500 gửi lại đúng người làm không còn 422 |
| Gợi ý 5 | `scripts/mutate-tasks.ts`: "bị bắt" chỉ khi có test đỏ; lỗi môi trường báo riêng; `toLf` chuẩn hoá CRLF | – | Xem 10.3 (27 / 27) |
| BUG-02 | Postman "Nhân viên – Công việc" tự đăng nhập `staff2@` lấy `tkOtherStaffTaskId` rồi đăng nhập lại `staff@`; thêm request 404 (L-3) ở hai thư mục, "Sửa – không có thay đổi thật" (gợi ý 3); test Postman cập nhật khoá mới (`descriptionHidden`, `doneTotal`, `doneLimit`, thẻ bảng không mô tả) | `docs/api/README.md` cập nhật | – |

Kết quả sau khi sửa (2026-11-25): `npm run lint` sạch, `npm run typecheck` sạch, `npm test` **132 file / 2.536 test pass** (tasks: +13 test – TC-190..TC-196 và cập nhật TC-002, TC-012, TC-035, TC-074, TC-082, TC-096); mutation **27 / 27**; web `npm run typecheck` + `tasks.parity.test.ts` pass (kiểu web chỉ là khai báo, chưa đổi – frontend cập nhật `TaskView.descriptionHidden`, `BoardTaskView`, `MyTasksResponse.data.doneTotal / doneLimit` sau). newman ngay sau `npm run db:seed`: riêng thư mục Nhân viên 13 request / 33 assertion, hai thư mục 37 request / 104 assertion, 0 fail.
