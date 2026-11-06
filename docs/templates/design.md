# Thiết kế: <Tên chức năng>

- **Slug:** `<slug>`
- **Trạng thái:** Nháp | Đã duyệt
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** <link, do agent điền sau khi xuất bản>
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước UI/UX)

## 1. Tóm tắt giải pháp
Hai đến ba câu.

## 2. API

| Method | Đường dẫn | Quyền | Mô tả | User story |
| --- | --- | --- | --- | --- |
| POST | `/api/...` | CUSTOMER | ... | US-01 |

### `POST /api/...`
- **Body (Zod):** trường, kiểu, ràng buộc
- **201:** `{ data: { ... } }`
- **Lỗi:**

| HTTP | `error.code` | Khi nào | Thông báo hiển thị |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Dữ liệu sai | (theo từng trường) |
| 409 | `...` | ... | "..." |

### Luồng xử lý (thao tác phức tạp)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as MySQL
    C->>A: POST /api/bookings
    A->>D: BEGIN; SELECT ... FROM courts WHERE id = ? FOR UPDATE
    A->>D: Tìm đơn trùng giờ
    alt Có đơn trùng
        A-->>C: 409 BOOKING_CONFLICT
    else Không trùng
        A->>D: INSERT booking; COMMIT
        A-->>C: 201 { data }
    end
```

## 3. Database
- Model / cột / index thêm hoặc sửa
- Tên migration: `<ten>`

```mermaid
erDiagram
    users ||--o{ bookings : "đặt"
    courts ||--o{ bookings : "được đặt"
    bookings {
        int id PK
        int user_id FK
        int court_id FK
        datetime start_at
        datetime end_at
        decimal total_price
        enum status
    }
```

## 4. Frontend
Danh sách này là đầu vào cho agent ui-designer vẽ trên Figma.

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) |
| --- | --- | --- | --- | --- |

## 5. Rủi ro và cách xử lý
| Rủi ro | Cách xử lý |
| --- | --- |

## 6. Danh sách task
### Backend
- [ ] BE-1 ...
### Frontend
- [ ] FE-1 ...

## 7. Quyết định kiến trúc
Liên kết tới `docs/adr/NNNN-...md` nếu có.
