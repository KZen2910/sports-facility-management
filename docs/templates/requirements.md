# Yêu cầu: <Tên chức năng>

- **Slug:** `<slug>`
- **Trạng thái:** Nháp | Đã duyệt
- **Liên quan:** mục ... trong `docs/plan.md`
- **Google Doc:** <link, do agent điền sau khi xuất bản>
- **Figma:** <link Page, do ui-designer điền nếu có>

## 1. Mục tiêu
Một đến hai câu: chức năng giải quyết vấn đề gì, cho ai.

## 2. User story và tiêu chí chấp nhận

### US-01: <tên ngắn>
**Là** <Khách hàng | Nhân viên | Quản lý>, **tôi muốn** <hành động> **để** <lợi ích>.

Tiêu chí chấp nhận:
- **AC-01.1** Given <bối cảnh> When <hành động> Then <kết quả>
- **AC-01.2** (trường hợp lỗi) Given ... When ... Then hệ thống báo "<thông báo tiếng Việt>"

### US-02: ...

## 3. Quy tắc nghiệp vụ
| Mã | Quy tắc |
| --- | --- |
| BR-01 | ... (có con số cụ thể) |

## 4. Luồng nghiệp vụ

```mermaid
flowchart TD
    A[Khách chọn sân và giờ] --> B{Đã đăng nhập?}
    B -- Chưa --> C[Chuyển tới đăng nhập]
    B -- Rồi --> D{Khung giờ còn trống?}
    D -- Không --> E[Báo: Khung giờ đã có người đặt]
    D -- Có --> F[Tạo đơn, gửi email xác nhận]
```

## 5. Màn hình liên quan
Đường dẫn và vai trò dùng (lấy từ mục 3 của `docs/plan.md`).

## 6. Ngoài phạm vi
Những gì chức năng này KHÔNG làm.

## 7. Câu hỏi mở
- [ ] Câu hỏi cần chủ dự án quyết định
