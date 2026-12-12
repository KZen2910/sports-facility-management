import Image from "next/image";
import {
  VENUE_PRIORITY_IMAGE_QUALITY,
  resolveVenueImage,
  venueImageIdentity,
  type ResolvedVenueImage,
  type VenueImageRef,
} from "@/lib/venue-images";
import { cn } from "@/lib/utils";
import { sportImage } from "../sport-image";
import { SportIllustration } from "./sport-illustration";

// Ảnh trang chi tiết cụm sân (ui-polish đợt 1b): ảnh bìa 16:10 lớn + bộ ảnh tối đa 4 ảnh xếp lưới 4
// cột nhỏ bên dưới. Server Component. Ảnh bìa thường là LCP của trang nên tải ngay (preload,
// fetchPriority high); bộ ảnh lazy. Không có ảnh bìa → minh hoạ SVG theo môn (cùng khung 16:10, không
// để khoảng trống); bộ ảnh rỗng → không render lưới.

/**
 * Bề ngang cột ảnh (khung công khai 1280px, lề 16px / 32px từ 1024px, cột ảnh 7/12 cạnh cột thông
 * tin 5/12, khoảng 32px): ~690px ở khung 1280px.
 */
export const COVER_SIZES =
  "(min-width: 1280px) 690px, (min-width: 1024px) 55vw, calc(100vw - 32px)";
/** Mỗi ảnh nhỏ = 1/4 cột ảnh trừ 3 khoảng 8px. */
export const GALLERY_SIZES = "(min-width: 1280px) 168px, (min-width: 1024px) 14vw, 25vw";

type VenuePhotosProps = {
  coverImage: VenueImageRef | null;
  gallery: readonly VenueImageRef[];
  /** Tên cụm: sinh alt cho ảnh tải lên không có mô tả (BR-07). */
  venueName: string;
  /** Môn đầu tiên của cụm: chọn minh hoạ khi không có ảnh bìa. */
  sportName: string | undefined;
  className?: string;
};

export function VenuePhotos({
  coverImage,
  gallery,
  venueName,
  sportName,
  className,
}: VenuePhotosProps) {
  const cover = resolveVenueImage(coverImage, { venueName });
  const coverId = coverImage === null ? null : venueImageIdentity(coverImage);
  // Ảnh không hiển thị được (URL lạ, key lạ) bị bỏ khỏi lưới, không để ô trống (AC-03.4); alt theo vị trí đã lưu
  const photos = gallery
    .map((ref, i) => ({ ref, image: resolveVenueImage(ref, { venueName, index: i + 1 }) }))
    .filter(
      (p): p is { ref: VenueImageRef; image: ResolvedVenueImage } =>
        p.image !== null && venueImageIdentity(p.ref) !== coverId,
    );

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      {/* Lớp bọc ngoài khung ảnh (đang overflow-hidden) cho mũ Santa lớn của chủ đề Noel: mũ tràn ra
          ngoài khung nên không đặt trong khung. Cùng kích thước với khung ảnh, không đổi bố cục. */}
      <div className="relative" data-season-slot="venue-hero-hat">
        {cover ? (
          <div
            className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border bg-muted"
            data-cover="photo"
            data-season-slot="venue-hero-cover"
          >
            <Image
              src={cover.src}
              alt={cover.alt}
              fill
              sizes={COVER_SIZES}
              quality={VENUE_PRIORITY_IMAGE_QUALITY}
              preload
              fetchPriority="high"
              loading="eager"
              className="object-cover"
            />
          </div>
        ) : (
          <CoverIllustration sportName={sportName} />
        )}
      </div>
      {photos.length > 0 && (
        <ul aria-label="Bộ ảnh cụm sân" className="grid grid-cols-4 gap-2">
          {photos.map(({ ref, image }) => (
            <li
              key={venueImageIdentity(ref)}
              className="relative aspect-[16/10] overflow-hidden rounded-lg border bg-muted"
            >
              <Image
                src={image.src}
                alt={image.alt}
                fill
                sizes={GALLERY_SIZES}
                loading="lazy"
                className="object-cover"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CoverIllustration({ sportName }: { sportName: string | undefined }) {
  const image = sportImage(sportName);
  return (
    <div
      className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border bg-muted"
      data-cover="illustration"
      data-season-slot="venue-hero-cover"
    >
      <SportIllustration
        imageKey={image.key}
        label={image.alt}
        className="size-full"
        preserveAspectRatio="xMidYMid slice"
      />
    </div>
  );
}
