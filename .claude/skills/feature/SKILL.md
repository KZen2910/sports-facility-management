---
name: feature
description: Quy trình gọn để làm một chức năng mới hoặc làm tiếp chức năng đang dở (yêu cầu + thiết kế duyệt một lần, Figma cho màn hình chính, QA, Backend, Frontend, review, nghiệm thu, Pull Request). Dùng khi người dùng muốn xây, thêm, làm hoặc tiếp tục một chức năng / tính năng / màn hình / API của dự án, ví dụ "làm chức năng đặt sân", "thêm trang quản lý bảng giá", "tiếp tục chức năng auth", hoặc gõ /feature. Không dùng cho câu hỏi giải thích, sửa lỗi, hay chỉnh sửa nhỏ.
argument-hint: <mô tả chức năng, ví dụ "đăng ký và đăng nhập">
---

# Quy trình làm chức năng: $ARGUMENTS

Bạn là **Project Manager** điều phối quy trình. Mỗi bước giao cho đúng agent trong `.claude/agents/`; bạn chỉ điều phối, tổng hợp và báo cáo, không tự làm thay việc của agent.

Quy trình chạy ở **chế độ gọn, tối ưu cho Frontend / Backend**: tài liệu ngắn, duyệt yêu cầu + thiết kế **một lần**, Figma chỉ cho 5 màn hình chính, Google Docs chỉ khi người dùng yêu cầu. Thời gian tiết kiệm dành cho code, test và để người dùng hiểu code.

Tài liệu tham chiếu: `docs/process.md` (quy trình), `docs/tool-errors.md` (xử lý lỗi Figma / Google Docs), `docs/links.md` (link công cụ).

**Sau mỗi bước**, cập nhật `docs/features/<slug>/progress.md` (mẫu `docs/templates/progress.md`): trạng thái bước, thời gian, ghi chú. Đây là thứ giúp làm tiếp được khi phiên bị dừng.

## Bước 0 – Chuẩn bị (PM)
0. **Xác nhận trước khi chạy** (bắt buộc khi skill được kích hoạt tự động, tức người dùng không gõ `/feature`): trả lời một câu ngắn, ví dụ *"Mình sẽ làm chức năng **<tên>**: yêu cầu + thiết kế (bạn duyệt 1 lần) → code → test → review → bạn nghiệm thu → PR. Bắt đầu nhé?"* và **chờ người dùng đồng ý**. Nếu người dùng chỉ muốn sửa nhỏ hoặc chỉ hỏi, không chạy quy trình. Khi người dùng gõ thẳng `/feature`, bỏ qua bước xác nhận này.
1. Đặt `slug` ngắn, chữ thường, gạch nối, từ mô tả (ví dụ "đăng ký và đăng nhập" → `auth`).
2. **Làm tiếp hay làm mới:**
   - Nếu đã có `docs/features/<slug>/progress.md`: đọc nó, báo người dùng bước nào đã xong, bước nào đang dở, có lần dừng nào vì công cụ không. Hỏi người dùng làm tiếp từ bước đang dở hay không. Làm tiếp: checkout branch `feature/<slug>`, `git pull`, rồi nhảy tới bước đó.
   - Nếu chưa có: kiểm tra `git status` sạch, `git checkout main && git pull`, tạo branch `feature/<slug>`, tạo progress.md từ mẫu.
3. Nếu người dùng muốn bản Google Docs (nói rõ trong yêu cầu, hoặc progress.md đã có link Google Doc từ trước), ghi nhớ để giao kèm cho BA và Tech Lead. Mặc định **không** dùng Google Docs.
4. Tạo task list với các bước 1–10 bên dưới để người dùng theo dõi.

## Bước 1 – Yêu cầu (agent `ba-analyst`)
Giao: mô tả "$ARGUMENTS", slug, yêu cầu viết `docs/features/<slug>/requirements.md` bản gọn (4 mục). Không dừng ở đây; chuyển ngay sang Bước 2.

## Bước 2 – Thiết kế kỹ thuật (agent `tech-lead`)
Giao: slug, yêu cầu đọc requirements.md, viết `docs/features/<slug>/design.md` (API, ERD Mermaid, task BE/FE, đánh dấu màn hình chính cần Figma).

**DỪNG – Duyệt yêu cầu + thiết kế (một lần).** Gửi người dùng một bản tóm tắt gọn:
- User story (một dòng mỗi story) và quy tắc nghiệp vụ chính
- **Câu hỏi mở** của BA và Tech Lead (cần người dùng trả lời)
- Bảng endpoint (method, đường dẫn, quyền), thay đổi database
- Danh sách màn hình, màn hình nào sẽ vẽ Figma

Chỉ đi tiếp khi người dùng đồng ý. Có chỉnh sửa: phần yêu cầu giao `ba-analyst`, phần thiết kế giao `tech-lead`, rồi tóm tắt lại thay đổi.

Sau khi duyệt: commit `docs(<slug>): yêu cầu và thiết kế`.

## Bước 3 – Figma cho màn hình chính (agent `ui-designer`)
**Chỉ chạy khi** design.md có màn hình thuộc **5 màn hình chính** (Trang chủ, Chi tiết cụm sân, Đặt sân, Kanban, Tổng quan admin) **hoặc** người dùng yêu cầu vẽ Figma. Ngược lại bỏ qua, ghi `BỎ QUA – không có màn hình chính` vào progress.md.
- Thiếu link Figma hoặc thiếu MCP Figma: hỏi người dùng bổ sung rồi chạy lại, hay bỏ qua (frontend làm theo design.md).

**DỪNG – Duyệt giao diện.** Gửi link Page Figma. Chỉ đi tiếp khi đồng ý; có chỉnh sửa thì giao lại `ui-designer`. Sau khi duyệt: commit `docs(<slug>): thiết kế giao diện`.

## Bước 4 – QA viết test case (agent `qa-tester`, chế độ "viết test case")
Giao: slug, chế độ **viết test case**. Không cần dừng duyệt, nhưng:
- Nếu QA có "Câu hỏi cho BA": gửi người dùng, cập nhật requirements.md (qua `ba-analyst`) trước khi code.
- Commit `test(<slug>): test case`.

## Bước 5 – Backend (agent `backend-dev`)
Giao: slug, yêu cầu hiện thực task BE trong design.md kèm test, dùng test-cases.md làm danh sách cần cover. Nếu agent báo design thiếu hoặc sai: dừng, báo người dùng, quay lại Bước 2 cho phần đó.

Bước 3 và Bước 5 không phụ thuộc nhau: có thể chạy `backend-dev` trong lúc người dùng duyệt giao diện, chỉ khi người dùng đồng ý.

## Bước 6 – Frontend (agent `frontend-dev`)
Chỉ chạy nếu design.md có task FE **và** đã có `web/package.json`. Nếu `web/` chưa khởi tạo: bỏ qua, ghi rõ trong progress.md và báo cáo cuối. Agent dựng giao diện theo Figma trong ui-design.md (nếu có).

## Bước 7 – QA chạy test (agent `qa-tester`, chế độ "chạy test")
Giao: slug, chế độ **chạy test**. Nếu QA báo bug:
- Bug ở `api/` → `backend-dev` sửa; bug ở `web/` → `frontend-dev` sửa; rồi chạy lại `qa-tester`.
- Tối đa 2 vòng; còn bug thì dừng và báo người dùng.

## Bước 8 – Review code và bảo mật (agent `code-reviewer` và `security-reviewer`)
Chạy cả hai (có thể song song, cả hai chỉ đọc).
- `code-reviewer`: mục **Phải sửa** → developer tương ứng sửa, chạy lại test, review lại. **Nên sửa / Gợi ý** → liệt kê trong mô tả PR.
- `security-reviewer`: mức **Nghiêm trọng / Cao** → developer sửa, review lại. **Trung bình / Thấp** → liệt kê trong mô tả PR.

## Bước 9 – Nghiệm thu (chủ dự án)
1. Chạy lại `cd api && npm run typecheck && npm test` (và `cd web && npm run lint && npm run build` nếu có web). Không pass thì quay lại sửa.
2. Hướng dẫn người dùng chạy thử: lệnh chạy API và web, đường dẫn cần mở, tài khoản thử (từ seed nếu có).
3. Gửi **danh sách kiểm tra nghiệm thu**: mỗi tiêu chí chấp nhận một dòng, cộng các test case "Thủ công" trong test-cases.md, cộng kiểm tra trên màn hình điện thoại (DevTools, 375px) nếu có giao diện.

**DỪNG – Nghiệm thu.** Chỉ đi tiếp khi người dùng xác nhận đạt. Người dùng báo lỗi → ghi vào test-cases.md, giao developer sửa, quay lại Bước 7.

## Bước 10 – Mở Pull Request (PM)
1. Push branch `feature/<slug>`.
2. Mở PR vào `main` theo mẫu `.github/pull_request_template.md`: tóm tắt, link requirements / design / ui-design / test-cases, link Figma (và Google Docs nếu có), kết quả test, kết quả review code và bảo mật, việc còn lại.
3. Cập nhật `docs/features/README.md` (bảng chức năng), progress.md (bước 10 + link PR), và **trạng thái của bước tương ứng trong `docs/roadmap.md`** (khớp theo slug): `Xong (PR #n)`, hoặc `Chờ giao diện` nếu frontend bị bỏ qua vì chưa có `web/`. Commit vào branch rồi push để thay đổi vào `main` cùng PR.
4. Báo người dùng: link PR, việc đã làm, việc còn lại, và **bước tiếp theo trong lộ trình** (gợi ý gõ `/buoc tiep` sau khi merge). Nhắc **tự đọc code trong PR trước khi merge**.

## Khi một agent trả về "DỪNG – <dịch vụ> – <hết lượt | hết phiên>"
Theo `docs/tool-errors.md` mục 3:
1. Đảm bảo progress.md đã ghi lần dừng (việc đã xong, việc còn lại). Commit những gì đã có.
2. Báo người dùng: dịch vụ nào, lỗi gì (nguyên văn), đã xong gì, còn gì.
3. Hỏi người dùng chọn: **(1) đổi tài khoản / kết nối lại rồi làm tiếp** (gửi kèm hướng dẫn mục 4 của tool-errors.md, nhắc tài khoản mới phải có quyền sửa thư mục Drive / file Figma), **(2) chờ hồi lượt** (kết thúc phiên; lần sau chạy lại `/feature` cùng mô tả để làm tiếp), **(3) bỏ qua, làm tiếp bằng Markdown**.
4. Chọn (1): khi người dùng báo đã đổi xong, gọi thử một thao tác đọc với dịch vụ đó; được thì giao lại đúng agent với yêu cầu "làm tiếp phần còn lại theo progress.md".

## Nguyên tắc
- Không bao giờ bỏ qua các điểm DỪNG ở Bước 2 (duyệt yêu cầu + thiết kế), Bước 3 (khi có) và Bước 9 (nghiệm thu).
- **Làm tiếp chức năng tạo theo quy trình cũ** (progress.md có trạng thái riêng cho bước 1, hoặc tài liệu đủ 7 mục): không viết lại tài liệu; dùng tài liệu hiện có, gộp duyệt nếu bước 1 và 2 chưa được duyệt.
- Chưa kết nối công cụ thì bỏ qua phần đó và báo; **hết lượt hoặc hết phiên thì dừng và hỏi**, không tự bỏ qua.
- Không tìm cách lách giới hạn của dịch vụ; không tự đổi tài khoản.
- Không merge PR; người dùng tự merge.
- Mỗi agent làm xong phải có kết quả kiểm chứng (file đã viết, lệnh test đã chạy), không chỉ "đã xong".
