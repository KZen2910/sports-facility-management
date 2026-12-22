# Tiến độ: Giao diện Tết (Tết Đinh Mùi 2027)

- **Slug:** `tet-theme`
- **Branch:** `feature/tet-theme`
- **Cập nhật lần cuối:** 2026-12-22 (PR1 đã merge #105; PR2 sửa theo review)

PM (lệnh `/feature`) cập nhật file này sau mỗi bước. Khi chạy lại `/feature`, quy trình đọc file này để làm tiếp từ chỗ dừng.

## Các bước

| #   | Bước                                                   | Trạng thái                                | Ghi chú                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | BA – yêu cầu (bản gọn)                                 | Xong                                      | 2026-12-18: chủ dự án chốt chia 3 PR (nền Tết; công khai + vé + dê Đinh Mùi; quét mã + hồ sơ), cách (b) bảng ngày Tết trong code                                                                                                                                                                                                                                                                                                                                                     |
| 2   | Tech Lead – thiết kế + duyệt chung yêu cầu và thiết kế | Đã duyệt                                  | 2026-12-18: chủ dự án duyệt theo đề xuất Q1–Q17, TQ-1..TQ-8. design.md (PR1 BE-1..5 FE-1..9; PR2 FE-10..19; PR3 FE-20..24), ADR-0036, TQ-1..TQ-8                                                                                                                                                                                                                                                                                                                                     |
| 3   | Giao diện PR2                                          | Đã duyệt                                  | 2026-12-19: chủ dự án duyệt bản v3 bằng trang HTML `preview-v3/index.html` (thay Figma v1, v2); nền Hero Sáng phương án B. Yêu cầu, thiết kế, ADR-0037 đã cập nhật theo v3                                                                                                                                                                                                                                                                                                           |
| 4   | QA – viết test case                                    | Xong                                      | PR1 và PR2 (test-cases.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | Backend                                                | Xong cho PR1                              | Commit `ed6e365b`. Test tích hợp API chạy trên CI vì worktree không có `.env.test`; OpenAPI chưa có nhóm seasonal-themes (ghi nhận, không thuộc PR1)                                                                                                                                                                                                                                                                                                                                 |
| 6   | Frontend                                               | PR1 xong (FE-1..FE-9)                     | 2026-12-18: bảng ngày Tết 2027–2036, chủ đề âm lịch trong `seasonal-theme` / `season-init` / `season-runtime` (sửa `ensureCss`), khối `season:tet`, nút gạt mai / đèn lồng, `tet.css` + `tet-assets.test.ts`, thẻ Tết ở `/admin/settings`, E2E `tet-theme.spec.ts` (viết, chạy trên CI). lint, typecheck, vitest 5746 test xanh; build xanh. JS thêm +0,85 KB gzip sau khi sửa theo review (mục tiêu PR1 ≤ 1 KB, trần ≤ 5 KB). Chưa làm: PR2 (FE-10..19, chờ Figma), PR3 (FE-20..24) |
| 7   | QA – chạy test (PR1)                                   | Xong cho PR1                              | 2026-12-18: web lint + typecheck xanh, vitest 5747 pass; api lint + typecheck xanh, test:unit 3011 pass. Test tích hợp API và E2E `tet-theme.spec.ts` chờ CI. Thêm E2E TC-1556, gắn TC-1548, sửa TC-1529, rà E2E. 0 bug. PR2, PR3 chưa chạy                                                                                                                                                                                                                                          |
| 8   | Review code + bảo mật                                  | Xong cho PR1                              | Đã sửa mục Phải sửa (`00b9b536`, `830c0b92`, `5a0c1527`); TC-1521 không phụ thuộc thứ tự test (`f10d5f5c`)                                                                                                                                                                                                                                                                                                                                                                           |
| 9   | Nghiệm thu                                             | Đạt cho PR1                               | 2026-12-22: chủ dự án nghiệm thu PR #105 đạt (gồm TC-1560: bảng ngày Tết theo lịch VN, thuật toán Hồ Ngọc Đức múi giờ 7, có test đối chiếu)                                                                                                                                                                                                                                                                                                                                          |
| 9   | Nghiệm thu                                             | PR1 đạt (2026-12-22); PR2 chờ             | PR1 gồm TC-1560 (bảng ngày Tết theo lịch VN, thuật toán Hồ Ngọc Đức múi giờ 7, có test đối chiếu)                                                                                                                                                                                                                                                                                                                                                                                    |
| 10  | Pull Request                                           | PR1 đã merge (#105, 2026-12-22); PR2 nháp | PR1 [#105](https://github.com/KZen2910/sports-facility-management/pull/105). PR2 [#108](https://github.com/KZen2910/sports-facility-management/pull/108)                                                                                                                                                                                                                                                                                                                             |

## Đồng bộ công cụ

Google Docs chỉ dùng khi chủ dự án yêu cầu; mặc định để `KHÔNG DÙNG`.

| Tài liệu        | Dịch vụ         | Trạng thái | Link                    | Ghi chú                              |
| --------------- | --------------- | ---------- | ----------------------- | ------------------------------------ |
| Giao diện       | HTML trong repo | ĐÃ DUYỆT   | `preview-v3/index.html` | Figma v1, v2 đã thay, không dùng nữa |
| requirements.md | Google Docs     | KHÔNG DÙNG |                         |                                      |
| design.md       | Google Docs     | KHÔNG DÙNG |                         |                                      |

### Lần dừng gần nhất

- **Dịch vụ:** Figma
- **Loại lỗi:** hết lượt (giới hạn số lần gọi MCP của gói Starter)
- **Thông báo lỗi:** `You've reached the Figma MCP tool call limit on the Starter plan. Upgrade your plan for more tool calls`
- **Thời gian:** 2026-12-18
- **Đã xong:** toàn bộ frame PR2 (24 frame + 2 bảng component), link trong ui-design.md; lần sửa cuối (thẻ đơn 375px, vị trí triện hộp thoại) đã ghi vào file nhưng chưa chụp kiểm tra.
- **Còn lại:** chỉ chụp kiểm tra 2 frame `the-don/mobile/*` và `hop-thoai-ma-checkin/*` (chủ dự án mở xem trực tiếp cũng được).

## PR2 đợt A (hình tĩnh) - FE

- Xong: FE-10..FE-17 phần hình tĩnh (script + 38 SVG v1, Hero Sáng/Tối, câu đối, lề, trạng thái rỗng/404/tải, vé + QR, Rái Cá, bao lì xì tĩnh).
- Chưa làm (đợt B): GSAP, pháo hoa canvas, vòng lặp CSS, season-fall, hoạt cảnh viết câu đối và mặt nạ lề, nút/hoạt cảnh "Mở lì xì", `useSeasonCelebration` cho Tết.
- Chưa kiểm: chụp màn hình đủ bộ (mới Hero Sáng 375/1440), E2E và Lighthouse (CI), bản quyền mascot Canva.
- Lưu ý: `account.parity.test.ts` lỗi vì worktree chưa `prisma generate` (không liên quan thay đổi này).

## PR2 đợt B (hiệu ứng) - FE

- Xong: gsap 3.15.1 (ranh giới import bằng ESLint + test), cổng `gsap-gate.ts`, vòng lặp CSS (đèn / dây / lân 3 lần, lửa, than, hơi, quầng, sao, cánh hoa Sáng một đợt, Tối liên tục, `data-paused`), pháo hoa canvas (Hero Tối 3 + 3 quả, thành công 4 quả), viết câu đối từng nét (chờ GSAP tối đa 1,5 s), chuyển cảnh mờ chéo 0,7 s, parallax 18 px (chỉ `/` >= 768px), lì xì động (bao rơi, nút "Mở lì xì", tự mở sau 3 s, một lần mỗi đơn).
- Test: N7 (`tet-li-xi.test.tsx`), N8 (`fireworks.test.ts`), N9 (`tet-fx-css.test.ts`), N10 (`gsap-gate.test.ts`); E2E `tet-theme-public.spec.ts`, `tet-theme-fx.spec.ts` (chưa chạy, chỉ typecheck / lint).
- Chưa làm: lớp `season-fall` toàn trang; chuyển cảnh chi tiết bánh bay vào nồi / lửa bùng (chỉ mờ chéo); E2E đặt sân thật cho lì xì (TC-1580..1584 chỉ có phần khung); chụp CLS / Lighthouse.
- Lệch thiết kế: TC-1625 ghi "1920 giữ cảnh rộng tối đa 1440", PM yêu cầu cảnh chạy hết bề rộng nên cảnh được nhân đôi neo hai mép (home-tet.css).

## PR2 sửa theo duyệt ảnh 2026-12-22 (frontend-dev)

- Hero không còn đường cắt dọc: 600-1023px hai dải (cành trái mờ dần, cây nêu phải đầy đủ), >= 1441px hai nửa cùng một cảnh cắt ở x = 1009 (không lặp). Chụp lại 375, 600, 700, 768, 900, 1024, 1100, 1441, 1536, 1800, 1920, 2000, 2200, 2560 (Sáng và Tối).
- Chuyển cảnh Sáng / Tối theo bản duyệt (bánh vào nồi, lửa bùng back.out, hoa đổi; Tối -> Sáng bánh rơi bounce.out), cảnh mới đè lên cảnh cũ nên không có lúc trống; chữ Hero giữ màu cũ tới nửa chừng.
- `season-fall` Tết: cánh đào rơi ở Tối, 30 / 15 cánh, ở `/` chỉ thêm 8 / 6, không ở `/account/*`, `/admin`, `/staff`.
- Còn lại: E2E vẫn chưa chạy; từ lúc bấm nút gạt tới lúc cảnh mới bắt đầu hiện còn khoảng 0,35-0,45 s (dựng SVG nặng trên luồng chính), chưa tối ưu.

## PR2 bước 7 - QA chạy test (2026-12-22)

- Web: lint, typecheck xanh; vitest 459 file / 5840 test xanh. Thêm test: `gsap-boundary`, `otter-tet`, `swap-scene`, `couplet-timeout`, Hero pill trong `page.test.tsx`; viết lại phần regex của `gsap-gate.test.ts` theo hành vi.
- E2E (CI lần 1): 3 job xanh, `E2E 3/4` đỏ: TC-1632, 1638, 1639, 1640, 1642 (và TC-1559 của PR1). QA sửa lỗi phía test (nhận chunk GSAP theo nội dung, TC-1564, TC-1638) và thêm E2E TC-1580/1584/1595/1644/1645; chờ CI lần 2.
- Bug cho Frontend: B-1..B-5 trong `test-cases.md` (pháo hoa lì xì, CLS `/` 375px, viết câu đối không xong, chuyển cảnh chồng cảnh, animation vô hạn ở Sáng).
- Còn nhiều E2E chưa phủ (danh sách trong `test-cases.md`).
- CI lần 2: TC-1638, 1639, 1595, 1644, 1645 xanh; còn đỏ do code: TC-1632 (cánh mai 8,2 s), 1640, 1642, 1559; test lì xì đã sửa dùng giờ thật, chờ CI lần 3.
  PR2 sửa lỗi, 2026-12-22: web lint xanh; typecheck xanh; vitest 460 file, 5877 test, 5877 pass; build xanh (đổi tạm turbopack.root rồi khôi phục)

## PR2 sửa B-6 chuyển cảnh chậm (2026-12-22, frontend-dev)

- Giữ cả hai cảnh Sáng / Tối trong DOM, mờ chéo WAAPI bắt đầu ngay lúc bấm, vòng lặp CSS và pháo hoa chỉ chạy sau khi chuyển xong, dựng sẵn cảnh còn lại ngay khi rảnh (chia mảnh). Số đo trước / sau trong `test-cases.md` (B-6): 1440 đạt (0,82-0,93 s), 375 + CPU 4x chưa đạt (xem lý do ở B-6).
- Test: `mount.test.ts` (giữ hai cảnh, bấm dồn một cảnh hiện, cảnh ẩn dừng vòng lặp, gỡ dọn), `swap-scene.test.ts`, E2E TC-1642 viết lại (chờ CI).

## PR2 QA bổ sung E2E (2026-12-22, qa-tester)

- Viết E2E cho TC-1569..1574, 1577, 1579, 1581, 1582, 1588..1590, 1592, 1593, 1596, 1648, 1650, 1652(a)(b)(c), 1653, 1655, 1656 (`web/e2e/tet-theme-pr2.spec.ts`, `tet-theme-pr2-fx.spec.ts`, `tet-pr2-support.ts`); TC Hero / chuyển cảnh / câu đối viết chờ B-7, B-13, B-14. Lint + typecheck web xanh, E2E chờ CI #108.
## PR2 sửa B-14 màu Hero kẹt sau khi gạt Sáng / Tối (2026-12-22, frontend-dev)

- `mount.ts`: `stopFx()` chịu lỗi từng hàm dọn; chốt chặn `holdGuard` / `settleGuard` độc lập với `cleanups` để khoá giữ màu và việc chốt cảnh không kẹt. Test: `mount.test.ts` (3 test B-14), E2E TC-1643 (chờ CI). Chi tiết và phần chưa tái hiện được: `test-cases.md` (B-14).

## Quyết định chủ dự án 2026-12-22: tắt Rái Cá 3D mặc định

- `NEXT_PUBLIC_MASCOT_3D` mặc định TẮT (chỉ `true` / `1` / `on` mới bật), không tải chunk Three.js. Xoá hẳn 3D để PR dọn dẹp riêng sau. Kèm: `/themes/*` trả `no-cache` khi không phải production (dev không giữ tet.css cũ 1 năm).

## PR2 sửa B-7 câu đối, B-13 mặt trăng (2026-12-22, frontend-dev)

- B-7: câu đối viết bằng animation CSS `tet-ve-net` như bản duyệt, không chờ GSAP (`mount.ts`, `season-inline.css`); B-13: bỏ lưỡi liềm tối và thu quầng trăng (`hero-toi-*.v2.svg`, `inline-svg.ts` `VERSIONS`). Chi tiết, số đo, ảnh trước / sau: `test-cases.md` (B-7, B-13).


## PR3 Frontend (2026-12-22, frontend-dev, branch `feature/tet-theme-pr3`)

- **Làm:** FE-20 (móc `data-season-frame` / `data-scan-phase` / `data-profile-kind`), FE-21 (khối CSS PR3 cuối `tet.css`, 9 hình mới dựng bằng `preview-v3/tools/chu-dai.py` rồi `scripts/tet-assets.mjs`), FE-22 (câu chúc + vòng mai khi check-in thành công), FE-23 (E2E `tet-theme-private.spec.ts`, chỉ chạy CI), một phần FE-24 (không chạy Lighthouse, không sửa `docs/lighthouse.md`).
- **File chính:** `web/src/features/check-in/components/{scan-page,check-in-success}.tsx`, `web/src/features/account/components/{profile-header,account-tabs}.tsx`, `web/src/components/layout/page-header.tsx` (prop `frame`), `web/src/lib/tet-couplets.ts` (`PROFILE_COVER_PAIR`), `web/public/themes/tet.css`, `web/public/themes/tet/{dai-*,goc-camera-*,vien-mai,bong-mai}.v1.svg`.
- **Test:** unit `tet-pr3.test.ts`, `profile-header.test.tsx`, bổ sung `page-header`, `account-tabs`, `check-in-success`, `scan-page`, `tet-assets` (allowlist); E2E TC-1601..1617 viết, chưa chạy (CI). TC-1620 (thủ công) chờ nghiệm thu.
- **Chênh lệch so với thiết kế:** xem báo cáo PR3 (dê chờ ở góc trên phải trang thay vì cạnh ô nhập mã; góc camera 20 px nằm trong khoảng cách giữa các khối, bao cả nút "Tắt camera"; nhãn "Xuân Đinh Mùi" là nhãn đỏ nhỏ thay vì dải hoa văn cả hàng; `tet.css` gzip ≈ 6,9 KB sát trần 7 KB).

## PR2 tối ưu Hero P-1 + B-17 tải theo ý định (2026-12-22, frontend-dev)

- Hero: nền tĩnh `<img>` + lớp động inline (`tet-assets.mjs` tách `hero-*-dong` / `hero-*-nen-*`; `mount.ts`, `inline-svg.ts`, `home-tet.css`). Đổi Sáng / Tối ở 375 + CPU 4x: 1,09-3,57 s → 0,86-0,97 s; 1440: 0,83-0,87 s → 0,74-0,77 s.
- B-17: chỉ tải cảnh chế độ đang dùng lúc mở trang, cảnh còn lại tải theo ý định gạt; test `mount.test.ts`, `tet-assets.test.ts` (TC-1644). Chi tiết số đo: `test-cases.md` (B-17, P-1).

## PR2 sửa B-16 404 cụm sân, B-18 góc mây thẻ đơn (2026-12-22, frontend-dev)

- B-16: nguyên nhân là HTML vỏ lỗi `__next_error__` của Next cho `notFound()` ném từ page (không có `<script id="sfc-seasons">` để e2e tiêm cấu hình): thêm `e2e/season-inject.ts` + test `season-inject.test.ts`; B-18: `padding-bottom: 26px` cho thẻ đơn không chân vé trong `tet.css` + test `tet-ticket-corner.test.ts`; B-19 (guided-tours:256 / :394) không do PR2, xem `test-cases.md`.
