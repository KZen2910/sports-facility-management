"use client";

import { useState } from "react";
import { Pencil, Plus, Power, PowerOff, Trophy } from "lucide-react";
import { toast } from "@/lib/toast";
import { ErrorState } from "@/components/layout/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/lib/error-messages";
import { useSetSportStatus, useSports } from "../api";
import { LOAD_ERROR, SPORT_ERROR_MESSAGES } from "../errors";
import type { SportItem } from "../types";
import { SportDialog } from "./sport-dialog";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { StatusBadge, TOUCH_BUTTON } from "./shared";

type DialogState =
  { kind: "form"; sport?: SportItem } | { kind: "status"; sport: SportItem } | null;

/** Tab "Môn thể thao" của /admin/venues (US-06, Q11). Không phân trang (BR-12). */
export function SportList() {
  const query = useSports();
  const setStatus = useSetSportStatus();
  const [dialog, setDialog] = useState<DialogState>(null);

  const openForm = (sport?: SportItem) => setDialog({ kind: "form", sport });

  const confirmStatus = (sport: SportItem) => {
    const isActive = !sport.isActive;
    setStatus.mutate(
      { id: sport.id, isActive },
      {
        onSuccess: () => {
          toast.success(
            isActive ? `Đã mở lại môn "${sport.name}"` : `Đã ngừng hoạt động môn "${sport.name}"`,
          );
          setDialog(null);
        },
        onError: (error) => toast.error(getErrorMessage(error, SPORT_ERROR_MESSAGES)),
      },
    );
  };

  let content;
  if (query.isPending) {
    content = <SportListSkeleton />;
  } else if (query.isError) {
    content = (
      <ErrorState
        headingLevel="h2"
        title={LOAD_ERROR.sports}
        message={getErrorMessage(query.error, SPORT_ERROR_MESSAGES)}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.data.length === 0) {
    content = (
      <EmptyState
        icon={<Trophy aria-hidden="true" />}
        title="Chưa có môn nào"
        description="Thêm môn (ví dụ Pickleball, Cầu lông) trước khi thêm sân con."
        action={
          <Button className={TOUCH_BUTTON} onClick={() => openForm()}>
            <Plus aria-hidden="true" />
            Thêm môn
          </Button>
        }
      />
    );
  } else {
    content = (
      <ul className="flex flex-col divide-y rounded-lg border">
        {query.data.map((sport) => (
          <li
            key={sport.id}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-words">{sport.name}</span>
                <StatusBadge active={sport.isActive} />
              </span>
              <span className="text-sm text-muted-foreground">
                {sport.courtCount} sân con · {sport.activeCourtCount} đang hoạt động
              </span>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="outline"
                className={`${TOUCH_BUTTON} flex-1 sm:flex-none`}
                onClick={() => openForm(sport)}
              >
                <Pencil aria-hidden="true" />
                Đổi tên
                <span className="sr-only"> môn {sport.name}</span>
              </Button>
              <Button
                variant="outline"
                className={`${TOUCH_BUTTON} flex-1 sm:flex-none`}
                onClick={() => setDialog({ kind: "status", sport })}
              >
                {sport.isActive ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
                {sport.isActive ? "Ngừng hoạt động" : "Mở lại"}
                <span className="sr-only"> môn {sport.name}</span>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  const statusSport = dialog?.kind === "status" ? dialog.sport : null;

  return (
    <section aria-labelledby="sports-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sports-heading" className="text-lg font-semibold">
          Môn thể thao
        </h2>
        {query.data && query.data.length > 0 && (
          <Button className={TOUCH_BUTTON} onClick={() => openForm()}>
            <Plus aria-hidden="true" />
            Thêm môn
          </Button>
        )}
      </div>
      {content}

      <SportDialog
        open={dialog?.kind === "form"}
        onOpenChange={(open) => !open && setDialog(null)}
        sport={dialog?.kind === "form" ? dialog.sport : undefined}
      />

      <ConfirmDialog
        open={statusSport !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={
          statusSport?.isActive
            ? `Ngừng hoạt động môn "${statusSport.name}"?`
            : `Mở lại môn "${statusSport?.name ?? ""}"?`
        }
        description={
          statusSport?.isActive ? (
            <>
              <p className="font-medium text-foreground">
                {statusSport.activeCourtCount > 0
                  ? `${statusSport.activeCourtCount} sân con thuộc môn này sẽ không nhận đơn mới.`
                  : "Không có sân con đang hoạt động nào thuộc môn này."}
              </p>
              <p>Đơn đã có vẫn giữ nguyên. Môn ngừng hoạt động không chọn được khi thêm sân con.</p>
            </>
          ) : (
            <p>
              Sân con đang hoạt động thuộc môn này sẽ nhận đơn trở lại (nếu cụm sân đang hoạt động).
            </p>
          )
        }
        confirmLabel={statusSport?.isActive ? "Ngừng hoạt động" : "Mở lại"}
        destructive={statusSport?.isActive}
        pending={setStatus.isPending}
        onConfirm={() => statusSport && confirmStatus(statusSport)}
      />
    </section>
  );
}

function SportListSkeleton() {
  return (
    <div role="status" className="flex flex-col divide-y rounded-lg border">
      <span className="sr-only">Đang tải danh sách môn</span>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      ))}
    </div>
  );
}
