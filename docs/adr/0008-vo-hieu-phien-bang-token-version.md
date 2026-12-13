# ADR-0008: Vô hiệu phiên JWT bằng `token_version` khi đổi mật khẩu

- **Ngày:** 2026-11-13
- **Trạng thái:** Chấp nhận (2026-11-13, duyệt cùng `docs/features/my-account/design.md`)

## Bối cảnh
ADR-0002 chọn JWT trong cookie httpOnly, không có bảng phiên; `requireAuth` đã đọc dòng `users` theo `sub` ở mỗi request. Bước 6 (`my-account`, BR-12, Q12) yêu cầu: đổi mật khẩu thì **phiên đang dùng vẫn đăng nhập**, còn **mọi phiên khác** (trình duyệt / máy khác) bị từ chối ở request kế tiếp. JWT tự nó không thu hồi được trước `exp` (7 ngày), nên cần một giá trị trên `users` để so.

## Các phương án
1. **`users.password_changed_at` + so `iat` của JWT**: dễ hiểu ("token cấp trước lúc đổi mật khẩu thì hỏng"). Nhược: `iat` chỉ chính xác tới **giây**. Token mới cấp trong cùng giây đổi mật khẩu và token cũ cấp trong cùng giây đó có cùng `iat` → phải chọn từ chối nhầm token mới (`iat ≤ changedAt`) hoặc lọt token cũ (`iat < changedAt`), hoặc cộng / làm tròn giây – khó giải thích, phụ thuộc đồng hồ máy chủ.
2. **`users.token_version INT` + claim `tv` trong JWT**: đổi mật khẩu tăng 1; `requireAuth` so bằng nhau. Không phụ thuộc thời gian; dùng lại được cho "đăng xuất mọi thiết bị", khoá tài khoản sau này. Nhược: thêm một claim, `signAccessToken` cần thêm tham số.
3. **Bảng phiên / danh sách token bị thu hồi**: chính xác từng phiên. Nhược: thêm bảng, dọn dữ liệu hết hạn – vượt phạm vi bản 1 (ADR-0002 đã loại).
4. **Không đăng xuất phiên khác**: đơn giản nhất, nhưng mất ý nghĩa bảo mật của việc đổi mật khẩu khi nghi bị lộ.

## Quyết định
Chọn **phương án 2** (đúng hướng ADR-0002 đã ghi cho bản sau).

- Cột `users.token_version INT NOT NULL DEFAULT 0`. JWT payload `{ role, tv }` (+ `sub`, `exp` như cũ).
- `requireAuth`: vẫn **một** câu `findUnique` theo id, thêm cột `tokenVersion`; `tv` khác DB → 401 `SESSION_EXPIRED` (errorHandler xoá cookie). Token **không có** `tv` coi như `0` (phiên đang mở lúc deploy và token test tự ký vẫn hợp lệ cho tới lần đổi mật khẩu đầu tiên); `tv` sai kiểu → 401.
- Đổi mật khẩu: `UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? AND token_version = ?` (giá trị của phiên đang gọi). Thành công → controller đặt cookie mới ký với `tv` mới.
- 0 dòng (một lần đổi khác vừa commit trước) → **409 `PASSWORD_CHANGE_CONFLICT`** "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang", **không xoá cookie** (cập nhật 2026-11-13 theo Q-QA-02, phương án chặt). Lý do không dùng 401 `SESSION_EXPIRED`: errorHandler xoá cookie với mã đó; nếu 2 tab cùng trình duyệt đổi gần như cùng lúc và response thua về sau `204`, cookie mới của request thắng bị xoá → người dùng bị đăng xuất dù đổi thành công. Web hiện thông báo kèm nút "Tải lại trang", không đăng xuất. Nhánh này chỉ xảy ra khi cả hai request đã qua `requireAuth` (đọc `tv` cũ) trước lúc request thắng commit; request mang `tv` cũ tới `requireAuth` sau lúc commit vẫn nhận 401 `SESSION_EXPIRED` như quy tắc chung.

## Hệ quả
- Một migration thêm cột; không thêm truy vấn mỗi request.
- `signAccessToken` bắt buộc `tokenVersion`; `login` / `register` đọc cột này (không trả ra response). Test gọi `signAccessToken` phải truyền `tokenVersion: 0`.
- Đổi mật khẩu đăng xuất **mọi trình duyệt khác**; các tab cùng trình duyệt dùng chung cookie nên vẫn đăng nhập.
- Thêm mã lỗi `PASSWORD_CHANGE_CONFLICT` (409). Còn một khe rất hẹp: tab thua gửi trước khi `204` về nhưng tới `requireAuth` sau lúc commit → 401 và bị xoá cookie; chấp nhận (form đã khoá nút khi gửi, người dùng đăng nhập lại bằng mật khẩu mới).
- Bản sau: "đăng xuất mọi thiết bị", Quản lý khoá tài khoản nhân viên, quên mật khẩu (đặt lại) chỉ cần tăng `token_version`.
- Đổi vai trò vẫn có hiệu lực ngay (vai trò đọc từ DB như ADR-0002), không cần tăng phiên bản.

## Bổ sung sau review (2026-11-15)
- **Quy tắc bắt buộc: mọi đường ghi `password_hash` phải tăng `token_version` trong cùng câu `UPDATE`** (đổi mật khẩu, quên / đặt lại mật khẩu, Quản lý đặt lại mật khẩu nhân viên, seed). Quên tăng thì phiên cũ – có thể của kẻ đã biết mật khẩu cũ – vẫn dùng được tới `exp`. Seed (`upsert` tài khoản demo) đã tăng `token_version` ở nhánh `update` (review L1).
- **Đổi mật khẩu so `token_version` trước bcrypt**: `changePassword` đọc `password_hash` + `token_version`; khác giá trị của phiên → 409 `PASSWORD_CHANGE_CONFLICT` ngay, không so mật khẩu với hash của lần đổi khác (tránh 422 bị limiter đếm oan). Câu ghi có điều kiện vẫn giữ.
- **Hạn gỡ đường tương thích "thiếu `tv` = 0"** (review L4): token cấp trước khi có claim `tv` sống tối đa 7 ngày (`exp`). **7 ngày sau lần deploy đầu tiên có `token_version`** thì đổi `claimsFromToken` (`api/src/middlewares/auth.ts`): thiếu `tv` → `null` (401 `SESSION_EXPIRED`), sửa test tương ứng (token tự ký trong test phải có `tv`). Ghi ngày deploy đầu tiên vào checklist deploy (`docs/features/auth/design.md` 2.12) để tính hạn.

## Bổ sung bởi ADR-0030 (account-tabs, 2026-12-13)
- `token_version` vẫn là chốt an toàn chính. Quy tắc mới: mọi nơi tăng `token_version` (đổi mật khẩu, Quản lý đặt lại mật khẩu nhân viên, ngừng tài khoản, seed) phải thu hồi cả dòng `sessions` của tài khoản trong cùng transaction (`revokeUserSessions`) để danh sách phiên đúng và luồng SSE được đóng. Có test tĩnh `lib/sessions/sessions.static.test.ts` bắt trường hợp quên.
- Hạn gỡ đường "thiếu `tv` = 0" ở mục review L4 được thực hiện sớm: cookie thiếu `tv` hoặc `sid` bị 401 `SESSION_EXPIRED` (mọi người đăng nhập lại một lần sau deploy account-tabs).
