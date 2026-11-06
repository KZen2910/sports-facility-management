# Quy trình làm việc

Dự án làm theo quy trình của một team phần mềm. Mỗi vai trò là một agent của Claude Code trong `.claude/agents/`; chủ dự án đóng vai Product Owner, duyệt yêu cầu, thiết kế và Pull Request.

## Các bước của một chức năng

| # | Vai trò | Agent | Đầu ra | Ai duyệt |
| --- | --- | --- | --- | --- |
| 0 | Project Manager | phiên Claude Code chính, chạy `/feature` | branch `feature/<slug>`, task list | |
| 1 | Business Analyst | `ba-analyst` | `requirements.md` (user story, sơ đồ luồng) + **Google Doc** | **Chủ dự án** |
| 2 | Tech Lead | `tech-lead` | `design.md` (API, **ERD**, sơ đồ luồng API) + **Google Doc**, ADR nếu có | **Chủ dự án** |
| 3 | UI/UX Designer | `ui-designer` | Màn hình trên **Figma** (mobile, desktop, 4 trạng thái) + `ui-design.md` | **Chủ dự án** |
| 4 | Backend Developer | `backend-dev` | code `api/`, migration, test API | test tự động |
| 5 | Frontend Developer | `frontend-dev` | code `web/` dựng theo Figma | lint + build |
| 6 | QA | `qa-tester` | `test-cases.md`, test bổ sung, bug | |
| 7 | Security Reviewer | `security-reviewer` | báo cáo bảo mật | |
| 8 | Project Manager | phiên chính | Pull Request vào `main` | **Chủ dự án** review và merge |

## Công cụ theo vai trò

| Vai trò | Công cụ | Bản chính nằm ở |
| --- | --- | --- |
| BA | Markdown + Mermaid, Google Docs | `docs/features/<slug>/requirements.md` |
| Tech Lead | Markdown + Mermaid (ERD, sequence), Google Docs | `docs/features/<slug>/design.md` |
| UI/UX | Figma | File Figma (link trong `ui-design.md`) |
| Backend, Frontend, QA | Code, test | Repo |
| PM | GitHub (Issues, Projects, Pull Request), `gh` | GitHub |

**Markdown là bản chính** của yêu cầu và thiết kế, vì agent đọc nhanh, có lịch sử trong Git, và GitHub tự vẽ sơ đồ Mermaid. **Google Docs là bản trình bày** để đọc, chia sẻ, bình luận. **Figma là bản chính của giao diện.**

### Kết nối Google Docs và Figma cho Claude Code

1. Trên claude.ai, vào **Settings → Connectors** (claude.ai/customize/connectors), bật **Google Drive**, **Google Docs** và **Figma**, đăng nhập từng cái.
2. Đăng nhập Claude Code bằng **cùng tài khoản claude.ai** (không dùng API key). Các connector trên tự có trong Claude Code.
3. Mở Claude Code, gõ `/mcp`, kiểm tra Google Drive, Google Docs, Figma đều có trạng thái đã kết nối.
4. Điền link thư mục Google Drive và link file Figma vào `docs/links.md`, commit.

Nếu một công cụ chưa kết nối, `/feature` vẫn chạy: bước đó bỏ qua phần Google Docs hoặc Figma và báo lại cho bạn.

## Cách dùng

Trong Claude Code, tại thư mục gốc dự án:

```
/feature đăng ký và đăng nhập
```

Claude Code sẽ chạy lần lượt các bước, **dừng sau bước 1, 2 và 3** để bạn duyệt (đọc Google Doc, xem Figma, trả lời trong chat hoặc bình luận), rồi tự làm bước 4–8 và mở Pull Request.

Sửa lỗi:

```
/bugfix khách huỷ đơn trước 24 giờ vẫn bị báo lỗi
/bugfix #12
```

Gọi riêng một vai trò khi cần, ví dụ: "Dùng agent security-reviewer review branch hiện tại".

## Cấu trúc tài liệu

```
docs/
├── plan.md               Kế hoạch tổng (phạm vi, màn hình, database, lộ trình)
├── process.md            File này
├── links.md              Link thư mục Google Drive, file Figma, GitHub Projects
├── templates/            Mẫu cho từng loại tài liệu
├── adr/                  Quyết định kiến trúc (Architecture Decision Records)
└── features/
    └── <slug>/
        ├── requirements.md   BA: user story, tiêu chí chấp nhận
        ├── design.md         Tech Lead: API, ERD, màn hình, task
        ├── ui-design.md      UI/UX: link từng màn hình trên Figma
        └── test-cases.md     QA: test case và kết quả
```

## Trên GitHub

- **Issues**: dùng mẫu "User story" cho chức năng mới, mẫu "Bug" cho lỗi.
- **Projects**: bảng Kanban `Backlog → Đang làm → Review → Xong`, mỗi tuần một sprint (theo lộ trình trong `plan.md`).
- **Pull Request**: mỗi chức năng một PR, dùng mẫu có sẵn. CI phải xanh trước khi merge.

## Quy tắc chung

- Không bỏ qua bước duyệt yêu cầu và thiết kế. Sửa tài liệu rẻ hơn sửa code rất nhiều.
- Chủ dự án tự đọc code trong PR trước khi merge, vì phải giải thích được khi phỏng vấn.
- Agent làm sai quy tắc nhiều lần → bổ sung quy tắc vào `CLAUDE.md` hoặc file agent tương ứng.
