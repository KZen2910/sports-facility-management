# ADR-0002: Phiên đăng nhập bằng JWT trong cookie httpOnly, kiểm tra tài khoản trong DB mỗi request

- **Ngày:** 2026-11-06
- **Trạng thái:** Đã chấp nhận (2026-11-06)

## Bối cảnh
Chức năng `auth` cần giữ phiên đăng nhập 7 ngày cho 3 vai trò (BR-07), không cho JavaScript đọc được phiên (chống đánh cắp qua XSS), và tài khoản bị xoá phải mất phiên ngay (BR-18). Code hiện có đã chốt một phần: `api/src/middlewares/auth.ts` đọc JWT từ cookie `access_token` với payload `{ sub, role }`, `app.ts` bật `cookie-parser` và CORS `credentials: true`. Dự án portfolio nên cách làm phải đơn giản, dễ giải thích khi phỏng vấn.

Ràng buộc khi deploy: frontend chạy trên Vercel (`*.vercel.app`), API trên Railway (`*.up.railway.app`). Hai tên miền này khác "site", nên nếu trình duyệt gọi thẳng API thì cookie là cookie bên thứ ba: phải dùng `SameSite=None; Secure` và vẫn bị Safari (và trình duyệt chặn cookie bên thứ ba) chặn.

## Các phương án
1. **Session lưu trong DB (bảng `sessions`) + cookie chứa session id**: huỷ phiên ngay được (xoá dòng), làm được "đăng xuất mọi thiết bị". Nhược: thêm bảng, thêm migration, cần dọn phiên hết hạn; vượt phạm vi bản 1 (các tính năng quản lý phiên đều nằm ngoài phạm vi, mục 6 requirements).
2. **JWT trong `localStorage` + header `Authorization`**: dễ gọi API khác domain. Nhược: JavaScript đọc được token, một lỗi XSS là mất phiên; trái với BR-07 (httpOnly).
3. **JWT ký HS256 trong cookie httpOnly (không có bảng phiên), `requireAuth` tra dòng `users` theo `sub` ở mỗi request**: không cần bảng mới, khớp code hiện có; tài khoản bị xoá thì lần request tiếp theo bị 401 (BR-18); vai trò lấy từ DB nên đổi vai trò có hiệu lực ngay (giảm luôn R-01). Nhược: thêm 1 truy vấn theo khoá chính mỗi request cần đăng nhập; đăng xuất chỉ xoá cookie trên trình duyệt đó (token đã bị sao chép vẫn dùng được tới khi hết hạn, nhưng token không đọc được bằng JS).

Về đường đi của cookie:
- **a. Trình duyệt gọi thẳng API khác domain**: cookie `SameSite=None; Secure`, bị chặn trên Safari / chế độ chặn cookie bên thứ ba.
- **b. Next.js `rewrites` chuyển `/api/:path*` của web sang API**: trình duyệt chỉ thấy một domain, cookie là cookie bên thứ nhất, `SameSite=Lax` hoạt động ở mọi trình duyệt; server component và `middleware.ts` của Next đọc được cookie.

## Quyết định
Chọn **phương án 3** và **đường đi b**.

- Token: JWT HS256, payload `{ sub: String(user.id), role }`, `expiresIn: "7d"`, ký bằng `JWT_SECRET` (đã có, ≥ 32 ký tự). Khi verify chỉ nhận `algorithms: ["HS256"]`.
- Cookie `access_token`: `httpOnly: true`, `sameSite: "lax"`, `secure: NODE_ENV === "production"`, `path: "/"`, `maxAge: 7 ngày`. Đăng xuất gọi `clearCookie` với cùng tuỳ chọn.
- `requireAuth` verify token rồi `findUnique` user theo id (chỉ lấy `id`, `role`); không thấy user → 401 `SESSION_EXPIRED` và xoá cookie. `req.user.role` lấy từ DB, không từ token.
- Frontend luôn gọi API bằng đường dẫn tương đối `/api/...` qua `rewrites` (dev và production).

## Hệ quả
- Không cần migration; bảng `users` giữ nguyên.
- `requireAuth` thành hàm async và chạm DB: test của mọi route cần đăng nhập phải có DB (test bookings vốn đã cần).
- Rate limit theo IP phải đặt `trust proxy` đúng số lớp proxy (Railway, cộng Vercel khi đi qua `rewrites`), nếu không mọi người dùng chung một IP. Ghi trong `design.md` mục Rủi ro.
- Bản 2 nếu cần "đăng xuất mọi thiết bị" hoặc thu hồi token: thêm cột `token_version` vào `users` và đưa vào payload; không phải đổi kiến trúc.
- Nếu sau này bỏ `rewrites` và gọi thẳng API khác domain: đổi `sameSite` thành `"none"` (bắt buộc `secure`) và chấp nhận Safari chặn.

## Bổ sung bởi ADR-0030 (account-tabs, 2026-12-13)
- Cookie nay mang thêm claim `sid` trỏ tới một dòng bảng `sessions`; `requireAuth` tra phiên và tài khoản bằng MỘT câu `sessions JOIN users` (vẫn kiểm DB mỗi request, vẫn đọc vai trò từ DB). Cookie thiếu `sid` hoặc `tv` → 401 `SESSION_EXPIRED`.
- Đăng xuất nay thu hồi phiên ở máy chủ (cookie chép trước đó bị 401 ngay), thay cho hành vi cũ "token chép trước vẫn dùng được tới hết hạn" ở mục Hệ quả. Chi tiết: [ADR-0030](0030-bang-phien-dang-nhap-sessions-va-claim-sid.md).
