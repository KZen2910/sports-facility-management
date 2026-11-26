# Deploy bản demo

Trạng thái: **đang soạn** (bước 14). Hướng dẫn chi tiết từng bước sẽ được bổ sung sau khi phần code của bước 14 xong.

## Quyết định đã chốt (2026-11-26)

| Mục | Lựa chọn | Ghi chú |
| --- | --- | --- |
| Web (`web/`) | **Vercel** | Kết nối repo GitHub, Root Directory `web` |
| API (`api/`) và MySQL 8 | **Railway** | MySQL dịch vụ có sẵn của Railway; API deploy từ repo, Root Directory `api` |
| Email thật trên bản demo | **Không bật** | Để trống `SMTP_HOST` → email tự tắt (log 1 dòng "Email đang tắt"). Không cần tài khoản SMTP |
| Theo dõi lỗi | Sentry (gói miễn phí) | 2 project: Node.js cho API, Next.js cho web. Không có DSN thì Sentry tự tắt |

## Nguyên tắc

- Chủ dự án tự tạo tài khoản và tự nhập secret (DSN, `JWT_SECRET`, `INTERNAL_API_KEY`, mật khẩu DB) vào trang cài đặt biến môi trường của Railway / Vercel. Không dán secret vào chat, không commit secret.
- Làm đủ checklist deploy ở `docs/features/auth/design.md` mục 2.12 (gồm `DEMO_READONLY_EMAILS`, chạy lại seed tài khoản demo theo lịch, chạy seed ngay sau khi deploy).
