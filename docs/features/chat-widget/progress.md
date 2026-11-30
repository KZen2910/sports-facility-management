# Tiến độ: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Branch:** `feature/chat-widget`
- **Cập nhật lần cuối:** 2026-11-29

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| # | Bước | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| 1 | BA – yêu cầu (bản gọn) | Xong | 7 user story, 33 tiêu chí, BR-01..15, câu hỏi Q1–Q5 |
| 2 | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt | 2026-11-29, theo đề xuất; design.md + ADR-0016; không API / DB mới; 14 task FE; câu hỏi QT-1..3 |
| 3 | Figma – chỉ màn hình chính | Đã duyệt (một phần) | 2026-11-29: chọn Rái Cá phương án A, thêm viền sáng ở giao diện tối; phần nút nổi / khung chat BỎ QUA (hết lượt MCP Figma), frontend dựng theo design.md + ui-design.md |
| 4 | QA – viết test case | Xong | 184 TC (commit ea319a5); câu hỏi QA trả lời 2026-11-29 |
| 5 | Backend | BỎ QUA | Không có API / DB mới (design.md) |
| 6 | Frontend | Xong | 2026-11-29: FE-1..FE-14; lint, tsc, 2816 test, build pass; 260 test mới; Lighthouse Mobile `/` 91, Bình Minh 95 (docs/lighthouse.md); chunk tầng 0 +2,8 KB, tầng 1 17,3 KB (+ phần dùng chung), tầng 2 244,5 KB |
| 7 | QA – chạy test | Xong | 138 pass, 1 fail → BUG-CW-01 (khoá cuộn modal) đã sửa 44877b3; 45 TC thủ công chờ nghiệm thu |
| 8 | Review code + bảo mật | Xong | Code: 2 Phải sửa (3D tắt khi đóng khung, test quá giờ) đã sửa, review lại Đạt. Bảo mật: không Nghiêm trọng/Cao/Trung bình; T-1, T-2 (Thấp) đã sửa. Web 2838 test, api typecheck + test pass (2026-11-30) |
| 9 | Nghiệm thu | Đạt | Chủ dự án nghiệm thu 2026-11-30 |
| 10 | Pull Request | Xong | [#57](https://github.com/KZen2910/sports-facility-management/pull/57) |

## Đồng bộ công cụ

| Tài liệu | Dịch vụ | Trạng thái | Link | Ghi chú |
| --- | --- | --- | --- | --- |
| Giao diện | Figma | DỪNG – hết lượt gọi MCP (lần 3) | https://www.figma.com/design/ekUs10jlUfl94bco1ktTFP?node-id=93-5776 | Đã có Section `chat-widget` (Page `booking`), bộ biến `sfc-web-theme (light + dark, 1 mode)`, concept + bảng biểu cảm; còn phần widget |
| requirements.md | Google Docs | KHÔNG DÙNG | | |
| design.md | Google Docs | KHÔNG DÙNG | | |

## Lần dừng gần nhất

- **Thời gian:** 2026-11-29 (lần 3)
- **Dịch vụ:** Figma
- **Loại lỗi:** Hết lượt / bị giới hạn (giới hạn số lần gọi MCP của gói Starter)
- **Thông báo lỗi nguyên văn:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls: https://www.figma.com/files/team/<team-id>/all-projects?upgrade=mcp_rate_limit_paywall Use the whoami tool for more plan details. Learn more: https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/`
- **Bước bị lỗi:** lần gọi tạo frame `chat/thanh-phan` (các component nút nổi, menu, nút liên kết, tin nhắn, sáng / tối) trong Section. Lệnh bị chặn trước khi chạy, nhiều khả năng không tạo gì; lần sau mở Section kiểm tra, nếu có frame `chat/thanh-phan` dở thì xoá rồi tạo lại.
- **Đã xong (tài khoản mới có quyền sửa file):**
  - Bộ biến `sfc-web-theme (light + dark, 1 mode)`: 57 biến (23 `light/*`, 23 `dark/*`, 11 `mascot/*`); `sfm-tokens` không đổi
  - Section `chat-widget` (node 93:5776) trong Page `booking`, x 0, y 4600; frame cũ không đổi
  - `rai-ca/concept` (95:6058): 3 phương án A / B / C, đề xuất A
  - Component set `Rái Cá / 2.5D` (95:6844): 8 biến thể (7 trạng thái, `talking` có 2 khung miệng); `Rái Cá / huy hiệu 48` (95:6845)
  - `rai-ca/bieu-cam` (95:6891): bảng biểu cảm kèm tham số
  - Không dùng công cụ tạo ảnh AI (không tốn credit)
- **Còn lại:** component widget (`chat/thanh-phan`: nút nổi mặc định / focus, menu, nút liên kết, tin Rái Cá, tin người dùng, sáng / tối); `nut-noi/desktop`, `nut-noi/mobile-bottomnav`, `nut-noi/mobile-dat-san`; `khung-chat/desktop-sang`, `khung-chat/desktop-toi` (380×600); `khung-chat/mobile`, `khung-chat/mobile-ban-phim`; trạng thái trong khung: đang tải, lỗi tải, đang nghĩ, đang trả lời, chưa hiểu, có nút liên kết, tối đa 200 ký tự (kèm menu Nhân viên), Gặp nhân viên. Sau đó nới kích thước Section cho vừa nội dung.
- **Không làm (theo docs/tool-errors.md):** không thử lại, không đổi tài khoản khác để lách, không tạo file Figma khác.
- **Chủ dự án cần chọn:** (1) chờ hồi lượt gọi MCP rồi chạy tiếp; (2) nâng gói Figma; (3) bỏ qua phần còn lại, frontend dựng widget theo `ui-design.md` mục "Ghi chú cho frontend" + `design.md` 4.5–4.7. Ngoài ra cần chọn phương án Rái Cá (đề xuất A).

## Lịch sử lần dừng

### Lần 2 – 2026-11-29

- **Dịch vụ:** Figma
- **Loại lỗi:** Hết lượt / bị giới hạn (giới hạn của gói Starter)
- **Bối cảnh:** chủ dự án đã chọn phương án (b) cho lần dừng 1: không tạo Page mới, vẽ trong Section `chat-widget` đặt trong Page `booking` (vùng trống phía dưới, từ y ≈ 4600, không đụng frame cũ). Đã mở phiên Figma, đọc Page `booking` (8 node cũ, chiếm vùng x 0–4275, y 0–3913).
- **Thông báo lỗi nguyên văn:** `Error: in addMode: Limited to 1 modes only`
- **Bước bị lỗi:** tạo bộ biến màu mới `sfc-theme (web globals.css)` với 2 mode Sáng / Tối (việc đầu tiên, trước khi vẽ). Đã kiểm lại: bộ biến lỗi không được tạo, file Figma **không có thay đổi nào** (chỉ còn `sfm-tokens` cũ, 15 biến, 1 mode). Chưa tạo Section, chưa vẽ frame, chưa dùng công cụ tạo ảnh (chưa tốn credit AI).
- **Không làm (theo docs/tool-errors.md, không lách giới hạn):** không tách thành 2 bộ biến riêng cho sáng / tối, không vẽ tiếp bằng màu cứng.
- **Còn lại (toàn bộ):** bộ biến Sáng / Tối; Section `chat-widget` trong Page `booking`; 2–3 concept Rái Cá + chọn đề xuất; bảng 7 biểu cảm 2.5D; nút nổi (desktop, 375 có BottomNav, 375 trên thanh xác nhận `/booking/new`); khung 380×600 sáng + tối; 375 toàn màn hình (thường + bàn phím); trạng thái trong khung (đang tải, lỗi tải, đang nghĩ, đang trả lời, chưa hiểu, có nút liên kết, tối đa 200 ký tự).
- **Chủ dự án cần chọn:** (a) nâng gói Figma Professional (mở cả Page và mode); (b2) bỏ yêu cầu bộ biến 2 mode: vẽ khung tối bằng bộ biến 1 mode chứa cả token sáng và tối (vd `light/primary`, `dark/primary`) – cách này là thay đổi phạm vi nên cần chủ dự án đồng ý rõ, không tự làm; (c) file Figma mới riêng cho chức năng này; (d) bỏ qua Figma, frontend dựng theo `design.md` mục 4.5–4.7 và `globals.css`.
- **Cách xử lý:** chủ dự án chọn (b2) ngày 2026-11-29: một bộ biến mới 1 mode chứa `light/*`, `dark/*`, `mascot/*`; bản tối vẽ bằng `dark/*`.


### Lần 1 – 2026-11-29

- **Loại lỗi:** Hết lượt / bị giới hạn (gói Starter)
- **Thông báo lỗi nguyên văn:** `Error: in createPage: The Starter plan only comes with 3 pages. Upgrade to Professional for unlimited pages: https://www.figma.com/pricing`
- **Đã xong lúc đó:** mở phiên Figma, đọc cấu trúc file (3 Page `tasks`, `venue-browse`, `booking`; collection `sfm-tokens` 15 biến 1 mode; 8 text style Be Vietnam Pro). Không thay đổi file Figma. Viết `ui-design.md` đánh dấu CHƯA VẼ.
- **Cách xử lý:** chủ dự án chọn (b) ngày 2026-11-29: vẽ trong Section `chat-widget` ở Page `booking`.

## Frontend (2026-11-29)

- **Thư viện:** `three` 0.187.0, `@react-three/fiber` 9.8.2, `@types/three` 0.187.0 (ghim chính xác); peer React của R3F `>=19 <19.4` khớp React 19.3.0; `npm audit`: 0 lỗ hổng trước và sau.
- **Làm đủ FE-1..FE-14**, mount ở `app/layout.tsx` ngay sau `BottomNav`. Sửa ba file sẵn có ở mức tối thiểu: `features/auth/hooks.ts` (useLogout xoá lịch sử chat), `booking/components/confirm-bar.tsx` (1 ref + 1 hook), `tasks/components/board-columns.tsx` (cờ `data-dragging`); test của cả ba pass.
- **Lệch so với thiết kế:**
  1. Bỏ Zod ở `history.ts` (kiểm tra tay): Zod thêm ~31 KB gzip vào tầng 1.
  2. Tầng 0 có thêm khung chờ không dùng Radix (`panel-shell.tsx`) cho "đang tải / lỗi tải"; Dialog (Radix) nằm hẳn ở tầng 1, nên nút nổi KHÔNG là `DialogTrigger`; focus trả về nút nổi bằng `ChatWidget`.
  3. Đổi linh vật phải sửa hai dòng nhỏ (`mascot/active-skin.ts` và `mascot/active-badge.ts`) thay vì một dòng `ACTIVE_SKIN` trong `config.ts`: tầng 0 chỉ được nạp huy hiệu tĩnh.
  4. `--sfc-bottom-bar` đặt theo chiều cao thanh xác nhận khi thanh đang hiện (không kiểm "đang dính đáy" bằng scroll): cuối trang nút nổi vẫn nằm trên chỗ của thanh.
  5. `ChatSpacer` không đổi màu theo chân trang (trong suốt), vì sau chân trang còn khối đệm của BottomNav.
  6. Menu ẩn khi bot đang nghĩ / gõ (hiện lại khi xong); ô nhập vẫn gửi được giữa chừng. Vì vậy TC-062 (bấm menu hai lần trong cùng một tick) không tái hiện được; đã kiểm bằng bấm menu rồi gõ câu mới.
  7. Màu linh vật (`palette.ts`) lấy bằng mắt từ ảnh bảng biểu cảm (không gọi MCP Figma): cần đối chiếu hex `mascot/*` và `mascot/outline-dark` với Figma khi nghiệm thu. Viền sáng bản tối: 2.5D dùng `drop-shadow`, 3D dùng vỏ ngược mặt + đèn viền.
  8. Tầng 1 tính cả chunk dùng chung (Radix Dialog, icon) là ~39 KB, vượt ngân sách 25 KB; phần riêng của khung chat 17,3 KB.
  9. R3F 9.8.2 in cảnh báo `THREE.Clock deprecated` ra console (do thư viện, không phải mã dự án).
- **Chưa phủ bằng test tự động:** các TC thủ công (Lighthouse đã đo; thiết bị thật, NVDA / VoiceOver, bàn phím ảo, DevTools throttling, Firefox tắt WebGL, đối chiếu Figma TC-181, TC-006/010/012/013/014/018/020, 025, 027, 029, 030, 058, 059, 080, 083, 101, 109, 124, 146..153, 158 (đã kiểm tay bằng ESLint), 159, 160, 163, 164, 171, 173..180, 184); và TC-056 (dùng spy `fetch` / XHR thay MSW), TC-116 (chỉ kiểm máy trạng thái thuần và 2.5D theo từng trạng thái, chưa kiểm cặp "trả lời → trạng thái linh vật" ở mức giao diện), TC-108 (nội dung dựng lại từ `script.ts` theo thiết kế; chưa có test đổi nội dung bằng mock), TC-168 (chào lúc mở và reduced-motion chỉ kiểm gián tiếp).

- **Sửa sau review (2026-11-30):** gỡ listener `webglcontextlost` khi unmount (đóng khung không còn ghi cờ 2d), huỷ rAF của Watchdog, class dùng chung khung chờ / khung thật, reset 3D khi rời 3D, `kind: "soon"` đọc từ `script.ts`, xoá lịch sử khi đăng nhập / đổi chủ (startSession + nút nổi), cắt 200 ký tự ở `sendText`. Chunk sau sửa: tầng 0 +2,9 KB, tầng 1 17,2 KB, tầng 2 244,6 KB.
