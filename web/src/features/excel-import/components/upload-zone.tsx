"use client";

import { useId, useState, type DragEvent, type RefObject } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { IMPORT_FILE_EXTENSION, MAX_FILE_BYTES, MIB } from "../constants";

// Vùng chọn file (design 5.1, ui-design UploadZone): <label> "Chọn file" gắn với <input type="file"
// accept=".xlsx"> ẩn bằng sr-only (Tab tới, Enter / Space mở hộp chọn), kéo thả một file. Đang đọc:
// aria-busy, input và nút khoá (QA-1: không chọn file khác giữa chừng).

export const UPLOAD_HINT = `Chỉ nhận file ${IMPORT_FILE_EXTENSION} theo mẫu · tối đa ${MAX_FILE_BYTES / MIB} MB`;

type Props = {
  reading: boolean;
  /** Khoá hẳn (đang tải cụm, đang ghi). */
  disabled?: boolean;
  fileName?: string;
  onFile: (file: File) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Trả false để chặn mở hộp chọn file (ví dụ hỏi bỏ bản xem trước trước). */
  onBeforePick?: () => boolean;
};

export function UploadZone({
  reading,
  disabled = false,
  fileName,
  onFile,
  inputRef,
  onBeforePick,
}: Props) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const [dragging, setDragging] = useState(false);
  const locked = reading || disabled;

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (locked) return;
    const [first] = Array.from(event.dataTransfer.files);
    if (first) onFile(first);
  };

  return (
    <div
      aria-busy={reading}
      onDragOver={(event) => {
        event.preventDefault();
        if (!locked) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-dragging={dragging || undefined}
      className={cn(
        "flex flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed border-ring px-4 py-6 text-center has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
        (reading || dragging) && "bg-muted",
        dragging && "border-primary",
      )}
    >
      {reading ? (
        <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden="true" />
      ) : (
        <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
      )}
      {reading ? (
        <>
          <p className="text-sm font-medium">Đang đọc file…</p>
          {fileName && (
            <p className="max-w-full text-sm break-all text-muted-foreground">{fileName}</p>
          )}
        </>
      ) : (
        <>
          <p className="text-sm font-medium">Kéo thả file .xlsx vào đây</p>
          <p className="text-sm text-muted-foreground">hoặc</p>
        </>
      )}
      <Button
        asChild
        variant="outline"
        className={cn("h-11 min-w-32 cursor-pointer", locked && "pointer-events-none opacity-50")}
      >
        <label htmlFor={inputId}>Chọn file</label>
      </Button>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept={IMPORT_FILE_EXTENSION}
        className="sr-only"
        disabled={locked}
        aria-describedby={hintId}
        onClick={(event) => {
          if (onBeforePick && !onBeforePick()) event.preventDefault();
        }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cho phép chọn lại đúng file đó lần sau (sau khi sửa trong Excel)
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {UPLOAD_HINT}
      </p>
    </div>
  );
}
