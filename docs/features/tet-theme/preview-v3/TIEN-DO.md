# Tiến độ bộ hình Tết v3 – phần cảnh vật + trang xem trước

Cập nhật: 19/12/2026.

Mở: bấm đúp `index.html` (chạy bằng `file://`, cần mạng để tải GSAP; không có mạng thì hiệu ứng chuyển cảnh và viết dần tắt, hình vẫn hiện đủ).

## Đã xong

- [x] 1. Hero Sáng 1440×520 và 375×580: mai vàng bám mép trên rủ xuống, đèn lồng treo, cây nêu cong theo viền có chuông gió và ô thoi, cánh mai rơi, bánh chưng, mâm ngũ quả, cây quất, Dê ôm mai. Tương phản chữ #F3F1E7 đo trên trang: 4,65:1
- [x] 2. Hero Tối: đào hồng, đèn lồng phát sáng, trăng, pháo hoa, cây lì xì, nồi bánh chưng (không lá) trên bếp 3 ông đầu rau, lửa 3 lớp, than hồng, hơi nước mây cuộn, quầng lửa, Dê canh bếp. 375: một cành góc trên + trăng + bếp nhỏ
- [x] 3. Lề hai bên 240×720 (dây ô thoi + đèn lồng), ghép với Hero ở khổ 1920
- [x] 4. Câu đối 2 kiểu × 12 câu, 4 font OFL đủ dấu, chọn font trên trang, viết dần từng nét (DrawSVG; dự phòng `pathLength` + `stroke-dashoffset`)
- [x] 5. Cây quất chậu men lam, cây lì xì
- [x] 6. Cành mai / đào góc thẻ cụm sân, ảnh bìa có câu đối theo sân (ảnh sân giả lập)
- [x] 7. Triện tròn "Xuân" + "ĐINH MÙI 2027", triện vuông đầu dê, góc mây cuộn, góc hồi văn, thẻ vé, hộp thoại QR giả
- [x] 8. Đang tải: triện xoay vòng chữ, chữ giữa sáng mờ
- [x] 9. Đặt sân thành công: pháo hoa, lì xì rơi, nút "Mở lì xì", tự mở sau 3 giây, giảm chuyển động thì mở sẵn, thông tin đơn có sẵn cho trình đọc màn hình
- [x] 10. 404 và trạng thái rỗng (ghép nhân vật từ `mascots/`)
- [x] Bảng dung lượng gzip so ngân sách; ảnh chụp cuối trong `shots/`

## Vòng góp ý 2 (đã xong)

- [x] Pháo hoa canvas + requestAnimationFrame (Hero Tối và đặt sân thành công): quả pháo bay từ mép dưới lên có đuôi sáng, chậm dần, nổ tròn, tia rơi và tắt dần. Hero Tối: 3 quả mở màn + 3 quả thưa (4–6 s/quả) rồi dừng hẳn sau khoảng 20 s. Vị trí nổ nằm hai bên khối chữ. Giảm chuyển động: vài chùm tĩnh
- [x] 3 phương án nền Sáng, đổi bằng nút: A kem bình minh 8,69:1 · B hồng đào nhạt → kem 8,59:1 (mặc định) · C đỏ gạch vân mây 5,64:1 (tương phản thấp nhất, đo trên trang)
- [x] Câu đối viết từng nét theo thứ tự viết: mặt nạ là đường tâm nét chữ (`tools/net-tam.js`), mỗi câu 5,1–6,9 s; cả 4 font, cả 2 kiểu
- [x] Lân múa ở Hero Tối 1440, nhún 3 lần rồi dừng; không có ở 375
- [x] Ô thoi to hơn ~15%; Dê chắp tay nhỏ ở góc dưới Hero 375; ô tìm kiếm 375 gọn lại (ngày và giờ cùng hàng); hoa ở 375 không đè chữ
- [x] Chụp lại ảnh cuối bằng `tools/chup-cuoi.js` và `tools/chup-muc.js`

## Còn lại / gợi ý vòng sau

- [ ] Câu đối: chữ dài (Khang, Thịnh, Vượng, Tường) đang nén ngang tới 60% để vừa ô; nếu chủ dự án muốn chữ to hơn thì làm ô thoi to hơn hoặc cuộn rộng hơn
- [ ] Chưa chạy svgo cho file trong `scene/` (đã tự rút gọn path; svgo có thể giảm thêm ~10–15%)
- [ ] Câu đối nặng hơn vì có mặt nạ nét (5–11 KB gzip/câu). Khi lên web nên chỉ tải font đã chọn và chỉ câu đang dùng
