import Image from "next/image";
import { ZoomIn } from "lucide-react";
import {
  VENUE_PRIORITY_IMAGE_QUALITY,
  resolveVenueImage,
  venueImageIdentity,
  type ResolvedVenueImage,
  type VenueImageRef,
} from "@/lib/venue-images";
import { cn } from "@/lib/utils";
import { coupletPairForSlug } from "@/lib/tet-couplets";
import { SeasonInline } from "@/components/theme/season-inline";
import { sportImage } from "../sport-image";
import { SportIllustration } from "./sport-illustration";
import { PhotoButton, VenuePhotoViewer } from "./venue-photo-viewer";

// Ảnh trang chi tiết cụm sân (ui-polish đợt 1b): ảnh bìa 16:10 lớn + bộ ảnh tối đa 4 ảnh xếp lưới 4
// cột nhỏ bên dưới. Server Component. Ảnh bìa thường là LCP của trang nên tải ngay (preload,
// fetchPriority high); bộ ảnh lazy. Không có ảnh bìa → minh hoạ SVG theo môn (cùng khung 16:10, không
// để khoảng trống); bộ ảnh rỗng → không render lưới.
// venue-lightbox: mỗi ảnh thật được bọc trong PhotoButton (Client nhỏ nhận ảnh server làm children) để mở khung
// xem phóng to; file này VẪN là Server Component (ISR 300 s, SEO không đổi). Minh hoạ SVG không có nút.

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
  /** Slug cụm: chọn cặp câu đối Tết ổn định theo cụm (chỉ hiện khi Tết từ mức Cả trang). */
  slug: string;
  /** Môn đầu tiên của cụm: chọn minh hoạ khi không có ảnh bìa. */
  sportName: string | undefined;
  className?: string;
};

export function VenuePhotos({
  coverImage,
  gallery,
  venueName,
  slug,
  sportName,
  className,
}: VenuePhotosProps) {
  const couplets = coupletPairForSlug(slug);
  const cover = resolveVenueImage(coverImage, { venueName });
  const coverId = coverImage === null ? null : venueImageIdentity(coverImage);
  // Ảnh không hiển thị được (URL lạ, key lạ) bị bỏ khỏi lưới, không để ô trống (AC-03.4); alt theo vị trí đã lưu
  const photos = gallery
    .map((ref, i) => ({ ref, image: resolveVenueImage(ref, { venueName, index: i + 1 }) }))
    .filter(
      (p): p is { ref: VenueImageRef; image: ResolvedVenueImage } =>
        p.image !== null && venueImageIdentity(p.ref) !== coverId,
    );

  // Danh sách ảnh của khung xem (BR-01): đúng thứ tự và bộ lọc đang hiển thị; tối đa 5 (1 bìa + 4)
  const slides: ResolvedVenueImage[] = [...(cover ? [cover] : []), ...photos.map((p) => p.image)];
  const offset = cover ? 1 : 0; // ảnh nhỏ thứ i mở ở chỉ số offset + i

  const content = (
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
            <PhotoButton index={0} label={`Xem ảnh lớn: ${cover.alt}`}>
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
              {/* Góc dưới phải: tránh mũ Noel (trên trái) và tuyết đọng (trên phải). Nằm trong nút nên bấm vào cũng mở */}
              <span
                aria-hidden
                className="pointer-events-none absolute right-2 bottom-2 grid size-9 place-items-center rounded-full bg-black/55 text-white"
              >
                <ZoomIn className="size-4" />
              </span>
            </PhotoButton>
            {/* Câu đối Tết: SAU nút ảnh, pointer-events none nên bấm xuyên vẫn mở khung xem */}
            <SeasonInline kind="couplet" pair={couplets} />
          </div>
        ) : (
          <CoverIllustration sportName={sportName} couplets={couplets} />
        )}
      </div>
      {photos.length > 0 && (
        <ul aria-label="Bộ ảnh cụm sân" className="grid grid-cols-4 gap-2">
          {photos.map(({ ref, image }, i) => (
            <li
              key={venueImageIdentity(ref)}
              className="relative aspect-[16/10] overflow-hidden rounded-lg border bg-muted"
            >
              <PhotoButton
                index={offset + i}
                label={`Xem ảnh lớn: ${image.alt}`}
                className="[&_img]:duration-200 hover:[&_img]:scale-[1.03] [&_img]:motion-safe:transition-[scale]"
              >
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  sizes={GALLERY_SIZES}
                  loading="lazy"
                  className="object-cover"
                />
              </PhotoButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return slides.length > 0 ? (
    <VenuePhotoViewer images={slides.map(({ src, alt }) => ({ src, alt }))} venueName={venueName}>
      {content}
    </VenuePhotoViewer>
  ) : (
    content
  );
}

function CoverIllustration({
  sportName,
  couplets,
}: {
  sportName: string | undefined;
  couplets: ReturnType<typeof coupletPairForSlug>;
}) {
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
      <SeasonInline kind="couplet" pair={couplets} />
    </div>
  );
}
