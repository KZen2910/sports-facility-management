"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isApiError } from "@/lib/api";
import { TOUCH_TARGET } from "@/lib/touch";
import { useAssignVenues } from "../api";
import { actionErrorOutcome, loginHref } from "../errors";
import type { StaffItem } from "../types";
import {
  VenueCheckboxList,
  VenueOptionsState,
  selectableVenues,
  useVenueOptions,
} from "./venue-checkbox-list";

// Hộp "Gán cụm sân" (people design 4.1, US-03, BR-05, Q5): ô chọn mọi cụm đang hoạt động + cụm
// ngừng ĐANG gán (bỏ chọn được, không chọn lại được); "Lưu" gửi CẢ danh sách cuối cùng (thêm / gỡ
// cùng lúc). Gỡ cụm không cần xác nhận (thao tác hoàn tác được). Cụm sai (404 / 422) → báo trong hộp
// và tải lại danh sách cụm; nhân viên không còn (404) → đóng hộp, toast, tải lại danh sách.

type Props = {
  /** null = đóng. */
  staff: StaffItem | null;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
};

export function AssignVenuesDialog({ staff, onClose, onCloseAutoFocus }: Props) {
  const assign = useAssignVenues();
  return (
    <Dialog open={staff !== null} onOpenChange={(open) => !open && !assign.isPending && onClose()}>
      <DialogContent
        className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {staff && <AssignForm key={staff.id} staff={staff} assign={assign} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

const VENUE_CODES = ["VENUE_NOT_FOUND", "VENUE_INACTIVE"];

function AssignForm({
  staff,
  assign,
  onDone,
}: {
  staff: StaffItem;
  assign: ReturnType<typeof useAssignVenues>;
  onDone: () => void;
}) {
  const router = useRouter();
  const venues = useVenueOptions();
  const [selected, setSelected] = useState<number[]>(() => staff.venues.map((v) => v.id));
  const [banner, setBanner] = useState<string | null>(null);
  const lockRef = useRef(false);
  const pending = assign.isPending;

  const options = selectableVenues(venues.data?.data ?? [], staff.venues);
  // Gửi theo thứ tự hiển thị
  const venueIds = options.map((v) => v.id).filter((id) => selected.includes(id));

  const save = () => {
    if (lockRef.current || pending) return;
    lockRef.current = true;
    setBanner(null);
    assign.mutate(
      { id: staff.id, venueIds },
      {
        onSuccess: () => {
          lockRef.current = false;
          toast.success(`Đã lưu cụm sân của ${staff.name}`);
          onDone();
        },
        onError: (error) => {
          lockRef.current = false;
          const outcome = actionErrorOutcome(error);
          switch (outcome.kind) {
            case "login":
              router.push(loginHref());
              return;
            case "forbidden":
              onDone();
              router.refresh();
              return;
            case "stale":
              onDone();
              toast.error(outcome.message);
              return;
            case "inline":
              setBanner(outcome.message);
              if (isApiError(error) && VENUE_CODES.includes(error.code)) void venues.refetch();
          }
        },
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Gán cụm sân</DialogTitle>
        <DialogDescription>
          {staff.name} chỉ thấy lịch và việc ở các cụm được chọn. Thay đổi có hiệu lực ngay.
        </DialogDescription>
      </DialogHeader>
      {banner && <FormAlert message={banner} />}
      {venues.data ? (
        <VenueCheckboxList
          idPrefix={`assign-${staff.id}`}
          legend="Cụm sân"
          venues={options}
          selected={selected}
          onChange={setSelected}
          disabled={pending}
        />
      ) : (
        <VenueOptionsState query={venues} />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          disabled={pending}
          onClick={onDone}
        >
          Huỷ
        </Button>
        <Button
          type="submit"
          className={TOUCH_TARGET}
          disabled={pending || !venues.data}
          aria-busy={pending}
        >
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
