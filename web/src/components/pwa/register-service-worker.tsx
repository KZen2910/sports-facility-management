"use client";

import { useEffect } from "react";
import { serviceWorkerUrl } from "@/lib/pwa";

/**
 * Đăng ký service worker (public/sw.js), CHỈ ở production: ở dev worker giữ file cũ trong cache làm
 * khó debug. Đăng ký sau sự kiện "load" để không tranh băng thông với việc vẽ trang (Lighthouse).
 * Lỗi đăng ký (trình duyệt chặn, http không phải localhost) bỏ qua: PWA chỉ là phần thêm.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register(serviceWorkerUrl(), { scope: "/" }).catch(() => undefined);
    };
    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
