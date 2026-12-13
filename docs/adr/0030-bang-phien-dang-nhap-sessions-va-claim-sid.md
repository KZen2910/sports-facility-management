# ADR-0030: Bảng phiên đăng nhập `sessions` và claim `sid` trong JWT

- **Ngày:** 2026-12-13
- **Trạng thái:** Chấp nhận (2026-12-13, duyệt cùng `docs/features/account-tabs/design.md` mục 9)
- **Liên quan:** thay một phần ADR-0002 (bỏ "không có bảng phiên"), bổ sung ADR-0008 (giữ `token_version`)

## Bối cảnh
`account-tabs` US-07 / BR-16..18 yêu cầu: xem danh sách thiết bị đang đăng nhập (trình duyệt, IP rút gọn, lần hoạt động gần nhất), đăng xuất **từng** thiết bị, đăng xuất ở header phải thu hồi phiên ở máy chủ, trần 10 phiên / tài khoản, và thu hồi phải có hiệu lực ở **request kế tiếp** (kể cả luồng SSE). Hiện tại (ADR-0002, ADR-0008) phiên là JWT 7 ngày trong cookie httpOnly, không có bảng phiên; `requireAuth` đọc `users` mỗi request và so `tv` với `users.token_version`. Cách này chỉ thu hồi được **tất cả** phiên cùng lúc, và bản sao cookie vẫn dùng được sau khi đăng xuất. Ràng buộc: `requireAuth` chạy ở mọi request nên không được thêm truy vấn; không được tạo vòng khoá với đặt sân (`courts → users`, ADR-0001 / ADR-0007).

## Các phương án
1. **Bảng `sessions` + claim `sid` trong JWT, `requireAuth` JOIN `sessions` với `users` trong một câu**: thu hồi từng phiên chính xác, có chỗ lưu nhãn thiết bị và lần hoạt động, và vẫn chỉ 1 truy vấn mỗi request. Nhược: thêm bảng, job dọn, ghi `last_seen_at`, mọi người phải đăng nhập lại một lần khi deploy.
2. **Danh sách đen (`revoked_jti`) + JWT như cũ**: chỉ ghi khi thu hồi. Nhược: không liệt kê được phiên đang mở (đúng thứ US-07 cần), vẫn phải thêm một truy vấn kiểm danh sách đen.
3. **Bỏ JWT, cookie chứa id phiên ngẫu nhiên (session thuần)**: đơn giản nhất về mặt khái niệm. Nhược: đổi hình dạng cookie, phải viết lại `signAccessToken` / `claimsFromToken` và mọi test tự ký token; mất lớp chữ ký nên phải bảo đảm id đủ ngẫu nhiên (có thể làm được), thay đổi lớn hơn nhu cầu.
4. **Chỉ dùng `token_version` theo từng thiết bị** (lưu nhiều version): không có chỗ lưu nhãn / IP / hoạt động, nên vẫn cần bảng.

## Quyết định
Chọn **phương án 1**.

- Bảng `sessions` (`id CHAR(22)` = `sid` ngẫu nhiên 128 bit, `public_id CHAR(22)` UNIQUE riêng cho API, `user_id` FK Cascade, `browser`, `os`, `ip_prefix` đã rút gọn, `created_at`, `last_seen_at`, `expires_at`, `revoked_at`, `revoke_reason`). API danh sách / thu hồi chỉ thấy `public_id`; mọi câu tra kèm `user_id` của người gọi → phiên người khác và phiên không tồn tại đều 404 `SESSION_NOT_FOUND`.
- JWT payload `{ role, tv, sid }`. Thiếu `sid` (cookie cấp trước deploy) → 401 `SESSION_EXPIRED`: mọi người đăng nhập lại một lần (requirements Q20a). Gỡ luôn nhánh "thiếu `tv` = 0" của ADR-0008.
- `requireAuth`: **một** câu `SELECT … FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?` (PK + PK). Từ chối khi phiên bị thu hồi / hết hạn / `user_id ≠ sub` / tài khoản ngừng / `tv` lệch. Ghi `last_seen_at` tối đa 1 lần / 5 phút bằng `UPDATE … WHERE id = ? AND last_seen_at < NOW(3) - INTERVAL 5 MINUTE`, không await. Không cache.
- **Giữ `token_version`** làm "thế hệ của cả tài khoản" và chốt an toàn thứ hai. Quy tắc mới, bổ sung quy tắc của ADR-0008: *mọi câu tăng `token_version` phải thu hồi dòng `sessions` tương ứng (`revokeUserSessions`) trong cùng client / transaction, rồi đóng SSE sau commit*. Có test tĩnh kiểm. Đổi mật khẩu tăng `tv`, thu hồi các phiên khác, cấp cookie mới **giữ `sid`**. "Đăng xuất mọi thiết bị khác" chỉ thu hồi dòng `sessions`, không tăng `tv`, không đụng token MCP.
- Đăng nhập / đăng ký tạo phiên trong transaction `users FOR UPDATE → INSERT sessions → thu hồi phiên vượt trần 10` (tài khoản demo có trần riêng 200 thay cho 10, L-4). **Thứ tự khoá: `sessions` luôn khoá sau cùng**; không đường nào khoá `users` hoặc `courts` khi đang giữ `sessions`. Đặt sân không chạm `sessions`.
- Đăng xuất thu hồi phiên ở máy chủ (cookie phải qua kiểm chữ ký), đóng SSE theo `sid` (`hub.closeSession`), xoá cookie, luôn 204.
- Chỉ lưu IP đã rút gọn (IPv4 `/24`, IPv6 `/48`) và nhãn trình duyệt + hệ điều hành do một hàm tự viết nhận diện (không dùng `ua-parser-js` vì bản 2 dùng giấy phép AGPL). Job xoá phiên hết hạn / bị thu hồi sau 30 ngày.

## Hệ quả
- `requireAuth` vẫn 1 truy vấn đọc mỗi request, cộng tối đa 1 câu ghi nhỏ / 5 phút / phiên. Thu hồi có hiệu lực ở request kế tiếp.
- Thêm 1 bảng, 1 enum, 1 job dọn, 1 mã lỗi (`SESSION_NOT_FOUND`). Đăng nhập thêm 1 transaction ngắn có khoá dòng `users`.
- Mọi người phải đăng nhập lại một lần sau khi deploy (ghi vào checklist deploy).
- Test tự ký JWT phải tạo dòng `sessions` qua helper `sessionCookieFor`; test đăng nhập qua HTTP giữ nguyên.
- Khoá SSE theo `sid` thay cho băm JWT; hub vẫn trong một tiến trình (ADR-0017). Khi chạy nhiều instance, việc đóng luồng phải đi qua pub/sub.
- Mở đường cho các chức năng sau: cảnh báo đăng nhập thiết bị mới, Quản lý xem / thu hồi phiên của nhân viên (hiện ngoài phạm vi).
- ADR-0002 và ADR-0008 cần thêm dòng "Bổ sung bởi ADR-0030" khi ADR này được chấp nhận (task BE-15).
