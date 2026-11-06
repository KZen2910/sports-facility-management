# Thiết kế: <Tên chức năng>

- **Slug:** `<slug>`
- **Trạng thái:** Nháp | Đã duyệt
- **Yêu cầu:** [requirements.md](requirements.md)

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

## 3. Database
- Model / cột / index thêm hoặc sửa
- Tên migration: `<ten>`

## 4. Frontend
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
