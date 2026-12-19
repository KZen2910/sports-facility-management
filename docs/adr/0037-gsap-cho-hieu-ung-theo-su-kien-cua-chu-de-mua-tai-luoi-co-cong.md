# ADR-0037: GSAP cho hiệu ứng theo sự kiện của chủ đề mùa, tải lười có cổng

- **Ngày:** 2026-12-19 (đề xuất 2026-12-18)
- **Trạng thái:** Chấp nhận
- **Chức năng:** [tet-theme](../features/tet-theme/design.md) PR2 (mục 4.5, 4.6); liên quan [ADR-0026](0026-trang-tri-theo-mua-gan-bang-data-attribute-va-canh-hero-ghep-manh.md), [ADR-0027](0027-hieu-ung-khung-chung-o-trang-cong-khai-va-ngan-sach-js.md)

## Bối cảnh

Chủ dự án chốt thiết kế lại PR2 của Tết (2026-12-18): câu đối "viết từng nét", chuyển cảnh Hero Sáng ↔ Tối có diễn biến (bánh vào nồi, lửa bùng), parallax nhẹ khi cuộn, bao lì xì rơi, mở nắp và trượt thiệp khi đặt sân thành công. Ngày 2026-12-19 chủ dự án duyệt trang xem trước v3 và chốt dùng **GSAP**, tải lười.

Ràng buộc:

- Trước đây seasonal-themes / noel-nang-cao / tet-theme BR-09, BR-15 ghi "không thêm thư viện hoạt ảnh". requirements.md bản v3 đã sửa BR-09, BR-15 để cho phép GSAP có điều kiện.
- ADR-0027: JS ban đầu trang công khai chỉ tăng trong ngân sách; Lighthouse ≥ 90 cả 4 hạng mục; CLS = 0; nội dung đọc được khi tắt JS.
- `prefers-reduced-motion: reduce` → không chuyển động, không tải script hiệu ứng.
- Gói `gsap@3.15.1` (bản mới nhất ngày 2026-12-18; đã có `4.0.0-beta`): giấy phép "Standard 'no charge' license" (https://gsap.com/standard-license). Từ 2025 (Webflow mua lại) mọi plugin, kể cả DrawSVG, miễn phí và nằm trong gói npm công khai. Đây **không** phải giấy phép mã nguồn mở OSI; điều cấm chính là dùng GSAP trong sản phẩm cạnh tranh với công cụ dựng web trực quan của Webflow. Dự án này không thuộc trường hợp đó.
- Dung lượng đo được (`.min.js`, gzip -9): `gsap` 28,4 KB, `ScrollTrigger` 18,0 KB, `DrawSVGPlugin` 2,2 KB.

## Các phương án

1. **Chỉ CSS + Web Animations API (không thư viện):** 0 KB thêm. Nhược: chuỗi nhiều bước (viết từng nét theo thứ tự, bánh rơi rồi lửa bùng) phải tự điều phối bằng Promise / `animation.finished`; parallax cuộn phải tự viết (hoặc `animation-timeline: view()`, Firefox chưa hỗ trợ đủ – ADR-0027); khó đảo ngược / dọn sạch khi đổi trang.
2. **GSAP tải thẳng trong bundle trang:** viết nhanh. Nhược: +48 KB JS ban đầu ở trang công khai, vi phạm ADR-0027, ảnh hưởng Lighthouse; tải cả cho người giảm chuyển động và ngoài mùa.
3. **GSAP tải lười có cổng:** chỉ `import()` khi Tết `SITE_FX`, khu khách, không giảm chuyển động, tab đang hiện, sau `load` + lúc rảnh; ScrollTrigger là chunk riêng chỉ ở `/` ≥ 768px. Trạng thái mặc định của mọi phần tử là trạng thái cuối (tĩnh), GSAP chỉ "diễn lại" từ đầu. Nhược: thêm một phụ thuộc có giấy phép riêng; hiệu ứng tới trễ khoảng một nhịp rảnh; phải giữ ranh giới import.
4. **Thư viện khác (Motion / anime.js):** giấy phép MIT. Nhược: timeline nhiều bước và cuộn không cùng một hệ như GSAP + ScrollTrigger; trang xem trước đã duyệt viết bằng GSAP nên phải làm lại.

## Quyết định

Chọn **phương án 3**.

- Ghim `gsap` đúng `3.15.1` (`--save-exact`), không dùng bản beta 4.x.
- Chỉ dùng **core (28,4 KB)** và, riêng `/` ≥ 768px, **ScrollTrigger (18,0 KB)**. Không dùng DrawSVG: mỗi đoạn mask đã có `pathLength="1"`, GSAP chạy thẳng `strokeDashoffset`.
- Phạm vi trang: `/`, `/venues`, `/venues/[slug]`, `/booking/new`.
- Chỉ `gsap-core.ts` và `gsap-scroll.ts` trong `web/src/components/theme/tet/` được import `gsap` (ESLint `no-restricted-imports` + test quét mã). Cổng `gsap-gate.ts` không import `gsap`.
- Dùng `gsap.context()` + `revert()` khi đổi trang, rời mùa hoặc bật giảm chuyển động.
- Hiệu ứng **lặp** (lửa, than, hơi nước, đung đưa, cánh hoa) là CSS keyframes, pháo hoa là canvas tự viết; cả hai không dùng GSAP. Nhờ vậy luật giảm chuyển động chung trong `globals.css` tắt được vòng lặp, và pháo hoa không phải chờ GSAP.
- Nội dung không phụ thuộc GSAP: câu đối chờ tối đa 1,5 s rồi hiện đủ chữ; thiệp đặt sân mở sẵn khi GSAP chưa sẵn sàng.
- Ngân sách: JS ban đầu thêm ≤ 1,5 KB; GSAP lười ≤ 50 KB tổng (dự kiến 46,4 KB ở `/`, 28,4 KB ở trang khác); đo bằng `npm run size` (marker trong `scripts/chunk-sizes.mjs`), ghi `docs/lighthouse.md`. Vượt thì cắt theo thứ tự: (1) bỏ ScrollTrigger (parallax bằng `IntersectionObserver` + `gsap.to`), (2) bỏ parallax, (3) bỏ GSAP, quay về phương án 1 cho câu đối (CSS `stroke-dashoffset` trên `pathLength="1"`).

## Hệ quả

- Dễ hơn: chuỗi hiệu ứng nhiều bước, vẽ nét, parallax viết ngắn và dọn sạch được; trạng thái cuối giống bản tĩnh nên lỗi tải chỉ làm mất hoạt ảnh, không mất hình.
- Khó hơn: thêm phụ thuộc không phải MIT (ghi lại tại đây và trong README phần phụ thuộc nếu có); phải giữ ranh giới import và test JS ban đầu không chứa GSAP; E2E hiệu ứng phải chờ cờ `data-tet-fx-done` và chạy cả WebKit / Firefox.
- Chủ đề mùa sau (vd Trung thu) dùng lại được cổng và runtime bằng cách thêm timeline, không thêm thư viện.
