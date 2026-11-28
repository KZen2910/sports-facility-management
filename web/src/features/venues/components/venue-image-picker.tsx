"use client";

import Image from "next/image";
import { Check, ImageOff } from "lucide-react";
import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import {
  MAX_GALLERY_IMAGES,
  VENUE_IMAGES,
  venueImageSrc,
  type VenueImage,
  type VenueImages,
} from "@/lib/venue-images";
import { cn } from "@/lib/utils";
import { isGalleryFull, selectCover, toggleGalleryImage } from "../image-picker";

// Bộ chọn ảnh cụm sân từ thư viện 15 ảnh (ui-polish đợt 1b). Không tải ảnh lên.
// - Ảnh bìa: nhóm radio gốc (phím mũi tên đổi lựa chọn, Tab ra khỏi nhóm), có lựa chọn "Không dùng".
// - Bộ ảnh: checkbox gốc, tối đa 4; ảnh đang là ảnh bìa bị khoá; đủ 4 ảnh thì các ảnh chưa chọn bị
//   khoá kèm câu hướng dẫn.
// Trạng thái đã chọn hiện bằng viền + dấu tích + chữ "Đã chọn"/"Ảnh bìa" (không chỉ bằng màu).

/** Ô ảnh nhỏ: 3 cột trên điện thoại, 4 cột từ 640px, 5 cột từ 1024px (form rộng tối đa 672px). */
const THUMB_SIZES = "(min-width: 1024px) 128px, (min-width: 640px) 25vw, 33vw";
const GRID = "grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5";

type ErrorMessage = { message?: string } | undefined;

type VenueImagePickerProps = {
  value: VenueImages;
  onChange: (value: VenueImages) => void;
  coverError?: ErrorMessage;
  galleryError?: ErrorMessage;
  disabled?: boolean;
};

export function VenueImagePicker({
  value,
  onChange,
  coverError,
  galleryError,
  disabled = false,
}: VenueImagePickerProps) {
  const full = isGalleryFull(value.gallery);
  return (
    <div className="flex flex-col gap-6">
      <FieldSet
        aria-describedby="venue-cover-desc venue-cover-error"
        aria-invalid={coverError?.message ? true : undefined}
        disabled={disabled}
      >
        <FieldLegend>Ảnh bìa</FieldLegend>
        <FieldDescription id="venue-cover-desc" className="-mt-3">
          Hiện trên thẻ cụm sân và đầu trang chi tiết. Không chọn thì dùng hình minh hoạ theo môn.
        </FieldDescription>
        <div className={GRID}>
          <Tile
            type="radio"
            name="venue-cover"
            value=""
            checked={value.coverImage === null}
            onChange={() => onChange(selectCover(value, null))}
            badge="Đã chọn"
          >
            <span className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 bg-muted px-1 text-center text-xs text-muted-foreground">
              <ImageOff className="size-4" aria-hidden="true" />
              Không dùng ảnh bìa
            </span>
          </Tile>
          {VENUE_IMAGES.map((image) => (
            <Tile
              key={image.key}
              type="radio"
              name="venue-cover"
              value={image.key}
              checked={value.coverImage === image.key}
              onChange={() => onChange(selectCover(value, image.key))}
              badge="Ảnh bìa"
            >
              <Thumb image={image} />
            </Tile>
          ))}
        </div>
        <FieldError id="venue-cover-error" errors={[coverError]} />
      </FieldSet>

      <FieldSet
        aria-describedby="venue-gallery-desc venue-gallery-count venue-gallery-error"
        aria-invalid={galleryError?.message ? true : undefined}
        disabled={disabled}
      >
        <FieldLegend>Bộ ảnh (không bắt buộc)</FieldLegend>
        <FieldDescription id="venue-gallery-desc" className="-mt-3">
          Tối đa {MAX_GALLERY_IMAGES} ảnh, hiện dưới ảnh bìa ở trang chi tiết. Ảnh bìa không chọn
          lại được ở đây.
        </FieldDescription>
        <p id="venue-gallery-count" role="status" className="-mt-2 text-sm font-medium">
          Đã chọn {value.gallery.length}/{MAX_GALLERY_IMAGES} ảnh
          {full && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · Bỏ chọn một ảnh để chọn ảnh khác
            </span>
          )}
        </p>
        <div className={GRID}>
          {VENUE_IMAGES.map((image) => {
            const checked = value.gallery.includes(image.key);
            const isCover = value.coverImage === image.key;
            return (
              <Tile
                key={image.key}
                type="checkbox"
                name="venue-gallery"
                value={image.key}
                checked={checked}
                // Ảnh bìa và ảnh chưa chọn khi đã đủ 4 ảnh: khoá (vẫn hiện để người dùng hiểu lý do)
                disabled={isCover || (!checked && full)}
                note={isCover ? "Đang là ảnh bìa" : undefined}
                onChange={() => onChange(toggleGalleryImage(value, image.key))}
                badge="Đã chọn"
              >
                <Thumb image={image} />
              </Tile>
            );
          })}
        </div>
        <FieldError id="venue-gallery-error" errors={[galleryError]} />
      </FieldSet>
    </div>
  );
}

function Thumb({ image }: { image: VenueImage }) {
  return (
    <span className="relative block aspect-[16/10] w-full bg-muted">
      <Image
        src={venueImageSrc(image.key)}
        alt={image.alt}
        fill
        sizes={THUMB_SIZES}
        loading="lazy"
        className="object-cover"
      />
    </span>
  );
}

type TileProps = {
  type: "radio" | "checkbox";
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  /** Chữ hiện khi ô đang được chọn (không chỉ báo bằng màu). */
  badge: string;
  /** Lý do ô bị khoá, hiện đè lên ảnh. */
  note?: string;
  onChange: () => void;
  children: React.ReactNode;
};

/**
 * Một ô chọn: input gốc ẩn bằng sr-only (vẫn nhận Tab / phím cách / mũi tên), label bọc ảnh nên tên
 * đọc được của ô là `alt` của ảnh. Viền dày + vòng focus theo trạng thái của input (has-[]).
 */
function Tile({
  type,
  name,
  value,
  checked,
  disabled = false,
  badge,
  note,
  onChange,
  children,
}: TileProps) {
  return (
    <label
      className={cn(
        "relative block cursor-pointer overflow-hidden rounded-lg border-2 border-transparent ring-offset-2 ring-offset-background transition-[border-color]",
        "hover:border-primary/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        "has-[:checked]:border-primary",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:hover:border-transparent",
      )}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span className={cn("block", disabled && !checked && "opacity-45")}>{children}</span>
      {checked && (
        <span className="absolute top-1 left-1 inline-flex items-center gap-0.5 rounded-sm bg-primary px-1 py-0.5 text-[11px] leading-none font-semibold text-primary-foreground shadow-sm">
          <Check className="size-3" aria-hidden="true" />
          {badge}
        </span>
      )}
      {note && (
        <span className="absolute inset-x-0 bottom-0 bg-foreground/80 px-1 py-0.5 text-center text-[11px] leading-tight text-background">
          {note}
        </span>
      )}
    </label>
  );
}
