"use client";

import { useEffect, useState, type ComponentType } from "react";
import { ArrowLeft, RotateCcw, X } from "lucide-react";
import { startTour } from "@/features/guided-tours/tour-store";
import { ICON_BUTTON_CLASS } from "./panel-layout";

// Chế độ "Hướng dẫn sử dụng" của khung chat (guided-tours AC-01.1, design 4.8). Danh sách bài (tour-list +
// config) là chunk lười: chỉ nạp khi người dùng mở chế độ này. 4 trạng thái: đang tải (skeleton), lỗi
// (Thử lại gọi lại import()), có dữ liệu; "rỗng" không xảy ra (khách luôn có 1 bài).

type ListProps = {
  onStart: (tourId: string, resumeStepId: string | null) => void;
  loginHref: string;
};

type Load =
  { status: "loading" } | { status: "error" } | { status: "ready"; List: ComponentType<ListProps> };

type Props = { onBack: () => void; onClose: () => void; loginHref: string };

export function ToursMode({ onBack, onClose, loginHref }: Props) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    import("@/features/guided-tours/components/tour-list").then(
      (module) => {
        if (!cancelled) setLoad({ status: "ready", List: module.default });
      },
      () => {
        if (!cancelled) setLoad({ status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-mode="tours">
      <div className="flex items-center gap-2 bg-secondary px-2 py-2">
        <button
          type="button"
          aria-label="Quay lại trò chuyện"
          onClick={onBack}
          className={ICON_BUTTON_CLASS}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-secondary-foreground">
          Hướng dẫn sử dụng
        </h2>
        <button
          type="button"
          aria-label="Đóng trò chuyện"
          onClick={onClose}
          className={ICON_BUTTON_CLASS}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain p-3">
        {load.status === "loading" ? (
          <div
            role="status"
            aria-label="Đang tải danh sách hướng dẫn"
            className="flex flex-col gap-3"
          >
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : null}
        {load.status === "error" ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="font-medium">Không tải được danh sách hướng dẫn</p>
            <button
              type="button"
              onClick={() => {
                setLoad({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
              className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Thử lại
            </button>
          </div>
        ) : null}
        {load.status === "ready" ? (
          <load.List onStart={(id, step) => startTour(id, step)} loginHref={loginHref} />
        ) : null}
      </div>
    </div>
  );
}
