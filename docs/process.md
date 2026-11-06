# Quy trình làm việc

Dự án làm theo quy trình của một team phần mềm. Mỗi vai trò là một agent của Claude Code trong `.claude/agents/`; chủ dự án đóng vai Product Owner, duyệt yêu cầu, thiết kế và Pull Request.

## Các bước của một chức năng

| # | Vai trò | Agent | Đầu ra | Ai duyệt |
| --- | --- | --- | --- | --- |
| 0 | Project Manager | phiên Claude Code chính, chạy `/feature` | branch `feature/<slug>`, task list | |
| 1 | Business Analyst | `ba-analyst` | `docs/features/<slug>/requirements.md` | **Chủ dự án** |
| 2 | Tech Lead | `tech-lead` | `docs/features/<slug>/design.md`, ADR nếu có | **Chủ dự án** |
| 3 | Backend Developer | `backend-dev` | code `api/`, migration, test API | test tự động |
| 4 | Frontend Developer | `frontend-dev` | code `web/` | lint + build |
| 5 | QA | `qa-tester` | `docs/features/<slug>/test-cases.md`, test bổ sung, bug | |
| 6 | Security Reviewer | `security-reviewer` | báo cáo bảo mật | |
| 7 | Project Manager | phiên chính | Pull Request vào `main` | **Chủ dự án** review và merge |

## Cách dùng

Trong Claude Code, tại thư mục gốc dự án:

```
/feature đăng ký và đăng nhập
```

Claude Code sẽ chạy lần lượt các bước, **dừng sau bước 1 và bước 2** để bạn đọc và duyệt, rồi tự làm bước 3–7 và mở Pull Request.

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
├── templates/            Mẫu cho từng loại tài liệu
├── adr/                  Quyết định kiến trúc (Architecture Decision Records)
└── features/
    └── <slug>/
        ├── requirements.md   BA: user story, tiêu chí chấp nhận
        ├── design.md         Tech Lead: API, database, màn hình, task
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
