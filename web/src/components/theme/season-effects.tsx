"use client";

import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { fxPath } from "@/lib/tet-fx-path";
import { isAccountPath, SEASON_CATALOG_WEB, seasonArea } from "@/lib/seasonal-theme";
import { applySeason, listenSavedConfig, useSeasonAttrs } from "./season-runtime";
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
  const { season, scope, dark } = useSeasonAttrs();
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

  // Quản lý lưu chủ đề ở tab khác của cùng trình duyệt: áp ngay, không cần tải lại (ADR-0039)
  useEffect(() => listenSavedConfig(), []);

  // Giữ data-season-area theo trang khi chuyển trang phía client (CSS tuyết đọng dùng thuộc tính này)
  useEffect(() => {
    document.documentElement.setAttribute("data-season-area", area);
  }, [area]);

  // Tải trước ảnh của biến thể Sáng / Tối còn lại của cảnh Hero (noel-nang-cao TQ-5): chỉ mức Cả trang
  // + hiệu ứng, chỉ ở trang chủ, sau sự kiện load + lúc rảnh để không đụng LCP. CSS (noel.css) khai báo
  // luôn ảnh biến thể kia khi có data-season-warm, nên chuyển cảnh 0,6 giây có sẵn hình. Mức Cả trang:
  // không tải trước, ảnh tải khi bấm.
  useEffect(() => {
    if (scope !== "site_fx" || pathname !== "/") return;
    const root = document.documentElement;
    let cancelled = false;
    let cancelIdle: (() => void) | undefined;
    const mark = () => {
      if (cancelled) return;
      const set = () => root.setAttribute("data-season-warm", "");
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(set, { timeout: 2000 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = setTimeout(set, 1);
        cancelIdle = () => clearTimeout(id);
      }
    };
    if (document.readyState === "complete") mark();
    else window.addEventListener("load", mark, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", mark);
      cancelIdle?.();
      root.removeAttribute("data-season-warm");
    };
  }, [scope, pathname]);

  // Hydrate xong: bỏ gác thuộc tính <html> của script <head> (season-init.ts) để việc gỡ chủ đề về sau không bị đặt lại
  useEffect(() => {
    window.__sfcSeasonGuard?.();
  }, []);

  // Rời đường dẫn có hình động: gỡ mốc data-tet-fx (gsap-gate)
  useEffect(() => {
    if (!fxPath(pathname)) document.documentElement.removeAttribute("data-tet-fx");
  }, [pathname]);

  // Tết (tet-theme TQ-2): hình nhỏ trên thẻ / ảnh bìa chỉ hiện sau `load` + lúc rảnh (`data-season-late`, mờ dần
  // 200 ms trong tet.css) để ảnh bìa chắc chắn là LCP và không tranh băng thông. Chỉ gắn khi Tết từ mức SITE.
  useEffect(() => {
    if (season !== "tet" || (scope !== "site" && scope !== "site_fx")) return;
    const root = document.documentElement;
    let cancelled = false;
    let cancelIdle: (() => void) | undefined;
    const mark = () => {
      if (cancelled) return;
      const set = () => root.setAttribute("data-season-late", "");
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(set, { timeout: 2000 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = setTimeout(set, 200);
        cancelIdle = () => clearTimeout(id);
      }
    };
    if (document.readyState === "complete") mark();
    else window.addEventListener("load", mark, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", mark);
      cancelIdle?.();
      root.removeAttribute("data-season-late");
    };
  }, [season, scope]);

  // Hiệu ứng rơi theo danh mục: Noel tuyết; Tết cánh đào (chỉ Tối, không ở /account/*; Sáng chỉ có đợt cánh mai
  // một lần trong cảnh Hero)
  const fall = SEASON_CATALOG_WEB.find((entry) => entry.id === season)?.fall;
  const falling =
    (fall?.kind === "snow" || fall?.kind === "petal") &&
    scope === "site_fx" &&
    dark &&
    area === "public" &&
    !reduced &&
    !(fall.kind === "petal" && isAccountPath(pathname));
  if (!falling || !fall) return null;
  return (
    <Suspense fallback={null}>
      <SeasonSnow kind={fall.kind} home={pathname === "/"} />
    </Suspense>
  );
}
