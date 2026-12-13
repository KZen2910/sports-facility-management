"use client";

import Image from "next/image";
import { useRef, useState, type DragEvent } from "react";
import {
  DndContext,
  MouseSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  ImagePlus,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { isRetryableMediaError, mediaErrorMessageFor } from "@/lib/error-messages";
import { MAX_ALT_LENGTH, VENUE_IMAGE_MESSAGES } from "@/lib/validation/venues";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { isAllowedMediaUrl, venueImage, venueImageSrc } from "@/lib/venue-images";
import type { VenueImagesController } from "../hooks/use-venue-images";
import { MAX_IMAGES, countImages, isUploadItem, type ImageItem } from "../image-list";
import type { MediaStatus } from "../types";
import { TOUCH_BUTTON } from "./shared";
import { VenueImagePicker } from "./venue-image-picker";

// Phần "Ảnh cụm sân" của form (media-upload design 4.2, 4.3): MỘT danh sách chung gồm ảnh bìa + bộ ảnh,
// trộn ảnh tải lên và ảnh mẫu. Sắp xếp bằng nút Đưa lên / Đưa xuống (điện thoại, bàn phím) hoặc kéo thả
// bằng chuột (dnd-kit, chỉ máy tính). Nguồn ảnh hiện bằng chữ. Chưa lưu gì lên cụm cho tới khi bấm Lưu.

/** Câu hiện khi vùng tải ảnh bị khoá, theo `reason` của GET /api/admin/media/status. */
export const UPLOAD_BLOCKED_MESSAGES = {
  DISABLED: "Chức năng tải ảnh chưa được bật",
  DEMO_READONLY: "Tài khoản demo không được thực hiện thao tác này",
} as const;

export const UPLOAD_HINT = "JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 800×500 px";
export const EMPTY_MESSAGE = "Chưa có ảnh. Kéo thả ảnh vào đây, chọn ảnh từ máy hoặc chọn ảnh mẫu";
export const STATUS_ERROR_MESSAGE = "Không kiểm tra được chức năng tải ảnh";
export const SAVING_BLOCKED_MESSAGE = "Đang tải ảnh, vui lòng chờ";

const TILE_SIZES = "(min-width: 640px) 320px, calc(100vw - 64px)";
const ICON_BUTTON = "size-11 lg:size-9";

export type MediaStatusQuery = {
  isPending: boolean;
  isError: boolean;
  data: MediaStatus | undefined;
  refetch: () => unknown;
};

type ErrorMessage = { message?: string } | undefined;

type VenueMediaFieldProps = {
  media: VenueImagesController;
  status: MediaStatusQuery;
  /** Lỗi từ form (Zod / 400 của API) gắn vào phần ảnh. */
  errors?: ErrorMessage[];
};

export function VenueMediaField({ media, status, errors = [] }: VenueMediaFieldProps) {
  const { list, notice, announcement, actions } = media;
  const total = countImages(list);
  const full = total >= MAX_IMAGES;
  const selectedKeys = new Set(
    [list.cover, ...list.gallery].flatMap((item) =>
      item && item.source === "library" ? [item.key] : [],
    ),
  );
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = list.gallery.findIndex((item) => item.uid === active.id);
    const to = list.gallery.findIndex((item) => item.uid === over.id);
    if (from >= 0 && to >= 0) actions.reorder(from, to);
  };

  return (
    <FieldSet aria-describedby="venue-media-desc venue-media-count">
      <FieldLegend>Ảnh cụm sân</FieldLegend>
      <FieldDescription id="venue-media-desc" className="-mt-3">
        Ảnh bìa hiện trên thẻ cụm sân và đầu trang chi tiết; tối đa {MAX_IMAGES - 1} ảnh trong bộ
        ảnh. Không có ảnh bìa thì dùng hình minh hoạ theo môn. Ảnh chỉ được lưu vào cụm khi bấm
        &quot;Lưu&quot;.
      </FieldDescription>

      <Dropzone status={status} onFiles={actions.addFiles} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <VenueImagePicker selectedKeys={selectedKeys} full={full} onPick={actions.addLibrary} />
        <p id="venue-media-count" className="text-sm font-medium tabular-nums">
          {total}/{MAX_IMAGES} ảnh
        </p>
      </div>

      {notice && (
        <p
          role="status"
          className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {total === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {EMPTY_MESSAGE}
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={list.gallery.map((item) => item.uid)}
            strategy={rectSortingStrategy}
          >
            <ul aria-label="Danh sách ảnh cụm sân" className="grid gap-4 sm:grid-cols-2">
              {list.cover && (
                <li className="min-w-0">
                  <ImageTile item={list.cover} isCover actions={actions} />
                </li>
              )}
              {list.gallery.map((item, index) => (
                <SortableTile
                  key={item.uid}
                  item={item}
                  position={index + 1}
                  isFirst={index === 0}
                  isLast={index === list.gallery.length - 1}
                  actions={actions}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <FieldError errors={errors} />
    </FieldSet>
  );
}

/** Skeleton cho phần ảnh khi dữ liệu cụm đang tải (5 ô 16:10, AC-05.1). */
export function VenueMediaSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-20 w-full" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="aspect-[16/10] w-full" />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Vùng tải ảnh

function Dropzone({
  status,
  onFiles,
}: {
  status: MediaStatusQuery;
  onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (status.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">Đang kiểm tra chức năng tải ảnh</span>
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const blocked = status.isError
    ? STATUS_ERROR_MESSAGE
    : status.data && !status.data.uploadEnabled
      ? UPLOAD_BLOCKED_MESSAGES[status.data.reason ?? "DISABLED"]
      : null;
  const disabled = blocked !== null;

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setOver(false);
    if (disabled) return;
    onFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <div className="flex flex-col gap-2">
      <FieldLabel
        htmlFor="venue-media-input"
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-4 text-center text-sm font-normal",
          "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
          disabled
            ? "cursor-not-allowed bg-muted/50 text-muted-foreground"
            : "cursor-pointer hover:border-primary/60",
          over && "border-primary bg-primary/5",
        )}
      >
        <ImagePlus className="size-6" aria-hidden="true" />
        <span className="font-medium">Chọn ảnh từ máy hoặc kéo thả vào đây</span>
        <input
          ref={input}
          id="venue-media-input"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled}
          aria-describedby={blocked ? "venue-media-hint venue-media-blocked" : "venue-media-hint"}
          className="sr-only"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            // Cho phép chọn lại đúng file vừa chọn (ví dụ sau khi gỡ)
            event.target.value = "";
            onFiles(files);
          }}
        />
      </FieldLabel>
      <p id="venue-media-hint" className="text-sm text-muted-foreground">
        {UPLOAD_HINT}
      </p>
      {blocked && (
        <div
          id="venue-media-blocked"
          role="status"
          className="flex flex-wrap items-center gap-3 text-sm text-amber-700 dark:text-amber-400"
        >
          <span className="flex items-center gap-2">
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            {blocked}
          </span>
          {status.isError && (
            <Button
              type="button"
              variant="outline"
              className={TOUCH_BUTTON}
              onClick={() => void status.refetch()}
            >
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Ô ảnh

type Actions = VenueImagesController["actions"];

function SortableTile({
  item,
  position,
  isFirst,
  isLast,
  actions,
}: {
  item: ImageItem;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  actions: Actions;
}) {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: item.uid });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("min-w-0", isDragging && "relative z-10 opacity-80")}
    >
      <ImageTile
        item={item}
        position={position}
        isFirst={isFirst}
        isLast={isLast}
        actions={actions}
        handle={
          // Tay nắm chỉ cho chuột (máy tính); bàn phím và điện thoại dùng nút Đưa lên / Đưa xuống
          <span
            ref={setActivatorNodeRef}
            {...listeners}
            aria-hidden="true"
            className="hidden size-9 cursor-grab touch-none items-center justify-center rounded-md bg-background/90 text-muted-foreground shadow-sm active:cursor-grabbing md:inline-flex"
          >
            <GripVertical className="size-4" />
          </span>
        }
      />
    </li>
  );
}

function ImageTile({
  item,
  isCover = false,
  position,
  isFirst = false,
  isLast = false,
  actions,
  handle,
}: {
  item: ImageItem;
  isCover?: boolean;
  position?: number;
  isFirst?: boolean;
  isLast?: boolean;
  actions: Actions;
  handle?: React.ReactNode;
}) {
  const upload = isUploadItem(item) ? item : null;
  const label = isCover ? "Ảnh bìa" : `Ảnh ${position}`;
  const ready = !upload || upload.status === "done";
  const altTooLong = upload !== null && upload.alt.length > MAX_ALT_LENGTH;

  return (
    <div className="flex flex-col gap-2 rounded-xl border p-2">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-muted">
        <TileImage item={item} />
        <span
          className={cn(
            "absolute top-1.5 left-1.5 rounded-sm px-1.5 py-0.5 text-xs leading-none font-semibold shadow-sm",
            isCover ? "bg-primary text-primary-foreground" : "bg-background/90 text-foreground",
          )}
        >
          {label}
        </span>
        <span className="absolute bottom-1.5 left-1.5 rounded-sm bg-background/90 px-1.5 py-0.5 text-xs leading-none text-foreground shadow-sm">
          {item.source === "upload" ? "Ảnh tải lên" : "Ảnh mẫu"}
        </span>
        {handle && <span className="absolute top-1.5 right-1.5">{handle}</span>}
        {upload?.status === "uploading" && (
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-background/85 p-2">
            <div
              role="progressbar"
              aria-label={`Đang tải ảnh ${upload.fileName}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={upload.progress}
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-primary transition-[width]"
                style={{ width: `${upload.progress}%` }}
              />
            </div>
            <span className="text-xs tabular-nums">Đang tải {upload.progress}%</span>
          </div>
        )}
      </div>

      {upload?.status === "error" && (
        <div role="alert" className="flex flex-col gap-2 text-sm text-destructive">
          <p>{mediaErrorMessageFor(upload.errorCode)}</p>
          {isRetryableMediaError(upload.errorCode) && (
            <Button
              type="button"
              variant="outline"
              className={cn(TOUCH_BUTTON, "self-start")}
              onClick={() => actions.retry(item.uid)}
            >
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          )}
        </div>
      )}

      {upload && upload.status !== "error" && (
        <div className="flex flex-col gap-1">
          <FieldLabel htmlFor={`venue-image-alt-${item.uid}`} className="text-xs">
            Mô tả ảnh (không bắt buộc)
          </FieldLabel>
          <Input
            id={`venue-image-alt-${item.uid}`}
            className={TOUCH_TARGET}
            maxLength={MAX_ALT_LENGTH}
            value={upload.alt}
            aria-invalid={altTooLong || undefined}
            aria-describedby={altTooLong ? `venue-image-alt-${item.uid}-error` : undefined}
            onChange={(event) => actions.setAlt(item.uid, event.target.value)}
          />
          {altTooLong && (
            <p
              id={`venue-image-alt-${item.uid}-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {VENUE_IMAGE_MESSAGES.altLength}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isCover && (
          <Button
            type="button"
            variant="outline"
            className={TOUCH_BUTTON}
            disabled={!ready}
            onClick={() => actions.setCover(item.uid)}
          >
            Đặt làm ảnh bìa
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1">
          {!isCover && (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={ICON_BUTTON}
                aria-label="Đưa lên"
                disabled={isFirst}
                onClick={() => actions.move(item.uid, -1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={ICON_BUTTON}
                aria-label="Đưa xuống"
                disabled={isLast}
                onClick={() => actions.move(item.uid, 1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={ICON_BUTTON}
            aria-label="Gỡ ảnh"
            onClick={() => actions.remove(item.uid)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Hình trong ô: ảnh mẫu / ảnh tải lên đã xong (next/image) hoặc xem trước tức thì (blob) khi đang tải.
 * Không dùng `resolveVenueImage`: hàm đó chỉ biết key thư viện / URL đã lưu, còn ô này có thể đang giữ
 * blob xem trước chưa có URL.
 */
function TileImage({ item }: { item: ImageItem }) {
  if (item.source === "library") {
    const image = venueImage(item.key);
    if (!image) return <Placeholder text="Ảnh mẫu không còn trong thư viện" />;
    return (
      <Image
        src={venueImageSrc(image.key)}
        alt={image.alt}
        fill
        sizes={TILE_SIZES}
        loading="lazy"
        className="object-cover"
      />
    );
  }
  const alt = item.alt.trim() || `Ảnh tải lên${item.fileName ? ` ${item.fileName}` : ""}`;
  const src =
    item.status === "done" && item.url && isAllowedMediaUrl(item.url) ? item.url : item.previewUrl;
  if (!src)
    return <Placeholder text={item.status === "error" ? "Không tải được ảnh" : "Ảnh đã tải lên"} />;
  return (
    <Image src={src} alt={alt} fill sizes={TILE_SIZES} loading="lazy" className="object-cover" />
  );
}

function Placeholder({ text }: { text: string }) {
  return (
    <span className="flex size-full items-center justify-center px-2 text-center text-xs text-muted-foreground">
      {text}
    </span>
  );
}
