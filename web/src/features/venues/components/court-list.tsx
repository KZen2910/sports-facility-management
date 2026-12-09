"use client";

import { useState } from "react";
import { Info, Pencil, Plus, Power, PowerOff } from "lucide-react";
import { toast } from "@/lib/toast";
import { ImportLink } from "@/features/excel-import/components/import-link";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/error-messages";
import { useSetCourtStatus } from "../api";
import { COURT_NOTES, courtNote, sortCourts } from "../court-note";
import { COURT_ERROR_MESSAGES } from "../errors";
import type { CourtItem, VenueDetail } from "../types";
import { CourtDialog } from "./court-dialog";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { StatusBadge, TOUCH_BUTTON } from "./shared";

type CourtListProps = {
  venue: VenueDetail;
  /** Tải lại chi tiết cụm để hộp thoại ngừng hoạt động có số đơn sắp tới mới nhất (Q-QA-10). */
  refresh: () => Promise<unknown>;
  refreshing: boolean;
};

/** Danh sách sân con trong chi tiết cụm sân (US-05). Không có xoá (BR-07). */
export function CourtList({ venue, refresh, refreshing }: CourtListProps) {
  const setStatus = useSetCourtStatus(venue.id);
  const [form, setForm] = useState<{ court?: CourtItem } | null>(null);
  // Giữ id thay vì cả object để hộp thoại luôn đọc số liệu mới nhất sau khi tải lại
  const [statusId, setStatusId] = useState<number | null>(null);

  const courts = sortCourts(venue.courts);
  const statusCourt = courts.find((c) => c.id === statusId) ?? null;

  const openStatus = (court: CourtItem) => {
    setStatusId(court.id);
    void refresh();
  };

  const confirmStatus = (court: CourtItem) => {
    const isActive = !court.isActive;
    setStatus.mutate(
      { id: court.id, isActive },
      {
        onSuccess: (result) => {
          if (!isActive) {
            toast.success(
              `Đã ngừng hoạt động ${court.name}`,
              result.upcomingBookingCount > 0
                ? { description: `${result.upcomingBookingCount} đơn sắp tới vẫn giữ nguyên` }
                : undefined,
            );
          } else {
            const note = courtNote({ ...result, sport: { isActive: result.sportActive } });
            toast.success(`Đã mở lại ${court.name}`, note ? { description: note } : undefined);
          }
          setStatusId(null);
        },
        onError: (error) => toast.error(getErrorMessage(error, COURT_ERROR_MESSAGES)),
      },
    );
  };

  return (
    <section aria-labelledby="courts-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="courts-heading" className="text-lg font-semibold">
            Sân con
          </h2>
          <p className="text-sm text-muted-foreground">
            {venue.courts.length > 0
              ? `${venue.courts.filter((c) => c.isActive).length}/${venue.courts.length} sân đang hoạt động`
              : "Mỗi sân con thuộc một môn và được đặt riêng."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportLink venueId={venue.id} className={TOUCH_BUTTON} />
          {courts.length > 0 && (
            <Button className={TOUCH_BUTTON} onClick={() => setForm({})}>
              <Plus aria-hidden="true" />
              Thêm sân con
            </Button>
          )}
        </div>
      </div>

      {courts.length === 0 ? (
        <EmptyState
          title="Cụm sân chưa có sân con nào"
          description="Thêm sân con (ví dụ Sân 1, môn Pickleball) để khách có thể đặt."
          action={
            <Button className={TOUCH_BUTTON} onClick={() => setForm({})}>
              <Plus aria-hidden="true" />
              Thêm sân con
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {courts.map((court) => {
            const note = courtNote(court);
            return (
              <li
                key={court.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium break-words">{court.name}</span>
                    <StatusBadge active={court.isActive} />
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {court.sport.name}
                    {!court.sport.isActive && " (môn đang ngừng)"} · {court.upcomingBookingCount}{" "}
                    đơn sắp tới
                  </span>
                  {note && (
                    <span className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                      <Info className="size-4 shrink-0" aria-hidden="true" />
                      {note}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    className={`${TOUCH_BUTTON} flex-1 sm:flex-none`}
                    onClick={() => setForm({ court })}
                  >
                    <Pencil aria-hidden="true" />
                    Sửa
                    <span className="sr-only"> {court.name}</span>
                  </Button>
                  <Button
                    variant="outline"
                    className={`${TOUCH_BUTTON} flex-1 sm:flex-none`}
                    onClick={() => openStatus(court)}
                  >
                    {court.isActive ? (
                      <PowerOff aria-hidden="true" />
                    ) : (
                      <Power aria-hidden="true" />
                    )}
                    {court.isActive ? "Ngừng hoạt động" : "Mở lại"}
                    <span className="sr-only"> {court.name}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <CourtDialog
        open={form !== null}
        onOpenChange={(open) => !open && setForm(null)}
        venueId={venue.id}
        court={form?.court}
      />

      <ConfirmDialog
        open={statusCourt !== null}
        onOpenChange={(open) => !open && setStatusId(null)}
        title={
          statusCourt?.isActive
            ? `Ngừng hoạt động ${statusCourt.name}?`
            : `Mở lại ${statusCourt?.name ?? "sân con"}?`
        }
        description={statusCourt && <CourtStatusText court={statusCourt} refreshing={refreshing} />}
        confirmLabel={statusCourt?.isActive ? "Ngừng hoạt động" : "Mở lại"}
        destructive={statusCourt?.isActive}
        loading={refreshing}
        pending={setStatus.isPending}
        onConfirm={() => statusCourt && confirmStatus(statusCourt)}
      />
    </section>
  );
}

function CourtStatusText({ court, refreshing }: { court: CourtItem; refreshing: boolean }) {
  if (court.isActive) {
    return (
      <>
        <p className="font-medium text-foreground" aria-live="polite">
          {refreshing
            ? "Đang kiểm tra số đơn sắp tới..."
            : court.upcomingBookingCount > 0
              ? `Sân con còn ${court.upcomingBookingCount} đơn sắp tới. Các đơn này vẫn giữ nguyên.`
              : "Sân con không có đơn sắp tới."}
        </p>
        <p>Sân con sẽ không nhận đơn mới cho tới khi mở lại.</p>
      </>
    );
  }
  let note = "Sân con sẽ nhận đơn trở lại.";
  if (!court.sport.isActive) note = `${COURT_NOTES.sportInactive} cho tới khi mở lại môn.`;
  else if (!court.venueActive) note = `${COURT_NOTES.venueInactive} cho tới khi mở lại cụm sân.`;
  return <p>{note}</p>;
}
