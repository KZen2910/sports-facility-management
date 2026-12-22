import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Dumbbell, Goal, Volleyball } from "lucide-react";
import { FeaturedVenues } from "@/features/browse/components/featured-venues";
import { PitchLines } from "@/features/browse/components/pitch-lines";
import { SearchForm } from "@/features/browse/components/search-form";
import { getSports } from "@/features/browse/server";
import { normalizeSportName } from "@/features/browse/sport-image";
import type { PublicSport } from "@/features/browse/types";
import { siteConfig } from "@/lib/site";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { RevealObserver } from "@/components/layout/reveal-observer";
import { cn } from "@/lib/utils";
import { SeasonInline } from "@/components/theme/season-inline";
import "./home-tet.css";

// Trang chủ (design venue-browse 4.2, Figma trang-chu). Không ISR: CI build không có API (TL-3) nên
// render mỗi request, dữ liệu API nằm trong data cache của Next (môn 5 phút, cụm nổi bật 60 giây).
// Cụm nổi bật KHÔNG bọc Suspense (BUG-02, BUG-03): thẻ có sẵn trong HTML ban đầu (tắt JS vẫn thấy) và
// ảnh LCP (thẻ đầu) được trình duyệt tải ngay, không chờ đoạn stream sau. Dữ liệu nằm trong data
// cache nên trang không chờ API thật trừ lần đầu sau khởi động.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online` },
  description: siteConfig.description,
  alternates: { canonical: "/" },
};

/** Dòng phụ cố định; đợt 3 thay bằng số khung giờ trống thật từ API. */
const HERO_SUBTITLE = "Xem giờ trống bóng đá mini, pickleball, cầu lông và đặt sân trong một phút.";

const SPORT_CARDS = [
  {
    name: "Bóng đá mini",
    description: "Sân 5 và 7 người, cỏ nhân tạo, có đèn đá tối.",
    icon: Goal,
  },
  {
    name: "Pickleball",
    description: "Sân tiêu chuẩn, đặt theo giờ cho nhóm 2–4 người.",
    icon: Volleyball,
  },
  {
    name: "Cầu lông",
    description: "Sân trong nhà, thảm chuyên dụng, đặt định kỳ hằng tuần.",
    icon: Dumbbell,
  },
] as const;

/** Ô chọn môn khi /api/sports lỗi: chỉ còn "Tất cả môn", không chặn tìm (design 4.2). */
async function loadSports(): Promise<PublicSport[]> {
  try {
    return await getSports();
  } catch {
    return [];
  }
}

/** Thẻ môn → /venues?sport=<id>, id khớp theo tên môn (TL-5); không khớp → /venues. */
const sportHref = (name: string, sports: readonly PublicSport[]): string => {
  const key = normalizeSportName(name);
  const sport = sports.find((s) => normalizeSportName(s.name) === key);
  return sport ? `/venues?sport=${sport.id}` : "/venues";
};

/**
 * Cảnh Hero mùa Noel (noel-nang-cao, ADR-0026): phần tử RỖNG chỉ để CSS vẽ (noel.css); ngoài mùa
 * bị ẩn bởi [data-season-part] trong globals.css. Hai nhóm Sáng / Tối chồng nhau, CSS chọn nhóm theo
 * html.dark nên khung hình đầu đã đúng cảnh, không cần JS.
 */
function HeroScenePieces() {
  return (
    <>
      <span data-season-deco="hero-day">
        <span data-season-deco="hero-sun" />
        <span data-season-deco="hero-tree-day" />
      </span>
      <span data-season-deco="hero-night">
        <span data-season-deco="hero-moon" />
        <span data-season-deco="hero-tree-night" />
        <span data-season-deco="hero-lights" />
      </span>
    </>
  );
}

export default async function HomePage() {
  const sports = await loadSports();

  return (
    <div className="flex flex-col gap-10 pb-10 lg:gap-14 lg:pb-14">
      <RevealObserver />
      <SeasonInline kind="margin" />
      {/*
        Hero "vạch sân" (design-direction mục 4): nền mặt sân, khung sân nét phấn. Desktop: ô tìm nằm
        đúng vòng tròn giữa (lưới 3 hàng 1fr / auto / 1fr giữ ô tìm ở giữa khối). Mobile: vạch sân thu
        thành dải hẹp phía trên ô tìm. Chuyển động duy nhất: vẽ nét ~600ms rồi hiện ô tìm (tắt khi
        prefers-reduced-motion).
      */}
      <section
        aria-labelledby="hero-title"
        data-season-slot="hero"
        className="relative isolate overflow-hidden bg-turf"
      >
        {/* Cảnh Hero Tết (tet-theme FE-12): div rỗng, hình SVG chỉ được chèn sau load + lúc rảnh khi Tết từ mức
            Cả trang; ngoài mùa không có gì. Nền gradient của Hero Tết có từ lần vẽ đầu (home-tet.css). */}
        <SeasonInline kind="hero" className="absolute inset-0 -z-10" />
        {/* Pill chủ đề Noel (từ mức Cả trang, không ghi năm): tuyệt đối trong khoảng đệm trên của Hero nên
            không đẩy h1; ẩn mặc định bằng globals.css ([data-season-part]). */}
        <span
          aria-hidden="true"
          data-season-part="noel"
          className="absolute top-2 left-4 z-10 rounded-full bg-[var(--season-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--season-accent-soft-fg)] lg:top-5 lg:left-16"
        >
          Mùa Giáng Sinh
        </span>
        {/* Cảnh lớn (>= lg): đặt TRƯỚC PitchLines để vạch sân vẽ đè lên */}
        <div
          aria-hidden="true"
          data-season-part="noel"
          data-season-deco="hero-scene"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <HeroScenePieces />
        </div>
        <PitchLines
          circleRadius={150}
          className="pointer-events-none absolute inset-0 -z-10 hidden stroke-2 opacity-60 lg:block"
        />
        <div
          data-hero-content=""
          className={cn(
            PUBLIC_CONTAINER_CLASS,
            "flex flex-col gap-5 py-8 lg:grid lg:min-h-[520px] lg:grid-rows-[1fr_auto_1fr] lg:gap-0 lg:py-0",
          )}
        >
          {/* lg:w-fit + justify-self-start: cột chữ chỉ rộng bằng chữ, để hộp h1 / mô tả không phủ lên mặt
              trời / trăng của cảnh Noel (ô lưới mặc định kéo giãn hết bề ngang). */}
          <div
            data-hero-text=""
            className="relative flex flex-col gap-2 text-chalk lg:w-fit lg:max-w-full lg:self-start lg:justify-self-start lg:pt-14 lg:pl-8"
          >
            {/* Pill Tết (từ mức Cả trang): tuyệt đối ngay trên h1 nên không đẩy chữ. Nền vàng kim, chữ mực
                (11,32:1); "Đinh Mùi" chỉ khi năm có bộ hình con giáp. */}
            <span
              aria-hidden="true"
              data-season-part="tet"
              className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-full bg-[#f5c518] px-3 py-1 text-xs font-semibold whitespace-nowrap text-[#1a1210]"
            >
              Mừng Xuân<span data-season-part="tet-dinh-mui"> Đinh Mùi</span>
            </span>
            <h1 id="hero-title" className="type-h1 text-balance">
              Tối nay chơi ở đâu?
            </h1>
            <p className="max-w-md text-base">{HERO_SUBTITLE}</p>
          </div>
          {/* Dải vạch sân < lg: bọc để làm khung cho cảnh rút gọn mùa Noel (cùng cỡ h-16 w-full) */}
          <div data-season-slot="hero-strip" className="relative h-16 w-full lg:hidden">
            <span
              aria-hidden="true"
              data-season-part="noel"
              data-season-deco="hero-scene-sm"
              className="pointer-events-none absolute inset-0"
            >
              <HeroScenePieces />
            </span>
            <PitchLines
              circleRadius={22}
              className="pointer-events-none relative h-16 w-full stroke-[1.5] opacity-70"
            />
          </div>
          <div data-hero-search="" className="hero-rise lg:mx-auto lg:w-full lg:max-w-4xl">
            <SearchForm sports={sports} />
          </div>
        </div>
      </section>

      <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-10 lg:gap-14")}>
        <FeaturedVenues />

        <section aria-labelledby="sports-title" className="flex flex-col gap-4">
          <h2 id="sports-title" className="type-h2">
            Các môn có thể đặt
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {SPORT_CARDS.map(({ name, description, icon: Icon }) => (
              <li key={name} data-reveal="">
                <Link
                  href={sportHref(name, sports)}
                  className="flex h-full flex-col gap-2 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md focus-ring"
                >
                  <Icon className="size-6 text-primary" aria-hidden="true" />
                  <h3 className="text-base font-semibold">{name}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium">
                    Xem sân {name.toLocaleLowerCase("vi")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
