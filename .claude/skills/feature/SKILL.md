---
name: feature
description: Làm một chức năng mới theo quy trình doanh nghiệp - BA (Google Docs), Tech Lead (ERD), UI/UX (Figma), Backend, Frontend, QA, Security review rồi mở Pull Request, có điểm dừng để chủ dự án duyệt. Dùng khi người dùng gõ /feature <mô tả chức năng>.
argument-hint: <mô tả chức năng, ví dụ "đăng ký và đăng nhập">
disable-model-invocation: true
---

# Quy trình làm chức năng: $ARGUMENTS

Bạn là **Project Manager** điều phối quy trình. Mỗi bước giao cho đúng agent trong `.claude/agents/`; bạn chỉ điều phối, tổng hợp và báo cáo, không tự làm thay việc của agent.

Quy trình tổng thể và các tài liệu đầu ra: `docs/process.md`.

## Bước 0 – Chuẩn bị (PM)
1. Đặt `slug` ngắn, chữ thường, gạch nối, từ mô tả (ví dụ "đăng ký và đăng nhập" → `auth`). Nếu `docs/features/<slug>/` đã tồn tại, hỏi người dùng muốn làm tiếp hay đặt slug khác.
2. Kiểm tra `git status` sạch. Cập nhật main (`git checkout main && git pull`) rồi tạo branch `feature/<slug>`.
3. Đọc `docs/links.md` và kiểm tra công cụ có sẵn: Google Drive/Docs (MCP) và Figma (MCP). Báo người dùng ngay từ đầu nếu thiếu link hoặc thiếu công cụ, và bước nào sẽ bị bỏ qua vì thế.
4. Tạo task list với các bước 1–8 bên dưới để người dùng theo dõi.

## Bước 1 – Phân tích nghiệp vụ (agent `ba-analyst`)
Giao: mô tả "$ARGUMENTS", slug, yêu cầu viết `docs/features/<slug>/requirements.md` (có sơ đồ luồng) và xuất bản sang Google Docs.

**DỪNG – Duyệt yêu cầu.** Gửi người dùng **link Google Doc** (nếu có) và tóm tắt: danh sách user story (một dòng mỗi story), quy tắc nghiệp vụ chính, phần không làm, và **các câu hỏi mở**. Người dùng có thể trả lời trong chat hoặc bình luận trên Google Doc. Chỉ đi tiếp khi người dùng đồng ý. Nếu có chỉnh sửa, giao lại cho `ba-analyst` cập nhật file Markdown và Google Doc.

## Bước 2 – Thiết kế kỹ thuật (agent `tech-lead`)
Giao: slug, yêu cầu đọc requirements.md đã duyệt, viết `docs/features/<slug>/design.md` (có ERD và sơ đồ luồng API) và xuất bản sang Google Docs.

**DỪNG – Duyệt thiết kế.** Gửi link Google Doc (nếu có) và tóm tắt: bảng endpoint (method, đường dẫn, quyền), thay đổi database, danh sách màn hình, rủi ro và cách xử lý. Chỉ đi tiếp khi đồng ý.

Sau khi duyệt: commit tài liệu `docs(<slug>): yêu cầu và thiết kế`.

## Bước 3 – Thiết kế giao diện (agent `ui-designer`)
Chỉ chạy nếu design.md có màn hình. Giao: slug, yêu cầu thiết kế các màn hình trên Figma (Page tên `<slug>`) và viết `docs/features/<slug>/ui-design.md`.
Nếu agent báo thiếu link Figma hoặc thiếu MCP Figma: hỏi người dùng muốn bổ sung rồi chạy lại, hay bỏ qua bước này (frontend sẽ làm theo design.md).

**DỪNG – Duyệt giao diện.** Gửi link Page Figma và danh sách màn hình. Người dùng có thể bình luận trực tiếp trên Figma rồi báo lại. Chỉ đi tiếp khi đồng ý; có chỉnh sửa thì giao lại `ui-designer`.

Sau khi duyệt: commit `docs(<slug>): thiết kế giao diện`.

## Bước 4 – Backend (agent `backend-dev`)
Giao: slug, yêu cầu hiện thực toàn bộ task BE trong design.md kèm test. Nếu agent báo design thiếu hoặc sai: dừng, báo người dùng, quay lại Bước 2 cho phần đó.

Bước 3 và Bước 4 không phụ thuộc nhau. Để tiết kiệm thời gian, có thể chạy `backend-dev` trong lúc người dùng duyệt giao diện, nhưng chỉ khi người dùng đồng ý.

## Bước 5 – Frontend (agent `frontend-dev`)
Chỉ chạy nếu design.md có task FE **và** thư mục `web/` đã được khởi tạo (có `web/package.json`). Nếu `web/` chưa khởi tạo: bỏ qua bước này và ghi rõ trong báo cáo cuối. Agent dựng giao diện theo thiết kế Figma trong ui-design.md (nếu có).

## Bước 6 – Kiểm thử (agent `qa-tester`)
Giao: slug. Nếu QA báo bug:
- Bug ở `api/` → giao lại `backend-dev` sửa; bug ở `web/` → giao `frontend-dev`.
- Sau khi sửa, chạy lại `qa-tester`. Tối đa 2 vòng; còn bug thì dừng và báo người dùng.

## Bước 7 – Review bảo mật (agent `security-reviewer`)
Vấn đề mức Nghiêm trọng / Cao → giao developer tương ứng sửa, rồi review lại. Mức Trung bình / Thấp → liệt kê trong mô tả PR để xử lý sau.

## Bước 8 – Mở Pull Request (PM)
1. Tự kiểm tra lần cuối: `cd api && npm run typecheck && npm test` (và `cd web && npm run lint && npm run build` nếu có web). Không pass thì không mở PR.
2. Push branch `feature/<slug>`.
3. Mở PR vào `main` theo mẫu `.github/pull_request_template.md`: tóm tắt chức năng, link tới requirements/design/ui-design/test-cases, link Google Docs và Figma, kết quả test, kết quả review bảo mật, việc còn lại.
4. Báo người dùng: link PR, những gì đã làm, những gì còn lại. Nhắc người dùng **tự đọc code và review PR trước khi merge**.

## Nguyên tắc
- Không bao giờ bỏ qua các điểm DỪNG ở Bước 1, Bước 2 và Bước 3 (khi có Bước 3).
- Thiếu Google Docs hoặc Figma không phải lý do dừng cả quy trình: báo rõ, làm tiếp với file Markdown.
- Không merge PR; người dùng tự merge.
- Mỗi agent làm xong phải có kết quả kiểm chứng (file đã viết, lệnh test đã chạy), không chỉ "đã xong".
