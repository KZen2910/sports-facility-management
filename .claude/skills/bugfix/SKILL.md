---
name: bugfix
description: Quy trình sửa lỗi - tái hiện bằng test, sửa đúng nguyên nhân, chạy lại test, review, mở Pull Request. Dùng khi người dùng báo chức năng đã có chạy sai, ví dụ "đặt sân bị lỗi 500", "huỷ đơn không được", "trang đăng nhập không hiện thông báo", "sửa issue #12", hoặc gõ /bugfix. Không dùng cho lỗi môi trường trên máy (cài đặt, .env, kết nối MySQL) hay khi đang code dở một chức năng trong /feature.
argument-hint: <mô tả lỗi, hoặc "#12" nếu đã có issue trên GitHub>
---

# Sửa lỗi: $ARGUMENTS

0. **Xác nhận trước khi chạy** (khi được kích hoạt tự động, không phải người dùng gõ `/bugfix`): tóm tắt lỗi đã hiểu trong một câu và hỏi người dùng có muốn sửa theo quy trình (branch riêng, test tái hiện, Pull Request) không. Lỗi do môi trường máy (thiếu `.env`, MySQL chưa chạy, chưa `npm install`) thì hướng dẫn sửa trực tiếp, không chạy quy trình này.
1. **Hiểu lỗi.** Nếu là số issue, đọc issue bằng `gh issue view <số>`. Xác định: bước tái hiện, kết quả mong đợi, kết quả thực tế, chức năng liên quan (`docs/features/<slug>/`).
2. **Tạo branch** `fix/<mo-ta-ngan>` từ `main` mới nhất.
3. **Viết test tái hiện lỗi trước** (agent `qa-tester` nếu cần). Chạy để chắc test FAIL đúng vì lỗi này.
4. **Sửa** (agent `backend-dev` cho `api/`, `frontend-dev` cho `web/`). Sửa đúng nguyên nhân, không vá triệu chứng.
5. **Chạy lại toàn bộ test**: test mới phải PASS, test cũ không được hỏng.
6. **Review**: agent `code-reviewer` cho mọi bản sửa; thêm `security-reviewer` nếu lỗi liên quan dữ liệu, quyền hoặc tiền.
7. **Cập nhật** `docs/features/<slug>/test-cases.md` nếu có (thêm test case cho lỗi này).
8. **Mở PR** `fix: ...`, ghi nguyên nhân gốc và cách sửa; nếu có issue thì ghi `Closes #<số>`.
