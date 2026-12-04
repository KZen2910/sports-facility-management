"use client";

import { useEffect, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
import { HINT_DELAY_MS, markHintedThisSession, shouldScheduleHint } from "../hint-policy";
import { endTour, useChatOpen, useTourRun, type TourRun } from "../tour-store";
import type { Role } from "@/lib/roles";

// Gốc của bài hướng dẫn, mount trong app/layout.tsx (TẦNG 0, ≤ 1,5 KB gzip, design 4.3). KHÔNG import
// tĩnh tour-runner / tour-hint / tour-list / config: các chunk đó chỉ nạp bằng import() khi có bài chạy
// hoặc khi cần gợi ý (guided-tours.bundle.test.ts canh). Không có bài / gợi ý thì render null (CLS 0).

export type RunnerProps = { run: TourRun; announce: (text: string) => void };
export type HintProps = {
  owner: string;
  role: Role;
  onClose: () => void;
  announce: (text: string) => void;
};

const hasOpenDialog = () => document.querySelector('[role="dialog"][data-state="open"]') !== null;

export function TourRoot() {
  const run = useTourRun();
  const chatOpen = useChatOpen();
  const pathname = usePathname();
  const me = useMe();
  const [Runner, setRunner] = useState<ComponentType<RunnerProps> | null>(null);
  const [Hint, setHint] = useState<ComponentType<HintProps> | null>(null);
  const [live, setLive] = useState("");

  const user = me.data;
  const owner = user ? `u:${user.id}` : null;
  const role = user?.role ?? null;
  const running = run !== null;

  // Bộ chạy: nạp khi có bài. Lỗi mạng → thông báo rồi kết thúc (không kẹt ở trạng thái "đang chạy").
  useEffect(() => {
    if (!running || Runner) return;
    let cancelled = false;
    import("./tour-runner").then(
      (module) => {
        if (!cancelled) setRunner(() => module.default);
      },
      () => {
        import("sonner").then((m) => m.toast.error("Không mở được hướng dẫn, thử lại sau"));
        endTour();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [running, Runner]);

  // Gợi ý lần đầu (US-02): chỉ người đã đăng nhập; chờ trang tải xong + 1,5 giây; có thao tác thì huỷ.
  useEffect(() => {
    if (!owner || !role || running || chatOpen || Hint) return;
    if (!shouldScheduleHint({ pathname, owner })) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      cleanup();
    };
    const cleanup = () => {
      window.removeEventListener("keydown", cancel, true);
      window.removeEventListener("pointerdown", cancel, true);
      window.removeEventListener("load", arm);
    };
    const arm = () => {
      if (cancelled) return;
      timer = setTimeout(() => {
        cleanup();
        if (cancelled || hasOpenDialog()) return;
        markHintedThisSession(owner);
        import("./tour-hint").then(
          (module) => setHint(() => module.default),
          () => undefined,
        );
      }, HINT_DELAY_MS);
    };
    window.addEventListener("keydown", cancel, true);
    window.addEventListener("pointerdown", cancel, true);
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm);
    return cancel;
  }, [owner, role, pathname, running, chatOpen, Hint]);

  return (
    <>
      {/* Luôn có sẵn từ đầu: vùng aria-live phải tồn tại trước khi đổi chữ thì trình đọc mới đọc */}
      <div role="status" aria-live="polite" className="sr-only">
        {live}
      </div>
      {run && Runner ? <Runner key={run.nonce} run={run} announce={setLive} /> : null}
      {Hint && owner && role && !running ? (
        <Hint owner={owner} role={role} onClose={() => setHint(null)} announce={setLive} />
      ) : null}
    </>
  );
}
