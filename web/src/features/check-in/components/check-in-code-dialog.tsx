"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { vnDateOf } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatBookingCode, formatTime, formatWeekdayDate } from "@/lib/format";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { fetchMyCheckInCode } from "../api";
import { myCodeErrorMessage } from "../errors";
import { qrDataUrl } from "../qr-image";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Hộp thoại "Mã check-in" của khách (design wave6 1.4): ảnh QR cỡ ≥ 240px NỀN TRẮNG kể cả giao diện
// tối, mã chữ để đọc cho nhân viên khi camera hỏng, nút "Sao chép mã". Mã lấy khi mở hộp (không lưu
// lại, không cache) và ảnh tạo ngay trong trình duyệt.

export const QR_SIZE_PX = 256;

type Props = {
  bookingId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CheckInCodeDialog({ bookingId, open, onOpenChange }: Props) {
  const query = useQuery({
    queryKey: ["check-in-code", bookingId],
    queryFn: ({ signal }) => fetchMyCheckInCode(bookingId as number, signal),
    enabled: open && bookingId !== null,
    // Mã là dữ liệu cá nhân: không giữ lại sau khi đóng hộp
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  useAuthRedirect(query.isError ? query.error : null);

  const title = bookingId === null ? "Mã check-in" : `Mã check-in ${formatBookingCode(bookingId)}`;
  const code = query.data?.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* overflow-x-hidden: khung thiệp Noel (qr-frame::after, noel.css) nhô ra ngoài hộp trắng 32 px; ở 375px
          phần nhô không được làm hộp thoại cuộn ngang. */}
      {/* Chủ đề Tết (tet.css, B-12): thiệp giấy điệp, đệm rộng hơn để 4 góc mây cuộn (span ẩn ngoài Tết) nằm trong
          vùng đệm, không đè tiêu đề, hộp QR hay nút. Biến thể html[...] chỉ khớp khi Tết bật ở mức Cả trang. */}
      <DialogContent
        data-season-slot="qr-card"
        className="max-h-[90dvh] overflow-x-hidden overflow-y-auto [html[data-season=tet][data-season-scope^=site]_&]:px-6 [html[data-season=tet][data-season-scope^=site]_&]:pt-6 [html[data-season=tet][data-season-scope^=site]_&]:pb-12"
      >
        {(["tl", "tr", "bl", "br"] as const).map((corner) => (
          <span
            key={corner}
            aria-hidden="true"
            className="hidden"
            data-season-deco="tet-corner"
            data-corner={corner}
          />
        ))}
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Đưa mã này cho nhân viên quét khi tới sân. Mã chỉ dùng được cho đơn này.
          </DialogDescription>
        </DialogHeader>

        {query.isPending && <CodeSkeleton />}

        {query.isError && (
          <div role="alert" className="flex flex-col items-center gap-3 py-4 text-center">
            <TriangleAlert className="size-8 text-destructive" aria-hidden="true" />
            <p className="text-sm">{myCodeErrorMessage(query.error)}</p>
            <Button variant="outline" className={TOUCH_TARGET} onClick={() => void query.refetch()}>
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        )}

        {code && <CodeBody bookingId={bookingId} code={code.code} expiresAt={code.expiresAt} />}
      </DialogContent>
    </Dialog>
  );
}

function CodeSkeleton() {
  return (
    <div role="status" className="flex flex-col items-center gap-3">
      <Skeleton className="size-64 rounded-lg" />
      <Skeleton className="h-4 w-48" />
      <span className="sr-only">Đang tạo mã check-in</span>
    </div>
  );
}

function CodeBody({
  bookingId,
  code,
  expiresAt,
}: {
  bookingId: number | null;
  code: string;
  expiresAt: string;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    qrDataUrl(code)
      .then((url) => {
        if (!cancelled) setImage(url);
      })
      .catch(() => {
        if (!cancelled) setImageFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("Đã sao chép mã check-in");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Không sao chép được, hãy bấm giữ vào mã để chọn và chép");
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Nền trắng cứng (không dùng token): máy quét cần nét đen trên nền trắng ở cả giao diện tối */}
      {/* Lớp bọc cho khung thiệp mùa Noel: trang trí CHỈ nằm ngoài hộp trắng (noel.css), hộp trắng và ảnh
          QR không đổi (BR-08). */}
      {/* Đệm mùa Noel (ẩn ngoài mùa): góc khung nhô 32 px ra ngoài hộp trắng, cần chừa chỗ để không đè mô
          tả phía trên và dòng hết hạn phía dưới. */}
      <span aria-hidden="true" data-season-part="noel" data-season-deco="qr-gap" />
      {/* Chủ đề Tết (ẩn ngoài mùa): đệm cho 4 góc mây cuộn nhô ra NGOÀI hộp trắng và triện "Xuân" bên dưới */}
      <span aria-hidden="true" className="hidden" data-season-deco="tet-gap" />
      <div className="relative" data-season-slot="qr-frame">
        <div className="rounded-lg bg-white p-2 ring-1 ring-black/10">
          {image ? (
            <Image
              src={image}
              {...tourAttr("checkin-qr-image")}
              alt={`Mã QR check-in ${bookingId === null ? "" : formatBookingCode(bookingId)}`.trim()}
              width={QR_SIZE_PX}
              height={QR_SIZE_PX}
              unoptimized
              className="size-64"
            />
          ) : (
            <div
              role={imageFailed ? "alert" : "status"}
              className="flex size-64 items-center justify-center p-4 text-center text-sm text-black"
            >
              {imageFailed
                ? "Không tạo được ảnh QR. Đọc mã chữ bên dưới cho nhân viên."
                : "Đang tạo ảnh QR…"}
            </div>
          )}
        </div>
        <span aria-hidden="true" className="hidden" data-season-deco="tet-seal" />
      </div>
      <span aria-hidden="true" className="hidden" data-season-deco="tet-gap" data-gap="bottom" />

      <span aria-hidden="true" data-season-part="noel" data-season-deco="qr-gap" />
      <p {...tourAttr("checkin-code-expiry")} className="text-sm text-muted-foreground">
        Dùng được đến {formatTime(expiresAt)} {formatWeekdayDate(vnDateOf(expiresAt))}
      </p>

      <div {...tourAttr("checkin-text-code")} className="flex w-full flex-col gap-2">
        <p className="text-xs text-muted-foreground">Mã chữ (khi camera không quét được)</p>
        <code
          data-testid="check-in-code-text"
          className="rounded-md bg-muted px-2 py-2 font-mono text-xs break-all select-all"
        >
          {code}
        </code>
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          onClick={() => void copy()}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? "Đã sao chép" : "Sao chép mã"}
        </Button>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Tăng độ sáng màn hình nếu máy quét khó đọc.
      </p>
    </div>
  );
}
