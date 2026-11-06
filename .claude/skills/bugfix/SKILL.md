---
name: bugfix
description: Sửa một lỗi theo quy trình - tái hiện bằng test, sửa, chạy lại test, review bảo mật, mở Pull Request. Dùng khi người dùng gõ /bugfix <mô tả lỗi hoặc số issue>.
argument-hint: <mô tả lỗi, hoặc "#12" nếu đã có issue trên GitHub>
disable-model-invocation: true
---

# Sửa lỗi: $ARGUMENTS

1. **Hiểu lỗi.** Nếu là số issue, đọc issue bằng `gh issue view <số>`. Xác định: bước tái hiện, kết quả mong đợi, kết quả thực tế, chức năng liên quan (`docs/features/<slug>/`).
2. **Tạo branch** `fix/<mo-ta-ngan>` từ `main` mới nhất.
3. **Viết test tái hiện lỗi trước** (agent `qa-tester` nếu cần). Chạy để chắc test FAIL đúng vì lỗi này.
4. **Sửa** (agent `backend-dev` cho `api/`, `frontend-dev` cho `web/`). Sửa đúng nguyên nhân, không vá triệu chứng.
5. **Chạy lại toàn bộ test**: test mới phải PASS, test cũ không được hỏng.
6. **Review**: agent `code-reviewer` cho mọi bản sửa; thêm `security-reviewer` nếu lỗi liên quan dữ liệu, quyền hoặc tiền.
7. **Cập nhật** `docs/features/<slug>/test-cases.md` nếu có (thêm test case cho lỗi này).
8. **Mở PR** `fix: ...`, ghi nguyên nhân gốc và cách sửa; nếu có issue thì ghi `Closes #<số>`.
