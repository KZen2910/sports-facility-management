"use client";

import Image from "next/image";
import { Check, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  VENUE_IMAGES,
  VENUE_IMAGE_SPORT_LABELS,
  venueImageSrc,
  type VenueImageSport,
} from "@/lib/venue-images";
import { cn } from "@/lib/utils";
import { TOUCH_BUTTON } from "./shared";

// Bộ chọn ảnh mẫu (thư viện 15 ảnh) ở chế độ CHỌN MỘT: bấm một ảnh là thêm vào danh sách chung của form
// (media-upload AC-02.5); ảnh đã có trong danh sách bị khoá, danh sách đủ ảnh thì khoá hết. Hộp thoại
// mở được cả khi tải ảnh lên bị khoá (BR-09). Trạng thái "Đã chọn" hiện bằng chữ, không chỉ bằng màu.

const THUMB_SIZES = "(min-width: 640px) 140px, 30vw";
const SPORTS: VenueImageSport[] = ["football", "pickleball", "badminton"];

type VenueImagePickerProps = {
  /** Key ảnh mẫu đang có trong danh sách. */
  selectedKeys: ReadonlySet<string>;
  /** Danh sách đã đủ 1 bìa + 4 ảnh. */
  full: boolean;
  onPick: (key: string) => void;
};

export function VenueImagePicker({ selectedKeys, full, onPick }: VenueImagePickerProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={TOUCH_BUTTON}>
          <Images aria-hidden="true" />
          Chọn ảnh mẫu
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Chọn ảnh mẫu</DialogTitle>
          <DialogDescription>
            Bấm một ảnh để thêm vào danh sách. Có thể chọn nhiều ảnh, đóng hộp thoại khi xong.
            {full && " Danh sách đã đủ ảnh, hãy gỡ bớt một ảnh trước."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {SPORTS.map((sport) => (
            <section key={sport} aria-label={VENUE_IMAGE_SPORT_LABELS[sport]}>
              <h3 className="mb-2 text-sm font-semibold">{VENUE_IMAGE_SPORT_LABELS[sport]}</h3>
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {VENUE_IMAGES.filter((image) => image.sport === sport).map((image) => {
                  const selected = selectedKeys.has(image.key);
                  return (
                    <li key={image.key}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        disabled={selected || full}
                        onClick={() => onPick(image.key)}
                        className={cn(
                          "relative block w-full overflow-hidden rounded-lg border-2 border-transparent outline-none hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed",
                          selected && "border-primary",
                        )}
                      >
                        <span
                          className={cn(
                            "relative block aspect-[16/10] w-full bg-muted",
                            !selected && full && "opacity-45",
                          )}
                        >
                          <Image
                            src={venueImageSrc(image.key)}
                            alt={image.alt}
                            fill
                            sizes={THUMB_SIZES}
                            loading="lazy"
                            className="object-cover"
                          />
                        </span>
                        {selected && (
                          <span className="absolute top-1 left-1 inline-flex items-center gap-0.5 rounded-sm bg-primary px-1 py-0.5 text-[11px] leading-none font-semibold text-primary-foreground shadow-sm">
                            <Check className="size-3" aria-hidden="true" />
                            Đã chọn
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
