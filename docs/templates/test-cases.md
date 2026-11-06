# Test case: <Tên chức năng>

- **Slug:** `<slug>`
- **Yêu cầu:** [requirements.md](requirements.md)
- **Lần chạy gần nhất:** YYYY-MM-DD, commit `<hash>`

## Danh sách test case

| Mã | Tiêu chí | Bước thực hiện | Kết quả mong đợi | Tự động? (file test) | Kết quả |
| --- | --- | --- | --- | --- | --- |
| TC-01 | AC-01.1 | ... | ... | `api/src/.../x.test.ts` | Chưa chạy / Pass / Fail |
| TC-02 | Biên | ... | ... | Thủ công | Thủ công – chờ nghiệm thu |

## Câu hỏi cho BA
Tiêu chí mơ hồ, mâu thuẫn hoặc không kiểm tra được (viết ở chế độ "viết test case").
- [ ] ...

## Bug

### BUG-01: <tiêu đề>
- **Mức độ:** Cao | Trung bình | Thấp
- **Test case:** TC-02
- **Bước tái hiện:** 1. ... 2. ...
- **Mong đợi:** ...
- **Thực tế:** ...
- **Trạng thái:** Mở | Đã sửa (commit `<hash>`)

## Kết quả lệnh
```
npm run typecheck → ...
npm test → x passed, y failed
```
