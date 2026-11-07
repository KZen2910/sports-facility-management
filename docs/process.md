# Quy trình làm việc

Dự án làm theo quy trình của một team phần mềm, ở **chế độ gọn tối ưu cho Frontend / Backend**: tài liệu vừa đủ để code đúng và test đúng; thời gian dồn cho code, test, giao diện và để chủ dự án hiểu code. Mỗi vai trò là một agent của Claude Code trong `.claude/agents/`; chủ dự án đóng vai Product Owner.

## Các bước của một chức năng

| # | Vai trò | Agent | Đầu ra | Ai duyệt |
| --- | --- | --- | --- | --- |
| 0 | Project Manager | phiên chính, chạy `/feature` | branch `feature/<slug>`, `progress.md`, task list | |
| 1 | Business Analyst | `ba-analyst` | `requirements.md` bản gọn: user story, quy tắc, sơ đồ luồng Mermaid, câu hỏi mở | (duyệt cùng bước 2) |
| 2 | Tech Lead | `tech-lead` | `design.md`: API, ERD Mermaid, màn hình, task BE/FE; ADR chỉ khi quyết định lớn | ⏸ **Chủ dự án duyệt 1 lần cho cả bước 1 và 2** |
| 3 | UI/UX Designer | `ui-designer` | **Chỉ 5 màn hình chính** trên Figma (mobile + desktop) + `ui-design.md` | ⏸ **Chủ dự án** (khi có) |
| 4 | QA | `qa-tester` (viết test case) | `test-cases.md`: bảng ngắn, mỗi tiêu chí một dòng + vài trường hợp biên | |
| 5 | Backend Developer | `backend-dev` | code `api/`, migration, test API | test tự động |
| 6 | Frontend Developer | `frontend-dev` | code `web/` dựng theo Figma | lint + build |
| 7 | QA | `qa-tester` (chạy test) | kết quả test, test bổ sung, bug | |
| 8 | Tech Lead + Security | `code-reviewer`, `security-reviewer` | nhận xét chất lượng code, báo cáo bảo mật | |
| 9 | Product Owner | chủ dự án | dùng thử theo danh sách nghiệm thu | ⏸ **Chủ dự án** |
| 10 | Project Manager | phiên chính | Pull Request vào `main` | **Chủ dự án** review và merge |

**5 màn hình chính vẽ Figma:** Trang chủ (`/`), Chi tiết cụm sân + lưới giờ trống (`/venues/[slug]`), Đặt sân (`/booking/new`), Kanban công việc (`/admin/tasks`), Tổng quan admin (`/admin`). Màn hình khác frontend dựng thẳng bằng shadcn/ui theo design.md. Muốn vẽ thêm màn hình nào thì nói với Claude.

**Không làm** (việc của BA / DBA chuyên trách, không cần cho portfolio FE/BE): mô hình khái niệm, sơ đồ swimlane, ERD trên draw.io, Google Docs mặc định. Cuối dự án chỉ cần **một hình ERD** cho README.

Hai điểm khác với cách làm "code xong mới test":
- **QA viết test case ngay sau khi duyệt thiết kế** (bước 4). Tiêu chí mơ hồ được phát hiện trước khi viết code, và developer biết trước cần cover những trường hợp nào.
- **Nghiệm thu trước khi mở PR** (bước 9). Chủ dự án tự dùng thử chức năng, giống Product Owner nghiệm thu trong Scrum.

## Definition of Done

Một chức năng chỉ được tính là **xong** khi:

- [ ] requirements.md + design.md đã duyệt; ui-design.md đã duyệt (nếu là màn hình chính)
- [ ] Mọi tiêu chí chấp nhận có test case; test tự động pass
- [ ] `npm run typecheck` và `npm test` (api), `npm run lint` và `npm run build` (web) pass
- [ ] Review code không còn mục "Phải sửa"; review bảo mật không còn mức Nghiêm trọng / Cao
- [ ] Chủ dự án đã nghiệm thu, kể cả trên màn hình điện thoại
- [ ] Chủ dự án đã đọc và giải thích được code trong PR
- [ ] `docs/features/README.md` cập nhật; PR đã merge vào `main`

## Công cụ theo vai trò

| Vai trò | Công cụ | Bản chính nằm ở |
| --- | --- | --- |
| BA | Markdown + Mermaid | `docs/features/<slug>/requirements.md` |
| Tech Lead | Markdown + Mermaid (ERD, sequence) | `docs/features/<slug>/design.md` |
| UI/UX | Figma (5 màn hình chính) | File Figma (link trong `ui-design.md`) |
| QA, Backend, Frontend, Review | Code, test, git, Postman | Repo |
| PM | GitHub (Issues, Projects, Pull Request), `gh` | GitHub |

**Markdown là bản chính** của yêu cầu và thiết kế (agent đọc nhanh, có lịch sử trong Git, GitHub tự vẽ sơ đồ Mermaid). **Figma là bản chính của giao diện** màn hình chính. **Google Docs là tuỳ chọn**: chỉ xuất khi bạn nói "xuất Google Docs" (ví dụ để gửi người khác đọc), hoặc chạy `/sync-docs`.

### Kết nối Google Docs và Figma cho Claude Code

1. Trên claude.ai, vào **Settings → Connectors** (claude.ai/customize/connectors), bật **Google Drive**, **Google Docs** và **Figma**, đăng nhập từng cái.
2. Đăng nhập Claude Code bằng **cùng tài khoản claude.ai** (không dùng API key). Các connector trên tự có trong Claude Code.
3. Mở Claude Code, gõ `/mcp`, kiểm tra Google Drive, Google Docs, Figma đều có trạng thái đã kết nối.
4. Điền link thư mục Google Drive và link file Figma vào `docs/links.md`, commit.
5. (Nên làm) Chia sẻ thư mục Google Drive (Editor) và file Figma (can edit) cho một **tài khoản dự phòng**, để đổi tài khoản được khi tài khoản chính hết phiên.

### Khi công cụ hết lượt hoặc hết phiên

Chi tiết: `docs/tool-errors.md`.

| Tình huống | Quy trình làm gì |
| --- | --- |
| Chưa kết nối / chưa điền link | Bỏ qua phần Google Docs; ui-designer hỏi bạn bổ sung hay bỏ qua. Quy trình chạy tiếp |
| Lỗi tạm thời (mạng, quá tải) | Thử lại 1 lần |
| **Hết lượt** hoặc **hết phiên đăng nhập** | **Dừng**, ghi việc đã xong và còn lại vào `progress.md`, hỏi bạn: đổi tài khoản rồi làm tiếp / chờ hồi lượt / bỏ qua |

Tài liệu Markdown và code không bao giờ mất khi công cụ ngoài bị lỗi. Chạy lại `/feature` với cùng mô tả để **làm tiếp từ chỗ dừng**; chạy `/sync-docs` để đồng bộ lại Google Docs khi công cụ hoạt động trở lại.

## Cách dùng

Trong Claude Code, tại thư mục gốc dự án:

| Lệnh | Dùng khi |
| --- | --- |
| `/buoc`, `/buoc tiep`, `/buoc 3` | Xem bảng trạng thái, làm bước tiếp theo, hoặc làm bước số 3 trong `docs/roadmap.md` (**cách dùng chính**) |
| `/feature đăng ký và đăng nhập` | Làm chức năng ngoài lộ trình, hoặc làm tiếp chức năng đang dở |
| `/bugfix khách huỷ đơn trước 24 giờ vẫn bị báo lỗi` hoặc `/bugfix #12` | Sửa lỗi |
| `/sync-docs` hoặc `/sync-docs auth` | Xuất / đồng bộ tài liệu sang Google Docs khi cần chia sẻ (tuỳ chọn) |

`/feature` **dừng 2–3 lần** để bạn duyệt: sau bước 2 (yêu cầu + thiết kế, một lần), sau bước 3 (Figma, chỉ khi là màn hình chính) và bước 9 (nghiệm thu). Các bước còn lại tự chạy.

**Không cần gõ lệnh.** Nói tự nhiên là đủ: "làm chức năng đặt sân", "trang đăng nhập bị lỗi không hiện thông báo", "mình đã kết nối lại Google rồi". Claude tự chọn skill hoặc agent phù hợp (bảng "Tự chọn skill / agent" trong `CLAUDE.md`), và **hỏi xác nhận một câu** trước khi chạy quy trình lớn. Gõ lệnh trực tiếp thì bỏ qua bước xác nhận.

**Đầu mỗi phiên**, hook `.claude/hooks/session-start.mjs` đọc các `progress.md` và báo chức năng nào đang làm dở, để Claude hỏi bạn có muốn làm tiếp không.

Gọi riêng một vai trò khi cần, ví dụ: "Dùng agent code-reviewer review branch hiện tại".

## Cấu trúc tài liệu

```
docs/
├── plan.md               Kế hoạch tổng (phạm vi, màn hình, database, lộ trình)
├── process.md            File này
├── tool-errors.md        Xử lý lỗi Google Docs / Figma (hết lượt, hết phiên)
├── links.md              Link thư mục Google Drive, file Figma, GitHub Projects
├── templates/            Mẫu cho từng loại tài liệu
├── adr/                  Quyết định kiến trúc (Architecture Decision Records)
└── features/
    └── <slug>/
        ├── progress.md       PM: tiến độ từng bước, trạng thái đồng bộ công cụ
        ├── requirements.md   BA: user story, tiêu chí chấp nhận, sơ đồ luồng
        ├── design.md         Tech Lead: API, ERD, màn hình, task
        ├── ui-design.md      UI/UX: link từng màn hình trên Figma
        └── test-cases.md     QA: test case và kết quả
```

## Trên GitHub

- **Issues**: dùng mẫu "User story" cho chức năng mới, mẫu "Bug" cho lỗi.
- **Projects**: bảng Kanban `Backlog → Đang làm → Review → Xong`, mỗi tuần một sprint (theo lộ trình trong `plan.md`).
- **Pull Request**: mỗi chức năng một PR, dùng mẫu có sẵn. CI phải xanh trước khi merge.

## Quy tắc chung

- Không bỏ qua các bước duyệt. Sửa tài liệu rẻ hơn sửa code rất nhiều.
- Chủ dự án tự đọc code trong PR trước khi merge, vì phải giải thích được khi phỏng vấn.
- Agent làm sai quy tắc nhiều lần → bổ sung quy tắc vào `CLAUDE.md` hoặc file agent tương ứng.
