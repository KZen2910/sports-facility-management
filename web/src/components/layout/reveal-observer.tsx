"use client";

import "./reveal.css";
import { useEffect } from "react";
import { shouldDefer, staggerDelay } from "@/lib/reveal";

const SELECTOR = "[data-reveal]:not([data-reveal-state])";

const stateOf = (el: Element) => el.getAttribute("data-reveal-state");

/**
 * Hiện dần các khối `data-reveal` khi cuộn tới (ui-shell US-06). Nguyên tắc: HTML server luôn hiện đủ;
 * chỉ sau khi hydrate, JS mới ẩn (pending) những khối ĐANG Ở DƯỚI màn hình, nên người dùng không thấy
 * khoảnh khắc ẩn. Không có IntersectionObserver hoặc đang giảm chuyển động thì không làm gì cả.
 * Khối nhận focus bàn phím hiện ngay. Quét lại khi danh sách đổi (bộ lọc / trang của /venues).
 */
export function RevealObserver() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const io = new IntersectionObserver(
      (entries) => {
        const entering = entries
          .filter((entry) => entry.isIntersecting && stateOf(entry.target) === "pending")
          .map((entry) => entry.target)
          .filter((el): el is HTMLElement => el instanceof HTMLElement)
          .sort((a, b) =>
            a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
          );
        entering.forEach((el, index) => {
          el.style.setProperty("--reveal-delay", `${staggerDelay(index)}ms`);
          el.setAttribute("data-reveal-state", "shown");
          io.unobserve(el); // chỉ một lần
        });
      },
      { threshold: 0.15 },
    );

    const scan = () => {
      document.querySelectorAll(SELECTOR).forEach((el) => {
        if (shouldDefer(el.getBoundingClientRect(), window.innerHeight)) {
          el.setAttribute("data-reveal-state", "pending");
          io.observe(el);
        } else {
          el.setAttribute("data-reveal-state", "done"); // đang thấy: để yên, không nháy
        }
      });
    };

    const onTransitionEnd = (event: Event) => {
      const el = event.target;
      if (el instanceof Element && stateOf(el) === "shown")
        el.setAttribute("data-reveal-state", "done");
    };

    // Bàn phím tới khối chưa hiện: hiện ngay để thấy được vòng focus
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const block = target.closest("[data-reveal]");
      if (block && stateOf(block) === "pending") {
        io.unobserve(block);
        block.setAttribute("data-reveal-state", "done");
      }
    };

    scan();
    const root = document.querySelector("main") ?? document.body;
    const mutations = new MutationObserver(scan);
    mutations.observe(root, { childList: true, subtree: true });
    document.addEventListener("transitionend", onTransitionEnd);
    document.addEventListener("focusin", onFocusIn);

    return () => {
      // Gỡ ẩn các khối chưa kịp hiện (StrictMode chạy effect hai lần; rời trang): không bao giờ để mờ mãi
      document
        .querySelectorAll('[data-reveal-state="pending"]')
        .forEach((el) => el.removeAttribute("data-reveal-state"));
      io.disconnect();
      mutations.disconnect();
      document.removeEventListener("transitionend", onTransitionEnd);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, []);

  return null;
}
