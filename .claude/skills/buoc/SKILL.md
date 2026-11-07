---
name: buoc
description: Chạy một bước trong lộ trình xây dựng web (docs/roadmap.md) theo số bước, hoặc bước tiếp theo, hoặc xem bảng trạng thái. Dùng khi người dùng gõ /buoc, /buoc 3, /buoc tiep, hoặc nói "làm bước 3", "làm bước tiếp theo", "đang ở bước nào", "còn những bước nào".
argument-hint: "[số bước | tiep] – bỏ trống để xem bảng trạng thái"
---

# Lộ trình: $ARGUMENTS

Đọc `docs/roadmap.md` (bảng tổng quan + mục "Chi tiết từng bước").

## 1. Xác định trạng thái thật của từng bước
Bảng trên `main` có thể chưa cập nhật. Với mỗi bước, trạng thái thật là:
- **Xong**: bảng ghi `Xong (PR #n)` trên `main`, hoặc PR của branch bước đó đã merge (`gh pr list --state merged --head <branch>`).
- **Đang làm** / **Chờ giao diện**: có branch `feature/<slug>` hoặc `chore/<slug>` (local hoặc trên GitHub) chưa merge, hoặc có `docs/features/<slug>/progress.md`. Đọc progress.md để biết đang ở bước nào của quy trình.
- Còn lại: **Chưa làm**.

Điều kiện "Cần xong trước" được đáp ứng khi bước đó là **Xong** hoặc **Chờ giao diện** (riêng bước 0 phải **Xong** trước khi bắt đầu bước có giao diện mới).

## 2. Theo tham số

**Không có tham số** (hoặc người dùng hỏi đang ở bước nào): in bảng gọn (#, bước, trạng thái thật), rồi một câu gợi ý bước tiếp theo theo mục "tiep" bên dưới. Không làm gì thêm.

**`tiep`** (bước tiếp theo), chọn theo thứ tự ưu tiên:
1. Bước đang **Đang làm** (làm tiếp, số nhỏ nhất trước).
2. Nếu bước 0 đã Xong: bước đang **Chờ giao diện** (làm phần giao diện).
3. Bước **Chưa làm** có số nhỏ nhất mà mọi bước "Cần xong trước" đã đáp ứng.
Nói một câu: "Bước tiếp theo là **bước N – <tên>**", rồi chạy như `/buoc N`.

**Số bước N:**
1. Bước N đã **Xong** → báo người dùng, gợi ý bước tiếp theo, dừng.
2. Có bước "Cần xong trước" chưa đáp ứng → liệt kê, hỏi người dùng làm bước còn thiếu trước (gợi ý số bước) hay vẫn làm N. Chỉ làm N khi người dùng đồng ý.
3. Có thay đổi chưa commit (`git status`) trên branch khác branch của bước N → báo và hỏi người dùng xử lý trước (commit hoặc stash), không tự xoá.
4. Chạy theo **Loại** của bước:
   - **Chức năng** → dùng skill `feature` với nội dung mục **Mô tả** của bước (kèm Màn hình, Figma, Lưu ý), slug đúng theo bảng. Người dùng đã chủ động chọn bước nên **bỏ qua bước xác nhận** của skill `feature` (xem như gõ `/feature`). Các điểm dừng duyệt và nghiệm thu vẫn giữ nguyên.
   - **Thiết lập** / **Hoàn thiện** → làm trực tiếp (không qua BA / Tech Lead): `git checkout main && git pull`, tạo branch `chore/<slug>`, làm theo Mô tả / Checklist, chạy kiểm tra (lint, test, build), dừng cho người dùng xem kết quả (nghiệm thu), rồi mở Pull Request. Mục cần tài khoản hoặc thông tin bí mật của người dùng (Vercel, Railway, Sentry, mật khẩu) → dừng, hướng dẫn người dùng tự làm, không tự tạo tài khoản.
5. **Cập nhật `docs/roadmap.md` trên branch của bước** (để vào `main` cùng Pull Request):
   - Khi mở Pull Request: trạng thái `Xong (PR #n)`.
   - Nếu frontend bị bỏ qua vì chưa có `web/`: trạng thái `Chờ giao diện`, ghi trong PR rằng phần giao diện sẽ làm sau bước 0.
   - Các mục Chi tiết: chỉ sửa khi phạm vi đã thay đổi theo quyết định của người dùng lúc duyệt.

## 3. Kết thúc
Báo: bước vừa làm, link Pull Request, và **bước tiếp theo** để người dùng chỉ cần gõ `/buoc tiep` khi PR đã merge.
