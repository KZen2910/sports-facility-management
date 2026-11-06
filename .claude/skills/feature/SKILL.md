---
name: feature
description: Làm một chức năng mới theo quy trình doanh nghiệp - BA, Tech Lead, Backend, Frontend, QA, Security review rồi mở Pull Request, có điểm dừng để chủ dự án duyệt. Dùng khi người dùng gõ /feature <mô tả chức năng>.
argument-hint: <mô tả chức năng, ví dụ "đăng ký và đăng nhập">
disable-model-invocation: true
---

# Quy trình làm chức năng: $ARGUMENTS

Bạn là **Project Manager** điều phối quy trình. Mỗi bước giao cho đúng agent trong `.claude/agents/`; bạn chỉ điều phối, tổng hợp và báo cáo, không tự làm thay việc của agent.

Quy trình tổng thể và các tài liệu đầu ra: `docs/process.md`.

## Bước 0 – Chuẩn bị (PM)
1. Đặt `slug` ngắn, chữ thường, gạch nối, từ mô tả (ví dụ "đăng ký và đăng nhập" → `auth`). Nếu `docs/features/<slug>/` đã tồn tại, hỏi người dùng muốn làm tiếp hay đặt slug khác.
2. Kiểm tra `git status` sạch. Cập nhật main (`git checkout main && git pull`) rồi tạo branch `feature/<slug>`.
3. Tạo task list với các bước 1–7 bên dưới để người dùng theo dõi.

## Bước 1 – Phân tích nghiệp vụ (agent `ba-analyst`)
Giao: mô tả "$ARGUMENTS", slug, yêu cầu viết `docs/features/<slug>/requirements.md`.

**DỪNG – Duyệt yêu cầu.** Tóm tắt cho người dùng: danh sách user story (một dòng mỗi story), quy tắc nghiệp vụ chính, phần không làm, và **các câu hỏi mở**. Hỏi người dùng duyệt hoặc chỉnh. Chỉ đi tiếp khi người dùng đồng ý. Nếu có chỉnh sửa, giao lại cho `ba-analyst` cập nhật file.

## Bước 2 – Thiết kế kỹ thuật (agent `tech-lead`)
Giao: slug, yêu cầu đọc requirements.md đã duyệt và viết `docs/features/<slug>/design.md`.

**DỪNG – Duyệt thiết kế.** Tóm tắt cho người dùng: bảng endpoint (method, đường dẫn, quyền), thay đổi database, danh sách màn hình, rủi ro và cách xử lý. Hỏi người dùng duyệt. Chỉ đi tiếp khi đồng ý.

Sau khi duyệt: commit tài liệu `docs(<slug>): yêu cầu và thiết kế`.

## Bước 3 – Backend (agent `backend-dev`)
Giao: slug, yêu cầu hiện thực toàn bộ task BE trong design.md kèm test. Nếu agent báo design thiếu hoặc sai: dừng, báo người dùng, quay lại Bước 2 cho phần đó.

## Bước 4 – Frontend (agent `frontend-dev`)
Chỉ chạy nếu design.md có task FE **và** thư mục `web/` đã được khởi tạo (có `web/package.json`). Nếu `web/` chưa khởi tạo: bỏ qua bước này và ghi rõ trong báo cáo cuối.

## Bước 5 – Kiểm thử (agent `qa-tester`)
Giao: slug. Nếu QA báo bug:
- Bug ở `api/` → giao lại `backend-dev` sửa; bug ở `web/` → giao `frontend-dev`.
- Sau khi sửa, chạy lại `qa-tester`. Tối đa 2 vòng; còn bug thì dừng và báo người dùng.

## Bước 6 – Review bảo mật (agent `security-reviewer`)
Vấn đề mức Nghiêm trọng / Cao → giao developer tương ứng sửa, rồi review lại. Mức Trung bình / Thấp → liệt kê trong mô tả PR để xử lý sau.

## Bước 7 – Mở Pull Request (PM)
1. Tự kiểm tra lần cuối: `cd api && npm run typecheck && npm test` (và `cd web && npm run lint && npm run build` nếu có web). Không pass thì không mở PR.
2. Push branch `feature/<slug>`.
3. Mở PR vào `main` theo mẫu `.github/pull_request_template.md`: tóm tắt chức năng, link tới requirements/design/test-cases, kết quả test, kết quả review bảo mật, việc còn lại.
4. Báo người dùng: link PR, những gì đã làm, những gì còn lại. Nhắc người dùng **tự đọc code và review PR trước khi merge**.

## Nguyên tắc
- Không bao giờ bỏ qua hai điểm DỪNG ở Bước 1 và Bước 2.
- Không merge PR; người dùng tự merge.
- Mỗi agent làm xong phải có kết quả kiểm chứng (file đã viết, lệnh test đã chạy), không chỉ "đã xong".
