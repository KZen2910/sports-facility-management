# Yêu cầu: <Tên chức năng>

- **Slug:** `<slug>` · **Trạng thái:** Nháp | Đã duyệt · **Màn hình:** `/...` (theo mục 3 của `docs/plan.md`)

## 1. User story và tiêu chí chấp nhận

### US-01: <tên ngắn>
**Là** <Khách hàng | Nhân viên | Quản lý>, **tôi muốn** <hành động> **để** <lợi ích>.

- **AC-01.1** Given <bối cảnh> When <hành động> Then <kết quả>
- **AC-01.2** (lỗi) Given ... When ... Then hệ thống báo "<thông báo tiếng Việt>"

### US-02: ...

## 2. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | ... (có con số cụ thể) |

**Ngoài phạm vi:** những gì chức năng này KHÔNG làm, một dòng.

## 3. Sơ đồ luồng

```mermaid
flowchart TD
    A[Khách chọn sân và giờ] --> B{Đã đăng nhập?}
    B -- Chưa --> C[Chuyển tới đăng nhập]
    B -- Rồi --> D{Khung giờ còn trống?}
    D -- Không --> E[Báo: Khung giờ đã có người đặt]
    D -- Có --> F[Tạo đơn, gửi email xác nhận]
```

## 4. Câu hỏi mở

- [ ] Câu hỏi cần chủ dự án quyết định
