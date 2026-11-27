# Định hướng giao diện – trau chuốt trước khi deploy

Cập nhật: 2026-11-27. Chủ dự án đã chọn: màu **A – Sân cỏ**, ảnh **a – Unsplash**, làm hết 6 đợt trước khi deploy.

## 1. Chủ đề, người dùng, việc chính

- **Chủ đề:** đặt sân bóng đá mini, pickleball và cầu lông ở Việt Nam, chủ yếu cho buổi tối sau giờ làm.
- **Người dùng chính:** người chơi phong trào, mở web trên điện thoại để tìm một khung giờ trống **tối nay** hoặc tối mai cho nhóm 4–10 người.
- **Việc chính của trang công khai:** tìm được giờ trống và đặt sân trong chưa tới một phút.
- **Việc chính của khu quản trị:** nhìn nhanh sân nào đông, sân nào vắng, và việc nào trễ.

## 2. Bảng màu

| Tên | Hex | Dùng cho |
| --- | --- | --- |
| Mặt sân (turf) | `#0F6B3A` | Màu chính: nút chính, link, ô "Trống", vòng focus, nền khối hero |
| Mặt sân đậm | `#0A4A28` | Trạng thái hover / pressed của màu chính, chữ đậm trên nền xanh nhạt |
| Vạch phấn (chalk) | `#F3F1E7` | **Chỉ** dùng cho nét vạch sân và chữ trên nền xanh. Không dùng làm nền trang |
| Cờ góc (flag) | `#E3A008` | Điểm nhấn rất nhỏ: chấm "đang diễn ra", huy hiệu "Còn ít chỗ", vạch giờ hiện tại. Không đặt chữ trên nền vàng |
| Mực (ink) | `#10231A` | Chữ chính, có pha một chút xanh để hợp với màu sân, không dùng đen thuần |
| Cỏ nhạt (mist) | `#EEF4F0` | Nền phụ: thẻ được chọn, nền ô số liệu, hàng bảng đang hover |

Nguyên tắc:
- Nền trang vẫn là trắng.
- Màu xanh mặt sân chỉ dùng mạnh ở **một chỗ** cho mỗi trang (hero hoặc lưới giờ). Các chỗ khác dùng xanh cho nút và link.
- Màu trạng thái giữ như cũ: đỏ cho lỗi / quá hạn, hổ phách cho "Vắng" (chart-4), xanh lá / đỏ cho tăng / giảm. Màu cột biểu đồ đổi từ xám đậm sang mặt sân đậm `#0A4A28`.
- Mọi cặp chữ / nền phải đạt AA:
  - chữ trắng trên `#0F6B3A` ≈ 6,8:1;
  - `#10231A` trên trắng ≈ 16:1;
  - `#0A4A28` trên `#EEF4F0` ≈ 9:1;
  - `#F3F1E7` trên `#0F6B3A` ≈ 6,1:1.

## 3. Chữ

| Vai trò | Font | Cách dùng |
| --- | --- | --- |
| Tiêu đề lớn | **Barlow Condensed** 600/700 (`next/font/google`, subset `vietnamese`) | `h1`, tên cụm sân, số tiền lớn ở trang Tổng quan, giờ trên thẻ sân. Kiểu chữ hẹp của bảng tỉ số, áo đấu, biển sân. Dùng tiết chế: chỉ tiêu đề và số lớn |
| Chữ thường | **Be Vietnam Pro** (đang dùng) | Đoạn văn, nhãn, form, bảng |
| Số liệu | Be Vietnam Pro + `font-variant-numeric: tabular-nums` | Giờ, giá, bảng, ô số liệu: các chữ số rộng bằng nhau nên cột thẳng hàng |

Thang chữ (mobile → desktop):
- `h1`: 32/36 → 48/52, Barlow Condensed 700, chữ thường không viết hoa, `letter-spacing` -0.01em.
- `h2`: 22 → 28, Barlow Condensed 600.
- Chữ thân: 15/24 (Be Vietnam Pro 400), nhãn 13/18 (500).
- Số tiền lớn ở trang Tổng quan: Barlow Condensed 700 cỡ 40–44.

## 4. Bố cục và điểm nhấn

**Điểm nhấn của cả web: "vạch sân".** Ở mỗi trang, khu vực quan trọng nhất (hero trang chủ, lưới giờ, phần đầu trang chi tiết sân) có một hình sân nhìn từ trên xuống. Hình vẽ bằng nét phấn mảnh trên nền xanh mặt sân, dạng SVG nhẹ dưới 2 KB, không dùng ảnh làm nền. Ở hero trang chủ, ô tìm sân nằm ngay **vòng tròn giữa sân**. Đây là điểm táo bạo duy nhất, mọi phần khác giữ trắng, gọn, nhiều khoảng thở.

Hero trang chủ:

```
┌──────────────────────────────────────────────────────────┐
│  (nền #0F6B3A, nét phấn #F3F1E7 vẽ khung sân, vạch giữa) │
│        Tối nay chơi ở đâu?           ← h1 Barlow          │
│        Còn 37 khung giờ trống từ 18:00 – 22:00            │
│   ┌──────────── ô tìm (trên vòng tròn giữa) ─────────┐    │
│   │ Môn ▾ │ Ngày ▾ │ Giờ ▾ │      [ Tìm sân trống ]  │    │
│   └──────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────┘
  Cụm sân nổi bật (thẻ có ảnh bìa)
```

- Tiêu đề viết theo câu người chơi tự hỏi, không quảng cáo.
- Dòng phụ là số thật lấy từ API nếu có (đợt 3); chưa có thì dùng câu cố định ngắn.
- Thẻ cụm sân: ảnh bìa 16:10 → tên (Barlow) → quận và giờ mở cửa → chip môn → "Từ 120.000 ₫/giờ".
- Trên điện thoại, vạch sân thu thành một dải hẹp phía trên ô tìm. Nét vạch là trang trí nên đặt `aria-hidden`.

## 5. Logo

- **Biểu tượng:** khung sân 24×24 nhìn từ trên xuống: hình chữ nhật bo góc 3, vạch giữa, vòng tròn giữa. Góc trên bên phải là một ô lịch nhỏ có dấu tích (nghĩa: đã giữ được sân). Nét 2px, màu `#0F6B3A`. Trên nền xanh thì nét `#F3F1E7`.
- **Chữ:** "Đặt Sân" viết bằng Barlow Condensed 700, kèm "Thể Thao" Be Vietnam Pro 500 nhỏ hơn.
- Từ logo làm ra: `app/icon.svg`, `apple-icon.png` 180, favicon, ảnh OG 1200×630 (nền xanh mặt sân, vạch phấn, tên cụm sân).

## 6. Chuyển động

- **Chỉ có một khoảnh khắc chuyển động chính:** khi tải trang chủ, nét vạch sân "vẽ" ra trong khoảng 600ms (`stroke-dashoffset`), rồi ô tìm hiện lên.
- Ở khu quản trị: số liệu đếm lên và cột biểu đồ mọc lên một lần khi tải.
- Tất cả tắt khi người dùng bật `prefers-reduced-motion`.
- Không thêm hiệu ứng rải rác khác.

## 7. Chữ trên giao diện

- Viết từ phía người dùng, dùng động từ rõ nghĩa.
- Cùng một hành động giữ cùng một tên trong suốt luồng. Ví dụ nút "Đặt sân" thì toast báo "Đã đặt sân", nút "Huỷ đơn" thì toast báo "Đã huỷ đơn".
- Trạng thái rỗng phải chỉ việc nên làm tiếp. Ví dụ: "Chưa có đơn nào. Tìm sân tối nay".

## 8. Tự rà lại (so với mặc định)

- **Màu kem:** `#F3F1E7` dễ thành mặc định "nền kem". Đã giới hạn chỉ dùng cho nét vạch và chữ trên nền xanh, nền trang vẫn trắng.
- **Hero kiểu "số lớn + chữ nhỏ + gradient":** mẫu này quá quen thuộc. Thay bằng hình sân có ô tìm ở vòng tròn giữa, vì thứ đặc trưng nhất của chủ đề là chính mặt sân.
- **Số thứ tự 01 / 02 / 03:** không dùng, vì nội dung không phải một chuỗi bước. Riêng thanh tiến trình đặt sân (đợt 3) là chuỗi bước thật nên được dùng số.
