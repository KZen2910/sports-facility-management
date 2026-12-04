"use client";

import { useState } from "react";
import Link from "next/link";
import { useMe } from "@/features/auth/hooks";
import { cn } from "@/lib/utils";
import { toursFor, type Tour } from "../config";
import { readOwner, statusOf, tourOwner, type TourStatus } from "../progress";

// Danh sách bài trong khung chat (US-01, design 4.8): lọc theo vai trò, mỗi dòng có tên, "n bước · khoảng m
// phút" và nhãn trạng thái. Bài "Đang dở" hỏi "Xem tiếp từ bước k" hay "Bắt đầu lại". Chunk lười (cùng
// config + progress); chỉ nạp khi người dùng mở chế độ hướng dẫn của khung chat.

type Props = {
  onStart: (tourId: string, resumeStepId: string | null) => void;
  /** Đường dẫn nút Đăng nhập cho khách (giữ trang đang xem qua `next`). */
  loginHref: string;
};

export function statusLabel(status: TourStatus): string {
  if (status.kind === "done") return "Đã xem";
  if (status.kind === "doing") return `Đang dở – bước ${status.stepNumber}/${status.total}`;
  return "Chưa xem";
}

const ROW =
  "focus-ring flex min-h-14 w-full flex-col items-start gap-0.5 rounded-lg border bg-card px-3 py-2 text-left hover:bg-muted";
const SMALL_BUTTON =
  "focus-ring inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-medium";

export default function TourList({ onStart, loginHref }: Props) {
  const me = useMe();
  const role = me.data?.role ?? null;
  const owner = tourOwner(me.data?.id);
  // Đọc tiến độ một lần khi mở danh sách (bài chạy xong thì khung chat đóng, mở lại sẽ đọc lại)
  const [progress] = useState(() => readOwner(owner));
  const [open, setOpen] = useState<string | null>(null);
  const tours = toursFor(role);

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {tours.map((tour) => (
          <li key={tour.id}>
            <TourRow
              tour={tour}
              status={statusOf(progress, tour)}
              expanded={open === tour.id}
              onToggle={() => setOpen(open === tour.id ? null : tour.id)}
              onStart={onStart}
            />
          </li>
        ))}
      </ul>
      {role === null ? (
        <div className="flex flex-col items-start gap-2 rounded-lg bg-muted px-3 py-3 text-sm">
          <p>Đăng nhập để xem thêm hướng dẫn</p>
          <Link
            href={loginHref}
            prefetch={false}
            className="focus-ring inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Đăng nhập
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function TourRow({
  tour,
  status,
  expanded,
  onToggle,
  onStart,
}: {
  tour: Tour;
  status: TourStatus;
  expanded: boolean;
  onToggle: () => void;
  onStart: Props["onStart"];
}) {
  const doing = status.kind === "doing";
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={ROW}
        aria-expanded={doing ? expanded : undefined}
        onClick={() => (doing ? onToggle() : onStart(tour.id, null))}
      >
        <span className="text-sm font-semibold">{tour.title}</span>
        <span className="text-xs text-muted-foreground">
          {tour.steps.length} bước · khoảng {tour.minutes} phút
        </span>
        <span
          className={cn(
            "text-xs font-medium",
            status.kind === "done" ? "text-primary" : "text-muted-foreground",
          )}
        >
          {statusLabel(status)}
        </span>
      </button>
      {doing && expanded ? (
        <div className="flex flex-wrap gap-2 px-1">
          <button
            type="button"
            className={cn(SMALL_BUTTON, "bg-primary text-primary-foreground")}
            onClick={() => onStart(tour.id, status.stepId)}
          >
            Xem tiếp từ bước {status.stepNumber}
          </button>
          <button type="button" className={SMALL_BUTTON} onClick={() => onStart(tour.id, null)}>
            Bắt đầu lại
          </button>
        </div>
      ) : null}
    </div>
  );
}
