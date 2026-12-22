"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { isBottomNavVisible } from "@/components/layout/bottom-nav-items";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { useMe } from "@/features/auth/hooks";
import type { MascotState } from "@/features/chat-widget/mascot/types";
import { DONE_TEXT, MISSING_TEXT_DEFAULT, getTour, type Tour } from "../config";
import { hasForeignDialog, watchForeignDialogs } from "../dom/dialogs";
import { createKeyHandler } from "../dom/focus-loop";
import { findTarget, isVisibleElement, resolveTarget } from "../dom/resolve-target";
import { scrollToTarget } from "../dom/scroll";
import { waitForTarget } from "../dom/wait-for-target";
import {
  canGoNext,
  progressOf,
  reduce,
  start,
  type Effect,
  type MachineEvent,
  type MachineState,
} from "../machine";
import { saveDoing, saveDone, tourOwner } from "../progress";
import { isSafeBookingHref } from "../routes";
import { endTour, startTour, type TourRun } from "../tour-store";
import { TourLayer } from "./tour-layer";
import type { RunnerProps } from "./tour-root";

// Bộ chạy (chunk lười, design 4.5–4.7): nối máy trạng thái thuần với DOM, router và bộ nhớ trình duyệt.
// KHÔNG bấm, điền, gửi hộ người dùng: chỉ đổi URL (TourHref / href đã qua isSafeBookingHref), cuộn, vẽ
// lớp phủ, và nghe `click` (capture, passive) trên đích của bước "chờ bấm" (guided-tours.bundle.test.ts).

const THINKING_DELAY_MS = 300;
const CELEBRATE_MS = 1500;
const THINKING_TEXT = "Rái Cá đang tìm phần này…";
const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const DONE_PLAIN_TEXT = "Bạn đã xem hết bài hướng dẫn. Mở lại bất cứ lúc nào từ nút Rái Cá.";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia?.(REDUCED_QUERY).matches === true,
  );
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED_QUERY);
    if (!query) return;
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** Chiều cao header nếu nó dính / cố định (hiện header không dính, nên thường là 0). */
function stickyHeaderHeight(): number {
  const header = document.querySelector("header");
  if (!header) return 0;
  const position = getComputedStyle(header).position;
  return position === "sticky" || position === "fixed" ? header.getBoundingClientRect().height : 0;
}

/** Chỗ chừa ở đáy: BottomNav (< md) + thanh xác nhận dính đáy, trừ khi đích nằm trong thanh đó. */
function bottomInsetFor(pathname: string, role: string | null, target: HTMLElement | null): number {
  let inset = 0;
  const roleValue = role === "CUSTOMER" || role === "STAFF" || role === "ADMIN" ? role : null;
  if (window.innerWidth < 768 && isBottomNavVisible(pathname, roleValue)) inset += 56;
  const bar = parseFloat(document.documentElement.style.getPropertyValue("--sfc-bottom-bar"));
  if (Number.isFinite(bar) && bar > 0 && !target?.closest("[data-tour-avoid]")) inset += bar;
  return inset;
}

export default function TourRunner({ run, announce }: RunnerProps) {
  const me = useMe();
  const tour = getTour(run.tourId);
  const role = me.data?.role ?? null;
  const allowed = !!tour && tour.audiences.includes(role ?? "guest");

  // Sai vai trò hoặc bài không còn: kết thúc im lặng (AC-01.4). Chờ biết vai trò rồi mới kết luận.
  const settled = !me.isPending;
  useEffect(() => {
    if (settled && !allowed) endTour();
  }, [settled, allowed]);

  if (!settled || !allowed || !tour) return null;
  return (
    <ActiveTour
      tour={tour}
      run={run}
      announce={announce}
      owner={tourOwner(me.data?.id)}
      role={role}
    />
  );
}

type ActiveProps = {
  tour: Tour;
  run: TourRun;
  announce: (text: string) => void;
  owner: string;
  role: string | null;
};

function ActiveTour({ tour, run, announce, owner, role }: ActiveProps) {
  const pathname = usePathname();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const titleId = useId();
  const descId = useId();
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  const [initial] = useState(() => start(tour, run.resumeStepId, pathname));
  const [snap, setSnap] = useState<MachineState>(initial.state);
  const machine = useRef<MachineState>(initial.state);
  const [targetEl, setTargetEl] = useState<HTMLElement | null>(null);
  // Chỉ số bước đã chờ đủ lâu để đáng hiện "Rái Cá đang tìm phần này…" (tránh nháy khi tìm thấy ngay)
  const [thinkingFor, setThinkingFor] = useState<number | null>(null);
  const [celebrating, setCelebrating] = useState<null | "done" | "celebrated">(null);
  const [bottomInset, setBottomInset] = useState(0);
  const [topInset, setTopInset] = useState(0);
  const finished = useRef(false);

  const step = tour.steps[snap.index];

  // Mũi tên minh hoạ (Kanban): hai cột đang hiện. Giữ tham chiếu ổn định để tour-layer không dựng lại effect
  // mỗi lần render; targetEl đổi (làm mới ngầm) thì tìm lại.
  const arrowPair = useMemo(() => {
    if (snap.phase !== "showing" || !step.arrow) return null;
    const from = findTarget(step.arrow.from);
    const to = findTarget(step.arrow.to);
    return from && to ? { from, to } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.phase, step, targetEl]);

  // --- Thực thi effect của máy trạng thái ---
  const complete = useCallback(
    (reason: "done" | "exit" | "paused") => {
      if (finished.current) return;
      finished.current = true;
      endTour();
      if (reason === "paused") return; // người dùng đã sang trang khác: không kéo focus
      // Trả focus (AC-03.8): phần tử lúc bắt đầu → nút nổi Rái Cá → #main. Chỉ khi focus còn ở lớp hướng
      // dẫn (hoặc đã rơi về body khi lớp bị gỡ): trang đã tự đặt focus (vd h2 "Đặt sân thành công") thì giữ.
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && active !== document.body && !active.closest("[data-tour-layer]")) return;
        const back = run.returnFocus;
        if (back && back.isConnected && isVisibleElement(back)) return back.focus();
        const launcher = document.querySelector<HTMLElement>('button[aria-controls="chat-panel"]');
        if (launcher && isVisibleElement(launcher)) return launcher.focus();
        document.getElementById(MAIN_CONTENT_ID)?.focus();
      });
    },
    [run.returnFocus],
  );

  const runEffect = useCallback(
    (effect: Effect) => {
      switch (effect.type) {
        case "navigate":
          // Chỉ TourHref (union literal trong config) được đi tới
          router.push(effect.href, { scroll: false });
          break;
        case "navigate-from": {
          const source = findTarget(effect.target);
          const href = source?.getAttribute("data-tour-href");
          if (isSafeBookingHref(href)) router.push(href, { scroll: false });
          break;
        }
        case "history-back":
          router.back();
          break;
        case "save":
          if (effect.status === "done") saveDone(owner, tour);
          else if (effect.stepId) {
            const position =
              effect.k !== undefined && effect.n !== undefined
                ? { k: effect.k, n: effect.n }
                : undefined;
            saveDoing(owner, tour, effect.stepId, position);
          }
          break;
        case "finish":
          if (effect.reason === "done") {
            setCelebrating(effect.celebrate ? "celebrated" : "done");
          } else {
            complete(effect.reason);
          }
          break;
      }
    },
    [router, owner, tour, complete],
  );

  const dispatch = useCallback(
    (event: MachineEvent) => {
      const result = reduce(machine.current, event, tour);
      machine.current = result.state;
      setSnap(result.state);
      result.effects.forEach(runEffect);
    },
    [tour, runEffect],
  );

  // Hiệu ứng khởi động (đổi URL tới trang bắt đầu): chỉ một lần dù StrictMode chạy effect hai lần
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initial.effects.forEach(runEffect);
  }, [initial, runEffect]);

  // Hết bài: cho Rái Cá vui 1,5 giây rồi kết thúc
  useEffect(() => {
    if (!celebrating) return;
    const timer = setTimeout(() => complete("done"), CELEBRATE_MS);
    return () => clearTimeout(timer);
  }, [celebrating, complete]);

  // --- Đổi trang (BR-09) ---
  useEffect(() => {
    dispatch({ type: "PATH_CHANGED", pathname });
  }, [pathname, dispatch]);

  // Hàm trả scroll-margin tạm đã đặt lên đích (scroll.ts), gọi khi rời bước / gỡ bộ chạy
  const scrollRestore = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      scrollRestore.current?.();
      scrollRestore.current = null;
    },
    [],
  );

  // --- Tìm phần tử đích, cuộn tới (resolving) ---
  const resolvingKey = snap.phase === "resolving" ? snap.index : -1;
  useEffect(() => {
    if (resolvingKey < 0) return;
    const current = tour.steps[resolvingKey];
    const controller = new AbortController();
    if (!current.target) {
      // Bước giữa màn hình: không có gì để chờ (trì hoãn một nhịp, không setState đồng bộ trong effect)
      queueMicrotask(() => {
        if (controller.signal.aborted) return;
        setTargetEl(null);
        dispatch({ type: "TARGET_FOUND" });
      });
      return () => controller.abort();
    }
    waitForTarget(current, { signal: controller.signal }).then(async (result) => {
      if (result.kind === "aborted") return;
      if (result.kind === "missing") {
        setTargetEl(null);
        dispatch({ type: "TARGET_MISSING" });
        return;
      }
      const element = result.target.element;
      const header = stickyHeaderHeight();
      scrollRestore.current?.(); // trả scroll-margin của bước trước (nếu có) trước khi đặt mới
      const restore = await scrollToTarget(
        element,
        { reducedMotion, mobile: window.innerWidth < 640, headerHeight: header },
        controller.signal,
      );
      if (controller.signal.aborted) {
        restore();
        scrollRestore.current = null;
        return;
      }
      scrollRestore.current = restore;
      setTargetEl(element);
      dispatch({ type: "TARGET_FOUND" });
    });
    return () => {
      controller.abort();
    };
    // reducedMotion chỉ đọc lúc bắt đầu bước
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvingKey, tour, dispatch]);

  // --- Bước đang hiện: gắn aria-describedby, nghe bấm, theo dõi mất đích ---
  const showing = snap.phase === "showing";
  useEffect(() => {
    if (!showing || !targetEl) return;
    const current = tour.steps[snap.index];
    const previous = targetEl.getAttribute("aria-describedby");
    targetEl.setAttribute("aria-describedby", previous ? `${previous} ${descId}` : descId);
    const hadTabindex = targetEl.hasAttribute("tabindex");
    const onClick = (event: MouseEvent) => {
      // Bấm có phím bổ trợ / nút phụ thường mở tab mới hoặc menu: không phải "đi tiếp" trong trang này
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      dispatch({ type: "USER_CLICKED" });
    };
    if (current.kind === "await-click") {
      targetEl.addEventListener("click", onClick, { capture: true, passive: true });
    }
    let frame = 0;
    let disposed = false;
    const switchTo = async (element: HTMLElement) => {
      setTargetEl(element);
      // Đích mới ngoài khung nhìn thì cuộn tới, trả scroll-margin của đích cũ
      const rect = element.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
      const controller = new AbortController();
      const restore = await scrollToTarget(
        element,
        { reducedMotion, mobile: window.innerWidth < 640, headerHeight: stickyHeaderHeight() },
        controller.signal,
      );
      if (disposed) return restore();
      scrollRestore.current?.();
      scrollRestore.current = restore;
    };
    const recheck = () => {
      const lost = !targetEl.isConnected || !isVisibleElement(targetEl);
      if (current.inDialog) {
        if (!lost) return;
        setTargetEl(null);
        return dispatch({ type: "TARGET_LOST" });
      }
      // Trang vẽ lại (làm mới ngầm, đổi cỡ màn hình): tìm lại đích của chính bước này
      if (lost) {
        const again = resolveTarget(current);
        if (again) void switchTo(again.element);
        return;
      }
      // B-19: đang chỉ vào phần tử thay thế (`alt`) mà phần tử chính đã xuất hiện (vd nút Bộ lọc → khung ngày
      // khi trang đổi từ bố cục điện thoại sang máy tính sau hydrate). Chỉ trường hợp này mới đổi đích: bước
      // có nhiều ứng viên cùng data-tour thì giữ nguyên phần tử đang chỉ.
      if (current.target && current.alt && targetEl.getAttribute("data-tour") === current.alt) {
        const main = findTarget(current.target);
        if (main) void switchTo(main);
      }
    };
    // Không huỷ khung đang chờ khi có thay đổi mới (DOM ghi liên tục sẽ làm kiểu "huỷ rồi hẹn lại" không
    // bao giờ chạy tới recheck). Thay đổi bên trong chính lớp hướng dẫn thì bỏ qua.
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        recheck();
      });
    };
    const observer = new MutationObserver((records) => {
      const outside = records.some((record) => {
        const node = record.target;
        const el = node instanceof Element ? node : node.parentElement;
        return !el?.closest("[data-tour-layer]");
      });
      if (outside) schedule();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    // Trang có thể đã vẽ lại ĐÚNG LÚC bộ chạy đang cuộn tới đích (trước khi theo dõi này bắt đầu), khi đó
    // sẽ không có thay đổi DOM nào nữa để đánh thức: kiểm tra một lần ngay từ đầu
    schedule();
    // Phòng hờ vài giây đầu của bước: trang đổi bố cục mà không có thay đổi DOM nào đánh thức nữa
    const poll = window.setInterval(recheck, 250);
    const stopPoll = window.setTimeout(() => window.clearInterval(poll), 3000);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearInterval(poll);
      window.clearTimeout(stopPoll);
      observer.disconnect();
      targetEl.removeEventListener("click", onClick, { capture: true });
      // Trả aria-describedby đúng như cũ
      if (previous === null) targetEl.removeAttribute("aria-describedby");
      else targetEl.setAttribute("aria-describedby", previous);
      if (!hadTabindex && targetEl.getAttribute("tabindex") === "-1") {
        targetEl.removeAttribute("tabindex");
      }
    };
  }, [showing, targetEl, snap.index, tour, descId, dispatch, reducedMotion]);

  // --- Mốc hoàn tất thật (AC-05.4): người dùng tự bấm "Xác nhận đặt" và đặt thành công ---
  const live = snap.phase !== "done" && snap.phase !== "paused" && snap.phase !== "exited";
  useEffect(() => {
    const marker = tour.doneWhen;
    if (!marker || !live) return;
    let presentAtStart = findTarget(marker) !== null;
    const observer = new MutationObserver(() => {
      const present = findTarget(marker) !== null;
      if (!present) presentAtStart = false;
      else if (!presentAtStart) dispatch({ type: "DONE_MARKER" });
    });
    observer.observe(document.body, { subtree: true, childList: true });
    return () => observer.disconnect();
  }, [tour, live, dispatch]);

  // --- Hộp thoại lạ: ẩn lớp hướng dẫn (design 4.7) ---
  const targetRef = useRef<HTMLElement | null>(null);
  // useLayoutEffect: ref phải khớp đích ngay khi commit, trước khi người dùng kịp nhấn Tab
  useLayoutEffect(() => {
    targetRef.current = targetEl;
  }, [targetEl]);
  useEffect(() => {
    if (!live) return;
    return watchForeignDialogs(
      () => targetRef.current,
      (open) => {
        // Bước trong hộp thoại đang chờ đích: hộp thoại đó chính là của bước, không phải "lạ"
        const current = machine.current;
        if (open && current.phase === "resolving" && tour.steps[current.index].inDialog) return;
        dispatch({ type: "FOREIGN_DIALOG", open });
      },
    );
  }, [live, tour, dispatch]);

  // --- Bàn phím (window, pha capture: chạy trước DismissableLayer của Radix) ---
  const onNext = useCallback(() => {
    const current = machine.current;
    const currentStep = tour.steps[current.index];
    if (currentStep.next && "hrefFrom" in currentStep.next) {
      const href = findTarget(currentStep.next.hrefFrom)?.getAttribute("data-tour-href");
      if (!isSafeBookingHref(href)) return dispatch({ type: "HREF_UNSAFE" });
    }
    dispatch({ type: "NEXT" });
  }, [tour, dispatch]);
  const onBack = useCallback(() => dispatch({ type: "BACK" }), [dispatch]);
  const onExit = useCallback(() => dispatch({ type: "EXIT" }), [dispatch]);
  useEffect(() => {
    if (!live || celebrating) return;
    const handler = createKeyHandler({
      getTarget: () => targetRef.current,
      getBubble: () => bubbleRef.current,
      hasForeignDialog: () => hasForeignDialog(targetRef.current),
      onExit,
      onNext,
      onBack,
    });
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [live, celebrating, onExit, onNext, onBack]);

  // --- Focus vào bong bóng mỗi bước (AC-06.1) ---
  const visibleStep = (snap.phase === "showing" || snap.phase === "missingShown") && !celebrating;
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!visibleStep) {
      focusedFor.current = null;
      return;
    }
    const key = `${snap.index}:${snap.phase}`;
    if (focusedFor.current === key) return;
    focusedFor.current = key;
    bubbleRef.current?.focus({ preventScroll: true });
  }, [visibleStep, snap.index, snap.phase]);

  // --- "Rái Cá đang tìm phần này…": chỉ hiện nếu chờ lâu (tránh nháy) ---
  const resolving = snap.phase === "resolving";
  useEffect(() => {
    if (!resolving) return;
    const index = snap.index;
    const timer = setTimeout(() => {
      setThinkingFor(index);
      announce(THINKING_TEXT);
    }, THINKING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [resolving, snap.index, announce]);
  const thinkingVisible = resolving && thinkingFor === snap.index;

  // --- Khoảng chừa trên / dưới (BottomNav, thanh xác nhận) ---
  useEffect(() => {
    const measure = () => {
      setTopInset(stickyHeaderHeight());
      setBottomInset(bottomInsetFor(pathname, role, targetEl));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [pathname, role, targetEl, snap.phase]);

  // --- Dựng nội dung bong bóng ---
  const { k, n } = progressOf(snap, tour);
  const hidden = snap.phase === "hidden";
  const missingShown = snap.phase === "missingShown";
  let resolution: "target" | "missing" | "center" | "thinking" = "thinking";
  let text = THINKING_TEXT;
  let mascot: MascotState = "thinking";
  if (celebrating) {
    resolution = "center";
    text = celebrating === "celebrated" ? DONE_TEXT : DONE_PLAIN_TEXT;
    mascot = "happy";
  } else if (missingShown) {
    resolution = "missing";
    text = step.missingText ?? MISSING_TEXT_DEFAULT;
    mascot = "sorry";
  } else if (snap.phase === "showing" || hidden) {
    resolution = step.target && targetEl ? "target" : "center";
    text = step.text;
    mascot = resolution === "target" ? "point" : "idle";
  }
  const quiet = resolving ? !thinkingVisible : snap.phase === "routing";
  const missingTour = missingShown && step.missingTour ? getTour(step.missingTour) : undefined;

  const container: HTMLElement =
    (step.inDialog && targetEl?.closest<HTMLElement>('[role="dialog"]')) || document.body;

  if (hidden || snap.phase === "paused" || snap.phase === "exited") return null;
  if (snap.phase === "done" && !celebrating) return null;

  const layer = (
    <TourLayer
      bubbleRef={bubbleRef}
      target={resolution === "target" ? targetEl : null}
      highlight={resolution === "target" && snap.phase === "showing"}
      inDialog={!!step.inDialog}
      placement={step.placement ?? "auto"}
      mascotState={mascot}
      reducedMotion={reducedMotion}
      bottomInset={bottomInset}
      topInset={topInset}
      arrowPair={arrowPair}
      stepKey={`${tour.id}:${snap.index}:${resolution}`}
      quiet={quiet && !celebrating}
      bubble={{
        titleId,
        descId,
        tourTitle: tour.title,
        stepId: step.id,
        k,
        n,
        text,
        resolution,
        canBack: snap.shown.filter((i) => i !== snap.index).length > 0,
        canNext: celebrating ? false : canGoNext(snap, tour),
        isLast: snap.index === tour.steps.length - 1,
        final: !!celebrating,
        quiet: quiet && !celebrating,
        missingTourLabel: missingTour ? `Xem bài ${missingTour.title}` : undefined,
        onMissingTour: missingTour
          ? () => {
              complete("paused");
              startTour(missingTour.id);
            }
          : undefined,
        onBack,
        onNext,
        onExit: celebrating ? () => complete("done") : onExit,
      }}
    />
  );
  return createPortal(layer, container);
}
