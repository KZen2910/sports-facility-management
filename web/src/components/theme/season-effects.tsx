"use client";

import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { seasonArea } from "@/lib/seasonal-theme";
import { applySeason, useSeasonAttrs } from "./season-runtime";
import { reapplyStoredTheme } from "./use-theme";

// Cổng nhỏ (bundle chung) quyết định có nạp chunk tuyết toàn trang hay không (design 4.5, BR-11).
// Tuyết chỉ khi ĐỦ 4 điều kiện: mức SITE_FX + html.dark + khu khách + không giảm chuyển động. Không có
// nút tắt tuyết riêng: nút Sáng / Tối là công tắc dừng (WCAG 2.2.2).

const SeasonSnow = lazy(() => import("./season-snow"));

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void): () => void {
  const media = window.matchMedia(REDUCED_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Người dùng có bật giảm chuyển động không (server: giả định có, để không nạp tuyết lúc SSR). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => true,
  );
}

export function SeasonEffects() {
  const pathname = usePathname();
  const { scope, dark } = useSeasonAttrs();
  const reduced = usePrefersReducedMotion();
  const area = seasonArea(pathname);

  // Gắn lại thuộc tính của <html> khi mount. Lỗi hydration (đồng hồ máy lệch giờ server, extension, qua
  // nửa đêm) khiến React dựng lại cây gốc và xoá thuộc tính do script <head> gắn (data-season*, lớp
  // dark): ở đây khôi phục từ JSON nhúng + xem trước + lựa chọn giao diện đã lưu. Ngoài trường hợp đó
  // kết quả giống script <head> nên không đổi gì.
  useEffect(() => {
    reapplyStoredTheme();
    // Script <head> đã gắn thì giữ nguyên; chỉ gắn lại khi thuộc tính mùa đã bị xoá
    if (!document.documentElement.hasAttribute("data-season")) applySeason();
  }, []);

  // Giữ data-season-area theo trang khi chuyển trang phía client (CSS tuyết đọng dùng thuộc tính này)
  useEffect(() => {
    document.documentElement.setAttribute("data-season-area", area);
  }, [area]);

  const snowing = scope === "site_fx" && dark && area === "public" && !reduced;
  if (!snowing) return null;
  return (
    <Suspense fallback={null}>
      <SeasonSnow />
    </Suspense>
  );
}
